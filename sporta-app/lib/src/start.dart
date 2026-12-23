import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'app.dart';
import 'facts.dart';
import 'kept.dart';
import 'palette.dart';
import 'photo.dart';
import 'sounds.dart';

/// The phone's own storage. A write that fails is not worth an error: the app then simply starts without it next time.
class _Prefs extends Kept {
  _Prefs(this._prefs);
  final SharedPreferences? _prefs;

  @override
  String? text(String key) {
    try {
      return _prefs?.getString(key);
    } catch (_) {
      return null;
    }
  }

  @override
  void setText(String key, String value) => unawaited(() async {
        try {
          await _prefs?.setString(key, value);
        } catch (_) {}
      }());
}

/// Starts the app. [package] is set by the small Sporta AI app, whose pictures, fonts and sounds are in this one's package.
Future<void> startSporta({bool chatOnly = false, String? package}) async {
  WidgetsFlutterBinding.ensureInitialized();
  assetPackage = package;
  if (!kIsWeb) await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  LicenseRegistry.addLicense(() async* {
    yield LicenseEntryWithLineBreaks(['Alexandria', 'IBM Plex Sans Arabic'], await rootBundle.loadString(assetPath('fonts/OFL.txt')));
  });
  SharedPreferences? prefs;
  try {
    prefs = await SharedPreferences.getInstance();
  } catch (_) {}
  final facts = await Facts.load();
  unawaited(ShopImage.store.tidy());
  runApp(SportaApp(
    api: SportaApi(),
    facts: facts,
    kept: _Prefs(prefs),
    sounds: PhoneSounds(),
    share: (text, from) async {
      try {
        await SharePlus.instance.share(ShareParams(text: text, sharePositionOrigin: from));
      } catch (_) {}
    },
    chatOnly: chatOnly,
  ));
}
