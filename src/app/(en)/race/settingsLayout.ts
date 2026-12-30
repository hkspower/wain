// The settings screen's words and its layout, kept out of the markup.
//
// Every stored setting belongs to exactly one group here. A group's
// `keys` are what its reset puts back to DEFAULT_SETTINGS, so the layout
// and the reset cannot disagree. tests/settings-screen.mjs holds this file
// to the real settings: every key covered once, every option a value the
// game accepts, every line of copy in both languages.
//
// Arabic is written in the game's own spellings (بريك, تواير, نيترو) and
// set with the .grn-ar class wherever it sits in a tracked label.

import type { Settings, ClusterTheme, Comfort, SpeedUnit } from "@/game/settings";
import type { Resolution } from "@/game/render";
import type { CameraView } from "@/game/views";
import type { PadAction } from "@/game/pads";

export interface Bi {
  en: string;
  ar: string;
}

export type GroupId = "sound" | "picture" | "scene" | "driving" | "controls" | "access" | "account";

export interface GroupDef {
  id: GroupId;
  /** Full heading. */
  title: Bi;
  /** Short name for the jump bar. */
  short: Bi;
  intro: Bi;
  /** Every stored setting this group owns. Reset puts these back. */
  keys: (keyof Settings)[];
}

/** In the order a player is most likely to change them. */
export const GROUPS: readonly GroupDef[] = [
  {
    id: "sound",
    title: { en: "Sound", ar: "الصوت" },
    short: { en: "Sound", ar: "الصوت" },
    intro: { en: "How loud the soundtrack and the race are.", ar: "قوة الموسيقى وأصوات السباق." },
    keys: ["musicVolume", "sfxVolume"],
  },
  {
    id: "picture",
    title: { en: "Picture", ar: "الصورة" },
    short: { en: "Picture", ar: "الصورة" },
    intro: { en: "What the race looks like, and how smoothly it runs.", ar: "شكل السباق، وسلاسة تشغيله." },
    keys: ["quality", "resolution", "frameCap"],
  },
  {
    id: "scene",
    title: { en: "Scene and light", ar: "المشهد والإضاءة" },
    short: { en: "Scene", ar: "المشهد" },
    intro: {
      en: "The time of day, the weather, and how the picture is lit and coloured.",
      ar: "وقت اليوم والطقس، وإضاءة الصورة وألوانها.",
    },
    keys: ["sky", "weather", "autoExposure", "exposure", "brightness", "contrast", "highlights", "saturation"],
  },
  {
    id: "driving",
    title: { en: "Driving display", ar: "شاشة القيادة" },
    short: { en: "Driving", ar: "القيادة" },
    intro: { en: "What you see while you drive.", ar: "ما تراه أثناء القيادة." },
    keys: ["cameraView", "speedUnit", "clusterTheme"],
  },
  {
    id: "controls",
    title: { en: "Controls and feedback", ar: "التحكم والاهتزاز" },
    short: { en: "Controls", ar: "التحكم" },
    intro: {
      en: "Vibration, and the keys and buttons for each device.",
      ar: "الاهتزاز، والمفاتيح والأزرار لكل جهاز.",
    },
    // ps5Pads has no row: it was hidden on purpose (see HIDDEN_KEYS), but
    // it still belongs to a group so a reset here clears it too.
    keys: ["haptics", "ps5Pads"],
  },
  {
    id: "access",
    title: { en: "Accessibility", ar: "إمكانية الوصول" },
    short: { en: "Access", ar: "الوصول" },
    intro: {
      en: "Options for seeing, reading and feeling the game.",
      ar: "خيارات لتسهيل الرؤية والقراءة والتجربة.",
    },
    keys: ["reducedMotion", "colorBlindSafe", "largeHud", "comfort"],
  },
  {
    id: "account",
    title: { en: "Account and data", ar: "الحساب والبيانات" },
    short: { en: "Account", ar: "الحساب" },
    intro: { en: "Where your profile is kept.", ar: "أين يُحفظ ملفك الشخصي." },
    keys: [],
  },
];

