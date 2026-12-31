/// النوخذة — النظام الموحد من المهلب كود.
///
/// Four units over one data core: المركز المالي · صافي · XBRL · التوصيل.
/// Arabic-first and RTL throughout, white on every device, free in full.
library;

import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import 'core/models.dart';
import 'core/xbrl.dart';
import 'core/money.dart';
import 'store.dart';
import 'ui/brand.dart';
import 'ui/shell_layout.dart';
import 'ui/auth_gate.dart';
import 'ui/forms.dart';

void main() => runApp(const NokhathaApp());

class NokhathaApp extends StatelessWidget {
  /// Tests inject a store pointed at a temp directory. Without this the suite
  /// would read and write the real user's records, which is not a thing a test
  /// run should ever be able to do.
  const NokhathaApp({super.key, this.store});

  final Store? store;

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'النوخذة',
        debugShowCheckedModeBanner: false,
        theme: Brand.theme(),
        locale: const Locale('ar', 'KW'),
        // RTL for the whole tree, not per-widget: the direction is the app's,
        // and leaving it to inherit is how a stray LTR island appears.
        builder: (context, child) => Directionality(
          textDirection: TextDirection.rtl,
          child: child ?? const SizedBox.shrink(),
        ),
        home: Shell(store: store),
      );
}

class Shell extends StatefulWidget {
  const Shell({super.key, this.store});
  final Store? store;
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  late final Store store = widget.store ?? Store();
  int tab = 0;

  static const _tabs = [
    UnitTab(Icons.anchor, 'المركز المالي'),
    UnitTab(Icons.show_chart, 'صافي'),
    UnitTab(Icons.description_outlined, 'XBRL'),
    UnitTab(Icons.delivery_dining, 'التوصيل'),
  ];

  @override
  void initState() {
    super.initState();
    store.addListener(_onChange);
    store.load();
  }

  void _onChange() => setState(() {});

  @override
  void dispose() {
    store.removeListener(_onChange);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!store.ready) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (!store.signedIn) return AuthGate(store: store);
    return _shell(context);
  }

  Widget _shell(BuildContext context) => AdaptiveShell(
        tabs: _tabs,
        index: tab,
        onSelect: (i) => setState(() => tab = i),
        title: Text(_tabs[tab].label,
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
        onSignOut: store.signOut,
        action: switch (tab) {
          1 => FloatingActionButton.extended(
              onPressed: () => showAddHolding(context, store),
              icon: const Icon(Icons.add),
              label: const Text('إضافة سهم')),
          3 => FloatingActionButton.extended(
              onPressed: () => showAddOrder(context, store),
              icon: const Icon(Icons.add),
              label: const Text('طلب جديد')),
          _ => null,
        },
        body: switch (tab) {
          0 => PositionView(store: store),
          1 => SafiView(store: store),
          2 => XbrlView(store: store),
          _ => DeliveryView(store: store),
        },
      );
}

/// A statement figure: label at the reading start, amount at the end. A
/// computed total is a statement total, not another input.
class StatRow extends StatelessWidget {
  const StatRow(this.label, this.value, {super.key, this.strong = false, this.tone});

  final String label;
  final String value;
  final bool strong;
  final Color? tone;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: Brand.s8),
        child: Row(
          children: [
            Expanded(
              child: Text(label,
                  style: TextStyle(
                      color: strong ? Brand.text : Brand.muted,
                      fontWeight: strong ? FontWeight.w700 : FontWeight.w500)),
            ),
            Text(value,
                textDirection: TextDirection.ltr, // figures read left to right
                style: TextStyle(
                    fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
                    fontSize: strong ? 17 : 15,
                    color: tone ?? Brand.text)),
          ],
        ),
      );
}

class Panel extends StatelessWidget {
  const Panel({super.key, required this.title, required this.children, this.note});

