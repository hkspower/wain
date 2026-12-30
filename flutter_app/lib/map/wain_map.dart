/// The map: `flutter_map` over OpenStreetMap tiles, with the site's own pins,
/// dots, names and callout on it.
///
/// Using OSM's tiles directly is a different relationship from embedding their
/// page, and carries two obligations kept here exactly as `map-tiles.ts` keeps
/// them: attribution rendered ON the map, and modest use — tiles load only when
/// a map is on screen. If this app ever has real traffic, move off those tiles:
/// `--dart-define=WAIN_TILES=<url>` repoints it with no code change and `none`
/// removes the tile layer entirely (a pin-only canvas).
library;

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../app/online.dart';
import '../data/models.dart';
import '../data/text_kit.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/layout.dart';
import '../widgets/place_header.dart' show kSettingLabel;
import '../widgets/svg.dart';
import 'map_marks.dart';
import 'pins.dart';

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

/// Far enough out for Kuwait from top to bottom on the smallest map there is. At
/// 7 «الخيران» and the farms were held closer than their frame on a 320 phone,
/// and the lowest name lay under the credit.
const double kMinZoom = 6;
const double kMaxZoom = 19;

/// Kuwait City, for an empty frame.
const LatLng kKuwaitCity = LatLng(29.3759, 47.9774);

/// Kuwait City and Salmiya, where most of the guide is: what «الخريطة» opens on.
/// All 52 places at once is a country of dots; a question is always shown whole.
final LatLngBounds kTown = LatLngBounds(
  const LatLng(29.275, 47.905),
  const LatLng(29.4, 48.105),
);

/// The street picture, a step quieter than OpenStreetMap draws it, as the site
/// has it (`.map-tone` in globals.css). Its motorways are pink and red, and so
/// are our pins: at full strength a pin on the Fifth Ring was one more piece of
/// road. Over the picture only, in one pass; the pins are not in it.
///
/// The CSS filter's three steps as one matrix, each as the filter's standard
/// writes it; pins_test holds it to the colours a browser paints.
final ColorFilter kMapTone = () {
  const saturate = 0.55, contrast = 0.94, brightness = 1.05;
  const r = 0.213, g = 0.715, b = 0.072;
  const k = contrast * brightness;
  const lift = 127.5 * (1 - contrast) * brightness;
  List<double> row(int own) => [
    for (final (i, part) in const [r, g, b].indexed)
      k * (part * (1 - saturate) + (i == own ? saturate : 0)),
    0,
    lift,
  ];
  return ColorFilter.matrix([...row(0), ...row(1), ...row(2), 0, 0, 0, 1, 0]);
}();

/// A dot in a crowd becomes a pin by coming closer, up to here: this is a street
/// already, and places still on top of each other are at one address.
const double _crowdUntil = 16;

const double _calloutWidth = 224;
const double _gap = 6;

/// A finger's size, and Android's.
const double _finger = 48;

class WainMap extends StatefulWidget {
  final List<Place> places;
  final String? activeSlug;

  /// A place pointed at on the map, or null for the ground beside them.
  final ValueChanged<String?>? onActive;

  /// Open the place (a second tap on the chosen one, or a tap on its callout).
  final ValueChanged<Place>? onOpen;

  /// The place the page is about: a bigger pin with its name on black, and not a
  /// way to anywhere. Its callout had an arrow that led to the page it was on.
  final String? about;

  /// Null fills what it is given. In large text a map in a page is at least
  /// [_tallest]: the names and the button on it grow, and the land does not.
  final double? height;

  /// The map is the screen («الخريطة»): there is no page behind it for a finger
  /// to scroll, so it moves from the start, with no «حرّك الخريطة» and no
  /// corners of its own. The chosen place is a bigger pin with its name on
  /// black, and its card is at the foot; on a map in a page it says the rest of
  /// itself in a callout.
  final bool live;

  /// Pixels at the foot that something of the caller's covers: places are
  /// fitted into what is left, and the credit and the buttons stand above it.
  final double foot;

  /// What to open on, instead of every place.
  final LatLngBounds? start;

  /// Tests pass one to read the camera; the app lets the map own its own.
  final MapController? controller;

