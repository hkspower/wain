import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'kuwait.dart';
import 'order.dart';
import 'palette.dart';
import 'strings.dart';

const _savedKey = 'delivery';

/// The address and phone fields, in the order the website's checkout asks for them. The lengths are the server's own limits.
const _fields = ['name', 'phone', 'area', 'block', 'street', 'building', 'floor', 'flat', 'note'];
const _maxLength = {
  'name': 80, 'phone': 20, 'area': 60, 'block': 12, 'street': 40, 'building': 24, 'floor': 16, 'flat': 16, 'note': 280,
};

/// Reviews the order the shopper is building, asks for the delivery details and payment, and places it.
///
/// Nothing here sets a price. The total on screen is the shop's own quote (api.php?r=discount), the order is priced again by
/// the shop, and an order whose total moved is refused (`quote_changed`) so the shopper sees the new figure first.
class OrderSheet extends StatefulWidget {
  const OrderSheet({
    super.key,
    required this.api,
    required this.strings,
    required this.lines,
    required this.open,
    required this.onChanged,
  });

  final SportaApi api;
  final S strings;

  /// The chat's own list: the sheet changes quantities and removes lines in it.
  final List<CartLine> lines;
  final Future<void> Function(String url) open;
  final VoidCallback onChanged;

  @override
  State<OrderSheet> createState() => _OrderSheetState();
}

class _OrderSheetState extends State<OrderSheet> {
  final _ctl = {for (final k in _fields) k: TextEditingController()};
  final _nodes = {for (final k in _fields) k: FocusNode()};
  String? _gov;

  Quote? _quote;
  bool _quoting = false;
  bool _quoteFailed = false;
  int _quoteSeq = 0;

  List<String>? _methods;
  bool _methodsFailed = false;
  String? _method;

  bool _remember = true;
  bool _placing = false;
  bool _touched = false;
  String _banner = '';
  final _serverErr = <String, String>{};

  // The track id of the attempt in progress. It is kept while the order does not change, so a retry after a dropped
  // connection is the same attempt: the shop answers with the order it already has, never a second one.
  String? _attemptKey;
  String? _attemptId;

  S get s => widget.strings;

  String _v(String k) => _ctl[k]!.text.trim();

  @override
  void initState() {
    super.initState();
    _restore();
    _loadMethods();
    _loadQuote();
  }

  @override
  void dispose() {
    for (final c in _ctl.values) {
      c.dispose();
    }
    for (final n in _nodes.values) {
      n.dispose();
    }
    super.dispose();
  }

