// سالم's memory replays the web's own readings (test/fixtures/
// search_parity.json → `followups`, written by scripts/gen-flutter-search.mjs
// from the real src/lib/salem-followup.ts): for each first question at two
// Kuwait clocks, the same remembered places, the same chips, the same «غيره»,
// and every short reply read the same way — what is said to a person
// («السلام عليكم», «شكراً», «مين أنت؟») included, and the narrowed answer's
// places, kept to the last answer's (8 October).
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:wain/ai/config.dart' show ChatCopy;
import 'package:wain/ai/tools.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/data/salem_followup.dart';
import 'package:wain/data/salem_suggest.dart' as sug;
import 'package:wain/data/search.dart' show elsewhereNamed;

Map<String, Object?> _wire(FollowUp f) => {
  'kind': f.wire,
  if (f.query != null) 'query': f.query,
  if (f.added != null) 'added': f.added,
  if (f.area != null) 'area': f.area,
  if (f.slug != null) 'slug': f.slug,
  if (f.price) 'price': true,
  if (f.facts) 'about': 'facts',
  if (f.fact != null) 'what': f.fact,
  if (f.asked != null) 'asked': f.asked,
  if (f.all) 'all': true,
  if (f.at != null) 'at': f.at,
  if (f.act != null) 'act': f.act!.name,
  if (f.what != null) 'what': f.what!.name,
  if (f.opener != null) 'opener': f.opener!.name,
};

