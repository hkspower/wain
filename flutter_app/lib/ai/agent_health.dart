/// Is the voice agent worth trying right now? The app's half of the web's
/// `lib/agent-health.ts`.
///
/// An agent build depends on an account that can run dry, and on 7 October it
/// did: every call on the live site was refused with «[quota_exceeded] You've
/// run out of credits». A refusal for credits does not change for a while, so
/// it is remembered here for [kAgentOffFor] and the next call in that time is
/// the free call — the phone's own recogniser and our own search, which need
/// no account. In memory only: a quarter hour is shorter than most app
/// sessions, and a timestamp is not worth a preference key.
library;

const Duration kAgentOffFor = Duration(minutes: 15);

class AgentHealth {
  AgentHealth._();
  static final AgentHealth instance = AgentHealth._();

  DateTime? _refusedAt;

  /// Tests fix the clock; the app reads it.
  DateTime Function() now = DateTime.now;

  void markUnavailable() => _refusedAt = now();

  /// Whether a call may try the agent: no refusal for credits in the last
  /// quarter hour.
  bool get available {
    final at = _refusedAt;
    if (at == null) return true;
    final since = now().difference(at);
    return since.isNegative || since >= kAgentOffFor;
  }

  /// For tests: forget everything.
  void reset() => _refusedAt = null;
}

/// The words the server uses for an account out of credits: the call's test
/// (the web's `isQuotaRefusal`). سالم's typed chat keeps its own copy
/// (`isUnavailable` in salem_chat.dart) and does not write this memory, so a
/// refusal there does not make the next call the free one, unlike the web,
/// where the chat marks the account off for both. Keep the two patterns the
/// same by hand.
///
/// And the server's other refusal at the door. At about 11:22 UTC on
/// 2 December two real sessions on the live site, her widget and his typed
/// chat, were refused at start with code 3000 and «The AI agent you are trying
/// to reach is not available.». Both agents at once, so it is the account;
/// read as anything else, a call rang the agent again instead of falling back
/// to the free one. Matched as the whole sentence, as the web does, so a line
/// that is merely busy is not taken for it.
bool isQuotaRefusal(String text) => RegExp(
  r'quota_exceeded|run out of credits|insufficient[_ ]credits'
  r'|the ai agent you are trying to reach is not available',
  caseSensitive: false,
).hasMatch(text);
