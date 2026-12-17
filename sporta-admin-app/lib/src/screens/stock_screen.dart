import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

/// Stock by item and size. Tap a row to receive, return, write off or count pieces: the same `inventory_adjust` the website uses,
/// with the row's version, so two people adjusting the same size cannot overwrite each other.
class StockScreen extends StatefulWidget {
  const StockScreen({super.key});
  @override
  State<StockScreen> createState() => _StockScreenState();
}

class _StockScreenState extends State<StockScreen> {
  final _search = TextEditingController();
  List<Variant> _all = [];
  bool _loading = true;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final app = context.read<AppState>();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await app.api.get('variants');
      if (!mounted) return;
      final list = [for (final r in (rows as List)) Variant.fromJson(Map<String, dynamic>.from(r as Map))];
      // Out and low first: they are the ones that need a decision.
      list.sort((a, b) {
        int rank(Variant v) => v.isOut ? 0 : (v.isLow ? 1 : 2);
        final c = rank(a).compareTo(rank(b));
        return c != 0 ? c : a.nameEn.compareTo(b.nameEn);
      });
      setState(() {
        _all = list;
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
    if (_loading && _all.isEmpty) return const Center(child: CircularProgressIndicator());
    if (_error != null && _all.isEmpty) return ErrorBox(error: _error!, onRetry: _load);
    final q = _search.text.trim().toLowerCase();
    final shown = q.isEmpty ? _all : _all.where((v) => '${v.nameEn} ${v.nameAr} ${v.sku} ${v.size}'.toLowerCase().contains(q)).toList();
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
        child: TextField(
          controller: _search,
          decoration: InputDecoration(hintText: s.t('searchStock'), prefixIcon: const Icon(Icons.search), isDense: true),
          onChanged: (_) => setState(() {}),
        ),
      ),
      Expanded(
        child: RefreshIndicator(
          onRefresh: _load,
          child: shown.isEmpty
              ? ListView(children: [Padding(padding: const EdgeInsets.all(32), child: Center(child: Text(s.t('nothing'))))])
              : ListView.builder(
                  itemCount: shown.length,
                  itemBuilder: (context, i) {
                    final v = shown[i];
                    return Card(
                      child: ListTile(
                        onTap: () async {
                          final done = await showModalBottomSheet<bool>(
                            context: context,
                            isScrollControlled: true,
                            builder: (_) => ChangeNotifierProvider.value(value: context.read<AppState>(), child: AdjustSheet(variant: v)),
                          );
                          if (done == true) _load();
                        },
                        title: Text('${s.ar && v.nameAr.isNotEmpty ? v.nameAr : v.nameEn} · ${v.size}', maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text(v.sku, style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
                        trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                          Text('${v.stock}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                          if (v.isOut) Pill(s.t('outOfStock'), color: Brand.bad) else if (v.isLow) Pill(s.t('lowStock'), color: Brand.orangeDeep),
                        ]),
                      ),
                    );
                  },
                ),
        ),
      ),
    ]);
  }
}

/// The bottom sheet that sends one adjustment.
class AdjustSheet extends StatefulWidget {
  const AdjustSheet({super.key, required this.variant});
  final Variant variant;
  @override
  State<AdjustSheet> createState() => _AdjustSheetState();
}

class _AdjustSheetState extends State<AdjustSheet> {
  String _type = 'receive';
  final _qty = TextEditingController();
  final _note = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _qty.dispose();
    _note.dispose();
    super.dispose();
  }

  /// The body `inventory_adjust` accepts, or null with the reason in [_error].
  Map<String, dynamic>? _body(AppState app) {
    final n = int.tryParse(_qty.text.trim());
    final note = _note.text.trim();
    if (n == null || n < (_type == 'count' ? 0 : 1) || n > 999999) {
      _error = app.s.ar ? 'أدخل رقمًا صحيحًا.' : 'Enter a whole number.';
      return null;
    }
    if (note.length < 3) {
      _error = app.s.ar ? 'اكتب سببًا من ٣ أحرف على الأقل.' : 'Write a reason of at least 3 letters.';
      return null;
    }
    return {
      'sku': widget.variant.sku,
      'type': _type,
      if (_type == 'count') 'target_stock': n else 'quantity': n,
      'expected_version': widget.variant.version,
      'note': note,
    };
  }

  Future<void> _send() async {
    final app = context.read<AppState>();
    final body = _body(app);
    if (body == null) {
      setState(() {});
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await app.api.post('inventory_adjust', body);
      if (mounted) Navigator.of(context).pop(true);
    } on AuthRequired {
      app.sessionEnded();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = app.s.error(e.code));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    final s = app.s;
    final v = widget.variant;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('${s.ar && v.nameAr.isNotEmpty ? v.nameAr : v.nameEn} · ${v.size}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        Text('${v.stock} ${s.t('pieces')} · ${v.sku}', style: const TextStyle(color: Brand.muted)),
        const SizedBox(height: 12),
        Wrap(spacing: 6, children: [
          for (final t in ['receive', 'return', 'damage', 'count'])
            ChoiceChip(label: Text(s.t(t)), selected: _type == t, onSelected: (_) => setState(() => _type = t)),
        ]),
        const SizedBox(height: 12),
        TextField(
          controller: _qty,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(labelText: _type == 'count' ? s.t('target') : s.t('quantity')),
        ),
        const SizedBox(height: 10),
        TextField(controller: _note, decoration: InputDecoration(labelText: s.t('reason'))),
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: const TextStyle(color: Brand.bad))),
        const SizedBox(height: 14),
        FilledButton(onPressed: _busy ? null : _send, child: Text(s.t('confirm'))),
      ]),
    );
  }
}
