// The search box, letter by letter: what half a word is read as, where an
// answer ends, what cuts it, and what to look for at this hour. Every line is
// the web's own answer (scripts/gen-flutter-fixtures.mjs, `typing`), because the
// two are written twice and Dart cannot import the original.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:wain/app/app_state.dart';
import 'package:wain/data/answer_order.dart';
import 'package:wain/data/catalogue.dart';
import 'package:wain/data/models.dart';
import 'package:wain/data/narrow.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/data/search.dart';
import 'package:wain/data/search_ideas.dart';
import 'package:wain/data/typing.dart';
import 'package:wain/data/voice_lines.dart' show ElsewhereSpecial;

void main() {
  final kit = jsonDecode(
    File('test/fixtures/kit_parity.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  final typing = kit['typing'] as Map<String, dynamic>;
  final at = typing['clock'] as Map<String, dynamic>;
  final AnswerClock clock = (
    month: at['month'] as int,
    hour: at['hour'] as int,
  );
  final words = Words.of(kPlaces);

  Answer ask(String q) {
    final read = readQuestion(q);
    return answerOrder(
      q,
      read.social != null
          ? const []
          : search(read.query, searchIndex, limit: 40),
      searchIndex,
      kPlaces,
      clock,
    );
  }

  List<SearchHit> answer(String q) => ask(q).hits;

  // Nothing, where the answer would own up to lacking a word of it.
  List<Place> find(String q) {
    final a = ask(q);
    return a.missed != null || a.special is ElsewhereSpecial
        ? const []
        : placesOf(closeHits(a.hits).close, kPlaces);
  }

  test('half a word is read as the web reads it, letter by letter', () {
    final said = typing['said'] as List;
    expect(said.length, greaterThan(600));
    final wrong = <String>[];
    for (final row in said.cast<List>()) {
      final read = readTyping(row[0] as String, words, searchIndex, find);
      final ideas = [
        for (final i in read.ideas)
          switch (i) {
            PlaceIdea(:final text, :final slug) => 'place $slug $text',
            WordIdea(:final text, :final count) => 'word ${count ?? '-'} $text',
          },
      ].join(' | ');
      if (read.query != row[1] || ideas != row[2]) {
        wrong.add(
          '«${row[0]}» → «${read.query}» $ideas, not «${row[1]}» ${row[2]}',
        );
      }
    }
    expect(wrong, isEmpty, reason: wrong.take(8).join('\n'));
  });

  test('an answer ends where the web ends it, and is cut the same way', () {
    for (final row in (typing['cuts'] as List).cast<Map<String, dynamic>>()) {
      final cut = closeHits(answer(row['q'] as String));
      expect(
        [for (final h in cut.close) h.doc.id],
        row['close'],
        reason: '${row['q']}',
      );
      expect(cut.rest.length, row['rest'], reason: '${row['q']}');
      expect(
        [
          for (final c in narrowings(placesOf(cut.close, kPlaces)))
            '${c.id} ${c.n} ${c.label} ${c.icon ?? '-'}',
        ],
        row['cuts'],
        reason: '${row['q']}',
      );
    }
  });

  test('what to look for, at every hour of every month', () {
    final ideas = typing['ideas'] as List;
    for (var m = 0; m < 12; m++) {
      for (var h = 0; h < 24; h++) {
        expect(searchIdeas(h, m + 1).join('|'), (ideas[m] as List)[h]);
      }
    }
  });

  test('the last six searches, newest first, each once, and emptied', () {
    final state = AppState.ephemeral();
    for (final q in [
      'بحر',
      'قهوة',
      ' ',
      'م',
      'مول',
      'سوق',
      'عشا',
      'متحف',
      'مطعم',
      '  قهوة   هادية ',
      'بحر',
    ]) {
      state.rememberQuestion(q);
    }
    expect(state.recentQuestions, [
      'بحر',
      'قهوة هادية',
      'مطعم',
      'متحف',
      'عشا',
      'سوق',
    ]);
    state.forgetQuestions();
    expect(state.recentQuestions, isEmpty);
  });
}
