// Pins, dots and names (map/map_marks.dart): the site's tests/map-marks.test.mjs,
// case for case, and then the site's own answers for the whole guide
// (test/fixtures/kit_parity.json, `mapMarks`), replayed.
//
// The rule replaced the black discs with a number on 23 December («improve map»),
// and it has to keep what they were for: every place on the map, none under
// another, and a finger that always means something.
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:wain/data/places.g.dart';
import 'package:wain/map/map_marks.dart';

const _name = Size(60, 13);
const _wide = Size(100, 13);
const _far = [
  Spot(Offset(60, 100), name: _name),
  Spot(Offset(200, 100), name: _name),
  Spot(Offset(340, 100), name: _name),
];

double _d(num n) => n.toDouble();

/// One of the fixture's views: a size of the whole guide on a map.
class _View {
  final Size size;
  final Offset from;
  final List<Spot> spots;
  final List<Map<String, dynamic>> cases;
  _View(Map<String, dynamic> v)
    : size = Size(_d(v['w'] as num), _d(v['h'] as num)),
      from = Offset(_d(v['from']['x'] as num), _d(v['from']['y'] as num)),
      spots = [
        for (final s in (v['spots'] as List).cast<String>())
          _spot(s.split(' ').map(double.parse).toList()),
      ],
      cases = (v['cases'] as List).cast<Map<String, dynamic>>();

  static Spot _spot(List<double> n) =>
      Spot(Offset(n[0], n[1]), approx: n[2] == 1, name: Size(n[3], n[4]));
}