  final String title;
  final List<Widget> children;
  final String? note;

  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.only(bottom: Brand.s16),
        child: Padding(
          padding: const EdgeInsets.all(Brand.s16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(title,
                  style: const TextStyle(
                      fontSize: 18, fontWeight: FontWeight.w800)),
              if (note != null) ...[
                const SizedBox(height: Brand.s4),
                Text(note!,
                    style: const TextStyle(color: Brand.muted, fontSize: 13, height: 1.7)),
              ],
              const SizedBox(height: Brand.s8),
              ...children,
            ],
          ),
        ),
      );
}

/// المركز المالي — the two units seen together, and the linkage stated on
/// screen rather than merely implied.
class PositionView extends StatelessWidget {
  const PositionView({super.key, required this.store});
  final Store store;

  @override
  Widget build(BuildContext context) {
    final p = store.position;
    final profit = p.portfolio.profitFils;
    return ListView(
      padding: const EdgeInsets.all(Brand.s16),
      children: [
        Panel(title: 'المركز المالي الموحد', children: [
          StatRow('قيمة المحفظة (د.ك)', formatKwd(p.portfolio.marketValueFils)),
          StatRow('ربح/خسارة المحفظة (د.ك)', formatKwd(profit, signed: profit > 0),
              tone: Brand.sign(profit)),
          StatRow('إيراد التوصيل (د.ك)', formatKwd(p.delivery.revenueFils)),
          StatRow('الطلبات قيد التنفيذ', '${p.delivery.inProgress}'),
          const Divider(height: Brand.s24),
          StatRow('إجمالي الموارد (د.ك)',
              formatKwd(p.totalResourcesFils), strong: true),
        ]),
        Panel(
          title: 'كيف تترابط الوحدات',
          note: 'هذه الأرقام تُشتق مباشرة من صافي والتوصيل، وتُغذّي القوائم '
              'المالية في تبويب XBRL. يمكنك دائماً تعديلها يدوياً بعد ذلك.',
          children: [
            StatRow('صافي — القيمة السوقية ← الأصول غير المتداولة',
                formatKwd(p.portfolio.marketValueFils)),
            StatRow('التوصيل — الطلبات المسلَّمة ← الإيرادات',
                formatKwd(p.delivery.revenueFils)),
          ],
        ),
      ],
    );
  }
}

class SafiView extends StatelessWidget {
  const SafiView({super.key, required this.store});
  final Store store;

  @override
  Widget build(BuildContext context) {
    final t = store.portfolio;
    return ListView(
      // the last row scrolls clear of the button that floats over the list
      padding: const EdgeInsets.fromLTRB(
          Brand.s16, Brand.s16, Brand.s16, 88),
      children: [
        Panel(title: 'المحفظة', children: [
          StatRow('التكلفة (د.ك)', formatKwd(t.costFils)),
          StatRow('القيمة السوقية (د.ك)', formatKwd(t.marketValueFils)),
          StatRow('ربح/خسارة (د.ك)', formatKwd(t.profitFils, signed: t.profitFils > 0),
              strong: true,
              tone: Brand.sign(t.profitFils)),
        ]),
        for (final h in store.holdings)
          Card(
            margin: const EdgeInsets.only(bottom: Brand.s12),
            child: ListTile(
              title: Text(h.ticker,
                  textDirection: TextDirection.ltr,
                  textAlign: TextAlign.right, // over the name it belongs to
                  style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text(
                  h.name.isEmpty
                      ? '${h.quantity} سهم'
                      : '${h.name} · ${h.quantity} سهم',
                  style: const TextStyle(color: Brand.muted)),
              // `removeHolding` existed in the store from the start and no
              // screen ever called it: a typo in a ticker was permanent.
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                Text(
                  formatKwd(h.profitFils, signed: h.profitFils > 0),
                  textDirection: TextDirection.ltr,
                  style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: Brand.sign(h.profitFils)),
                ),
                IconButton(
                  tooltip: 'حذف ${h.ticker}',
                  icon: const Icon(Icons.delete_outline, color: Brand.muted),
                  onPressed: () async {
                    final ok = await confirmDestructive(context, 'حذف ${h.ticker}؟',
                        'يُحذف السهم من المحفظة، وتتغيّر معه القيمة السوقية '
                        'التي تُغذّي الأصول غير المتداولة في الميزانية.');
                    if (ok) await store.removeHolding(h.ticker);
                  },
                ),
              ]),
            ),
          ),
      ],
    );
  }
}

