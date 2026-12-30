/// The site's drawings as widgets: a place's own, large at the top of its page
/// and as a mark on a blue tile. Which places have one is generated
/// (`art_index.g.dart`), so a place without falls through to its category's
/// icon instead of failing to load.
library;

import 'package:flutter/material.dart';

import '../data/categories.g.dart';
import '../data/models.dart';
import '../data/text_kit.dart';
import '../theme/art_index.g.dart';
import '../theme/colors.dart';
import 'svg.dart';

/// `placeGradient`: a direction chosen by the slug's variant over the one
/// ground.
({AlignmentGeometry begin, AlignmentGeometry end}) _direction(int variant) =>
    switch (variant) {
      0 => (begin: Alignment.topLeft, end: Alignment.bottomRight),
      1 => (begin: Alignment.bottomLeft, end: Alignment.topRight),
      2 => (begin: Alignment.topCenter, end: Alignment.bottomCenter),
      _ => (begin: Alignment.topRight, end: Alignment.bottomLeft),
    };

LinearGradient placeGradient(Place p) {
  final d = _direction(placeVariant(p.slug));
  return LinearGradient(begin: d.begin, end: d.end, colors: kHeroGround);
}

/// The place's own drawing at the top of its page, the one its card shows,
/// standing on a line as wide as whatever clips it (`PlaceDrawing.tsx`).
///
/// The page used to draw something else: thirteen places had a scene of their
/// own and the other thirty-nine borrowed their category's, cut at the top and
/// the foot, so برج التحرير opened under a headless أبراج الكويت.
class PlaceDrawing extends StatelessWidget {
  final Place place;
  final double size;
  const PlaceDrawing({super.key, required this.place, required this.size});

  /// How far the line runs each side of the drawing's 48 units; the exporter
  /// writes the box that wide (export-flutter-art.mjs).
  static const double reach = 240;

  @override
  Widget build(BuildContext context) {
    if (!kPlaceMarkSlugs.contains(place.slug)) {
      final icon = kCategories.firstWhere((c) => c.id == place.category).icon;
      return SizedBox.square(
        dimension: size,
        child: Center(
          child: WainSvg(
            'assets/art/cat-icon/$icon.svg',
            size: size * 0.66,
            color: Colors.white,
          ),
        ),
      );
    }
    final width = size * (2 * reach + 48) / 48;
    return SizedBox.square(
      dimension: size,
      child: OverflowBox(
        minWidth: width,
        maxWidth: width,
        minHeight: size,
        maxHeight: size,
        child: WainSvg(
          'assets/art/drawing/${place.slug}.svg',
          width: width,
          height: size,
          color: Colors.white,
        ),
      ),
    );
  }
}

/// The mark on its blue tile: the place's own 48-grid drawing when it has one,
/// else its category's icon.
class PlaceMark extends StatelessWidget {
  final Place place;
  final double tile;
  final double mark;

  /// Fill the available width (a card's band) instead of being a square tile.
  final bool stretch;

  const PlaceMark({
    super.key,
    required this.place,
    this.tile = 56,
    this.mark = 32,
    this.stretch = false,
  });

  @override
  Widget build(BuildContext context) {
    final own = kPlaceMarkSlugs.contains(place.slug);
    final icon = kCategories.firstWhere((c) => c.id == place.category).icon;
    return Container(
      width: stretch ? double.infinity : tile,
      height: tile,
      alignment: Alignment.center,
      color: kPlaceTint,
      child: WainSvg(
        own
            ? 'assets/art/mark/${place.slug}.svg'
            : 'assets/art/cat-icon/$icon.svg',
        size: mark,
        color: kPlaceInk,
      ),
    );
  }
}
