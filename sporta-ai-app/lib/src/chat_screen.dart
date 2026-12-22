import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'cards.dart';
import 'strings.dart';

const orange = Color(0xFFFF7B17);
const charcoal = Color(0xFF171A1E);
const surface = Color(0xFF222630);

const whatsappUrl = 'https://wa.me/96522091914';

Future<void> openExternal(String url) async {
  await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
}

/// One line of the conversation.
class Line {
  Line.me(this.text) : mine = true, reply = null, question = null, retry = null;
  Line.answer(Reply r, this.question) : mine = false, text = r.text, reply = r, retry = null;
  Line.failure(this.text, this.retry) : mine = false, reply = null, question = null;

  final bool mine;
  final String text;
  final Reply? reply;
  final String? question; // what a vote sends back
  final String? retry; // the question to ask again
  bool? voted;
}

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, required this.api, required this.strings, required this.onToggleLanguage, this.open = openExternal});

  final SportaApi api;
  final S strings;
  final VoidCallback onToggleLanguage;
  final Future<void> Function(String url) open;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _box = TextEditingController();
  final _scroll = ScrollController();
  final _lines = <Line>[];
  bool _busy = false;

  S get s => widget.strings;

  @override
  void dispose() {
    _box.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _send([String? text]) async {
    final msg = (text ?? _box.text).trim();
    if (msg.isEmpty || _busy) return;
    setState(() {
      if (_lines.isNotEmpty && _lines.last.retry != null) _lines.removeLast();
      if (_lines.isEmpty || !_lines.last.mine || _lines.last.text != msg) _lines.add(Line.me(msg));
      _busy = true;
      _box.clear();
    });
    _toEnd();
    Line answer;
    try {
      answer = Line.answer(await widget.api.ask(msg.length > 500 ? msg.substring(0, 500) : msg, s.lang), msg);
    } on AskException catch (e) {
      answer = Line.failure(s.failure(e.why.name), msg);
    }
    if (!mounted) return;
    setState(() {
      _lines.add(answer);
      _busy = false;
    });
    _toEnd();
  }

  void _toEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
      }
    });
  }

  void _vote(Line line, bool helpful) {
    setState(() => line.voted = helpful);
    widget.api.vote(helpful: helpful, question: line.question!, answer: line.text, lang: s.lang);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Row(children: [
          Image.asset('assets/mark.png', width: 28, height: 28),
          const SizedBox(width: 10),
          Text(s.title, style: const TextStyle(fontWeight: FontWeight.w800)),
        ]),
        actions: [TextButton(onPressed: widget.onToggleLanguage, child: Text(s.switchLanguage))],
      ),
      body: SafeArea(
        child: Column(children: [
          Expanded(child: _lines.isEmpty ? _welcome() : _conversation()),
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
          Text(s.greeting, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white70, height: 1.5)),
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
        padding: const EdgeInsets.all(16),
        itemCount: _lines.length + (_busy ? 1 : 0),
        itemBuilder: (context, i) {
          if (i == _lines.length) {
            return Align(
              alignment: AlignmentDirectional.centerStart,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: orange)),
                  const SizedBox(width: 10),
                  Text('${s.thinking}…', style: const TextStyle(color: Colors.white70)),
                ]),
              ),
            );
          }
          return _line(_lines[i], last: i == _lines.length - 1);
        },
      );

  Widget _line(Line line, {required bool last}) {
    final bubble = Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.85),
      decoration: BoxDecoration(color: line.mine ? orange : surface, borderRadius: BorderRadius.circular(16)),
      child: SelectableText(line.text, style: TextStyle(color: line.mine ? charcoal : Colors.white, height: 1.5)),
    );
    if (line.mine) return Align(alignment: AlignmentDirectional.centerEnd, child: bubble);
    final reply = line.reply;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Align(alignment: AlignmentDirectional.centerStart, child: bubble),
      if (reply?.order != null) OrderCard(order: reply!.order!, strings: s, onOpen: () {
        Clipboard.setData(ClipboardData(text: reply.order!.track));
        widget.open('${widget.api.base}/track');
      }),
      if (reply != null)
        for (final p in reply.products)
          ProductCard(product: p, strings: s, imageUrl: p.image == null ? null : widget.api.absolute(p.image!), onOpen: () => widget.open(widget.api.absolute(p.url))),
      if (line.retry != null && last && !_busy)
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: OutlinedButton.icon(onPressed: () => _send(line.retry), icon: const Icon(Icons.refresh), label: Text(s.retry)),
        ),
      if (line.question != null && last && !_busy) _feedback(line),
    ]);
  }

  Widget _feedback(Line line) {
    if (line.voted != null) {
      return Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, children: [
        Text(s.thanks, style: const TextStyle(color: Colors.white70)),
        if (line.voted == false)
          TextButton(onPressed: () => widget.open(whatsappUrl), child: Text(s.whatsapp)),
      ]);
    }
    return Row(children: [
      Text(s.helpfulAsk, style: const TextStyle(color: Colors.white70)),
      IconButton(tooltip: s.helpful, onPressed: () => _vote(line, true), icon: const Icon(Icons.thumb_up_outlined, size: 20)),
      IconButton(tooltip: s.notHelpful, onPressed: () => _vote(line, false), icon: const Icon(Icons.thumb_down_outlined, size: 20)),
    ]);
  }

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
