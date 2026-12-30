/// Which places a map draws as pins, which as dots, and which it names: the
/// site's `src/lib/map-marks.ts`, name for name, and replayed against its
/// answers in map_marks_test.dart.
///
/// Fifty-two pins do not fit on a phone. They used to be gathered into black
/// discs with a number: at the size the map opens on, «١٧» stood over the whole
/// of Kuwait City, pins stood over the number, and no place said its name until
/// it was tapped («improve map», 23 December). Now every place is always drawn
/// where it is. The ones with room are the logo's pin, with the name under it
/// when that has room too; the rest are a red dot, which becomes a pin as the
/// map comes closer. Who gets the room is the caller's order: the place being
/// pointed at, then the first answer, then the next. And a pin takes no room
/// that is another place's dot: only the one being pointed at may cover one.
///
/// Nothing here draws, and everything is in the map's own PIXELS: what collides
/// is a drawing, not the ground. Moving the map moves every point by the same
/// amount, so nothing changes under a finger that only pans it.
library;

import 'dart:math' as math;
import 'dart:ui' show Offset, Rect, Size;

import '../theme/art_index.g.dart';

/// From the head's top left corner to the tip, for a head [size] across. Read
/// off the drawing the pin is made of (art_index.g.dart), never retyped: the
/// app's dots once stood 56px from their places over a number worked out by
/// hand.
Offset pinTip(double size) =>
    const Offset(kPinTipX, kPinTipY) * (size / kPinHead);

/// How much taller the chosen pin of a map in a page gets.
const double kPinHoverScale = 1.1;

/// How far a pin of this size reaches ABOVE the place it names. It points at
/// its place rather than sitting on it, so whatever frames the map has to keep
/// this much over the northernmost one, or that pin's head is cut by the edge.
double pinHeadroom(double size) => pinTip(size).dy * kPinHoverScale;

/// And to the side: the head stands to the right of its tip.
double pinSide(double size) => size - pinTip(size).dx;

/// The clear room kept between a pin and the map's side and bottom edges.
const double kPinEdgePx = 12;

/// How wide a pin's head is, on every map. Under a finger's 48 on purpose: a
/// pin's position is its meaning. [markAt] is what a finger really meets, and it
/// reaches further.
const double kPinPx = 32;

/// How much bigger the place being pointed at is, where a pin can grow.
const double kPinGrown = 1.4;

const double kDotPx = 11;

/// One place, where it is on the map.
class Spot {
  final Offset at;

  /// The coordinate is the right area, not the right door: a round head on it.
  final bool approx;

  /// The name's drawn size, or nothing to leave it unnamed.
  final Size? name;
  const Spot(this.at, {this.approx = false, this.name});
}

/// What a place is drawn as.
class Mark {
  /// A pin, or only a dot.
  final bool pin;

  /// Its name is written beside it.
  final bool name;
  const Mark({this.pin = false, this.name = false});

  @override
  bool operator ==(Object other) =>
      other is Mark && other.pin == pin && other.name == name;

  @override
  int get hashCode => Object.hash(pin, name);

  @override
  String toString() => pin ? (name ? 'pin and name' : 'pin') : 'dot';
}

/// Between a pin's foot and the name under it.
const double _nameGap = 4;

/// Around the name being pointed at, which is written on a box of its own.
const double kNamePad = 6;

/// The middle and the reach of a pin's head.
typedef Head = ({Offset at, double r});

/// For a pin [k] times its size.
Head headOf(Spot s, [double k = 1]) {
  final r = kPinPx * k / 2;
  if (s.approx) return (at: s.at, r: r);
  return (at: s.at + Offset(r, r) - pinTip(kPinPx * k), r: r);
}

/// Where a spot's name is written: centred under the pin's foot.
Rect nameBox(Spot s, [double k = 1]) {
  final size = s.name ?? Size.zero;
  final head = headOf(s, k);
  return Offset(
        (s.at.dx + head.at.dx) / 2 - size.width / 2,
        s.at.dy + (s.approx ? head.r : 0) + _nameGap,
      ) &
      size;
}

/// The tail as it is drawn, two circles up from the tip, in head radii: it comes
/// straight down from the head and swings left to its point.
const _tail = [(Offset(0.69, -1), 0.75), (Offset(0.38, -0.41), 0.44)];

/// Whether the pin at [s] would hide the dot at [q]: under its head, with room
/// for the whole dot, or under its tail.
bool _hides(Head h, Spot s, Spot q) =>
    (q.at - h.at).distance < h.r + kDotPx / 2 ||
    (!s.approx &&
        _tail.any((t) => (q.at - s.at - t.$1 * h.r).distance < t.$2 * h.r));

bool _boxesMeet(Rect a, Rect b) =>
    a.left < b.right + 2 &&
    b.left < a.right + 2 &&
    a.top < b.bottom &&
    b.top < a.bottom;

