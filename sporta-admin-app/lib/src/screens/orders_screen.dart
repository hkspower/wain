import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api.dart';
import '../l10n.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

Color statusColor(String status) {
  switch (status) {
    case 'paid':
    case 'delivered':
      return Brand.good;
    case 'failed':
    case 'cancelled':
    case 'voided':
      return Brand.bad;
    case 'pending':
    case 'review':
    case 'unfulfilled':
      return Brand.orangeDeep;
    default:
      return Brand.muted;
  }
}

/// The order queue: filter by what has to be done, search by name, phone or order number, open one to act on it.
class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key});
  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  static const _page = 50;
  final _search = TextEditingController();
  String _fulfilment = 'all';
  String _payment = 'all';
  final List<Order> _orders = [];
  bool _loading = true, _more = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Map<String, String> _query(int offset) => {
        'limit': '$_page',
        'offset': '$offset',
        'fulfilment': _fulfilment,
        'payment': _payment,
        if (_search.text.trim().isNotEmpty) 'search': _search.text.trim(),
      };

  Future<void> _reload() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    await _fetch(0, replace: true);
  }

  Future<void> _fetch(int offset, {required bool replace}) async {
    final app = context.read<AppState>();
    try {
      final rows = await app.api.get('orders', _query(offset));
      final list = [for (final r in (rows as List)) Order.fromJson(Map<String, dynamic>.from(r as Map))];
      if (!mounted) return;
      setState(() {
        if (replace) _orders.clear();
        _orders.addAll(list);
        _more = list.length == _page;
        _loading = false;
      });
    } on AuthRequired {
      if (mounted) app.sessionEnded();
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e;
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.read<AppState>().s;
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
        child: TextField(
          controller: _search,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: s.t('search'),
            prefixIcon: const Icon(Icons.search),
            isDense: true,
          ),
          onSubmitted: (_) => _reload(),
        ),
      ),
      SizedBox(
        height: 44,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 8), children: [
          for (final f in ['all', 'unfulfilled', 'packed', 'shipped', 'delivered', 'cancelled'])
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 3),
              child: ChoiceChip(
                label: Text(s.t(f)),
                selected: _fulfilment == f,
                onSelected: (_) {
                  _fulfilment = f;
                  _reload();
                },
              ),
            ),
        ]),
      ),
      SizedBox(
        height: 44,
        child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 8), children: [
          for (final f in ['all', 'paid', 'unpaid'])
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 3),
              child: ChoiceChip(
                label: Text(s.t(f)),
                selected: _payment == f,
                onSelected: (_) {
                  _payment = f;
                  _reload();
                },
              ),
            ),
        ]),
      ),
      Expanded(child: _body(s)),
    ]);
  }

  Widget _body(Strings s) {
    if (_loading && _orders.isEmpty) return const Center(child: CircularProgressIndicator());
    if (_error != null && _orders.isEmpty) return ErrorBox(error: _error!, onRetry: _reload);
    if (_orders.isEmpty) return Center(child: Text(s.t('nothing')));
    return RefreshIndicator(
      onRefresh: _reload,
      child: ListView.builder(
        itemCount: _orders.length + (_more ? 1 : 0),
        itemBuilder: (context, i) {
          if (i == _orders.length) {
            return Padding(
              padding: const EdgeInsets.all(12),
              child: OutlinedButton(onPressed: () => _fetch(_orders.length, replace: false), child: Text(s.t('loadMore'))),
            );
          }
          final o = _orders[i];
          return Card(
            child: ListTile(
              onTap: () async {
                final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => OrderDetailScreen(order: o)));
                if (changed == true) _reload();
              },
              title: Text('#${o.id}  ${o.customerName}', maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Wrap(spacing: 6, runSpacing: 4, children: [
                  Pill(s.t(o.isCash ? 'cash' : 'card')),
                  Pill(s.t(o.paymentStatus == 'paid' ? 'paid' : o.paymentStatus), color: statusColor(o.paymentStatus)),
                  Pill(s.t(o.fulfilmentStatus), color: statusColor(o.fulfilmentStatus)),
                ]),
              ),
              trailing: Text(kwd(o.amount), style: const TextStyle(fontWeight: FontWeight.w800)),
            ),
          );
        },
      ),
    );
  }
}