void main() {
  final fixture = jsonDecode(
    File('test/fixtures/search_parity.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  final follow = fixture['followups'] as Map<String, dynamic>;
  // Rows, as the chat passes them: «salmiya» reads too.
  final areas = areaIndex(kPlaces);

  test(
    'with nothing remembered, every message is read as the web reads it',
    () {
      for (final r in (follow['noContext'] as List).cast<Map>()) {
        expect(
          _wire(readFollowUp(r['m'] as String, null, null, areas)),
          r['out'],
          reason: r['m'] as String,
        );
      }
    },
  );

  test('what nothing here says of a place is answered in the same words', () {
    final lines = (follow['factLines'] as List).cast<Map>();
    expect(lines.length, 3);
    for (final l in lines) {
      expect(
        ChatCopy.factNote(kPlaces.first.nameAr, l['asked'] as String?),
        l['line'],
      );
    }
  });

  test('a part of Kuwait with nothing in it is named back as it was typed', () {
    final cases = (fixture['elsewhere'] as List).cast<Map>();
    expect(
      cases.where((c) => c['area'] != null).length,
      greaterThanOrEqualTo(8),
    );
    for (final c in cases) {
      expect(
        elsewhereNamed(c['q'] as String, searchIndex),
        c['area'],
        reason: c['q'] as String,
      );
    }
  });

  final contexts = (follow['contexts'] as List).cast<Map<String, dynamic>>();
  test('has real coverage', () {
    expect(contexts.length, greaterThanOrEqualTo(14));
    final reads = [
      for (final c in contexts) ...(c['reads'] as List).cast<Map>(),
      ...(follow['noContext'] as List).cast<Map>(),
    ];
    final kinds = {for (final r in reads) (r['out'] as Map)['kind']};
    expect(
      kinds,
      containsAll([
        'new', 'refine', 'more', 'pick', 'where', 'social', 'ask', //
        'count', 'beyond', 'reject',
      ]),
    );
    // The readings the 2 December lanes added are replayed, not only listed.
    expect(
      reads.any((r) => (r['out'] as Map)['about'] == 'facts'),
      isTrue,
      reason: 'a fact the guide does not hold',
    );
    expect(
      reads.any((r) => (r['out'] as Map)['all'] == true),
      isTrue,
      reason: 'a count of the whole guide',
    );
    expect(
      [for (final c in contexts) ...(c['reads'] as List).cast<Map>()]
          .any((r) => r['fit'] != null),
      isTrue,
      reason: 'a narrowing ordered by what fits it',
    );
    final acts = {for (final r in reads) (r['out'] as Map)['act']};
    expect(
      acts,
      containsAll(['salam', 'greet', 'how', 'thanks', 'afia', 'who', 'ok']),
    );
    expect(
      reads.any((r) => (r['out'] as Map)['price'] == true),
      isTrue,
      reason: 'a price question',
    );
    expect(
      reads.any((r) => (r['out'] as Map)['opener'] != null),
      isTrue,
      reason: 'a greeting in front of a question',
    );
    expect(
      reads.any((r) => (r['out'] as Map)['area'] != null),
      isTrue,
      reason: 'an area after an answer',
    );
  });

  for (final c in contexts) {
    final q = c['q'] as String;
    final clock = (month: c['month'] as int, hour: c['hour'] as int);
    test(
      '«$q» at ${clock.month}/${clock.hour}: the chat remembers what the web '
      'does, and reads every reply the same way',
      () {
        final ranked = chatRanked(q, searchIndex, kPlaces, clock);
        expect(ranked, (c['ranked'] as List).cast<String>(), reason: 'ranked');
        final shown = ranked.take(8).toList();
        final ctx = ChatContext(
          query: q,
          ranked: ranked,
          seen: shown,
          shown: shown,
        );
        final shownPlaces = [for (final s in shown) getPlace(s)!];
        final screen = screenOf(ctx, getPlace);
        expect(
          followUpChips(ctx, shownPlaces, month: clock.month, hour: clock.hour),
          c['chips'],
          reason: 'chips',
        );
        expect(
          followUpChips(
            ChatContext(query: q, ranked: ranked, seen: ranked, shown: shown),
            shownPlaces,
            month: clock.month,
            hour: clock.hour,
          ),
          c['chipsWhenAllSeen'],
          reason: 'chips once every place has been shown',
        );
        expect(nextPlaces(ctx), c['next'], reason: '«غيره»');
        for (final r in (c['reads'] as List).cast<Map>()) {
          final m = r['m'] as String;
          final out = readFollowUp(
            m,
            ctx,
            r['active'] as String?,
            areas,
            screen,
          );
          expect(_wire(out), r['out'], reason: '«$m» (${r['active']})');
          if (out.kind == FollowUpKind.refine) {
            // What the chat shows for it: the last answer in that area, or
            // the narrowed question's places that the last answer found.
            if (out.area != null) {
              expect(
                [
                  for (final s in ranked)
                    if (getPlace(s)!.areaAr == out.area) s,
                ],
                r['refined'],
                reason: 'the answer to «$m»',
              );
            } else {
              final hits = placeHits(
                out.query!,
                searchIndex,
                kPlaces,
                clock,
              ).where((h) => getPlace(h.doc.id.substring(6)) != null).toList();
              final refined = withinAnswer([
                for (final h in hits) h.doc.id.substring(6),
              ], ctx);
              expect(refined, r['refined'], reason: 'the answer to «$m»');
              final tokensOf = {
                for (final h in hits) h.doc.id.substring(6): h.tokens,
              };
              final fit = fitFirst(refined.take(8).toList(), out.added!, (s) {
                final p = getPlace(s)!;
                return (
                  priceLevel: p.priceLevel,
                  setting: p.setting,
                  tokens: tokensOf[s] ?? const <String>[],
                );
              }, out.query);
              final want = r['fit'] as Map;
              expect(fit.slugs, want['slugs'], reason: 'what fits «$m» first');
              expect(fit.fits, want['fits'], reason: 'whether «$m» leads');
            }
          }
        }
      },
    );
  }

  // Review of 9 December, mirrored from the web suite.
  test('«شيل السالمية» asks the question again without the area', () {
    const ctx = ChatContext(
      query: 'مطعم السالمية',
      ranked: ['the-avenues'],
      seen: ['the-avenues'],
      shown: ['the-avenues'],
    );
    final r = readFollowUp('شيل السالمية', ctx, null, areas);
    expect(r.kind, FollowUpKind.newQuestion);
    expect(r.query, 'مطعم');
  });

  test('«مو غالي» after «عشا رومانسي» keeps the romantic place first', () {
    final rows = {
      'romantic': (priceLevel: 2, setting: 'indoor', tokens: ['رومانسي']),
      'cheap': (priceLevel: 1, setting: 'indoor', tokens: <String>[]),
    };
    final r = fitFirst(
      ['romantic', 'cheap'],
      'مو غالي',
      (s) => rows[s]!,
      'عشا رومانسي مو غالي',
    );
    expect(r.slugs.first, 'romantic');
  });

  // سالم's typing help replays the web's own offers (the `suggest` block):
  // the same chips for every draft, the same «قصدك:», the same buttons under
  // an answer and the same starters for each of the 288 hours of the year.
  group('typing help, as the site offers it', () {
    final s = fixture['suggest'] as Map<String, dynamic>;
    final g = sug.Guide(searchIndex, kPlaces);
    ChatContext ctxFor(String q, ({int month, int hour}) clock) {
      final ranked = chatRanked(q, searchIndex, kPlaces, clock);
      final shown = ranked.take(8).toList();
      return ChatContext(query: q, ranked: ranked, seen: shown, shown: shown);
    }

    test('the topic in «يدوّر عن…»', () {
      for (final r in (s['askedFor'] as List).cast<Map>()) {
        expect(sug.askedFor(r['m'] as String), r['out'], reason: r['m']);
      }
    });

    test('suggestions while typing', () {
      final cases = (s['drafts'] as List).cast<Map>();
      expect(
        cases.where((c) => (c['out'] as List).isNotEmpty).length,
        greaterThan(100),
      );
      for (final c in cases) {
        final clock = (month: c['month'] as int, hour: c['hour'] as int);
        final ctx = c['base'] == null
            ? null
            : ctxFor(c['base'] as String, clock);
        final out = sug.suggest(c['d'] as String, ctx, g, clock);
        expect(
          [
            for (final x in out) {'label': x.label, 'send': x.send},
          ],
          c['out'],
          reason: '«${c['d']}» on «${c['base']}» at $clock',
        );
      }
    });

    test('«قصدك:» on a near miss', () {
      final cases = (s['meant'] as List).cast<Map>();
      expect(cases.where((c) => c['out'] != null).length, greaterThan(5));
      for (final c in cases) {
        final clock = (month: c['month'] as int, hour: c['hour'] as int);
        final m = sug.meant(c['m'] as String, null, g, clock);
        expect(
          m == null ? null : {'word': m.word, 'fixed': m.fixed, 'line': m.line},
          c['out'],
          reason: c['m'] as String,
        );
      }
    });

    test('the buttons under an answer', () {
      for (final c in (s['buttons'] as List).cast<Map>()) {
        final clock = (month: c['month'] as int, hour: c['hour'] as int);
        final ctx = ctxFor(c['q'] as String, clock);
        expect(
          ctx.shown.isEmpty ? null : sug.buttonsFor(ctx, g, clock),
          c['out'],
          reason: '«${c['q']}» at $clock',
        );
      }
    });

    test('the starters for every hour of the year', () {
      final cases = (s['starters'] as List).cast<Map>();
      expect(cases.length, 288);
      for (final c in cases) {
        final clock = (month: c['month'] as int, hour: c['hour'] as int);
        expect(sug.startersFor(g, clock), c['out'], reason: '$clock');
      }
    });
  });
}
