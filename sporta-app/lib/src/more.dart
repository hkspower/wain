import 'package:flutter/material.dart';

import 'app_scope.dart';
import 'bits.dart';
import 'icon.dart';
import 'orders_screen.dart';
import 'palette.dart';
import 'shop_words.dart';

const appVersion = '1.0.0';

/// Orders, saved items, the language, help and the shop's own pages.
class MoreScreen extends StatefulWidget {
  const MoreScreen({super.key});

  @override
  State<MoreScreen> createState() => _MoreScreenState();
}

class _MoreScreenState extends State<MoreScreen> {
  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    void page(Widget w) => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => w));
    String site(String path) => app.api.absolute('$path${s.ar ? '' : '?lang=en'}');
    return ListenableBuilder(
      listenable: Listenable.merge([app.orders, app.shelf, app.shop]),
      builder: (context, _) {
        final contact = app.shop.data?.contact ?? const {};
        return Scaffold(
          appBar: AppBar(title: Text(s.moreTab)),
          body: ListView(padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 28), physics: const BouncingScrollPhysics(), children: [
            _Group([
              _Row(SIcon.receipt, s.myOrders, count: app.orders.list.length, onTap: () => page(const OrdersScreen())),
              _Row(SIcon.heart, s.savedItems, count: app.shelf.saved.length, onTap: () => page(const SavedScreen())),
            ]),
            _Group([
              _Row(SIcon.globe, s.language, value: s.switchLanguage, onTap: () => app.setLang(s.ar ? 'en' : 'ar')),
              _Row(app.sounds.on ? SIcon.volume : SIcon.volumeOff, s.soundsWord, on: app.sounds.on, onTap: () {
                setState(() => app.sounds.on = !app.sounds.on);
                app.saveSound?.call(app.sounds.on);
              }),
            ]),
            _Group(title: s.help, [
              _Row(SIcon.whatsapp, s.whatsapp, onTap: () => app.open(whatsappWith(app.whatsapp, null))),
              _Row(SIcon.phone, s.callUs, value: '+${app.phone.substring(0, 3)} ${app.phone.substring(3)}', onTap: () => app.open('tel:+${app.phone}')),
              if (contact['email'] != null) _Row(SIcon.envelope, s.emailUs, value: contact['email'], onTap: () => app.open('mailto:${contact['email']}')),
              _Row(SIcon.returns, s.returnsPolicy, onTap: () => app.open(site('/returns'))),
            ]),
            _Group([
              _Row(SIcon.info, s.about, onTap: () => app.open(site('/about'))),
              _Row(SIcon.fileText, s.terms, onTap: () => app.open(site('/terms'))),
              _Row(SIcon.lock, s.privacy, onTap: () => app.open(site('/privacy'))),
              _Row(SIcon.externalLink, s.website, onTap: () => app.open(site('/'))),
            ]),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (final (icon, name, url) in [
                (SIcon.instagram, 'Instagram', contact['instagram'] ?? 'https://www.instagram.com/sporta.sportwear'),
                (SIcon.tiktok, 'TikTok', contact['tiktok'] ?? 'https://www.tiktok.com/@sporta.kw'),
              ])
                Padding(padding: const EdgeInsets.symmetric(horizontal: 6), child: RoundButton(icon, label: name, background: surface, onTap: () => app.open(url))),
            ]),
            const SizedBox(height: 14),
            Center(child: Text(s.version(appVersion), style: const TextStyle(color: Colors.white54, fontSize: 13))),
            Center(
              child: TextButton(
                onPressed: () => showLicensePage(context: context, applicationName: 'Sporta', applicationVersion: appVersion, useRootNavigator: true),
                style: TextButton.styleFrom(foregroundColor: Colors.white54),
                child: Text(s.licences),
              ),
            ),
          ]),
        );
      },
    );
  }
}

class _Group extends StatelessWidget {
  const _Group(this.rows, {this.title});
  final List<Widget> rows;
  final String? title;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 18),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (title != null) Padding(padding: const EdgeInsetsDirectional.only(start: 6, bottom: 8), child: Text(title!, style: const TextStyle(color: muted, fontWeight: FontWeight.w600))),
          Container(
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18)),
            child: Column(children: [
              for (final (i, r) in rows.indexed) ...[if (i > 0) const Padding(padding: EdgeInsetsDirectional.only(start: 52), child: Divider(height: 1, thickness: 1)), r],
            ]),
          ),
        ]),
      );
}

class _Row extends StatelessWidget {
  const _Row(this.icon, this.text, {required this.onTap, this.value, this.count = 0, this.on});
  final SIcon icon;
  final String text;
  final String? value;
  final int count;

  /// The row is a switch, and this is where it stands.
  final bool? on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    final row = Container(
      constraints: const BoxConstraints(minHeight: 56),
      padding: const EdgeInsetsDirectional.fromSTEB(16, 6, 12, 6),
      child: Row(children: [
        SportaIcon(icon, size: 22, color: orange),
        const SizedBox(width: 14),
        Expanded(child: Text(text, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.4))),
        if (value != null) ConstrainedBox(constraints: const BoxConstraints(maxWidth: 200), child: Text(value!, textDirection: RegExp(r'^[+\d]').hasMatch(value!) ? TextDirection.ltr : null, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: muted))),
        if (count > 0) Text(s.number(count), style: const TextStyle(color: muted)),
        if (on == null)
          const Padding(padding: EdgeInsetsDirectional.only(start: 8), child: SportaIcon(SIcon.chevronRight, size: 16, color: Colors.white38, mirror: true))
        else
          ExcludeSemantics(child: Switch.adaptive(value: on!, activeTrackColor: orange, onChanged: (_) => onTap())),
      ]),
    );
    return Material(color: Colors.transparent, child: MergeSemantics(child: Semantics(toggled: on, button: on == null, child: InkWell(onTap: onTap, child: row))));
  }
}

/// The products the shopper saved.
class SavedScreen extends StatelessWidget {
  const SavedScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(s.savedItems)),
      body: ListenableBuilder(
        listenable: Listenable.merge([app.shelf, app.shop]),
        builder: (context, _) {
          final products = [for (final slug in app.shelf.saved) app.shop.data?[slug]].nonNulls.toList();
          if (products.isEmpty) {
            return Empty(icon: SIcon.heart, title: s.noSaved, text: s.noSavedText, action: s.startShopping, onAction: () => app.go(Navigator.of(context), App.tabShop));
          }
          final width = MediaQuery.sizeOf(context).width;
          final columns = width >= 900 ? 4 : (width >= 600 ? 3 : 2);
          return GridView.builder(
            padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 28),
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: columns, crossAxisSpacing: 12, mainAxisSpacing: 14, mainAxisExtent: tileHeight((width - gutter * 2 - 12.0 * (columns - 1)) / columns, s.ar)),
            itemCount: products.length,
            itemBuilder: (_, i) => ProductTile(products[i], from: 'saved'),
          );
        },
      ),
    );
  }
}
