/// Brand colours live in `tokens.g.dart`, generated from
/// `src/app/theme.css` (`npm run flutter:tokens`). This file holds what the
/// stylesheet does not express as a token: which of them paint a place.
library;

import 'package:flutter/painting.dart';

import 'tokens.g.dart';

export 'tokens.g.dart';

/// A place's tile and the mark on it: one blue for every place, as on the web
/// (`PLACE_TINT` in place-kit.ts). A colour per category until 22 December,
/// when the owner asked for no rainbow.
const Color kPlaceTint = WainColors.sea100;
const Color kPlaceInk = WainColors.sea700;

/// The three stops of a place's hero ground (`--color-hero-1/2/3`).
const List<Color> kHeroGround = [
  WainColors.hero1,
  WainColors.hero2,
  WainColors.hero3,
];
