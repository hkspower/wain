import 'dart:convert';

import 'package:http/http.dart' as http;

/// The admin API of the shop: `https://www.sporta.com.kw/api/admin.php?r=<route>`.
///
/// What the server wants from a client (dropin/php-store/admin.php, store.php):
///  - every write carries `X-Sporta-Admin: 1` (the CSRF guard; the website adds it too, and so do we on every request);
///  - the session is a PHP cookie (`__Host-sporta_admin`, or `sporta_admin` without TLS). A browser keeps it by itself; a
///    phone app has to keep it, so [AdminApi] reads `Set-Cookie`, remembers the name=value pairs and sends them back;
///  - a signed-out request to a protected route answers 401 `{"error": ...}`;
///  - every refusal is `{"error": "<token>"}` with a 4xx status; a success is the bare JSON.
const String kDefaultApiBase = 'https://www.sporta.com.kw/api/admin.php';

/// Where the session cookie is kept between launches (the iPhone keychain in the real app, memory in tests).
abstract class CookieStore {
  Future<String?> read();
  Future<void> write(String? value);
}

class MemoryCookieStore implements CookieStore {
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String? v) async => value = v;
}

/// A refusal or a failure. [code] is the server's token (`invalid_status`, `insufficient_stock`...) or one of ours
/// (`network`, `bad_response`).
class ApiException implements Exception {
  ApiException(this.code, {this.status = 0});
  final String code;
  final int status;
  @override
  String toString() => 'ApiException($code, $status)';
}

/// 401: nobody is signed in (or the session ended).
class AuthRequired extends ApiException {
  AuthRequired() : super('unauthorized', status: 401);
}

class ApiResponse {
  ApiResponse(this.status, this.data);
  final int status;
  final dynamic data;
}

const _signInRoutes = {'login', 'login_code', 'passcode_login'};

class AdminApi {
  AdminApi({required this.client, this.baseUrl = kDefaultApiBase, CookieStore? store}) : _store = store ?? MemoryCookieStore();

  final http.Client client;
  final String baseUrl;
  final CookieStore _store;
  final Map<String, String> _cookies = {};
  bool _loaded = false;

  Future<void> _load() async {
    if (_loaded) return;
    _loaded = true;
    final raw = await _store.read();
    if (raw == null || raw.isEmpty) return;
    for (final part in raw.split(';')) {
      final i = part.indexOf('=');
      if (i > 0) _cookies[part.substring(0, i).trim()] = part.substring(i + 1).trim();
    }
  }

  String get _cookieHeader => _cookies.entries.map((e) => '${e.key}=${e.value}').join('; ');

  bool get hasCookie => _cookies.isNotEmpty;

  Future<void> _remember(http.BaseResponse res) async {
    final raw = res.headers['set-cookie'];
    if (raw == null || raw.isEmpty) return;
    // The http package joins several Set-Cookie headers with a comma, and an Expires date holds a comma too: split only
    // where a new `name=` starts.
    for (final one in raw.split(RegExp(r',(?=\s*[A-Za-z0-9_\-]+=)'))) {
      final pair = one.split(';').first.trim();
      final i = pair.indexOf('=');
      if (i <= 0) continue;
      final name = pair.substring(0, i);
      final value = pair.substring(i + 1);
      if (value.isEmpty || value == 'deleted') {
        _cookies.remove(name);
      } else {
        _cookies[name] = value;
      }
    }
    await _store.write(_cookies.isEmpty ? null : _cookieHeader);
  }

  Future<void> forgetSession() async {
    _cookies.clear();
    await _store.write(null);
  }

  Uri _uri(String route, [Map<String, String>? query]) =>
      Uri.parse(baseUrl).replace(queryParameters: {'r': route, ...?query});

  Future<ApiResponse> _send(String method, String route, {Map<String, String>? query, Map<String, dynamic>? body}) async {
    await _load();
    final headers = <String, String>{
      'X-Sporta-Admin': '1',
      'Accept': 'application/json',
      if (_cookies.isNotEmpty) 'Cookie': _cookieHeader,
      if (body != null) 'Content-Type': 'application/json',
    };
    http.Response res;
    try {
      final uri = _uri(route, query);
      res = method == 'GET'
          ? await client.get(uri, headers: headers).timeout(const Duration(seconds: 30))
          : await client.post(uri, headers: headers, body: jsonEncode(body ?? <String, dynamic>{})).timeout(const Duration(seconds: 30));
    } catch (_) {
      throw ApiException('network');
    }
    await _remember(res);
    dynamic data;
    if (res.body.isNotEmpty) {
      try {
        data = jsonDecode(utf8.decode(res.bodyBytes));
      } catch (_) {
        throw ApiException('bad_response', status: res.statusCode);
      }
    }
    // 401 on a protected route = the session ended. On the sign-in routes it is a refusal (wrong password or code), told with its token.
    if (res.statusCode == 401 && !_signInRoutes.contains(route)) throw AuthRequired();
    if (res.statusCode >= 400) {
      final token = data is Map && data['error'] is String ? data['error'] as String : 'http_${res.statusCode}';
      throw ApiException(token, status: res.statusCode);
    }
    return ApiResponse(res.statusCode, data);
  }

  Future<dynamic> get(String route, [Map<String, String>? query]) async => (await _send('GET', route, query: query)).data;

  Future<ApiResponse> post(String route, Map<String, dynamic> body) => _send('POST', route, body: body);

  // ---------------------------------------------------------------- sign-in

  /// `me`: the signed-in e-mail, or null. A 202 answer means a step is still open (MFA code or a forced password change).
  Future<SignIn> me() async {
    final r = await _send('GET', 'me');
    return SignIn.from(r);
  }

  Future<SignIn> login(String email, String password) async =>
      SignIn.from(await post('login', {'email': email, 'password': password}));

  Future<SignIn> loginCode(String code) async => SignIn.from(await post('login_code', {'code': code}));

  Future<void> logout() async {
    try {
      await post('logout', {});
    } finally {
      await forgetSession();
    }
  }
}

enum SignInStep { signedOut, signedIn, needCode, needPasswordChange }

class SignIn {
  SignIn(this.step, [this.email]);
  final SignInStep step;
  final String? email;

  static SignIn from(ApiResponse r) {
    final d = r.data;
    if (d is Map && d['need_code'] == true) return SignIn(SignInStep.needCode);
    if (d is Map && d['need_password_change'] == true) return SignIn(SignInStep.needPasswordChange, d['email'] as String?);
    if (d is Map && d['email'] is String) return SignIn(SignInStep.signedIn, d['email'] as String);
    return SignIn(SignInStep.signedOut);
  }
}