  const WainMap({
    super.key,
    required this.places,
    this.activeSlug,
    this.onActive,
    this.onOpen,
    this.about,
    this.height = 260,
    this.live = false,
    this.foot = 0,
    this.start,
    this.controller,
  });

  @override
  State<WainMap> createState() => _WainMapState();
}

/// One line of text as tall as the phone's text size makes it.
double _line(BuildContext context, double size, String step) =>
    (MediaQuery.textScalerOf(context).scale(size) * WainText.leading[step]!)
        .ceilToDouble();

/// How far down the map «حرّك الخريطة» reaches: it is drawn in the middle of a
/// 48px target, 8 from the top.
double _buttonBand(BuildContext context) {
  final drawn = 14 + _line(context, WainText.xs, 'xs');
  return 8 + math.max(drawn, (_finger + drawn) / 2) + _gap;
}

/// How tall the credit's strip is, in the corner of a map in a page.
double _strip(BuildContext context) =>
    4 + _line(context, WainText.s2xs, 's2xs');

/// Text large enough that what stands on a map takes more than its share of it:
/// a map in a page is then at least [_tallest], and its credit the short one.
bool _large(BuildContext context) =>
    MediaQuery.textScalerOf(context).scale(1) > 1.05;
const double _tallest = 300;

double _nameScale(BuildContext context) =>
    math.min(kNameMaxScale, MediaQuery.textScalerOf(context).scale(1));

