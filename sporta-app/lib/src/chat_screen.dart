import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';

import 'api.dart';
import 'app_scope.dart';
import 'bag_screen.dart';
import 'bits.dart';
import 'cards.dart';
import 'icon.dart';
import 'order.dart';
import 'orders_screen.dart';
import 'palette.dart';
import 'shop_words.dart';
import 'sounds.dart';
import 'strings.dart';
import 'typing.dart';

/// One line of the conversation.
class Line {
  Line.me(this.text)
      : mine = true,
        reply = null,
        question = null,
        retry = null;
  Line.answer(Reply r, this.question)
      : mine = false,
        text = r.text,
        reply = r,
        retry = null;
  Line.failure(this.text, this.retry)
      : mine = false,
        reply = null,
        question = null;

  final bool mine;
  final String text;
  final Reply? reply;
  final String? question; // what a vote sends back
  final String? retry; // the question to ask again
  bool? voted;
}

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, this.tab = false});

  /// One of the shop app's tabs. Else it is the whole app (Sporta AI on its own), and carries the ways to the bag and the orders.
  final bool tab;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _box = TextEditingController();
  final _scroll = ScrollController();
  final _lines = <Line>[];
  final _lastRow = GlobalKey();
  bool _busy = false;

  /// The thinking row: what the shop looked at once the answer is in ('products', 'order', 'info'), and whether it is slow.
  String? _step;
  bool _slow = false;

  /// The answer whose words are coming in.
  Line? _typing;

  /// What the last answer was about, handed back with the next question.
  Map<String, dynamic> _about = const {'g': 1};

  late App app;
  late S s;
  Sounds get _sounds => app.sounds;

  /// The words that go with an answer: in its own language, which is the question's.
  S _words(Line line) => S.of(line.reply?.lang ?? s.lang);

  bool _listening = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final scope = AppScope.of(context);
    app = scope.app;
    s = scope.s;
    if (_listening) return;
    _listening = true;
    app.question.addListener(_asked);
  }

  /// A question from another screen: "Not sure what to pick?" on the home screen, a search that found nothing.
  void _asked() {
    final q = app.question.value;
    if (q == null) return;
    app.question.value = null;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _send(q);
    });
  }

  @override
  void dispose() {
    app.question.removeListener(_asked);
    _sounds.hush();
    _box.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _send([String? text]) async {
    final msg = (text ?? _box.text).trim();
    if (msg.isEmpty || _busy) return;
    final calm = MediaQuery.disableAnimationsOf(context);
    _sounds.hush();
    _sounds.play('sent');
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
      final reply = await app.api.ask(msg.length > 500 ? msg.substring(0, 500) : msg, s.lang, about: _about);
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
      _sounds.play('failed');
    } else if (typed) {
      _sounds.type(revealPlan(units).delays);
    } else {
      _sounds.play('answer');
    }
    _toEnd();
  }

  /// The answer is complete: its last word is in, or the shopper tapped it to see all of it.
  void _finish(Line line) {
    if (_typing != line || !mounted) return;
    _sounds.hush();
    _sounds.play('answer');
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
    setState(() => _sounds.on = !_sounds.on);
    if (!_sounds.on) _sounds.hush();
    _sounds.play('answer');
    app.saveSound?.call(_sounds.on);
  }

  void _vote(Line line, bool helpful) {
    setState(() => line.voted = helpful);
    app.api.vote(helpful: helpful, question: line.question!, answer: line.text, lang: _words(line).lang);
  }

  /// Puts a product the assistant found in the bag. When the shop's list knows it, the line has both names and the garment's own cut.
  void _add(Product p, String? size) {
    final known = app.shop.data?[p.slug];
    if (known != null) return addToBag(context, known, size: size);
    final fits = app.bag.add(CartLine(slug: p.slug, name: p.name, price: p.price, size: size, image: p.image));
    HapticFeedback.mediumImpact();
    ScaffoldMessenger.maybeOf(context)
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(fits ? s.added : s.bagFull), duration: const Duration(seconds: 2)));
  }

  void _page(Widget w) => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => w));

  void _openProduct(Product p) {
    final known = app.shop.data?[p.slug];
    known == null ? app.open(app.api.absolute(p.url)) : openProduct(context, known);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        centerTitle: false,
        titleSpacing: gutter,
        title: Row(children: [
          Image.asset(assetPath('mark.png'), width: 28, height: 28),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(s.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: heading(16, ar: s.ar).copyWith(height: 1.3)),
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
          if (!widget.tab)
            ListenableBuilder(
              listenable: app.orders,
              builder: (_, __) => app.orders.list.isEmpty ? const SizedBox.shrink() : RoundButton(SIcon.receipt, label: s.myOrders, onTap: () => _page(const OrdersScreen())),
            ),
          RoundButton(_sounds.on ? SIcon.volume : SIcon.volumeOff, label: _sounds.on ? s.soundOff : s.soundOn, color: Colors.white70, onTap: _flipSound),
          TextButton(onPressed: () => app.setLang(s.ar ? 'en' : 'ar'), child: Text(s.switchLanguage)),
        ],
      ),
      body: SafeArea(
        child: Column(children: [
          Expanded(child: _lines.isEmpty ? _welcome() : _conversation()),
          if (!widget.tab) ListenableBuilder(listenable: app.bag, builder: (_, __) => app.bag.isEmpty ? const SizedBox.shrink() : _tray()),
          _composer(),
        ]),
      ),
    );
  }

  Widget _welcome() => ListView(
        padding: const EdgeInsets.all(24),
        children: [
          const SizedBox(height: 24),
          Center(child: Image.asset(assetPath('mark.png'), width: 72, height: 72)),
          const SizedBox(height: 16),
          Text(s.welcome, textAlign: TextAlign.center, style: heading(24, ar: s.ar)),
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
    final other = _lines.where((l) => l.reply?.lang != null && l.reply!.lang != s.lang).firstOrNull;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (reply?.order != null)
        OrderCard(
          order: reply!.order!,
          strings: words,
          onOpen: () => _page(OrderScreen(track: reply.order!.track)),
        ),
      if (reply != null)
        for (final p in reply.products)
          ListenableBuilder(
            listenable: app.bag,
            builder: (_, __) => AnswerCard(product: p, strings: words, onOpen: () => _openProduct(p), onAdd: (size) => _add(p, size), inBag: app.bag.inBag(p.slug)),
          ),
      if (line.retry != null && last && !_busy)
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: OutlinedButton.icon(
            onPressed: () => _send(line.retry),
            style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: Colors.white),
            icon: const SportaIcon(SIcon.refresh, size: 18),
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
              onPressed: () => app.open(whatsappWith(reply!.whatsapp!, line.question)),
              style: FilledButton.styleFrom(backgroundColor: orange, foregroundColor: charcoal, minimumSize: const Size(0, 44)),
              icon: const SportaIcon(SIcon.whatsapp, size: 20, color: charcoal),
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
            onPressed: () => app.setLang(s.ar ? 'en' : 'ar'),
            style: TextButton.styleFrom(minimumSize: const Size(0, 44), foregroundColor: orange),
            icon: const SportaIcon(SIcon.globe, size: 18, color: orange),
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
        if (line.voted == false) TextButton(onPressed: () => app.open(whatsappWith(app.whatsapp, line.question)), child: Text(s.whatsapp)),
      ]);
    }
    return Row(children: [
      Flexible(child: Text(s.helpfulAsk, style: const TextStyle(color: muted))),
      IconButton(tooltip: s.helpful, onPressed: () => _vote(line, true), icon: const Icon(Icons.thumb_up_outlined, size: 20)),
      IconButton(tooltip: s.notHelpful, onPressed: () => _vote(line, false), icon: const Icon(Icons.thumb_down_outlined, size: 20)),
    ]);
  }

  /// The bag, when the chat is the whole app: how many pieces, and the way to it.
  Widget _tray() => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
        child: Container(
          padding: const EdgeInsetsDirectional.fromSTEB(16, 6, 6, 6),
          decoration: BoxDecoration(color: surface, borderRadius: BorderRadius.circular(18), border: Border.all(color: orange)),
          child: Row(children: [
            Expanded(child: Text(s.orderTray(app.bag.count), style: const TextStyle(fontWeight: FontWeight.w700))),
            FilledButton(onPressed: () => _page(const BagScreen()), style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), child: Text(s.reviewOrder)),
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
            icon: const SportaIcon(SIcon.arrowUp, size: 24, color: charcoal),
          ),
        ]),
      );
}
