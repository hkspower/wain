import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

/// The day at a glance: the same figures as the website's Overview, plus the last 14 days of revenue.
class OverviewScreen extends StatelessWidget {
  const OverviewScreen({super.key});

  Future<(Stats, List<RevenueDay>)> _load(AppState app) async {
    final stats = await app.api.get('stats');
    final days = await app.api.get('revenue', {'days': '14'});
    return (
      Stats.fromJson(Map<String, dynamic>.from(stats as Map)),
      [for (final d in (days as List)) RevenueDay.fromJson(Map<String, dynamic>.from(d as Map))],
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.read<AppState>();
    final s = app.s;
    return AsyncView<(Stats, List<RevenueDay>)>(
      load: () => _load(app),
      builder: (context, data, reload) {
        final (st, days) = data;
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.all(8), children: [
            _Grid(children: [
              _Tile(s.t('today'), kwd(st.revenueToday), '${st.paidToday} ${s.t('paidOrders')}'),
              _Tile(s.t('last7'), kwd(st.revenue7d), '${st.paid7d} ${s.t('paidOrders')}'),
              _Tile(s.t('toShip'), '${st.unfulfilledCount}', null, warn: st.unfulfilledCount > 0),
              _Tile(s.t('cashWaiting'), kwd(st.codAwaitingAmount), '${st.codAwaitingCount}', warn: st.codAwaitingCount > 0),
              _Tile(s.t('pending'), '${st.pendingCount}', null),
              _Tile(s.t('review'), '${st.reviewCount}', null, warn: st.reviewCount > 0),
              _Tile(s.t('failed'), '${st.failedCount}', null),
              _Tile(s.t('revenue'), kwd(st.paidRevenue), '${st.paidCount} ${s.t('paidOrders')}'),
            ]),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(s.t('last14'), style: const TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 12),
                  SizedBox(height: 120, child: _Bars(days)),
                ]),
              ),
            ),
          ]),
        );
      },
    );
  }
}

class _Grid extends StatelessWidget {
  const _Grid({required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) {
    final w = MediaQuery.sizeOf(context).width;
    final cols = w >= 700 ? 4 : 2;
    return GridView.count(
      crossAxisCount: cols,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      childAspectRatio: 1.7,
      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
      children: children,
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile(this.label, this.value, this.sub, {this.warn = false});
  final String label, value;
  final String? sub;
  final bool warn;
  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.all(4),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
            Text(label, style: const TextStyle(color: Brand.muted, fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: AlignmentDirectional.centerStart,
              child: Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: warn ? Brand.orangeDeep : Brand.ink)),
            ),
            if (sub != null) Text(sub!, style: const TextStyle(color: Brand.muted, fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
          ]),
        ),
      );
}

/// 14 bars, tallest = the best day. Drawn by hand: a chart library for one picture is not worth its weight.
class _Bars extends StatelessWidget {
  const _Bars(this.days);
  final List<RevenueDay> days;
  @override
  Widget build(BuildContext context) {
    if (days.isEmpty) return const SizedBox.shrink();
    final top = days.map((d) => d.revenue).reduce((a, b) => a > b ? a : b);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        for (final d in days)
          Expanded(
            child: Tooltip(
              message: '${d.day}  ${kwd(d.revenue)}',
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 2),
                height: top <= 0 ? 2 : (116 * (d.revenue / top)).clamp(2, 116).toDouble(),
                decoration: BoxDecoration(color: Brand.orange, borderRadius: BorderRadius.circular(3)),
              ),
            ),
          ),
      ],
    );
  }
}
