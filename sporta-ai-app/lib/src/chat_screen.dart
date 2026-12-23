import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'cards.dart';
import 'order.dart';
import 'order_sheet.dart';
import 'palette.dart';
import 'sounds.dart';
import 'strings.dart';
import 'typing.dart';

const shopWhatsapp = '96522091914';

/// WhatsApp with the question already written, so the shopper does not type it twice.
String whatsappWith(String number, String? question) =>
    'https://wa.me/$number${question == null ? '' : '?text=${Uri.encodeComponent(question)}'}';

Future<void> openExternal(String url) async {
  await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
}

/// One line of the conversation.
class Line {
  Line.me(this.text)
      : mine = true,
        reply = null,
        question = null,
        retry = null,
        track = null;
  Line.answer(Reply r, this.question)
      : mine = false,
        text = r.text,
        reply = r,
        retry = null,
        track = null;
  Line.failure(this.text, this.retry)
      : mine = false,
        reply = null,
        question = null,
        track = null;
  Line.placed(this.text, this.track)
      : mine = false,
        reply = null,
        question = null,
        retry = null;

  final bool mine;
  final String text;
  final Reply? reply;
  final String? question; // what a vote sends back
  final String? retry; // the question to ask again
  final String? track; // an order that was just placed: its number, for copying and tracking
  bool? voted;
}

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, required this.api, required this.strings, required this.onToggleLanguage, required this.sounds, this.onSound, this.open = openExternal});

  final SportaApi api;
  final S strings;
  final VoidCallback onToggleLanguage;
  final Sounds sounds;

  /// The shopper turned the sounds on or off: the app remembers it.
  final void Function(bool on)? onSound;
  final Future<void> Function(String url) open;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _box = TextEditingController();
  final _scroll = ScrollController();
  final _lines = <Line>[];
  final _order = <CartLine>[];
  final _lastRow = GlobalKey();
  bool _busy = false;

  /// The thinking row: what the shop looked at once the answer is in ('products', 'order', 'info'), and whether it is slow.
  String? _step;
  bool _slow = false;

  /// The answer whose words are coming in.
  Line? _typing;

  /// What the last answer was about, handed back with the next question.
  Map<String, dynamic> _about = const {'g': 1};

  S get s => widget.strings;

  /// The words that go with an answer: in its own language, which is the question's.
  S _words(Line line) => S.of(line.reply?.lang ?? s.lang);

  int get _orderCount => _order.fold(0, (n, l) => n + l.qty);

  int _inOrder(String slug) => _order.where((l) => l.slug == slug).fold(0, (n, l) => n + l.qty);

  @override
  void dispose() {
    widget.sounds.hush();
    _box.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _send([String? text]) async {
    final msg = (text ?? _box.text).trim();
    if (msg.isEmpty || _busy) return;
    final calm = MediaQuery.disableAnimationsOf(context);
    widget.sounds.hush();
    widget.sounds.play('sent');
    setState(() {
      if (_lines.isNotEmpty && _lines.last.retry != null) _lines.removeLast();
      if (_lines.isEmpty || !_lines.last.mine || _lines.last.text != msg) _lines.add(Line.me(msg));
      _typing = null; // an answer still coming in is shown whole when the next question goes out
      _busy = true;
      _step = null;
      _slow = false;
      _box.clear();
    });
    _toEnd();
    // The thinking row is held for its least time, and has a second step when the answer is in: what the shop really looked at.
    final least = Future<void>.delayed(calm ? thinkMinCalm : thinkMin);
    final leastFailed = Future<void>.delayed(thinkMinCalm);
    final step = Future<void>.delayed(stepAt);
    final soon = Timer(stepLate, () {}); // still running: there is time to show the second step
    final slow = Timer(stillAfter, () {
      if (mounted) setState(() => _slow = true);
    });
    Line answer;
    try {
      final reply = await widget.api.ask(msg.length > 500 ? msg.substring(0, 500) : msg, s.lang, about: _about);
      _about = reply.about;
      answer = Line.answer(reply, msg);
      if (!calm && soon.isActive) {
        await step;
        if (!mounted) {
          soon.cancel();
          return slow.cancel();
        }
        setState(() => _step = reply.products.isNotEmpty ? 'products' : (reply.order != null ? 'order' : 'info'));
      }
      await least;
    } on AskException catch (e) {
      answer = Line.failure(s.failure(e.why.name), msg);
      await leastFailed;
    }
    soon.cancel();
    slow.cancel();
    if (!mounted) return;
    final units = answer.reply == null ? const <String>[] : unitsOf(answer.text, rtl: _words(answer).ar);
    final typed = !calm && units.length >= minUnits;
    setState(() {
      _lines.add(answer);
      _typing = typed ? answer : null;
      _busy = false;
      _slow = false;
    });
    // Heard once by a screen reader, whole; the words coming in are for the eye.
    SemanticsService.sendAnnouncement(View.of(context), answer.text, _words(answer).ar ? TextDirection.rtl : TextDirection.ltr);
    if (answer.reply == null) {
      widget.sounds.play('failed');
    } else if (typed) {
      widget.sounds.type(revealPlan(units).delays);
    } else {
      widget.sounds.play('answer');
    }
    _toEnd();
  }

  /// The answer is complete: its last word is in, or the shopper tapped it to see all of it.
  void _finish(Line line) {
    if (_typing != line || !mounted) return;
    widget.sounds.hush();
    widget.sounds.play('answer');
    setState(() => _typing = null);
  }

  /// To the end of the conversation. An answer taller than the screen (four pieces) is held by its first line instead, so the
  /// shopper starts reading at the start.
  void _toEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scroll.hasClients) return;
      _scroll.jumpTo(_scroll.position.maxScrollExtent);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final row = _lastRow.currentContext;
        if (!mounted || !_scroll.hasClients || row == null) return;
        final tall = (row.size?.height ?? 0) > _scroll.position.viewportDimension - 24;
        if (tall) {
          Scrollable.ensureVisible(row, alignment: 0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
        } else {
          _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
        }
      });
    });
  }

  void _flipSound() {
    setState(() => widget.sounds.on = !widget.sounds.on);
    if (!widget.sounds.on) widget.sounds.hush();
    widget.sounds.play('answer');
    widget.onSound?.call(widget.sounds.on);
  }

  void _vote(Line line, bool helpful) {
    setState(() => line.voted = helpful);
    widget.api.vote(helpful: helpful, question: line.question!, answer: line.text, lang: _words(line).lang);
  }

  /// Adds a product, in one size, to the order. The same size again adds one to the quantity.
  void _add(Product p, String? size) {
    final key = '${p.slug}|${size ?? ''}';
    setState(() {
      final i = _order.indexWhere((l) => l.key == key);
      if (i >= 0) {
        if (_order[i].qty < maxQty) _order[i].qty++;
      } else {
        _order.add(CartLine(slug: p.slug, name: p.name, price: p.price, size: size, image: p.image));
      }
    });
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(s.addedToOrder), duration: const Duration(seconds: 2)));
  }

  /// The order sheet. When an order is placed the list is emptied and the number is put in the chat.
  Future<void> _review() async {
    final placed = await Navigator.of(context).push<PlacedOrder>(MaterialPageRoute(
      builder: (_) => OrderSheet(
        api: widget.api,
        strings: s,
        lines: _order,
        open: widget.open,
        onChanged: () {
          if (mounted) setState(() {});
        },
      ),
    ));
    if (placed == null || !mounted) return;
    setState(() {
      _order.clear();
      _lines.add(Line.placed(s.placedTitle(placed.trackId), placed.trackId));
    });
    _toEnd();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Row(children: [
          Image.asset('assets/mark.png', width: 28, height: 28),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(s.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17, height: 1.3)),
              // What it is doing, the way a chat app says it under a name.
              Text(
                _busy ? '${s.thinking}…' : (_typing != null ? '${s.typing}…' : s.subtitle),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12, height: 1.3, color: _busy || _typing != null ? orange : muted),
              ),
            ]),
          ),
        ]),
        actions: [
          IconButton(
            tooltip: widget.sounds.on ? s.soundOff : s.soundOn,
            onPressed: _flipSound,
            icon: Icon(widget.sounds.on ? Icons.volume_up_outlined : Icons.volume_off_outlined, color: Colors.white70),
          ),
          TextButton(onPressed: widget.onToggleLanguage, child: Text(s.switchLanguage)),
        ],
      ),
      body: SafeArea(
        child: Column(children: [
          Expanded(child: _lines.isEmpty ? _welcome() : _conversation()),
          if (_order.isNotEmpty) _tray(),
          _composer(),
        ]),
      ),
    );
  }

  Widget _welcome() => ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const SizedBox(height: 24),
          Center(child: Image.asset('assets/mark.png', width: 72, height: 72)),
          const SizedBox(height: 16),
          Text(s.welcome, textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w900)),
          const SizedBox(height: 8),
          Text(s.greeting, textAlign: TextAlign.center, style: const TextStyle(color: muted, height: 1.5)),
          const SizedBox(height: 24),
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final q in s.starters)
                OutlinedButton(
                  onPressed: () => _send(q),
                  style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: Colors.white, side: const BorderSide(color: Colors.white24)),
                  child: Text(q),
                ),
            ],
          ),
        ],
      );

  Widget _conversation() => ListView.builder(
        controller: _scroll,
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        itemCount: _lines.length + (_busy ? 1 : 0),
        itemBuilder: (context, i) {
          if (i == _lines.length) {
            return Align(
              alignment: AlignmentDirectional.centerStart,
              child: Padding(
                key: _lastRow,
                padding: const EdgeInsets.only(bottom: 8),
                child: ThinkingRow(word: _slow ? s.stillThinking : (_step != null ? s.step(_step!) : s.thinking)),
              ),
            );
          }
          final last = i == _lines.length - 1;
          return KeyedSubtree(key: last && !_busy ? _lastRow : ValueKey(_lines[i]), child: _line(_lines[i], last: last));
        },
      );

  Widget _line(Line line, {required bool last}) {
    final words = _words(line);
    final typing = _typing == line;
    final style = TextStyle(color: line.mine ? charcoal : Colors.white, height: 1.5);
    // My own words read in the direction of what I typed; an answer in the direction of its language.
    final rtl = line.mine ? RegExp(r'[\u0621-\u064A]').hasMatch(line.text) : words.ar;
    final bubble = Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.85),
      decoration: BoxDecoration(color: line.mine ? orange : surface, borderRadius: BorderRadius.circular(16)),
      child: typing
          ? TypedText(text: line.text, rtl: rtl, style: style, onDone: () => _finish(line))
          : SelectableText(line.text, textDirection: rtl ? TextDirection.rtl : TextDirection.ltr, style: style),
    );
    if (line.mine) return Align(alignment: AlignmentDirectional.centerEnd, child: bubble);
    // What stands under the answer has its place from the start and comes in with the last word, so nothing moves.
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Align(alignment: AlignmentDirectional.centerStart, child: GestureDetector(onTap: typing ? () => _finish(line) : null, child: bubble)),
      IgnorePointer(
        ignoring: typing,
        child: ExcludeSemantics(
          excluding: typing,
          child: AnimatedOpacity(
            opacity: typing ? 0 : 1,
            duration: const Duration(milliseconds: 220),
            child: Directionality(textDirection: words.ar ? TextDirection.rtl : TextDirection.ltr, child: _under(line, words, last: last)),
          ),
        ),
      ),
    ]);
  }

  Widget _under(Line line, S words, {required bool last}) {
    final reply = line.reply;
    final track = line.track;
    final other = _lines.where((l) => l.reply?.lang != null && l.reply!.lang != s.lang).firstOrNull;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (track != null)
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              OutlinedButton(
                onPressed: () => Clipboard.setData(ClipboardData(text: track)),
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: Colors.white),
                child: Text(s.copyNumber),
              ),
              OutlinedButton(
                onPressed: () => widget.open('${widget.api.base}/track'),
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: Colors.white),
                child: Text(s.trackOrder),
              ),
            ]),
          ),
        ),
      if (reply?.order != null)
        OrderCard(
          order: reply!.order!,
          strings: words,
          onOpen: () {
            Clipboard.setData(ClipboardData(text: reply.order!.track));
            widget.open('${widget.api.base}/track');
          },
        ),
      if (reply != null)
        for (final p in reply.products)
          ProductCard(
            product: p,
            strings: words,
            imageUrl: p.image == null ? null : widget.api.absolute(p.image!),
            onOpen: () => widget.open(widget.api.absolute(p.url)),
            onAdd: (size) => _add(p, size),
            inOrder: _inOrder(p.slug),
          ),
      if (line.retry != null && last && !_busy)
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: OutlinedButton.icon(
            onPressed: () => _send(line.retry),
            style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: Colors.white),
            icon: const Icon(Icons.refresh),
            label: Text(s.retry),
          ),
        ),
      // The answer sends the shopper to a person: the way there is a tap, not a number to copy.
      if (reply?.whatsapp != null)
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: FilledButton.icon(
              onPressed: () => widget.open(whatsappWith(reply!.whatsapp!, line.question)),
              style: FilledButton.styleFrom(backgroundColor: orange, foregroundColor: charcoal, minimumSize: const Size(0, 44)),
              icon: const Icon(Icons.chat_outlined, size: 20),
              label: Text(words.whatsapp, style: const TextStyle(fontWeight: FontWeight.w800)),
            ),
          ),
        ),
      if (reply != null && reply.next.isNotEmpty && last && !_busy)
        Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: Wrap(spacing: 8, runSpacing: 8, children: [
            for (final q in reply.next)
              OutlinedButton(
                onPressed: () => _send(q),
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: Colors.white, side: const BorderSide(color: Colors.white24)),
                child: Text(q),
              ),
          ]),
        ),
      // The shopper writes in the other language: the whole app can follow. Offered once.
      if (line == other && last && !_busy)
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            onPressed: widget.onToggleLanguage,
            style: TextButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: orange),
            icon: const Icon(Icons.language, size: 18),
            label: Text(words.showIn),
          ),
        ),
      if (line.question != null && last && !_busy) Directionality(textDirection: s.ar ? TextDirection.rtl : TextDirection.ltr, child: _feedback(line)),
    ]);
  }

  Widget _feedback(Line line) {
    if (line.voted != null) {
      return Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, children: [
        Text(s.thanks, style: const TextStyle(color: muted)),
        if (line.voted == false) TextButton(onPressed: () => widget.open(whatsappWith(shopWhatsapp, line.question)), child: Text(s.whatsapp)),
      ]);
    }
    return Row(children: [
      Flexible(child: Text(s.helpfulAsk, style: const TextStyle(color: muted))),
      IconButton(tooltip: s.helpful, onPressed: () => _vote(line, true), icon: const Icon(Icons.thumb_up_outlined, size: 20)),
      IconButton(tooltip: s.notHelpful, onPressed: () => _vote(line, false), icon: const Icon(Icons.thumb_down_outlined, size: 20)),
    ]);
  }

  /// The order being built: how many pieces, and the way to the sheet that places it.
  Widget _tray() => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 6, 6, 6),
          decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(16), border: Border.all(color: orange)),
          child: Row(children: [
            Expanded(child: Text(s.orderTray(_orderCount), style: const TextStyle(fontWeight: FontWeight.w800))),
            FilledButton(
              onPressed: _review,
              style: FilledButton.styleFrom(backgroundColor: orange, foregroundColor: charcoal, minimumSize: const Size(0, 44)),
              child: Text(s.reviewOrder, style: const TextStyle(fontWeight: FontWeight.w800)),
            ),
          ]),
        ),
      );

  Widget _composer() => Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(
            child: TextField(
              controller: _box,
              minLines: 1,
              maxLines: 4,
              maxLength: 500,
              textInputAction: TextInputAction.send,
              onSubmitted: (_) => _send(),
              decoration: InputDecoration(
                hintText: s.hint,
                counterText: '',
                filled: true,
                fillColor: surface,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(18), borderSide: BorderSide.none),
              ),
            ),
          ),
          const SizedBox(width: 8),
          IconButton.filled(
            tooltip: s.send,
            onPressed: _busy ? null : _send,
            style: IconButton.styleFrom(backgroundColor: orange, foregroundColor: charcoal, minimumSize: const Size(52, 52)),
            icon: const Icon(Icons.arrow_upward),
          ),
        ]),
      );
}
