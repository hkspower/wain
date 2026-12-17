import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state.dart';

const appVersion = '1.0.0';

/// Language, the signed-in account and sign-out.
class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final s = app.s;
    return ListView(padding: const EdgeInsets.all(8), children: [
      Card(
        child: ListTile(
          leading: const Icon(Icons.person),
          title: Text(app.signIn.email ?? ''),
          subtitle: Text('${s.t('version')} $appVersion'),
        ),
      ),
      Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(s.t('language'), style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              segments: [
                ButtonSegment(value: 'ar', label: Text(s.t('arabic'))),
                ButtonSegment(value: 'en', label: Text(s.t('english'))),
              ],
              selected: {app.lang},
              onSelectionChanged: (v) => app.setLang(v.first),
            ),
          ]),
        ),
      ),
      Padding(
        padding: const EdgeInsets.all(12),
        child: OutlinedButton.icon(
          onPressed: () => app.logout(),
          icon: const Icon(Icons.logout),
          label: Text(s.t('signOut')),
        ),
      ),
    ]);
  }
}
