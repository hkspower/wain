// The sample race's words, in both languages. Kept apart from the component
// so the English and Arabic pages read the same strings.

export type Lang = "en" | "ar";

export interface DemoCopy {
  title: string;
  lead: string;
  yourCar: string;
  car: string;
  rival: string;
  rivalCrew: string;
  length: string;
  lengthValue: string;
  start: string;
  controls: string;
  touch: string;
  keep: string;
  fullGame: string;
  tryAgain: string;
  pause: string;
  resume: string;
  toGo: string;
  you: string;
  won: string;
  lost: string;
  place: (p: 1 | 2) => string;
  time: string;
  topSpeed: string;
  kmh: string;
  resultLine: string;
  loading: string;
  noWebgl: string;
  noStorage: string;
  brake: string;
  throttle: string;
  steerLeft: string;
  steerRight: string;
}

export const DEMO_COPY: Record<Lang, DemoCopy> = {
  en: {
    title: "Night Racers: sample race",
    lead: "Two kilometres of Gulf Road against one rival, in the game's own engine. No account, and nothing is saved.",
    yourCar: "Your car",
    car: "Sharq Hatch",
    rival: "Rival",
    rivalCrew: "Abu Shanab, Salmiya Street Kings",
    length: "Length",
    lengthValue: "2 km, sprint",
    start: "Start the race",
    controls: "Keys: W or Up to accelerate, S or Down to brake, A and D to steer.",
    touch: "On a phone, use the pedals on the screen.",
    keep: "Every race starts the same. Nothing you do here is kept.",
    fullGame: "Play the full game",
    tryAgain: "Race again",
    pause: "Pause",
    resume: "Resume",
    toGo: "to go",
    you: "You",
    won: "You won",
    lost: "You lost",
    place: (p) => (p === 1 ? "1st place" : "2nd place"),
    time: "Time",
    topSpeed: "Top speed",
    kmh: "km/h",
    resultLine:
      "The full game has eight rivals, a garage to tune and buy from, and an online hub. This is the first two kilometres of it.",
    loading: "Loading the road...",
    noWebgl:
      "This browser could not start the race. It needs WebGL. Try another browser, or the full game.",
    noStorage:
      "This browser would not let the sample keep its own storage, so the race cannot start. Try another browser, or the full game.",
    brake: "Brake",
    throttle: "Throttle",
    steerLeft: "steer left",
    steerRight: "steer right",
  },
  ar: {
    title: "متسابقو الليل: سباق تجريبي",
    lead: "كيلومترين من شارع الخليج ضد منافس واحد، بمحرك اللعبة نفسه. بدون حساب، وما يتحفظ شي.",
    yourCar: "سيارتك",
    car: "شرق هاتش",
    rival: "المنافس",
    rivalCrew: "أبو شنب، Salmiya Street Kings",
    length: "المسافة",
    lengthValue: "كيلومترين، قصير",
    start: "ابدأ السباق",
    controls: "الأزرار: W أو السهم للأعلى للتسارع، S أو السهم للأسفل للفرامل، A و D للتوجيه.",
    touch: "على الجوال، استخدم الدوست على الشاشة.",
    keep: "كل سباق يبدأ مثل الثاني. ولا شي تسويه هنا ينحفظ.",
    fullGame: "العب اللعبة كاملة",
    tryAgain: "سباق ثاني",
    pause: "وقّف",
    resume: "كمّل",
    toGo: "متبقي",
    you: "أنت",
    won: "فزت",
    lost: "خسرت",
    place: (p) => (p === 1 ? "المركز الأول" : "المركز الثاني"),
    time: "الوقت",
    topSpeed: "أعلى سرعة",
    kmh: "كم/س",
    resultLine:
      "اللعبة كاملة فيها ثمانية منافسين، وكراج تعدّل فيه سياراتك وتشتري منه، وهب اونلاين. هذا أول كيلومترين منها.",
    loading: "جاري تحميل الطريق...",
    noWebgl:
      "المتصفح ما قدر يبدأ السباق. يحتاج WebGL. جرّب متصفح ثاني، أو اللعبة كاملة.",
    noStorage:
      "المتصفح ما خلّى السباق يسوي تخزين خاص فيه، فما يقدر يبدأ. جرّب متصفح ثاني، أو اللعبة كاملة.",
    brake: "فرامل",
    throttle: "دعسة",
    steerLeft: "توجيه لليسار",
    steerRight: "توجيه لليمين",
  },
};
