import 'package:flutter/material.dart';

import 'app_scope.dart';
import 'bits.dart';
import 'icon.dart';
import 'kuwait.dart';
import 'order.dart';
import 'orders.dart';
import 'palette.dart';
import 'photo.dart';
import 'placed.dart';
import 'shop_words.dart';

/// The orders this phone placed, and a box to follow any order by its number.
class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key});

  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  final _box = TextEditingController();
  String _problem = '';
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) AppScope.of(context).app.orders.refresh();
    });
  }

  @override
  void dispose() {
    _box.dispose();
    super.dispose();
  }

  Future<void> _follow() async {
    final AppScope(:app, :s) = AppScope.of(context);
    final track = toAsciiDigits(_box.text).replaceAll(RegExp(r'[^A-Za-z0-9]'), '').toUpperCase();
    if (_busy) return;
    if (track.length < 6) return setState(() => _problem = s.notFound);
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _busy = true;
      _problem = '';
    });
    try {
      final state = await app.orders.read(track);
      if (!mounted) return;
      if (state == null) {
        setState(() => _problem = s.notFound);
      } else {
        if (!app.orders.list.any((o) => o.track == track)) {
          app.orders.add(SavedOrder(track: track, at: state.when['unfulfilled'] ?? DateTime.now(), amount: state.amount, method: state.method, mine: false));
        }
        _box.clear();
        Navigator.of(context).push(MaterialPageRoute(builder: (_) => OrderScreen(track: track)));
      }
    } on ShopException {
      if (mounted) setState(() => _problem = s.couldNotCheck);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(s.myOrders)),
      body: ListenableBuilder(
        listenable: app.orders,
        builder: (context, _) => RefreshIndicator(
          color: orange,
          backgroundColor: surfaceHigh,
          onRefresh: () => app.orders.refresh(most: 12),
          child: ListView(padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 28), physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()), children: [
            for (final o in app.orders.list) _card(o),
            if (app.orders.list.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 24),
                child: Empty(icon: SIcon.receipt, title: s.noOrders, text: s.noOrdersText),
              ),
            const SizedBox(height: 14),
            Text(s.followByNumber, style: heading(16, ar: s.ar)),
            const SizedBox(height: 10),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: TextField(
                  key: const ValueKey('f-track'),
                  controller: _box,
                  textDirection: TextDirection.ltr,
                  autocorrect: false,
                  textCapitalization: TextCapitalization.characters,
                  textInputAction: TextInputAction.search,
                  onSubmitted: (_) => _follow(),
                  onChanged: (_) => _problem.isEmpty ? null : setState(() => _problem = ''),
                  decoration: InputDecoration(
                    hintText: s.numberHint,
                    hintTextDirection: s.ar ? TextDirection.rtl : TextDirection.ltr,
                    errorText: _problem.isEmpty ? null : _problem,
                    filled: true,
                    fillColor: surface,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              FilledButton(onPressed: _busy ? null : _follow, style: FilledButton.styleFrom(minimumSize: const Size(0, 54)), child: Text(s.follow)),
            ]),
          ]),
        ),
      ),
    );
  }

  Widget _card(SavedOrder o) {
    final AppScope(:app, :s) = AppScope.of(context);
    final state = app.orders.states[o.track];
    final word = state == null ? null : (state.payment == 'failed' ? s.payState('failed', state.method) : s.stepName(state.stage));
    return Pressable(
      label: '${s.orderNumber} ${o.track}. ${s.money(o.amount)}${word == null ? '' : '. $word'}',
      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => OrderScreen(track: o.track))),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18)),
        child: Row(children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox(width: 56, height: 70, child: o.image == null ? const ColoredBox(color: surfaceHigh, child: Center(child: SportaIcon(SIcon.box, size: 24, color: muted))) : Photo(app.api.absolute(o.image!), decodeWidth: 200, alignment: const Alignment(0, -0.6))),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (word != null) Text(word, style: TextStyle(color: state!.cancelled || state.payment == 'failed' ? problem : orange, fontWeight: FontWeight.w700, height: 1.4)),
              Text(o.track, textDirection: TextDirection.ltr, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.4)),
              Text([s.when(o.at), if (o.pieces > 0) s.items(o.pieces), s.money(o.amount)].join(' · '), style: const TextStyle(color: muted, fontSize: 13, height: 1.45)),
            ]),
          ),
          const SportaIcon(SIcon.chevronRight, size: 18, color: muted, mirror: true),
        ]),
      ),
    );
  }
}

/// One order: where it is, what is in it, what it cost, and who to ask.
class OrderScreen extends StatefulWidget {
  const OrderScreen({super.key, required this.track});
  final String track;

  @override
  State<OrderScreen> createState() => _OrderScreenState();
}