/** A stored setting with no row on the screen, and the reason. */
export const HIDDEN_KEYS: ReadonlyArray<{ key: keyof Settings; why: string }> = [
  {
    key: "ps5Pads",
    why: "The PlayStation touch layout was switched off on purpose (commit cbe7addf). The setting still works if it is set.",
  },
];

/** One choice on a row. `en` and `ar` are the names; hints are optional. */
export interface Opt<V> {
  value: V;
  en: string;
  ar: string;
  hint?: Bi;
  /** A colour dot for the lamp options. */
  swatch?: string;
}

export const QUALITY_OPTIONS: readonly Opt<Settings["quality"]>[] = [
  { value: "auto", en: "Auto", ar: "تلقائي", hint: { en: "Full effects, lowered if frames drop", ar: "المؤثرات كاملة، وتُخفَّض إذا نزلت الإطارات" } },
  { value: "ultra", en: "Ultra", ar: "فائقة", hint: { en: "Shadows from every street lamp as well", ar: "ظلال من كل أعمدة الإنارة أيضا" } },
  { value: "high", en: "High", ar: "عالية", hint: { en: "Glow, and shadows from the moon and headlights", ar: "توهج، وظلال من القمر والمصابيح الأمامية" } },
  { value: "balanced", en: "Balanced", ar: "متوازنة", hint: { en: "Like High, with fewer smoke puffs and native capped", ar: "مثل العالية، بدخان أقل وحد للدقة الأصلية" } },
  { value: "battery", en: "Battery", ar: "توفير البطارية", hint: { en: "No glow or shadows, and native capped", ar: "بلا توهج أو ظلال، وحد للدقة الأصلية" } },
];

/** Labels only: the lines of each resolution come from RESOLUTIONS. */
export const RESOLUTION_AR: Readonly<Record<string, string>> = {
  native: "الأصلية",
  "2160": "4K UHD",
  "1440": "1440p",
  "1080": "Full HD",
  "720": "HD",
};
export const RESOLUTION_HINT_AR: Readonly<Record<string, string>> = {
  native: "بكسل واحد لكل بكسل في الشاشة",
  "2160": "2160 سطرا، و3840×2160 على شاشة 16:9",
  "1440": "2560×1440 على شاشة 16:9",
  "1080": "1920×1080 على شاشة 16:9",
  "720": "1280×720 لأجهزة ضعيفة",
};

export const FRAME_OPTIONS: readonly Opt<Settings["frameCap"]>[] = [
  { value: "display", en: "Display", ar: "الشاشة", hint: { en: "Your screen's own rate", ar: "معدل شاشتك" } },
  { value: "vrr", en: "G-Sync", ar: "G-Sync", hint: { en: "A few frames under your screen's rate", ar: "أقل بقليل من معدل شاشتك" } },
  { value: 240, en: "240", ar: "fps" },
  { value: 165, en: "165", ar: "fps" },
  { value: 144, en: "144", ar: "fps" },
  { value: 120, en: "120", ar: "fps" },
  { value: 60, en: "60", ar: "fps" },
  { value: 30, en: "30", ar: "fps" },
];

export const SKY_OPTIONS: readonly Opt<Settings["sky"]>[] = [
  { value: "night", en: "Midnight", ar: "منتصف الليل", hint: { en: "Sodium lamps and a full sky of stars", ar: "مصابيح الصوديوم وسماء مليئة بالنجوم" } },
  { value: "dawn", en: "First light", ar: "الفجر", hint: { en: "Sunrise on the horizon, stars fading", ar: "شروق على الأفق، والنجوم تتلاشى" } },
  { value: "noon", en: "High sun", ar: "الظهيرة", hint: { en: "Daylight over the bay, lamps off", ar: "ضوء النهار فوق الخليج، والمصابيح مطفأة" } },
  { value: "dusk", en: "Maghrib", ar: "المغرب", hint: { en: "The sun going down behind the towers", ar: "الشمس تغيب خلف الأبراج" } },
  { value: "cycle", en: "Full cycle", ar: "دورة كاملة", hint: { en: "The clock runs: a whole day every 16 minutes", ar: "الساعة تمشي: يوم كامل كل 16 دقيقة" } },
  { value: "kuwait", en: "Live time", ar: "التوقيت الحي", hint: { en: "The real sky over the Gulf Road, right now", ar: "السماء الحقيقية فوق شارع الخليج الآن" } },
];

