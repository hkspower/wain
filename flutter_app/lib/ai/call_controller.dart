/// A phone call with شوق or سالم. Owns the session, the honest phase the sheet
/// shows, and the client tools she drives the app with. The persona picks the
/// agent (config.dart): each persona has its own, and a call with no agent for
/// its persona is the free call.
///
/// Phases are named for what is TRUE, not what is hoped:
///   idle      no call
///   ringing   dialling — the socket is not up yet, and the sheet says so
///   live      connected and listening (the native SDK has no separate "press
///             start" gate, so «متصل» here means the session really opened)
///   answering she is speaking
///   ended     hung up — or dropped
///   failed    it never connected (mic denied, refused, timed out)
library;

import 'dart:async';

import 'package:flutter/foundation.dart';

import '../data/models.dart';
import '../data/search.dart';
import 'agent_health.dart';
import 'agent_job.dart';
import 'config.dart';
import 'keep_alive.dart';
import 'local_session.dart' show kNoSpeech;
import 'tools.dart';

enum CallPhase { idle, ringing, live, answering, ended, failed }

typedef ToolHandler = Future<String> Function(Map<String, dynamic> params);

/// The session, behind an interface so the controller is testable without a
/// microphone, LiveKit or a network.
abstract class AgentSession {
  /// Wire the events before [start]. [onDisconnected]'s `dropped`: the line
  /// went by itself, neither end having closed it — elevenlabs_agents 0.6.1's
  /// reason 'error', the LiveKit room's own disconnect. Without it a dropped
  /// line read as the agent hanging up (C40, 2 December).
  void listen({
    required void Function() onConnected,
    required void Function(bool speaking) onSpeaking,
    required void Function({bool dropped}) onDisconnected,
    required void Function(String message) onError,
  });

  /// No voice option: a call is the agent's own voice, whichever persona it is.
  Future<void> start({
    required String agentId,
    required Map<String, ToolHandler> tools,
  });

  /// Background for the agent on the line — a contextual update it reads and
  /// never answers: the job the caller brings from the agent before
  /// (agent_job.dart). Only once the line is open; the free call has nobody
  /// to tell.
  void tell(String text);
  Future<void> end();
  void dispose();
}

/// A session for one call. [local] is the free call — the phone's own speech
/// and our own search, with no agent on the line — which the controller
/// decides per call from the persona's agent id.
typedef SessionFactory = AgentSession Function({required bool local});
typedef MicCheck = Future<MicResult> Function();

/// `blocked` is a refusal the app can no longer ask about (iOS after the first
/// «لا», Android after «لا تسأل مرة ثانية»): only Settings can undo it, so the
/// sheet offers a way there instead of a sentence alone.
enum MicResult { ok, denied, blocked, missing, busy }

/// Which agent holds the job on a call with this persona (agent_job.dart) —
/// the web's `jobAgentOf`.
JobAgent jobAgentOf(CallPersona persona) =>
    persona == CallPersona.salem ? JobAgent.salemCall : JobAgent.shouqCall;

class CallController extends ChangeNotifier {
  CallController({
    required this.sessionFactory,
    required this.places,
    required this.indexOf,
    required this.navigate,
    this.checkMic,
    this.dialTimeout = const Duration(seconds: 20),
    this.shouqAgentId,
    this.salemAgentId,
    this.keepAlive,
    this.isOffline,
    AgentHealth? health,
  }) : _health = health ?? AgentHealth.instance;

  /// Whether the agent refused for credits lately (agent_health.dart).
  final AgentHealth _health;

  final SessionFactory sessionFactory;
  final List<Place> places;

  /// Lazy: building the index tokenises every document, so it starts when the
  /// call starts ringing (not mid-sentence, on the first tool call).
  final SearchIndex Function() indexOf;

  /// Routes the app (`/search?q=…`, `/places/<slug>`, `/salem`, `/privacy`).
  final void Function(String location) navigate;
  final MicCheck? checkMic;
  final Duration dialTimeout;

