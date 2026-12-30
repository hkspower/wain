// The «Sun and sea» look (23 December, the owner's pick) where a widget added
// later could leave it without anyone seeing: one font in the three weights the
// app carries, and no colour from the looks before it.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/map/wain_map.dart';
import 'package:wain/theme/app_theme.dart' show kFontFamily;

import 'app_smoke_test.dart' show pumpAt, settleSteps;
import 'support.dart' show kEveryPage;

/// What a font file holds: its own weight, and every letter it can draw.
({int weight, Set<int> letters}) _font(String path) {
  final d = File(path).readAsBytesSync().buffer.asByteData();
  int table(String tag) {
    for (var at = 12; at < 12 + 16 * d.getUint16(4); at += 16) {
      final name = [for (var i = 0; i < 4; i++) d.getUint8(at + i)];
      if (String.fromCharCodes(name) == tag) return d.getUint32(at + 8);
    }
    throw StateError('no $tag table in $path');
  }

  final cmap = table('cmap');
  final letters = <int>{};
  for (var i = 0; i < d.getUint16(cmap + 2); i++) {
    final at = cmap + d.getUint32(cmap + 8 + 8 * i);
    if (d.getUint16(at) != 4) continue;
    final runs = d.getUint16(at + 6);
    for (var r = 0; r < runs; r += 2) {
      final last = d.getUint16(at + 14 + r);
      for (var c = d.getUint16(at + 16 + runs + r); c <= last; c++) {
        if (c != 0xffff) letters.add(c);
      }
    }
  }
  return (weight: d.getUint16(table('OS/2') + 4), letters: letters);
}

/// Every run of words on the screen, in the style it is drawn in.
List<(String, TextStyle)> _drawn(WidgetTester t) {
  final all = <(String, TextStyle)>[];
  void walk(InlineSpan span, TextStyle above) {
    final style = above.merge(span.style);
    if (span is! TextSpan) return;
    if (span.text?.trim().isNotEmpty ?? false) all.add((span.text!, style));
    for (final child in span.children ?? const <InlineSpan>[]) {
      walk(child, style);
    }
  }

  for (final r in t.allRenderObjects) {
    final span = switch (r) {
      RenderParagraph(:final text) => text,
      RenderEditable(:final text) => text,
      _ => null,
    };
    if (span != null) walk(span, const TextStyle());
  }
  return all;
}

void main() {
  const carried = {
    'assets/fonts/Rubik-Regular.ttf': 400,
    'assets/fonts/Rubik-SemiBold.ttf': 600,
    'assets/fonts/Rubik-Bold.ttf': 700,
  };

  test('one font is carried, each file the weight it is listed as', () {
    final spec = File('pubspec.yaml').readAsStringSync();
    expect(
      [for (final m in RegExp(r'- family: (\S+)').allMatches(spec)) m.group(1)],
      [kFontFamily],
    );
    expect({
      for (final m in RegExp(
        r'- asset: (assets/fonts/\S+)(?:\s+weight: (\d+))?',
      ).allMatches(spec))
        m.group(1): int.parse(m.group(2) ?? '400'),
    }, carried);
    expect({
      for (final f in Directory('assets/fonts').listSync())
        if (f.path.endsWith('.ttf')) f.path,
    }, carried.keys.toSet());
    carried.forEach((path, weight) {
      expect(_font(path).weight, weight, reason: path);
    });
  });

  // A weight it does not carry is drawn in the one nearest to it, and a letter it
  // does not have in whatever the phone finds: both look like a mistake in one
  // word, and neither is an error anywhere.
  testWidgets('every word on every page is in it, letter by letter', (t) async {
    debugTileUrl = '';
    addTearDown(() => debugTileUrl = null);
    final letters = _font(carried.keys.first).letters;
    for (final path in carried.keys) {
      expect(_font(path).letters, letters, reason: path);
    }
    expect(letters, containsAll('وين؟ «٠١٢٣٤٥٦٧٨٩٫» — wain'.runes.toSet()));

    final wrong = <String>{};
    var read = 0;
    for (final page in kEveryPage) {
      await t.pumpWidget(const SizedBox());
      await pumpAt(t, page, size: const Size(390, 2600));
      await settleSteps(t);
      for (final (text, style) in _drawn(t)) {
        read++;
        final weight = style.fontWeight ?? FontWeight.w400;
        if (style.fontFamily != kFontFamily) {
          wrong.add('$page: «$text» in ${style.fontFamily}');
        }
        if (!carried.values.contains(weight.value)) {
          wrong.add('$page: «$text» at ${weight.value}');
        }
        for (final c in text.runes) {
          if (c > 0x20 && !letters.contains(c)) {
            wrong.add('$page: «${String.fromCharCode(c)}» in «$text»');
          }
        }
      }
    }
    expect(wrong, isEmpty);
    expect(read, greaterThan(300), reason: 'the walk read something');
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  });

  // Each colour has one job (theme.css). Blue is water and the one big box on a
  // page, in one shade; a dark blue button or a pale blue tile is the look
  // before this one.
  test('no colour from before: not in the code, not in a drawing', () {
    final used = <String, String>{};
    final typed = <String>[];
    for (final f in Directory('lib').listSync(recursive: true)) {
      if (f is! File ||
          !f.path.endsWith('.dart') ||
          f.path.endsWith('.g.dart')) {
        continue;
      }
      final code = f.readAsStringSync();
      for (final m in RegExp(r'WainColors\.(\w+)').allMatches(code)) {
        used[m.group(1)!] = f.path;
      }
      for (final m in RegExp(
        r'\bColor(?:\(0x|\.from)\w*|\bColors\.(?!white\b|transparent\b)\w+',
      ).allMatches(code)) {
        typed.add('${f.path}: ${m.group(0)}');
      }
    }
    expect(typed, isEmpty, reason: 'a colour has a name in theme.css');
    expect(used.length, greaterThan(20), reason: 'the scan read something');
    final odd = {
      for (final MapEntry(key: name, value: where) in used.entries)
        if (name.startsWith('sea') && name != 'sea400' ||
            name.startsWith('coral') &&
                !const {'coral50', 'coral600', 'coral700'}.contains(name))
          name: where,
    };
    expect(odd, isEmpty);

    final inked = <String, String>{};
    for (final f in Directory('assets/art').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.svg')) continue;
      for (final m in RegExp(
        '#[0-9a-fA-F]{3,8}',
      ).allMatches(f.readAsStringSync())) {
        inked[m.group(0)!.toLowerCase()] = f.path;
      }
    }
    expect(inked.keys.toSet(), {
      '#2ba9e7', // sea
      '#ffc93c', // sun
      '#d01227', // the logo's red
      '#14120f', // black
      '#fff',
      '#ffffff',
    }, reason: '$inked');
  });
}