class _OrderScreenState extends State<OrderScreen> {
  Invoice? _invoice;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    if (!mounted) return;
    final app = AppScope.of(context).app;
    final key = app.orders.list.where((o) => o.track == widget.track).firstOrNull?.key;
    setState(() => _failed = false);
    try {
      final (_, invoice) = await (app.orders.read(widget.track), app.api.invoice(widget.track, key: key)).wait;
      if (mounted) setState(() => _invoice = invoice);
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(s.summary),
        actions: [
          RoundButton(SIcon.trash, label: s.forgetOrder, color: muted, iconSize: 20, onTap: () {
            app.orders.remove(widget.track);
            Navigator.pop(context);
          }),
          const SizedBox(width: 6),
        ],
      ),
      body: ListenableBuilder(
        listenable: app.orders,
        builder: (context, _) {
          final state = app.orders.states[widget.track];
          final kept = app.orders.list.where((o) => o.track == widget.track).firstOrNull;
          final invoice = _invoice;
          return RefreshIndicator(
            color: orange,
            backgroundColor: surfaceHigh,
            onRefresh: _load,
            child: ListView(padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 28), physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()), children: [
              OrderNumber(track: widget.track, amount: state?.amount ?? kept?.amount ?? 0, method: state?.method ?? kept?.method ?? 'cod'),
              if (_failed && state == null)
                Padding(padding: const EdgeInsets.only(top: 16), child: Row(children: [Expanded(child: Text(s.couldNotCheck, style: const TextStyle(color: problem))), TextButton(onPressed: _load, child: Text(s.tryAgain))])),
              if (state != null) ...[const SizedBox(height: 22), if (state.cancelled) Text(s.orderCancelled, style: const TextStyle(color: problem, fontWeight: FontWeight.w700)) else _Steps(state)],
              if (state != null) Padding(padding: const EdgeInsets.only(top: 14), child: _line(s.payment, s.payState(state.payment, state.method))),
              if (invoice != null) ..._what(invoice),
              const SizedBox(height: 24),
              OutlinedButton(
                onPressed: () => app.open(whatsappWith(app.whatsapp, s.aboutOrder(widget.track))),
                child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [const SportaIcon(SIcon.whatsapp, size: 20), const SizedBox(width: 10), Text(s.helpOrder)]),
              ),
              if (state?.stage == 'delivered') Padding(padding: const EdgeInsets.only(top: 10), child: OutlinedButton(onPressed: () => app.open(app.api.absolute('/returns${s.ar ? '' : '?lang=en'}')), child: Text(s.returnOrExchange))),
              TextButton(
                onPressed: () => app.open(app.api.absolute('/invoice/${Uri.encodeComponent(widget.track)}?lang=${s.lang}${kept?.key == null ? '' : '&k=${Uri.encodeQueryComponent(kept!.key!)}'}')),
                child: Text(s.invoiceWord),
              ),
            ]),
          );
        },
      ),
    );
  }

  Widget _line(String label, String value, {bool big = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: TextStyle(color: big ? Colors.white : muted, fontWeight: big ? FontWeight.w700 : FontWeight.w400, fontSize: big ? 17 : 15, height: 1.4)),
          const SizedBox(width: 16),
          Expanded(child: Text(value, textAlign: TextAlign.end, style: TextStyle(fontWeight: FontWeight.w600, color: big ? orange : Colors.white, fontSize: big ? 17 : 15, height: 1.4))),
        ]),
      );

  List<Widget> _what(Invoice v) {
    final AppScope(:app, :s) = AppScope.of(context);
    final gov = app.facts.governorate(v.governorate);
    final place = [if ((v.area ?? '').isNotEmpty) v.area!, if (gov != null) s.two(gov.name)].join('، '.replaceAll('،', s.ar ? '،' : ','));
    return [
      if (v.lines.isNotEmpty) ...[
        const SizedBox(height: 20),
        for (final l in v.lines)
          Container(
            padding: const EdgeInsets.symmetric(vertical: 11),
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: hairline))),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${l.qty > 1 ? '${s.number(l.qty)} × ' : ''}${s.ar ? l.ar : l.en}', style: const TextStyle(fontWeight: FontWeight.w600, height: 1.4)),
                  if ((l.size ?? '').isNotEmpty) Text(l.size == 'ONE' ? s.oneSize : '${s.size} ${l.size}', style: const TextStyle(color: muted, fontSize: 13, height: 1.4)),
                ]),
              ),
              const SizedBox(width: 12),
              Text(s.money(l.total), style: const TextStyle(height: 1.4)),
            ]),
          ),
      ],
      const SizedBox(height: 10),
      _line(s.goods, s.money(v.subtotal)),
      if (v.discount > 0) _line((v.discountLabel ?? '').isEmpty ? s.discount : v.discountLabel!, '− ${s.money(v.discount)}'),
      _line(s.delivery, v.delivery <= 0 ? s.free : s.money(v.delivery)),
      _line(s.total, s.money(v.amount), big: true),
      if (place.isNotEmpty)
        Padding(padding: const EdgeInsets.only(top: 12), child: Row(children: [const SportaIcon(SIcon.mapPin, size: 18, color: orange), const SizedBox(width: 10), Expanded(child: Text(s.deliveringTo(place), style: const TextStyle(color: muted, height: 1.45)))])),
    ];
  }
}

/// The four steps of a delivery, one under the other, each with the time it was reached.
class _Steps extends StatelessWidget {
  const _Steps(this.state);
  final OrderState state;

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    return Column(children: [
      for (final (i, step) in orderSteps.indexed)
        Semantics(
          selected: i == state.step,
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              SizedBox(
                width: 28,
                child: Column(children: [
                  Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(shape: BoxShape.circle, color: i <= state.step ? orange : Colors.transparent, border: Border.all(color: i <= state.step ? orange : Colors.white30, width: 2)),
                    child: i <= state.step ? const Center(child: SportaIcon(SIcon.check, size: 15, color: charcoal)) : null,
                  ),
                  if (i < orderSteps.length - 1) Expanded(child: Container(width: 2, margin: const EdgeInsets.symmetric(vertical: 3), color: i < state.step ? orange : Colors.white24)),
                ]),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: 3, bottom: 18),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.stepName(step), style: TextStyle(fontWeight: i == state.step ? FontWeight.w700 : FontWeight.w600, color: i <= state.step ? Colors.white : muted, height: 1.35)),
                    if (state.when[step] != null && i <= state.step) Text(s.when(state.when[step]!), style: const TextStyle(color: muted, fontSize: 13, height: 1.45)),
                  ]),
                ),
              ),
            ]),
          ),
        ),
    ]);
  }
}
