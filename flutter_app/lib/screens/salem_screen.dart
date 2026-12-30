import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../ai/agent_job.dart';
import '../ai/call_button.dart' show placeCall;
import '../ai/call_controller.dart';
import '../ai/config.dart';
import '../ai/salem_transcript.dart';
import '../app/app_state.dart';
import '../app/online.dart';
import '../app/shell.dart';
import '../ai/salem_chat.dart';
import '../ai/tools.dart';
import '../data/catalogue.dart';
import '../data/models.dart';
import '../data/places.g.dart';
import '../data/answer_order.dart' show AnswerClock, kuwaitClock, readAsks;
import '../data/salem_followup.dart';
import '../data/salem_suggest.dart' as sug;
import '../data/search.dart' show elsewhereNamed;
import '../data/text_kit.dart'
    show countAr, kPlacesCount, kPriceLabel, toArabicDigits;
import '../data/voice_lines.dart';
import '../map/wain_map.dart';
import '../share/directions.dart';
import '../share/hangout.dart' show kChoiceMax;
import '../share/hangout_panel.dart';
import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../voice/voice_service.dart' hide Clip;
import '../widgets/back_fab.dart';
import '../widgets/layout.dart';
import '../widgets/place_card.dart';
import '../widgets/svg.dart';
import '../widgets/typing_dots.dart';

/// The typed conversation with سالم, on his own agent (14 October): text only.
/// `show_places` / `open_place` put REAL place cards in the transcript instead
/// of navigating — this screen IS the conversation, and a place opened over it
/// would hide the reply that names it.
///
/// His own tab since 23 December, and light like every other page: the visitor
/// in sun, سالم in white with a line. A tab keeps its page when another is
/// opened, so this one is built once and has to be told what the page used to
/// learn by being opened and closed: a second question handed over
/// ([_SalemScreenState.didUpdateWidget]), and that nobody is looking at it
/// ([_SalemScreenState.didChangeDependencies]).
///
/// The free answer (3 October, mirrored from the web's SalemChat.tsx)
/// remembers what it said (data/salem_followup.dart), so «أرخص», «غيره»,
/// «الثاني» and «وين بالضبط؟» answer the last answer; each answer carries its
/// cards, a map of its own, a way to the full search and the share panel, all
/// pointing at one place; the transcript survives leaving the screen
/// (ai/salem_transcript.dart); a question handed over from elsewhere is asked
/// as the visitor's own; and his replies can be read aloud in his voice.
class SalemScreen extends StatefulWidget {
  /// Tests inject a socket factory; the app uses the real one.
  final ChannelFactory? connect;

  /// His agent; null reads the build's (config.dart). Empty — the live app
  /// since 2 October — is the free chat: سالم answers from the app's own
  /// search, with nothing sent anywhere.
  final String? salemAgentId;

  /// A question handed over from somewhere else — «كمّل مع سالم» on the
  /// search screen's answer, «اسأل سالم» on an invitation or a shortlist —
  /// asked once, as the visitor's own message (`/salem?q=…`).
  final String? initialQuery;

  /// Where [initialQuery] came from: «call» (her call's last screen, or a
  /// search her call opened), «shouq» (her answer) or «call-center» (the
  /// site's call-centre page, opened in the app). Said in the chat.
  final String? handoffFrom;

  /// Kuwait's month and hour; tests pin them, the app reads the clock.
  final AnswerClock Function()? clock;

  const SalemScreen({
    super.key,
    this.connect,
    this.salemAgentId,
    this.initialQuery,
    this.handoffFrom,
    this.clock,
  });

  @override
  State<SalemScreen> createState() => _SalemScreenState();
}

class _SalemScreenState extends State<SalemScreen> {
  List<ChatLine> _entries = [];

  /// The memory: what the last answer was, and which of its places the
  /// visitor last pointed at (a pin, a card or the share panel), for
  /// «وين بالضبط؟».
  ChatContext? _ctx;
  String? _active;

  /// The first line of the latest reply: a reply is a sentence, then its
  /// cards, its map and its share panel — taller than a small phone — so it
  /// is shown from where it STARTS, as on the web (3 October).
  ChatLine? _replyStart;
  final _replyKey = GlobalKey();
  final _listKey = GlobalKey();

  /// The one line a screen reader is told about: his newest reply, or the
  /// newest line the site would announce (app-salem#3). Set as lines arrive in
  /// this visit, so a restored chat announces nothing; the visitor's own line
  /// takes it away.
  ChatLine? _liveLine;

  /// Captured once: dispose cannot look a provider up.
  VoiceService? _voice;
  AppState? _app;

  /// The call, for its listening state and for his free call's question;
  /// read from socket callbacks too, so held rather than looked up.
  CallController? _call;
  VoidCallback? _offAsk;

  /// The handed-over question, until it has been asked.
  String? _handoff;

  /// The place the visitor had picked with the agent before, for the first
  /// answer here to point at (see `showList`), so «وينه؟» means it.
  String? _carriedPick;
  final _input = TextEditingController();
  final _scroll = ScrollController();
  ChatStatus _status = ChatStatus.connecting;
  ChatHandle? _handle;

  /// A reply is on its way: from the moment the line opens until her
  /// greeting, and from every message until her answer. A tool call does not
  /// end it — she answers after the tool. Bounded like the web's, so a reply
  /// that never comes says so instead of leaving the dots up for ever.
  bool _waiting = false;
  Timer? _waitTimer;

  /// «يدوّر عن «X»…» in his typing bubble (T3): set while a free answer is
  /// held for [kFreeBeat], and while his agent's show_places has drawn and he
  /// has not yet replied. A message waits for it, as for [_waiting].
  String? _doing;
  Timer? _beatTimer;

  /// The suggestions while typing (S1), worked out in memory after a quiet
  /// 120ms — nothing is fetched, stored or sent per keystroke.
  List<sug.Suggestion> _suggestions = const [];
  Timer? _suggestTimer;

  /// The catalogue, read once for the typing help; every offer is checked
  /// against the chat's own answer path (data/salem_suggest.dart).
  static final sug.Guide _guide = sug.Guide(searchIndex, kPlaces);

  /// The starters for this hour, worked out once per hour.
  (int, int)? _startersAt;
  List<String> _starters = const [];

  bool get _typing => _waiting || _doing != null;

  /// The starters for this build (S4), worked out in [build]: in the
  /// transcript, as the web's are, so on a short screen they scroll with it
  /// rather than squeezing the box. Empty while the suggestions are up.
  List<String> _startersRow = const [];

  /// The row under the newest line: the typing bubble or the starters.
  int get _tail => (_typing || _startersRow.isNotEmpty) ? 1 : 0;

  List<String> _startersFor(bool connected) {
    final suggesting =
        _room >= 360 &&
        _input.text.trim().length >= 2 &&
        _suggestions.isNotEmpty;
    final asked = _free
        ? _entries.any(
            (l) => l is ChatPlaces || l is ChatPlace || l is ChatWhere,
          )
        : _entries.any((l) => l is ChatText && l.role == 'user') ||
              // His agent talking on with nobody asking: the starters would
              // sit under his newest line and push it off a 320 screen
              // (salem_layout_test, fourteen replies).
              _entries
                      .whereType<ChatText>()
                      .where((l) => l.role == 'agent')
                      .length >
                  1;
    return !suggesting && connected && !_typing && !asked
        ? _startersNow()
        : const [];
  }

