import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'product_edit_screen.dart';

/// The catalogue: every product with its price and whether the shop shows it. The switch hides or shows a product
/// (`product_active`); editing names, prices and photos stays on the website, where the full editor is.
class ProductsScreen extends StatefulWidget {
  const ProductsScreen({super.key});
  @override
  State<ProductsScreen> createState() => _ProductsScreenState();
}

class _ProductsScreenState extends State<ProductsScreen> {
  final _search = TextEditingController();
  final Set<int> _busy = {};
  List<Product> _all = [];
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
      final rows = await app.api.get('products_all');
      if (!mounted) return;
      setState(() {
        _all = [for (final r in (rows as List)) Product.fromJson(Map<String, dynamic>.from(r as Map))];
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

  Future<void> _toggle(Product p, bool value) async {
    final app = context.read<AppState>();
    setState(() => _busy.add(p.id));
    try {
      await app.api.post('product_active', {'id': p.id, 'active': value});
      if (!mounted) return;
      setState(() => _all = [for (final x in _all) x.id == p.id ? x.copyWith(active: value) : x]);
    } on AuthRequired {
      app.sessionEnded();
    } on ApiException catch (e) {
      if (mounted) snack(context, app.s.error(e.code), bad: true);
    } finally {
      if (mounted) setState(() => _busy.remove(p.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.read<AppState>().s;
    if (_loading && _all.isEmpty) return const Center(child: CircularProgressIndicator());
    if (_error != null && _all.isEmpty) return ErrorBox(error: _error!, onRetry: _load);
    final q = _search.text.trim().toLowerCase();
    final shown = q.isEmpty ? _all : _all.where((p) => '${p.nameEn} ${p.nameAr} ${p.slug}'.toLowerCase().contains(q)).toList();
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
        child: TextField(
          controller: _search,
          decoration: InputDecoration(hintText: s.t('searchProducts'), prefixIcon: const Icon(Icons.search), isDense: true),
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
                    final p = shown[i];
                    return Card(
                      child: ListTile(
                        onTap: () async {
                          final saved = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => ProductEditScreen(product: p)));
                          if (saved == true) _load();
                        },
                        trailing: Switch(value: p.active, onChanged: _busy.contains(p.id) ? null : (v) => _toggle(p, v)),
                        title: Text(s.ar && p.nameAr.isNotEmpty ? p.nameAr : p.nameEn, maxLines: 2, overflow: TextOverflow.ellipsis),
                        subtitle: Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                          Text(p.salePrice != null ? '${kwd(p.salePrice!)}  (${kwd(p.price)})' : kwd(p.price)),
                          if (p.salePrice != null) Pill(s.t('sale'), color: Brand.orangeDeep),
                          if (p.active && !p.listed) Pill(s.t('hidden'), color: Brand.bad),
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