class _WainMapState extends State<WainMap> with SingleTickerProviderStateMixin {
  late final MapController _ctl = widget.controller ?? MapController();
  late final AnimationController _glide = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 260),
  );
  VoidCallback? _step;
  bool _engaged = false;

  /// A tile failed to load: the map has no network behind it. Said in words
  /// over the background, which was otherwise a blank ground with pins on it.
  bool _tilesFailed = false;
  bool _lastOffline = false;

  @override
  void dispose() {
    _glide.dispose();
    super.dispose();
  }

  /// A different SET of places is a new answer and gets a new frame. The search
  /// screen keeps one map under a constant key, and the first camera is read
  /// once — so a new search drew its pins wherever the last search had left the
  /// camera, often entirely off-screen («قهوة» is the old town, «الخيران» ninety
  /// kilometres south). Only on a new set: refitting on every rebuild would yank
  /// the map back the moment the visitor dragged it.
  @override
  void didUpdateWidget(WainMap old) {
    super.didUpdateWidget(old);
    final was = [for (final p in old.places) p.slug].join(',');
    final now = [for (final p in widget.places) p.slug].join(',');
    if (was != now && widget.places.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _halt();
        final to = _fit().fit(_ctl.camera);
        _ctl.move(to.center, to.zoom);
      });
    } else if (widget.live &&
        widget.activeSlug != null &&
        widget.activeSlug != old.activeSlug) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _show(widget.activeSlug!);
      });
    }
  }

  /// The first line of the map that nothing of its own sits on.
  double get _top => widget.live ? _gap : _buttonBand(context);

  double? get _tall {
    final h = widget.height;
    return h == null || !_large(context) ? h : math.max(h, _tallest);
  }

  /// Room for a whole pin at every edge, and for what stands on the map. At the
  /// foot of a map in a page that is a name over the credit: the strip lay on the
  /// name of whatever stood lowest.
  EdgeInsets get _room {
    if (widget.live) {
      return EdgeInsets.fromLTRB(
        28,
        28 + pinHeadroom(kPinPx),
        28,
        28 + widget.foot,
      );
    }
    final here = widget.places.where((p) => p.slug == widget.about).firstOrNull;
    final name = nameBox(
      Spot(
        Offset.zero,
        approx: here?.coordsUnverified ?? false,
        // Any one line, where the page is about no place of its own.
        name: nameSize(here?.nameAr ?? 'وين', _nameScale(context)),
      ),
      kPinGrown,
    );
    final side = pinSide(kPinPx) + kPinEdgePx;
    final top = _top + pinHeadroom(kPinPx) + _gap;
    final foot = name.bottom + kNamePad + _strip(context);
    // Something is always left between them, or there is no view to work out.
    final fit = math.min(1.0, ((_tall ?? _tallest) - 64) / (top + foot));
    return EdgeInsets.fromLTRB(
      // The black box is 7 wider than the name at each end.
      math.max(side, 9 - name.left),
      top * fit,
      math.max(side, 9 + name.right),
      foot * fit,
    );
  }

  /// The view that holds the places, with every head on the map.
  CameraFit _fit() {
    final start = widget.start;
    if (start != null) return CameraFit.bounds(bounds: start, padding: _room);
    // About a street round them: two next to each other are not a view of one
    // wall. One place has no size to fit, and is shown at 14.
    final round = widget.places.length == 1 ? 0.0 : 0.003;
    final lat = [for (final p in widget.places) p.lat];
    final lng = [for (final p in widget.places) p.lng];
    return CameraFit.bounds(
      bounds: widget.places.isEmpty
          ? kTown
          : LatLngBounds(
              LatLng(
                lat.reduce(math.min) - round,
                lng.reduce(math.min) - round,
              ),
              LatLng(
                lat.reduce(math.max) + round,
                lng.reduce(math.max) + round,
              ),
            ),
      padding: _room,
      maxZoom: widget.places.length == 1 ? 14 : 15,
    );
  }

  void _halt() {
    _glide.stop();
    if (_step != null) _glide.removeListener(_step!);
    _step = null;
  }

  /// Moves the view there, about the one point the two views have in common, so
  /// a zoom does not swing. At once where motion is not wanted.
  void _glideTo(LatLng centre, double zoom) {
    _halt();
    final from = _ctl.camera;
    final to = from.clampZoom(zoom);
    if (MediaQuery.disableAnimationsOf(context)) {
      _ctl.move(centre, to);
      return;
    }
    final a = from.projectAtZoom(from.center, 0);
    final b = from.projectAtZoom(centre, 0);
    double shrunk(double z) => math.pow(2, from.zoom - z) - 1.0;
    _step = () {
      final t = Curves.easeOut.transform(_glide.value);
      final z = from.zoom + (to - from.zoom) * t;
      final f = to == from.zoom ? t : shrunk(z) / shrunk(to);
      _ctl.move(from.unprojectAtZoom(a + (b - a) * f, 0), z);
    };
    _glide
      ..addListener(_step!)
      ..forward(from: 0);
  }

  /// Slides the map until the chosen place can be read: its grown pin above the
  /// point, its name under it, clear of the cards. One that is cut by an edge
  /// moves only as far as that takes; one out of sight comes to the middle.
  void _show(String slug) {
    final p = widget.places.where((p) => p.slug == slug).firstOrNull;
    if (p == null) return;
    final camera = _ctl.camera;
    final at = camera.latLngToScreenOffset(LatLng(p.lat, p.lng));
    final size = camera.nonRotatedSize;
    final open = Offset.zero & Size(size.width, size.height - widget.foot);
    final room = Rect.fromLTRB(56, 76, open.right - 56, open.bottom - 32);
    if (room.width <= 0 || room.height <= 0) return;
    final to = open.contains(at)
        ? Offset(
            at.dx.clamp(room.left, room.right),
            at.dy.clamp(room.top, room.bottom),
          )
        : room.center;
    if (to == at) return;
    _glideTo(
      camera.screenOffsetToLatLng(size.center(Offset.zero) + (at - to)),
      camera.zoom,
    );
  }

  /// What a finger on a place means: the first chooses it, the second opens it,
  /// as on every map; a finger has no hover to look with first.
  void _press(int i) {
    final p = widget.places[i];
    final chosen = p.slug == widget.activeSlug;
    if (chosen && p.slug == widget.about) return;
    HapticFeedback.selectionClick();
    if (chosen) {
      widget.onOpen?.call(p);
    } else {
      widget.onActive?.call(p.slug);
    }
  }

  /// Several dots under one finger: closer, until they part. On a map inside a
  /// page it also lets go of the frame, or there would be no way back out.
  void _closer(List<Place> places) {
    HapticFeedback.selectionClick();
    if (!widget.live && !_engaged) setState(() => _engaged = true);
    final to = CameraFit.coordinates(
      coordinates: [for (final p in places) LatLng(p.lat, p.lng)],
      padding: _room + const EdgeInsets.all(20),
      // Not all the way down: two places at one address would be the tiles'
      // limit and still be two pins on a dot.
      maxZoom: 17,
    ).fit(_ctl.camera);
    // At least a step, or a crowd that already fills the room stays a crowd.
    _glideTo(to.center, math.max(to.zoom, _ctl.camera.zoom + 1));
  }

  /// The zoom buttons, about the chosen place while it is in view: about the
  /// middle of the map one press pushed it off the edge.
  void _zoom(int by) {
    HapticFeedback.selectionClick();
    final camera = _ctl.camera;
    final to = camera.clampZoom((camera.zoom + by).roundToDouble());
    final p = widget.places
        .where((p) => p.slug == widget.activeSlug)
        .firstOrNull;
    final at = p == null
        ? null
        : camera.latLngToScreenOffset(LatLng(p.lat, p.lng));
    _glideTo(
      at != null && (Offset.zero & camera.nonRotatedSize).contains(at)
          ? camera.focusedZoomCenter(at, to)
          : camera.center,
      to,
    );
  }

  @override
  Widget build(BuildContext context) {
    final places = widget.places;
    final live = widget.live;
    // Inside a scrolling page a live map takes every vertical drag that starts
    // on it, so the page stops scrolling under the visitor's thumb. Like the
    // web's static frame, it is still until asked: «حرّك الخريطة» turns
    // panning and zooming on, «ثبّت الخريطة» turns them off again. Pins answer
    // taps either way.
    final moves = live || _engaged;
    final offline = Provider.of<Online?>(context)?.offline ?? false;
    // Back online: the next tiles get a fresh chance to say otherwise.
    if (!offline && _lastOffline) _tilesFailed = false;
    _lastOffline = offline;
    final url = tileUrl;
    final map = Stack(
      children: [
        Positioned.fill(
          child: Semantics(
            container: true,
            label: places.length == 1
                ? 'خريطة ${places.first.nameAr}'
                : 'خريطة ${countAr(places.length, kPlacesCount)}',
            // The view is worked out before the map is drawn. Left to the
            // package, the first frame was Kuwait City for every map, and its
            // tiles were asked for before the right ones.
            child: LayoutBuilder(
              builder: (context, box) {
                final first = _fit().fit(
                  MapCamera(
                    crs: const Epsg3857(),
                    center: kKuwaitCity,
                    zoom: 11,
                    rotation: 0,
                    nonRotatedSize: box.biggest,
                    minZoom: kMinZoom,
                    maxZoom: kMaxZoom,
                  ),
                );
                return FlutterMap(
                  mapController: _ctl,
                  options: MapOptions(
                    initialCenter: first.center,
                    initialZoom: first.clampZoom(first.zoom),
                    minZoom: kMinZoom,
                    maxZoom: kMaxZoom,
                    backgroundColor: WainColors.sand100,
                    interactionOptions: InteractionOptions(
                      flags: moves
                          ? InteractiveFlag.all & ~InteractiveFlag.rotate
                          : InteractiveFlag.none,
                    ),
                    // On the tab a place is always the chosen one.
                    onTap: live ? null : (_, _) => widget.onActive?.call(null),
                    onPointerDown: (_, _) => _halt(),
                  ),
                  children: [
                    if (url.isNotEmpty)
                      ColorFiltered(
                        colorFilter: kMapTone,
                        child: TileLayer(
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
                      ),
                    if (places.isNotEmpty)
                      _Places(
                        places: places,
                        active: places.indexWhere(
                          (p) => p.slug == widget.activeSlug,
                        ),
                        about: places.indexWhere((p) => p.slug == widget.about),
                        inPage: !live,
                        still: !moves,
                        clearTop: _top,
                        clearFoot: live ? 0 : _strip(context),
                        onPress: _press,
                        onCrowd: _closer,
                      ),
                    if (live) _Zoom(foot: widget.foot + 8, onZoom: _zoom),
                  ],
                );
              },
            ),
          ),
        ),
        if (offline || _tilesFailed)
          // Over the credit, and short of the tab's own buttons. The site's own
          // words: what is missing, and that the places are still right.
          Positioned(
            left: 8,
            right: 72,
            bottom: 32 + widget.foot,
            child: IgnorePointer(
              child: Align(
                alignment: Alignment.centerLeft,
                child: Container(
                  key: const ValueKey('map-offline'),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.94),
                    borderRadius: BorderRadius.circular(WainRadius.xl),
                  ),
                  child: Text(
                    'صورة الشوارع ما وصلت، بس الدبابيس بمكانها',
                    style: wainText(
                      WainText.xs,
                      weight: FontWeight.w600,
                      color: WainColors.ink700,
                    ),
                  ),
                ),
              ),
            ),
          ),
        if (!live)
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
        // The page is right-to-left; geography, and a thumb, are not. As wide as
        // it needs and no wider than the map: in large text it ran off a small
        // phone with the name it is there to say.
        Positioned(
          left: live ? 8 : 0,
          right: live ? 72 : 0,
          bottom: live ? widget.foot + 8 : 0,
          child: Align(
            alignment: Alignment.bottomLeft,
            heightFactor: 1,
            // In large text the whole sentence took two lines and lay over the
            // places.
            child: _Credit(short: live || _large(context), pill: live),
          ),
        ),
      ],
    );
    if (live) return SizedBox(height: widget.height, child: map);
    // The line is drawn over the map, not round it: a border under a clipped
    // tile is not seen.
    return Container(
      height: _tall,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: WainColors.sand100,
        borderRadius: BorderRadius.circular(WainRadius.s3xl),
      ),
      foregroundDecoration: BoxDecoration(
        border: Border.all(color: WainColors.line),
        borderRadius: BorderRadius.circular(WainRadius.s3xl),
      ),
      child: map,
    );
  }
}

