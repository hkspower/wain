import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../ai/call_button.dart';
import '../ai/config.dart';
import '../data/find_moment.dart';
import '../share/hangout.dart' show msToNextKuwaitHour;
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/back_fab.dart';
import '../widgets/svg.dart';

/// /find — two halves: شوق's call on top, drawn as a phone with one big call
/// button (the web's, 2 October), and سالم's typed chat below. The web's
/// FindChoice.tsx, in the same order and words.
///
/// What both halves say follows the moment (data/find_moment.dart), and is
/// redrawn on each Kuwait hour so a screen left open does not go stale.
class FindScreen extends StatefulWidget {
  /// Tests fix the clock; the app reads it.
  final DateTime Function() now;
  const FindScreen({super.key, this.now = DateTime.now});

  @override
  State<FindScreen> createState() => _FindScreenState();
}

class _FindScreenState extends State<FindScreen> {
  late FindMoment _moment = findMomentNow(widget.now());
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _arm();
  }

  void _arm() {
    _timer?.cancel();
    _timer = Timer(
      Duration(milliseconds: msToNextKuwaitHour(widget.now()) + 1000),
      () {
        if (!mounted) return;
        setState(() => _moment = findMomentNow(widget.now()));
        _arm();
      },
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Light icons no more: the call half is sun-50 since the phone came in.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: kChromeOnLight,
      child: Stack(
        children: [
          // It scrolls, as the web does. Two halves fixed to the screen
          // shrank the phone to 0.72 at 390 and to 0.46 at 320, where its
          // call button came out 42 wide — a phone too small to be the point.
          // The page ends on سالم's dark half, and so does what lies past it:
          // the web paints the body below dark (data-dark-end). A bounce at
          // the bottom showing white under the dark half read as a seam, and
          // one at the top would show dark over the sun half — so no bounce.
          ColoredBox(
            color: WainColors.sea950,
            child: LayoutBuilder(
              builder: (context, box) => SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                child: Column(
                  children: [
                    _CallHalf(
                      key: const ValueKey('find-call'),
                      greeting: findGreeting(CallCopy.name, _moment),
                    ),
                    Stack(
                      clipBehavior: Clip.none,
                      children: [
                        SizedBox(
                          // Enough for his words and the button, no more: at
                          // half the screen his button was below the first
                          // screen of a phone (22 December).
                          height: (box.maxHeight * 0.38).clamp(300, 520),
                          child: _Half(
                            key: const ValueKey('find-type'),
                            // His name in the heading, as the web since
                            // 7 October; the role pill went with it there,
                            // because two «في الكويت» pills a screen apart
                            // read as a repeat. The app kept both until
                            // 14 October.
                            label: 'اكتب ل$kSalemName',
                            image: 'assets/img/salem.jpg',
                            background: WainColors.sea950,
                            tint: WainColors.sea950,
                            accent: WainColors.sea300,
                            body: findGreeting(kSalemName, _moment),
                            hint: CallCopy.typeHint,
                            action: FilledButton.icon(
                              key: const ValueKey('find-type-action'),
                              onPressed: () => context.push('/salem'),
                              style: FilledButton.styleFrom(
                                backgroundColor: WainColors.sea600,
                                // 56, not 48: on a short screen this block is
                                // scaled down to fit (the FittedBox below),
                                // and 48 came out 41.8 tall at 320 — under
                                // Android's finger-size guideline.
                                minimumSize: const Size(0, 56),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 28,
                                ),
                              ),
                              // The web's button carries IconSend: a send
                              // icon says «type», the way the handset says
                              // «call» on the half above.
                              icon: WainSvg.icon(
                                'send',
                                size: 20,
                                color: Colors.white,
                              ),
                              label: Text(
                                'ابدأ الكتابة',
                                style: wainText(
                                  WainText.base,
                                  weight: FontWeight.w600,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ),
                        ),
                        // The seam: «أو», decorative, on the seam itself —
                        // painted after the call half, so over it.
                        Positioned(
                          top: -22,
                          left: 0,
                          right: 0,
                          child: Center(
                            child: ExcludeSemantics(
                              child: Container(
                                width: 44,
                                height: 44,
                                alignment: Alignment.center,
                                decoration: const BoxDecoration(
                                  color: Colors.white,
                                  shape: BoxShape.circle,
                                  boxShadow: WainShadows.sm,
                                ),
                                child: Text(
                                  'أو',
                                  style: wainText(
                                    WainText.sm,
                                    weight: FontWeight.w700,
                                    color: WainColors.ink900,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
          PositionedDirectional(
            top: MediaQuery.paddingOf(context).top + 8,
            start: 8,
            child: const BackFab(),
          ),
        ],
      ),
    );
  }
}

/// شوق's half: her role, «كلّم شوق», a handset with her photo, name and one big
/// green call button with «اتصال» under it, and the greeting for this hour.
/// The web's FindChoice.tsx, the same order and words.
class _CallHalf extends StatelessWidget {
  final String greeting;
  const _CallHalf({super.key, required this.greeting});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: 'اتصال',
      child: ColoredBox(
        color: WainColors.sun50,
        child: SafeArea(
          bottom: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
            child: Center(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: SizedBox(
                  width: 312,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 6,
                        ),
                        decoration: BoxDecoration(
                          color: WainColors.sun100,
                          borderRadius: BorderRadius.circular(99),
                        ),
                        child: Text(
                          CallCopy.role,
                          style: wainText(
                            WainText.sm,
                            weight: FontWeight.w600,
                            color: WainColors.sun800,
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      Text(
                        'كلّم ${CallCopy.name}',
                        style: wainText(
                          WainText.s3xl,
                          weight: FontWeight.w700,
                          color: WainColors.ink900,
                        ),
                      ),
                      const SizedBox(height: 14),
                      const _Phone(),
                      const SizedBox(height: 14),
                      Text(
                        greeting,
                        key: const ValueKey('find-greeting'),
                        textAlign: TextAlign.center,
                        style: wainText(
                          WainText.base,
                          color: WainColors.ink700,
                          height: 1.6,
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
    );
  }
}

/// Small enough that both ways fit one phone screen, as on the web
/// (22 December, on request): at 236×446 «اكتب لسالم» started under the fold.
/// The call button did not shrink with it.
class _Phone extends StatelessWidget {
  const _Phone();

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const ValueKey('find-phone'),
      width: 160,
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: WainColors.ink900,
        borderRadius: BorderRadius.circular(32),
        boxShadow: [
          BoxShadow(
            color: WainColors.ink900.withValues(alpha: 0.22),
            blurRadius: 40,
            offset: const Offset(0, 18),
          ),
        ],
      ),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(24),
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(6, 10, 6, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ExcludeSemantics(
                child: Container(
                  width: 44,
                  height: 12,
                  decoration: BoxDecoration(
                    color: WainColors.ink900,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              ExcludeSemantics(
                child: ClipOval(
                  child: Image.asset(
                    'assets/img/shouq-face.jpg',
                    width: 56,
                    height: 56,
                    fit: BoxFit.cover,
                  ),
                ),
              ),
              const SizedBox(height: 4),
              Text(
                CallCopy.name,
                style: wainText(
                  WainText.lg,
                  weight: FontWeight.w700,
                  color: WainColors.ink900,
                ),
              ),
              Text(
                CallCopy.phoneLine,
                textAlign: TextAlign.center,
                style: wainText(WainText.xs, color: WainColors.ink600),
              ),
              const SizedBox(height: 10),
              ShouqCallButton(
                size: 92,
                color: WainColors.palm600,
                onTapped: () => context.go('/search'),
              ),
              const SizedBox(height: 4),
              ExcludeSemantics(
                child: Text(
                  'اتصال',
                  style: wainText(
                    WainText.lg,
                    weight: FontWeight.w700,
                    color: WainColors.palm700,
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

class _Half extends StatelessWidget {
  final String label;
  final String image;
  final Color background;
  final Color tint;
  final Color accent;
  final String body;
  final String hint;
  final Widget action;
  const _Half({
    super.key,
    required this.label,
    required this.image,
    required this.background,
    required this.tint,
    required this.accent,
    required this.body,
    required this.hint,
    required this.action,
  });

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: label,
      child: Container(
        width: double.infinity,
        color: background,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Image.asset(
              image,
              fit: BoxFit.cover,
              alignment: const Alignment(-0.3, -0.6),
            ),
            DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  // Lighter on request, as on the web: 10→40→65% (was
                  // 40→78→92), so the faces read as photographs. The text
                  // has its own shade below and a shadow on its letters.
                  colors: [
                    tint.withValues(alpha: 0.10),
                    tint.withValues(alpha: 0.40),
                    tint.withValues(alpha: 0.65),
                  ],
                ),
              ),
            ),
            // Under the words only: an ellipse that fades out well inside
            // the photo. The web measured 1.4:1 for the headline without it.
            Center(
              child: FractionallySizedBox(
                widthFactor: 1,
                heightFactor: 0.9,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: RadialGradient(
                      radius: 0.75,
                      colors: [
                        tint.withValues(alpha: 0.62),
                        tint.withValues(alpha: 0.35),
                        tint.withValues(alpha: 0),
                      ],
                      stops: const [0, 0.6, 1],
                    ),
                  ),
                ),
              ),
            ),
            SafeArea(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 360),
                    // On a short screen the block scales down as a whole
                    // rather than overflowing: each half is only half a phone.
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: SizedBox(
                        width: 312,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              label,
                              style: wainText(
                                WainText.s4xl,
                                weight: FontWeight.w700,
                                color: accent,
                              ).copyWith(shadows: _onPhoto),
                            ),
                            const SizedBox(height: 10),
                            Text(
                              body,
                              textAlign: TextAlign.center,
                              key: const ValueKey('find-greeting'),
                              style: wainText(
                                WainText.base,
                                color: Colors.white,
                                height: 1.7,
                              ).copyWith(shadows: _onPhoto),
                            ),
                            const SizedBox(height: 14),
                            action,
                            const SizedBox(height: 8),
                            Text(
                              hint,
                              style: wainText(
                                WainText.sm,
                                weight: FontWeight.w600,
                                color: Colors.white,
                              ).copyWith(shadows: _onPhoto),
                            ),
                          ],
                        ),
                      ),
                    ),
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

/// The web's `text-on-photo`: a tight dark edge and a wide soft one, on the
/// letters rather than as a layer over the picture.
const _onPhoto = [
  Shadow(color: Color(0x8C0D121C), offset: Offset(0, 1), blurRadius: 2),
  Shadow(color: Color(0x590D121C), blurRadius: 14),
];