void main() {
  group('who gets a pin', () {
    test('three places with room are three pins, all named', () {
      final m = layMarks(_far);
      expect(m.every((x) => x.pin && x.name), isTrue, reason: '$m');
      // And pointing at one that had room changes nobody else.
      expect(layMarks(_far, active: 1), m);
    });

    test('of two that would cover each other the first in the list is the pin; '
        'the one being pointed at goes before the first', () {
      const two = [Spot(Offset(100, 100)), Spot(Offset(112, 104))];
      expect([for (final m in layMarks(two)) m.pin], [true, false]);
      expect([for (final m in layMarks(two, active: 1)) m.pin], [false, true]);
    });

    // Each of these three has room by every other rule: the site's own cases for
    // them were caught by the plain one, that two heads may not touch, and still
    // passed with the rule they are named after taken out.
    test('a pin whose head would stand on another\'s tip is a dot', () {
      // A surveyed pin's head stands up and to the right of its tip.
      final h = headOf(const Spot(Offset(100, 100)));
      expect(100 - h.at.dy, closeTo(30.5, 0.6));
      expect(h.at.dx, greaterThan(108));
      const under = Spot(Offset(85.8, 138));
      final on = headOf(under);
      expect(
        (on.at - h.at).distance,
        greaterThan(2 * h.r + 2),
        reason: 'apart',
      );
      expect((on.at - const Offset(100, 100)).distance, lessThan(on.r));
      final m = layMarks(const [Spot(Offset(100, 100)), under]);
      expect([for (final x in m) x.pin], [true, false]);
    });

    test('round heads are measured from where they are drawn', () {
      // A round one, and a pin whose head stands on it. Were the round one
      // measured as a pin, its head would be 30 higher, and out of the way.
      final m = layMarks(const [
        Spot(Offset(100, 100), approx: true),
        Spot(Offset(100, 148)),
      ]);
      expect([for (final x in m) x.pin], [true, false]);
    });

    test('a place whose point is under the head of the one being pointed at is '
        'a dot: a pin with its tip covered points at nothing', () {
      const spots = [Spot(Offset(100, 100)), Spot(Offset(118, 42))];
      final m = layMarks(spots, active: 0, grown: kPinGrown);
      expect([for (final x in m) x.pin], [true, false]);
    });

    test('a pin that would hide another place\'s dot, under its head or its '
        'tail, is a dot itself; only the one being pointed at is not', () {
      final h = headOf(const Spot(Offset(100, 100)));
      final over = [
        const Spot(Offset(100, 100)),
        Spot(h.at + const Offset(6, -5)),
      ];
      expect([for (final m in layMarks(over)) m.pin], [false, true]);
      const tail = [Spot(Offset(100, 100)), Spot(Offset(104, 89))];
      expect([for (final m in layMarks(tail)) m.pin], [false, true]);
      expect(layMarks(over, active: 0).first.pin, isTrue);
    });
  });

  group('who is named', () {
    test(
      'two pins side by side with long names: the first is named, the second '
      'waits',
      () {
        final m = layMarks(const [
          Spot(Offset(100, 100), name: _wide),
          Spot(Offset(170, 100), name: _wide),
        ]);
        expect(m, const [Mark(pin: true, name: true), Mark(pin: true)]);
      },
    );

    test('a name is not written over a dot: the dot is a place', () {
      final m = layMarks(const [
        Spot(Offset(100, 100), name: _wide),
        Spot(Offset(130, 112)),
        Spot(Offset(128, 114)),
      ]);
      expect(m.first, const Mark(pin: true));
    });

    test('in a map that cannot be moved a name stays inside it; in one that '
        'can, the edge is not one', () {
      const edge = [Spot(Offset(30, 100), name: _wide)];
      expect(layMarks(edge, frame: const Size(300, 300)).single.name, isFalse);
      expect(layMarks(edge).single.name, isTrue);
    });

    test('nothing stands in the name being pointed at', () {
      const spots = [
        Spot(Offset(100, 100), name: _wide),
        Spot(Offset(138.6, 150.5), name: _name),
      ];
      // Clear of the pin itself: without the first being pointed at, both stand.
      expect([for (final m in layMarks(spots)) m.pin], [true, true]);
      expect(layMarks(spots, active: 0, grown: kPinGrown), const [
        Mark(pin: true, name: true),
        Mark(),
      ]);
    });
  });

  group('what a finger means', () {
    const spots = [
      Spot(Offset(100, 100), name: _name),
      Spot(Offset(200, 200)),
      Spot(Offset(206, 206)),
      Spot(Offset(212, 198)),
      Spot(Offset(300, 100)),
      Spot(Offset(304, 104)),
    ];
    const marks = [
      Mark(pin: true, name: true),
      Mark(),
      Mark(),
      Mark(),
      Mark(),
      Mark(),
    ];
    ({int i, List<int> crowd})? at(Offset o) => markAt(spots, marks, o);
    final h = headOf(spots.first);

    test('on the head, just past its edge, on its tail and on its name: that '
        'place', () {
      expect(at(h.at)?.i, 0);
      expect(at(h.at + Offset(h.r + 5, 0))?.i, 0);
      expect(at((h.at + const Offset(100, 100)) / 2)?.i, 0);
      expect(at(nameBox(spots.first).topLeft + const Offset(4, 6))?.i, 0);
    });

    test(
      'near two dots: the nearer one, and it says there were two; on three: a '
      'crowd; on empty ground: nothing',
      () {
        final one = at(const Offset(303, 118));
        expect(one?.i, 5);
        expect(one?.crowd, hasLength(2));
        expect(at(const Offset(206, 201))?.crowd, hasLength(3));
        expect(at(const Offset(400, 400)), isNull);
      },
    );

    test('on the place already picked: that place, and no crowd', () {
      // Its pin's head stands 30px over the finger that is still on its point.
      final picked = [
        for (final (i, m) in marks.indexed) i == 3 ? const Mark(pin: true) : m,
      ];
      final again = markAt(spots, picked, const Offset(212, 199), active: 3);
      expect(again?.i, 3);
      expect(again?.crowd, isEmpty);
    });
  });

  final f =
      (jsonDecode(File('test/fixtures/kit_parity.json').readAsStringSync())
              as Map<String, dynamic>)['mapMarks']
          as Map<String, dynamic>;
  final views = [
    for (final v in (f['views'] as List).cast<Map<String, dynamic>>()) _View(v),
  ];

  group('the site\'s own answers', () {
    test('its sizes', () {
      expect(kPinPx, f['pinPx']);
      expect(kPinGrown, f['pinGrown']);
      expect(kDotPx, f['dotPx']);
      expect(kPinEdgePx, f['pinEdgePx']);
      expect(kNamePad, f['namePad']);
      for (final p in (f['pins'] as List).cast<Map<String, dynamic>>()) {
        final size = _d(p['size'] as num);
        final tip = Offset(_d(p['tip']['x'] as num), _d(p['tip']['y'] as num));
        expect((pinTip(size) - tip).distance, lessThan(1e-9));
        expect(pinHeadroom(size), closeTo(_d(p['headroom'] as num), 1e-9));
        expect(pinSide(size), closeTo(_d(p['side'] as num), 1e-9));
      }
    });

    for (final v in views) {
      for (final c in v.cases) {
        final active = c['active'] as int;
        final grown = _d(c['grown'] as num);
        final frame = (c['frame'] as List?)?.cast<num>();
        test(
          '${v.size.width.toInt()}px, ${active < 0 ? 'nobody' : kPlaces[active].slug} '
          'pointed at ×$grown${frame == null ? '' : ', in a still map'}',
          () {
            expect(v.spots, hasLength(kPlaces.length));
            final spots = [
              for (final (i, s) in v.spots.indexed)
                c['unnamed'] == true && i == active
                    ? Spot(s.at, approx: s.approx)
                    : s,
            ];
            final marks = layMarks(
              spots,
              active: active,
              grown: grown,
              frame: frame == null ? null : Size(_d(frame[0]), _d(frame[1])),
            );
            expect(
              [for (final m in marks) m.pin ? (m.name ? 'n' : 'p') : 'd']
                  .join(),
              c['marks'],
            );
            final fingers = (c['fingers'] as List).cast<String>();
            expect(fingers.join(), matches(r'\d'), reason: 'some of them land');
            for (final (j, row) in fingers.indexed) {
              expect(
                [
                  for (var i = 0; i < row.split(' ').length; i++)
                    switch (markAt(
                      spots,
                      marks,
                      v.from + Offset(i * 24, j * 24),
                      active: active,
                      grown: grown,
                    )) {
                      null => '-',
                      (i: final n, crowd: []) => '$n',
                      (i: final n, :final crowd) => '$n/${crowd.join('+')}',
                    },
                ].join(' '),
                row,
                reason: 'row $j',
              );
            }
          },
        );
      }
    }
  });

  group('the whole guide', () {
    for (final v in views) {
      final marks = layMarks(v.spots);
      final at = '${v.size.width.toInt()}px';
      final heads = [
        for (final (i, s) in v.spots.indexed)
          if (marks[i].pin) (i, headOf(s)),
      ];
      test(
        '$at: no two heads touch, and no pin\'s tip is under another\'s head',
        () {
          for (final (i, a) in heads) {
            for (final (j, b) in heads) {
              if (i == j) continue;
              expect((a.at - b.at).distance, greaterThanOrEqualTo(kPinPx));
              expect(
                (b.at - v.spots[i].at).distance,
                greaterThanOrEqualTo(b.r),
              );
            }
          }
        },
      );

      test('$at: no two names meet', () {
        final names = [
          for (final (i, s) in v.spots.indexed)
            if (marks[i].name) nameBox(s),
        ];
        expect(names.length, greaterThan(2));
        for (final (i, a) in names.indexed) {
          for (final b in names.skip(i + 1)) {
            expect(a.overlaps(b), isFalse, reason: '$a $b');
          }
        }
      });

      test('$at: a finger on any dot means some place', () {
        for (final (i, s) in v.spots.indexed) {
          if (marks[i].pin) continue;
          expect(markAt(v.spots, marks, s.at), isNotNull, reason: '$i');
        }
      });

      test('$at: moving the map changes nothing', () {
        final moved = [
          for (final s in v.spots)
            Spot(
              s.at + const Offset(137.5, -61),
              approx: s.approx,
              name: s.name,
            ),
        ];
        expect(layMarks(moved), marks);
      });
    }

    test('a dot is small enough to be a dot and big enough to see', () {
      expect(math.max(8, kDotPx), kDotPx);
      expect(math.min(14, kDotPx), kDotPx);
    });
  });
}
