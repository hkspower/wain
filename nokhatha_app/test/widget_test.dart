/// Shell and flow tests.
///
/// Every test builds its own store over a temp directory: a suite that reads
/// or writes the real user's records is a suite that can destroy them.
library;

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nokhatha/core/models.dart';
import 'package:nokhatha/core/vault.dart';
import 'package:nokhatha/main.dart';
import 'package:nokhatha/store.dart';
import 'package:nokhatha/ui/brand.dart';
import 'package:nokhatha/ui/forms.dart';
import 'package:nokhatha/ui/shell_layout.dart';

/// In-memory storage. `testWidgets` runs inside a fake-async zone where a real
/// dart:io write never completes, so a widget test that touches the disk does
/// not fail — it hangs, which is worse. The disk behaviour is covered by
/// auth_test.dart, which runs as a plain test where real async works.
class MemoryVault implements VaultStore {
  Map<String, dynamic> data = {};

  @override
  Future<Map<String, dynamic>> read() async => Map.of(data);

  @override
  Future<void> write(Map<String, dynamic> d) async => data = Map.of(d);

  @override
  Future<String> location() async => '(memory)';
}

void main() {
  late MemoryVault vault;
  late Store store;

  setUp(() async {
    vault = MemoryVault();
    store = Store(vault: vault);
    await store.load();
  });

  Future<void> pump(WidgetTester tester) async {
    await tester.pumpWidget(NokhathaApp(store: store));
    await tester.pumpAndSettle();
  }

  Future<void> signIn(WidgetTester tester) async {
    await store.register(
        name: 'محمد', email: 'a@b.c', password: 'correct-horse-2026');
    await pump(tester);
  }

  testWidgets('a stranger sees the sign-in gate, not the records',
      (tester) async {
    await pump(tester);
    expect(find.text('تسجيل الدخول'), findsWidgets);
    expect(find.byType(AdaptiveShell), findsNothing);
  });

  testWidgets('the gate says where the records are kept, before you type them',
      (tester) async {
    await pump(tester);
    expect(find.textContaining('على هذا الجهاز وحده'), findsOneWidget);
    expect(find.textContaining('غير مشفَّرة'), findsOneWidget);
  });

  testWidgets('registering opens the system', (tester) async {
    await signIn(tester);
    expect(find.byType(AdaptiveShell), findsOneWidget);
  });

  testWidgets('the whole tree is RTL — no stray LTR island', (tester) async {
    await signIn(tester);
    expect(Directionality.of(tester.element(find.byType(Scaffold))),
        TextDirection.rtl);
  });

  testWidgets('all four units are reachable', (tester) async {
    await signIn(tester);
    for (final label in ['المركز المالي', 'صافي', 'XBRL', 'التوصيل']) {
      expect(find.text(label), findsWidgets, reason: 'missing unit: $label');
    }
  });

  testWidgets('the masthead names the unit and carries no mark beside it',
      (tester) async {
    await signIn(tester);
    final bar = tester.widget<AppBar>(find.byType(AppBar));
    expect(bar.title, isA<Text>());
  });

  testWidgets('the linkage is stated on screen, not merely implied',
      (tester) async {
    await signIn(tester);
    expect(find.textContaining('كيف تترابط الوحدات'), findsOneWidget);
  });

  testWidgets('there is no dark theme, whatever the device prefers',
      (tester) async {
    await signIn(tester);
    final app = tester.widget<MaterialApp>(find.byType(MaterialApp));
    expect(app.darkTheme, isNull);
    expect(app.theme!.scaffoldBackgroundColor, Brand.bg);
  });

  testWidgets('a phone gets the bottom bar; a Windows window gets a rail',
      (tester) async {
    // Desktop and phone are different shapes, not one shape at two sizes: a
    // 1280px-wide bottom bar with four items adrift in the middle is a phone
    // layout that has been stretched, and it looks like one.
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await signIn(tester);
    expect(find.byType(NavigationRail), findsOneWidget);
    expect(find.byType(NavigationBar), findsNothing);

    tester.view.physicalSize = const Size(390, 800);
    await tester.pumpWidget(NokhathaApp(store: store));
    await tester.pumpAndSettle();
    expect(find.byType(NavigationBar), findsOneWidget);
    expect(find.byType(NavigationRail), findsNothing);
  });

  testWidgets('a wrong password warns how many tries remain', (tester) async {
    await store.register(
        name: 'م', email: 'a@b.c', password: 'correct-horse-2026');
    await store.signOut();
    await pump(tester);

    await tester.enterText(find.byType(TextField).at(0), 'a@b.c');
    await tester.enterText(find.byType(TextField).at(1), 'wrong-password-1');
    await tester.tap(find.widgetWithText(FilledButton, 'تسجيل الدخول'));
    await tester.pumpAndSettle();

    expect(find.textContaining('كلمة المرور غير صحيحة'), findsOneWidget);
    expect(find.textContaining('بقيت'), findsOneWidget);
  });

  // ── what kept a company from its filing, and a share from its first purchase

  testWidgets('a filing is saved with the lines it has, and a loss carried forward',
      (tester) async {
    await signIn(tester);
    showFilingForm(tester.element(find.byType(AdaptiveShell)), store);
    await tester.pumpAndSettle();
    Finder line(String label) => find.widgetWithText(TextFormField, label);
    await tester.enterText(line('اسم الشركة كما في السجل'), 'شركة الساحل');
    await tester.enterText(line('رقم السجل التجاري'), '123456');
    await tester.tap(find.text('اختر'));
    await tester.pumpAndSettle();
    await tester.tap(find.descendant(
        of: find.byType(DatePickerDialog), matching: find.byType(TextButton)).last);
    await tester.pumpAndSettle();
    await tester.enterText(line('رأس المال المدفوع (د.ك)'), '10000');
    await tester.enterText(line('أرباح (خسائر) مرحّلة (د.ك)'), '-7000');
    await tester.tap(find.widgetWithText(FilledButton, 'حفظ'));
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing, reason: 'the form was refused');
    expect(store.filing.input.capitalFils, 10000000);
    expect(store.filing.input.retainedEarningsFils, -7000000);
    expect(store.filing.input.inventoryFils, 0);

    // opened again, the loss is still one that can be saved
    showFilingForm(tester.element(find.byType(AdaptiveShell)), store);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'حفظ'));
    await tester.pumpAndSettle();
    expect(find.byType(AlertDialog), findsNothing);
    expect(store.filing.input.retainedEarningsFils, -7000000);
  });

  testWidgets('a share bought again joins the first purchase at the average cost',
      (tester) async {
    await signIn(tester);
    await store.addHolding(Holding(
        ticker: 'NBK', name: 'الوطني', quantity: 1500, avgCostFils: 912, priceFils: 968));
    await store.addHolding(Holding(
        ticker: 'NBK', name: '', quantity: 500, avgCostFils: 950, priceFils: 970));
    final h = store.holdings.single;
    expect(h.quantity, 2000);
    expect(h.avgCostFils, 922); // (1500 × 912 + 500 × 950) / 2000 = 921.5
    expect(h.priceFils, 970);
    expect(h.name, 'الوطني');
  });

  testWidgets('the last row of a list scrolls clear of the floating button',
      (tester) async {
    tester.view.physicalSize = const Size(560, 480);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await signIn(tester);
    for (var i = 0; i < 8; i++) {
      await store.addHolding(Holding(
          ticker: 'T$i', name: 'شركة', quantity: 10, avgCostFils: 100, priceFils: 100));
      await store.addOrder(customer: 'عميل $i', phone: '99887766', amountFils: 5000);
    }
    await tester.pumpAndSettle();
    for (final unit in ['صافي', 'التوصيل']) {
      await tester.tap(find.text(unit).last);
      await tester.pumpAndSettle();
      await tester.drag(find.byType(ListView).last, const Offset(0, -6000));
      await tester.pumpAndSettle();
      final last = tester.getRect(find.byType(Card).last);
      final button = tester.getRect(find.byType(FloatingActionButton));
      expect(last.bottom <= button.top, isTrue,
          reason: '$unit: the last card ends at ${last.bottom}, the button starts at ${button.top}');
    }
  });
}
