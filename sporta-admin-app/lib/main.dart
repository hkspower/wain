import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';

import 'src/screens/home_shell.dart';
import 'src/screens/login_screen.dart';
import 'src/state.dart';
import 'src/theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(await SportaAdmin.boot());
}

/// The root widget. [state] is injected so a test can run the whole app against a fake API.
class SportaAdmin extends StatelessWidget {
  const SportaAdmin({super.key, required this.state});
  final AppState state;

  static Future<Widget> boot() async => SportaAdmin(state: await AppState.create());

  @override
  Widget build(BuildContext context) {
    return ChangeNotifierProvider<AppState>.value(
      value: state,
      child: Consumer<AppState>(
        builder: (context, app, _) => MaterialApp(
          title: app.s.t('app'),
          debugShowCheckedModeBanner: false,
          theme: adminTheme(),
          locale: Locale(app.lang),
          supportedLocales: const [Locale('ar'), Locale('en')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: !app.ready
              ? const Scaffold(body: Center(child: CircularProgressIndicator()))
              : app.signedIn
                  ? const HomeShell()
                  : const LoginScreen(),
        ),
      ),
    );
  }
}