export const WEATHER_OPTIONS: readonly Opt<Settings["weather"]>[] = [
  { value: "clear", en: "Clear", ar: "صحو", hint: { en: "Dry road, full grip", ar: "طريق جاف وتماسك كامل" } },
  { value: "shower", en: "Shower", ar: "زخات مطر", hint: { en: "A damp road. Grip drops by a third once it soaks.", ar: "طريق رطب. يقل التماسك بالثلث بعد أن يتشبع." } },
  { value: "downpour", en: "Downpour", ar: "وابل", hint: { en: "Standing water that stays for a quarter of an hour", ar: "مياه تتجمع على الطريق وتبقى ربع ساعة" } },
];

/** Labels only: the names and lines of each view come from VIEWS. */
export const CAMERA_AR: Readonly<Record<CameraView, string>> = {
  chase: "مطاردة",
  close: "قريبة",
  bonnet: "من الغطاء",
  bumper: "من الصدام",
  cockpit: "من المقصورة",
};

export const SPEED_OPTIONS: readonly Opt<SpeedUnit>[] = [
  { value: "kmh", en: "km/h", ar: "كم/ساعة" },
  { value: "mph", en: "mph", ar: "ميل/ساعة" },
];

export const CLUSTER_OPTIONS: readonly (Opt<ClusterTheme> & { swatch: string })[] = [
  { value: "sodium", en: "Sodium", ar: "صوديوم", swatch: "#f5a524", hint: { en: "Amber, like old street lamps", ar: "كهرماني مثل أعمدة الإنارة القديمة" } },
  { value: "ice", en: "Ice", ar: "جليدي", swatch: "#5cc8ff", hint: { en: "Cool blue", ar: "أزرق بارد" } },
  { value: "neon", en: "Neon", ar: "نيون", swatch: "#3dff9e", hint: { en: "Bright green", ar: "أخضر ساطع" } },
];

export const COMFORT_OPTIONS: readonly Opt<Comfort>[] = [
  { value: "dark", en: "Dark", ar: "داكنة" },
  { value: "light", en: "Light", ar: "فاتحة" },
];

/** Arabic names for the pad's own actions, by id. The English and the
 *  glyphs come from PAD_ACTIONS, so the screen cannot disagree with the
 *  buttons the engine reads. */
export const PAD_AR: Readonly<Record<PadAction["id"], string>> = {
  steer: "توجيه",
  throttle: "الغاز",
  brake: "بريك",
  nos: "نيترو",
  drift: "انجراف / بريك يدوي",
  flash: "وميض للتحدي",
  highBeam: "الضوء العالي",
  horn: "البوق",
  sizeUp: "قراءة المنافس",
  paint: "ورشة الطلاء",
  pause: "وقفة أو تخطي",
};

/** The keyboard, as it is bound today. Checked against the engine and the
 *  race keys in RaceClient when this table was written. */
export const KEY_REFERENCE: ReadonlyArray<{ keys: string; en: string; ar: string }> = [
  { keys: "W  /  ↑", en: "Accelerate", ar: "تسارع" },
  { keys: "S  /  ↓", en: "Brake", ar: "بريك" },
  { keys: "A  D", en: "Steer", ar: "توجيه" },
  { keys: "Space", en: "Drift", ar: "انجراف" },
  { keys: "N", en: "NOS", ar: "نيترو" },
  { keys: "F", en: "Flash to challenge", ar: "وميض للتحدي" },
  { keys: "L", en: "High beam", ar: "الضوء العالي" },
  { keys: "H", en: "Horn", ar: "البوق" },
  { keys: "C", en: "Camera view", ar: "تغيير الكاميرا" },
  { keys: "Tab", en: "Rival card", ar: "بطاقة المنافس" },
  { keys: "P", en: "Paint shop", ar: "ورشة الطلاء" },
  { keys: "T", en: "Quick chat", ar: "رسائل سريعة" },
  { keys: "M  /  B", en: "Mute sound / music", ar: "كتم الصوت / الموسيقى" },
  { keys: "Esc", en: "Pause and settings", ar: "وقفة وإعدادات" },
];

