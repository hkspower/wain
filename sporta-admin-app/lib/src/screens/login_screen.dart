import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api.dart';
import '../state.dart';
import '../theme.dart';

/// Sign-in: e-mail and password, then (when the account has it) the verification code.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _code = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() job) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final s = context.read<AppState>().s;
    try {
      await job();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = s.error(e.code));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final s = app.s;
    final step = app.signIn.step;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                const Icon(Icons.storefront, size: 56, color: Brand.orange),
                const SizedBox(height: 8),
                Text(s.t('app'), textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall),
                const SizedBox(height: 28),
                if (step == SignInStep.needCode) ...[
                  Text(s.t('codeHint')),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _code,
                    keyboardType: TextInputType.number,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    decoration: InputDecoration(labelText: s.t('code')),
                    onSubmitted: (_) => _run(() => app.verifyCode(_code.text)),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : () => _run(() => app.verifyCode(_code.text)),
                    child: Text(s.t('verify')),
                  ),
                ] else if (step == SignInStep.needPasswordChange) ...[
                  Text(s.t('passwordChange')),
                  const SizedBox(height: 16),
                  OutlinedButton(onPressed: () => app.logout(), child: Text(s.t('signOut'))),
                ] else ...[
                  TextField(
                    controller: _email,
                    keyboardType: TextInputType.emailAddress,
                    autofillHints: const [AutofillHints.username],
                    decoration: InputDecoration(labelText: s.t('email')),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _password,
                    obscureText: true,
                    autofillHints: const [AutofillHints.password],
                    decoration: InputDecoration(labelText: s.t('password')),
                    onSubmitted: (_) => _run(() => app.login(_email.text, _password.text)),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : () => _run(() => app.login(_email.text, _password.text)),
                    child: _busy
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                        : Text(s.t('signIn')),
                  ),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Brand.bad)),
                ],
                const SizedBox(height: 24),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  TextButton(onPressed: () => app.setLang('ar'), child: Text(s.t('arabic'))),
                  TextButton(onPressed: () => app.setLang('en'), child: Text(s.t('english'))),
                ]),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