/// Whose data the picture is drawn from, which its licence asks for on the map
/// itself: a strip in the corner of a map in a page, and on the tab, over the
/// cards, the short form the site has there.
class _Credit extends StatelessWidget {
  final bool short, pill;
  const _Credit({required this.short, required this.pill});

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.88),
        borderRadius: pill ? BorderRadius.circular(99) : null,
      ),
      child: Text(
        short ? '© OpenStreetMap' : kAttributionAr,
        style: wainText(WainText.s2xs, color: WainColors.ink600),
      ),
    ),
  );
}

/// The places on the map: which are pins and which are dots at this size of it,
/// their names, and the callout of the chosen one.
///
/// Every place is always drawn, where it is. What a place is drawn as depends on
/// the zoom and not on where the map has been dragged to, so it is worked out
/// once per zoom and a drag only slides the one picture of them.
class _Places extends StatefulWidget {
  final List<Place> places;
  final int active, about;

  /// Not the tab: there are no cards at the foot to say the rest of the chosen
  /// place, or to say any of them to a screen reader.
  final bool inPage;

  /// The map does not move, so a name has to fit inside it, over the credit.
  final bool still;
  final double clearTop, clearFoot;
  final ValueChanged<int> onPress;
  final ValueChanged<List<Place>> onCrowd;
  const _Places({
    required this.places,
    required this.active,
    required this.about,
    required this.inPage,
    required this.still,
    required this.clearTop,
    required this.clearFoot,
    required this.onPress,
    required this.onCrowd,
  });

