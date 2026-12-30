/// The frame around the four tabs, the site's own (`AppTabBar.tsx`): الأماكن,
/// الخريطة, شوق, سالم, and «طلباتي» on a device that holds an order. A place, a
/// shortlist and the static pages open over it, on the root navigator.
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../orders/order_store.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/svg.dart';

/// The branches, in router.dart's order.
abstract final class WainTab {
  static const places = 0;
  static const map = 1;
  static const shouq = 2;
  static const salem = 3;
  static const orders = 4;
}

class _Tab {
  final String label;
  final String icon;
  const _Tab(this.label, this.icon);
}

/// «الأماكن» is the list and everything the list does: the home page, a
/// category, a search. They were three tabs over three pages that listed the
/// same places (23 December, «make one page app for wain»).
const _tabs = [
  _Tab('الأماكن', 'home'),
  _Tab('الخريطة', 'map'),
  _Tab('شوق', 'call'),
  _Tab('سالم', 'chat'),
];
const _ordersTab = _Tab('طلباتي', 'bag');

/// Re-tapping the tab you are already on, at its start: back to the top, the
/// way every native tab bar answers it. The tab's page listens; the bar only
/// announces.
class _Reselect extends ChangeNotifier {
  int index = -1;
  void announce(int i) {
    index = i;
    notifyListeners();
  }
}

final _reselect = _Reselect();

/// Wraps a tab root: when its tab is tapped again, its primary scroll view
/// returns to the top. The map has none, and سالم's chat scrolls by a controller
/// of its own, being at its newest line and not at its top when it is at rest;
/// on those two a second tap changes nothing.
class ReselectScrollsToTop extends StatefulWidget {
  final int index;
  final Widget child;
  const ReselectScrollsToTop({
    super.key,
    required this.index,
    required this.child,
  });

  @override
  State<ReselectScrollsToTop> createState() => _ReselectScrollsToTopState();
}

class _ReselectScrollsToTopState extends State<ReselectScrollsToTop> {
  @override
  void initState() {
    super.initState();
    _reselect.addListener(_onReselect);
  }

  @override
  void dispose() {
    _reselect.removeListener(_onReselect);
    super.dispose();
  }

