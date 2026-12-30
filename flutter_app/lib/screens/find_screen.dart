import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../ai/call_button.dart';
import '../ai/config.dart';
import '../app/shell.dart' show openTab;
import '../data/find_moment.dart';
import '../share/hangout.dart' show msToNextKuwaitHour;
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/layout.dart';
import '../widgets/svg.dart';

/// شوق's tab — two halves: her call on top, drawn as a phone with one big call
/// button (the web's, 2 October), and سالم's typed chat below. The web's
/// FindChoice.tsx, in the same order and words; it was the page /find until
/// 23 December.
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
    return ListView(
      padding: EdgeInsets.zero,
      children: [
        PageColumn(
          maxWidth: 560,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _CallHalf(
                key: const ValueKey('find-call'),
                greeting: findGreeting(CallCopy.name, _moment),
              ),
              const SizedBox(height: 8),
              _TypeHalf(
                key: const ValueKey('find-type'),
                greeting: findGreeting(kSalemName, _moment),
              ),
            ],
          ),
        ),
      ],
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
      explicitChildNodes: true,
      label: 'اتصال',
      child: Container(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
        decoration: BoxDecoration(
          color: WainColors.sun100,
          borderRadius: BorderRadius.circular(WainRadius.s3xl),
        ),
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                CallCopy.role,
                style: wainText(
                  WainText.sm,
                  weight: FontWeight.w600,
                  color: WainColors.ink900,
                ),
              ),
            ),
            const SizedBox(height: 8),
            Semantics(
              header: true,
              child: Text(
                'كلّم ${CallCopy.name}',
                style: wainText(
                  WainText.s3xl,
                  weight: FontWeight.w700,
                  color: WainColors.ink900,
                ),
              ),
            ),
            const SizedBox(height: 12),
            const _Phone(),
            const SizedBox(height: 12),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 320),
              child: Text(
                greeting,
                key: const ValueKey('find-greeting'),
                textAlign: TextAlign.center,
                style: wainText(
                  WainText.base,
                  color: WainColors.ink700,
                  height: 1.6,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// سالم's half: his face, his name in the heading, the same greeting with only
/// the name changed, and the way to his chat, which is the tab beside this one.
///
/// It was his photograph the width of the screen under a dark shade, with the
/// words over his face, until the page took the cream and the sun (23 December).
class _TypeHalf extends StatelessWidget {
  final String greeting;
  const _TypeHalf({super.key, required this.greeting});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      explicitChildNodes: true,
      // His name in the heading, as the web since 7 October; the role pill went
      // with it there, because two «في الكويت» pills a screen apart read as a
      // repeat.
      label: 'اكتب ل$kSalemName',
      child: Panel(
        radius: WainRadius.s3xl,
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                ExcludeSemantics(
                  child: ClipOval(
                    child: Image.asset(
                      'assets/img/salem-face.jpg',
                      width: 56,
                      height: 56,
                      fit: BoxFit.cover,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          'اكتب ل$kSalemName',
                          style: wainText(
                            WainText.xl,
                            weight: FontWeight.w700,
                            color: WainColors.ink900,
                          ),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        greeting,
                        key: const ValueKey('find-greeting'),
                        style: wainText(
                          WainText.sm,
                          color: WainColors.ink600,
                          height: 1.6,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            // A send icon says «type», the way the handset says «call» on the
            // half above.
            FilledButton.icon(
              key: const ValueKey('find-type-action'),
              onPressed: () => openTab(GoRouter.of(context), '/salem'),
              style: primaryButton(),
              icon: WainSvg.icon('send', size: 18, color: Colors.white),
              label: const Text('ابدأ الكتابة'),
            ),
          ],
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
              ShouqCallButton(size: 92, onTapped: () => context.go('/search')),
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