  @override
  State<_Places> createState() => _PlacesState();
}

class _PlacesState extends State<_Places> {
  Object? _key;
  List<Spot> _spots = const [];
  List<Mark> _marks = const [];
  Widget _drawn = const SizedBox.shrink();

  /// From the picture's own corner to the map's.
  Offset _shift = Offset.zero;

  bool get _callout =>
      widget.inPage && widget.active >= 0 && widget.active != widget.about;
  double get _grown => _callout ? kPinHoverScale : kPinGrown;

  void _lay(MapCamera camera, double textScale) {
    final places = widget.places;
    final at = [
      for (final p in places) camera.getOffsetFromOrigin(LatLng(p.lat, p.lng)),
    ];
    final size = camera.nonRotatedSize;
    // Measured from the first place and not from the map's corner, so that a
    // drag changes the shift and nothing else.
    _shift = widget.still ? Offset.zero : at.first;
    final key = (
      camera.zoom,
      [for (final p in places) p.slug].join(','),
      widget.active,
      _callout,
      textScale,
      widget.still ? (at.first, size, widget.clearFoot) : null,
    );
    if (key == _key) return;
    _key = key;
    _spots = [
      for (final (i, p) in places.indexed)
        Spot(
          at[i] - _shift,
          approx: p.coordsUnverified,
          // The one a callout names says its name there.
          name: _callout && i == widget.active
              ? null
              : nameSize(p.nameAr, textScale),
        ),
    ];
    _marks = layMarks(
      _spots,
      active: widget.active,
      grown: _grown,
      frame: widget.still
          ? Size(size.width, size.height - widget.clearFoot)
          : null,
    );
    _drawn = RepaintBoundary(
      child: MapMarks(
        places: places,
        spots: _spots,
        marks: _marks,
        active: widget.active,
        grown: _grown,
        textScale: textScale,
        about: widget.about,
        onPress: widget.inPage ? (i) => widget.onPress(i) : null,
      ),
    );
  }

