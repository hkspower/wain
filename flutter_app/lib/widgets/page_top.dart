import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import 'back_fab.dart';
import 'layout.dart';

/// The top of every screen that is not a tab's own: the way back at one end and
/// the logo at the other, on a row the screen starts below, so at rest it
/// covers nothing (`PageTop.tsx`; 23 December, the look the owner picked).
///
/// A place's page had the button on its picture for a day (22 December): the
/// row over it was empty then, and the name started that much lower. The row
/// carries the logo now, as in the look he picked after it.
class PageTop extends StatelessWidget {
  static const double height = 56;

  final Widget child;

  /// Where back goes with nothing of ours to go back to (BackFab).
  final String fallback;
  const PageTop({super.key, required this.child, this.fallback = '/'});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        SizedBox(
          key: const ValueKey('page-top'),
          height: height,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                BackFab(fallback: fallback),
                const HomeLogo(),
              ],
            ),
          ),
        ),
        Expanded(child: child),
      ],
    );
  }
}

/// The logo as the way home, which is what it is on the site.
class HomeLogo extends StatelessWidget {
  const HomeLogo({super.key});

  void _home(BuildContext context) {
    HapticFeedback.selectionClick();
    context.go('/');
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      key: const ValueKey('home-logo'),
      button: true,
      label: 'وين — الصفحة الرئيسية',
      excludeSemantics: true,
      onTap: () => _home(context),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => _home(context),
        child: const SizedBox(
          height: 48,
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: 6),
            child: Center(widthFactor: 1, child: WainLogo()),
          ),
        ),
      ),
    );
  }
}
