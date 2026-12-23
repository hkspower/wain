import 'dart:convert';

import 'package:flutter/foundation.dart' show defaultTargetPlatform, TargetPlatform;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app_scope.dart';
import 'bag_screen.dart';
import 'bits.dart';
import 'facts.dart';
import 'icon.dart';
import 'kuwait.dart';
import 'order.dart';
import 'orders.dart';
import 'palette.dart';
import 'photo.dart';
import 'placed.dart';
import 'shop_words.dart';
import 'strings.dart';

const _savedKey = 'delivery';

/// The address and phone fields. The lengths are the server's own limits.
const _fields = ['name', 'phone', 'area', 'block', 'street', 'building', 'floor', 'flat', 'note'];
const _maxLength = {'name': 80, 'phone': 20, 'area': 60, 'block': 12, 'street': 40, 'building': 24, 'floor': 16, 'flat': 16, 'note': 280};

/// Opens the checkout for the bag. When the order is placed the bag is emptied, the phone remembers the order, and the page that
/// says so takes the checkout's place.
Future<PlacedOrder?> checkout(BuildContext context) => Navigator.of(context, rootNavigator: true).push<PlacedOrder>(MaterialPageRoute(builder: (_) => const Checkout()));

/// Who, where and how to pay, then the order.
///
/// Nothing here sets a price. The total on screen is the shop's own quote (api.php?r=discount), the order is priced again by the
/// shop, and an order whose total moved is refused (`quote_changed`) so the shopper sees the new figure first.
class Checkout extends StatefulWidget {
  const Checkout({super.key});

  @override
  State<Checkout> createState() => _CheckoutState();
}

class _CheckoutState extends State<Checkout> {
  final _ctl = {for (final k in _fields) k: TextEditingController()};
  final _nodes = {for (final k in _fields) k: FocusNode()};
  final _places = {for (final k in [..._fields, 'governorate']) k: GlobalKey()};
  final _code = TextEditingController();
  String? _gov;

  Quote? _quote;
  bool _quoting = false;
  bool _quoteFailed = false;
  int _quoteSeq = 0;
  String _codeOn = '';
  String _codeProblem = '';
  bool _codeOpen = false;

  List<String>? _methods;
  bool _methodsFailed = false;
  String? _method;

  bool _remember = true;
  bool _placing = false;
  bool _touched = false;
  bool _linesOpen = false;
  String _banner = '';
  final _serverErr = <String, String>{};

  // The number of the attempt in progress. It is kept while the order does not change, so a retry after a dropped connection is the
  // same attempt: the shop answers with the order it already has, never a second one.
  String? _attemptKey;
  String? _attemptId;

  late App app;
  late S s;
  bool _started = false;