/// One order: who, where, what, how much, and the buttons that move it along.
class OrderDetailScreen extends StatefulWidget {
  const OrderDetailScreen({super.key, required this.order});
  final Order order;
  @override
  State<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends State<OrderDetailScreen> {
  late Order _order = widget.order;
  bool _busy = false, _changed = false;

  Future<bool> _confirm(String text) async {
    final s = context.read<AppState>().s;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        content: Text(text),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: Text(s.t('cancel'))),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(s.t('confirm'))),
        ],
      ),
    );
    return ok == true;
  }

  Future<void> _act(String route, Map<String, dynamic> body, Order Function(Order) after) async {
    final app = context.read<AppState>();
    setState(() => _busy = true);
    try {
      await app.api.post(route, body);
      if (!mounted) return;
      setState(() {
        _order = after(_order);
        _changed = true;
      });
      snack(context, app.s.t('saved'));
    } on AuthRequired {
      app.sessionEnded();
    } on ApiException catch (e) {
      if (mounted) snack(context, app.s.error(e.code), bad: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Order _with({String? payment, String? fulfilment}) => Order(
        id: _order.id,
        trackId: _order.trackId,
        amount: _order.amount,
        subtotal: _order.subtotal,
        discountAmount: _order.discountAmount,
        deliveryFee: _order.deliveryFee,
        paymentStatus: payment ?? _order.paymentStatus,
        paymentMethod: _order.paymentMethod,
        fulfilmentStatus: fulfilment ?? _order.fulfilmentStatus,
        createdAt: _order.createdAt,
        customerName: _order.customerName,
        customerPhone: _order.customerPhone,
        discountCode: _order.discountCode,
        paidAt: _order.paidAt,
        area: _order.area,
        governorate: _order.governorate,
        block: _order.block,
        street: _order.street,
        building: _order.building,
        floor: _order.floor,
        flat: _order.flat,
        note: _order.note,
      );

  Future<List<OrderItem>> _items() async {
    final rows = await context.read<AppState>().api.get('items', {'order': '${_order.id}'});
    return [for (final r in (rows as List)) OrderItem.fromJson(Map<String, dynamic>.from(r as Map))];
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final s = app.s;
    final o = _order;
    final phone = o.customerPhone.replaceAll(RegExp(r'[^0-9+]'), '');
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_changed);
      },
      child: Scaffold(
        appBar: AppBar(title: Text('#${o.id}')),
        body: ListView(padding: const EdgeInsets.all(8), children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(s.t('customer'), style: const TextStyle(color: Brand.muted, fontSize: 12)),
                Text(o.customerName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                Text(o.customerPhone, textDirection: TextDirection.ltr),
                const SizedBox(height: 8),
                Row(children: [
                  OutlinedButton.icon(
                    onPressed: phone.isEmpty ? null : () => launchUrl(Uri.parse('tel:$phone')),
                    icon: const Icon(Icons.call),
                    label: Text(s.t('call')),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton.icon(
                    onPressed: phone.isEmpty ? null : () => launchUrl(Uri.parse('https://wa.me/${phone.replaceAll('+', '')}'), mode: LaunchMode.externalApplication),
                    icon: const Icon(Icons.chat),
                    label: Text(s.t('whatsapp')),
                  ),
                ]),
                const Divider(height: 24),
                Text(s.t('address'), style: const TextStyle(color: Brand.muted, fontSize: 12)),
                Text(o.address.isEmpty ? '-' : o.address),
                if (o.note != null) ...[
                  const SizedBox(height: 10),
                  Text(s.t('note'), style: const TextStyle(color: Brand.muted, fontSize: 12)),
                  Text(o.note!),
                ],
              ]),
            ),
          ),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(s.t('items'), style: const TextStyle(color: Brand.muted, fontSize: 12)),
                AsyncView<List<OrderItem>>(
                  load: _items,
                  builder: (context, items, _) => Column(children: [
                    for (final it in items)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        title: Text(s.ar && it.nameAr.isNotEmpty ? it.nameAr : it.nameEn),
                        subtitle: Text([if (it.size != null) it.size!, if (it.fit != null) it.fit!].join(' · ')),
                        trailing: Text('${it.qty} × ${kwd(it.unitPrice)}'),
                      ),
                  ]),
                ),
                const Divider(),
                _line(s.t('subtotal'), kwd(o.subtotal)),
                if (o.discountAmount > 0) _line('${s.t('discount')}${o.discountCode == null ? '' : ' (${o.discountCode})'}', '-${kwd(o.discountAmount)}'),
                _line(s.t('delivery'), kwd(o.deliveryFee)),
                _line(s.t('total'), kwd(o.amount), bold: true),
              ]),
            ),
          ),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Wrap(spacing: 6, children: [
                  Pill(s.t(o.isCash ? 'cash' : 'card')),
                  Pill(s.t(o.paymentStatus == 'paid' ? 'paid' : o.paymentStatus), color: statusColor(o.paymentStatus)),
                  Pill(s.t(o.fulfilmentStatus), color: statusColor(o.fulfilmentStatus)),
                ]),
                const SizedBox(height: 12),
                if (o.cashWaiting)
                  FilledButton(
                    onPressed: _busy
                        ? null
                        : () async {
                            if (await _confirm(s.t('confirmCash'))) {
                              await _act('cod_paid', {'order_id': o.id, 'paid': true}, (x) => _with(payment: 'paid'));
                            }
                          },
                    child: Text(s.t('markCash')),
                  ),
                const SizedBox(height: 8),
                Text(s.t('setStatus'), style: const TextStyle(color: Brand.muted, fontSize: 12)),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  for (final st in fulfilmentStatuses)
                    ChoiceChip(
                      label: Text(s.t(st)),
                      selected: o.fulfilmentStatus == st,
                      onSelected: _busy || o.fulfilmentStatus == st
                          ? null
                          : (_) async {
                              if (await _confirm('${s.t('confirmStatus')}: ${s.t(st)}')) {
                                await _act('fulfilment', {'order_id': o.id, 'status': st}, (x) => _with(fulfilment: st));
                              }
                            },
                    ),
                ]),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  Widget _line(String a, String b, {bool bold = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(a, style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w400)),
          Text(b, style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w400)),
        ]),
      );
}