  ({int i, List<int> crowd})? _meant(Offset at) =>
      markAt(_spots, _marks, at - _shift, active: widget.active, grown: _grown);

  @override
  Widget build(BuildContext context) {
    final camera = MapCamera.of(context);
    _lay(camera, _nameScale(context));
    final active = widget.active;
    return Stack(
      fit: StackFit.expand,
      children: [
        if (widget.inPage && active >= 0) _ring(_spots[active]),
        Transform.translate(offset: _shift, child: _drawn),
        // One pair of hands for all of them, over the drawing. A place answers
        // where `markAt` says it does, and the ground between them is the map's.
        GestureDetector(
          key: const ValueKey('map-places'),
          excludeFromSemantics: true,
          onTapUp: (d) {
            final hit = _meant(d.localPosition);
            if (hit == null) return;
            // Three dots under one finger are not a choice. Closer, they are.
            if (hit.crowd.length > 2 && camera.zoom < _crowdUntil) {
              widget.onCrowd([for (final i in hit.crowd) widget.places[i]]);
            } else {
              widget.onPress(hit.i);
            }
          },
          child: CustomPaint(
            size: Size.infinite,
            painter: _Touch((at) => _meant(at) != null),
          ),
        ),
        if (_callout)
          _Callout(
            place: widget.places[active],
            at: _spots[active].at + _shift,
            map: camera.nonRotatedSize,
            top: widget.clearTop,
            onTap: () => widget.onPress(active),
          ),
      ],
    );
  }

