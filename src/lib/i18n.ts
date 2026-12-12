// Arabic strings for the website's /ar pages and the header and footer when
// they are read in Arabic. The English site keeps its own strings in place.
// The game's own copy is bilingual already, in src/lib/gameSite.ts.

export const AR = {
  nav: {
    places: "الأماكن",
    game: "اللعبة",
    race: "سباق",
    hub: "الهب",
    about: "عن اللعبة",
    play: "العب الآن",
    menu: "القائمة",
    switchTo: "English",
    switchLabel: "English",
  },
  footer: {
    play: "العب",
    game: "اللعبة",
    about: "عن اللعبة",
    tagline: "شارع الخليج، بعد منتصف الليل",
    madeIn: "صُنع بحب في الكويت",
    rights: "جميع الحقوق محفوظة",
  },
  home: {
    kicker: "🇰🇼 الكويت · من منتصف الليل إلى ٥:٥٠",
    title: "متسابقو الليل.",
    titleAccent: "الشارع لك.",
    lead: "سباق في شارع الخليج بعد منتصف الليل.",
    play: "العب الآن",
    about: "عن اللعبة",
    facts: ["٨٫٥ كم لفة الشارع", "في المتصفح، بلا تثبيت", "سباقات أونلاين مع الأصدقاء"],
    fromRoad: "من الطريق",
    fromRoadBody: "لقطات حقيقية من اللعبة، لا تصاميم.",
    howTitle: "كيف تبدأ",
  },
  about: {
    title: "ما هي متسابقو الليل؟",
    p1: "متسابقو الليل (Night Racers) لعبة سباق شوارع تدور على شارع الخليج في الكويت، حيث تستمر المدينة في الحركة بعد أن يُفترض أن تهدأ حركة المرور: الخليج العربي بعد الظهر لا يشبه ليله.",
    p2: "تسابق خصومك من الكورنيش إلى الأبراج، وتكسب سياراتهم وفرقهم، وتبني سيارتك من المحركات والعوادم والطلاء. الطريق حقيقي، من السالمية إلى الأبراج، والأضواء مشتعلة.",
    p3: "تعمل في المتصفح بلا أي تثبيت. وإلى جانب اللعبة، يرشدك دليل الأماكن إلى المواقع التي ألهمت هذا الشارع.",
    cards: [
      { emoji: "🌙", title: "وقت حقيقي", text: "السماء فوق شارع الخليج هي السماء الحقيقية، والسباق يفتح من منتصف الليل." },
      { emoji: "💡", title: "غمّض لتتحدّى", text: "غمّض أضواءك لخصم يستحق، واتفقا على المسافة والمبلغ، وخلّصوها." },
      { emoji: "🗣️", title: "عربي وإنجليزي", text: "اللعبة والموقع باللغتين، جنبا إلى جنب." },
    ],
    start: "ابدأ اللعب",
  },
  explore: {
    title: "أماكن على طريق الخليج",
    sub: "١٢ مكانا تستاهل المشوار في الكويت، قبل السباق أو بعد منتصف الليل.",
    more: "اقرأ المزيد",
    back: "→ الأماكن",
  },
  place: {
    crumb: "الأماكن",
    highlights: "أبرز ما فيه",
    bestTime: "أفضل وقت للزيارة",
    price: "مستوى السعر",
    priceNames: ["اقتصادي", "متوسط", "تدلّل"],
    kd: "د.ك",
    more: "المزيد في",
    back: "→ العودة إلى الأماكن",
    rating: "التقييم",
  },
  notFound: "الصفحة غير موجودة",
};

export const AR_CATEGORIES: Record<string, { name: string; blurb: string }> = {
  Landmarks: { name: "معالم", blurb: "أيقونات أفق الكويت" },
  "Food & Cafés": { name: "مطاعم ومقاهٍ", blurb: "من المطبّق إلى القهوة المختصة" },
  Shopping: { name: "تسوق", blurb: "مراكز تسوق وأسواق وبوتيكات" },
  "Beaches & Outdoors": { name: "شواطئ وطبيعة", blurb: "شمس وبحر ومساحات خضراء" },
  Culture: { name: "ثقافة", blurb: "متاحف ومسارح وتراث" },
  Family: { name: "للعائلة", blurb: "متعة لكل الأعمار" },
};

export const AR_AREAS: Record<string, string> = {
  "Kuwait City": "مدينة الكويت",
  Salmiya: "السالمية",
  "Al Rai": "الرِّقّي",
  Qadsiya: "القادسية",
  Jabriya: "الجابرية",
  "Arabian Gulf": "الخليج العربي",
  "Gulf Road": "شارع الخليج",
};
