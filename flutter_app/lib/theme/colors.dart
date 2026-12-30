/// Brand colours live in `tokens.g.dart`, generated from
/// `src/app/theme.css` (`npm run flutter:tokens`). This file holds what the
/// stylesheet does not express as a token: which of them paint a place.
library;

import 'package:flutter/painting.dart';

import 'tokens.g.dart';

export 'tokens.g.dart';

/// A place's tile and the drawing on it: black on pale sun for every place, as
/// on the web (`PLACE_TINT` in place-kit.ts). The drawing tells places apart,
/// not the colour: one per category was a rainbow the owner asked to lose.
const Color kPlaceTint = WainColors.sun100;
const Color kPlaceInk = WainColors.ink900;
