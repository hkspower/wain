/// The map: `flutter_map` over OpenStreetMap tiles, with the site's pins drawn
/// as widgets so the category tint, the selected state and the callout are the
/// same things the web shows.
///
/// Using OSM's tiles directly is a different relationship from embedding their
/// page, and carries two obligations kept here exactly as `map-tiles.ts` keeps
/// them: attribution rendered ON the map (in Arabic), and modest use — tiles
/// load only when a map is on screen. If this app ever has real traffic, move
/// off those tiles: `--dart-define=WAIN_TILES=<url>` repoints it with no code
/// change and `none` removes the tile layer entirely (a pin-only canvas).
library;

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../app/online.dart';
import '../data/models.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/layout.dart';

const String _configured = String.fromEnvironment('WAIN_TILES');
const String kDefaultTiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/// Empty when switched off with «none».
String get tileUrl {
  final override = debugTileUrl;
  if (override != null) return override;
  final c = _configured.trim().isEmpty ? kDefaultTiles : _configured.trim();
  return c.toLowerCase() == 'none' ? '' : c;
}

/// Tests set this to '' so no tile is ever requested.
@visibleForTesting
String? debugTileUrl;

const String kAttributionAr = 'بيانات الخريطة © المساهمين في OpenStreetMap';
const double kMinZoom = 7;
const double kMaxZoom = 19;

/// Kuwait City, for an empty frame.
const LatLng kKuwaitCity = LatLng(29.3759, 47.9774);

class WainMap extends StatefulWidget {
  final List<Place> places;
  final String? activeSlug;
  final ValueChanged<String?>? onActive;

  /// Open the place (a second tap on the selected pin, or a tap on its callout).
  final ValueChanged<Place>? onOpen;
  final double height;
  final bool interactive;

  /// Tests pass one to read the camera; the app lets the map own its own.
  final MapController? controller;

  const WainMap({
    super.key,
    required this.places,
    this.activeSlug,
    this.onActive,
    this.onOpen,
    this.height = 260,
    this.interactive = true,
    this.controller,
  });

  @override
  State<WainMap> createState() => _WainMapState();
}

const double _calloutWidth = 160;
const double _pinTarget = 48;
const double _gap = 4;

/// One line of text as tall as the phone's text size makes it.
double _line(BuildContext context, double size, String step) =>
    (MediaQuery.textScalerOf(context).scale(size) * WainText.leading[step]!)
        .ceilToDouble();

/// A pin's box, with the dot in the middle of it: room for the callout over the
/// dot or under it, and to come in from the side of the map.
Size _pinBox(BuildContext context) {
  final callout = math.max(
    _pinTarget,
    12 + 2 * _line(context, WainText.s2xs, 's2xs'),
  );
  return Size(_calloutWidth + 88, _pinTarget + 2 * (_gap + callout));
}

/// How far down the map «حرّك الخريطة» reaches: it is drawn in the middle of a
/// 48px target, 8 from the top.
double _buttonBand(BuildContext context) {
  final drawn = 14 + _line(context, WainText.xs, 'xs');
  return 8 + math.max(drawn, (48 + drawn) / 2) + _gap;
}

/// Where a set of places should be framed: the one place, or all of them, with
/// the northernmost dot clear of the button.
CameraFit? _fitFor(List<LatLng> points, double top) => points.length > 1
    ? CameraFit.coordinates(
        coordinates: points,
        padding: EdgeInsets.fromLTRB(40, math.max(40, top + 15), 40, 40),
        maxZoom: 15,
      )
    : null;

class _WainMapState extends State<WainMap> {
  late final MapController _ctl = widget.controller ?? MapController();
  bool _engaged = false;

  /// A tile failed to load: the map has no network behind it. Said in words
  /// over the background, which was otherwise a blank sea with pins on it.
  bool _tilesFailed = false;
  bool _lastOffline = false;