  List<CartLine> get _lines => app.bag.lines;
  String _v(String k) => _ctl[k]!.text.trim();

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final scope = AppScope.of(context);
    app = scope.app;
    s = scope.s;
    if (_started) return;
    _started = true;
    _restore();
    _loadMethods();
    _loadQuote();
  }

  @override
  void dispose() {
    for (final c in [..._ctl.values, _code]) {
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
        if (g is String && _gov == null && app.facts.governorate(g) != null) _gov = g;
      });
      if (_gov != null) _loadQuote();
    } catch (_) {
      // Storage blocked or unreadable: the form simply starts empty.
    }
  }

  Future<void> _keep(Map<String, String> customer) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      // the note is about one delivery, not about the address
      _remember ? await prefs.setString(_savedKey, jsonEncode({...customer, 'note': '', 'governorate': _gov})) : await prefs.remove(_savedKey);
    } catch (_) {}
  }

  Future<void> _loadMethods() async {
    setState(() => _methodsFailed = false);
    try {
      final c = await app.api.checkoutConfig();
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

  /// The shop's total for the bag, the chosen governorate and the code. A newer request makes an older answer stale.
  Future<void> _loadQuote({String? tryCode}) async {
    final seq = ++_quoteSeq;
    if (_lines.isEmpty) {
      setState(() {
        _quote = null;
        _quoting = _quoteFailed = false;
      });
      return;
    }
    setState(() {
      _quoting = true;
      _quoteFailed = false;
      if (tryCode != null) _codeProblem = '';
    });
    try {
      final code = tryCode ?? _codeOn;
      final q = await app.api.quote(_lines, governorate: _gov, code: code);
      if (mounted && seq == _quoteSeq) {
        setState(() {
          _quote = q;
          _codeOn = code;
        });
      }
    } on ShopException catch (e) {
      if (!mounted || seq != _quoteSeq) return;
      final aboutCode = e.token.startsWith('discount_') || (tryCode != null && tryCode.isNotEmpty && e.token == 'too_many_attempts');
      setState(() {
        if (aboutCode) {
          // The code is refused; the order goes on without it.
          _codeProblem = s.refusal(e.token) ?? s.quoteFailed;
          _codeOpen = true;
          _codeOn = '';
        } else {
          _quote = null;
          _quoteFailed = true;
        }
      });
      if (aboutCode && (tryCode == null || _quote == null || _quote!.discount > 0)) return _loadQuote();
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

  void _useCode() {
    final code = _code.text.trim();
    if (code.isEmpty) return;
    FocusManager.instance.primaryFocus?.unfocus();
    _loadQuote(tryCode: code);
  }

  void _dropCode() {
    _code.clear();
    setState(() {
      _codeOn = '';
      _codeProblem = '';
    });
    _loadQuote();
  }

  /// The checks the form makes before it asks the shop. The shop checks again on its own.
  Map<String, String> _validate() => {
        if (_v('name').length < 2) 'name': 'name',
        if (normalisePhone(_v('phone')) == null) 'phone': 'phone',
        if (_v('area').length < 2 || _gov == null) 'area': 'area',
        if (_v('block').isEmpty) 'block': 'block',
        if (_v('street').isEmpty) 'street': 'street',
        if (_v('building').isEmpty) 'building': 'building',
      };

  /// The message under a field: the shop's own answer, else the form's check once the shopper has tried to place the order.
  String? _err(String k) {
    if (_serverErr[k] != null) return _serverErr[k];
    if (!_touched) return null;
    return _validate().containsKey(k) ? s.fieldError(k) : null;
  }

  String _trackIdFor(String fingerprint) {
    if (_attemptKey == fingerprint && _attemptId != null) return _attemptId!;
    _attemptKey = fingerprint;
    return _attemptId = newTrackId();
  }

  void _say(String msg) {
    if (msg.isNotEmpty) HapticFeedback.heavyImpact();
    setState(() => _banner = msg);
  }

  void _show(String field) {
    final at = _places[field]?.currentContext;
    if (at != null) Scrollable.ensureVisible(at, alignment: 0.2, duration: const Duration(milliseconds: 260), curve: Curves.easeOut);
    if (field != 'area') _nodes[field]?.requestFocus();
  }

  Future<void> _place() async {
    if (_placing) return;
    setState(() {
      _touched = true;
      _banner = '';
      _serverErr.clear();
    });
    if (_lines.isEmpty) return _say(s.bagEmpty);
    final errors = _validate();
    if (errors.isNotEmpty) {
      _say(s.needDetails);
      return _show(errors.keys.first);
    }
    if (_quoting) return _say(s.quoting);
    final q = _quote;
    if (q == null) return _say(s.quoteFailed);
    if (!q.deliveryAvailable) return _say(s.notDelivering);
    final method = _method;
    if (method == null) return _say(s.chooseMethod);

    final customer = <String, String>{
      for (final k in _fields) k: _v(k),
      'phone': normalisePhone(_v('phone')) ?? '',
      'governorate': _gov!,
    };
    final trackId = _trackIdFor(jsonEncode({
      'lines': [for (final l in _lines) l.toItem()],
      'customer': customer,
      'method': method,
      'code': _codeOn,
    }));

    setState(() => _placing = true);
    try {
      final placed = await app.api.placeOrder(
        trackId: trackId,
        lines: _lines,
        customer: customer,
        paymentMethod: method,
        lang: s.lang,
        expectedTotalFils: q.totalFils,
        discountCode: _codeOn,
        source: defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android',
      );
      _attemptId = _attemptKey = null;
      await _keep(customer);
      app.orders.add(SavedOrder(track: placed.trackId, at: DateTime.now(), amount: placed.amount, method: method, key: placed.invoiceKey, pieces: app.bag.count, image: _lines.first.image));
      app.bag.clear();
      HapticFeedback.mediumImpact();
      if (mounted) Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => PlacedScreen(order: placed)), result: placed);
    } on ShopException catch (e) {
      if (mounted) _refused(e);
    } finally {
      if (mounted) setState(() => _placing = false);
    }
  }

  String _nameOf(String slug) => _lines.where((l) => l.slug == slug).firstOrNull?.title(s.ar) ?? slug;

  /// Says why the shop refused the order, in the app's own words, and puts the shopper where they must act.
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
      _say(s.soldOutOne(_nameOf(parts[0]), parts.length > 1 ? sizeLabel(parts[1], s) : ''));
      app.shop.load(); // the bag then says which line it is
      _loadQuote();
    } else if (t.startsWith('unavailable_')) {
      _say(s.unavailableOne(_nameOf(t.substring('unavailable_'.length))));
      app.shop.load();
    } else if (t.startsWith('size_required_')) {
      _say(s.needSizeOne(_nameOf(t.substring('size_required_'.length))));
    } else if (t == 'payment_method_unavailable' || t == 'invalid_payment_method') {
      _say(s.methodUnavailable);
      _loadMethods();
    } else if (t.startsWith('discount_')) {
      setState(() {
        _codeProblem = s.refusal(t) ?? '';
        _codeOpen = true;
        _codeOn = '';
      });
      _say(s.refusal(t) ?? s.orderFailed);
      _loadQuote();
    } else if (s.refusal(t) != null) {
      _say(s.refusal(t)!);
    } else {
      final m = RegExp(r'^(missing|invalid|too_long)_([a-z]+)$').firstMatch(t);
      final key = m?.group(2) == 'governorate' ? 'area' : m?.group(2);
      if (key != null && _fields.contains(key)) {
        setState(() => _serverErr[key] = s.fieldError(key));
        _say(s.needDetails);
        _show(key);
      } else {
        _say(s.orderFailed);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(s.checkout)),
      body: GestureDetector(
        behavior: HitTestBehavior.translucent,
        onTap: () => FocusManager.instance.primaryFocus?.unfocus(),
        child: ListView(
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          physics: const BouncingScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 28),
          children: [
            _summary(),
            _heading(s.you),
            _field('name', type: TextInputType.name, autofill: AutofillHints.name),
            _field('phone', type: TextInputType.phone, autofill: AutofillHints.telephoneNumber),
            _heading(s.address),
            _area(),
            _pair(_field('block'), _field('street'), 2, 3),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(flex: 4, child: _field('building')),
              const SizedBox(width: 10),
              Expanded(flex: 3, child: _field('floor', short: true)),
              const SizedBox(width: 10),
              Expanded(flex: 3, child: _field('flat', short: true)),
            ]),
            _field('note', type: TextInputType.multiline),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              value: _remember,
              activeTrackColor: orange,
              onChanged: (v) => setState(() => _remember = v),
              title: Text(s.remember, style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text(s.keepNote, style: const TextStyle(color: muted, height: 1.4)),
            ),
            _heading(s.payment),
            _payment(),
            _discount(),
            _totals(),
            Padding(padding: const EdgeInsets.only(top: 14), child: Text(s.privacyNote, style: const TextStyle(color: muted, fontSize: 13, height: 1.5))),
          ],
        ),
      ),
      bottomNavigationBar: _bottomBar(),
    );
  }

  Widget _pair(Widget a, Widget b, int fa, int fb) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(flex: fa, child: a), const SizedBox(width: 10), Expanded(flex: fb, child: b)]);

  Widget _heading(String text) => Padding(padding: const EdgeInsets.only(top: 22, bottom: 12), child: Semantics(header: true, child: Text(text, style: heading(17, ar: s.ar))));

  /// The bag in one line: its pictures and how much is in it. It opens to the pieces.
  Widget _summary() {
    if (_lines.isEmpty) return Text(s.bagEmpty, style: const TextStyle(color: muted));
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Pressable(
          label: '${s.summary}, ${s.items(app.bag.count)}',
          selected: _linesOpen,
          onTap: () => setState(() => _linesOpen = !_linesOpen),
          child: Row(children: [
            for (final l in _lines.take(3))
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 6),
                child: ClipRRect(borderRadius: BorderRadius.circular(10), child: SizedBox(width: 44, height: 55, child: Photo(l.image == null ? null : app.api.absolute(l.image!), decodeWidth: 160, alignment: const Alignment(0, -0.6)))),
              ),
            const SizedBox(width: 6),
            Expanded(child: Text(s.items(app.bag.count), style: const TextStyle(fontWeight: FontWeight.w700))),
            AnimatedRotation(turns: _linesOpen ? 0.5 : 0, duration: const Duration(milliseconds: 180), child: const SportaIcon(SIcon.chevronDown, size: 20, color: muted)),
          ]),
        ),
        AnimatedSize(
          duration: const Duration(milliseconds: 180),
          alignment: Alignment.topCenter,
          child: !_linesOpen
              ? const SizedBox(width: double.infinity)
              : Column(children: [
                  for (final l in _lines)
                    Padding(
                      padding: const EdgeInsets.only(top: 10),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text('${l.qty > 1 ? '${s.number(l.qty)} × ' : ''}${l.title(s.ar)}', style: const TextStyle(fontWeight: FontWeight.w600, height: 1.4)),
                            Text(lineOptions(l, app, s), style: const TextStyle(color: muted, fontSize: 13, height: 1.4)),
                          ]),
                        ),
                        const SizedBox(width: 10),
                        Text(s.money(l.price * l.qty), style: const TextStyle(height: 1.4)),
                      ]),
                    ),
                ]),
        ),
      ]),
    );
  }

  InputDecoration _look(String label, String? error) => InputDecoration(
        labelText: label,
        errorText: error,
        errorMaxLines: 2,
        counterText: '',
        filled: true,
        fillColor: surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: orange, width: 1.5)),
        errorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: problem)),
        focusedErrorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: problem, width: 1.5)),
      );

  Widget _field(String k, {TextInputType? type, String? autofill, bool short = false}) => Padding(
        key: _places[k],
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(
          key: ValueKey('f-$k'),
          controller: _ctl[k],
          focusNode: _nodes[k],
          keyboardType: type,
          autofillHints: autofill == null ? null : [autofill],
          maxLength: _maxLength[k],
          minLines: k == 'note' ? 2 : 1,
          maxLines: k == 'note' ? 3 : 1,
          textInputAction: k == 'note' ? TextInputAction.done : TextInputAction.next,
          decoration: _look(short ? s.shortLabel(k) : s.fieldLabel(k), _err(k)),
          onChanged: (_) => setState(() => _serverErr.remove(k)),
        ),
      );

  /// The area is chosen from a list, and brings its governorate with it: the fee depends on it, and most people do not think of it.
  Widget _area() {
    final gov = app.facts.governorate(_gov);
    final has = _v('area').isNotEmpty && gov != null;
    final err = _err('area');
    return Padding(
      key: _places['area'],
      padding: const EdgeInsets.only(bottom: 12),
      child: Pressable(
        label: has ? '${s.fieldLabel('area')}: ${_v('area')}, ${s.two(gov.name)}' : s.chooseYourArea,
        onTap: _chooseArea,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            constraints: const BoxConstraints(minHeight: 58),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(14), border: Border.all(color: err == null ? Colors.transparent : problem)),
            child: Row(children: [
              const SportaIcon(SIcon.mapPin, size: 20, color: orange),
              const SizedBox(width: 12),
              Expanded(
                child: has
                    ? Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                        Text(_v('area'), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16, height: 1.35)),
                        Text(s.two(gov.name), style: const TextStyle(color: muted, fontSize: 13, height: 1.35)),
                      ])
                    : Text(s.chooseYourArea, style: const TextStyle(color: muted, fontSize: 16)),
              ),
              const SportaIcon(SIcon.chevronDown, size: 18, color: muted),
            ]),
          ),
          if (err != null) Padding(padding: const EdgeInsets.fromLTRB(14, 6, 14, 0), child: Text(err, style: const TextStyle(color: problem, fontSize: 12.5, height: 1.4))),
        ]),
      ),
    );
  }

  Future<void> _chooseArea() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final picked = await showModalBottomSheet<({String area, String governorate})>(
      context: context,
      useRootNavigator: true,
      isScrollControlled: true,
      builder: (_) => AppScope(app: app, s: s, child: const AreaPicker()),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _ctl['area']!.text = picked.area;
      _gov = picked.governorate;
      _serverErr.remove('area');
    });
    _loadQuote();
  }

  Widget _payment() {
    if (_methodsFailed) {
      return Row(children: [Expanded(child: Text(s.methodsFailed, style: const TextStyle(color: problem))), TextButton(onPressed: _loadMethods, child: Text(s.retry))]);
    }
    final list = _methods;
    if (list == null) return Text(s.loading, style: const TextStyle(color: muted));
    if (list.isEmpty) return Text(s.noMethods, style: const TextStyle(color: muted));
    return Column(children: [
      for (final m in list)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Pressable(
            label: '${s.methodLabel(m)}. ${m == 'cod' ? s.cashHint : s.knetHint}',
            selected: _method == m,
            onTap: () => setState(() => _method = m),
            child: Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(16), border: Border.all(color: _method == m ? orange : Colors.white12, width: _method == m ? 2 : 1)),
              child: Row(children: [
                SportaIcon(m == 'cod' ? SIcon.cash : SIcon.card, size: 24, color: _method == m ? orange : muted),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.methodLabel(m), style: const TextStyle(fontWeight: FontWeight.w700, height: 1.4)),
                    Text(m == 'cod' ? s.cashHint : s.knetHint, style: const TextStyle(color: muted, fontSize: 13, height: 1.45)),
                  ]),
                ),
                if (_method == m) const SportaIcon(SIcon.checkCircle, size: 22, color: orange),
              ]),
            ),
          ),
        ),
    ]);
  }

  Widget _discount() {
    if (_codeOn.isNotEmpty) {
      return Padding(
        padding: const EdgeInsets.only(top: 6),
        child: Row(children: [
          const SportaIcon(SIcon.tag, size: 18, color: orange),
          const SizedBox(width: 10),
          Expanded(child: Text(s.codeOn(_codeOn.toUpperCase()), style: const TextStyle(fontWeight: FontWeight.w600))),
          TextButton(onPressed: _dropCode, child: Text(s.removeCode)),
        ]),
      );
    }
    if (!_codeOpen) {
      return Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton(onPressed: () => setState(() => _codeOpen = true), style: TextButton.styleFrom(padding: EdgeInsets.zero), child: Text(s.haveCode)),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: TextField(
            key: const ValueKey('f-code'),
            controller: _code,
            maxLength: 40,
            autocorrect: false,
            textCapitalization: TextCapitalization.characters,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _useCode(),
            onChanged: (_) => setState(() => _codeProblem = ''),
            decoration: _look(s.code, _codeProblem.isEmpty ? null : _codeProblem),
          ),
        ),
        const SizedBox(width: 10),
        OutlinedButton(onPressed: _quoting ? null : _useCode, style: OutlinedButton.styleFrom(minimumSize: const Size(0, 56)), child: Text(s.apply)),
      ]),
    );
  }

  Widget _totals() {
    final q = _quote;
    Widget body;
    if (_quoteFailed) {
      body = Row(children: [Expanded(child: Text(s.quoteFailed, style: const TextStyle(color: problem))), TextButton(onPressed: _loadQuote, child: Text(s.retry))]);
    } else if (q == null) {
      body = Text(_quoting ? s.quoting : '', style: const TextStyle(color: muted));
    } else {
      final free = q.deliveryFree || q.delivery <= 0;
      final delivery = _gov == null ? s.chooseArea : (!q.deliveryAvailable ? '—' : (free ? s.free : s.money(q.delivery)));
      Widget row(String label, String value, {bool big = false}) => Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: TextStyle(color: big ? Colors.white : muted, fontWeight: big ? FontWeight.w700 : FontWeight.w400, fontSize: big ? 18 : 15, height: 1.4)),
              const SizedBox(width: 16),
              Expanded(child: Text(value, textAlign: TextAlign.end, style: TextStyle(fontWeight: big ? FontWeight.w700 : FontWeight.w600, color: big ? orange : Colors.white, fontSize: big ? 18 : 15, height: 1.4))),
            ]),
          );
      body = Column(children: [
        row(s.goods, s.money(q.subtotal)),
        if (q.discount > 0) row(q.applied.map((a) => a.label).where((l) => l.isNotEmpty).join(' + ').isEmpty ? s.discount : q.applied.map((a) => a.label).where((l) => l.isNotEmpty).join(' + '), '− ${s.money(q.discount)}'),
        row(s.delivery, delivery),
        const Divider(height: 20),
        row(s.total, s.money(q.totalFils / 1000), big: true),
        if (_gov != null && !q.deliveryAvailable) Padding(padding: const EdgeInsets.only(top: 6), child: Text(s.notDelivering, style: const TextStyle(color: problem, height: 1.4))),
      ]);
    }
    return Container(
      margin: const EdgeInsets.only(top: 14),
      padding: const EdgeInsets.all(16),
      constraints: const BoxConstraints(minHeight: 60),
      decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18)),
      child: AnimatedOpacity(opacity: _quoting ? 0.5 : 1, duration: const Duration(milliseconds: 120), child: body),
    );
  }

  /// The Place order button, with the reason it did not go through just above it: where the shopper's eye already is.
  Widget _bottomBar() {
    final q = _quote;
    final label = _placing ? s.placing : (q == null || _quoting ? s.placeOrder : '${s.placeOrder} · ${s.money(q.totalFils / 1000)}');
    return DecoratedBox(
      decoration: const BoxDecoration(color: charcoal, border: Border(top: BorderSide(color: hairline))),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(gutter, 10, gutter, 10),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (_banner.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Semantics(
                  liveRegion: true,
                  child: Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: surfaceHigh, borderRadius: BorderRadius.circular(14), border: Border.all(color: problem)),
                    child: Text(_banner, style: const TextStyle(fontWeight: FontWeight.w600, height: 1.4)),
                  ),
                ),
              ),
            FilledButton(
              onPressed: _placing ? null : _place,
              style: FilledButton.styleFrom(minimumSize: const Size(double.infinity, 54)),
              child: Text(label, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, height: 1.3)),
            ),
          ]),
        ),
      ),
    );
  }
}

