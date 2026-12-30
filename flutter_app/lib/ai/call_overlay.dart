/// The call sheet — full screen, like a phone's own call screen. It lives
/// above the router, not inside a page, because `open_place` is a route change
/// and a call the page owned would be killed by its own tool.
///
/// Honesty is the design: «يرن…» while dialling, «متصل» only once the session
/// really opened, the face pulses only while the agent is speaking, the
/// stopwatch sits OUTSIDE the announced region (a screen reader re-read it
/// every second — and until 11 November it was inside it after all, see the
/// region below), and because the sheet covers the page she just drove, it
/// says in words what she did there. It also covers the page for a screen
/// reader: `BlockSemantics`, or TalkBack walked the page under a sheet that
/// was drawn over it (14 October).
library;

import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:provider/provider.dart';

import '../theme/app_theme.dart';
import '../theme/colors.dart';
import '../widgets/layout.dart';
import '../widgets/svg.dart';
import 'call_controller.dart';
import 'config.dart';

String _clock(Duration d) {
  String two(int n) => n.toString().padLeft(2, '0');
  const digits = '٠١٢٣٤٥٦٧٨٩';
  final s = '${two(d.inMinutes)}:${two(d.inSeconds % 60)}';
  return s
      .split('')
      .map((c) => int.tryParse(c) == null ? c : digits[int.parse(c)])
      .join();
}

class CallOverlay extends StatelessWidget {
  const CallOverlay({super.key});

  @override
  Widget build(BuildContext context) {
    final call = context.watch<CallController>();
    if (!call.sheetOpen) return const SizedBox.shrink();
    return Positioned.fill(
      child: BlockSemantics(child: _Sheet(call: call)),
    );
  }
}

class _Sheet extends StatelessWidget {
  final CallController call;
  const _Sheet({required this.call});

  /// Her sentences, or his: name, greeting, status and failures.
  CallPersonaCopy get copy => call.persona.copy;

  String get _phaseWord => switch (call.phase) {
    CallPhase.ringing => CallCopy.ringing,
    CallPhase.live => CallCopy.onCall,
    CallPhase.answering => copy.answering,
    CallPhase.ended => CallCopy.ended,
    CallPhase.failed => call.error ?? copy.callFailed,
    CallPhase.idle => '',
  };

  /// What a screen reader is told of the phase. The word on screen, except
  /// while the AGENT speaks: that changes with every turn of an agent call,
  /// so «شوق ترد…» was read out each time she began to speak and «متصل» each
  /// time she stopped — turn-taking announced over her own voice (the web
  /// took the same out of its status on 23 September). The speaking state
  /// stays on screen, in the word and the ring round the face. The free call
  /// reaches «ترد…» once, as its answer goes up, and that is announced, as on
  /// the web.
  String get _announcedPhase => call.phase == CallPhase.answering && !call.local
      ? CallCopy.onCall
      : _phaseWord;

