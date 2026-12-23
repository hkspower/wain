import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'bag_screen.dart';
import 'facts.dart';
import 'kept.dart';
import 'order.dart';
import 'orders.dart';
import 'shop.dart';
import 'shop_words.dart';
import 'sounds.dart';
import 'strings.dart';

/// The shop's number when the owner has not set another one in /backends -> Site content.
const shopWhatsapp = '96522091914';

/// WhatsApp with the question already written, so the shopper does not type it twice.
String whatsappWith(String number, String? question) =>
    'https://wa.me/$number${question == null ? '' : '?text=${Uri.encodeComponent(question)}'}';

typedef Open = Future<void> Function(String url);

/// Opens an address. A page of the shop and the bank's page open over the app, so "Done" brings the shopper back to where they were;
/// everything else (WhatsApp, a call, Instagram) opens in its own app.
Future<void> openLink(String url) async {
  final uri = Uri.parse(url);
  final ours = uri.scheme == 'https' && (uri.host == 'www.sporta.com.kw' || uri.host == 'sporta.com.kw');
  try {
    if (ours && await launchUrl(uri, mode: LaunchMode.inAppBrowserView)) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    // no app for it on this phone: nothing happens, and nothing breaks
  }
}

/// Everything the screens share.
class App {
  App({required this.api, required this.facts, required this.kept, this.chatOnly = false, required this.shop, required this.bag, required this.orders, required this.shelf, required this.sounds, required this.open, required this.share, required this.setLang, this.saveSound});

  final SportaApi api;
  final Facts facts;
  final Kept kept;

  /// The small Sporta AI app: the chat is the whole app, without tabs.
  final bool chatOnly;
  final Shop shop;
  final Bag bag;
  final MyOrders orders;
  final Shelf shelf;
  final Sounds sounds;
  final Open open;

  /// The phone's own share sheet: a text, and where the button is (an iPad needs it).
  final Future<void> Function(String text, Rect? from) share;
  final void Function(String lang) setLang;
  final void Function(bool on)? saveSound;

  /// Which tab is shown: home, shop, Sporta AI, bag, more.
  final tab = ValueNotifier<int>(0);
  static const tabHome = 0, tabShop = 1, tabAsk = 2, tabBag = 3, tabMore = 4;

  /// A question for Sporta AI from another screen. The chat takes it and sets it back to null.
  final question = ValueNotifier<String?>(null);

  void ask(BuildContext context, String? text) {
    go(Navigator.of(context, rootNavigator: true), tabAsk);
    question.value = text;
  }

  /// Leaves every open page for one of the tabs. Where the chat is the whole app the bag is a page over it, and every other way
  /// leads back to the chat.
  void go(NavigatorState pages, int to) {
    pages.popUntil((r) => r.isFirst);
    if (!chatOnly) {
      tab.value = to;
    } else if (to == tabBag) {
      pages.push(MaterialPageRoute(builder: (_) => const BagScreen()));
    }
  }

  /// The number to write to: the owner's, else the shop's.
  String get whatsapp {
    final digits = (shop.data?.contact['whatsapp'] ?? '').replaceAll(RegExp(r'\D'), '');
    return digits.length == 8 ? '965$digits' : (digits.length == 11 && digits.startsWith('965') ? digits : shopWhatsapp);
  }

  String get phone {
    final digits = (shop.data?.contact['phone'] ?? '').replaceAll(RegExp(r'\D'), '');
    return digits.length == 8 ? '965$digits' : (digits.length == 11 && digits.startsWith('965') ? digits : shopWhatsapp);
  }

  /// What stops a line of the bag from being ordered, or null. The server checks it again.
  String? trouble(CartLine line, S s) {
    final data = shop.data;
    if (data == null) return null;
    final p = data[line.slug];
    if (p == null) return s.lineGone;
    if (!p.stockKnown || p.sizes.isEmpty) return null;
    final size = p.size(line.size);
    return size == null || !size.inStock ? s.lineSoldOut : null;
  }
}

class AppScope extends InheritedWidget {
  const AppScope({super.key, required this.app, required this.s, required super.child});
  final App app;
  final S s;

  static AppScope of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<AppScope>()!;

  @override
  bool updateShouldNotify(AppScope old) => old.s != s || old.app != app;
}