/** Long explanations, behind a "More" disclosure so each setting keeps
 *  to one line. */
export const DETAILS: Readonly<Record<"quality" | "resolution" | "frame" | "camera", Bi>> = {
  quality: {
    en: "Auto measures your frame rate for a few seconds and drops glow and shadows if the device cannot hold it. Balanced and Battery also cap Native. Whatever tier you choose, a resolution you pick under Resolution is kept.",
    ar: "التلقائي يقيس معدل الإطارات لبضع ثوان، ويخفض التوهج والظلال إذا لم يستطع الجهاز مواكبتها. المتوازنة وتوفير البطارية تحدان الدقة الأصلية أيضا. أيّا كان المستوى، تبقى الدقة التي تختارها.",
  },
  resolution: {
    en: "Native is one drawn pixel for each pixel of your display: 4K on a 4K panel, and only in fullscreen. The other choices are fixed line counts that fit your window's shape. Choose one above your screen for a smoother picture, or below it for more frames.",
    ar: "الأصلية تعني بكسلا مرسوما لكل بكسل في شاشتك: 4K على شاشة 4K، وفي ملء الشاشة فقط. الخيارات الأخرى عدد أسطر ثابت يناسب شكل نافذتك. اختر دقة أعلى من شاشتك لصورة أنعم، أو أقل منها لإطارات أكثر.",
  },
  frame: {
    en: "Browsers lock drawing to your screen's refresh rate and offer no way to switch that off, so a cap is the only pacing control here. G-Sync sits a few frames under the rate, which keeps a variable-refresh screen inside its window.",
    ar: "المتصفحات تقفل الرسم على معدل تحديث شاشتك ولا تتيح إيقاف ذلك، لذلك الحد هو التحكم الوحيد هنا. وضع G-Sync يبقى أقل بقليل من المعدل، فتبقى الشاشة متغيرة التحديث ضمن نطاقها.",
  },
  camera: {
    en: "Chase and Close follow the road, so the car turns inside the shot and you can see what it is doing. Bonnet, Bumper and Cockpit are bolted to the car, so they dive under braking and point where the car points.",
    ar: "المطاردة والقريبة تتبعان الطريق، فتدور السيارة داخل الإطار ويظهر ما تفعله. الغطاء والصدام والمقصورة مثبتة على السيارة، فتنحني عند الكبح وتتجه حيث تتجه السيارة.",
  },
};

/** The camera views' lines in Arabic. The English names and lines come
 *  from VIEWS, which is where the game keeps them. */
export const CAMERA_HINT_AR: Readonly<Record<CameraView, string>> = {
  chase: "خلف السيارة ومرتفعة، والسيارة كاملة في الإطار",
  close: "ملتصقة خلف صندوق السيارة",
  bonnet: "فوق الغطاء، أمام الزجاج الأمامي",
  bumper: "عند الأنف، على بعد يد من الإسفلت",
  cockpit: "رؤية السائق من فوق المقود",
};