  @override
  Widget build(BuildContext context) {
    final speaking = call.phase == CallPhase.answering;
    final live = call.phase == CallPhase.live || speaking;
    final up = live || call.phase == CallPhase.ringing;

    // The place pages' picture (23 December): a cream sky, whoever is on the
    // line in front of the sun, and the hang-up on the sea. It was a black
    // screen with a red share button on it, and red is the logo's, the pins'
    // and what went wrong.
    return Material(
      key: const ValueKey('call-sheet'),
      color: WainColors.sand50,
      child: _SheetFocus(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _head(context, up: up, live: live),
            Expanded(
              child: _FitOrScroll(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 12),
                fromFoot: up,
                child: (room) => up
                    ? _onTheLine(live: live, small: room < _tallBody)
                    : _after(),
              ),
            ),
            _foot(context, up: up),
          ],
        ),
      ),
    );
  }

  /// The ONE announced region: the phase word. A node of its own
  /// (`container`), or the flag merges up into the sheet's node and the region
  /// is the whole sheet, clock included: it did until 11 November, so the
  /// announced text changed every second of a call. Its label is
  /// [_announcedPhase], not the word on screen.
  Widget _phase(TextStyle style, {TextAlign? align}) => Semantics(
    container: true,
    liveRegion: true,
    label: _announcedPhase,
    excludeSemantics: true,
    child: Text(
      _phaseWord,
      key: const ValueKey('call-phase'),
      textAlign: align,
      style: style,
    ),
  );

  Widget get _time => Text(
    _clock(call.elapsed),
    key: const ValueKey('call-clock'),
    textDirection: TextDirection.ltr,
    style: wainText(WainText.sm, color: WainColors.ink600),
  );

  /// Whose line it is and how it stands, and the way to put the sheet away.
  Widget _head(BuildContext context, {required bool up, required bool live}) {
    final quiet = wainText(WainText.sm, color: WainColors.ink600);
    return Padding(
      padding: EdgeInsets.fromLTRB(
        16,
        MediaQuery.paddingOf(context).top + 12,
        16,
        8,
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  CallCopy.centre,
                  style: wainText(
                    WainText.lg,
                    weight: FontWeight.w600,
                    color: WainColors.ink900,
                  ),
                ),
                if (up)
                  // The clock is a sibling of the region, never in it.
                  Wrap(
                    spacing: 6,
                    children: [
                      _phase(quiet),
                      if (live) ...[
                        ExcludeSemantics(child: Text('·', style: quiet)),
                        _time,
                      ],
                    ],
                  )
                else
                  Text(copy.role, style: quiet),
              ],
            ),
          ),
          // Put the sheet away without hanging up — the page the agent opened
          // is under it, and a phone's own call screen shrinks the same way.
          if (call.active)
            // No tooltip: the sheet sits above the navigator, so there is no
            // Overlay for one to float in. The label is the name.
            Semantics(
              // Its own, or it takes in the words beside it and the sheet's
              // whole header is one button.
              container: true,
              button: true,
              label: CallCopy.minimise,
              // The tap travels with the wrapper: excluding the child's
              // semantics would otherwise drop it (review, app-calls-3).
              onTap: call.minimise,
              excludeSemantics: true,
              child: Material(
                color: Colors.white,
                shape: const CircleBorder(
                  side: BorderSide(color: WainColors.line),
                ),
                child: InkWell(
                  key: const ValueKey('call-minimise'),
                  customBorder: const CircleBorder(),
                  onTap: call.minimise,
                  child: SizedBox.square(
                    dimension: 48,
                    child: Center(
                      // The set's chevron points along the line; down is where
                      // the sheet goes.
                      child: RotatedBox(
                        quarterTurns: 3,
                        child: WainSvg.icon(
                          'chevron',
                          size: 24,
                          color: WainColors.ink900,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  /// The body's height from which the face is drawn at its full size.
  static const double _tallBody = 430;

  /// On a [small] phone the face gives way: what the agent has just done is
  /// said under it, and at full size that line was a scroll away at 320×568.
  Widget _onTheLine({required bool live, required bool small}) {
    return Column(
      children: [
        const Spacer(),
        _Face(
          speaking: call.phase == CallPhase.answering,
          ringing: call.phase == CallPhase.ringing,
          image: copy.face,
          // Her drawn face is hers; his badge is a handset.
          badge: call.persona == CallPersona.shouq ? 'shouq' : 'call',
          small: small,
        ),
        SizedBox(height: small ? 8 : 16),
        Text(
          copy.name,
          style: wainText(
            WainText.s3xl,
            weight: FontWeight.w700,
            color: WainColors.ink900,
          ),
        ),
        Text(copy.role, style: wainText(WainText.sm, color: WainColors.ink600)),
        SizedBox(height: small ? 8 : 16),
        if (!live)
          Text(
            copy.greeting,
            textAlign: TextAlign.center,
            style: wainText(
              WainText.base,
              color: WainColors.ink700,
              height: 1.7,
            ),
          )
        else ...[
          // The free call shows what it has heard as it hears it — the
          // web's sheet does the same with its transcript. Until then it
          // asks, because there the caller speaks first. On an agent call
          // the agent does (its greeting), so «قول وش تبي…» told the
          // caller to talk over it: that sheet says the line is open, as
          // the web's has since 1 October (11 November here).
          Text(
            call.heard.isNotEmpty
                ? call.heard
                : (call.local ? CallCopy.listening : copy.onTheLine),
            key: const ValueKey('call-heard'),
            textAlign: TextAlign.center,
            style: wainText(
              WainText.xl,
              weight: FontWeight.w600,
              color: WainColors.ink900,
            ),
          ),
          // What to ask, until something has been.
          if (!small || call.lastAction == null) ...[
            const SizedBox(height: 4),
            Text(
              CallCopy.listeningExamples,
              textAlign: TextAlign.center,
              style: wainText(WainText.sm, color: WainColors.ink500),
            ),
          ],
        ],
        ..._didIt(),
        const Spacer(),
      ],
    );
  }

  /// What the agent did to the page that is behind this sheet.
  List<Widget> _didIt() => [
    if (call.lastAction != null) ...[
      const SizedBox(height: 14),
      Semantics(
        // Its own node, for the same reason as the phase word's.
        container: true,
        liveRegion: true,
        child: Container(
          key: const ValueKey('call-last-action'),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(
            color: WainColors.sun100,
            borderRadius: BorderRadius.circular(WainRadius.xl),
          ),
          child: Text(
            call.lastAction!,
            textAlign: TextAlign.center,
            style: wainText(
              WainText.sm,
              weight: FontWeight.w600,
              color: WainColors.ink900,
            ),
          ),
        ),
      ),
    ],
  ];

  /// The call over, or never got through: which, and what can be done now.
  Widget _after() {
    final failed = call.phase == CallPhase.failed;
    final wide = const Size(240, 48);
    final black = primaryButton().copyWith(
      minimumSize: WidgetStatePropertyAll(wide),
    );
    final white = secondaryButton().copyWith(
      minimumSize: WidgetStatePropertyAll(wide),
    );
    final buttons = [
      // A refusal the app can no longer ask about: only Settings undoes it, so
      // the way there is a button, not just a sentence. The same for a phone
      // that cannot listen (the speech permission is its own switch on iOS),
      // which was a dead end until 14 October — and that one also offers the
      // question typed, to سالم.
      if (failed &&
          (call.error == CallCopy.micBlocked ||
              call.error == CallCopy.speechUnavailable))
        FilledButton(
          key: const ValueKey('call-open-settings'),
          onPressed: openAppSettings,
          style: black,
          child: const Text(CallCopy.openSettings),
        ),
      // The generic failure offers the typed chat too, as the web's failure
      // screen does (25 November): a caller who cannot get through still has a
      // second way to ask. In the line of whoever the call was with: it
      // compared HER line only, so his failed call offered nothing
      // (2 December).
      if (failed &&
          (call.error == CallCopy.speechUnavailable ||
              call.error == copy.callFailed))
        FilledButton(
          key: const ValueKey('call-type-salem'),
          onPressed: call.typeToSalem,
          style: black,
          child: const Text(CallCopy.typeToSalem),
        ),
      // The place the call put on screen, one tap from its last screen — the
      // web's ended sheet has had it since 3 October.
      if (call.lastSlug != null)
        FilledButton.icon(
          key: const ValueKey('call-share-last'),
          onPressed: call.shareLastPlace,
          style: black,
          icon: WainSvg.icon('send', size: 16, color: Colors.white),
          label: const Text(CallCopy.shareLast),
        ),
      // The same question, typed, with سالم — switching used to mean starting
      // over (the web's last screen has the same button). Her calls only: see
      // CallController.canContinueWithSalem.
      if (call.canContinueWithSalem)
        OutlinedButton(
          key: const ValueKey('call-to-salem'),
          onPressed: call.continueWithSalem,
          style: white,
          child: const Text(CallCopy.toSalem),
        ),
      FilledButton.icon(
        key: const ValueKey('call-again'),
        // Redials whoever this call was with.
        onPressed: () => call.start(persona: call.persona),
        style: black,
        icon: WainSvg.icon('phone', size: 16, color: Colors.white),
        label: const Text(CallCopy.callAgain),
      ),
      OutlinedButton(
        key: const ValueKey('call-close'),
        onPressed: call.closeSheet,
        style: white,
        child: const Text(CallCopy.close),
      ),
    ];
    return Column(
      children: [
        const Spacer(),
        _phase(
          wainText(
            failed ? WainText.base : WainText.xl,
            weight: FontWeight.w600,
            color: failed ? WainColors.ink700 : WainColors.ink900,
          ),
          align: TextAlign.center,
        ),
        if (!failed) ...[const SizedBox(height: 2), _time],
        ..._didIt(),
        const SizedBox(height: 20),
        for (final (i, b) in buttons.indexed) ...[
          if (i > 0) const SizedBox(height: 8),
          b,
        ],
        const Spacer(),
      ],
    );
  }

  /// The sea, with the one thing on it that is red: hanging up. Under it what
  /// the microphone is for and the way to the privacy page, in every phase —
  /// the web's sheet since 26 November (M10). The app's said it while ringing
  /// only, and the only way to /privacy from a call was the consent sheet's
  /// «التفاصيل», which the free call, sending its audio to the phone's own
  /// recogniser, never shows.
  Widget _foot(BuildContext context, {required bool up}) {
    final note = wainText(WainText.xs, color: WainColors.ink900);
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: WainColors.sea400,
        border: Border(top: BorderSide(color: WainColors.ink900, width: 3)),
      ),
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          16,
          up ? 14 : 0,
          16,
          MediaQuery.paddingOf(context).bottom + 4,
        ),
        child: Column(
          children: [
            if (up)
              _HangUp(key: const ValueKey('call-hangup'), onTap: call.hangUp),
            Wrap(
              alignment: WrapAlignment.center,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(copy.micNote, style: note),
                TextButton(
                  key: const ValueKey('call-privacy'),
                  onPressed: call.openPrivacy,
                  style: TextButton.styleFrom(
                    foregroundColor: WainColors.ink900,
                    minimumSize: const Size(48, 48),
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                  ),
                  child: Text(
                    CallCopy.privacy,
                    style: note.copyWith(
                      decoration: TextDecoration.underline,
                      decorationColor: WainColors.ink900,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// The sheet takes keyboard focus when it opens, as the web's panel.focus()
/// does: with the page under it out of reach (main.dart), focus was left on
/// nothing, and over /search the sheet's own hang-up was not within sixteen
/// Tabs (2 December). The scope itself is focused, not a control, so no focus
/// ring is drawn for a hardware keyboard; Tab starts at its first control and
/// goes round inside it. Asked after the first frame rather than with
/// `autofocus`, which Flutter applies only while the enclosing scope holds no
/// focus — and the page's may still be on its way out.
class _SheetFocus extends StatefulWidget {
  final Widget child;
  const _SheetFocus({required this.child});

  @override
  State<_SheetFocus> createState() => _SheetFocusState();
}

class _SheetFocusState extends State<_SheetFocus> {
  final _scope = FocusScopeNode(debugLabel: 'call sheet');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !_scope.hasFocus) _scope.requestFocus();
    });
  }

  @override
  void dispose() {
    _scope.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      FocusScope(node: _scope, child: widget.child);
}

/// The sheet's column: the height of the screen when it fits, as it always
/// was, and scrollable when it does not. It was a fixed column, and what the
/// agent did is a line that can wrap — with the two place names it takes a
/// second line, which on a 320×568 phone made the column 15px taller than
/// the screen (measured, 11 November; while she spoke it had already been
/// 1.4px over). The web's sheet has `overflow-y-auto` as «the safety net for
/// a short screen»; this is the same net. `IntrinsicHeight` is what lets the
/// column's spacers go on sharing the spare room inside a scroll view.
class _FitOrScroll extends StatelessWidget {
  final EdgeInsets padding;

  /// Too tall for the screen, it is the top that is a scroll away: the face,
  /// not what is being said (the web's body is laid out from the foot too).
  final bool fromFoot;

  /// Built for the height it has.
  final Widget Function(double room) child;
  const _FitOrScroll({
    required this.padding,
    required this.fromFoot,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, box) => SingleChildScrollView(
        reverse: fromFoot,
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: box.maxHeight),
          child: IntrinsicHeight(
            child: Padding(padding: padding, child: child(box.maxHeight)),
          ),
        ),
      ),
    );
  }
}

/// The call, shrunk: a row at the top of the app for as long as it goes on with
/// its sheet put away. At the top, because the foot is the tab bar; and a row of
/// its own, with the page under it. It lay over the page until 23 December, and
/// what is there now is the search box, the map's chips, or the way back.
///
/// The page keeps its place in the tree whether or not the row is there: moved,
/// it would be built again from nothing under the caller. And it is a stop of
/// its own for a screen reader, because every page hides from one what was drawn
/// before it: the row was on screen, and a caller who listens to theirs had no
/// way back to the call (23 December). The offline strip above it was the same.
class CallBarFrame extends StatelessWidget {
  final Widget child;
  const CallBarFrame({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    final call = context.watch<CallController>();
    final up = call.minimised;
    return Column(
      children: [
        up ? _bar(context, call) : const SizedBox.shrink(),
        Expanded(
          child: MediaQuery.removePadding(
            context: context,
            removeTop: up,
            child: Semantics(container: true, child: child),
          ),
        ),
      ],
    );
  }

  Widget _bar(BuildContext context, CallController call) {
    final label = call.phase == CallPhase.ringing
        ? CallCopy.ringing
        : '${call.persona.copy.name} · ${_clock(call.elapsed)}';
    return Container(
      width: double.infinity,
      color: WainColors.sand50,
      padding: EdgeInsets.only(
        top: MediaQuery.paddingOf(context).top + 4,
        bottom: 4,
      ),
      child: Center(
        heightFactor: 1,
        child: Semantics(
          container: true,
          button: true,
          label: '${CallCopy.backToCall} — $label',
          onTap: call.restore,
          excludeSemantics: true,
          child: Material(
            key: const ValueKey('call-bar'),
            color: WainColors.palm600,
            shape: const StadiumBorder(),
            child: InkWell(
              customBorder: const StadiumBorder(),
              onTap: call.restore,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      WainSvg.icon('call', size: 20, color: Colors.white),
                      const SizedBox(width: 8),
                      Text(
                        label,
                        style: wainText(
                          WainText.sm,
                          weight: FontWeight.w600,
                          color: Colors.white,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Text(
                        CallCopy.backToCall,
                        style: wainText(
                          WainText.xs,
                          color: Colors.white.withValues(alpha: 0.85),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// One red button that hangs up, and its word under it, the way a phone's own
/// call screen draws it. The word is inside, so the whole of it is one target.
class _HangUp extends StatelessWidget {
  final VoidCallback onTap;
  const _HangUp({super.key, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      label: CallCopy.hangUp,
      excludeSemantics: true,
      onTap: onTap,
      child: InkWell(
        borderRadius: BorderRadius.circular(WainRadius.s2xl),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 72,
                height: 72,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: WainColors.coral600,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 4),
                ),
                child: WainSvg.icon('endcall', size: 32, color: Colors.white),
              ),
              const SizedBox(height: 6),
              Text(
                CallCopy.hangUp,
                style: wainText(
                  WainText.sm,
                  weight: FontWeight.w600,
                  color: WainColors.ink900,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Her face, or his, in front of the sun as every place is. The face moves ONLY
/// while the agent is actually speaking — an animation that is always on
/// carries no information while looking exactly like one that does. While
/// dialling the halo behind it breathes, slowly.
class _Face extends StatefulWidget {
  final bool speaking;
  final bool ringing;

  /// The picture: the persona's own (CallPersonaCopy.face).
  final String image;
  final String badge;
  final bool small;
  const _Face({
    required this.speaking,
    required this.ringing,
    required this.image,
    required this.badge,
    required this.small,
  });

  @override
  State<_Face> createState() => _FaceState();
}

class _FaceState extends State<_Face> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  )..repeat(reverse: true);

  double get _photo => widget.small ? 76 : 112;
  double get _sun => _photo * 1.36;
  double get _halo => _photo * 1.64;

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  Widget _disc(double size, Color color) => SizedBox.square(
    dimension: size,
    child: DecoratedBox(
      decoration: BoxDecoration(color: color, shape: BoxShape.circle),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final calm = MediaQuery.disableAnimationsOf(context);
    return AnimatedBuilder(
      animation: _c,
      builder: (_, _) {
        final t = calm ? 0.0 : _c.value;
        return SizedBox.square(
          dimension: _halo,
          child: Stack(
            alignment: Alignment.center,
            children: [
              Transform.scale(
                scale: widget.ringing ? 0.9 + 0.1 * t : 1,
                child: _disc(_halo, WainColors.sun100),
              ),
              _disc(_sun, WainColors.sun300),
              Transform.scale(
                scale: widget.speaking ? 1 + 0.06 * t : 1,
                child: SizedBox.square(
                  dimension: _photo,
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Container(
                        key: ValueKey(
                          widget.speaking ? 'call-face-speaking' : 'call-face',
                        ),
                        width: _photo,
                        height: _photo,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: widget.speaking
                                ? WainColors.palm500
                                : Colors.white,
                            width: 4,
                          ),
                          image: DecorationImage(
                            image: AssetImage(widget.image),
                            fit: BoxFit.cover,
                          ),
                        ),
                      ),
                      PositionedDirectional(
                        end: -2,
                        bottom: -2,
                        child: Container(
                          width: widget.small ? 30 : 38,
                          height: widget.small ? 30 : 38,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: WainColors.ink900,
                            shape: BoxShape.circle,
                            border: Border.all(color: Colors.white, width: 2),
                          ),
                          child: WainSvg.icon(
                            widget.badge,
                            size: widget.small ? 16 : 20,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