  /// The details the shopper gave on this phone last time, if they chose to keep them.
  Future<void> _restore() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_savedKey);
      if (raw == null || !mounted) return;
      final m = jsonDecode(raw) as Map<String, dynamic>;
      setState(() {
        for (final k in _fields) {
          final v = m[k];
          if (v is String && _ctl[k]!.text.isEmpty) _ctl[k]!.text = v;
        }
        final g = m['governorate'];
        if (g is String && _gov == null && governorateById(g) != null) _gov = g;
      });
      if (_gov != null) _loadQuote();
    } catch (_) {
      // Storage blocked or unreadable: the form simply starts empty.
    }
  }

  Future<void> _save(Map<String, String> customer) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_savedKey, jsonEncode({...customer, 'governorate': _gov}));
    } catch (_) {}
  }

  Future<void> _forget() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_savedKey);
    } catch (_) {}
  }

  Future<void> _loadMethods() async {
    setState(() => _methodsFailed = false);
    try {
      final c = await widget.api.checkoutConfig();
      if (!mounted) return;
      // The app takes the two methods the website's checkout offers; a method the shop has not turned on is not offered.
      final ok = c.methods.where((m) => m == 'cod' || m == 'knet').toList();
      setState(() {
        _methods = ok;
        if (!ok.contains(_method)) _method = ok.contains('cod') ? 'cod' : (ok.isEmpty ? null : ok.first);
      });
    } catch (_) {
      if (mounted) setState(() => _methodsFailed = true);
    }
  }

  /// The shop's total for the lines and the chosen governorate. A newer request makes an older answer stale.
  Future<void> _loadQuote() async {
    final seq = ++_quoteSeq;
    if (widget.lines.isEmpty) {
      setState(() {
        _quote = null;
        _quoting = false;
        _quoteFailed = false;
      });
      return;
    }
    setState(() {
      _quoting = true;
      _quoteFailed = false;
    });
    try {
      final q = await widget.api.quote(widget.lines, governorate: _gov);
      if (mounted && seq == _quoteSeq) setState(() => _quote = q);
    } catch (_) {
      if (mounted && seq == _quoteSeq) {
        setState(() {
          _quote = null;
          _quoteFailed = true;
        });
      }
    } finally {
      if (mounted && seq == _quoteSeq) setState(() => _quoting = false);
    }
  }

  void _linesChanged() {
    widget.onChanged();
    setState(() => _attemptId = null);
    _loadQuote();
  }

  void _qty(int i, int delta) {
    final l = widget.lines[i];
    l.qty = (l.qty + delta).clamp(1, maxQty).toInt();
    _linesChanged();
  }

  void _remove(int i) {
    widget.lines.removeAt(i);
    _linesChanged();
  }

  void _setGov(String id) {
    setState(() {
      _gov = id;
      _serverErr.remove('governorate');
    });
    _loadQuote();
  }

  /// The checks the form makes before it asks the shop. The shop checks again on its own.
  Map<String, String> _validate() {
    final e = <String, String>{};
    if (_v('name').length < 2) e['name'] = 'name';
    if (normalisePhone(_v('phone')) == null) e['phone'] = 'phone';
    if (_gov == null) e['governorate'] = 'governorate';
    if (_v('area').length < 2) e['area'] = 'area';
    if (_v('block').isEmpty) e['block'] = 'block';
    if (_v('street').isEmpty) e['street'] = 'street';
    if (_v('building').isEmpty) e['building'] = 'building';
    return e;
  }

  /// The message under a field: the shop's own answer, else the form's check once the shopper has tried to place the order.
  String? _err(String k) {
    if (_serverErr[k] != null) return _serverErr[k];
    if (!_touched) return null;
    return _validate().containsKey(k) ? s.fieldError(k) : null;
  }

  String _trackIdFor(String fingerprint) {
    if (_attemptKey == fingerprint && _attemptId != null) return _attemptId!;
    _attemptKey = fingerprint;
    _attemptId = newTrackId();
    return _attemptId!;
  }

  void _say(String msg) => setState(() => _banner = msg);

  Future<void> _place() async {
    if (_placing) return;
    setState(() {
      _touched = true;
      _banner = '';
      _serverErr.clear();
    });
    if (widget.lines.isEmpty) return _say(s.emptyOrder);
    final errors = _validate();
    if (errors.isNotEmpty) {
      _say(s.needDetails);
      final first = errors.keys.first;
      _nodes[first]?.requestFocus();
      return;
    }
    if (_quoting) return _say(s.quoting);
    final q = _quote;
    if (q == null) return _say(s.quoteFailed);
    if (!q.deliveryAvailable) return _say(s.notDelivering);
    final method = _method;
    if (method == null) return _say(s.chooseMethod);

    final customer = <String, String>{
      'name': _v('name'),
      'phone': normalisePhone(_v('phone')) ?? '',
      'governorate': _gov!,
      'area': _v('area'),
      'block': _v('block'),
      'street': _v('street'),
      'building': _v('building'),
      'floor': _v('floor'),
      'flat': _v('flat'),
      'note': _v('note'),
    };
    final trackId = _trackIdFor(jsonEncode({
      'lines': [for (final l in widget.lines) l.toItem()],
      'customer': customer,
      'method': method,
    }));

    setState(() => _placing = true);
    try {
      final placed = await widget.api.placeOrder(
        trackId: trackId,
        lines: widget.lines,
        customer: customer,
        paymentMethod: method,
        lang: s.lang,
        expectedTotalFils: q.totalFils,
      );
      _attemptId = null;
      _attemptKey = null;
      if (_remember) {
        await _save(customer);
      } else {
        await _forget();
      }
      // Cash goes to the shop's result page; KNET to the bank's page, as on the website. Both open in the browser.
      final query = 'trackid=${Uri.encodeQueryComponent(placed.trackId)}&lang=${s.lang}';
      final url = method == 'cod'
          ? '${widget.api.base}/payment/result?status=cod&$query'
          : '${widget.api.base}/knet/pay.php?$query';
      await widget.open(url);
      if (mounted) Navigator.of(context).pop(placed);
    } on ShopException catch (e) {
      if (mounted) _refused(e);
    } finally {
      if (mounted) setState(() => _placing = false);
    }
  }

  String _nameOf(String slug) {
    for (final l in widget.lines) {
      if (l.slug == slug) return l.name;
    }
    return slug;
  }

  String _sizeLabel(String size) => size == 'ONE' ? s.oneSize : size;

  /// Says why the shop refused the order, in the sheet's own words, and puts the focus where the shopper must act.
  void _refused(ShopException e) {
    final t = e.token;
    if (t == 'quote_changed') {
      _say(s.quoteChanged);
      _loadQuote();
    } else if (t == 'previous_order_pending') {
      _say(s.cooldown);
    } else if (t == 'timeout') {
      _say(s.timeoutOrder);
    } else if (t == 'offline') {
      _say(s.orderOffline);
    } else if (t.startsWith('out_of_stock_')) {
      final parts = t.substring('out_of_stock_'.length).split('_');
      _say(s.soldOutOne(_nameOf(parts[0]), parts.length > 1 ? _sizeLabel(parts[1]) : ''));
      _loadQuote();
    } else if (t.startsWith('unavailable_')) {
      _say(s.unavailableOne(_nameOf(t.substring('unavailable_'.length))));
    } else if (t.startsWith('size_required_')) {
      _say(s.needSizeOne(_nameOf(t.substring('size_required_'.length))));
    } else if (t == 'payment_method_unavailable' || t == 'invalid_payment_method') {
      _say(s.methodUnavailable);
      _loadMethods();
    } else if (t == 'empty_cart') {
      _say(s.emptyOrder);
    } else {
      final m = RegExp(r'^(missing|invalid|too_long)_([a-z]+)$').firstMatch(t);
      final key = m?.group(2);
      if (key != null && (_fields.contains(key) || key == 'governorate')) {
        setState(() => _serverErr[key] = s.fieldError(key));
        _say(s.needDetails);
        _nodes[key]?.requestFocus();
      } else {
        _say(s.orderFailed);
      }
    }
  }

  void _dismissKeyboard() => FocusManager.instance.primaryFocus?.unfocus();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(s.orderTitle)),
      body: GestureDetector(
        behavior: HitTestBehavior.translucent,
        onTap: _dismissKeyboard,
        child: ListView(
          // The bottom bar with the Place order button sits over the list's end: the padding lets the last field scroll clear of it.
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
          children: [
            _lines(),
            const SizedBox(height: 8),
            _totals(),
            const SizedBox(height: 20),
            _heading(s.deliveryDetails),
            _field('name', type: TextInputType.name),
            _field('phone', type: TextInputType.phone),
            _heading(s.governorate),
            _governorates(),
            const SizedBox(height: 12),
            _field('area'),
            _field('block', type: TextInputType.text),
            _field('street'),
            _field('building'),
            _field('floor'),
            _field('flat'),
            _field('note', type: TextInputType.multiline),
            CheckboxListTile(
              value: _remember,
              onChanged: (v) => setState(() => _remember = v ?? true),
              title: Text(s.remember),
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
            ),
            const SizedBox(height: 12),
            _heading(s.payment),
            _payment(),
          ],
        ),
      ),
      bottomNavigationBar: _bottomBar(),
    );
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: 8, bottom: 8),
        child: Text(text, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
      );

  Widget _lines() {
    if (widget.lines.isEmpty) return Text(s.emptyOrder, style: const TextStyle(color: muted, height: 1.5));
    return Column(children: [for (var i = 0; i < widget.lines.length; i++) _lineTile(i)]);
  }

  Widget _lineTile(int i) {
    final l = widget.lines[i];
    final size = l.size;
    return Card(
      color: surface,
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(l.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800)),
              if (size != null && size.isNotEmpty) Text('${s.sizeWord}: ${_sizeLabel(size)}', style: const TextStyle(color: muted)),
              Text(s.money(l.price), style: const TextStyle(color: orange, fontWeight: FontWeight.w700)),
            ]),
          ),
          IconButton(
            tooltip: s.less,
            onPressed: l.qty > 1 ? () => _qty(i, -1) : null,
            icon: const Icon(Icons.remove_circle_outline),
          ),
          SizedBox(width: 26, child: Text('${l.qty}', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w900))),
          IconButton(
            tooltip: s.more,
            onPressed: l.qty < maxQty ? () => _qty(i, 1) : null,
            icon: const Icon(Icons.add_circle_outline),
          ),
          IconButton(tooltip: s.removeLine, onPressed: () => _remove(i), icon: const Icon(Icons.delete_outline)),
        ]),
      ),
    );
  }

  Widget _totals() {
    final q = _quote;
    if (_quoteFailed) {
      return Row(children: [
        Expanded(child: Text(s.quoteFailed, style: const TextStyle(color: problem))),
        TextButton(onPressed: _loadQuote, child: Text(s.retry)),
      ]);
    }
    if (q == null) {
      return _quoting ? Text(s.quoting, style: const TextStyle(color: muted)) : const SizedBox.shrink();
    }
    String delivery() {
      if (_gov == null) return s.chooseArea;
      if (!q.deliveryAvailable) return '—';
      if (q.deliveryFree || q.delivery <= 0) return s.free;
      return s.money(q.delivery);
    }

    Widget row(String label, String value, {bool big = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(child: Text(label, style: TextStyle(color: big ? Colors.white : muted, fontWeight: big ? FontWeight.w900 : FontWeight.w500, fontSize: big ? 17 : 15))),
            const SizedBox(width: 8),
            Text(value, textAlign: TextAlign.end, style: TextStyle(fontWeight: big ? FontWeight.w900 : FontWeight.w700, color: big ? orange : Colors.white, fontSize: big ? 17 : 15)),
          ]),
        );
    return Column(children: [
      row(s.subtotal, s.money(q.subtotal)),
      if (q.discount > 0) row(s.discount, '− ${s.money(q.discount)}'),
      row(s.delivery, delivery()),
      const Divider(height: 20),
      row(s.total, s.money(q.totalFils / 1000), big: true),
      if (_gov != null && !q.deliveryAvailable)
        Padding(padding: const EdgeInsets.only(top: 4), child: Text(s.notDelivering, style: const TextStyle(color: problem))),
      if (_quoting) Text(s.quoting, style: const TextStyle(color: muted)),
    ]);
  }

  Widget _field(String k, {TextInputType? type}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(
          key: ValueKey('f-$k'),
          controller: _ctl[k],
          focusNode: _nodes[k],
          keyboardType: type,
          maxLength: _maxLength[k],
          minLines: k == 'note' ? 2 : 1,
          maxLines: k == 'note' ? 3 : 1,
          textInputAction: k == 'note' ? TextInputAction.done : TextInputAction.next,
          decoration: InputDecoration(
            labelText: s.fieldLabel(k),
            errorText: _err(k),
            counterText: '',
            filled: true,
            fillColor: surface,
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
          ),
          onChanged: (_) => setState(() => _serverErr.remove(k)),
        ),
      );

  Widget _governorates() {
    final err = _err('governorate');
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final g in governorates)
          ChoiceChip(
            key: ValueKey('gov-${g.id}'),
            label: Text(g.name(s.ar)),
            selected: _gov == g.id,
            onSelected: (_) => _setGov(g.id),
            selectedColor: orange,
            backgroundColor: surface,
            labelStyle: TextStyle(color: _gov == g.id ? charcoal : Colors.white, fontWeight: FontWeight.w700),
            side: BorderSide.none,
          ),
      ]),
      if (err != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(err, style: const TextStyle(color: problem))),
    ]);
  }

  Widget _payment() {
    if (_methodsFailed) {
      return Row(children: [
        Expanded(child: Text(s.methodsFailed, style: const TextStyle(color: problem))),
        TextButton(onPressed: _loadMethods, child: Text(s.retry)),
      ]);
    }
    final list = _methods;
    if (list == null) return Text(s.loading, style: const TextStyle(color: muted));
    if (list.isEmpty) return Text(s.noMethods, style: const TextStyle(color: muted));
    return Column(children: [for (final m in list) _methodTile(m)]);
  }

  Widget _methodTile(String m) {
    final sel = _method == m;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Semantics(
        button: true,
        selected: sel,
        child: Material(
          color: surface,
          borderRadius: BorderRadius.circular(14),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => setState(() => _method = m),
            child: Container(
              constraints: const BoxConstraints(minHeight: 52),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: sel ? orange : Colors.white24, width: sel ? 2 : 1),
              ),
              child: Row(children: [
                Icon(sel ? Icons.radio_button_checked : Icons.radio_button_unchecked, color: sel ? orange : Colors.white70),
                const SizedBox(width: 12),
                Expanded(child: Text(s.methodLabel(m), style: const TextStyle(fontWeight: FontWeight.w700))),
              ]),
            ),
          ),
        ),
      ),
    );
  }

  /// The Place order button, with the reason it did not go through just above it: where the shopper's eye already is.
  Widget _bottomBar() {
    final q = _quote;
    final label = _placing
        ? s.placing
        : (q == null || _quoting ? s.placeOrder : '${s.placeOrder} · ${s.money(q.totalFils / 1000)}');
    return SafeArea(
      top: false,
      child: Container(
        color: charcoal,
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (_banner.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Semantics(
                liveRegion: true,
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: surfaceHigh, borderRadius: BorderRadius.circular(14), border: Border.all(color: problem)),
                  child: Text(_banner, style: const TextStyle(fontWeight: FontWeight.w700, height: 1.4)),
                ),
              ),
            ),
          FilledButton(
            onPressed: _placing ? null : _place,
            style: FilledButton.styleFrom(
              backgroundColor: orange,
              foregroundColor: charcoal,
              minimumSize: const Size(double.infinity, 52),
              textStyle: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16),
            ),
            child: Text(label, textAlign: TextAlign.center),
          ),
        ]),
      ),
    );
  }
}