class XbrlView extends StatelessWidget {
  const XbrlView({super.key, required this.store});
  final Store store;

  @override
  Widget build(BuildContext context) {
    final f = store.filing;
    final blocking = f.audit().where((x) => x.level == FindingLevel.error).length;
    return ListView(
      padding: const EdgeInsets.all(Brand.s16),
      children: [
        // The unit exists to produce a filing. Until this row was here, the
        // balance-sheet inputs had no screen and `toInstance()` — the file
        // itself — was never called from anywhere.
        Panel(
          title: 'الإيداع',
          note: 'الاعتماد النهائي يتم عبر بوابة وزارة التجارة والصناعة؛ هذا '
              'الملف هو ما تُرفقه هناك، وليس هو الإيداع نفسه.',
          children: [
            Row(children: [
              Expanded(
                child: FilledButton.icon(
                  onPressed: () => showFilingForm(context, store),
                  icon: const Icon(Icons.edit_outlined),
                  label: const Text('بيانات الميزانية'),
                ),
              ),
              const SizedBox(width: Brand.s12),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: blocking > 0 || !f.input.hasPeriodEnd
                      ? null
                      : () => _saveInstance(context, store),
                  icon: const Icon(Icons.download_outlined),
                  label: const Text('توليد ملف XBRL'),
                ),
              ),
            ]),
            if (blocking > 0 || !f.input.hasPeriodEnd)
              Padding(
                padding: const EdgeInsets.only(top: Brand.s8),
                child: Text(
                  !f.input.hasPeriodEnd
                      ? 'أدخل نهاية السنة المالية أولاً — ملف بلا فترة لا يُودَع.'
                      : 'صحّح الأخطاء أدناه قبل التوليد ($blocking).',
                  style: const TextStyle(color: Brand.danger, fontSize: 12.5),
                ),
              ),
          ],
        ),
        Panel(
          title: 'الميزانية السنوية',
          note: 'كل مجموع فرعي يُحسب من البنود، ولا يُكتب يدوياً. الاعتماد '
              'النهائي يتم عبر بوابة وزارة التجارة والصناعة.',
          children: [
            StatRow('الأصول المتداولة', formatKwd(f.currentAssets)),
            StatRow('الأصول غير المتداولة', formatKwd(f.nonCurrentAssets)),
            StatRow('إجمالي الأصول', formatKwd(f.totalAssets), strong: true),
            const Divider(height: Brand.s24),
            StatRow('إجمالي الالتزامات', formatKwd(f.totalLiabilities)),
            StatRow('حقوق الملكية', formatKwd(f.equity), strong: true),
            const Divider(height: Brand.s24),
            StatRow('صافي الربح', formatKwd(f.netIncome),
                strong: true,
                tone: Brand.sign(f.netIncome)),
          ],
        ),
        Panel(
          title: f.balances ? 'الميزانية متوازنة ✔' : 'الميزانية غير متوازنة',
          children: [
            for (final finding in f.audit())
              Padding(
                padding: const EdgeInsets.symmetric(vertical: Brand.s4),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      switch (finding.level) {
                        FindingLevel.error => Icons.error_outline,
                        FindingLevel.warning => Icons.warning_amber_outlined,
                        FindingLevel.suggestion => Icons.lightbulb_outline,
                      },
                      size: 18,
                      color: switch (finding.level) {
                        FindingLevel.error => Brand.danger,
                        FindingLevel.warning => Brand.text,
                        FindingLevel.suggestion => Brand.muted,
                      },
                    ),
                    const SizedBox(width: Brand.s8),
                    Expanded(child: Text(finding.message, style: const TextStyle(height: 1.7))),
                    if (finding.amountFils != null)
                      Text(formatKwd(finding.amountFils!.abs()),
                          textDirection: TextDirection.ltr,
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                  ],
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// Write the instance next to the records, and say exactly where it went.
///
/// No file-picker dependency: this app keeps four direct dependencies so the
/// tree stays something a person can audit, and a save panel would cost a
/// fifth. The path is shown in full, and it is selectable, so it can be pasted
/// into a file manager.
Future<void> _saveInstance(BuildContext context, Store store) async {
  final f = store.filing;
  final end = f.input.periodEnd;
  final stamp = '${end.year}-${end.month.toString().padLeft(2, '0')}'
      '-${end.day.toString().padLeft(2, '0')}';
  final safe = f.input.entityName
      .replaceAll(RegExp(r'[^\w\u0600-\u06FF-]+'), '-')
      .replaceAll(RegExp(r'^-+|-+$'), '');
  String? path;
  String? failure;
  try {
    final dir = await getApplicationDocumentsDirectory();
    final file = File('${dir.path}${Platform.pathSeparator}'
        'xbrl-${safe.isEmpty ? 'report' : safe}-$stamp.xml');
    await file.writeAsString(f.toInstance(), flush: true);
    path = file.path;
  } catch (e) {
    failure = '$e';
  }
  if (!context.mounted) return;
  await showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(path != null ? 'تم توليد الملف' : 'تعذّر حفظ الملف'),
      content: SelectableText(path ?? failure ?? ''),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('تمام')),
      ],
    ),
  );
}

