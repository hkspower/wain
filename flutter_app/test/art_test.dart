import 'dart:io';

import 'package:flutter_svg/flutter_svg.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/categories.g.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/theme/art_index.g.dart';
import 'package:wain/widgets/art.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final files = Directory('assets/art')
      .listSync(recursive: true)
      .whereType<File>()
      .where((f) => f.path.endsWith('.svg'))
      .toList();

  test(
    'there are drawings at all',
    () => expect(files.length, greaterThan(120)),
  );

  test('every exported drawing parses into a picture', () async {
    for (final f in files) {
      final src = f.readAsStringSync();
      expect(
        src,
        isNot(contains('var(--')),
        reason: '${f.path}: unresolved CSS variable',
      );
      expect(
        src,
        isNot(contains('<style')),
        reason: '${f.path}: flutter_svg does not apply <style>',
      );
      final info = await vg.loadPicture(SvgStringLoader(src), null);
      expect(info.size.width, greaterThan(0), reason: f.path);
      info.picture.dispose();
    }
  });

  test('every category has its icon, and every place its own drawing three '
      'ways: on its tile, on its pin and at the top of its page', () {
    for (final c in kCategories) {
      expect(
        File('assets/art/cat-icon/${c.icon}.svg').existsSync(),
        isTrue,
        reason: c.icon,
      );
    }
    for (final p in kPlaces) {
      expect(kPlaceMarkSlugs, contains(p.slug));
      expect(File('assets/art/mark/${p.slug}.svg').existsSync(), isTrue);
      expect(File('assets/art/pin/${p.slug}.svg').existsSync(), isTrue);
      // As wide as PlaceDrawing takes it to be, or it is drawn off its place.
      const reach = PlaceDrawing.reach;
      expect(
        File('assets/art/drawing/${p.slug}.svg').readAsStringSync(),
        contains(
          'viewBox="${-reach.toInt()} 0 ${(2 * reach + 48).toInt()} 48"',
        ),
        reason: p.slug,
      );
    }
    for (final s in kPlaceMarkSlugs) {
      expect(
        kPlaces.any((p) => p.slug == s),
        isTrue,
        reason: 'art for a place that does not exist: $s',
      );
    }
  });

  // Read off the source: a list typed here named the icons of the day it was
  // written, and an icon renamed on the site is an empty box in the app.
  test('every icon the app asks for by name exists', () {
    final asked = <String, String>{};
    for (final f in Directory('lib').listSync(recursive: true)) {
      if (f is! File ||
          !f.path.endsWith('.dart') ||
          f.path.endsWith('.g.dart')) {
        continue;
      }
      for (final call in RegExp(
        r'(?:WainSvg\.icon\(|\bicon: |_Tab\([^,]*, )([^,;]*?)[,)]',
      ).allMatches(f.readAsStringSync())) {
        // Not a word the icon is chosen by: `kind == 'area' ? …`.
        for (final n in RegExp(
          "(?<!== )'([a-z]+)'",
        ).allMatches(call.group(1)!)) {
          asked[n.group(1)!] = f.path;
        }
      }
    }
    expect(asked.length, greaterThan(20), reason: 'the scan read something');
    expect(asked.keys, containsAll(['home', 'map', 'call', 'chat', 'bag']));
    for (final MapEntry(key: name, value: where) in asked.entries) {
      expect(kUiIconNames, contains(name), reason: where);
    }
    // The tab you are on draws its icon solid (shell.dart).
    for (final n in ['home', 'map', 'call', 'chat', 'bag']) {
      expect(kUiIconNames, contains('${n}solid'));
    }
  });
}
