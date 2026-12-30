import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../data/catalogue.dart';
import '../data/home_hero.g.dart';
import '../data/landmark_gate.dart';
import '../data/landmarks.g.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/landmarks_show.dart';
import '../widgets/layout.dart';
import '../widgets/place_card.dart';
import '../widgets/svg.dart';
import 'search_screen.dart' show kFocusSearch;

/// The first tab, «الأماكن»: the search box on top, then the picture with its
/// sun as the «إلى وين؟» button, «معالم الكويت» one landmark at a time
/// (LandmarksShow), the featured places, how it works, and the way to every
/// place. The sun is one navigation, to شوق's tab, where you call or type.
/// The slideshow waits for its real pictures, as on the web (app/page.tsx):
/// drawn stand-ins are not shipped as the «realistic» pictures the owner
/// asked for. All or nothing — half real and half drawn would be worse than
/// no section (landmark_gate.dart). `--dart-define=WAIN_SHOW_STANDINS=true`
/// shows them in a build meant for looking at. A getter, so the gate's switch
/// is read when the home is built rather than once at start-up.
bool get kShowLandmarks => kLandmarks.every(shownPicture);

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        // The box stays while the page scrolls: search was a tab of its own
        // until 23 December and is in this one now. It covers nothing of the
        // picture, which keeps its own wordmark right under it, so there is no
        // logo beside the box.
        const _SearchBar(),
        Expanded(
          child: ListView(
            padding: EdgeInsets.zero,
            children: [
              const _Hero(),
              if (kShowLandmarks) const LandmarksShow(),
              const Stops(child: _Featured()),
              const Stops(child: _HowItWorks()),
              const Stops(child: _Cta()),
            ],
          ),
        ),
      ],
    );
  }
}

/// The search box as a way to /search, which opens with its own box ready to
/// type in. Not a second live box: what is typed is answered on that page.
class _SearchBar extends StatelessWidget {
  const _SearchBar();

  static const hint = 'دوّر على مكان أو جو…';

