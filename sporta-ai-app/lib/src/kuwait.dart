/// The six governorates the shop delivers to (the same ids as the website's checkout and store.php).
class Governorate {
  const Governorate(this.id, this.en, this.ar);

  final String id;
  final String en;
  final String ar;

  String name(bool arabic) => arabic ? ar : en;
}

const governorates = [
  Governorate('capital', 'Capital', 'العاصمة'),
  Governorate('hawalli', 'Hawalli', 'حولي'),
  Governorate('farwaniya', 'Farwaniya', 'الفروانية'),
  Governorate('mubarak-al-kabeer', 'Mubarak Al-Kabeer', 'مبارك الكبير'),
  Governorate('ahmadi', 'Ahmadi', 'الأحمدي'),
  Governorate('jahra', 'Jahra', 'الجهراء'),
];

Governorate? governorateById(String id) {
  for (final g in governorates) {
    if (g.id == id) return g;
  }
  return null;
}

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
