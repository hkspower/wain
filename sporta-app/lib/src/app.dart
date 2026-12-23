import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'api.dart';
import 'app_scope.dart';
import 'bag_screen.dart';
import 'bits.dart';
import 'chat_screen.dart';
import 'facts.dart';
import 'home.dart';
import 'icon.dart';
import 'listing.dart';
import 'more.dart';
import 'order.dart';
import 'orders.dart';
import 'palette.dart';
import 'shop.dart';
import 'shop_words.dart';
import 'sounds.dart';
import 'strings.dart';

/// What the phone keeps between two starts of the app.
abstract class Kept {
  String? text(String key);
  void setText(String key, String value);
}

/// Nothing is kept (the tests).
class KeptNowhere extends Kept {
  final values = <String, String>{};
  @override
  String? text(String key) => values[key];
  @override
  void setText(String key, String value) => values[key] = value;
}

List<String>? _list(String? joined) => joined == null || joined.isEmpty ? null : joined.split('\n');

/// The Sporta app: the shop, its assistant, the bag and the orders.
class SportaApp extends StatefulWidget {
  const SportaApp({super.key, required this.api, required this.facts, required this.kept, this.sounds, this.open = openLink, this.share, this.chatOnly = false});

  final SportaApi api;
  final Facts facts;
  final Kept kept;
  final Sounds? sounds;
  final Open open;
  final Future<void> Function(String text, Rect? from)? share;

  /// The small Sporta AI app: the same app, opened as the chat alone.
  final bool chatOnly;

  @override
  State<SportaApp> createState() => _SportaAppState();
}

class _SportaAppState extends State<SportaApp> with WidgetsBindingObserver {
  // Arabic is the default, as on the website: only a saved tap makes the app English.
  late String _lang = widget.kept.text('lang') == 'en' ? 'en' : 'ar';
  late final App app = App(
    api: widget.api,
    facts: widget.facts,
    shop: Shop(widget.api, widget.facts, saved: widget.kept.text('shop'), save: (v) => widget.kept.setText('shop', v)),
    bag: Bag(saved: widget.kept.text('bag'), save: (v) => widget.kept.setText('bag', v)),
    orders: MyOrders(widget.api, saved: widget.kept.text('orders'), save: (v) => widget.kept.setText('orders', v)),
    shelf: Shelf(
        saved: _list(widget.kept.text('saved')),
        seen: _list(widget.kept.text('seen')),
        saveSaved: (v) => widget.kept.setText('saved', v.join('\n')),
        saveSeen: (v) => widget.kept.setText('seen', v.join('\n'))),
    sounds: widget.sounds ?? (NoSounds()..on = widget.kept.text('sounds') != 'off'),
    open: widget.open,
    share: widget.share ?? (_, __) async {},
    setLang: (l) {
      setState(() => _lang = l);
      widget.kept.setText('lang', l);
    },
    saveSound: (on) => widget.kept.setText('sounds', on ? 'on' : 'off'),
  );

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    app.sounds.on = widget.kept.text('sounds') != 'off';
    app.shop.addListener(_freshen);
    unawaited(app.shop.load());
  }

  void _freshen() => freshenBag(app.bag, app.shop.data);

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(app.shop.freshen());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    app.shop.removeListener(_freshen);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = S.of(_lang);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: MaterialApp(
        title: 'Sporta',
        debugShowCheckedModeBanner: false,
        locale: Locale(_lang),
        supportedLocales: const [Locale('ar'), Locale('en')],
        localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
        theme: sportaTheme(ar: s.ar),
        // The words grow with the phone's own text size, up to the point where a price no longer fits its line.
        builder: (context, child) => AppScope(app: app, s: s, child: MediaQuery.withClampedTextScaling(maxScaleFactor: 1.35, child: child!)),
        home: widget.chatOnly ? const ChatScreen() : const Shell(),
      ),
    );
  }
}

/// The five tabs. Each keeps its place while another is shown.
class Shell extends StatelessWidget {
  const Shell({super.key});

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return ValueListenableBuilder(
      valueListenable: app.tab,
      builder: (context, tab, _) => PopScope(
        canPop: tab == App.tabHome,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) app.tab.value = App.tabHome;
        },
        child: Scaffold(
          body: IndexedStack(index: tab, children: [
            for (final (i, w) in const [HomeScreen(), Listing(tab: true), ChatScreen(tab: true), BagScreen(), MoreScreen()].indexed) TickerMode(enabled: i == tab, child: ExcludeFocus(excluding: i != tab, child: w)),
          ]),
          bottomNavigationBar: MediaQuery.viewInsetsOf(context).bottom > 0
              ? null
              : ListenableBuilder(
                  listenable: app.bag,
                  builder: (context, _) => DecoratedBox(
                    decoration: const BoxDecoration(color: Color(0xFF1B1F24), border: Border(top: BorderSide(color: hairline))),
                    child: SafeArea(
                      top: false,
                      child: SizedBox(
                        height: 60,
                        child: Row(children: [
                          for (final (i, icon, word) in [(0, SIcon.home, s.home), (1, SIcon.store, s.shop), (2, SIcon.ai, s.title), (3, SIcon.bag, s.bag), (4, SIcon.more, s.moreTab)])
                            Expanded(
                              child: Pressable(
                                label: i == App.tabBag && app.bag.count > 0 ? '$word, ${s.items(app.bag.count)}' : word,
                                selected: i == tab,
                                onTap: () {
                                  if (i != tab) HapticFeedback.selectionClick();
                                  app.tab.value = i;
                                  if (i == App.tabHome || i == App.tabShop) unawaited(app.shop.freshen());
                                },
                                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                                  Badge(
                                    isLabelVisible: i == App.tabBag && app.bag.count > 0,
                                    label: Text(s.number(app.bag.count)),
                                    backgroundColor: orange,
                                    textColor: charcoal,
                                    child: SportaIcon(icon, size: 25, color: i == tab ? orange : const Color(0xFFAEB6C2)),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(word, maxLines: 1, overflow: TextOverflow.fade, softWrap: false, style: TextStyle(fontSize: 11, height: 1.25, fontWeight: i == tab ? FontWeight.w700 : FontWeight.w400, color: i == tab ? orange : const Color(0xFFAEB6C2))),
                                ]),
                              ),
                            ),
                        ]),
                      ),
                    ),
                  ),
                ),
        ),
      ),
    );
  }
}