  void _onReselect() {
    if (_reselect.index != widget.index) return;
    final c = PrimaryScrollController.maybeOf(context);
    if (c == null || !c.hasClients) return;
    final reduce = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduce) {
      c.jumpTo(0);
    } else {
      c.animateTo(
        0,
        duration: const Duration(milliseconds: 350),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// The page that was open over the tabs when one of them was switched to from
/// it: «اسأل سالم» on an invitation, «اكتب لسالم» on a call placed from a place.
///
/// سالم was pushed over that page until he became a tab (23 December), and back
/// returned to it. Switching tabs drops what is over them, so it is remembered
/// here and put back when the visitor comes back from him. A second chat pushed
/// over it is not the way: two of them kept a copy each of one conversation and
/// saved over each other (app-salem#4, 12 November).
final Expando<String> _openedFrom = Expando();

/// Switches to a tab from wherever this is asked, remembering a page that
/// covers the tabs, and closing a dialog or a sheet that is over them: it
/// belongs to no page, so `go` would leave it covering the tab.
void openTab(GoRouter router, String location) {
  final now = router.routerDelegate.currentConfiguration;
  final tab = now.matches.whereType<ShellRouteMatch>().firstOrNull;
  final here = router.state.uri;
  // Not when the tab asked for is the one it was opened over.
  _openedFrom[router] =
      RegExp(r'^/(places/|pick\b)').hasMatch(here.path) &&
          tab?.matches.first.matchedLocation != Uri.parse(location).path
      ? here.toString()
      : null;
  router.routerDelegate.navigatorKey.currentState?.popUntil(
    (r) => r.isFirst || r.settings is Page,
  );
  router.go(location);
}

/// Back from a tab: to the first one as it was left, with the page that was
/// over it on top again.
void leaveTab(BuildContext context) {
  final router = GoRouter.of(context);
  final shell = StatefulNavigationShell.maybeOf(context);
  if (shell == null) {
    router.canPop() ? router.pop() : router.go('/');
  } else {
    _leave(router, shell.goBranch);
  }
}

void _leave(GoRouter router, void Function(int) goBranch) {
  final from = _openedFrom[router];
  _openedFrom[router] = null;
  goBranch(WainTab.places);
  if (from != null) router.push(from);
}

class AppShell extends StatelessWidget {
  final StatefulNavigationShell shell;

  /// The address on screen, for a tab tapped again.
  final Uri location;
  const AppShell({super.key, required this.shell, required this.location});

  void _tap(BuildContext context, int i) {
    HapticFeedback.selectionClick();
    _openedFrom[GoRouter.of(context)] = null;
    if (i != shell.currentIndex) {
      shell.goBranch(i);
    } else if (location.toString() != _root(i)) {
      // Something is open inside the tab (a search, a category): its own
      // start, as the site's bar and a phone's own tabs do it.
      shell.goBranch(i, initialLocation: true);
    } else {
      _reselect.announce(i);
    }
  }

  static String _root(int i) =>
      const ['/', '/map', '/callcenter', '/salem', '/orders'][i];

  @override
  Widget build(BuildContext context) {
    final index = shell.currentIndex;
    // «طلباتي» appears only while this device holds an order, the way the
    // site's AppTabBar grows a tab for one: a permanent tab for a feature
    // most visitors never use would advertise a door onto nothing. It also
    // stays while that branch is the one on screen (a deep link, or the last
    // order just forgotten), so the bar never shows no tab at all; it goes
    // the moment the visitor leaves.
    final hasOrders = context.watch<OrderStore>().count > 0;
    final tabs = [
      ..._tabs,
      if (hasOrders || index == WainTab.orders) _ordersTab,
    ];
    // Android's back button on another tab goes to the first, the way a tabbed
    // app answers it; there it closes a search or a category, and then leaves
    // the app as usual.
    return PopScope(
      canPop: index == WainTab.places,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || index == WainTab.places) return;
        _leave(GoRouter.of(context), shell.goBranch);
      },
      child: Scaffold(
        body: shell,
        bottomNavigationBar: Semantics(
          container: true,
          explicitChildNodes: true,
          label: 'تنقّل التطبيق',
          child: DecoratedBox(
            decoration: const BoxDecoration(
              color: WainColors.sand50,
              border: Border(top: BorderSide(color: WainColors.line)),
            ),
            child: SafeArea(
              top: false,
              // A tablet's bar is a phone's, in the middle: four tabs a hand's
              // width apart are not one bar.
              child: Center(
                heightFactor: 1,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 448),
                  child: Row(
                    children: [
                      for (var i = 0; i < tabs.length; i++)
                        Expanded(
                          child: _TabButton(
                            tab: tabs[i],
                            active: i == index,
                            onTap: () => _tap(context, i),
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

class _TabButton extends StatelessWidget {
  final _Tab tab;
  final bool active;
  final VoidCallback onTap;
  const _TabButton({
    required this.tab,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final color = active ? WainColors.ink900 : WainColors.ink500;
    return Semantics(
      container: true,
      button: true,
      selected: active,
      label: tab.label,
      // Its word is its name: once, not twice.
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.only(top: 6, bottom: 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // The sun behind the tab you are on: the same «this one» the
              // chips and the picked place use.
              AnimatedContainer(
                key: ValueKey('tab-sun-${tab.label}'),
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 200),
                curve: Curves.easeOut,
                width: 56,
                height: 32,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  // Not Colors.transparent: that is black at zero, and the sun
                  // came in through grey.
                  color: active
                      ? WainColors.sun300
                      : WainColors.sun300.withValues(alpha: 0),
                  borderRadius: BorderRadius.circular(99),
                ),
                // And its icon solid, as on the site (AppTabBar.tsx).
                child: WainSvg.icon(
                  active ? '${tab.icon}solid' : tab.icon,
                  size: 24,
                  color: color,
                ),
              ),
              const SizedBox(height: 2),
              // One line at any text size, coming down to fit: with an order on
              // the phone there are five, and «الخريط|ة» was on two.
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 3),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    tab.label,
                    maxLines: 1,
                    style: wainText(
                      WainText.s2xs,
                      weight: FontWeight.w600,
                      color: color,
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
