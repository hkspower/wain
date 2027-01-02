// GENERATED — do not edit by hand.
// Produced by scripts/gen-landmarks.mjs from brand-source/landmarks/ (the
// web's src/lib/landmarks.g.ts lists the same eight). Re-run
// `npm run landmarks` after replacing a picture.

class LandmarkPicture {
  const LandmarkPicture(
    this.slug,
    this.asset, {
    required this.focusX,
    required this.focusY,
    required this.alt,
    required this.standIn,
    required this.cardAsset,
  });
  final String slug;
  final String asset;

  /// The card's strip, cut around the landmark when it was made: the web's card
  /// file.
  final String cardAsset;

  /// Where the landmark sits, as fractions of the picture's width and height.
  final double focusX, focusY;

  /// What the approved picture shows; only a place page's picture uses it.
  final String alt;

  /// A drawn placeholder rather than the approved picture.
  final bool standIn;
}

/// All eight, by slug.
const Map<String, LandmarkPicture> kLandmarkPictures = {
  'kuwait-towers': LandmarkPicture('kuwait-towers', 'assets/img/landmarks/kuwait-towers.webp', focusX: 0.5, focusY: 0.46, alt: 'أبراج الكويت الثلاثة على البحر وقت الغروب: واحد بكرتين، وواحد بكرة، والثالث رفيع بدون كرة', standIn: false, cardAsset: 'assets/img/landmarks/kuwait-towers-card.webp'),
  'liberation-tower': LandmarkPicture('liberation-tower', 'assets/img/landmarks/liberation-tower.webp', focusX: 0.5, focusY: 0.45, alt: 'برج التحرير وقت الغروب: برج نحيف بطابقين مدوّرين قريب من قمته، والبنايات تحته', standIn: false, cardAsset: 'assets/img/landmarks/liberation-tower-card.webp'),
  'grand-mosque': LandmarkPicture('grand-mosque', 'assets/img/landmarks/grand-mosque.webp', focusX: 0.4, focusY: 0.45, alt: 'المسجد الكبير وقت الغروب: مبنى بلون الرمل، فوقه قبّة بيضا، ومنارته واقفة بروحها يمّه', standIn: false, cardAsset: 'assets/img/landmarks/grand-mosque-card.webp'),
  'seif-palace': LandmarkPicture('seif-palace', 'assets/img/landmarks/seif-palace.webp', focusX: 0.5, focusY: 0.42, alt: 'قصر السيف وقت الغروب: برج الساعة بالبلاط الأزرق والقبّة الذهبية، وأقواس الطابوق الأصفر، والبحر وراه', standIn: false, cardAsset: 'assets/img/landmarks/seif-palace-card.webp'),
  'souq-al-mubarakiya': LandmarkPicture('souq-al-mubarakiya', 'assets/img/landmarks/souq-al-mubarakiya.webp', focusX: 0.5, focusY: 0.56, alt: 'ممر مسقوف بسوق المباركية: بهارات وتمر ودلال على الجنبين، واللمبات شغّالة', standIn: false, cardAsset: 'assets/img/landmarks/souq-al-mubarakiya-card.webp'),
  'marina-beach': LandmarkPicture('marina-beach', 'assets/img/landmarks/marina-beach.webp', focusX: 0.5, focusY: 0.52, alt: 'شاطئ المارينا وقت الغروب: رمل وممشى ونخل على البحر، واليخوت بعيد', standIn: false, cardAsset: 'assets/img/landmarks/marina-beach-card.webp'),
  'al-hamra-tower': LandmarkPicture('al-hamra-tower', 'assets/img/landmarks/al-hamra-tower.webp', focusX: 0.5, focusY: 0.45, alt: 'برج الحمراء وقت الغروب: برج كأنه ملفوف على روحه، أعلى من كل البنايات حواليه', standIn: false, cardAsset: 'assets/img/landmarks/al-hamra-tower-card.webp'),
  'sheikh-jaber-causeway': LandmarkPicture('sheikh-jaber-causeway', 'assets/img/landmarks/sheikh-jaber-causeway.webp', focusX: 0.5, focusY: 0.47, alt: 'جسر الشيخ جابر وقت الغروب: عمود مايل مثل الشراع ماسك الجسر بحباله، والبحر هادي تحته', standIn: false, cardAsset: 'assets/img/landmarks/sheikh-jaber-causeway-card.webp'),
};

/// The home screen's slideshow, in the order it plays.
final List<LandmarkPicture> kLandmarks = [
  kLandmarkPictures['kuwait-towers']!,
  kLandmarkPictures['liberation-tower']!,
  kLandmarkPictures['grand-mosque']!,
  kLandmarkPictures['seif-palace']!,
  kLandmarkPictures['souq-al-mubarakiya']!,
  kLandmarkPictures['marina-beach']!,
];
