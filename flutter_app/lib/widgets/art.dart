/// The site's drawings as widgets: a place's own, large at the top of its page,
/// as a mark on a tile, and in white in the head of a map pin. Which places
/// have one is generated (`art_index.g.dart`), so a place without falls through
/// to its category's icon instead of failing to load.
library;

import 'package:flutter/material.dart';

import '../data/categories.g.dart';
import '../data/models.dart';
import '../theme/art_index.g.dart';
import '../theme/colors.dart';
import 'svg.dart';

String _categoryIcon(Place p) =>
    'assets/art/cat-icon/${kCategories.firstWhere((c) => c.id == p.category).icon}.svg';

/// The place's own drawing at the top of its page, the one its card shows, in
/// front of the sun and at the sea's edge (`PlaceDrawing.tsx`): the line it
/// stands on and the water under it run as wide as whatever clips them.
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
      return SizedBox.square(
        dimension: size,
        child: Center(
          child: WainSvg(
            _categoryIcon(place),
            size: size * 0.66,
            color: kPlaceInk,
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
          color: kPlaceInk,
        ),
      ),
    );
  }
}

/// The drawing on its tile, in colour: black lines in front of the sun, on the
/// one ground every place has.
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
    return Container(
      width: stretch ? double.infinity : tile,
      height: tile,
      alignment: Alignment.center,
      color: kPlaceTint,
      child: WainSvg(
        kPlaceMarkSlugs.contains(place.slug)
            ? 'assets/art/mark/${place.slug}.svg'
            : _categoryIcon(place),
        size: mark,
        color: kPlaceInk,
      ),
    );
  }
}

/// The same drawing as lines and nothing else, in white: what a map pin has
/// where the logo's pin has its eye.
class PlacePinMark extends StatelessWidget {
  final Place place;
  final double size;
  const PlacePinMark({super.key, required this.place, required this.size});

  @override
  Widget build(BuildContext context) => WainSvg(
    kPlaceMarkSlugs.contains(place.slug)
        ? 'assets/art/pin/${place.slug}.svg'
        : _categoryIcon(place),
    size: size,
    color: Colors.white,
  );
}
