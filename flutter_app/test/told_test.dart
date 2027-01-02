/// The answers that are not «where», against the site's own.
///
/// `test/fixtures/told_parity.json` holds what src/lib/told.ts answers to each
/// question on three days, and every fact of every place as she says it
/// (`npm run flutter:facts`).
library;

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/answer_wants.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/data/told.dart';
import 'package:wain/data/voice_lines.dart';

List<Object?> _said(List<SpeechPart> parts) => [
  for (final p in parts) [p.text, p.say, p.note, p.key, p.clip, p.spare],
];

Wants? _wants(Map<String, dynamic>? w) => switch (w?['kind']) {
  'fact' => FactWanted(w!['what'] as String, w['slug'] as String?),
  'cafes' => CafesWanted(
    (w!['tags'] as List).cast<String>(),
    area: w['area'] as String?,
    slug: w['slug'] as String?,
  ),
  'trends' => TrendsWanted(w!['about'] as String?),
  _ => null,
};

Object? _shape(Told? t) => t == null
    ? null
    : {
        'parts': _said(t.parts),
        'fact': t.fact == null
            ? null
            : '${t.fact!.slug} ${t.fact!.what} ${t.fact!.facts != null}',
        'cafes': t.cafes == null
            ? null
            : [t.cafes!.title, for (final c in t.cafes!.list) c.id],
        'trends': t.trends == null
            ? null
            : [t.trends!.title, for (final x in t.trends!.list) x.id],
      };

void main() {
  final f = jsonDecode(
    File('test/fixtures/told_parity.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  final days = [for (final d in f['days'] as List) DateTime.parse(d as String)];

  test('every question is answered as the site answers it', () {
    final asked = (f['asked'] as List).cast<Map<String, dynamic>>();
    expect(asked.length, greaterThan(45));
    for (final a in asked) {
      final q = a['q'] as String;
      final wants = _wants(a['wants'] as Map<String, dynamic>?);
      Object? on(DateTime now, [String? first]) => _shape(
        tell(
          wants,
          kPlaces,
          asked: q,
          elsewhere: a['elsewhere'] as bool,
          first: first,
          now: now,
        ),
      );
      for (final (i, day) in days.indexed) {
        expect(on(day), (a['on'] as List)[i], reason: '«$q» on $day');
      }
      if (wants is TrendsWanted) {
        expect(
          on(days.first, f['tapped'] as String),
          a['tapped'],
          reason: '«$q», with a card tapped',
        );
      }
    }
  });

  test('every fact of every place is said as the site says it', () {
    const kinds = [
      'hours',
      'entry',
      'phone',
      'instagram',
      'website',
      'booking',
      'parking', //
    ];
    final facts = f['facts'] as Map<String, dynamic>;
    expect(facts.length, kPlaces.length);
    for (final p in kPlaces) {
      for (final (i, what) in kinds.indexed) {
        expect(
          _said(factParts(p, what)),
          (facts[p.slug] as List)[i],
          reason: '${p.slug}, $what',
        );
      }
    }
  });

  test('a closed place is said to be closed, then somewhere open', () {
    final closed = (f['closed'] as List).cast<Map<String, dynamic>>();
    expect(closed.length, kPlaces.where((p) => p.closed != null).length);
    final open = kPlaces.firstWhere((p) => p.closed == null);
    for (final c in closed) {
      final p = kPlaces.firstWhere((p) => p.slug == c['slug']);
      List<Object?> said(List<dynamic> list) =>
          _said(answerParts([p.nameAr], list.cast(), month: 12, hour: 19));
      expect(said([p, open]), c['then'], reason: p.slug);
      expect(said([p]), c['alone'], reason: p.slug);
    }
  });
}
