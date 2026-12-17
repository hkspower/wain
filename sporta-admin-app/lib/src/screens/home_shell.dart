import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state.dart';
import 'more_screen.dart';
import 'orders_screen.dart';
import 'overview_screen.dart';
import 'products_screen.dart';
import 'stock_screen.dart';

/// The signed-in app: five tabs along the bottom.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key, this.initialTab = 0});
  final int initialTab;
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  late int _tab = widget.initialTab;

  @override
  Widget build(BuildContext context) {
    final s = context.watch<AppState>().s;
    final titles = [s.t('overview'), s.t('orders'), s.t('products'), s.t('stock'), s.t('more')];
    return Scaffold(
      appBar: AppBar(title: Text(titles[_tab])),
      // IndexedStack keeps each tab alive, so switching tabs does not reload a list or lose a search.
      body: IndexedStack(index: _tab, children: const [
        OverviewScreen(),
        OrdersScreen(),
        ProductsScreen(),
        StockScreen(),
        MoreScreen(),
      ]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: [
          NavigationDestination(icon: const Icon(Icons.dashboard_outlined), selectedIcon: const Icon(Icons.dashboard), label: s.t('overview')),
          NavigationDestination(icon: const Icon(Icons.receipt_long_outlined), selectedIcon: const Icon(Icons.receipt_long), label: s.t('orders')),
          NavigationDestination(icon: const Icon(Icons.checkroom_outlined), selectedIcon: const Icon(Icons.checkroom), label: s.t('products')),
          NavigationDestination(icon: const Icon(Icons.inventory_2_outlined), selectedIcon: const Icon(Icons.inventory_2), label: s.t('stock')),
          NavigationDestination(icon: const Icon(Icons.more_horiz), label: s.t('more')),
        ],
      ),
    );
  }
}