  /// Each persona's agent. Null reads the build's own (config.dart); an empty
  /// id is that persona's free call. Never each other's: see [agentIdFor].
  final String? shouqAgentId;
  final String? salemAgentId;

  /// Screen awake, and on an agent call the Android foreground service that
  /// keeps the microphone open while the app is behind another one. Started
  /// once the microphone is granted, stopped on every way a call can end.
  final CallKeepAlive? keepAlive;
  bool _kept = false;

  /// No network at all: the call fails at once with a sentence saying so,
  /// instead of ringing for [dialTimeout] first.
  final bool Function()? isOffline;

  CallPhase _phase = CallPhase.idle;
  String? _error;
  String? _lastAction;
  String? _lastQuery;
  String? _lastSlug;
  CallPersona _persona = CallPersona.shouq;
  bool _local = false;
  Duration _elapsed = Duration.zero;
  bool _sheetOpen = false;
  String _heard = '';

  AgentSession? _session;

  /// Whether this call's agent has been told the job it was handed — once a
  /// call, whatever the line does after.
  bool _told = false;
  Timer? _dial;
  Timer? _clock;
  DateTime? _liveAt;

  /// Bumped on every start/teardown so a late event from a dead session can
  /// never resurrect a call that was hung up.
  int _token = 0;

  /// His free call's question, heard on this device: kept until the sheet
  /// steps aside ([_heardForSalem]), then handed to his chat — to one that is
  /// open ([_salemChats]), or held for the one that opens to take it
  /// ([takeSalemAsk]).
  String? _heardForSalem;
  String? _salemAsk;
  final List<void Function(String question)> _salemChats = [];

  /// His chat, while it is mounted: it answers his free call's question
  /// itself. Returns the way to stop.
  VoidCallback onSalemAsk(void Function(String question) answer) {
    _salemChats.add(answer);
    return () => _salemChats.remove(answer);
  }

  /// The question his free call heard, for the chat opened to answer it; once.
  String? takeSalemAsk() {
    final q = _salemAsk;
    _salemAsk = null;
    return q;
  }

  CallPhase get phase => _phase;
  String? get error => _error;
  String? get lastAction => _lastAction;

  /// What she last searched for in this call, for «كمّل مع سالم» on the last
  /// screen and for /search to know its question came from her call.
  String? get lastQuery => _lastQuery;

  /// The search box moved on from the call's question: a question typed back
  /// later is typed, not «من مكالمتك» (the web's `asked`, 14 October).
  void forgetLastQueryUnless(String typed) {
    if (_lastQuery == null || _lastQuery == typed.trim()) return;
    _lastQuery = null;
    notifyListeners();
  }

  /// The place the call last put on screen — the first of a search, or the
  /// one it opened — for «رسّلها للربع» on the last screen, as on the web.
  String? get lastSlug => _lastSlug;

  /// Who the call is with: the sheet's name, picture and sentences follow it.
  CallPersona get persona => _persona;

  /// Whether this call is the free one — nobody on the line. The sheet reads
  /// it: an agent call and the free call say and announce different things.
  bool get local => _local;

  /// Whether a call with [p] would be the free one: no agent on the line for
  /// that persona, or the agent refused for credits lately.
  bool isFree(CallPersona p) => _agentFor(p).isEmpty || !_health.available;

  /// «كمّل مع سالم» is only offered after HER call: the hand-over says «من
  /// مكالمتك مع شوق», which is not true of a call with him.
  bool get canContinueWithSalem =>
      !active && _persona == CallPersona.shouq && _lastQuery != null;

  String _agentFor(CallPersona p) => agentIdFor(
    p,
    shouq: shouqAgentId ?? kAgentId,
    salem: salemAgentId ?? kSalemAgentId,
  );

  Duration get elapsed => _elapsed;
  bool get sheetOpen => _sheetOpen;

  /// What the free call has heard so far, shown while she listens.
  String get heard => _heard;
  void hear(String words) {
    if (!active) return;
    _heard = words;
    notifyListeners();
  }