  @override
  Widget build(BuildContext context) {
    void open() {
      HapticFeedback.selectionClick();
      context.go('/search', extra: kFocusSearch);
    }

    return Padding(
      padding: pageGutter(context).copyWith(top: 6, bottom: 8),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Semantics(
            key: const ValueKey('home-search'),
            button: true,
            label: 'ابحث في كل محتوى وين',
            excludeSemantics: true,
            onTap: open,
            child: Material(
              color: Colors.white,
              shape: const StadiumBorder(
                side: BorderSide(color: WainColors.lineControl),
              ),
              child: InkWell(
                customBorder: const StadiumBorder(),
                onTap: open,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 8,
                    ),
                    child: Row(
                      children: [
                        WainSvg.icon(
                          'search',
                          size: 20,
                          color: WainColors.ink500,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            hint,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: wainText(
                              WainText.base,
                              color: WainColors.ink500,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The owner's picture (brand-source/home-hero.png, shipped by
/// `npm run home-hero`), as on the web (HomeHero.tsx): never cropped, its
/// wordmark and question part of the picture, its sun the button. Everything
/// on it is placed in the picture's own fractions from home_hero.g.dart, so it
/// lands on the same spot at every size.
///
/// Full width on every screen, a tablet included (Android 16 may lay one out
/// whatever the manifest says) — the web's rule, since 2 October.
class _Hero extends StatelessWidget {
  const _Hero();

  @override
  Widget build(BuildContext context) {
    // A tablet scrolls through a tall picture rather than seeing it stand at
    // the screen's height between bands of its edge colours, as it did first.
    final pw = MediaQuery.sizeOf(context).width;
    final ph = pw * kHomeHeroHeight / kHomeHeroWidth;
    final picture = Image.asset(
      kHomeHeroAsset,
      width: pw,
      height: ph,
      fit: BoxFit.fill,
      excludeFromSemantics: true,
      gaplessPlayback: true,
    );
    return SizedBox(
      width: pw,
      height: ph,
      child: Stack(
        children: [
          // The picture says both; these say them to a screen reader.
          Semantics(
            container: true,
            header: true,
            label: 'وين — وين الطلعة اليوم؟',
            child: picture,
          ),
          _Sun(pw: pw, ph: ph),
        ],
      ),
    );
  }
}

class _Sun extends StatefulWidget {
  final double pw, ph;
  const _Sun({required this.pw, required this.ph});

  @override
  State<_Sun> createState() => _SunState();
}

class _SunState extends State<_Sun> with SingleTickerProviderStateMixin {
  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2600),
  )..repeat();

  /// The sun as one round button (3 October, as on the web): a rim at rest,
  /// and under the finger it sinks with a haptic tap. Held for at least
  /// [_pressHold] so a tap that navigates is still seen.
  bool _pressed = false;
  DateTime _since = DateTime.fromMillisecondsSinceEpoch(0);
  static const _pressHold = Duration(milliseconds: 140);

  void _down() {
    _since = DateTime.now();
    setState(() => _pressed = true);
    HapticFeedback.mediumImpact();
  }

  void _up() {
    final left = _pressHold - DateTime.now().difference(_since);
    if (left <= Duration.zero) {
      if (mounted) setState(() => _pressed = false);
    } else {
      Future.delayed(left, () {
        if (mounted) setState(() => _pressed = false);
      });
    }
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pw = widget.pw, ph = widget.ph;
    final d = 2 * kHomeHeroSunR * pw;
    final left = (kHomeHeroSunX - kHomeHeroSunR) * pw;
    final top = kHomeHeroSunY * ph - kHomeHeroSunR * pw;
    // The label's box, in the sun's own coordinates.
    final label = Rect.fromLTRB(
      kHomeHeroLabel.left * pw - left,
      kHomeHeroLabel.top * ph - top,
      kHomeHeroLabel.right * pw - left,
      kHomeHeroLabel.bottom * ph - top,
    );
    return Positioned(
      left: left,
      top: top,
      width: d,
      height: d,
      child: Semantics(
        key: const ValueKey('home-sun'),
        container: true,
        button: true,
        label: 'إلى وين؟ — اكتب أو كلّم شوق',
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: (_) => _down(),
          onTapUp: (_) => _up(),
          onTapCancel: _up,
          onTap: () => context.go('/callcenter'),
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              // A ring that breathes out from the rim, so the sun reads as
              // something to press — a ring, not a fill, or it would wash yellow
              // over the Kuwait Towers in front of it. Off under reduced motion.
              if (!MediaQuery.disableAnimationsOf(context) && !_pressed)
                Positioned.fill(
                  child: AnimatedBuilder(
                    animation: _pulse,
                    builder: (_, _) {
                      final v = (_pulse.value / 0.7).clamp(0.0, 1.0);
                      return Transform.scale(
                        scale: 0.92 + 0.2 * v,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: WainColors.sun200.withValues(
                                alpha: 0.7 * (1 - v),
                              ),
                              width: 4,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              // The face: a light rim at rest; pressed, a shade from the top and
              // the rim dimmed — the disc sinking. It had a shadow under it at
              // rest, as the web's has, and a box with nothing in it lets its
              // shadow through (the web's does not): the sun was a dull orange,
              // and the towers in front of it grey, from 3 October.
              Positioned.fill(
                child: AnimatedContainer(
                  key: const ValueKey('home-sun-face'),
                  duration: Duration(milliseconds: _pressed ? 60 : 160),
                  curve: Curves.easeOut,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: WainColors.sand50.withValues(
                        alpha: _pressed ? 0.2 : 0.55,
                      ),
                      width: 0.005 * pw,
                    ),
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [
                        WainColors.ink900.withValues(alpha: _pressed ? 0.3 : 0),
                        WainColors.ink900.withValues(
                          alpha: _pressed ? 0.06 : 0,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              Positioned.fromRect(
                rect: label,
                child: ExcludeSemantics(
                  child: AnimatedScale(
                    key: const ValueKey('home-sun-label'),
                    scale: _pressed && !MediaQuery.disableAnimationsOf(context)
                        ? 0.95
                        : 1,
                    duration: Duration(milliseconds: _pressed ? 60 : 220),
                    curve: _pressed ? Curves.easeOut : Curves.easeOutBack,
                    // As large as the phone's text asks for, up to the part of
                    // the disc that nothing in the picture stands in front of.
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            'إلى وين؟',
                            maxLines: 1,
                            style: wainText(
                              math.max(20.0, 0.062 * pw),
                              weight: FontWeight.w700,
                              color: WainColors.ink900,
                            ),
                          ),
                          SizedBox(height: 0.02 * pw),
                          Container(
                            padding: EdgeInsets.symmetric(
                              horizontal: 0.048 * pw,
                              vertical: 0.012 * pw,
                            ),
                            decoration: BoxDecoration(
                              color: WainColors.ink900,
                              borderRadius: BorderRadius.circular(99),
                            ),
                            child: Text(
                              'ابدأ',
                              style: wainText(
                                math.max(11.0, 0.034 * pw),
                                weight: FontWeight.w600,
                                color: WainColors.sun100,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Featured extends StatelessWidget {
  const _Featured();

  @override
  Widget build(BuildContext context) {
    // Three, not all six: at a full-width card each, six were 876px of list
    // between the hero and the rest of the page (22 December, on request).
    // «شوف الكل» above them is the way to the others.
    final featured = featuredPlaces().take(3);
    return Container(
      color: WainColors.sand50,
      padding: pageGutter(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // A heading on the start side: «شوف الكل» stood alone at the end,
          // a link to «all» of nothing named (3 October, as on the web).
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                child: Semantics(
                  header: true,
                  child: Text(
                    'أماكن ما تنقال عنها لا',
                    style: wainText(
                      WainText.xl,
                      weight: FontWeight.w700,
                      color: WainColors.ink900,
                    ),
                  ),
                ),
              ),
              TextButton(
                onPressed: () => context.go('/explore'),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'شوف الكل',
                      style: wainText(
                        WainText.sm,
                        weight: FontWeight.w600,
                        color: WainColors.ink900,
                      ),
                    ),
                    const SizedBox(width: 6),
                    WainSvg.icon('go', size: 16, color: WainColors.ink900),
                  ],
                ),
              ),
            ],
          ),
          // A vertical list of full-width cards, one place after another, as on
          // the phone mock-up (design canvas, 22 December). The home scrolls as a
          // whole, so no inner scroll view is needed here.
          for (final place in featured) ...[
            const SizedBox(height: 12),
            PlaceCard(place: place, shareable: true, fill: false),
          ],
        ],
      ),
    );
  }
}

class _HowItWorks extends StatelessWidget {
  const _HowItWorks();

  static const _steps = [
    (
      '١',
      'compass',
      'قول وين تبي',
      'اضغط على «إلى وين؟» واختر: تكتب اسم المكان أو تكلّم شوق.',
    ),
    (
      '٢',
      'sparkle',
      'اختر الجو',
      'معالم، مطاعم، قهوة، بحر أو أسواق — كل وحدة ولها وقتها.',
    ),
    (
      '٣',
      'car',
      'يالله نروح',
      'رسّلها للربع بالوقت والموقع — ما بقى شي يتناقش فيه.',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return Container(
      color: WainColors.sand100,
      padding: pageGutter(context),
      child: Column(
        children: [
          Semantics(
            header: true,
            child: Text(
              'كيف يشتغل وين؟',
              style: wainText(
                WainText.s2xl,
                weight: FontWeight.w700,
                color: WainColors.ink900,
              ),
            ),
          ),
          const SizedBox(height: 14),
          Panel(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                for (var i = 0; i < _steps.length; i++) ...[
                  if (i > 0) const Divider(height: 1, color: WainColors.line),
                  Padding(
                    padding: const EdgeInsets.all(14),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        IconTile(_steps[i].$2, iconSize: 24),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text.rich(
                                TextSpan(
                                  children: [
                                    TextSpan(
                                      text: _steps[i].$1,
                                      style: wainText(
                                        WainText.sm,
                                        weight: FontWeight.w600,
                                        color: WainColors.sand700,
                                      ),
                                    ),
                                    TextSpan(
                                      text: ' · ${_steps[i].$3}',
                                      style: wainText(
                                        WainText.lg,
                                        weight: FontWeight.w600,
                                        color: WainColors.ink900,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                _steps[i].$4,
                                style: wainText(
                                  WainText.sm,
                                  color: WainColors.ink500,
                                  height: 1.6,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Cta extends StatelessWidget {
  const _Cta();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: pageGutter(context).copyWith(bottom: 16),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
        // The sea is the one big box on a page, and what is on it is black.
        decoration: BoxDecoration(
          color: WainColors.sea400,
          borderRadius: BorderRadius.circular(WainRadius.s3xl),
        ),
        child: Column(
          children: [
            Text(
              'بعدك تسأل «وين نروح»؟',
              textAlign: TextAlign.center,
              style: wainText(
                WainText.s3xl,
                weight: FontWeight.w700,
                color: WainColors.ink900,
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'خلّ الجروب يرتاح — لقِ طلعة الليلة في أقل من دقيقة.',
              textAlign: TextAlign.center,
              style: wainText(WainText.base, color: WainColors.ink900),
            ),
            const SizedBox(height: 24),
            Material(
              color: WainColors.ink900,
              borderRadius: BorderRadius.circular(WainRadius.s2xl),
              child: InkWell(
                borderRadius: BorderRadius.circular(WainRadius.s2xl),
                onTap: () => context.go('/explore'),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 28,
                    vertical: 12,
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Flexible(
                        child: Text(
                          'استكشف الأماكن',
                          textAlign: TextAlign.center,
                          style: wainText(
                            WainText.lg,
                            weight: FontWeight.w600,
                            color: Colors.white,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      WainSvg.icon('go', size: 20, color: Colors.white),
                    ],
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
