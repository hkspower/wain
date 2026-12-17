import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../l10n.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'stock_screen.dart';

/// "12.5" or "12,500" -> "12.500". Null when the server would refuse it: above zero, at most three decimals.
String? money3(String input) {
  final t = input.trim().replaceAll(',', '.');
  if (!RegExp(r'^\d{1,7}(\.\d{1,3})?$').hasMatch(t)) return null;
  final v = double.parse(t);
  if (v <= 0) return null;
  return v.toStringAsFixed(3);
}

bool _truthy(dynamic v) => v == true || v == 1 || v == '1';

/// The sizes the shop sells (the server refuses any other): the order path and the item list hold exactly these nine.
const shopSizes = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', 'ONE'];

/// Edit one product: names, descriptions, price, sale price, category, shown in the shop; and its sizes with their item codes.
///
/// `product_save` writes the WHOLE row, so every field this screen does not edit is sent back exactly as the server gave it
/// ([Product.raw]); the server limits are checked here first so a refusal is rare.
class ProductEditScreen extends StatefulWidget {
  const ProductEditScreen({super.key, required this.product});
  final Product product;
  @override
  State<ProductEditScreen> createState() => _ProductEditScreenState();
}

class _ProductEditScreenState extends State<ProductEditScreen> {
  late final _nameEn = TextEditingController(text: widget.product.nameEn);
  late final _nameAr = TextEditingController(text: widget.product.nameAr);
  late final _descEn = TextEditingController(text: widget.product.descEn);
  late final _descAr = TextEditingController(text: widget.product.descAr);
  late final _price = TextEditingController(text: widget.product.price.toStringAsFixed(3));
  late final _sale = TextEditingController(text: widget.product.salePrice == null ? '' : widget.product.salePrice!.toStringAsFixed(3));
  late final _category = TextEditingController(text: widget.product.category ?? '');
  late bool _active = widget.product.active;
  late String? _fit = widget.product.fitCut;
  final Map<String, String> _errors = {};
  bool _busy = false, _saved = false;
  int _sizesKey = 0;

  @override
  void dispose() {
    for (final c in [_nameEn, _nameAr, _descEn, _descAr, _price, _sale, _category]) {
      c.dispose();
    }
    super.dispose();
  }

  /// The body product_save gets, or null with [_errors] filled.
  Map<String, dynamic>? _body(Strings s) {
    final p = widget.product;
    _errors.clear();
    final nameEn = _nameEn.text.trim(), nameAr = _nameAr.text.trim();
    if (nameEn.isEmpty || nameEn.length > 160) _errors['nameEn'] = s.t('v_name');
    if (nameAr.isEmpty || nameAr.length > 160) _errors['nameAr'] = s.t('v_nameAr');
    final price = money3(_price.text);
    if (price == null) _errors['price'] = s.t('v_price');
    String? sale;
    if (_sale.text.trim().isNotEmpty) {
      sale = money3(_sale.text);
      if (sale == null || (price != null && double.parse(sale) >= double.parse(price))) _errors['sale'] = s.t('v_sale');
    }
    // A description the server already holds may be longer than 280 (it accepts it unchanged); a CHANGED one may not.
    for (final e in [('descEn', _descEn, p.descEn), ('descAr', _descAr, p.descAr)]) {
      final text = e.$2.text.trim();
      if (text.length > 280 && text != e.$3.trim()) _errors[e.$1] = s.t('v_desc');
    }
    final category = _category.text.trim();
    if (category.length > 40) _errors['category'] = s.t('v_cat');
    if (_errors.isNotEmpty) return null;
    final raw = p.raw;
    return {
      'id': p.id,
      'slug': p.slug,
      'name_en': nameEn,
      'name_ar': nameAr,
      'desc_en': _descEn.text.trim(),
      'desc_ar': _descAr.text.trim(),
      'price': price,
      'sale_price': sale ?? '',
      'sale_starts_at': sale == null ? '' : '${raw['sale_starts_at'] ?? ''}',
      'sale_ends_at': sale == null ? '' : '${raw['sale_ends_at'] ?? ''}',
      'featured': _truthy(raw['featured']),
      'featured_sort': raw['featured_sort'] is num ? (raw['featured_sort'] as num).toInt() : (int.tryParse('${raw['featured_sort'] ?? 0}') ?? 0),
      'brand_slug': '${raw['brand_slug'] ?? ''}',
      'category': category,
      'image': '${raw['image'] ?? ''}',
      'images': '${raw['images'] ?? ''}',
      'active': _active,
      // Only when the server knows shapes (the key is in the row): null is automatic. Otherwise the key is left out, as before.
      if (p.hasFit) 'fit_cut': _fit,
    };
  }