  Widget _startersBlock(bool connected) => Padding(
    key: const ValueKey('chat-starters'),
    padding: const EdgeInsets.only(top: 4),
    child: Wrap(
      spacing: 8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Text(
          ChatCopy.starterLabel,
          style: wainText(
            WainText.sm,
            weight: FontWeight.w600,
            color: WainColors.ink600,
          ),
        ),
        for (final q in _startersRow)
          _SuggestChip(
            key: ValueKey('chat-starters-$q'),
            label: q,
            onPressed: connected && !_typing ? () => _submit(q) : null,
          ),
      ],
    ),
  );
  static const _waitLimit = Duration(seconds: 45);

  void _wait(bool on) {
    _waitTimer?.cancel();
    _waitTimer = on
        ? Timer(_waitLimit, () {
            if (!mounted || !_waiting) return;
            // Giving up clears the «يدوّر عن…» too, or the composer stays
            // locked for the rest of the chat (review, app-calls-2).
            setState(() {
              _waiting = false;
              if (_beatTimer == null) _doing = null;
            });
            _add(ChatText('system', ChatCopy.noReply));
          })
        : null;
    if (mounted && _waiting != on) setState(() => _waiting = on);
    // His reply has come (or will not): the «يدوّر عن…» his show_places set
    // goes with the dots.
    if (!on && _doing != null && _beatTimer == null && mounted) {
      setState(() => _doing = null);
    }
  }

  /// No session opens until the visitor has agreed to what happens to the
  /// conversation (ai/consent.dart): opening the socket already starts a
  /// recorded conversation, before a word is typed.
  bool _awaitingConsent = false;

  bool get _free => (widget.salemAgentId ?? kSalemAgentId).isEmpty;

  /// Whether his tab is the one on screen, with nothing opened over it.
  bool _shown = true;

  /// The room the chat has: what the keyboard and the tab bar leave of the
  /// window. Read off the box itself, because the tabs' frame takes the
  /// keyboard out of what MediaQuery says.
  double _room = 0;

  /// When the job his agent was last told was written, so a line that stays
  /// open is told a new one and never the same one twice.
  int? _toldAt;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final shown = TickerMode.valuesOf(context).enabled;
    if (_shown && !shown && (_app?.salemReadAloud ?? false)) {
      // Leaving the chat should not leave him talking. After the frame: the
      // voice tells its listeners, and this runs while they are being built.
      WidgetsBinding.instance.addPostFrameCallback((_) => _voice?.stop());
    }
    // Back from another agent, on a line that stayed open.
    if (!_shown && shown) _tellJob();
    _shown = shown;
  }

  /// A question handed over while the chat is already open («كمّل مع سالم», an
  /// invitation's «اسأل سالم»): the tab keeps its page, so it arrives here.
  @override
  void didUpdateWidget(SalemScreen old) {
    super.didUpdateWidget(old);
    if (widget.initialQuery == old.initialQuery) return;
    final q = _cut(widget.initialQuery);
    if (q.isEmpty) return;
    _handoff = q;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final over =
          _status == ChatStatus.disconnected || _status == ChatStatus.error;
      // A line that has ended cannot be asked. The question opens a new one,
      // as opening the chat with it did.
      if (over && _retryReady && !_awaitingConsent) {
        _connect();
      } else {
        _askHandoff();
      }
    });
  }

  static String _cut(String? q) {
    final t = q?.trim() ?? '';
    return t.length > 120 ? t.substring(0, 120) : t;
  }

  /// The job the visitor brings from another agent, as background
  /// (agent_job.dart). jobToTell, not jobFor: a job written from words answered
  /// on the device stays there (#1 of the 14 October handover).
  void _tellJob() {
    if (_free || _status != ChatStatus.connected) return;
    final job = jobToTell(JobAgent.salemChat);
    if (job == null || job.at == _toldAt) return;
    _toldAt = job.at;
    _handle?.tell(jobContext(job, _nameOf, salem: true));
  }

  @override
  void initState() {
    super.initState();
    _voice = Provider.of<VoiceService?>(context, listen: false);
    _app = Provider.of<AppState?>(context, listen: false);
    _call = Provider.of<CallController?>(context, listen: false);
    // His free call's question comes here, to this chat, while it is open —
    // or waits for this one when the call opened it (call_controller.dart).
    _offAsk = _call?.onSalemAsk(_answerOwn);
    _input.addListener(_onDraft);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final asked = _call?.takeSalemAsk();
      if (asked != null) _answerOwn(asked);
    });
    final q = _cut(widget.initialQuery);
    if (q.isNotEmpty) _handoff = q;
    if (_free) {
      // Nothing to connect to and nothing recorded, so nothing to agree to:
      // he greets in words this screen owns, and the box works at once. Or
      // the conversation is back where it was (ai/salem_transcript.dart).
      _status = ChatStatus.connected;
      final kept = SalemTranscript.instance;
      if (kept.lines.isNotEmpty) {
        _entries = kept.restore();
        _ctx = kept.context;
      } else {
        _entries.add(ChatText('agent', ChatCopy.freeGreeting));
      }
      WidgetsBinding.instance.addPostFrameCallback((_) => _askHandoff());
      return;
    }
    if (context.read<AppState>().aiConsent) {
      _connect();
    } else {
      _awaitingConsent = true;
    }
  }

  void _agree() {
    context.read<AppState>().setAiConsent(true);
    setState(() => _awaitingConsent = false);
    _connect();
  }

  /// No network when the chat tried to open: said at once, not after the
  /// twelve-second connect timeout. «ابدأ من جديد» tries again.
  bool _offline = false;

  /// The server said he is unavailable (out of credits): said as it is, and
  /// the retry comes back only after a wait — at once it could only meet the
  /// same refusal. The web's UNAVAILABLE_RETRY_MS.
  bool _unavailable = false;
  bool _retryReady = true;
  Timer? _retryTimer;
  static const _retryWait = Duration(seconds: 30);

  void _connect() {
    _handle?.close();
    if (Provider.of<Online?>(context, listen: false)?.offline ?? false) {
      setState(() {
        _offline = true;
        _status = ChatStatus.error;
      });
      return;
    }
    _retryTimer?.cancel();
    setState(() {
      _offline = false;
      _unavailable = false;
      _retryReady = true;
      _status = ChatStatus.connecting;
      // The conversation stays above a divider, as the site's does (15
      // October): «ابدأ من جديد» used to wipe it, and a fresh greeting then
      // read as the next line of the old chat. One divider per restart, even
      // when a restart fails again straight away.
      final last = _entries.isEmpty ? null : _entries.last;
      if (last != null &&
          !(last is ChatText && last.text == ChatCopy.newConversation)) {
        _entries.add(ChatText('system', ChatCopy.newConversation));
      }
    });
    _handle = startSalemChat(
      agentId: widget.salemAgentId,
      connect:
          widget.connect ?? (uri, protocols) => defaultChannel(uri, protocols),
      onStatus: (s) {
        if (!mounted) return;
        setState(() => _status = s);
        // The line is open: the job goes in before anything is asked — the
        // handed-over question waits for his greeting, so it comes after this.
        // A new line knows nothing of the last one's.
        if (s == ChatStatus.connected) {
          _toldAt = null;
          _tellJob();
        }
        // She speaks first: connected means her greeting is on its way.
        _wait(s == ChatStatus.connected);
      },
      onMessage: (m) {
        if (m.role == 'agent') _wait(false);
        _add(ChatText(m.role, m.text));
        // His reply in his voice — the agent's own audio is off on this
        // channel.
        if (m.role == 'agent') {
          _readAloud([SpeechPart(text: m.text)]);
          // The handed-over question goes after her greeting.
          _askHandoff();
        }
      },
      // Her sentence before a tool ends nothing: the wait goes on through the
      // tool call to her answer (app-salem#7, as the web's re-arms it).
      onToolCall: () => _wait(true),
      onToolUnavailable: () =>
          _add(ChatText('system', ChatCopy.toolUnavailable)),
      onUnavailable: () {
        if (!mounted) return;
        setState(() {
          _unavailable = true;
          _retryReady = false;
        });
        _retryTimer?.cancel();
        _retryTimer = Timer(_retryWait, () {
          if (mounted) setState(() => _retryReady = true);
        });
      },
      clientTools: {
        'show_places': (p) {
          final q = '${p['query'] ?? ''}'.trim();
          final r = showPlacesForChat(q, searchIndex, kPlaces);
          // An empty question draws nothing: the site answers the agent with
          // its sentence and no block (app-salem#8).
          if (r.total < 0) return r.spoken;
          // His buttons under the cards, checked on the guide's own search
          // (the owner, 9 December); no context, so a tap goes to his agent.
          final ranked = r.ranked.isEmpty ? r.slugs : r.ranked;
          _add(
            ChatPlaces(
              q,
              r.slugs,
              r.slugs.isEmpty
                  ? null
                  : sug.buttonsFor(
                      ChatContext(
                        query: q,
                        ranked: ranked,
                        seen: r.slugs,
                        shown: r.slugs,
                      ),
                      _guide,
                      (widget.clock ?? kuwaitClock)(),
                    ),
            ),
          );
          final doing = sug.workingLine(readFollowUp(q, null, null, _areas));
          if (doing.isNotEmpty && mounted) setState(() => _doing = doing);
          if (q.isNotEmpty) {
            writeJob(
              JobAgent.salemChat,
              asked: q,
              shown: r.slugs,
              ranked: r.ranked,
            );
          }
          return r.spoken;
        },
        'open_place': (p) {
          final r = openPlaceForChat('${p['slug'] ?? ''}', kPlaces);
          if (r.place != null) {
            _add(ChatPlace(r.place!.slug));
            pickInJob(JobAgent.salemChat, r.place!.slug, r.place!.nameAr);
          }
          return r.spoken;
        },
      },
    );
  }

  static String? _nameOf(String slug) => getPlace(slug)?.nameAr;

  /// The row a keyed child is in now (`findChildIndexCallback`). The transcript
  /// is reversed, so every line added moves the rows above it: without this,
  /// each message rebuilt every block, and its pick, its panel and its time
  /// went with the old State (app-salem#1). A child is found by its line, and
  /// the reply's first line by its own key.
  int? _rowOf(Key key) {
    final int index;
    if (key == _replyKey) {
      index = _replyStart == null
          ? -1
          : _entries.indexWhere((l) => identical(l, _replyStart));
    } else if (key is ObjectKey) {
      index = _entries.indexWhere((l) => identical(l, key.value));
    } else {
      return null;
    }
    if (index < 0) return null;
    return _entries.length + _tail - 1 - index;
  }

  void _add(ChatLine e) {
    if (!mounted) return;
    setState(() {
      _entries.add(e);
      // His line or the screen's own is news; the visitor's own never is, and
      // it takes the news off the reply before it (app-salem#3).
      if (e is ChatText) _liveLine = e.role == 'user' ? null : e;
    });
    _keep();
    _toNewest();
  }

  /// The free chat's transcript, kept for the running app.
  void _keep() {
    if (_free) SalemTranscript.instance.save(_entries, _ctx);
  }

  /// Shows the latest reply from its first line when it is taller than the
  /// transcript: scrolled to the newest end, a reply's sentence sat above the
  /// screen and the visitor met a share panel (the web's 320×568 finding).
  Future<void> _revealReply() async {
    await WidgetsBinding.instance.endOfFrame;
    if (!mounted || !_scroll.hasClients) return;
    if (_scroll.offset != 0) {
      _scroll.jumpTo(0);
      await WidgetsBinding.instance.endOfFrame;
    }
    // The reply's first line may sit further up than the list builds ahead
    // of the screen: walk up to it, a screen at a time, then align it.
    for (var tries = 0; tries < 6; tries++) {
      if (!mounted || !_scroll.hasClients) return;
      final row = _replyKey.currentContext?.findRenderObject();
      final list = _listKey.currentContext?.findRenderObject();
      final pos = _scroll.position;
      if (row is RenderBox && list is RenderBox && row.attached) {
        final top = row.localToGlobal(Offset.zero, ancestor: list).dy;
        if (top >= 8) return;
        // A reversed list: a larger offset brings older lines down into view.
        final target = (pos.pixels + 8 - top).clamp(0.0, pos.maxScrollExtent);
        if (MediaQuery.of(context).disableAnimations || tries > 0) {
          _scroll.jumpTo(target);
        } else {
          await _scroll.animateTo(
            target,
            duration: const Duration(milliseconds: 250),
            curve: Curves.easeOut,
          );
        }
        return;
      }
      if (pos.pixels >= pos.maxScrollExtent) return;
      _scroll.jumpTo(
        (pos.pixels + pos.viewportDimension * 0.8).clamp(
          0.0,
          pos.maxScrollExtent,
        ),
      );
      await WidgetsBinding.instance.endOfFrame;
    }
  }

  void _readAloud(List<SpeechPart> parts) {
    // A reply that lands after the chat was left (the socket closes, but a
    // frame already in flight is still delivered) must not read `context`:
    // on an unmounted State that throws (review, app-calls-5). And his tab may
    // be there and not on screen: a reply is not read over another page.
    if (!mounted || !_shown || parts.isEmpty) return;
    if (!(_app?.salemReadAloud ?? false)) return;
    // Not into a call's open microphone: a reply typed while his call is up,
    // or after «كلّم سالم» was tapped, was read into the line (2 December; the
    // web's callListening(), 12 November).
    if (_call?.listening ?? false) return;
    _voice?.speak(parts, persona: PersonaId.salem);
  }

  void _toggleReadAloud() {
    final state = context.read<AppState>();
    final on = !state.salemReadAloud;
    HapticFeedback.selectionClick();
    if (!on) _voice?.stop();
    state.setSalemReadAloud(on);
  }

  /// The handed-over question, once the chat can take it: at once in the free
  /// chat, after her greeting on a socket.
  void _askHandoff() {
    final q = _handoff;
    if (q == null || !mounted) return;
    // [_typing], not only a reply awaited: an answer held for its beat
    // ([_beatThenAnswer]) refuses a message too, and the question was gone.
    if (_status != ChatStatus.connected || _typing) return;
    _handoff = null;
    _tellJob();
    // A NEW question, whatever this chat remembers: read against an older
    // chat, «شي رخيص» from her came out as a narrowing of that chat's
    // subject. Asked fresh, the same ordering her answer uses puts the same
    // place first.
    _ctx = null;
    _active = null;
    // The job this question comes with, when it is this question's: the place
    // the visitor picked there is the one «وينه؟» means here, and the line
    // says so. (His agent is told the whole job when its line opens.)
    final job = jobFor(JobAgent.salemChat);
    final cut = job == null
        ? null
        : job.asked.length > 120
        ? job.asked.substring(0, 120)
        : job.asked;
    final picked = cut == q ? job!.picked : null;
    _carriedPick = picked;
    // The same question, answered here by a free chat: no agent was sent it,
    // so the job it came with is marked local and no call opened later is told
    // it (round three, review #1, as on the web). The miss branch writes no job
    // of its own, so without this the question went on unmarked.
    if (job != null && cut == q && _free) {
      writeJob(
        job.by,
        asked: job.asked,
        shown: job.shown,
        ranked: job.ranked,
        picked: job.picked,
        local: true,
        at: job.at,
      );
    }
    final label = switch (widget.handoffFrom) {
      'call' => ChatCopy.fromCall,
      'shouq' => ChatCopy.fromShouq,
      'call-center' => ChatCopy.fromCallCenter,
      _ => null,
    };
    if (label != null) {
      final name = picked == null ? null : _nameOf(picked);
      _add(
        ChatText(
          'system',
          '$label: «$q»${name == null ? '' : ChatCopy.fromPicked(name)}',
        ),
      );
    }
    _submit(q);
    // Asked, so it leaves the address: the same question handed over again is
    // then a new one, and his tab tapped again is «already here». Only while
    // his is the page on screen; `go` would close one opened over it.
    final router = GoRouter.maybeOf(context);
    final at = router?.state.uri;
    if (at != null && at.path == '/salem' && at.hasQuery) router!.go('/salem');
  }

  /// The transcript is a REVERSED list — offset 0 is the newest end — so a
  /// reply that arrives is already in view, at the bottom, the way a
  /// messaging app holds its thread. It was a forward list scrolled to
  /// `maxScrollExtent` after every reply, and that number is an estimate in a
  /// lazy list, cancelled by the next reply, and taken before a new row has
  /// grown in: fourteen replies in, the screen showed the third to the sixth
  /// and her newest answer was off screen — the app's half of «she did not
  /// answer», 1 October. Coming back down is now one exact number.
  void _toNewest() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients || _scroll.offset <= 0) return;
      _scroll.animateTo(
        0,
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOut,
      );
    });
  }

  void _send() {
    if (_submit(_input.text)) _input.clear();
  }

  /// A message, typed or tapped (a chip, the handed-over question). [asked]:
  /// the answer a chip was offered under — see [ChatPlaces.context].
  bool _submit(String raw, [ChatContext? asked, bool local = false]) {
    final text = raw.trim();
    if (text.isEmpty || _status != ChatStatus.connected || _typing) {
      return false;
    }
    HapticFeedback.lightImpact();
    // A chip under an answer made here ([asked]) is answered here too, on
    // his agent's socket as well: the list it means — his free call's answer
    // — was never his agent's, and «غيره» or «أرخص» sent down the socket went
    // to an agent that had not seen it (2 December; the web's `submit` since
    // the review of 14 November). Only a typed line goes to the socket.
    if (_free || asked != null || local) {
      _add(ChatText('user', text));
      _beatThenAnswer(text, asked);
      return true;
    }
    _handle?.send(text);
    _add(ChatText('user', text));
    _wait(true);
    return true;
  }

  /// His free call's question, heard on this device: the visitor's own line
  /// here, answered here from our own search — whatever this chat is connected
  /// to, and whether or not a reply is on its way. [_submit] would send it to
  /// his agent when the chat is on its socket (his call is free while the
  /// account is off and the chat still open), which is the voice provider the
  /// free call said its words would not reach; and it refuses while a reply is
  /// awaited, which dropped the question (the web's `own` handover). A
  /// follow-up, not a new question: «الثاني» means what this chat showed —
  /// on a socket, the list his agent showed, which the job holds.
  ///
  /// His call can be put away and another tab opened under it: the answer then
  /// waits for this one to be on screen (the call has asked for it), or it
  /// would be given out of sight and not read aloud.
  void _answerOwn(String question) {
    if (_shown) return _answerHeard(question);
    WidgetsBinding.instance.addPostFrameCallback((_) => _answerHeard(question));
  }

  void _answerHeard(String question) {
    final q = question.trim();
    if (q.isEmpty || !mounted) return;
    if (!_free) {
      final held = readJob();
      if (held != null && held.shown.isNotEmpty) {
        _ctx = ChatContext(
          query: held.asked,
          ranked: held.ranked.isEmpty ? held.shown : held.ranked,
          seen: held.shown,
          shown: held.shown,
        );
        _active = held.picked;
      }
    }
    _add(ChatText('user', q));
    _answerLocally(q);
  }

  /// A searched answer is held [kFreeBeat] behind «يدوّر عن «X»…», so the line
  /// is seen (the owner's choice, 9 December); not under reduced motion, and
  /// not for a message that is not a search.
  void _beatThenAnswer(String text, [ChatContext? asked]) {
    final ctx = asked ?? _ctx;
    final line = sug.workingLine(
      readFollowUp(text, ctx, _active, _areas, screenOf(ctx, getPlace)),
    );
    final still = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (line.isEmpty || still) {
      _answerLocally(text, asked);
      return;
    }
    setState(() => _doing = line);
    _beatTimer = Timer(kFreeBeat, () {
      _beatTimer = null;
      if (!mounted) return;
      setState(() => _doing = null);
      _answerLocally(text, asked);
      _askHandoff();
    });
  }

  /// The draft changed: the suggestions are worked out once it is quiet.
  void _onDraft() {
    _suggestTimer?.cancel();
    final draft = _input.text;
    if (draft.trim().length < 2) {
      if (_suggestions.isNotEmpty) setState(() => _suggestions = const []);
      return;
    }
    _suggestTimer = Timer(const Duration(milliseconds: 120), () {
      if (!mounted) return;
      final next = sug.suggest(
        _input.text,
        _ctx,
        _guide,
        (widget.clock ?? kuwaitClock)(),
      );
      if (next.isEmpty && _suggestions.isEmpty) return;
      setState(() => _suggestions = next);
    });
  }

  List<String> _startersNow() {
    final c = (widget.clock ?? kuwaitClock)();
    if (_startersAt != (c.month, c.hour)) {
      _startersAt = (c.month, c.hour);
      _starters = sug.startersFor(_guide, c);
    }
    return _starters;
  }

  /// The catalogue's areas, for «السالمية» — and «salmiya» — after an
  /// answer.
  static final Map<String, String> _areas = areaIndex(kPlaces);

  /// The free chat's reply: our own search, our own words, no wire — read
  /// against the last answer first (data/salem_followup.dart), so «أرخص»,
  /// «غيره» and «وين بالضبط؟» answer what he just said instead of starting
  /// again, and «هلا», «شكراً» or «مين أنت؟» are answered as what they are
  /// rather than searched for. The order is /search's (`answerOrder`) and the
  /// sentence is the free call's (`answerParts`), so the free paths agree
  /// about the same place. Mirrors SalemChat.tsx's `answerLocally`.
  void _answerLocally(String q, [ChatContext? asked]) {
    final clock = (widget.clock ?? kuwaitClock)();
    final ctx = asked ?? _ctx;
    // The places on screen by name, for «شرق» under souqs and «قريب منه», and
    // what the guide says of all it found, for «عندهم برجر؟».
    final screen = screenOf(ctx, getPlace);
    final intent = readFollowUp(q, ctx, _active, _areas, screen);
    final lines = <ChatLine>[];
    var parts = <SpeechPart>[];
    final opener = intent.opener == null
        ? ''
        : '${_openerText(intent.opener!)} ';

    List<SpeechPart> about(Place p) => placeParts(p, clock.month, clock.hour);
    String said(List<SpeechPart> ps) => ps.map((p) => p.text).join(' ');
    // A line of his own that is not an answer: said, and nothing remembered.
    void say(String text) {
      lines.add(ChatText('agent', text));
      parts = [SpeechPart(text: text)];
    }

    // His sentence for an answer, with the greeting it was asked with.
    void answerLine(List<SpeechPart> spoken, [String intro = '']) =>
        lines.add(ChatText('agent', '$opener$intro${said(spoken)}'));

    // Cards for a list of slugs, and the memory and the chips that go with
    // them.
    void showList(
      String query,
      List<String> slugs,
      List<String> ranked,
      List<String> seen,
      List<SpeechPart> spoken, [
      List<String>? wide,
    ]) {
      final next = ChatContext(
        query: query,
        ranked: ranked,
        seen: seen,
        shown: slugs,
        wide: wide,
      );
      lines.add(
        ChatPlaces(query, slugs, sug.buttonsFor(next, _guide, clock), next),
      );
      _ctx = next;
      // The place picked with the agent before, when this answer has it:
      // «وينه؟» and «كم سعره؟» then mean the one the visitor had already
      // chosen.
      final carried = _carriedPick;
      _carriedPick = null;
      _active = carried != null && ranked.contains(carried) ? carried : null;
      parts = spoken;
      writeJob(
        JobAgent.salemChat,
        asked: query,
        shown: slugs,
        ranked: ranked,
        picked: _active,
        // Marked local: this answer was made here from our own search, and
        // nothing typed to it went to an agent, so no call is told the job.
        local: true,
      );
    }

    // An answer's own sentence, for its first eight places.
    List<SpeechPart> spokenFor(List<String> slugs) {
      final found = [for (final s in slugs) ?getPlace(s)];
      return answerParts(
        found.map((p) => p.nameAr).toList(),
        found,
        month: clock.month,
        hour: clock.hour,
      );
    }

    // A narrowing whose first place is the one already on top would repeat
    // the last reply word for word («بحر» then «أرخص», 15 October), so it
    // says it narrowed and that the first stayed. «أرخصها» only when the
    // refine asked for the cheap end (`readAsks`, the order's own reading).
    // Only when it changed something: «قهوة» then «للعيال» gave back the same
    // four cafés in the same order, and «ضيّقتها لك» said a narrowing had
    // happened that had not. `kept` is what the narrowing left of the answer.
    String sameTopLead(List<String> slugs, List<String> kept) {
      if (ctx == null || ctx.shown.isEmpty || slugs.first != ctx.shown.first) {
        return '';
      }
      final changed =
          kept.length < ctx.ranked.length ||
          slugs.join(',') != ctx.shown.join(',');
      if (!changed) return '';
      final cheap = readAsks(intent.added ?? '').cheap;
      return '${cheap ? ChatCopy.refineSameTopCheap : ChatCopy.refineSameTop} ';
    }

    if (intent.kind == FollowUpKind.social) {
      say(
        _socialLine(intent.act!, intent.opener, (ctx?.shown ?? []).isNotEmpty),
      );
    } else if (intent.kind == FollowUpKind.ask) {
      say(
        '$opener${intent.what == AskWhat.area ? ChatCopy.askArea : ChatCopy.askSubject}',
      );
    } else if (intent.kind == FollowUpKind.count) {
      // The answer on screen, or the whole guide when there is none. Said,
      // and nothing remembered changes.
      if (ctx != null && ctx.shown.isNotEmpty && !intent.all) {
        final seen = ctx.seen.length < ctx.ranked.length
            ? toArabicDigits(ctx.seen.length)
            : null;
        say(
          '$opener${ChatCopy.count(countAr(ctx.ranked.length, kPlacesCount), ctx.query, seen)}',
        );
      } else {
        say(
          '$opener${ChatCopy.countAll(countAr(openPlaces.length, kPlacesCount))}',
        );
      }
    } else if (ctx != null && intent.kind == FollowUpKind.beyond) {
      final at = intent.at!;
      final ordinal = at <= ChatCopy.ordinals.length
          ? ChatCopy.ordinals[at - 1]
          : ChatCopy.ordinalNumber(toArabicDigits(at));
      say(
        '$opener${ChatCopy.beyond(ordinal, countAr(ctx.shown.length, kPlacesCount), nextPlaces(ctx).isNotEmpty)}',
      );
    } else if (ctx != null && intent.kind == FollowUpKind.reject) {
      // A «no» to the answer: it stays, and he asks what instead.
      say(
        '$opener${ChatCopy.reject(one: ctx.shown.length == 1, more: nextPlaces(ctx).isNotEmpty)}',
      );
    } else if (ctx != null && intent.kind == FollowUpKind.more) {
      final slugs = nextPlaces(ctx);
      if (slugs.isEmpty) {
        say('$opener${ChatCopy.moreNone}');
      } else {
        final spoken = about(getPlace(slugs.first)!);
        answerLine(spoken, '${ChatCopy.moreIntro} ');
        showList(
          ctx.query,
          slugs,
          ctx.ranked,
          [...ctx.seen, ...slugs],
          spoken,
          ctx.wide,
        );
      }
    } else if (intent.kind == FollowUpKind.pick ||
        intent.kind == FollowUpKind.where) {
      final place = getPlace(intent.slug!)!;
      _active = place.slug;
      pickInJob(JobAgent.salemChat, place.slug, place.nameAr, local: _free);
      if (intent.kind == FollowUpKind.pick) {
        // «كم سعره؟» — the guide holds a band, not a price, and says so
        // instead of the place's try-line (14 October).
        parts = intent.price
            ? [
                SpeechPart(
                  text: ChatCopy.priceNote(
                    place.nameAr,
                    place.priceLevel < kPriceLabel.length
                        ? kPriceLabel[place.priceLevel]
                        : '',
                  ),
                ),
              ]
            : intent.asked != null
            ? [SpeechPart(text: ChatCopy.factNote(place.nameAr, intent.asked))]
            : intent.facts
            ? [SpeechPart(text: ChatCopy.factNote(place.nameAr))]
            : about(place);
        answerLine(parts);
        lines.add(ChatPlace(place.slug));
      } else {
        parts = [SpeechPart(text: whereLine(place))];
        lines.add(
          ChatText('agent', '$opener${parts.first.text} ${ChatCopy.where}'),
        );
        lines.add(ChatWhere(place.slug));
      }
    } else if (ctx != null &&
        intent.kind == FollowUpKind.refine &&
        intent.area != null) {
      // The last answer, in that area — its own places, in its own order.
      // From the list before any area cut, so a second area replaces the
      // first.
      final area = intent.area!;
      final pool = ctx.wide ?? ctx.ranked;
      final there = [
        for (final s in pool)
          if (getPlace(s)?.areaAr == area) s,
      ];
      if (there.isEmpty) {
        say('$opener${ChatCopy.areaNone(area)}');
      } else {
        final slugs = there.take(8).toList();
        final spoken = spokenFor(slugs);
        answerLine(spoken, sameTopLead(slugs, there));
        showList(intent.query!, slugs, there, slugs, spoken, pool);
      }
    } else if (ctx != null && intent.kind == FollowUpKind.refine) {
      // Narrowed, and kept to what the last answer found: «قهوة» then «أرخص»
      // is cheaper coffee, not everything cheap.
      final hits = placeHits(intent.query!, searchIndex, kPlaces, clock);
      final within = withinAnswer([
        for (final h in hits)
          if (getPlace(h.doc.id.substring(6)) != null) h.doc.id.substring(6),
      ], ctx);
      if (within.isEmpty) {
        // Nothing fits both — say so, and leave the last answer where it is
        // rather than replacing it with the dead end.
        say('$opener${ChatCopy.refineNone}');
      } else {
        // What fits the narrowing goes first, and the lead is said only for
        // a first place that fits it (`fitFirst`, the web's glue).
        final tokensOf = {
          for (final h in hits) h.doc.id.substring(6): h.tokens,
        };
        final fit = fitFirst(within.take(8).toList(), intent.added!, (s) {
          final p = getPlace(s)!;
          return (
            priceLevel: p.priceLevel,
            setting: p.setting,
            tokens: tokensOf[s] ?? const <String>[],
          );
        }, intent.query);
        final slugs = fit.slugs;
        final spoken = spokenFor(slugs);
        answerLine(spoken, fit.fits ? sameTopLead(slugs, within) : '');
        showList(intent.query!, slugs, within, slugs, spoken, ctx.wide);
      }
    } else {
      final query = intent.query ?? q;
      final ranked = chatRanked(query, searchIndex, kPlaces, clock);
      if (ranked.isEmpty) {
        // A part of Kuwait with nothing in it says so by name; anything else
        // is a word that matched nothing. The answer on screen stays — a miss
        // used to wipe the memory, so the «غيره» typed next asked «عن شنو؟»
        // while the chip under that answer still worked (14 October).
        final where = elsewhereNamed(query, searchIndex);
        final kept = ctx != null && ctx.shown.isNotEmpty;
        final fix = where == null ? sug.meant(q, ctx, _guide, clock) : null;
        if (fix != null) {
          // «ما لقيت «X». قصدك:» and one button that sends the correction.
          final text = '$opener${fix.line}';
          lines.add(
            ChatText(
              'agent',
              text,
              offer: (label: fix.word, send: fix.fixed),
              context: ctx,
              local: true,
            ),
          );
          parts = [SpeechPart(text: text)];
        } else {
          say(
            '$opener${where != null
                ? ChatCopy.elsewhere(where)
                : kept
                ? ChatCopy.freeEmptyKept
                : ChatCopy.freeEmpty}',
          );
        }
      } else {
        final slugs = ranked.take(8).toList();
        final spoken = spokenFor(slugs);
        answerLine(spoken);
        showList(query, slugs, ranked, slugs, spoken);
      }
    }
    if (!mounted) return;
    setState(() {
      _replyStart = lines.first;
      if (lines.first is ChatText) _liveLine = lines.first;
      _entries.addAll(lines);
    });
    _keep();
    _revealReply();
    _readAloud(parts);
  }

  @override
  void dispose() {
    // Leaving the chat should not leave him talking.
    if (_app?.salemReadAloud ?? false) _voice?.stop();
    _offAsk?.call();
    _waitTimer?.cancel();
    _beatTimer?.cancel();
    _suggestTimer?.cancel();
    _retryTimer?.cancel();
    _handle?.close();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  String get _statusText => _awaitingConsent
      ? AiPrivacyCopy.waiting
      : switch (_status) {
          ChatStatus.connecting => ChatCopy.connecting,
          ChatStatus.connected =>
            _free ? ChatCopy.freeStatus : ChatCopy.connected,
          ChatStatus.disconnected => ChatCopy.disconnected,
          ChatStatus.error =>
            _offline
                ? ChatCopy.offline
                : _unavailable
                ? ChatCopy.unavailableStatus
                : ChatCopy.failed,
        };

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: WainColors.sand100,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, box) {
            // The keyboard opening shrinks the transcript from below, so the
            // newest message — the one being answered — slid under the input.
            // It follows the keyboard up, the way a messaging app does.
            if (box.maxHeight < _room) _toNewest();
            _room = box.maxHeight;
            return _page(context, box.maxWidth);
          },
        ),
      ),
    );
  }

  /// A tablet's chat is a column in the middle, as the site's is: a bubble at
  /// each edge of a wide screen is not one conversation.
  static const double _column = 720;

  Widget _page(BuildContext context, double width) {
    final connected = _status == ChatStatus.connected;
    _startersRow = _startersFor(connected);
    final over =
        _status == ChatStatus.disconnected || _status == ChatStatus.error;
    Widget column(Widget child) => Center(
      heightFactor: 1,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: _column + 24),
        child: child,
      ),
    );
    return Column(
      children: [
        DecoratedBox(
          decoration: const BoxDecoration(
            color: WainColors.sand50,
            border: Border(bottom: BorderSide(color: WainColors.line)),
          ),
          child: column(_header(context, connected)),
        ),
        Expanded(
          child: ListView.builder(
            key: _listKey,
            controller: _scroll,
            reverse: true,
            padding: EdgeInsets.symmetric(
              horizontal: math.max(12, (width - _column) / 2),
              vertical: 12,
            ),
            itemCount: _entries.length + _tail,
            findChildIndexCallback: _rowOf,
            // Reversed: row 0 is the newest — the typing bubble while
            // he writes, otherwise his latest line.
            itemBuilder: (_, row) {
              final i = _entries.length + _tail - 1 - row;
              if (i == _entries.length) {
                return _typing
                    ? _TypingBubble(doing: _doing)
                    : _startersBlock(connected);
              }
              final line = _entries[i];
              final child = _line(line, i, connected);
              return identical(line, _replyStart)
                  ? KeyedSubtree(key: _replyKey, child: child)
                  : child;
            },
          ),
        ),
        DecoratedBox(
          decoration: const BoxDecoration(
            color: WainColors.sand50,
            border: Border(top: BorderSide(color: WainColors.line)),
          ),
          child: column(
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_awaitingConsent)
                  _ConsentPanel(onAgree: _agree)
                else if (over && _unavailable && !_retryReady)
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      ChatCopy.unavailable,
                      key: const ValueKey('chat-unavailable'),
                      textAlign: TextAlign.center,
                      style: wainText(WainText.base, color: WainColors.ink700),
                    ),
                  )
                else if (over)
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: FilledButton(
                      key: const ValueKey('chat-reconnect'),
                      onPressed: _connect,
                      style: primaryButton().copyWith(
                        minimumSize: const WidgetStatePropertyAll(
                          Size(220, 48),
                        ),
                      ),
                      child: Text(
                        _unavailable ? ChatCopy.retryLater : ChatCopy.reconnect,
                      ),
                    ),
                  )
                else ...[
                  // The web says this over its box too (WAIN_AI_RECORDING): the
                  // agreement was given once, the reminder is read every time.
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                    // The free chat sends nothing anywhere, so it says that;
                    // a recording notice over it would be untrue.
                    child: Text(
                      _free ? ChatCopy.freeNotice : AiPrivacyCopy.chatNotice,
                      key: ValueKey(
                        _free ? 'chat-free-notice' : 'chat-recording-notice',
                      ),
                      style: wainText(WainText.xs, color: WainColors.ink600),
                    ),
                  ),
                  ValueListenableBuilder<TextEditingValue>(
                    valueListenable: _input,
                    builder: (_, draft, _) => _foot(draft, connected),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _header(BuildContext context, bool connected) => Padding(
    padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
    child: Row(
      children: [
        // A tab has nothing under it to pop: back is the first tab, as it was
        // left, with the page he was opened from on it.
        BackFab(onBack: () => leaveTab(context)),
        const SizedBox(width: 8),
        const CircleAvatar(
          radius: 20,
          backgroundImage: AssetImage('assets/img/salem-face.jpg'),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // A heading, as the web's name is (app-salem#3).
              Semantics(
                header: true,
                child: Text(
                  kSalemName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: wainText(
                    WainText.base,
                    weight: FontWeight.w700,
                    color: WainColors.ink900,
                  ),
                ),
              ),
              Semantics(
                liveRegion: true,
                child: Text(
                  _statusText,
                  key: const ValueKey('chat-status'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: wainText(
                    WainText.xs,
                    color: _status == ChatStatus.error
                        ? WainColors.coral600
                        : WainColors.ink500,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        // His voice, on request: off until pressed, and remembered (AppState,
        // `wain-salem-read`).
        _ReadAloudToggle(
          on: context.watch<AppState>().salemReadAloud,
          onTap: _toggleReadAloud,
        ),
        const SizedBox(width: 8),
        // His call, placed from here (7 October, as her call; his since
        // 14 October): it was a way to /find, a screen and a second tap.
        const _CallSalemButton(),
      ],
    ),
  );

  /// The foot: the starters or the suggestions, then the box and send.
  Widget _foot(TextEditingValue draft, bool connected) {
    // Under 360 tall the transcript keeps its room: no suggestion row and a
    // two-line box (the owner, 9 December).
    final short = _room < 360;
    // An empty box has nothing to send, and says so.
    final ready = connected && !_typing && draft.text.trim().isNotEmpty;
    final suggestions = short || draft.text.trim().length < 2
        ? const <sug.Suggestion>[]
        : _suggestions;
    Widget row(String key, List<(String, String)> items) => Padding(
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 0),
      child: SizedBox(
        height: 48,
        // Every chip is built (at most three): a lazy list would leave the
        // ones past the edge unbuilt.
        child: SingleChildScrollView(
          key: ValueKey(key),
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              Center(
                child: Text(
                  ChatCopy.starterLabel,
                  style: wainText(WainText.xs, color: WainColors.ink600),
                ),
              ),
              for (final (label, send) in items)
                Padding(
                  padding: const EdgeInsetsDirectional.only(start: 8),
                  child: Center(
                    child: _SuggestChip(
                      key: ValueKey('$key-$label'),
                      label: label,
                      onPressed: connected && !_typing
                          ? () {
                              if (_submit(send)) _input.clear();
                            }
                          : null,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        // One slot, always there: a row that comes and goes must not shift
        // the box in the tree, or the box is rebuilt and loses its focus —
        // the keyboard dropped after the first message took the starters away.
        if (suggestions.isNotEmpty)
          // Inside the box's tap region, so a tap on a suggestion keeps the
          // keyboard where it is until the answer is drawn.
          TextFieldTapRegion(
            child: row('chat-suggest', [
              for (final x in suggestions) (x.label, x.send),
            ]),
          )
        else
          const SizedBox.shrink(),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: TextField(
                  onTapOutside: _dismissKeyboard,
                  key: const ValueKey('chat-input'),
                  controller: _input,
                  enabled: connected,
                  // It grows to three lines, two on a short screen,
                  // then scrolls inside itself (T2). The keyboard's
                  // key still sends: a typed line break is not part
                  // of a question.
                  minLines: 1,
                  // One at 300 or less, as the web's `fit`.
                  maxLines: _room <= 300 ? 1 : (short ? 2 : 3),
                  keyboardType: TextInputType.text,
                  // The key sends and keeps the keyboard up, as the
                  // site's box does (15 October): the platform's own
                  // submit would unfocus the box.
                  textInputAction: TextInputAction.send,
                  onEditingComplete: () {},
                  onSubmitted: (_) => _send(),
                  style: wainText(WainText.base, color: WainColors.ink900),
                  decoration: InputDecoration(
                    hintText: ChatCopy.placeholder,
                    enabledBorder: _box(WainColors.lineControl),
                    disabledBorder: _box(WainColors.lineControl),
                    focusedBorder: _box(WainColors.ink900, 2),
                    suffixIcon: draft.text.isEmpty
                        ? null
                        : IconButton(
                            key: const ValueKey('chat-clear'),
                            tooltip: ChatCopy.clear,
                            onPressed: _input.clear,
                            icon: WainSvg.icon(
                              'close',
                              size: 18,
                              color: WainColors.ink600,
                            ),
                          ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              // Inside the box's tap region, so a tap on send is not a
              // tap outside it: the keyboard stays up (app-salem#5).
              TextFieldTapRegion(
                child: IconButton.filled(
                  key: const ValueKey('chat-send'),
                  tooltip: ChatCopy.send,
                  onPressed: ready ? _send : null,
                  style: IconButton.styleFrom(
                    backgroundColor: WainColors.ink900,
                    disabledBackgroundColor: _sendFaded,
                    minimumSize: const Size(48, 48),
                  ),
                  icon: WainSvg.icon('send', size: 20, color: Colors.white),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// How long «يدوّر عن…» shows before a free answer replaces it (the owner,
/// 9 December; the web's `BEAT_MS`).
const Duration kFreeBeat = Duration(milliseconds: 400);

/// The box is as round as the button beside it.
OutlineInputBorder _box(Color color, [double width = 1]) => OutlineInputBorder(
  borderRadius: BorderRadius.circular(24),
  borderSide: BorderSide(color: color, width: width),
);

/// The send button with nothing to send: the web's 40% of black, mixed with the
/// cream it stands on rather than left see-through.
final Color _sendFaded = Color.alphaBlend(
  WainColors.ink900.withValues(alpha: 0.4),
  WainColors.sand50,
);

/// A chip in the foot, under an answer, or under his miss line.
class _SuggestChip extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  const _SuggestChip({super.key, required this.label, this.onPressed});

  @override
  Widget build(BuildContext context) => ActionChip(
    label: Text(
      label,
      style: wainText(
        WainText.sm,
        weight: FontWeight.w600,
        color: WainColors.ink900,
      ),
    ),
    backgroundColor: Colors.white,
    disabledColor: Colors.white,
    side: const BorderSide(color: WainColors.lineControl),
    shape: const StadiumBorder(),
    materialTapTargetSize: MaterialTapTargetSize.padded,
    onPressed: onPressed,
  );
}

/// The greeting answered in front of an answer: «وعليكم السلام!».
String _openerText(SocialAct greeting) => switch (greeting) {
  SocialAct.salam => ChatCopy.openerSalam,
  SocialAct.morning => ChatCopy.openerMorning,
  SocialAct.evening => ChatCopy.openerEvening,
  _ => ChatCopy.openerGreet,
};

/// What he says to a message that is not about places (the web's
/// `socialLine`). [remembers]: there is an answer on screen for «تمام» to
/// point back at.
String _socialLine(SocialAct act, SocialAct? opener, bool remembers) {
  final open = opener == null ? '' : '${_openerText(opener)} ';
  return switch (act) {
    SocialAct.salam ||
    SocialAct.greet ||
    SocialAct.morning ||
    SocialAct.evening => '${_openerText(act)} ${ChatCopy.askTail}',
    SocialAct.how => '$open${ChatCopy.socialHow} ${ChatCopy.askTail}',
    SocialAct.ok => remembers ? ChatCopy.socialOk : ChatCopy.socialOkFresh,
    SocialAct.thanks => '$open${ChatCopy.socialThanks}',
    SocialAct.afia => '$open${ChatCopy.socialAfia}',
    SocialAct.who => '$open${ChatCopy.socialWho}',
    SocialAct.notShouq => '$open${ChatCopy.socialNotShouq}',
    SocialAct.help => '$open${ChatCopy.socialHelp}',
    SocialAct.bye => '$open${ChatCopy.socialBye}',
    SocialAct.no => '$open${ChatCopy.socialNo}',
    SocialAct.care => ChatCopy.socialCare,
  };
}

extension on _SalemScreenState {
  /// One transcript line, drawn.
  Widget _line(ChatLine line, int i, bool connected) {
    switch (line) {
      case ChatText t:
        final bubble = _Bubble(t, live: identical(t, _liveLine));
        final offer = t.offer;
        if (offer == null) return bubble;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            bubble,
            Padding(
              // Under his words, not under his face.
              padding: const EdgeInsetsDirectional.only(start: _faceRoom),
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                child: _SuggestChip(
                  key: ValueKey('chat-meant-${offer.label}'),
                  label: offer.label,
                  onPressed: connected && !_typing
                      ? () => _submit(offer.send, t.context, t.local)
                      : null,
                ),
              ),
            ),
          ],
        );
      case ChatPlaces p:
        final places = [for (final s in p.slugs) ?getPlace(s)];
        // The chips belong to the newest answer only: under an older one they
        // would narrow something that is no longer the subject.
        final latest = !_entries.skip(i + 1).any((x) => x is ChatPlaces);
        return _PlacesResult(
          key: ObjectKey(line),
          line: p,
          places: places,
          query: p.query,
          chips: latest && !_typing && connected ? p.chips : null,
          onChip: (c) => _submit(c, p.context),
          onActive: latest
              ? (slug) {
                  _active = slug;
                  final picked = getPlace(slug);
                  if (picked != null) {
                    pickInJob(
                      JobAgent.salemChat,
                      slug,
                      picked.nameAr,
                      local: _free,
                    );
                  }
                }
              : null,
        );
      case ChatPlace p:
        final place = getPlace(p.slug);
        if (place == null) return const SizedBox.shrink();
        return _PickedPlace(key: ObjectKey(line), place: place);
      case ChatWhere w:
        final place = getPlace(w.slug);
        if (place == null) return const SizedBox.shrink();
        return _Where(key: ObjectKey(line), place: place);
    }
  }
}

/// «اقرا لي الردود» — his replies read aloud in his voice.
class _ReadAloudToggle extends StatelessWidget {
  final bool on;
  final VoidCallback onTap;
  const _ReadAloudToggle({required this.on, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      toggled: on,
      label: ChatCopy.readAloud,
      excludeSemantics: true,
      // The wrapper excludes the button's own semantics, so the action has to
      // come from here: a screen reader's double tap reached a node that did
      // nothing (app-salem#2).
      onTap: onTap,
      child: IconButton(
        key: const ValueKey('chat-read-aloud'),
        onPressed: onTap,
        style: IconButton.styleFrom(
          backgroundColor: on ? WainColors.ink900 : WainColors.sand200,
          minimumSize: const Size(48, 48),
        ),
        icon: WainSvg.icon(
          on ? 'speaker' : 'speakeroff',
          size: 20,
          color: on ? Colors.white : WainColors.ink900,
        ),
      ),
    );
  }
}

/// «كلّم سالم» — his call, placed from his header with the same tap as every
/// call button ([placeCall]), on his agent: a free call with his name when he
/// has none. The words go before the name does: under 400 wide the header holds
/// the back button, his face, his name and two controls, so the button is its
/// icon (and its label is still read). Green whether or not he is on the line,
/// as her button is (call_button.dart): a red handset says «hang up», and this
/// never does. While his call is up it wears the same ring hers does.
class _CallSalemButton extends StatelessWidget {
  const _CallSalemButton();

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 400;
    final icon = WainSvg.icon('call', size: 16, color: Colors.white);
    final call = context.watch<CallController>();
    final live = call.active && call.persona == CallPersona.salem;
    void place() => placeCall(context, persona: CallPersona.salem);
    return Semantics(
      button: true,
      label: ChatCopy.callSalem,
      expanded: live && call.sheetOpen,
      excludeSemantics: true,
      // The action the wrapper's exclusion would otherwise take away
      // (app-salem#2): the same closure the button runs.
      onTap: place,
      child: FilledButton(
        key: const ValueKey('chat-call-salem'),
        onPressed: place,
        style: FilledButton.styleFrom(
          backgroundColor: WainColors.palm600,
          foregroundColor: Colors.white,
          minimumSize: const Size(48, 48),
          padding: EdgeInsets.symmetric(horizontal: wide ? 14 : 0),
          shape: const StadiumBorder(),
          side: live
              ? const BorderSide(
                  color: WainColors.palm500,
                  width: 4,
                  strokeAlign: BorderSide.strokeAlignOutside,
                )
              : null,
        ),
        child: wide
            ? Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  icon,
                  const SizedBox(width: 6),
                  Text(
                    ChatCopy.callSalem,
                    style: wainText(
                      WainText.sm,
                      weight: FontWeight.w600,
                      color: Colors.white,
                    ),
                  ),
                ],
              )
            : icon,
      ),
    );
  }
}

/// The consent question, drawn where the input box will be: the same words
/// as the sheet before a call (`AiPrivacyCopy`), agreed to once for both.
class _ConsentPanel extends StatelessWidget {
  final VoidCallback onAgree;
  const _ConsentPanel({required this.onAgree});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            AiPrivacyCopy.consentBody,
            key: const ValueKey('chat-consent-body'),
            style: wainText(WainText.sm, color: WainColors.ink700, height: 1.7),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => context.push('/privacy'),
              style: TextButton.styleFrom(
                minimumSize: const Size(48, 48),
                padding: const EdgeInsets.symmetric(horizontal: 4),
              ),
              child: Text(AiPrivacyCopy.details, style: linkText(WainText.sm)),
            ),
          ),
          FilledButton(
            key: const ValueKey('chat-consent-agree'),
            onPressed: onAgree,
            style: primaryButton(),
            child: const Text(AiPrivacyCopy.agree),
          ),
        ],
      ),
    );
  }
}

/// His face beside a reply, at the foot of the bubble where the tail is, so a
/// reply reads as said by someone and not as a note from the page (`ReplyFace`).
const double _face = 28;
const double _faceRoom = _face + 8;

class _ReplyFace extends StatelessWidget {
  const _ReplyFace();

  @override
  Widget build(BuildContext context) => const Padding(
    padding: EdgeInsetsDirectional.only(end: _faceRoom - _face),
    child: CircleAvatar(
      radius: _face / 2,
      backgroundImage: AssetImage('assets/img/salem-face.jpg'),
    ),
  );
}

/// How wide a bubble may grow: 80% of a phone, and on a tablet a line of text
/// an eye can come back from.
double _bubbleWidth(BuildContext context) =>
    math.min(MediaQuery.sizeOf(context).width * 0.8, 520);

/// A line from the page itself — where a question came from, a new
/// conversation, a miss — between the two of them and in neither one's colour.
class _Note extends StatelessWidget {
  final String text;
  final bool live;
  const _Note(this.text, {this.live = false});

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Center(
      child: Container(
        constraints: BoxConstraints(maxWidth: _bubbleWidth(context)),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: WainColors.sun100,
          borderRadius: BorderRadius.circular(WainRadius.s2xl),
        ),
        child: Semantics(
          liveRegion: live,
          child: Text(
            text,
            textAlign: TextAlign.center,
            style: wainText(WainText.xs, color: WainColors.ink700),
          ),
        ),
      ),
    ),
  );
}

class _Bubble extends StatelessWidget {
  final ChatText entry;

  /// The newest reply, which a screen reader is told about once (app-salem#3,
  /// as the web's transcript is a polite live region).
  final bool live;
  const _Bubble(this.entry, {this.live = false});

  @override
  Widget build(BuildContext context) {
    if (entry.role == 'system') return _Note(entry.text, live: live);
    final mine = entry.role == 'user';
    final play = !entry.seen;
    entry.seen = true;
    return BubbleIn(
      play: play,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        // The visitor's words at the end and his at the start, as the site has
        // them. They were the other way round here until 23 December.
        child: Row(
          mainAxisAlignment: mine
              ? MainAxisAlignment.end
              : MainAxisAlignment.start,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            if (!mine) const _ReplyFace(),
            Flexible(
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
                constraints: BoxConstraints(maxWidth: _bubbleWidth(context)),
                decoration: BoxDecoration(
                  color: mine ? WainColors.sun300 : Colors.white,
                  borderRadius: _bubbleRadius(mine: mine),
                  border: mine ? null : Border.all(color: WainColors.line),
                ),
                child: Semantics(
                  liveRegion: live,
                  child: Text(
                    entry.text,
                    style: wainText(
                      WainText.base,
                      color: WainColors.ink900,
                      height: 1.6,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The corner nearest the speaker is the tail, so the dots and the reply
/// that replaces them read as the same bubble.
BorderRadiusDirectional _bubbleRadius({required bool mine}) {
  const r = Radius.circular(WainRadius.s2xl);
  const tail = Radius.circular(6);
  return BorderRadiusDirectional.only(
    topStart: r,
    topEnd: r,
    bottomStart: mine ? r : tail,
    bottomEnd: mine ? tail : r,
  );
}

/// His bubble while he is writing — the height of one line of his reply,
/// on his side, so the reply lands where the dots were.
class _TypingBubble extends StatelessWidget {
  /// What he is looking for, «يدوّر عن «X»…» (T3), shown in place of the
  /// dots; null for the plain «يكتب…».
  final String? doing;
  const _TypingBubble({this.doing});

  @override
  Widget build(BuildContext context) {
    return BubbleIn(
      play: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            const _ReplyFace(),
            Flexible(
              child: Container(
                key: const ValueKey('chat-typing'),
                height: 44,
                constraints: BoxConstraints(maxWidth: _bubbleWidth(context)),
                padding: const EdgeInsets.symmetric(horizontal: 18),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: _bubbleRadius(mine: false),
                  border: Border.all(color: WainColors.line),
                ),
                child: Center(
                  widthFactor: 1,
                  child: doing == null
                      ? const TypingDots(label: ChatCopy.typing)
                      : Text(
                          doing!,
                          key: const ValueKey('chat-doing'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: wainText(
                            WainText.sm,
                            color: WainColors.ink700,
                          ),
                        ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One answer's places: the cards in a rail, a map of their own, a way to the
/// same answer as a full search, the share panel, and — under the newest
/// answer — the replies that would change it. The pin, the card and the
/// panel's «أي مكان؟» point at one place together, as on /search. Its own
/// state, so one turn's selection cannot leak into another's; a map per
/// reply rather than one for the chat, as on the web — each answer keeps its
/// own places where they are.
class _PlacesResult extends StatefulWidget {
  /// The answer's own line, which keeps the place the visitor picked.
  final ChatPlaces line;
  final List<Place> places;
  final String query;
  final List<String>? chips;
  final ValueChanged<String> onChip;
  final ValueChanged<String>? onActive;
  const _PlacesResult({
    super.key,
    required this.line,
    required this.places,
    required this.query,
    required this.chips,
    required this.onChip,
    required this.onActive,
  });

  @override
  State<_PlacesResult> createState() => _PlacesResultState();
}

class _PlacesResultState extends State<_PlacesResult> {
  String? _slug;
  final _rail = ScrollController();

  double get _cardWidth => _cardRoom(context, 168);

  @override
  void initState() {
    super.initState();
    // Starts from the pick the visitor made on this answer, so a block rebuilt
    // by a later message keeps it (app-salem#1).
    _slug = widget.line.picked;
  }

  void _choose(String? slug) {
    setState(() => _slug = slug);
    widget.line.picked = slug;
    if (slug == null) return;
    widget.onActive?.call(slug);
    // Bring its card into the rail's view — the rail scrolls sideways, and a
    // pin pressed for the seventh place pointed at a card off the screen.
    final i = widget.places.indexWhere((p) => p.slug == slug);
    if (i < 0 || !_rail.hasClients) return;
    final pos = _rail.position;
    final start = i * (_cardWidth + 8);
    final end = start + _cardWidth;
    final target = start < pos.pixels
        ? start
        : end > pos.pixels + pos.viewportDimension
        ? end - pos.viewportDimension
        : pos.pixels;
    _rail.animateTo(
      target.clamp(0.0, pos.maxScrollExtent),
      duration: const Duration(milliseconds: 200),
      curve: Curves.easeOut,
    );
  }

  @override
  void dispose() {
    _rail.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final places = widget.places;
    if (places.isEmpty) {
      return _Note('${ChatCopy.noResults} «${widget.query}»');
    }
    final active = places.any((p) => p.slug == _slug) ? _slug : null;
    final target = places.firstWhere(
      (p) => p.slug == active,
      orElse: () => places.first,
    );
    final chips = widget.chips;
    return Padding(
      key: const ValueKey('chat-places'),
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            // The card's own extent, the ring's 2px above and below, and the
            // rail's padding.
            height: placeCardExtent(context) + 4 + 8,
            child: ListView.separated(
              key: const ValueKey('chat-rail'),
              controller: _rail,
              scrollDirection: Axis.horizontal,
              // Past the page's gutter to the screen's own edge, which is what
              // says there are more.
              clipBehavior: Clip.none,
              padding: const EdgeInsets.symmetric(vertical: 4),
              itemCount: places.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, i) {
                final p = places[i];
                return Listener(
                  // A finger landing on a card points at it, as a pointer
                  // entering one does on the web; the tap still opens it.
                  onPointerDown: (_) => _choose(p.slug),
                  child: AnimatedContainer(
                    key: ValueKey('chat-card-${p.slug}'),
                    duration: const Duration(milliseconds: 150),
                    width: _cardWidth,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(WainRadius.s3xl + 2),
                      border: Border.all(
                        // Black, as the chosen one is on the map's own row: a
                        // sun ring is hardly there on this ground.
                        color: p.slug == active
                            ? WainColors.ink900
                            : WainColors.ink900.withValues(alpha: 0),
                        width: 2,
                      ),
                    ),
                    child: PlaceCard(place: p),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 8),
          Panel(
            radius: WainRadius.s3xl,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Still until «حرّك الخريطة», like every map in the app: in a
                // scrolling transcript a live map would take the drag.
                WainMap(
                  key: const ValueKey('chat-map'),
                  places: places,
                  activeSlug: active,
                  onActive: _choose,
                  onOpen: (p) => context.push('/places/${p.slug}'),
                  // 230, not 200: the site's chat map went from a ~175px strip
                  // to 1.6:1 on 7 October.
                  height: 230,
                ),
                const SizedBox(height: 12),
                OutlinedButton(
                  key: const ValueKey('chat-see-all'),
                  onPressed: () => context.go(
                    '/search?q=${Uri.encodeQueryComponent(widget.query)}',
                  ),
                  style: secondaryButton(),
                  child: const Text(ChatCopy.seeAll),
                ),
              ],
            ),
          ),
          ShareHangout(
            place: target,
            // Five at most, as /search's panel and the web's SalemChat: a
            // longer row of times-by-place does not fit a phone.
            choices: places.length > 1
                ? places.take(kChoiceMax).toList()
                : null,
            onChoose: _choose,
          ),
          if (chips != null && chips.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(
              key: const ValueKey('chat-followups'),
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  ChatCopy.followLabel,
                  style: wainText(WainText.xs, color: WainColors.ink600),
                ),
                for (final c in chips)
                  _SuggestChip(
                    key: ValueKey('chat-chip-$c'),
                    label: c,
                    onPressed: () => widget.onChip(c),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// How wide a card of [width] is in the phone's text size: as wide as its words
/// need, short of the next card's edge, which says there are more.
double _cardRoom(BuildContext context, double width) => math.min(
  MediaQuery.textScalerOf(context).scale(width),
  math.max(width, MediaQuery.sizeOf(context).width - 72),
);

/// One place — picked from the answer («الثاني») or opened by the agent: its
/// card, and the share panel for it.
class _PickedPlace extends StatelessWidget {
  final Place place;
  const _PickedPlace({super.key, required this.place});

  @override
  Widget build(BuildContext context) {
    return Padding(
      key: const ValueKey('chat-picked'),
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: _cardRoom(context, 192),
            height: placeCardExtent(context),
            child: PlaceCard(place: place),
          ),
          ShareHangout(place: place),
        ],
      ),
    );
  }
}

/// «وين بالضبط؟» — one place, on the map, with the way there.
class _Where extends StatelessWidget {
  final Place place;
  const _Where({super.key, required this.place});

  @override
  Widget build(BuildContext context) {
    return Padding(
      key: const ValueKey('chat-where'),
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Panel(
        radius: WainRadius.s3xl,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            WainMap(
              places: [place],
              about: place.slug,
              activeSlug: place.slug,
              height: 200,
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                // No way there, for one that has closed.
                if (place.closed == null)
                  FilledButton.icon(
                    key: const ValueKey('chat-directions'),
                    onPressed: () {
                      HapticFeedback.selectionClick();
                      openDirections(place);
                    },
                    style: primaryButton(),
                    icon: WainSvg.icon('open', size: 16, color: Colors.white),
                    label: const Text(ChatCopy.directions),
                  ),
                OutlinedButton(
                  key: const ValueKey('chat-open-place'),
                  onPressed: () => context.push('/places/${place.slug}'),
                  style: secondaryButton(),
                  child: const Text(ChatCopy.openPlace),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// A tap anywhere outside a text field puts the keyboard away, as on every
/// native app; Flutter's default on a phone is to leave it up.
void _dismissKeyboard(PointerDownEvent _) =>
    FocusManager.instance.primaryFocus?.unfocus();
