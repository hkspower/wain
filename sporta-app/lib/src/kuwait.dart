/// Arabic-Indic and Persian digits as ASCII, so a phone typed on an Arabic keyboard is read.
String toAsciiDigits(String input) {
  final out = StringBuffer();
  for (final r in input.runes) {
    if (r >= 0x0660 && r <= 0x0669) {
      out.writeCharCode(0x30 + r - 0x0660);
    } else if (r >= 0x06F0 && r <= 0x06F9) {
      out.writeCharCode(0x30 + r - 0x06F0);
    } else {
      out.writeCharCode(r);
    }
  }
  return out.toString();
}

/// ASCII digits as the Arabic text around them writes them.
String arabicDigits(Object v) => '$v'.replaceAllMapped(RegExp(r'\d'), (m) => '٠١٢٣٤٥٦٧٨٩'[int.parse(m[0]!)]);

/// The same rule as the website's normalisePhone: 8 digits starting 5, 6 or 9, with 965 in front. Null when it is not one.
String? normalisePhone(String input) {
  var d = toAsciiDigits(input).replaceAll(RegExp(r'\D'), '');
  if (d.startsWith('00965')) {
    d = d.substring(5);
  } else if (d.length == 11 && d.startsWith('965')) {
    d = d.substring(3);
  }
  return RegExp(r'^[569]\d{7}$').hasMatch(d) ? '965$d' : null;
}

/// A word as a search compares it: small letters, no Arabic marks, one spelling for the letters people type either way.
String foldText(String input) {
  final out = StringBuffer();
  for (final r in toAsciiDigits(input.toLowerCase()).runes) {
    if ((r >= 0x064B && r <= 0x065F) || r == 0x0640 || r == 0x0670) continue; // marks and the stretched line
    final c = switch (r) {
      0x0622 || 0x0623 || 0x0625 || 0x0671 => 0x0627, // آ أ إ ٱ
      0x0649 => 0x064A, // ى
      0x0629 => 0x0647, // ة
      0x0624 => 0x0648, // ؤ
      0x0626 => 0x064A, // ئ
      0x06A4 => 0x0641, // ڤ
      0x06AF || 0x063A => 0x0642, // گ غ as ق: ليغنز, ليقنز
      _ => r,
    };
    final word = (c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x7A) || (c >= 0x0620 && c <= 0x064A);
    out.writeCharCode(word ? c : 0x20);
  }
  return out.toString().replaceAll(RegExp(' +'), ' ').trim();
}