  Future<void> _save() async {
    final app = context.read<AppState>();
    final body = _body(app.s);
    if (body == null) {
      setState(() {});
      return;
    }
    setState(() => _busy = true);
    try {
      await app.api.post('product_save', body);
      if (!mounted) return;
      _saved = true;
      snack(context, app.s.t('saved'));
      Navigator.of(context).pop(true);
    } on AuthRequired {
      app.sessionEnded();
    } on ApiException catch (e) {
      if (mounted) snack(context, app.s.error(e.code), bad: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<List<Variant>> _variants() async {
    final rows = await context.read<AppState>().api.get('variants');
    return [
      for (final r in (rows as List))
        if (r is Map && r['slug'] == widget.product.slug) Variant.fromJson(Map<String, dynamic>.from(r)),
    ];
  }

  Widget _field(String key, String label, TextEditingController c, {TextInputType? type, int lines = 1, int? max, TextDirection? dir}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(
          controller: c,
          keyboardType: type,
          maxLines: lines,
          maxLength: max,
          textDirection: dir,
          decoration: InputDecoration(labelText: label, errorText: _errors[key], counterText: ''),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final s = app.s;
    return Scaffold(
        appBar: AppBar(title: Text(s.t('edit'))),
        body: ListView(padding: const EdgeInsets.all(12), children: [
          _field('nameEn', s.t('nameEn'), _nameEn, max: 160, dir: TextDirection.ltr),
          _field('nameAr', s.t('nameAr'), _nameAr, max: 160, dir: TextDirection.rtl),
          _field('price', s.t('price'), _price, type: const TextInputType.numberWithOptions(decimal: true)),
          _field('sale', s.t('salePrice'), _sale, type: const TextInputType.numberWithOptions(decimal: true)),
          _field('category', s.t('category'), _category, max: 40, dir: TextDirection.ltr),
          _field('descEn', s.t('descEn'), _descEn, lines: 3, dir: TextDirection.ltr),
          _field('descAr', s.t('descAr'), _descAr, lines: 3, dir: TextDirection.rtl),
          if (widget.product.hasFit)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: DropdownButtonFormField<String?>(
                value: _fit,
                decoration: InputDecoration(labelText: s.t('fit')),
                items: [
                  DropdownMenuItem<String?>(value: null, child: Text(s.t('fitAuto'))),
                  for (final c in productCuts) DropdownMenuItem<String?>(value: c, child: Text(s.t(c))),
                ],
                onChanged: (v) => setState(() => _fit = v),
              ),
            ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _active,
            onChanged: (v) => setState(() => _active = v),
            title: Text(s.t('active')),
          ),
          const SizedBox(height: 8),
          FilledButton(onPressed: _busy || _saved ? null : _save, child: Text(s.t('save'))),
          const Divider(height: 32),
          Text(s.t('sizes'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(s.t('skuNote'), style: const TextStyle(color: Brand.muted, fontSize: 12)),
          const SizedBox(height: 8),
          AsyncView<List<Variant>>(
            key: ValueKey(_sizesKey),
            load: _variants,
            builder: (context, list, reload) => Column(children: [
              if (list.isEmpty) Padding(padding: const EdgeInsets.all(12), child: Text(s.t('noSizes'))),
              for (final v in list)
                Card(
                  margin: const EdgeInsets.symmetric(vertical: 4),
                  child: ListTile(
                    title: Text(v.size, style: const TextStyle(fontWeight: FontWeight.w800)),
                    subtitle: Text(v.sku, style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
                    trailing: Text('${v.stock}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                    onTap: () async {
                      final done = await showModalBottomSheet<bool>(
                        context: context,
                        isScrollControlled: true,
                        builder: (_) => ChangeNotifierProvider.value(value: context.read<AppState>(), child: AdjustSheet(variant: v)),
                      );
                      if (done == true) setState(() => _sizesKey++);
                    },
                  ),
                ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                icon: const Icon(Icons.add),
                label: Text(s.t('addSizes')),
                onPressed: () async {
                  final done = await showModalBottomSheet<bool>(
                    context: context,
                    isScrollControlled: true,
                    builder: (_) => ChangeNotifierProvider.value(
                      value: context.read<AppState>(),
                      child: AddSizesSheet(slug: widget.product.slug, existing: {for (final v in list) v.size}),
                    ),
                  );
                  if (done == true) setState(() => _sizesKey++);
                },
              ),
            ]),
          ),
        ]),
    );
  }
}

/// Add sizes to an existing product: pick the sizes, give each its pieces and (optionally) its own item code.
class AddSizesSheet extends StatefulWidget {
  const AddSizesSheet({super.key, required this.slug, required this.existing});
  final String slug;
  final Set<String> existing;
  @override
  State<AddSizesSheet> createState() => _AddSizesSheetState();
}

class _AddSizesSheetState extends State<AddSizesSheet> {
  final Set<String> _picked = {};
  final Map<String, TextEditingController> _stock = {};
  final Map<String, TextEditingController> _sku = {};
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [..._stock.values, ..._sku.values]) {
      c.dispose();
    }
    super.dispose();
  }

  void _toggle(String size, bool on) => setState(() {
        if (on) {
          _picked.add(size);
          _stock.putIfAbsent(size, () => TextEditingController(text: '0'));
          _sku.putIfAbsent(size, () => TextEditingController());
        } else {
          _picked.remove(size);
        }
      });

  /// The body variants_create gets, or null with [_error] set.
  Map<String, dynamic>? _body(Strings s) {
    if (_picked.isEmpty) {
      _error = s.t('v_pick');
      return null;
    }
    final sizes = <Map<String, dynamic>>[];
    for (final size in shopSizes.where(_picked.contains)) {
      final n = int.tryParse(_stock[size]!.text.trim());
      if (n == null || n < 0 || n > 999999) {
        _error = s.t('v_stock');
        return null;
      }
      final code = _sku[size]!.text.trim().toUpperCase();
      if (code.isNotEmpty && !RegExp(r'^[A-Z0-9][A-Z0-9._-]{0,29}$').hasMatch(code)) {
        _error = s.t('v_sku');
        return null;
      }
      sizes.add({'size': size, 'stock': n, if (code.isNotEmpty) 'sku': code});
    }
    return {'slug': widget.slug, 'sizes': sizes};
  }

  Future<void> _send() async {
    final app = context.read<AppState>();
    final body = _body(app.s);
    if (body == null) {
      setState(() {});
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await app.api.post('variants_create', body);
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
    final s = context.read<AppState>().s;
    final free = shopSizes.where((x) => !widget.existing.contains(x)).toList();
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(s.t('pickSizes'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        const SizedBox(height: 10),
        Wrap(spacing: 6, runSpacing: 6, children: [
          for (final size in free) FilterChip(label: Text(size), selected: _picked.contains(size), onSelected: (v) => _toggle(size, v)),
        ]),
        for (final size in shopSizes.where(_picked.contains)) ...[
          const SizedBox(height: 10),
          Row(children: [
            SizedBox(width: 44, child: Text(size, style: const TextStyle(fontWeight: FontWeight.w800))),
            Expanded(
              child: TextField(
                controller: _stock[size],
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: '${s.t('pieces2')} · $size', isDense: true),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: TextField(
                controller: _sku[size],
                textCapitalization: TextCapitalization.characters,
                decoration: InputDecoration(labelText: '${s.t('sku')} · $size', isDense: true),
              ),
            ),
          ]),
        ],
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: const TextStyle(color: Brand.bad))),
        const SizedBox(height: 14),
        FilledButton(onPressed: _busy ? null : _send, child: Text(s.t('confirm'))),
      ]),
    );
  }
}