/// Every area the shop delivers to, by governorate, with a search in both languages. An area that is not on the list can be typed.
class AreaPicker extends StatefulWidget {
  const AreaPicker({super.key});

  @override
  State<AreaPicker> createState() => _AreaPickerState();
}

class _AreaPickerState extends State<AreaPicker> {
  final _box = TextEditingController();
  String? _own; // a typed area that waits for its governorate

  @override
  void dispose() {
    _box.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    final closed = {for (final e in (app.shop.data?.delivery.zones ?? const {}).entries) if (!e.value.open) e.key};
    final q = foldText(_box.text);
    final rows = <(Governorate, List<Two>)>[
      for (final g in app.facts.governorates)
        (g, [for (final a in g.areas) if (q.isEmpty || foldText('${a.en} ${a.ar}').contains(q) || foldText(s.two(g.name)).startsWith(q)) a])
    ].where((r) => r.$2.isNotEmpty).toList();
    final typed = _box.text.trim();
    void take(String area, String gov) => Navigator.pop(context, (area: area, governorate: gov));
    return SizedBox(
      height: MediaQuery.sizeOf(context).height * 0.86,
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: _own != null
            ? ListView(padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, 24), children: [
                Text('«$_own»', style: heading(18, ar: s.ar)),
                const SizedBox(height: 6),
                Text(s.whichGovernorate, style: const TextStyle(color: muted, height: 1.5)),
                const SizedBox(height: 14),
                for (final g in app.facts.governorates)
                  if (!closed.contains(g.id)) _row(s.two(g.name), () => take(_own!, g.id), key: ValueKey('gov-${g.id}')),
              ])
            : Column(children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, 8),
                  child: TextField(
                    key: const ValueKey('area-search'),
                    controller: _box,
                    autofocus: true,
                    onChanged: (_) => setState(() {}),
                    textInputAction: TextInputAction.search,
                    decoration: InputDecoration(
                      hintText: s.searchArea,
                      filled: true,
                      fillColor: surfaceHigh,
                      prefixIcon: const Padding(padding: EdgeInsets.symmetric(horizontal: 12), child: SportaIcon(SIcon.search, size: 20, color: muted)),
                      prefixIconConstraints: const BoxConstraints(minWidth: 44),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
                    ),
                  ),
                ),
                Expanded(
                  child: ListView(padding: const EdgeInsets.fromLTRB(gutter, 0, gutter, 24), children: [
                    for (final (g, areas) in rows) ...[
                      Padding(padding: const EdgeInsets.only(top: 12, bottom: 2), child: Text(s.two(g.name), style: const TextStyle(color: orange, fontWeight: FontWeight.w700))),
                      if (closed.contains(g.id))
                        Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(s.notDelivering, style: const TextStyle(color: muted, height: 1.4)))
                      else
                        for (final a in areas) _row(s.two(a), () => take(s.two(a), g.id)),
                    ],
                    if (typed.length > 1 && !rows.any((r) => r.$2.any((a) => foldText(a.en) == q || foldText(a.ar) == q)))
                      Padding(padding: const EdgeInsets.only(top: 14), child: OutlinedButton(onPressed: () => setState(() => _own = typed), child: Text(s.useTyped(typed)))),
                  ]),
                ),
              ]),
      ),
    );
  }

  Widget _row(String text, VoidCallback onTap, {Key? key}) => InkWell(
        key: key,
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: Container(
          constraints: const BoxConstraints(minHeight: 48),
          alignment: AlignmentDirectional.centerStart,
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: hairline))),
          child: Text(text, style: const TextStyle(fontSize: 16, height: 1.4)),
        ),
      );
}