  bool get active =>
      _phase == CallPhase.ringing ||
      _phase == CallPhase.live ||
      _phase == CallPhase.answering;

  /// A microphone is open for the call: the phone's recogniser or the agent's
  /// line. The web's `callListening()`. Nothing may be read aloud with the
  /// device voice while it is: her show_places opens /search mid-call, and
  /// /search read its answer into the open line, where the agent can take it
  /// for the caller cutting in; سالم's chat did the same with his reply
  /// (2 December, as the web since 10 and 12 November). The free call's own
  /// answering moment is not listening: its recogniser has had its words.
  bool get listening => active && !(_local && _phase == CallPhase.answering);

  /// The call is going on with its sheet put away, the way a phone's own call
  /// shrinks to a bar when you go and look at something else.
  bool get minimised => active && !_sheetOpen;

  /// Puts the sheet away without ending the call — to see the page she just
  /// opened, which the full-screen sheet otherwise covers.
  void minimise() {
    if (!active || !_sheetOpen) return;
    _sheetOpen = false;
    notifyListeners();
  }

  void restore() {
    if (!active || _sheetOpen) return;
    _sheetOpen = true;
    notifyListeners();
  }

  void _set(CallPhase p) {
    _phase = p;
    notifyListeners();
  }

  /// Place the call. Called inside the tap, so the gesture that unlocks audio
  /// and the microphone prompt is the user's own.
  Future<void> start({CallPersona persona = CallPersona.shouq}) async {
    if (active) return;
    final id = _agentFor(persona);
    final copy = persona.copy;
    // Set before anything can fail, so a refused call shows the right person.
    _persona = persona;
    _local = isFree(persona);
    // What the call before did belongs to that call. Cleared before the
    // offline check, not after it: a call that failed at once for no network
    // kept the last call's «دوّرت لك…» line, its «رسّلها للربع» and — under
    // this call's persona — its «كمّل مع سالم» on the failure screen.
    _lastAction = null;
    _lastQuery = null;
    _lastSlug = null;
    _heardForSalem = null;
    _salemAsk = null;
    if (isOffline?.call() ?? false) {
      _error = copy.offline;
      _sheetOpen = true;
      _set(CallPhase.failed);
      return;
    }
    final token = ++_token;
    indexOf();
    _error = null;
    _heard = '';
    _elapsed = Duration.zero;
    _told = false;
    _sheetOpen = true;
    _set(CallPhase.ringing);

    // A blocked, missing or busy microphone becomes a sentence instead of
    // silence. Probed before dialling, so «ringing» never hides it.
    final mic = await (checkMic?.call() ?? Future.value(MicResult.ok));
    if (token != _token) return;
    if (mic != MicResult.ok) {
      _fail(switch (mic) {
        MicResult.denied => CallCopy.micDenied,
        MicResult.blocked => CallCopy.micBlocked,
        MicResult.missing => CallCopy.noMic,
        _ => CallCopy.micBusy,
      });
      return;
    }

    _kept = true;
    // Not awaited: its permission dialogs must not hold the dial. The service
    // is an agent call's; the free call keeps the screen awake and nothing
    // more (keep_alive.dart).
    keepAlive?.start(title: copy.callTitle, background: !_local);

    _dial = Timer(dialTimeout, () {
      if (token != _token || _phase != CallPhase.ringing) return;
      // «تأكد إنك سمحت بالمايك» is the free call's advice. This timer is only
      // armed once the microphone was asked for and found allowed, so an
      // agent call that rings out is a line that could not be reached, and
      // is told so — as the web's sheet has said since 14 October. It blamed
      // the microphone here until 11 November.
      _fail(_local ? CallCopy.noAnswer : copy.callFailed);
    });

    final session = sessionFactory(local: _local);
    _session = session;
    session.listen(
      onConnected: () {
        if (token != _token) return;
        _dial?.cancel();
        _liveAt = DateTime.now();
        _clock?.cancel();
        _clock = Timer.periodic(const Duration(seconds: 1), (_) {
          _elapsed = DateTime.now().difference(_liveAt!);
          notifyListeners();
        });
        _set(CallPhase.live);
        // The line is open: the agent is told the job the caller brings from
        // the agent before — background it reads and never answers — so the
        // caller is not asked again what they just told the other one. Not
        // its own job back, and not the free call, which has nobody on it.
        if (!_local && !_told) {
          _told = true;
          // jobToTell, not jobFor: a job written from words answered on the
          // device stays there (agent_job.dart, #1 of the 14 October handover).
          final job = jobToTell(jobAgentOf(_persona));
          if (job != null) {
            session.tell(
              jobContext(job, _nameOf, salem: _persona == CallPersona.salem),
            );
          }
        }
      },
      onSpeaking: (speaking) {
        if (token != _token ||
            !(_phase == CallPhase.live || _phase == CallPhase.answering))
          return;
        _set(speaking ? CallPhase.answering : CallPhase.live);
      },
      onDisconnected: ({bool dropped = false}) {
        if (token != _token) return;
        if (_local) {
          // The answer is on the search screen now; the sheet steps aside.
          // Or, on his call, his chat takes the question now, as the web's
          // hands it over when its sheet does: answered under the full sheet,
          // the chat's new line would be under BlockSemantics, where a screen
          // reader cannot reach it.
          final s = _session;
          final his = _heardForSalem;
          _heardForSalem = null;
          _teardown();
          _session = null;
          _sheetOpen = false;
          _set(CallPhase.idle);
          s?.dispose();
          if (his != null) _askSalem(his);
          return;
        }
        if (_phase == CallPhase.ringing) {
          // The line closed before it ever opened. That is «it never
          // connected» (see the phases above), and the same event arriving as
          // an error already failed; this way round it was shown as «انتهت
          // المكالمة» over a clock at ٠٠:٠٠ until 11 November. Through
          // `_finish`, not `_fail`: the line is already gone, and `_fail`
          // would call `end()` on it with nobody to catch what it throws.
          _error = copy.callFailed;
          _finish(CallPhase.failed);
          return;
        }
        if (dropped) {
          // A line that opened and then dropped is a failed call, said in the
          // failure line with its ways on — the web's rule since 12 November.
          // It read «انتهت المكالمة» over a clock, which says the call ended
          // the way calls end (2 December). The agent leaving the room
          // ('agent') and our own hang-up are endings. Unmeasured: whether
          // the server's end of a call (the agent's end_call, the length
          // limit) ever closes the room before the agent has left it, which
          // would read as a drop; the agent leaving first is what the SDK's
          // own reasons assume.
          _error = copy.callFailed;
          _finish(CallPhase.failed);
          return;
        }
        _finish(CallPhase.ended);
      },
      onError: (message) {
        if (token != _token) return;
        if (message == kNoSpeech) {
          _fail(CallCopy.noSpeech);
        } else if (!_local && isQuotaRefusal(message)) {
          // The account is out of credits (7 October on the web): said as
          // itself, and the next call for a quarter hour is the free one —
          // it used to read as «ما قدرنا نوصلك» and ring the agent again.
          _health.markUnavailable();
          _fail(copy.agentUnavailable);
        } else if (_local) {
          // The phone's recogniser gave up, ringing or live. It used to end a
          // live call as «انتهت المكالمة», which says she hung up on them.
          _fail(CallCopy.speechUnavailable);
        } else if (_phase == CallPhase.ringing) {
          _fail(copy.callFailed);
        } else {
          // Not the failure line: what elevenlabs_agents 0.6.1 hands
          // `onError` once the line is open names one undecodable packet, a
          // tool or a send, never the line («ما قدرنا نوصلك» would tell a
          // caller who has talked for minutes that they could not be
          // reached). The line's own drop is a disconnect (above). Whether
          // such an error should end the call at all is still open.
          _finish(CallPhase.ended);
        }
      },
    );

    try {
      await session.start(
        // The free call carries no agent, whether there is none for this
        // persona or the account refused: a local session ignores the id,
        // and handing it one anyway said «agent» of a call with nobody on it.
        agentId: _local ? '' : id,
        tools: {
          'show_places': _during(token, _showPlaces),
          'open_place': _during(token, _openPlace),
        },
      );
    } catch (e) {
      if (token != _token) return;
      if (!_local && isQuotaRefusal('$e')) {
        // The start itself threw with the refusal for credits. It was only
        // recognised as an error's own words (above), so thrown it read as
        // «ما قدرنا نوصلك», nothing was remembered, and «اتصل مرة ثانية»
        // rang the same agent again (11 November).
        _health.markUnavailable();
        _fail(copy.agentUnavailable);
      } else {
        _fail(copy.callFailed);
      }
    }
  }