  /// A different SET of places is a new answer and gets a new frame. The
  /// search screen keeps one map under a constant key, and `initialCameraFit`
  /// is read once — so a new search drew its pins wherever the last search
  /// had left the camera, often entirely off-screen («قهوة» is the old town,
  /// «الخيران» ninety kilometres south). Only on a new set: refitting on every
  /// rebuild would yank the map back the moment the visitor dragged it.
  @override
  void didUpdateWidget(WainMap old) {
    super.didUpdateWidget(old);
    final was = [for (final p in old.places) p.slug].join(',');
    final now = [for (final p in widget.places) p.slug].join(',');
    if (was == now || widget.places.isEmpty) return;
    final points = [for (final p in widget.places) LatLng(p.lat, p.lng)];
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final fit = _fitFor(points, _top(context));
      if (fit != null) {
        _ctl.fitCamera(fit);
      } else {
        _ctl.move(points.first, 14);
      }
    });
  }

  /// The first line of the map that nothing sits on.
  double _top(BuildContext context) =>
      widget.interactive ? _buttonBand(context) : _gap;

  @override
  Widget build(BuildContext context) {
    final places = widget.places;
    final activeSlug = widget.activeSlug;
    final onActive = widget.onActive;
    final onOpen = widget.onOpen;
    final height = widget.height;
    // Inside a scrolling page a live map takes every vertical drag that starts
    // on it, so the page stops scrolling under the visitor's thumb. Like the
    // web's static frame, it is still until asked: «حرّك الخريطة» turns
    // panning and zooming on, «ثبّت الخريطة» turns them off again. Pins answer
    // taps either way.
    final interactive = widget.interactive && _engaged;
    final offline = Provider.of<Online?>(context)?.offline ?? false;
    // Back online: the next tiles get a fresh chance to say otherwise.
    if (!offline && _lastOffline) _tilesFailed = false;
    _lastOffline = offline;
    final points = [for (final p in places) LatLng(p.lat, p.lng)];
    final url = tileUrl;
    final pinBox = _pinBox(context);
    final top = _top(context);
    return ClipRRect(
      borderRadius: BorderRadius.circular(WainRadius.s3xl),
      child: SizedBox(
        height: height,
        child: Stack(
          children: [
            Positioned.fill(
              child: Semantics(
                container: true,
                label:
                    'خريطة ${places.length == 1 ? places.first.nameAr : 'النتائج'}',
                child: FlutterMap(
                  mapController: _ctl,
                  options: MapOptions(
                    initialCenter: points.length == 1
                        ? points.first
                        : kKuwaitCity,
                    initialZoom: 11,
                    minZoom: kMinZoom,
                    maxZoom: kMaxZoom,
                    backgroundColor: WainColors.sea50,
                    initialCameraFit: _fitFor(points, top),
                    interactionOptions: InteractionOptions(
                      flags: interactive
                          ? InteractiveFlag.all & ~InteractiveFlag.rotate
                          : InteractiveFlag.none,
                    ),
                    onTap: (_, _) => onActive?.call(null),
                  ),
                  children: [
                    if (url.isNotEmpty)
                      TileLayer(
                        urlTemplate: url,
                        userAgentPackageName: 'com.wainkw.app',
                        minZoom: kMinZoom,
                        maxZoom: kMaxZoom,
                        errorTileCallback: (_, _, _) {
                          if (!_tilesFailed && mounted) {
                            WidgetsBinding.instance.addPostFrameCallback((_) {
                              if (mounted) {
                                setState(() => _tilesFailed = true);
                              }
                            });
                          }
                        },
                      ),
                    MarkerLayer(
                      markers: [
                        // The selected one last, so it is over the others: its
                        // callout was read through the dots standing on it.
                        for (final p in [
                          ...places.where((p) => p.slug != activeSlug),
                          ...places.where((p) => p.slug == activeSlug),
                        ])
                          // The dot is the middle of its box, which is where
                          // flutter_map puts the point when it is told nothing.
                          // The dot stood at the foot of the box until 22
                          // December, with an alignment worked out by hand for
                          // it, and flutter_map's runs the other way from
                          // Flutter's: every dot was 56px south of its place,
                          // 1.9km on a search of the city.
                          Marker(
                            key: ValueKey(p.slug),
                            point: LatLng(p.lat, p.lng),
                            width: pinBox.width,
                            height: pinBox.height,
                            child: MapPin(
                              place: p,
                              selected: p.slug == activeSlug,
                              clearTop: top,
                              onTap: () {
                                if (p.slug == activeSlug) {
                                  onOpen?.call(p);
                                } else {
                                  onActive?.call(p.slug);
                                }
                              },
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            if (offline || _tilesFailed)
              PositionedDirectional(
                bottom: 24,
                start: 8,
                child: IgnorePointer(
                  child: Container(
                    key: const ValueKey('map-offline'),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 6,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.92),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Text(
                      'الخريطة تحتاج إنترنت',
                      style: wainText(WainText.xs, color: WainColors.ink700),
                    ),
                  ),
                ),
              ),
            if (widget.interactive)
              PositionedDirectional(
                top: 8,
                start: 8,
                child: _MoveToggle(
                  engaged: _engaged,
                  onTap: () {
                    HapticFeedback.selectionClick();
                    setState(() => _engaged = !_engaged);
                  },
                ),
              ),
            PositionedDirectional(
              end: 0,
              bottom: 0,
              child: Semantics(
                container: true,
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 2,
                  ),
                  color: Colors.white.withValues(alpha: 0.85),
                  child: Text(
                    kAttributionAr,
                    style: wainText(WainText.s2xs, color: WainColors.ink600),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MoveToggle extends StatelessWidget {
  final bool engaged;
  final VoidCallback onTap;
  const _MoveToggle({required this.engaged, required this.onTap});

  @override
  Widget build(BuildContext context) {
    // The tap is given here too: the Semantics excludes the child's own, and a
    // screen reader's double tap needs an action (14 November review, A3).
    // And a stop of its own: with no other button beside it, it joined the
    // page's loose text, and the whole page was read as this switch.
    return Semantics(
      container: true,
      button: true,
      toggled: engaged,
      label: engaged ? 'ثبّت الخريطة' : 'حرّك الخريطة',
      excludeSemantics: true,
      onTap: onTap,
      child: HitArea(
        onTap: onTap,
        child: Material(
          key: const ValueKey('map-move'),
          color: engaged ? WainColors.ink900 : Colors.white,
          elevation: 2,
          shape: const StadiumBorder(),
          child: InkWell(
            customBorder: const StadiumBorder(),
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
              child: Text(
                engaged ? 'ثبّت الخريطة' : 'حرّك الخريطة',
                style: wainText(
                  WainText.xs,
                  weight: FontWeight.w600,
                  color: engaged ? Colors.white : WainColors.ink700,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A pin: a teardrop in the category's ink on a white ring, with a callout when
/// selected. On a touch device a first tap SELECTS and a second opens — the
/// same contract as the web's `selectedOnPress`, for the same reason: a finger
/// has no hover to preview with, and opening on first touch would make the
/// callout unreachable.
class MapPin extends StatelessWidget {
  final Place place;
  final bool selected;
  final VoidCallback onTap;

  /// The map's own controls reach this far down it; the callout stays below.
  final double clearTop;

  const MapPin({
    super.key,
    required this.place,
    required this.selected,
    required this.onTap,
    this.clearTop = 0,
  });

  @override
  Widget build(BuildContext context) {
    // No detector around the whole box, most of which is empty: it was opaque
    // once, and a tap up to 70px from the dot selected this pin while a drag
    // that started there never reached the map. Only the dot and the callout
    // answer; the rest of the box is not hit-tested at all.
    return Stack(
      alignment: Alignment.center,
      children: [
        if (selected) Positioned.fill(child: _callout(context)),
        // 48px around a 24px dot: Android's finger-sized target, and no
        // bigger (it was 40, under the guideline).
        Semantics(
          button: true,
          selected: selected,
          label: place.nameAr,
          child: GestureDetector(
            key: ValueKey('map-pin-${place.slug}'),
            behavior: HitTestBehavior.opaque,
            onTap: onTap,
            child: SizedBox.square(
              dimension: _pinTarget,
              child: Center(
                child: AnimatedScale(
                  scale: selected ? 1.25 : 1,
                  duration: const Duration(milliseconds: 150),
                  child: Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: WainColors.sea600,
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.white, width: 3),
                      boxShadow: WainShadows.md,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _callout(BuildContext context) {
    final camera = MapCamera.of(context);
    return CustomSingleChildLayout(
      delegate: _CalloutPlace(
        pin: camera.latLngToScreenOffset(LatLng(place.lat, place.lng)),
        map: camera.nonRotatedSize.width,
        top: clearTop,
      ),
      child: Semantics(
        container: true,
        button: true,
        child: GestureDetector(
          key: const ValueKey('map-callout'),
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: _pinTarget),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: WainColors.ink900.withValues(alpha: 0.95),
              borderRadius: BorderRadius.circular(WainRadius.xl),
              boxShadow: WainShadows.xl,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  place.nameAr,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: wainText(
                    WainText.s2xs,
                    weight: FontWeight.w600,
                    color: Colors.white,
                  ),
                ),
                Text(
                  place.areaAr,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: wainText(WainText.s2xs, color: WainColors.sand300),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Over the pin, or under it where the map has no room over it; and in from the
/// side of the map, which used to cut the name.
class _CalloutPlace extends SingleChildLayoutDelegate {
  /// Where the pin is on the map, how wide the map is, and its first free line.
  final Offset pin;
  final double map;
  final double top;
  const _CalloutPlace({
    required this.pin,
    required this.map,
    required this.top,
  });

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) =>
      BoxConstraints(
        maxWidth: _calloutWidth,
        maxHeight: constraints.maxHeight / 2 - _pinTarget / 2 - _gap,
      );

  @override
  Offset getPositionForChild(Size size, Size childSize) {
    // The box's own corner on the map; the pin is the middle of the box.
    final corner = pin - size.center(Offset.zero);
    final left = (pin.dx - childSize.width / 2).clamp(
      _gap,
      math.max(_gap, map - childSize.width - _gap),
    );
    final over = (size.height - _pinTarget) / 2 - _gap - childSize.height;
    final under = (size.height + _pinTarget) / 2 + _gap;
    return Offset(
      (left - corner.dx).clamp(0, size.width - childSize.width).toDouble(),
      corner.dy + over < top ? under : over,
    );
  }

  @override
  bool shouldRelayout(_CalloutPlace old) =>
      pin != old.pin || map != old.map || top != old.top;
}

/// Great-circle midpoint helper for tests and a stable default zoom.
double zoomForSpan(double latSpan, double lngSpan) {
  final span = math.max(latSpan, lngSpan);
  if (span <= 0) return 14;
  return (math.log(360 / span) / math.ln2).clamp(kMinZoom, 15).toDouble();
}