/** Copy that is not tied to one setting. */
export const COPY = {
  title: { en: "Settings", ar: "الإعدادات" },
  timeHead: { en: "Time and weather", ar: "الوقت والطقس" },
  colourHead: { en: "Colour and light", ar: "اللون والإضاءة" },
  done: { en: "DONE", ar: "تم" },
  reset: { en: "Reset", ar: "إعادة الضبط" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  atDefaults: { en: "At defaults", ar: "على الافتراضي" },
  defaultTag: { en: "Default", ar: "الافتراضي" },
  on: { en: "On", ar: "تشغيل" },
  off: { en: "Off", ar: "إيقاف" },
  more: { en: "More", ar: "المزيد" },
  keys: {
    en: "Tab moves between controls. Space or Enter chooses. Arrows change a choice or a slider. Esc closes.",
    ar: "Tab للتنقل بين العناصر. Space أو Enter للاختيار. الأسهم تغيّر الاختيار أو المنزلق. Esc للإغلاق.",
  },
  pad: {
    en: "D-pad moves. A chooses. Left and right change a choice or a slider. LB and RB jump between groups. B or Start closes.",
    ar: "أزرار الاتجاه للتنقل. A للاختيار. يمين ويسار لتغيير الاختيار أو المنزلق. LB وRB للانتقال بين المجموعات. B أو Start للإغلاق.",
  },
  keyboardHead: { en: "Keyboard", ar: "لوحة المفاتيح" },
  padHead: { en: "Gamepad", ar: "يد التحكم" },
  padNone: { en: "Plug in a pad to see its own buttons.", ar: "وصّل يد تحكم لترى أزرارها." },
  hapticsIdle: {
    en: "This device cannot vibrate, and no pad is connected.",
    ar: "هذا الجهاز لا يهتز، ولا توجد يد تحكم متصلة.",
  },
  renderHead: { en: "Rendering at", ar: "تُرسم بدقة" },
  renderWindow: { en: "Window", ar: "النافذة" },
  renderDisplay: { en: "Display", ar: "الشاشة" },
  renderMegapixels: { en: "megapixels a frame", ar: "ميغابكسل لكل إطار" },
  cloudOff: {
    en: "Your profile is saved on this device.",
    ar: "يُحفظ ملفك الشخصي على هذا الجهاز.",
  },
};

/** The fullscreen prompt, for a panel of `lines` lines. Written as a
 *  function so each language puts the number where its own grammar does. */
export const fullscreenLabel = (lines: number): Bi => ({
  en: `Go fullscreen for the panel's full ${lines} lines`,
  ar: `ادخل ملء الشاشة لعرض ${lines} سطرا كاملا`,
});

/** Sentences with a group name in them. The Arabic takes the group's name
 *  as written, so the verb and adjective agree with إعدادات. */
export const SENTENCES = {
  confirm: (g: Bi): Bi => ({
    en: `Put ${g.en} settings back to the defaults?`,
    ar: `هل تعيد إعدادات ${g.ar} إلى الافتراضي؟`,
  }),
  done: (g: Bi): Bi => ({
    en: `${g.en} settings are back to the defaults.`,
    ar: `أُعيدت إعدادات ${g.ar} إلى الافتراضي.`,
  }),
};

/** Each row's copy. Labels are the short names; hints are one line. */
const ROW_COPY_TABLE: Partial<Record<keyof Settings, { label: Bi; hint: Bi }>> = {
  musicVolume: {
    label: { en: "Music", ar: "الموسيقى" },
    hint: { en: "The soundtrack on the menus and in the race. B turns it off and on during a race.", ar: "موسيقى القوائم والسباق. زر B يوقفها ويشغلها أثناء السباق." },
  },
  sfxVolume: {
    label: { en: "Effects", ar: "المؤثرات" },
    hint: { en: "Engine, tyres, impacts and the horn. M mutes the sound.", ar: "صوت المحرك والإطارات والاصطدامات والبوق. زر M يكتم الصوت." },
  },
  quality: {
    label: { en: "Graphics quality", ar: "جودة الرسومات" },
    hint: { en: "Glow and shadows. Auto lowers them when frames drop.", ar: "التوهج والظلال. التلقائي يخفضها عند نزول الإطارات." },
  },
  resolution: {
    label: { en: "Resolution", ar: "الدقة" },
    hint: { en: "How many pixels the game draws. Native matches your screen.", ar: "عدد البكسلات التي ترسمها اللعبة. الأصلية تطابق شاشتك." },
  },
  frameCap: {
    label: { en: "Frame rate", ar: "معدل الإطارات" },
    hint: { en: "Display follows your screen. A number keeps the rate steady.", ar: "الشاشة تتبع معدل شاشتك. الرقم يثبّت المعدل." },
  },
  sky: {
    label: { en: "Time of day", ar: "وقت اليوم" },
    hint: { en: "The sky over the race. Live time follows the real clock in Kuwait.", ar: "السماء فوق السباق. التوقيت الحي يتبع الساعة الحقيقية في الكويت." },
  },
  weather: {
    label: { en: "Weather", ar: "الطقس" },
    hint: { en: "Rain wets the road, and a wet road grips less.", ar: "المطر يبلل الطريق، والطريق المبلول يتماسك أقل." },
  },
  autoExposure: {
    label: { en: "Auto exposure", ar: "التعريض التلقائي" },
    hint: { en: "Adjusts the brightness to the scene, the way an eye does.", ar: "يضبط السطوع حسب المشهد، كما تفعل العين." },
  },
  exposure: {
    label: { en: "Exposure", ar: "التعريض" },
    hint: { en: "Brighter or darker overall, in stops.", ar: "أفتح أو أغمق الصورة كلها بوحدات الضوء." },
  },
  brightness: {
    label: { en: "Brightness", ar: "السطوع" },
    hint: { en: "Lifts the dark road. Lower it in a dark room.", ar: "يرفع الطريق المظلم. اخفضه في الغرفة المظلمة." },
  },
  contrast: {
    label: { en: "Contrast", ar: "التباين" },
    hint: { en: "How far apart the lights and the darks sit.", ar: "المسافة بين الأضواء والظلال." },
  },
  highlights: {
    label: { en: "Highlights", ar: "الإضاءات" },
    hint: { en: "Pulls back the brightest lamps, or pushes them.", ar: "يخفف أقوى الأضواء أو يزيدها." },
  },
  saturation: {
    label: { en: "Saturation", ar: "التشبع" },
    hint: { en: "How strong the colours are.", ar: "قوة الألوان." },
  },
  cameraView: {
    label: { en: "Camera", ar: "الكاميرا" },
    hint: { en: "Press C during a race to change the view.", ar: "اضغط C أثناء السباق لتغيير الزاوية." },
  },
  speedUnit: {
    label: { en: "Speed unit", ar: "وحدة السرعة" },
    hint: {
      en: "Shown on the HUD only. Records and the garage stay in km/h.",
      ar: "تظهر على شاشة القيادة فقط. السجلات والكراج تبقى بالكيلومتر في الساعة.",
    },
  },
  clusterTheme: {
    label: { en: "Cluster backlight", ar: "إضاءة العدادات" },
    hint: { en: "The race car's red cluster stays red in every theme.", ar: "عداد السيارة في السباق يبقى أحمر في كل الألوان." },
  },
  haptics: {
    label: { en: "Vibration", ar: "الاهتزاز" },
    hint: { en: "Buzzes on hits, challenges and rewards. Works on phones and rumble pads.", ar: "يهتز عند الاصطدام والتحديات والمكافآت. يعمل على الهواتف وأيدي التحكم التي تهتز." },
  },
  reducedMotion: {
    label: { en: "Reduced motion", ar: "تقليل الحركة" },
    hint: { en: "Stops splashes, pulses and camera shake. Your system setting is honoured too.", ar: "يوقف الرشّات والنبضات واهتزاز الكاميرا. ويتبع أيضا إعداد جهازك." },
  },
  colorBlindSafe: {
    label: { en: "Colour-blind safe", ar: "مناسب لعمى الألوان" },
    hint: { en: "Rival markers stop using red and green together.", ar: "علامات المنافسين لا تجمع الأحمر والأخضر." },
  },
  largeHud: {
    label: { en: "Large HUD", ar: "واجهة كبيرة" },
    hint: { en: "Bigger speed, gauges and prompts. Helps on small screens.", ar: "سرعة وعدادات وتنبيهات أكبر. يساعد على الشاشات الصغيرة." },
  },
  comfort: {
    label: { en: "Menu colours", ar: "ألوان القوائم" },
    hint: { en: "Light menus for a bright room. The race stays dark.", ar: "قوائم فاتحة للغرف المضيئة. السباق يبقى داكنا." },
  },
};

/** The label and the one-line hint of a row. Throws for a key with no row,
 *  which tests/settings-screen.mjs turns into a failing check. */
export function rowCopy(key: keyof Settings): { label: Bi; hint: Bi } {
  const c = ROW_COPY_TABLE[key];
  if (!c) throw new Error(`no row copy for setting "${String(key)}"`);
  return c;
}

/** Every row copy, for the test. */
export const ROW_KEYS = Object.keys(ROW_COPY_TABLE) as (keyof Settings)[];
