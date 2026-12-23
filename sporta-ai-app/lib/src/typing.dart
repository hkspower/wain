import 'package:flutter/material.dart';

import 'palette.dart';

// HOW AN ANSWER ARRIVES, the same three steps as the website's chat (sporta-web/src/lib/replyUnits.js and AssistantPanel.jsx):
// a word and four dots while the shop is asked, the answer typed word by word with the dots ahead of it, then the plain text.
// The numbers here are the website's.
const thinkMin = Duration(milliseconds: 1400); // the least the thinking row is shown, both steps together
const thinkMinCalm = Duration(milliseconds: 700); // the same for a failure, and when the phone is set to reduce motion
const stepAt = Duration(milliseconds: 650); // when "Thinking" becomes what the shop really looked at
const stepLate = Duration(milliseconds: 1050); // an answer later than this has no second step: it would be a flash
const stillAfter = Duration(seconds: 4);

const revealPerChar = 18;
const revealMin = 450;
const revealMax = 2600;
const wordFade = 160;
const maxUnits = 72;
const minUnits = 4;

final _arabicLetter = RegExp(r'[\u0621-\u064A\u066E-\u06D3\u06FA-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFC]');

/// The pieces an answer is typed in: cut only at white space (a cut inside a word breaks Arabic joining), and words of the other
/// script that stand together are one piece (a phone number, a list of sizes: the phone draws such a run in its own direction, so
/// typed word by word it would appear from the wrong end). Joined back together they are the answer.
List<String> unitsOf(String text, {required bool rtl}) {
  final out = <String>[];
  var run = '';
  void flush() {
    if (run.isNotEmpty) out.add(run);
    run = '';
  }

  for (final m in RegExp(r'^\s+|\S+\s*').allMatches(text)) {
    final tk = m[0]!;
    final foreign = tk.trim().isNotEmpty && _arabicLetter.hasMatch(tk) != rtl;
    if (!foreign) {
      flush();
      out.add(tk);
      continue;
    }
    run += tk;
    if (tk.contains('\n')) flush();
  }
  flush();
  if (out.length <= maxUnits) return out;
  final group = (out.length / maxUnits).ceil();
  return [for (var i = 0; i < out.length; i += group) out.skip(i).take(group).join()];
}

/// When each piece starts, in milliseconds, and when the last one can be read.
({List<int> delays, int total}) revealPlan(List<String> units) {
  final chars = units.fold(0, (n, u) => n + u.length);
  final span = (chars * revealPerChar).clamp(revealMin, revealMax);
  var before = 0;
  final delays = <int>[];
  for (final u in units) {
    delays.add(chars == 0 ? 0 : (span * before / chars).round());
    before += u.length;
  }
  return (delays: delays, total: (delays.isEmpty ? 0 : delays.last) + wordFade);
}

/// Four dots that light one after another and stay lit, the way "...." is typed. They only stand there when motion is reduced.
class Dots extends StatefulWidget {
  const Dots({super.key, this.color = orange});
  final Color color;

  @override
  State<Dots> createState() => _DotsState();
}

class _DotsState extends State<Dots> with SingleTickerProviderStateMixin {
  late final _run = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    MediaQuery.disableAnimationsOf(context) ? _run.value = 0.75 : _run.repeat();
  }

  @override
  void dispose() {
    _run.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: AnimatedBuilder(
          animation: _run,
          builder: (_, __) => Row(mainAxisSize: MainAxisSize.min, children: [
            for (var k = 0; k < 4; k++)
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 4),
                child: Opacity(
                  // lit in turn over the first half, dark again at the end
                  opacity: _run.value > 0.92 ? 0.25 : (_run.value >= k * 0.14 ? 1 : 0.25),
                  child: Container(width: 5, height: 5, decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle)),
                ),
              ),
          ]),
        ),
      );
}

/// The row that stands where the answer will be: what the assistant is doing, and the dots.
class ThinkingRow extends StatelessWidget {
  const ThinkingRow({super.key, required this.word});
  final String word;

  @override
  Widget build(BuildContext context) => Semantics(
        liveRegion: true,
        label: word,
        excludeSemantics: true,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(16)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Flexible(child: Text(word, style: const TextStyle(color: muted, fontWeight: FontWeight.w600, height: 1.5))),
            const SizedBox(width: 8),
            const Dots(),
          ]),
        ),
      );
}

/// The answer, uncovered word by word. Every word is in its place from the first frame, only transparent, so the bubble has its
/// final size and nothing under it moves. "...." stands on the place of the next word. A screen reader gets the whole text.
class TypedText extends StatefulWidget {
  const TypedText({super.key, required this.text, required this.rtl, required this.style, required this.onDone});
  final String text;
  final bool rtl;
  final TextStyle style;
  final VoidCallback onDone;

  @override
  State<TypedText> createState() => _TypedTextState();
}

class _TypedTextState extends State<TypedText> with SingleTickerProviderStateMixin {
  late final _units = unitsOf(widget.text, rtl: widget.rtl);
  late final _plan = revealPlan(_units);
  late final _run = AnimationController(vsync: this, duration: Duration(milliseconds: _plan.total))
    ..addStatusListener((s) {
      if (s == AnimationStatus.completed) widget.onDone();
    })
    ..forward();

  @override
  void dispose() {
    _run.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final style = DefaultTextStyle.of(context).style.merge(widget.style);
    final direction = widget.rtl ? TextDirection.rtl : TextDirection.ltr;
    final scaler = MediaQuery.textScalerOf(context);
    return Semantics(
      label: widget.text,
      excludeSemantics: true,
      child: LayoutBuilder(builder: (context, box) {
        // The place of every piece, measured once on the same text: the dots stand on the next one that is still hidden.
        final painter = TextPainter(text: TextSpan(text: widget.text, style: style), textDirection: direction, textScaler: scaler)..layout(maxWidth: box.maxWidth);
        final starts = <Offset?>[];
        var at = 0;
        for (final u in _units) {
          final word = u.trimRight();
          final lead = u.length - u.trimLeft().length;
          final boxes = word.trim().isEmpty ? const <TextBox>[] : painter.getBoxesForSelection(TextSelection(baseOffset: at + lead, extentOffset: at + word.length));
          at += u.length;
          starts.add(boxes.isEmpty ? null : Offset(widget.rtl ? painter.width - boxes.first.right : boxes.first.left, (boxes.first.top + boxes.first.bottom) / 2 - 2.5));
        }
        painter.dispose();
        return AnimatedBuilder(
          animation: _run,
          builder: (_, __) {
            final ms = _run.value * _plan.total;
            final next = _plan.delays.indexWhere((d) => d > ms);
            final place = next < 0 ? null : starts[next];
            return Stack(clipBehavior: Clip.none, children: [
              Text.rich(
                TextSpan(children: [
                  for (var i = 0; i < _units.length; i++)
                    TextSpan(text: _units[i], style: TextStyle(color: (style.color ?? Colors.white).withValues(alpha: ((ms - _plan.delays[i]) / wordFade).clamp(0.0, 1.0)))),
                ]),
                style: style,
                textDirection: direction,
              ),
              if (place != null) PositionedDirectional(start: place.dx, top: place.dy, child: const Dots()),
            ]);
          },
        );
      }),
    );
  }
}
