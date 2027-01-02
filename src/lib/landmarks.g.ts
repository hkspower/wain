// GENERATED — do not edit by hand.
// Produced by scripts/gen-landmarks.mjs from brand-source/landmarks/; why the
// masters are what they are, and what «stand-in» means, is in that script.
// Re-run `npm run landmarks` after replacing a picture.
//
// Server only: the page tops are rendered on the server. The cards' strips are in
// landmark-cards.g.ts, the slideshow's in landmark-slides.g.ts.

export type LandmarkSource = "ai" | "stand-in";

export interface LandmarkPicture {
  slug: string;
  avif: string;
  webp: string;
  src: string;
  width: number;
  height: number;
  /** Where the landmark sits, as fractions of the picture's width and height. */
  focus: readonly [number, number];
  /** What the approved picture shows; only a place page's picture uses it. */
  alt: string;
  source: LandmarkSource;
}

export const LANDMARKS: readonly LandmarkPicture[] = [
  {
    slug: "kuwait-towers",
    avif: "/home/landmarks/kuwait-towers-1d24d1e1ab-480.avif 480w, /home/landmarks/kuwait-towers-1d24d1e1ab-960.avif 960w, /home/landmarks/kuwait-towers-1d24d1e1ab-1440.avif 1440w",
    webp: "/home/landmarks/kuwait-towers-1d24d1e1ab-480.webp 480w, /home/landmarks/kuwait-towers-1d24d1e1ab-960.webp 960w, /home/landmarks/kuwait-towers-1d24d1e1ab-1440.webp 1440w",
    src: "/home/landmarks/kuwait-towers-1d24d1e1ab-960.webp",
    width: 960,
    height: 640,
    focus: [0.5, 0.46],
    alt: "أبراج الكويت الثلاثة على البحر وقت الغروب: واحد بكرتين، وواحد بكرة، والثالث رفيع بدون كرة",
    source: "ai",
  },
  {
    slug: "liberation-tower",
    avif: "/home/landmarks/liberation-tower-c63c15d417-480.avif 480w, /home/landmarks/liberation-tower-c63c15d417-960.avif 960w, /home/landmarks/liberation-tower-c63c15d417-1440.avif 1440w",
    webp: "/home/landmarks/liberation-tower-c63c15d417-480.webp 480w, /home/landmarks/liberation-tower-c63c15d417-960.webp 960w, /home/landmarks/liberation-tower-c63c15d417-1440.webp 1440w",
    src: "/home/landmarks/liberation-tower-c63c15d417-960.webp",
    width: 960,
    height: 640,
    focus: [0.5, 0.45],
    alt: "برج التحرير وقت الغروب: برج نحيف بطابقين مدوّرين قريب من قمته، والبنايات تحته",
    source: "ai",
  },
  {
    slug: "grand-mosque",
    avif: "/home/landmarks/grand-mosque-0e9f115e62-480.avif 480w, /home/landmarks/grand-mosque-0e9f115e62-960.avif 960w, /home/landmarks/grand-mosque-0e9f115e62-1440.avif 1440w",
    webp: "/home/landmarks/grand-mosque-0e9f115e62-480.webp 480w, /home/landmarks/grand-mosque-0e9f115e62-960.webp 960w, /home/landmarks/grand-mosque-0e9f115e62-1440.webp 1440w",
    src: "/home/landmarks/grand-mosque-0e9f115e62-960.webp",
    width: 960,
    height: 640,
    focus: [0.4, 0.45],
    alt: "المسجد الكبير وقت الغروب: مبنى بلون الرمل، فوقه قبّة بيضا، ومنارته واقفة بروحها يمّه",
    source: "ai",
  },
  {
    slug: "seif-palace",
    avif: "/home/landmarks/seif-palace-aeace6157c-480.avif 480w, /home/landmarks/seif-palace-aeace6157c-960.avif 960w, /home/landmarks/seif-palace-aeace6157c-1440.avif 1440w",
    webp: "/home/landmarks/seif-palace-aeace6157c-480.webp 480w, /home/landmarks/seif-palace-aeace6157c-960.webp 960w, /home/landmarks/seif-palace-aeace6157c-1440.webp 1440w",
    src: "/home/landmarks/seif-palace-aeace6157c-960.webp",
    width: 960,
    height: 640,
    focus: [0.5, 0.42],
    alt: "قصر السيف وقت الغروب: برج الساعة بالبلاط الأزرق والقبّة الذهبية، وأقواس الطابوق الأصفر، والبحر وراه",
    source: "ai",
  },
  {
    slug: "souq-al-mubarakiya",
    avif: "/home/landmarks/souq-al-mubarakiya-5e22cda677-480.avif 480w, /home/landmarks/souq-al-mubarakiya-5e22cda677-960.avif 960w, /home/landmarks/souq-al-mubarakiya-5e22cda677-1440.avif 1440w",
    webp: "/home/landmarks/souq-al-mubarakiya-5e22cda677-480.webp 480w, /home/landmarks/souq-al-mubarakiya-5e22cda677-960.webp 960w, /home/landmarks/souq-al-mubarakiya-5e22cda677-1440.webp 1440w",
    src: "/home/landmarks/souq-al-mubarakiya-5e22cda677-960.webp",
    width: 960,
    height: 640,
    focus: [0.5, 0.56],
    alt: "ممر مسقوف بسوق المباركية: بهارات وتمر ودلال على الجنبين، واللمبات شغّالة",
    source: "ai",
  },
  {
    slug: "marina-beach",
    avif: "/home/landmarks/marina-beach-7e5a14f0ce-480.avif 480w, /home/landmarks/marina-beach-7e5a14f0ce-960.avif 960w, /home/landmarks/marina-beach-7e5a14f0ce-1440.avif 1440w",
    webp: "/home/landmarks/marina-beach-7e5a14f0ce-480.webp 480w, /home/landmarks/marina-beach-7e5a14f0ce-960.webp 960w, /home/landmarks/marina-beach-7e5a14f0ce-1440.webp 1440w",
    src: "/home/landmarks/marina-beach-7e5a14f0ce-960.webp",
    width: 960,
    height: 640,
    focus: [0.5, 0.52],
    alt: "شاطئ المارينا وقت الغروب: رمل وممشى ونخل على البحر، واليخوت بعيد",
    source: "ai",
  },
  {
    slug: "al-hamra-tower",
    avif: "/home/landmarks/al-hamra-tower-ac944cf3d7-480.avif 480w, /home/landmarks/al-hamra-tower-ac944cf3d7-960.avif 960w, /home/landmarks/al-hamra-tower-ac944cf3d7-1440.avif 1440w",
    webp: "/home/landmarks/al-hamra-tower-ac944cf3d7-480.webp 480w, /home/landmarks/al-hamra-tower-ac944cf3d7-960.webp 960w, /home/landmarks/al-hamra-tower-ac944cf3d7-1440.webp 1440w",
    src: "/home/landmarks/al-hamra-tower-ac944cf3d7-960.webp",
    width: 960,
    height: 640,
    focus: [0.5, 0.45],
    alt: "برج الحمراء وقت الغروب: برج كأنه ملفوف على روحه، أعلى من كل البنايات حواليه",
    source: "ai",
  },
  {
    slug: "sheikh-jaber-causeway",
    avif: "/home/landmarks/sheikh-jaber-causeway-da1ce140d8-480.avif 480w, /home/landmarks/sheikh-jaber-causeway-da1ce140d8-960.avif 960w, /home/landmarks/sheikh-jaber-causeway-da1ce140d8-1440.avif 1440w",
    webp: "/home/landmarks/sheikh-jaber-causeway-da1ce140d8-480.webp 480w, /home/landmarks/sheikh-jaber-causeway-da1ce140d8-960.webp 960w, /home/landmarks/sheikh-jaber-causeway-da1ce140d8-1440.webp 1440w",
    src: "/home/landmarks/sheikh-jaber-causeway-da1ce140d8-960.webp",
    width: 960,
    height: 640,
    focus: [0.5, 0.47],
    alt: "جسر الشيخ جابر وقت الغروب: عمود مايل مثل الشراع ماسك الجسر بحباله، والبحر هادي تحته",
    source: "ai",
  },
];