  /// A tool, for as long as the call it was handed to is the call in
  /// progress. Every event from a session is checked against its call's
  /// token; the tools were handed over bare, so one that arrived after the
  /// hang-up — `hangUp` awaits the session's `end()`, and a redial can start
  /// in that time — still navigated, rewrote the ended sheet and wrote the
  /// job, under the next call's persona if one had been placed (11 November).
  /// Nothing happened, so nothing is said back: the line it would be said on
  /// is gone.
  ToolHandler _during(int token, ToolHandler tool) =>
      (params) async => token == _token ? tool(params) : '';

  String? _nameOf(String slug) {
    for (final p in places) {
      if (p.slug == slug) return p.nameAr;
    }
    return null;
  }

  Future<String> _showPlaces(Map<String, dynamic> params) async {
    final r = showPlacesForCall(
      '${params['query'] ?? ''}',
      indexOf(),
      places,
      salem: _persona == CallPersona.salem,
    );
    if (r.query.isEmpty) return r.spoken;
    // His free call is answered in HIS chat, the page it was placed from, as
    // the web's is (WainAiCall.tsx). It went to /search with `go`, which
    // dropped his chat from the stack, and her answer card answered a
    // question asked of him (2 December; recorded as likely on 14 October,
    // first measured then). The chat takes it when the sheet steps aside.
    // His agent call's show_places still opens /search, as on the web.
    final his = _local && _persona == CallPersona.salem;
    if (his) {
      _heardForSalem = r.query;
    } else {
      navigate('/search?q=${Uri.encodeQueryComponent(r.query)}');
    }
    // His chat answers the words, often not as a search («الثاني» is its own
    // second, «شكراً» is thanks), so his sheet says what it heard and no
    // count: «دوّرت لك «الثاني» — ٣ أماكن» was read out by the action region
    // over an answer that said something else. The web's free call line.
    _lastAction = his
        ? lastActionForSearch(r.query, -1)
        : lastActionForSearch(r.query, r.total, _local ? const [] : r.names);
    _lastQuery = r.query;
    _lastSlug = r.slugs.isEmpty ? null : r.slugs.first;
    // Whose job the places become, for whichever agent the caller turns to
    // next. The free call writes what was asked and nothing more, as the
    // web's does: the search screen it opens shows the answer in its own
    // order, and «كمّل مع سالم» there writes those places. What it wrote was
    // heard and answered on the device, so it is marked local: no agent is
    // told it (jobToTell).
    //
    // Except over his chat's own list: a spoken «الثاني» then means the place
    // the chat showed second, and this write replaced that list with the one
    // word and nothing shown (2 December; the web's `chatKeepsJob`). The chat
    // writes the job of its own answer.
    final held = his ? readJob() : null;
    final chatKeepsJob =
        held != null && held.by == JobAgent.salemChat && held.shown.isNotEmpty;
    if (!chatKeepsJob) {
      writeJob(
        jobAgentOf(_persona),
        asked: r.query,
        shown: _local ? const [] : r.slugs,
        ranked: _local ? const [] : r.ranked,
        local: _local,
      );
    }
    notifyListeners();
    return r.spoken;
  }

