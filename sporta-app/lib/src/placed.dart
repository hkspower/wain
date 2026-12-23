import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'app_scope.dart';
import 'bits.dart';
import 'icon.dart';
import 'order.dart';
import 'orders.dart';
import 'orders_screen.dart';
import 'palette.dart';
import 'shop_words.dart';

/// After the order. A cash order is confirmed here. A KNET order is paid on the bank's page, which opens over the app; this page waits
/// for the shop to say how it went.
class PlacedScreen extends StatefulWidget {
  const PlacedScreen({super.key, required this.order});
  final PlacedOrder order;

  @override
  State<PlacedScreen> createState() => _PlacedScreenState();
}

class _PlacedScreenState extends State<PlacedScreen> with WidgetsBindingObserver {
  OrderState? _state;
  Timer? _again;
  int _asked = 0;
  bool _started = false;

  bool get _knet => widget.order.paymentMethod == 'knet';
  String get _track => widget.order.trackId;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started || !_knet) return;
    _started = true;
    WidgetsBinding.instance.addPostFrameCallback((_) => _pay());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _again?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _knet && _state?.payment != 'paid') {
      _asked = 0;
      _look();
    }
  }

  Future<void> _pay() async {
    final AppScope(:app, :s) = AppScope.of(context);
    unawaited(app.open('${app.api.base}/knet/pay.php?trackid=${Uri.encodeQueryComponent(_track)}&lang=${s.lang}'));
    _asked = 0;
    _look();
  }

  /// Asks the shop how the payment went: every four seconds for about four minutes, then only when the shopper comes back or asks.
  Future<void> _look() async {
    _again?.cancel();
    final orders = AppScope.of(context).app.orders;
    try {
      final state = await orders.read(_track);
      if (!mounted) return;
      if (state != null && state.payment != _state?.payment && state.payment == 'paid') HapticFeedback.mediumImpact();
      setState(() => _state = state ?? _state);
    } on ShopException {
      // offline while the bank's page is open: asked again below
    }
    if (!mounted || (_state != null && _state!.payment != 'pending')) return;
    if (_asked++ < 60) _again = Timer(const Duration(seconds: 4), _look);
  }

  @override
  Widget build(BuildContext context) {
    final AppScope(:app, :s) = AppScope.of(context);
    final paid = _state?.paid == true, failed = _state?.payment == 'failed';
    final waiting = _knet && !paid && !failed;
    final (icon, title, text) = failed
        ? (SIcon.xCircle, s.payFailed, s.payFailedText)
        : waiting
            ? (SIcon.card, s.payTitle, s.payText)
            : (SIcon.checkCircle, paid ? s.payDone : s.orderIn, '');
    final zone = app.shop.data?.delivery.zones.values.map((z) => s.ar ? z.ar : z.en).where((t) => t.isNotEmpty).toSet();
    final steps = [
      zone != null && zone.length == 1 && zone.first.isEmpty ? s.next1 : s.next1,
      if (!_knet) s.nextCash(s.money(widget.order.amount)),
      s.next3,
    ];
    void leave() => Navigator.of(context).popUntil((r) => r.isFirst);
    return PopScope(
      child: Scaffold(
        appBar: AppBar(automaticallyImplyLeading: false, actions: [RoundButton(SIcon.close, label: s.closeWord, onTap: leave), const SizedBox(width: 6)]),
        body: ListView(padding: const EdgeInsets.fromLTRB(gutter, 8, gutter, 28), children: [
          Center(
            child: TweenAnimationBuilder<double>(
              key: ValueKey(icon),
              tween: Tween(begin: MediaQuery.disableAnimationsOf(context) ? 1 : 0.6, end: 1),
              duration: const Duration(milliseconds: 420),
              curve: Curves.easeOutBack,
              builder: (_, v, child) => Transform.scale(scale: v, child: child),
              child: Container(width: 92, height: 92, decoration: BoxDecoration(color: failed ? surface : orange, shape: BoxShape.circle), child: Center(child: SportaIcon(icon, size: 46, color: failed ? problem : charcoal))),
            ),
          ),
          const SizedBox(height: 18),
          Semantics(header: true, liveRegion: true, child: Text(title, textAlign: TextAlign.center, style: heading(24, ar: s.ar))),
          if (text.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(text, textAlign: TextAlign.center, style: const TextStyle(color: muted, height: 1.55))),
          const SizedBox(height: 20),
          OrderNumber(track: _track, amount: widget.order.amount, method: widget.order.paymentMethod),
          if (waiting) ...[
            const SizedBox(height: 14),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: orange)),
              const SizedBox(width: 10),
              Text(_state == null ? s.payChecking : s.payNot, style: const TextStyle(color: muted)),
            ]),
            const SizedBox(height: 14),
            FilledButton(onPressed: _pay, child: Text(s.payOpen)),
          ] else if (!failed) ...[
            const SizedBox(height: 24),
            Text(s.whatNext, style: heading(17, ar: s.ar)),
            for (final (i, t) in steps.indexed)
              Padding(
                padding: const EdgeInsets.only(top: 14),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Container(width: 28, height: 28, decoration: const BoxDecoration(color: surface, shape: BoxShape.circle), child: Center(child: Text(s.number(i + 1), style: const TextStyle(color: orange, fontWeight: FontWeight.w700, height: 1.2)))),
                  const SizedBox(width: 12),
                  Expanded(child: Padding(padding: const EdgeInsets.only(top: 3), child: Text(t, style: const TextStyle(height: 1.5)))),
                ]),
              ),
          ],
          const SizedBox(height: 26),
          if (!waiting && !failed) FilledButton(onPressed: () => Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => OrderScreen(track: _track))), child: Text(s.followOrder)),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: leave, child: Text(s.keepShopping)),
          TextButton(onPressed: () => app.open(whatsappWith(app.whatsapp, s.aboutOrder(_track))), child: Text(s.helpOrder)),
        ]),
      ),
    );
  }
}

/// The order's number, large enough to read out, with one tap to copy it.
class OrderNumber extends StatefulWidget {
  const OrderNumber({super.key, required this.track, required this.amount, required this.method});
  final String track, method;
  final double amount;

  @override
  State<OrderNumber> createState() => _OrderNumberState();
}

class _OrderNumberState extends State<OrderNumber> {
  bool _copied = false;
  Timer? _back;

  @override
  void dispose() {
    _back?.cancel();
    super.dispose();
  }

  void _copy() {
    Clipboard.setData(ClipboardData(text: widget.track));
    HapticFeedback.selectionClick();
    setState(() => _copied = true);
    _back?.cancel();
    _back = Timer(const Duration(milliseconds: 2400), () {
      if (mounted) setState(() => _copied = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = AppScope.of(context).s;
    return Container(
      padding: const EdgeInsetsDirectional.fromSTEB(16, 14, 8, 14),
      decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18)),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(s.orderNumber, style: const TextStyle(color: muted, fontSize: 13, height: 1.4)),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: AlignmentDirectional.centerStart,
              child: Text(widget.track, textDirection: TextDirection.ltr, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 19, letterSpacing: 0.6, height: 1.45)),
            ),
            Text('${s.money(widget.amount)} · ${s.methodLabel(widget.method)}', style: const TextStyle(color: muted, fontSize: 13, height: 1.45)),
          ]),
        ),
        TextButton(
          onPressed: _copy,
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            SportaIcon(_copied ? SIcon.check : SIcon.copy, size: 18, color: orange),
            const SizedBox(width: 6),
            Semantics(liveRegion: true, child: Text(_copied ? s.copied : s.copyNumber)),
          ]),
        ),
      ]),
    );
  }
}
