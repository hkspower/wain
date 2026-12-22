import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'src/api.dart';
import 'src/chat_screen.dart';
import 'src/palette.dart';
import 'src/strings.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  // Arabic is the default, as on the website: only a saved tap makes the app English.
  runApp(SportaAiApp(api: SportaApi(), lang: prefs.getString('lang') ?? 'ar', save: (l) => prefs.setString('lang', l)));
}

class SportaAiApp extends StatefulWidget {
  const SportaAiApp({super.key, required this.api, this.lang = 'ar', this.save, this.open = openExternal});

  final SportaApi api;
  final String lang;
  final void Function(String lang)? save;
  final Future<void> Function(String url) open;

  @override
  State<SportaAiApp> createState() => _SportaAiAppState();
}

class _SportaAiAppState extends State<SportaAiApp> {
  late String _lang = widget.lang;

  void _toggle() {
    setState(() => _lang = _lang == 'ar' ? 'en' : 'ar');
    widget.save?.call(_lang);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Sporta AI',
      debugShowCheckedModeBanner: false,
      locale: Locale(_lang),
      supportedLocales: const [Locale('ar'), Locale('en')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: ThemeData(
        brightness: Brightness.dark,
        colorScheme: const ColorScheme.dark(primary: orange, onPrimary: charcoal, surface: charcoal),
        scaffoldBackgroundColor: charcoal,
        appBarTheme: const AppBarTheme(backgroundColor: charcoal, elevation: 0),
      ),
      home: ChatScreen(api: widget.api, strings: S.of(_lang), onToggleLanguage: _toggle, open: widget.open),
    );
  }
}