/// Whether a circle [r] round [at] reaches into [b].
bool _boxMeets(Rect b, Offset at, double r) =>
    (at -
            Offset(
              math.min(math.max(at.dx, b.left), b.right),
              math.min(math.max(at.dy, b.top), b.bottom),
            ))
        .distance <
    r;

/// One mark per spot, in the spots' own order, which is also who goes first.
///
/// [active] is the spot being pointed at (-1 for none), drawn [grown] times the
/// size and always named. [frame] keeps names inside a map that cannot be moved;
/// on one that can, a name at the edge would come and go with every pan.
List<Mark> layMarks(
  List<Spot> spots, {
  int active = -1,
  double grown = 1,
  Size? frame,
}) {
  double sizeOf(int i) => i == active ? grown : 1;
  final turn = [
    if (active >= 0) active,
    for (var i = 0; i < spots.length; i++)
      if (i != active) i,
  ];

  // The name being pointed at is read before anything else is drawn, so no
  // other pin may stand in it.
  final said = active >= 0 && spots[active].name != null
      ? nameBox(spots[active], grown)
      : null;

  final heads = <(int, Head)>[];
  for (final i in turn) {
    final s = spots[i];
    final h = headOf(s, sizeOf(i));
    if (i != active) {
      if (said != null && _boxMeets(said, h.at, h.r + kNamePad)) continue;
      // Two heads that touch, or this one's tip under another's head: the tip is
      // the place, and a pin whose tip is covered points at nothing.
      final clear = heads.every(
        (o) =>
            (h.at - o.$2.at).distance >= h.r + o.$2.r + 2 &&
            (o.$2.at - s.at).distance >= o.$2.r + 1,
      );
      if (!clear) continue;
      if (spots.indexed.any((q) => q.$1 != i && _hides(h, s, q.$2))) continue;
    }
    heads.add((i, h));
  }
  final pins = {for (final (i, _) in heads) i};

  final names = <int, Rect>{};
  for (final (i, _) in heads) {
    if (spots[i].name == null) continue;
    final box = nameBox(spots[i], sizeOf(i));
    final room =
        i == active ||
        (heads.every(
              (o) => o.$1 == i || !_boxMeets(box, o.$2.at, o.$2.r + 1),
            ) &&
            names.values.every((o) => !_boxesMeet(box, o)) &&
            spots.indexed.every(
              (o) =>
                  pins.contains(o.$1) || !_boxMeets(box, o.$2.at, kDotPx / 2),
            ) &&
            (frame == null ||
                (box.left >= 4 &&
                    box.right <= frame.width - 4 &&
                    box.bottom <= frame.height - 2)));
    if (room) names[i] = box;
  }
  return [
    for (var i = 0; i < spots.length; i++)
      Mark(pin: pins.contains(i), name: names.containsKey(i)),
  ];
}

/// How far from a place's point a finger may land and still mean it.
const double _reach = 22;

/// What a finger at [at] means: the pin under it, the name, or the place whose
/// point is nearest. `crowd` is every place within reach, because three under one
/// finger are not a choice: the caller brings the map closer.
///
/// A pin's point counts like a dot's. The dot under a finger becomes a pin once
/// it is picked, and its head stands 30px higher: the second tap on the same
/// spot then opened a neighbour or nothing.
({int i, List<int> crowd})? markAt(
  List<Spot> spots,
  List<Mark> marks,
  Offset at, {
  int active = -1,
  double grown = 1,
  double reach = _reach,
}) {
  var best = -1;
  var dist = double.infinity;
  void meet(int i, double d) {
    if (d < dist) {
      best = i;
      dist = d;
    }
  }

  for (final (i, s) in spots.indexed) {
    if (!marks[i].pin) continue;
    final h = headOf(s, i == active ? grown : 1);
    // The head and a little round it, or the tail down to the tip.
    final d = (at - h.at).distance;
    final tail = (at - (h.at + s.at) / 2).distance;
    // The one on top wins where two overlap.
    if (d <= h.r + 6 || tail <= h.r * 0.8) {
      meet(i, i == active ? 0 : math.min(d, tail));
    }
  }
  if (best >= 0) return (i: best, crowd: const []);
  for (final (i, s) in spots.indexed) {
    if (!marks[i].name) continue;
    final b = nameBox(s, i == active ? grown : 1);
    if (at.dx >= b.left &&
        at.dx <= b.right &&
        at.dy >= b.top &&
        at.dy <= b.bottom) {
      best = i;
    }
  }
  if (best >= 0) return (i: best, crowd: const []);
  final crowd = <int>[];
  for (final (i, s) in spots.indexed) {
    final d = (at - s.at).distance;
    if (d > reach) continue;
    crowd.add(i);
    meet(i, d);
  }
  if (best < 0) return null;
  // The one already pointed at has been chosen, whoever stands beside it.
  return (i: best, crowd: best == active ? const [] : crowd);
}