  /// His free call's question, to his chat: brought back to the top, or
  /// opened, by `/salem` (main.dart), and answered there on the device —
  /// never sent to his agent, whatever the chat is connected to.
  void _askSalem(String question) {
    navigate('/salem');
    if (_salemChats.isNotEmpty) {
      _salemChats.last(question);
    } else {
      _salemAsk = question;
    }
  }

  Future<String> _openPlace(Map<String, dynamic> params) async {
    final r = openPlaceForCall(
      '${params['slug'] ?? ''}',
      places,
      salem: _persona == CallPersona.salem,
    );
    if (r.slug == null) {
      // Nothing opened. Said on the sheet, as the web's has since 1 October:
      // it said nothing here, so the line before — «فتحت لك صفحة …» or the
      // last search — stayed up over a page that had not changed, against
      // what the agent was telling the caller.
      _lastAction = CallCopy.noPlace;
      notifyListeners();
      return r.spoken;
    }
    navigate('/places/${r.slug}');
    _lastAction = '${CallCopy.didOpen} «${r.place!.nameAr}»';
    _lastSlug = r.slug;
    pickInJob(jobAgentOf(_persona), r.slug!, r.place!.nameAr);
    notifyListeners();
    return r.spoken;
  }

  Future<void> hangUp() async {
    // Only a call in progress can be hung up. The notification's «إنهاء» can
    // arrive after the call has ended on its own (or failed), and used to
    // re-open the sheet as «انتهت المكالمة» over whatever the caller had moved
    // on to.
    if (!active) return;
    final session = _session;
    _teardown();
    _session = null;
    _sheetOpen = true;
    _set(CallPhase.ended);
    try {
      await session?.end();
    } catch (_) {
      /* already gone */
    }
    session?.dispose();
  }