  /// What the chosen pin stands on: sun, the colour of what is chosen, in a thin
  /// black line, which is what shows on a light street map and on its own yellow
  /// roads (PinRing in LogoPin.tsx). Round the point, because the point is what a
  /// pin names. A place that is only the right area has none, so round its head.
  Widget _ring(Spot s) {
    final size = kPinPx * _grown;
    final across = s.approx ? size + 12 : size * 0.75;
    return Positioned.fromRect(
      key: const ValueKey('map-ring'),
      rect: Rect.fromCircle(center: s.at + _shift, radius: across / 2 + 1),
      child: IgnorePointer(
        child: DecoratedBox(
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: WainColors.ink900),
          ),
          child: Padding(
            padding: const EdgeInsets.all(1),
            child: DecoratedBox(
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(color: WainColors.sun300, width: 4),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Draws nothing: it is touched where a place is and nowhere else.
class _Touch extends CustomPainter {
  final bool Function(Offset at) here;
  const _Touch(this.here);

  @override
  bool hitTest(Offset position) => here(position);

  @override
  void paint(Canvas canvas, Size size) {}

  @override
  bool shouldRepaint(_Touch old) => false;
}

/// «+» and «−» on the tab: a pinch takes two fingers, and the hand that holds the
/// phone has one.
class _Zoom extends StatelessWidget {
  final double foot;
  final ValueChanged<int> onZoom;
  const _Zoom({required this.foot, required this.onZoom});

  @override
  Widget build(BuildContext context) {
    final zoom = MapCamera.of(context).zoom;
    Widget button(int by, String key, String label, String icon) {
      final can = by > 0 ? zoom < kMaxZoom : zoom > kMinZoom;
      final onTap = can ? () => onZoom(by) : null;
      return Semantics(
        container: true,
        button: true,
        enabled: can,
        label: label,
        excludeSemantics: true,
        onTap: onTap,
        child: InkWell(
          key: ValueKey(key),
          onTap: onTap,
          child: SizedBox.square(
            dimension: _finger,
            child: Center(
              child: Opacity(
                opacity: can ? 1 : 0.4,
                child: WainSvg.icon(icon, size: 20, color: WainColors.ink900),
              ),
            ),
          ),
        ),
      );
    }

    return Positioned(
      right: 12,
      bottom: foot,
      width: _finger,
      child: Material(
        color: Colors.white,
        elevation: 2,
        shadowColor: WainColors.ink900.withValues(alpha: 0.3),
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(
          side: const BorderSide(color: WainColors.line),
          borderRadius: BorderRadius.circular(WainRadius.xl),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            button(1, 'map-zoom-in', 'تكبير الخريطة', 'plus'),
            const Divider(height: 1, color: WainColors.line),
            button(-1, 'map-zoom-out', 'تصغير الخريطة', 'minus'),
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
                  color: engaged ? Colors.white : WainColors.ink900,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Said on the callout of a place whose pin is over its area, not on its door
/// (`APPROX_PIN` in place-words.ts).
const String kApproxPin = 'الدبوس على المنطقة تقريباً';

/// The chosen place's name and what decides an outing, over its pin on a map in
/// a page. A tap on it opens the place, as a second one on the pin does.
class _Callout extends StatelessWidget {
  final Place place;

  /// Where the place is on the map, how big the map is, and its first free line.
  final Offset at;
  final Size map;
  final double top;
  final VoidCallback onTap;
  const _Callout({
    required this.place,
    required this.at,
    required this.map,
    required this.top,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final quiet = wainText(WainText.s2xs, color: WainColors.sand300);
    final head = headOf(
      Spot(at, approx: place.coordsUnverified),
      kPinHoverScale,
    );
    return CustomSingleChildLayout(
      delegate: _CalloutPlace(
        x: head.at.dx,
        above: head.at.dy - head.r - _gap,
        below: math.max(head.at.dy + head.r, at.dy) + _gap,
        top: top,
      ),
      child: Semantics(
        container: true,
        button: true,
        child: GestureDetector(
          key: const ValueKey('map-callout'),
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: _finger),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: WainColors.ink900.withValues(alpha: 0.95),
              borderRadius: BorderRadius.circular(WainRadius.xl),
              boxShadow: WainShadows.xl,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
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
                        '${place.areaAr} · ${kSettingLabel[place.setting]} · '
                        '${kPriceLabel[place.priceLevel]}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: quiet,
                      ),
                      if (place.coordsUnverified)
                        Text(
                          kApproxPin,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: quiet.copyWith(color: WainColors.sun300),
                        ),
                    ],
                  ),
                ),
                if (place.rating != null) ...[
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(99),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        WainSvg.icon(
                          'star',
                          size: 12,
                          color: WainColors.sun300,
                        ),
                        const SizedBox(width: 2),
                        Text(
                          toArabicNumber(place.rating!),
                          style: wainText(
                            WainText.s2xs,
                            weight: FontWeight.w600,
                            color: Colors.white,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(width: 8),
                WainSvg.icon('go', size: 14, color: WainColors.sand300),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Over the pin's head, or under its tip where the map has no room over it; and
/// in from the side of the map, which used to cut the name.
class _CalloutPlace extends SingleChildLayoutDelegate {
  /// The head's middle, and the lines over and under the pin.
  final double x, above, below;

  /// The map's first free line.
  final double top;
  const _CalloutPlace({
    required this.x,
    required this.above,
    required this.below,
    required this.top,
  });

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) =>
      BoxConstraints(
        maxWidth: math.min(
          _calloutWidth,
          math.max(0, constraints.maxWidth - 2 * _gap),
        ),
        maxHeight: constraints.maxHeight,
      );

  @override
  Offset getPositionForChild(Size size, Size childSize) => Offset(
    (x - childSize.width / 2).clamp(
      _gap,
      math.max(_gap, size.width - childSize.width - _gap),
    ),
    above - childSize.height < top ? below : above - childSize.height,
  );

  @override
  bool shouldRelayout(_CalloutPlace old) =>
      x != old.x || above != old.above || below != old.below || top != old.top;
}