class DeliveryView extends StatelessWidget {
  const DeliveryView({super.key, required this.store});
  final Store store;

  @override
  Widget build(BuildContext context) {
    final t = store.delivery;
    return ListView(
      // the last row scrolls clear of the button that floats over the list
      padding: const EdgeInsets.fromLTRB(
          Brand.s16, Brand.s16, Brand.s16, 88),
      children: [
        Panel(title: 'الطلبات', children: [
          StatRow('إجمالي الطلبات', '${t.total}'),
          StatRow('قيد التنفيذ', '${t.inProgress}'),
          StatRow('تم التسليم', '${t.delivered}'),
          StatRow('الإيراد المسلَّم (د.ك)', formatKwd(t.revenueFils), strong: true),
        ]),
        // the newest first, as on the site: it used to be the last thing on the screen
        for (final o in store.orders.reversed)
          Card(
            margin: const EdgeInsets.only(bottom: Brand.s12),
            child: ListTile(
              title: Text(o.id, textDirection: TextDirection.ltr,
                  textAlign: TextAlign.right,
                  style: const TextStyle(fontWeight: FontWeight.w800)),
              subtitle: Text('${o.customer} · ${o.status.arabic}',
                  style: const TextStyle(color: Brand.muted)),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                Text(formatKwd(o.amountFils), textDirection: TextDirection.ltr),
                if (o.status.next != null) ...[
                  const SizedBox(width: Brand.s8),
                  FilledButton(
                    onPressed: () => store.advance(o.id),
                    child: Text(o.status.next!.arabic),
                  ),
                  // `cancel` was in the store and unreachable too: an order
                  // entered by mistake could only ever be marched forward.
                  IconButton(
                    tooltip: 'إلغاء ${o.id}',
                    icon: const Icon(Icons.close, color: Brand.muted),
                    onPressed: () async {
                      final ok = await confirmDestructive(context, 'إلغاء ${o.id}؟',
                          'يُلغى الطلب ولا يُحتسب ضمن الإيراد المسلَّم.');
                      if (ok) await store.cancel(o.id);
                    },
                  ),
                ],
              ]),
            ),
          ),
      ],
    );
  }
}