  /// «رسّلها للربع» on the last screen: the place the call put on screen,
  /// opened at its share panel.
  void shareLastPlace() {
    final slug = _lastSlug;
    if (slug == null || active) return;
    closeSheet();
    navigate('/places/$slug?share=1');
  }

  /// «الخصوصية» on the sheet, the web's link since 26 November (M10). On a
  /// call it opens beside the call, which must not hang up for it: the sheet
  /// shrinks to its bar and the page is pushed over the one under it. After a
  /// call the sheet closes first, so the page it opens is the one you see.
  void openPrivacy() {
    if (active) {
      minimise();
    } else {
      closeSheet();
    }
    navigate('/privacy');
  }

  /// «اكتب لسالم» on a phone that cannot listen: the same question, typed.
  void typeToSalem() {
    if (active) return;
    closeSheet();
    navigate('/salem');
  }

  /// «كمّل مع سالم» on the last screen: the same question, typed, with him.
  /// Switching used to mean starting over — the sheet offered another call
  /// and nothing else, and سالم knew nothing of what she had found.
  void continueWithSalem() {
    final q = _lastQuery;
    if (q == null || !canContinueWithSalem) return;
    closeSheet();
    navigate(salemHandoff(q, from: 'call'));
  }

  void closeSheet() {
    if (active) return;
    _sheetOpen = false;
    _phase = CallPhase.idle;
    notifyListeners();
  }

  void _fail(String message) {
    final s = _session;
    _teardown();
    _session = null;
    _error = message;
    // A call that fails while its sheet is put away must still be seen to.
    _sheetOpen = true;
    _set(CallPhase.failed);
    s?.end();
    s?.dispose();
  }

  void _finish(CallPhase p) {
    final s = _session;
    _teardown();
    _session = null;
    // She hung up, or the line dropped, while the sheet was put away: say so.
    _sheetOpen = true;
    _set(p);
    s?.dispose();
  }

  void _teardown() {
    _token++;
    if (_kept) {
      _kept = false;
      keepAlive?.stop();
    }
    _dial?.cancel();
    _clock?.cancel();
    _dial = null;
    _clock = null;
  }

  @override
  void dispose() {
    _teardown();
    _session?.dispose();
    super.dispose();
  }
}
