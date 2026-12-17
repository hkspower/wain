import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'l10n.dart';

/// The session cookie lives in the iPhone keychain (Android keystore), not in plain preferences: it is the admin's login.
class SecureCookieStore implements CookieStore {
  SecureCookieStore([FlutterSecureStorage? storage]) : _s = storage ?? const FlutterSecureStorage();
  final FlutterSecureStorage _s;
  static const _key = 'sporta_admin_cookie';

  @override
  Future<String?> read() => _s.read(key: _key);

  @override
  Future<void> write(String? value) =>
      value == null ? _s.delete(key: _key) : _s.write(key: _key, value: value);
}

/// What the app knows: who is signed in, which step of sign-in is open, and the language.
class AppState extends ChangeNotifier {
  AppState({required this.api, String lang = 'ar', SharedPreferences? prefs})
      : _lang = lang,
        _prefs = prefs;

  final AdminApi api;
  final SharedPreferences? _prefs;
  String _lang;
  SignIn _signIn = SignIn(SignInStep.signedOut);
  bool _ready = false;

  String get lang => _lang;
  Strings get s => Strings(_lang);
  SignIn get signIn => _signIn;
  bool get ready => _ready;
  bool get signedIn => _signIn.step == SignInStep.signedIn;

  static Future<AppState> create({http.Client? client}) async {
    final prefs = await SharedPreferences.getInstance();
    final api = AdminApi(client: client ?? http.Client(), store: SecureCookieStore());
    final state = AppState(api: api, lang: prefs.getString('lang') ?? 'ar', prefs: prefs);
    await state.restore();
    return state;
  }

  /// On launch: is the saved session still good?
  Future<void> restore() async {
    try {
      _signIn = await api.me();
    } on ApiException {
      _signIn = SignIn(SignInStep.signedOut);
    }
    _ready = true;
    notifyListeners();
  }

  Future<void> login(String email, String password) async {
    _signIn = await api.login(email.trim(), password);
    notifyListeners();
  }

  Future<void> verifyCode(String code) async {
    _signIn = await api.loginCode(code.trim());
    notifyListeners();
  }

  Future<void> logout() async {
    try {
      await api.logout();
    } on ApiException {
      // The session is forgotten on the phone either way.
    }
    _signIn = SignIn(SignInStep.signedOut);
    notifyListeners();
  }

  /// A screen got 401: the session ended on the server.
  void sessionEnded() {
    if (_signIn.step == SignInStep.signedOut) return;
    api.forgetSession();
    _signIn = SignIn(SignInStep.signedOut);
    notifyListeners();
  }

  Future<void> setLang(String lang) async {
    _lang = lang;
    await _prefs?.setString('lang', lang);
    notifyListeners();
  }
}
