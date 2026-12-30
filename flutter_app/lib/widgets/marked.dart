import 'package:flutter/material.dart';

import '../data/search.dart' show normalise;
import '../theme/colors.dart';

final _notWord = RegExp(r'[^\p{L}\p{N}]', unicode: true);

/// A line with the words the search matched on the sun, so a result says why it
/// came back (`Marked` in SearchResults.tsx, over the web's `highlight`).
class Marked extends StatelessWidget {
  final String text;
  final List<String> matched;
  final TextStyle style;
  final int maxLines;
  const Marked(
    this.text, {
    super.key,
    required this.matched,
    required this.style,
    this.maxLines = 1,
  });

  bool _hit(String word) {
    final n = normalise(word.replaceAll(_notWord, ''));
    return n.length > 1 &&
        matched.any((m) => n == m || n.startsWith(m) || m.startsWith(n));
  }

  @override
  Widget build(BuildContext context) => Text.rich(
    TextSpan(
      children: [
        // Kept with its spaces, so the line reads as it was written.
        for (final m in RegExp(r'\s+|\S+').allMatches(text))
          TextSpan(
            text: m[0],
            style: matched.isNotEmpty && _hit(m[0]!)
                ? const TextStyle(
                    backgroundColor: WainColors.sun200,
                    color: WainColors.ink900,
                  )
                : null,
          ),
      ],
    ),
    style: style,
    maxLines: maxLines,
    overflow: TextOverflow.ellipsis,
  );
}
