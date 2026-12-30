import type { MenuItem } from "@/lib/order-kit";

import type { CategoryId } from "@/lib/place-kit";

/**
 * The catalogue itself.
 *
 * Everything that describes a place WITHOUT needing one — the category list,
 * the prep and service clamps, the Arabic-Indic numerals, the counting forms —
 * moved to `place-kit.ts`, and is re-exported here so every existing import
 * keeps working unchanged.
 *
 * The reason is measured: SearchHub, OrdersLink, `orders.ts` and `queue.ts`
 * all import from this module and none of them reads a single place record,
 * but all four are reachable from the root layout — so every page shipped
 * every record. The privacy page carried the whole catalogue to render two
 * paragraphs about cookies.
 *
 * Import from `@/lib/place-kit` when you need the vocabulary, and from here
 * when you need the places. The re-export below is for compatibility, not an
 * invitation: a new import of `categories` from this file quietly puts the
 * catalogue back on whatever page it lands in.
 */
export * from "@/lib/place-kit";

export interface Place {
  slug: string;
  name: string;
  nameAr: string;
  category: CategoryId;
  area: string;
  areaAr: string;
  /** Approximate coordinates, used for the "nearby" search. */
  lat: number;
  lng: number;
  /**
   * True when the pin is the right AREA and not a door: only one map gives the
   * point, or no single point is right (a bridge 36 km long, a farming belt).
   *
   * The map draws the pin regardless — an approximate pin in the right
   * neighbourhood is more useful than no place at all — but `npm run
   * audit:places` lists every one of these, so the debt is visible and
   * finite rather than forgotten. Clear the flag once a second map agrees.
   * Every other pin was checked against two maps on 23 December 2026: until
   * then 39 of the 52 stood more than 500 metres from their place, 29 more
   * than a kilometre, and one 15 km.
   */
  coordsUnverified?: boolean;
  /**
   * Set when nobody can go there at all: pulled down, or shut with no opening
   * day. One Kuwaiti sentence that says so and since when, for the place's own
   * page and for whoever asks for it by name.
   *
   * What it means for everything that picks places: such a place is NOT
   * offered — not in a list, a default pick, «قريب منه», a suggestion or a
   * spoken answer — and it is still found by its name, with this sentence as
   * the answer. The record and its page stay: people look for these places,
   * and «it has closed» is the answer they came for. Until 23 December 2026
   * the guide was sending visitors to six of them.
   *
   * Its tags are its other names and nothing else («سوق شرج», «أكوابارك»,
   * «لوذان»): it is not an answer to «ألعاب» or «حيوانات» any more.
   *
   * Only for a closure that is confirmed. «We do not know if it is open» is
   * `doubtful` in data/place-facts.json, and the place is still offered,
   * with the advice to ring first.
   */
  closed?: string;
  /**
   * Out of five. OPTIONAL, and absent means "we do not have one yet" rather
   * than zero.
   *
   * It was required, which quietly forced anyone adding a place to invent a
   * number — and this one is not decoration: it is printed on the card, read
   * out on the place page, and fed into search ranking through ratingWords().
   * A made-up 4.5 is a fabricated fact shown to a visitor and a thumb on the
   * scale of what شوق recommends. Better to show nothing until someone knows.
   */
  rating?: number;
  priceLevel: 1 | 2 | 3;
  emoji: string;
  taglineAr: string;
  descriptionAr: string;
  highlightsAr: string[];
  bestTimeAr: string;

  /**
   * Whether the place works when it is 48°C outside.
   *
   * In Kuwait this is the decisive fact about an outing for four months of the
   * year, and nothing here encoded it: searching «طلعة بالصيف» returned an
   * open-air zoo, and «مكان بارد» returned an outdoor amusement park — the
   * hottest possible answers to the question actually being asked. bestTimeAr
   * hints at it in prose, which neither the search index nor شوق can reason
   * with.
   *
   * "mixed" is for places with a real indoor refuge — a souq with covered
   * alleys, a mall on the waterfront — not for a street with air-conditioned
   * shops along it.
   */
  setting: "indoor" | "outdoor" | "mixed";
  /** When it is actually pleasant, in words, for people to read. */
  seasonAr: string;
  /**
   * True for the rare open-air place the heat does not ruin — a water park is
   * outdoors, but summer is the entire point of going. Without this, شوق read
   * "outdoor" as "warn about the heat" and told people to visit a water park
   * after sunset, which is worse advice than saying nothing.
   */
  summerOk?: boolean;
  /**
   * True where شيشة is actually served.
   *
   * It is one of the most-asked things about an evening in Kuwait and the
   * catalogue could not express it at all — «شيشة», «نرجيلة» and «معسل»
   * returned nothing, on a site whose whole promise is answering «وين
   * الطلعة». Search reads this rather than a tag so the fact can also be
   * stated on the page and spoken by شوق, and so it cannot be half-set: a tag
   * on one place and prose on another is how an attribute stops being
   * answerable.
   *
   * Only set where a source says so. Absent is «we do not know», NOT «no» —
   * which is why nothing anywhere renders the negative. Telling someone a
   * place has no shisha because our data is thin is a worse error than
   * saying nothing, and it is the error a boolean invites.
   */
  shisha?: boolean;
  /**
   * What someone would type or say to look for this — the occasion, the crowd,
   * the food. Distinct from highlightsAr, which is prose shown on the page:
   * these exist to be matched. «مع الربع», «فطور» and «بيتزا» all returned
   * nothing before them.
   */
  tagsAr: string[];

  featured?: boolean;

  /* --- Business profile. Absent on the places the site ships with, so those
     pages render exactly as before; filled in when a business registers and an
     admin approves what it sent. --- */

  /** Public URL of the brand mark. */
  logoUrl?: string;
  /** The business in its own words, as opposed to descriptionAr, which is ours. */
  bioAr?: string;
  /** Public URLs of photos an admin has approved. Never shown unapproved. */
  imageUrls?: string[];

  /* How to reach the business. These are the PLACE's public channels, given by
     the owner for display — entirely separate from the submitter's personal
     contact details, which never leave the submissions table. */
  phone?: string;
  /** Bare handle, no @ and no URL. */
  instagram?: string;
  /** http(s) URL — scheme-checked at the database so it is safe in an href. */
  website?: string;
  /** What the business sells or offers, one short line each. */
  productsAr?: string[];

  /* --- طلب مسبق. Order ahead, pay on collection. See src/lib/orders.ts --- */

  /**
   * Priced items a customer can order ahead. Separate from productsAr, which
   * is a description of what the place does and carries no price: a barber
   * lists "حلاقة" as a service without wanting a shopping cart attached to it.
   */
  menuAr?: MenuItem[];
  /**
   * The business's own switch. A menu alone is not consent to take orders —
   * it can be published for reading while ordering stays off, and turning it
   * off must never delete the menu.
   */
  acceptsOrders?: boolean;
  /** Anything the customer should know before collecting. */
  orderNoteAr?: string;
  /**
   * How long the business needs before an order can be collected, in minutes.
   * Defaults to 30 when unset. A karak is ready in ten minutes; a mixed grill
   * is not, and offering it in half an hour only sets the customer up to stand
   * around waiting.
   */
  orderPrepMinutes?: number;
  /**
   * The WhatsApp number that answers orders — eight bare Kuwaiti digits
   * (`^[569]\d{7}$`, the same shape as a customer's phone), never with a
   * country code. Without a database the order goes to the shop as a
   * WhatsApp message to this number (see `orderChannel` in orders.ts); with
   * one it goes to the orders table and this is unused. `audit:places`
   * refuses `acceptsOrders` on a place that has a menu but no number.
   */
  orderWhatsApp?: string;

  /* --- الطابور. Take your turn at the salon. See src/lib/queue.ts --- */

  /**
   * A salon is men's or women's, never both — they are separate premises with
   * separate staff. Unset on anything that is not a salon.
   */
  salonKind?: "men" | "women";
  /** The salon's own switch, the same bargain as acceptsOrders. */
  takesQueue?: boolean;
  /** Roughly how long one customer takes. Used only to estimate a wait. */
  queueServiceMinutes?: number;
}

export const places: Place[] = [
  {
    slug: "kuwait-towers",
    name: "Kuwait Towers",
    nameAr: "أبراج الكويت",
    category: "landmarks",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.389,
    lng: 48.0034,
    rating: 4.7,
    priceLevel: 2,
    emoji: "🗼",
    taglineAr: "تطلع فوق وتشوف المدينة والبحر من كل صوب.",
    descriptionAr:
      "ثلاث أبراج على ساحل الخليج، أعلاها ١٨٧ متر، وهي أشهر معلم في الكويت. كرة المشاهدة تلف على مهلها وأنت واقف مكانك، وإذا جيت وقت المغرب تشوف الأبراج وهي تضوّي.",
    highlightsAr: ["كرة المشاهدة ٣٦٠°", "مطعم بالكرة الكبيرة", "ممشى على البحر"],
    bestTimeAr: "وقت الغروب، لمّا تضوّي الأبراج",
    setting: "mixed",
    seasonAr: "طول السنة، وأحلى شي وقت الغروب",
    tagsAr: ["إطلالة", "تصوير", "معلم", "سياحة", "عوائل", "ربع"],
    featured: true,
  },
  {
    slug: "souq-al-mubarakiya",
    name: "Souq Al-Mubarakiya",
    nameAr: "سوق المباركية",
    category: "shopping",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.37383,
    lng: 47.97293,
    rating: 4.8,
    priceLevel: 1,
    emoji: "🏮",
    taglineAr: "بهارات وذهب وتمر، وأكل كويتي وچاي بالحوش.",
    descriptionAr:
      "من أقدم أسواق الكويت. أزقّة مليانة بسطات بهارات ودكاكين ذهب وبياعين تمر ومطاعم صغيرة. يا ليتك تجي وأنت جوعان، وتختم السهرة بچاي في الحوش القديم.",
    highlightsAr: ["أكل كويتي أصيل", "سوق البهارات والذهب", "أحواش تراثية"],
    bestTimeAr: "بالليل، بعد الخامسة",
    // Corroborated: the courtyard by مسجد البحر brews tea over coals and
    // serves shisha with it — the one part of the souq that stays open late.
    shisha: true,
    setting: "mixed",
    seasonAr: "من أكتوبر لأبريل، وبالليل صيفاً",
    tagsAr: ["تراث", "بهارات", "ذهب", "أقمشة", "أكل شعبي", "تصوير", "رخيص", "سهرة"],
    featured: true,
  },
  {
    slug: "al-shaheed-park",
    name: "Al Shaheed Park",
    nameAr: "حديقة الشهيد",
    category: "outdoors",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.3648,
    lng: 47.9906,
    rating: 4.6,
    priceLevel: 1,
    emoji: "🌳",
    taglineAr: "الرئة الخضراء للعاصمة.",
    descriptionAr:
      "أكبر حديقة في الكويت، فيها حدائق نباتية وبحيرة ومتحفين ومسارات مشي. وبأكتوبر ٢٠٢٦ انفتحت مرحلتها الثالثة: تزلّج على الجليد، وصالة ثلج، وكارتينج، وسينما مكشوفة.",
    highlightsAr: ["مسار مشي حول البحيرة", "متحف الموطن ومتحف ذكرى", "تزلّج وثلج وكارتينج"],
    bestTimeAr: "الصبح بدري أو بعد المغرب",
    setting: "outdoor",
    seasonAr: "من أكتوبر لأبريل",
    tagsAr: ["مشي", "طبيعة", "هدوء", "تصوير", "عوائل", "رياضة", "ألعاب", "تزلّج", "مجاناً"],
    featured: true,
  },
  {
    slug: "mais-alghanim",
    name: "Mais Alghanim",
    nameAr: "ميس الغانم",
    category: "restaurants",
    area: "Gulf Road",
    areaAr: "شارع الخليج",
    lat: 29.39062,
    lng: 47.99831,
    rating: 4.6,
    priceLevel: 2,
    emoji: "🍢",
    taglineAr: "مطعم مشاوي وأكل لبناني، من أقدم مطاعم الكويت.",
    descriptionAr:
      "بدا كانتين لموظفين شركة الغانم سنة ١٩٥٣، واليوم من أشهر مطاعم الكويت. معروف بالمشاوي والمقبّلات والأكل الشامي، ومناسب للعزايم العائلية.",
    highlightsAr: ["مشاوي ومقبّلات", "إطلالة على شارع الخليج", "مناسب للعوائل"],
    bestTimeAr: "العشا، ويفضّل الحجز",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["مشاوي", "عزايم", "عوائل", "شامي", "لبناني", "عشا", "حجز", "غدا"],
    featured: true,
  },
  {
    slug: "freej-swaileh",
    name: "Freej Swaileh",
    nameAr: "فريج صويلح",
    category: "restaurants",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.33905,
    lng: 48.06817,
    rating: 4.5,
    priceLevel: 2,
    emoji: "🍛",
    taglineAr: "أكل كويتي في أجواء الفريج القديم.",
    descriptionAr:
      "مطعم كويتي بديكور تراثي يرجّعك للفريج القديم. اطلب مچبوس أو مقلوبة أو مطبّق زبيدي، والجلسة نفسها جزء من التجربة.",
    highlightsAr: ["مچبوس ومقلوبة", "ديكور تراثي", "أجواء كويتية"],
    bestTimeAr: "الغدا، خصوصاً نهاية الأسبوع",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["مچبوس", "أكل كويتي", "سمك", "غدا", "عوائل", "تراث", "عزايم"],
  },
  {
    slug: "mubarakiya-tea-houses",
    name: "Mubarakiya Tea Houses",
    nameAr: "مقاهي المباركية",
    category: "coffee",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.37452,
    lng: 47.97352,
    coordsUnverified: true,
    rating: 4.7,
    priceLevel: 1,
    emoji: "☕",
    taglineAr: "چاي وقهوة عربية في حوش السوق.",
    descriptionAr:
      "جلسات شعبية بأحواش المباركية، تشرب فيها چاي أو كرك أو قهوة عربية بسعر بسيط. اختم فيها لفّتك، وبالليل تصير زحمة.",
    highlightsAr: ["چاي كرك", "قهوة عربية وهيل", "جلسات شعبية"],
    bestTimeAr: "العصر وبعد المغرب",
    setting: "outdoor",
    seasonAr: "من أكتوبر لأبريل، وبالليل صيفاً",
    tagsAr: ["چاي", "كرك", "قهوة عربية", "رخيص", "ربع", "سهرة", "شعبي"],
    featured: true,
  },
  {
    slug: "salem-al-mubarak-street",
    name: "Salem Al Mubarak Street",
    nameAr: "شارع سالم المبارك",
    category: "fastfood",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.3369,
    lng: 48.0664,
    rating: 4.3,
    priceLevel: 1,
    emoji: "🍔",
    taglineAr: "شارع الأكل السريع والسهرات في السالمية.",
    descriptionAr:
      "أشهر شارع في السالمية، مطاعمه ووجباته السريعة ورا بعض. وفيه «برايح سالم»، ٥٠٠ متر بدون سيارات تتمشى فيها بعد الأكل. الأكشاك اللي كانت فيها راحت من يناير ٢٠٢٦.",
    highlightsAr: ["وجبات سريعة وسندويچات", "برايح سالم: ممشى بدون سيارات", "مطاعم فاتحة لآخر الليل"],
    bestTimeAr: "بالليل، بعد الثامنة",
    setting: "mixed",
    seasonAr: "من أكتوبر لأبريل، وبالليل صيفاً",
    tagsAr: ["برجر", "بيتزا", "شاورما", "سناك", "حلا", "آيس كريم", "ربع", "سهرة", "رخيص"],
  },
  {
    slug: "the-avenues",
    name: "The Avenues",
    nameAr: "الأفنيوز",
    category: "shopping",
    area: "Al Rai",
    areaAr: "الري",
    lat: 29.3025,
    lng: 47.937,
    rating: 4.7,
    priceLevel: 3,
    emoji: "🛍️",
    taglineAr: "مدينة داخل مدينة — أكبر مول في الكويت.",
    descriptionAr:
      "أكثر من ألف محل موزّعة على مناطق مختلفة، كل وحدة لها طابعها. من الماركات العالمية في البرستيج إلى الجراند أفنيو اللي يشبه السوق المفتوح. يوم كامل ما يكفيه.",
    highlightsAr: ["مناطق تسوّق متنوّعة", "مطاعم عالمية", "ممشى داخلي مكيّف"],
    bestTimeAr: "الصبح في أيام الدوام، عشان الزحمة",
    setting: "indoor",
    seasonAr: "طول السنة — مكيّف بالكامل",
    tagsAr: ["مكيّف", "ماركات", "سينما", "مطاعم", "فطور", "برجر", "بيتزا", "عوائل", "ألعاب", "يوم كامل", "مشي داخلي"],
  },
  {
    slug: "souq-sharq",
    name: "Souq Sharq",
    nameAr: "سوق شرق",
    category: "shopping",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.38959,
    lng: 47.98123,
    closed: "مسكّر من آخر يناير ٢٠٢٦ — ينبني من جديد، وما أعلنوا متى يفتح.",
    rating: 4.4,
    priceLevel: 2,
    emoji: "⛵",
    taglineAr: "كان مول على البحر، ويتجدّد الحين.",
    descriptionAr:
      "كان مول على بحر شرق، وقدامه مارينا وقوارب. طلعت محلاته بآخر يناير ٢٠٢٦، والمبنى يتجدّد، وما أعلنوا متى يفتح.",
    highlightsAr: ["على بحر شرق", "مبنى يتجدّد", "قدامه مرسى"],
    bestTimeAr: "لمّا يفتح من جديد",
    setting: "mixed",
    seasonAr: "يتجدّد الحين",
    tagsAr: ["سوق شرج", "شرق مول", "مول شرق"],
  },
  {
    slug: "grand-mosque",
    name: "The Grand Mosque",
    nameAr: "المسجد الكبير",
    category: "culture",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.37942,
    lng: 47.9749,
    rating: 4.9,
    priceLevel: 1,
    emoji: "🕌",
    taglineAr: "أكبر مساجد الكويت، وتحفة في الفن الإسلامي.",
    descriptionAr:
      "على مساحة ٤٥ ألف متر مربع، المسجد الكبير يبهرك بالخط العربي والزخارف الأندلسية والقبة الضخمة والأحواش الهادية. فيه جولات مجانية بمرشد من الأحد للخميس، احجزها قبل ما تروح.",
    highlightsAr: ["جولات مجانية بمرشد", "خط عربي وزخارف أندلسية", "أحواش هادية"],
    bestTimeAr: "وقت الجولات الصباحية",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["عمارة", "تصوير", "جولة", "هدوء", "مجاناً", "دين"],
  },
  {
    slug: "marina-beach",
    name: "Marina Beach & Crescent",
    nameAr: "شاطئ المارينا",
    category: "outdoors",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.34371,
    lng: 48.06702,
    rating: 4.5,
    priceLevel: 1,
    emoji: "🏖️",
    taglineAr: "ممشى على بحر السالمية، والمطاعم يمّه.",
    descriptionAr:
      "كورنيش مناسب للعوائل، والمطاعم والكافيهات على خطوتين. تمشّى وقت الغروب واقعد على البحر. ما فيه منقذين، فانتبه للعيال يمّ الماي.",
    highlightsAr: ["ممشى المارينا كريسنت", "منظر الغروب", "مناسب للعوائل"],
    bestTimeAr: "العصر المتأخر",
    setting: "outdoor",
    seasonAr: "من أكتوبر لأبريل",
    tagsAr: ["بحر", "ممشى", "مشي", "عوائل", "غروب", "مجاناً"],
    featured: true,
  },
  {
    slug: "jacc",
    name: "Sheikh Jaber Cultural Centre",
    nameAr: "مركز الشيخ جابر الثقافي",
    category: "culture",
    area: "Shuwaikh",
    areaAr: "الشويخ",
    lat: 29.36003,
    lng: 47.95594,
    rating: 4.8,
    priceLevel: 2,
    emoji: "🎭",
    taglineAr: "دار الأوبرا في الخليج.",
    descriptionAr:
      "مجمّع مسارح وقاعات موسيقية بتصميم مغطّى بزخارف هندسية إسلامية. احضر أوبرا أو حفل سيمفوني بتذكرة، أو تعال بالليل للحديقة والنافورة الموسيقية بدون تذكرة.",
    highlightsAr: ["عروض عالمية", "معمار مميّز", "حديقة ونافورة موسيقية"],
    bestTimeAr: "ليالي العروض — احجز مقدّماً",
    setting: "indoor",
    seasonAr: "طول السنة — مواسم العروض بالشتاء",
    tagsAr: ["مكيّف", "أوبرا", "حفلات", "عمارة", "موعد", "راقي"],
  },
  {
    slug: "failaka-island",
    name: "Failaka Island",
    nameAr: "جزيرة فيلكا",
    category: "outdoors",
    area: "Arabian Gulf",
    areaAr: "الخليج العربي",
    lat: 29.43361,
    lng: 48.33531,
    rating: 4.4,
    priceLevel: 2,
    emoji: "⛵",
    taglineAr: "آثار يونانية قديمة، على بعد رحلة عبّارة.",
    descriptionAr:
      "كانت موطن حضارة من العصر البرونزي، وفيها قلعة يونانية قديمة وشواطئ هادية. العبّارة من السالمية تاخذ ساعة ونص تقريباً، ومو كل يوم فيه رحلة، فشيّك على الجدول قبل. وجيب أكلك ومايك معاك، ما فيها محلات.",
    highlightsAr: ["قلعة وآثار يونانية", "رحلة بالعبّارة", "شواطئ هادية"],
    bestTimeAr: "بالربيع والشتاء، نهاية الأسبوع",
    setting: "outdoor",
    seasonAr: "الربيع والشتاء",
    tagsAr: ["آثار", "عبّارة", "بحر", "ربع", "رحلة"],
  },
  {
    slug: "mirror-house",
    name: "The Mirror House",
    nameAr: "بيت المرايا",
    category: "culture",
    area: "Qadsiya",
    areaAr: "القادسية",
    lat: 29.3479,
    lng: 48.00927,
    rating: 4.6,
    priceLevel: 1,
    emoji: "🪞",
    taglineAr: "بيت مغطّى بالمرايا من داخله وخارجه.",
    descriptionAr:
      "الفنانة ليديا القطان قضت سنين طويلة تغطّي كل سطح في بيت عائلتها بفسيفساء المرايا. الزيارة بموعد مسبق، وهي نفسها تلف فيك البيت بجولة ساعتين.",
    highlightsAr: ["غرف فسيفساء المرايا", "جولة مع الفنانة نفسها", "تجربة فريدة في الخليج"],
    bestTimeAr: "بموعد مسبق",
    setting: "indoor",
    seasonAr: "طول السنة — بموعد مسبق",
    tagsAr: ["فن", "فريد", "جولة", "حجز", "هدوء"],
  },
  {
    slug: "aqua-park",
    name: "Aqua Park Kuwait",
    nameAr: "أكوا بارك",
    category: "family",
    area: "Gulf Road",
    areaAr: "شارع الخليج",
    lat: 29.39122,
    lng: 48.00347,
    closed: "انهدم بـ٢٠٢٠، و«بي زيرو» اللي انبنى مكانه سكّر نهائي بأكتوبر ٢٠٢٦.",
    rating: 4.3,
    priceLevel: 2,
    emoji: "🎢",
    taglineAr: "كان المدينة المائية اللي جنب الأبراج.",
    descriptionAr:
      "كان على شارع الخليج جنب الأبراج، وانهدم بـ٢٠٢٠. انبنى مكانه «بي زيرو»، وهذا بعد سكّر نهائي بأكتوبر ٢٠٢٦. وللحين ما أعلنوا شنو بيصير بالموقع.",
    highlightsAr: ["مدينة مائية قديمة", "«بي زيرو» انبنى مكانه", "انهدم بـ٢٠٢٠"],
    bestTimeAr: "ما عاد فيه شي تزوره",
    setting: "outdoor",
    seasonAr: "ما عاد فيه شي تزوره",
    tagsAr: ["أكوابارك", "المدينة المائية", "بي زيرو", "باي زيرو"],
  },
  {
    slug: "tareq-rajab-museum",
    name: "Tareq Rajab Museum",
    nameAr: "متحف طارق رجب",
    category: "culture",
    area: "Jabriya",
    areaAr: "الجابرية",
    lat: 29.31712,
    lng: 48.04725,
    rating: 4.7,
    priceLevel: 1,
    emoji: "🏺",
    taglineAr: "كنز خاص من الفن الإسلامي.",
    descriptionAr:
      "آلاف القطع من الخط العربي والخزف والمجوهرات والآلات الموسيقية، مجموعة على مدى خمسين سنة. متحف هادي ومنسّق بعناية، ومعروف إنه نجا من الغزو وهو مخبّى خلف جدار وهمي.",
    highlightsAr: ["خط عربي نادر", "مجوهرات ذهب وفضة", "قصة مذهلة"],
    bestTimeAr: "الصبح، أو بعد المغرب",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["مكيّف", "فن إسلامي", "خط", "مجوهرات", "هدوء", "تاريخ"],
  },
  {
    slug: "green-island",
    name: "Green Island",
    nameAr: "الجزيرة الخضراء",
    category: "family",
    area: "Gulf Road",
    areaAr: "شارع الخليج",
    lat: 29.36461,
    lng: 48.03024,
    rating: 4.2,
    priceLevel: 1,
    emoji: "🏝️",
    taglineAr: "جزيرة صناعية فيها حدائق وبحيرة.",
    descriptionAr:
      "جزيرة صناعية من ١٩٨٨، مربوطة بالكورنيش بممشى. فيها خضرة وبحيرة من مي البحر ومدرّج وأماكن للشوي، وتكفي لنص يوم مع العيال. الشغل فيها ماشي لتجديدها، فيمكن تلقى جزء منها موقّف.",
    highlightsAr: ["بحيرة من مي البحر", "مدرّج على الطراز الروماني", "مساحات خضراء للتنزّه"],
    bestTimeAr: "بالأشهر الباردة، وقت العصر",
    setting: "outdoor",
    seasonAr: "الأشهر الباردة",
    tagsAr: ["بحر", "مشي", "عوائل", "عيال", "تصوير", "شواء", "هدوء"],
  },

  /* ---------------------------------------------------------------------
     معالم
     --------------------------------------------------------------------- */
  {
    slug: "liberation-tower",
    name: "Liberation Tower",
    nameAr: "برج التحرير",
    category: "landmarks",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.36824,
    lng: 47.97501,
    rating: 4.4,
    priceLevel: 1,
    emoji: "🗼",
    taglineAr: "برج الاتصالات اللي سُمّي على التحرير.",
    descriptionAr:
      "ثاني أطول برج في الكويت، ٣٧٢ متر. خلص بناؤه بعد التحرير وحمل اسمه، ومغطّى بالسيراميك. تشوفه من برا بس: ما ينفتح للزوّار إلا فترة قصيرة بفبراير.",
    highlightsAr: ["ارتفاعه ٣٧٢ متر", "مغطّى بالسيراميك", "منظره بالليل"],
    bestTimeAr: "بعد المغرب، لمّا تشتغل الإضاءة",
    setting: "outdoor",
    seasonAr: "طول السنة — أحلى بالليل",
    tagsAr: ["معلم", "عمارة", "سياحة", "اتصالات"],
  },
  {
    slug: "seif-palace",
    name: "Seif Palace",
    nameAr: "قصر السيف",
    category: "landmarks",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.37996,
    lng: 47.97353,
    rating: 4.3,
    priceLevel: 1,
    emoji: "🏛️",
    taglineAr: "القصر التاريخي وبرج ساعته الأزرق.",
    descriptionAr:
      "مقر الحكم على الواجهة البحرية، وتعرفه من برج ساعته بالبلاط الأزرق والذهبي. ما يدخلونه الزوّار، تمر عليه من برا وبس. وخلّ الكاميرا بجيبك: المباني الحكومية ما تنصوّر.",
    highlightsAr: ["برج الساعة الأزرق", "عمارة كويتية تقليدية", "على الواجهة البحرية"],
    bestTimeAr: "الصبح، قبل ما تشتد الشمس",
    setting: "outdoor",
    seasonAr: "من أكتوبر لأبريل، الصبح",
    tagsAr: ["تاريخ", "معلم", "عمارة", "بحر", "سياحة"],
  },
  {
    slug: "al-hamra-tower",
    name: "Al Hamra Tower",
    nameAr: "برج الحمراء",
    category: "landmarks",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.37914,
    lng: 47.99318,
    rating: 4.5,
    priceLevel: 2,
    emoji: "🏙️",
    taglineAr: "أطول برج في الكويت، ملتوي مثل عباية.",
    descriptionAr:
      "أطول مبنى في الكويت، ارتفاعه أكثر من ٤١٠ متر، وتصميمه الملتوي صار من أشهر الأبراج في العالم. تحته مجمّع فيه محلات وسينما ومطاعم، والبرج نفسه مكاتب.",
    highlightsAr: ["أطول مبنى في الكويت", "تصميم ملتوي مميّز", "مجمّع ومطاعم تحته"],
    bestTimeAr: "بالليل، عشان الإضاءة",
    setting: "indoor",
    seasonAr: "طول السنة — مكيّف",
    tagsAr: ["مكيّف", "سينما", "مطاعم", "ماركات", "تصوير", "راقي"],
  },

  /* ---------------------------------------------------------------------
     ثقافة
     --------------------------------------------------------------------- */
  {
    slug: "kuwait-national-museum",
    name: "Kuwait National Museum",
    nameAr: "المتحف الوطني الكويتي",
    category: "culture",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.37316,
    lng: 47.9667,
    rating: 4.1,
    priceLevel: 1,
    emoji: "🏺",
    taglineAr: "تاريخ الكويت وآثارها، مع قبة فلكية.",
    descriptionAr:
      "آثار من فيلكا والبيت الكويتي القديم، وبوم خشبي كبير بالساحة، ومعاها قبة فلكية. تضرّر وقت الغزو، والمفتوح منه الحين جزء بس. الدخول مجاني، واحجز وقتك على «متى» قبل ما تروح.",
    highlightsAr: ["آثار فيلكا", "القبة الفلكية", "بوم «المهلب» في الساحة"],
    bestTimeAr: "الصبح، من الاثنين للخميس",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["مكيّف", "تاريخ", "آثار", "قبة فلكية", "عوائل", "عيال", "مجاناً"],
  },
  {
    slug: "sadu-house",
    name: "Sadu House",
    nameAr: "بيت السدو",
    category: "culture",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.37471,
    lng: 47.96726,
    rating: 4.3,
    priceLevel: 1,
    emoji: "🧶",
    taglineAr: "بيت من الثلاثينات يحفظ نسيج السدو البدوي.",
    descriptionAr:
      "بيت قديم على شارع الخليج، انبنى سنة ١٩٣٦ من حجر وخرسانة، وصار مركز يحفظ حرفة السدو — النسيج البدوي بخيوط الصوف وألوانه. فيه معروضات وورش، وتقدر تشتري قطع منسوجة بيد حرفيات كويتيات.",
    highlightsAr: ["نسيج سدو أصلي", "ورش وعروض حيّة", "بيت تراثي من ١٩٣٦"],
    bestTimeAr: "العصر، أيام الأسبوع",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["مكيّف", "تراث", "سدو", "حرف", "ورش", "هدوء", "تسوّق", "مجاناً"],
  },
  {
    slug: "abdullah-al-salem-cultural-centre",
    name: "Sheikh Abdullah Al Salem Cultural Centre",
    nameAr: "مركز الشيخ عبدالله السالم الثقافي",
    category: "culture",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.34392,
    lng: 48.04128,
    rating: 4.6,
    priceLevel: 2,
    emoji: "🔭",
    taglineAr: "فضاء وعلوم وتاريخ طبيعي، ويوم كامل مع العيال.",
    descriptionAr:
      "مجمّع ضخم فيه متاحف للفضاء والعلوم والتاريخ الطبيعي والعلوم العربية والإسلامية، ومركز فنون وقبة فلكية. يوم كامل ما يكفي كل الأجنحة، والعيال يستانسون فيه ويستفيدون.",
    highlightsAr: ["متحف علوم وفضاء", "قبة فلكية", "أجنحة تناسب العيال"],
    bestTimeAr: "الصبح، من الاثنين للخميس",
    setting: "indoor",
    seasonAr: "طول السنة — مكيّف بالكامل",
    tagsAr: ["مكيّف", "علوم", "فضاء", "عيال", "عوائل", "تعليمي", "يوم كامل"],
  },
  {
    slug: "bait-al-othman",
    name: "Bait Al Othman Museum",
    nameAr: "بيت العثمان",
    category: "culture",
    area: "Hawalli",
    areaAr: "حولي",
    lat: 29.34099,
    lng: 48.01384,
    rating: 4.4,
    priceLevel: 1,
    emoji: "🏚️",
    taglineAr: "متحف لحياة الكويت القديمة، ببيت من الأربعينات.",
    descriptionAr:
      "بيت قديم تحوّل لمتحف يعرض الحياة الكويتية قبل النفط — الفريج والغوص والسوق والبيت — بمجسّمات ومشاهد كاملة. فيه بعد جناح يوثّق الغزو والتحرير. ما ندري إذا يستقبل زوّار هالأيام، فاتصل قبل: ٢٢٦٥٣٣٢٣.",
    highlightsAr: ["مشاهد الفريج القديم", "جناح الغزو والتحرير", "مناسب للعوائل"],
    bestTimeAr: "العصر، ويفضّل الحجز للمجموعات",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["مكيّف", "تراث", "تاريخ", "عيال", "عوائل", "تعليمي"],
  },

  /* ---------------------------------------------------------------------
     تسوّق
     --------------------------------------------------------------------- */
  {
    slug: "marina-mall",
    name: "Marina Mall",
    nameAr: "مارينا مول",
    category: "shopping",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.3393,
    lng: 48.06589,
    rating: 4.3,
    priceLevel: 2,
    emoji: "🛍️",
    taglineAr: "تتسوّق، وتعبر جسر المشاة لين البحر.",
    descriptionAr:
      "محلات ومطاعم وكافيهات بالمكيّف، وجسر مشاة فوق شارع الخليج يوصلك لممشى الكريسنت على البحر. أسهل طلعة تجمع بين التسوّق والبحر.",
    // The Crescent connection lives in the description, not here. highlightsAr
    // feeds the search index at keyword weight, so naming a NEIGHBOUR's proper
    // noun in this record's keywords made the mall outrank «مارينا كريسنت» on
    // its own name. The fact is not lost — it is one line up, in prose.
    highlightsAr: ["جسر مشاة لين البحر", "ماركات عالمية", "ساحة مطاعم"],
    bestTimeAr: "العصر، وبعدها مشية على البحر",
    setting: "mixed",
    seasonAr: "طول السنة، والشاطئ أحلى بالشتاء",
    tagsAr: ["مكيّف", "بحر", "كافيهات", "مطاعم", "عوائل", "ممشى"],
  },
  {
    slug: "mall-360",
    name: "360 Mall",
    nameAr: "مجمع ٣٦٠",
    category: "shopping",
    area: "Zahra",
    areaAr: "الزهراء",
    lat: 29.26755,
    lng: 47.99286,
    rating: 4.4,
    priceLevel: 3,
    emoji: "🛒",
    taglineAr: "مول راقي على الدائري السادس.",
    descriptionAr:
      "مجمّع أنيق فيه ماركات عالمية ومطاعم وسينما ونادي رياضي للتنس، ومن داخل مفتوح ويدخله نور الشمس. وجنبه «ذا أرينا»، قاعة الحفلات الكبيرة.",
    highlightsAr: ["ماركات عالمية", "تصميم داخلي مفتوح", "هادي بأيام الأسبوع"],
    bestTimeAr: "أيام الأسبوع، بعد العصر",
    setting: "indoor",
    seasonAr: "طول السنة — مكيّف",
    tagsAr: ["مكيّف", "ماركات", "سينما", "هدوء", "راقي", "مطاعم", "رياضة"],
  },
  {
    slug: "friday-market",
    name: "Friday Market",
    nameAr: "سوق الجمعة",
    category: "shopping",
    area: "Al Rai",
    areaAr: "الري",
    lat: 29.31325,
    lng: 47.95438,
    rating: 4.0,
    priceLevel: 1,
    emoji: "🧺",
    taglineAr: "سوق شعبي مفتوح، كل شي فيه وبسعر.",
    descriptionAr:
      "سوق شعبي ضخم في الري، يفتح الخميس والجمعة والسبت بس. تلقى فيه أثاث وسجاد وملابس وعتيقيات وأدوات. المساومة جزء من التجربة، والصيد الحلو يبي له صبر ولفّة كاملة.",
    highlightsAr: ["عتيقيات وأنتيكات", "أسعار تنفاوض", "لفّة تاخذ ساعات"],
    bestTimeAr: "نهاية الأسبوع من الصبح",
    setting: "outdoor",
    seasonAr: "من أكتوبر لأبريل، الصبح",
    tagsAr: ["رخيص", "عتيق", "أثاث", "مساومة", "تسوّق", "نهاية الأسبوع"],
  },

  /* ---------------------------------------------------------------------
     عائلة
     --------------------------------------------------------------------- */
  {
    slug: "entertainment-city",
    name: "Entertainment City",
    nameAr: "المدينة الترفيهية",
    category: "family",
    area: "Doha",
    areaAr: "الدوحة",
    lat: 29.34806,
    lng: 47.81667,
    closed: "مسكّرة من ٢٠١٦ وانهدمت، وما انبنى شي مكانها.",
    rating: 3.9,
    priceLevel: 2,
    emoji: "🎡",
    taglineAr: "كانت مدينة ألعاب، وكبر عليها جيل.",
    descriptionAr:
      "كانت مدينة ألعاب كبيرة بالدوحة، مقسّمة لعوالم للصغار والكبار. وقّفت بـ٢٠١٦ وانهدمت بعدها، والمدينة الجديدة للحين مشروع على الورق.",
    highlightsAr: ["ذكريات جيل", "وقّفت بـ٢٠١٦", "مكانها فاضي"],
    bestTimeAr: "ما عاد فيها شي تزوره",
    setting: "outdoor",
    seasonAr: "ما عاد فيها شي تزوره",
    tagsAr: ["الترفيهية", "ترفيهية الدوحة"],
  },
  {
    slug: "kuwait-zoo",
    name: "Kuwait Zoo",
    nameAr: "حديقة حيوان الكويت",
    category: "family",
    area: "Omariya",
    areaAr: "العمرية",
    lat: 29.30037,
    lng: 47.96109,
    closed: "مسكّرة من مارس ٢٠٢٠، وما أعلنوا متى تفتح.",
    rating: 3.8,
    priceLevel: 1,
    emoji: "🦁",
    taglineAr: "حديقة الحيوان بالعمرية، موقّفة من ٢٠٢٠.",
    descriptionAr:
      "كان فيها أكثر من مئة نوع من الحيوانات. وقّفت بمارس ٢٠٢٠ وقت كورونا، وللحين ما انفتحت للزوّار. يقولون يبون يطوّرونها، بس ما حدّدوا موعد.",
    highlightsAr: ["أكثر من ١٠٠ نوع", "بالعمرية", "وقّفت بمارس ٢٠٢٠"],
    bestTimeAr: "لمّا تفتح من جديد",
    setting: "outdoor",
    seasonAr: "موقّفة الحين",
    tagsAr: ["حديقة الحيوانات", "حديقة حيوان العمرية", "زو"],
  },

  /* ---------------------------------------------------------------------
     شواطئ وحدائق
     --------------------------------------------------------------------- */
  {
    slug: "messilah-beach",
    name: "Messilah Beach",
    nameAr: "شاطئ المسيلة",
    category: "outdoors",
    area: "Messilah",
    areaAr: "المسيلة",
    lat: 29.26735,
    lng: 48.09007,
    rating: 4.2,
    priceLevel: 1,
    emoji: "🏖️",
    taglineAr: "شاطئ ومسابح وألعاب للكبار والصغار.",
    descriptionAr:
      "انفتح بشكله الجديد بأكتوبر ٢٠٢٥. الشاطئ نفسه دخوله مجاني، والمسابح والألعاب بتذكرة، وفيه أكل وقهوة على البحر.",
    highlightsAr: ["مسابح وألعاب مائية", "مساحات خضراء", "ألعاب للعيال"],
    bestTimeAr: "العصر لين الغروب",
    setting: "outdoor",
    seasonAr: "من أكتوبر لأبريل",
    tagsAr: ["بحر", "رمل", "سباحة", "مسبح", "ألعاب", "عيال", "عوائل", "غروب", "مجاناً"],
  },
  {
    slug: "khiran",
    name: "Al Khiran",
    nameAr: "الخيران",
    category: "outdoors",
    area: "Al Khiran",
    areaAr: "الخيران",
    lat: 28.66139,
    lng: 48.38778,
    rating: 4.5,
    priceLevel: 2,
    emoji: "⛵",
    taglineAr: "شاليهات وبحر في أقصى الجنوب.",
    descriptionAr:
      "منتجع على البحر في أقصى جنوب الكويت، فيه شاليهات ومسابح ومرسى قوارب، ودخوله للعوائل بس. مشواره طويل، فخلّه لنهاية أسبوع كاملة.",
    highlightsAr: ["شاليهات على البحر", "مياه صافية", "مرسى قوارب"],
    bestTimeAr: "بالربيع ونهاية الأسبوع",
    setting: "outdoor",
    seasonAr: "الربيع والشتاء",
    tagsAr: ["بحر", "شاليه", "قوارب", "عوائل", "نهاية الأسبوع", "سباحة"],
  },

  /* ---------------------------------------------------------------------
     قهوة ومطاعم
     --------------------------------------------------------------------- */
  {
    slug: "gulf-road-cafes",
    name: "Gulf Road Cafés",
    nameAr: "كافيهات شارع الخليج",
    category: "coffee",
    area: "Gulf Road",
    areaAr: "شارع الخليج",
    lat: 29.38137,
    lng: 48.00439,
    rating: 4.4,
    priceLevel: 2,
    emoji: "☕",
    taglineAr: "قهوة على البحر، من بنيد القار لين الشعب.",
    descriptionAr:
      "شارع الخليج مصفوف بكافيهات مطلّة على البحر، من الكرك السريع لين القهوة المختصة. أحلى طريقة تجرّبه إنك تمشي على الكورنيش وتختار مكان يعجبك وقت الغروب.",
    highlightsAr: ["جلسات على البحر", "كرك وقهوة مختصة", "مربوط بالكورنيش"],
    bestTimeAr: "من العصر لين بعد المغرب",
    setting: "outdoor",
    seasonAr: "من أكتوبر لأبريل، وبالليل صيفاً",
    tagsAr: ["قهوة", "كرك", "بحر", "ربع", "هدوء", "سهرة", "ممشى"],
  },
  {
    slug: "marina-crescent",
    name: "Marina Crescent",
    nameAr: "مارينا كريسنت",
    category: "restaurants",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.34222,
    lng: 48.06532,
    rating: 4.4,
    priceLevel: 2,
    emoji: "🍽️",
    taglineAr: "مطاعم على الواجهة، وقعدة على الماء.",
    descriptionAr:
      "ممشى مفتوح على بحر السالمية مصفوف بالمطاعم والكافيهات، يطلّ على المرسى ويوصله بمارينا مول جسر مشاة. من أشهر أماكن العشا في الكويت، خصوصاً بالشتاء لمّا تنفتح الجلسات الخارجية.",
    highlightsAr: ["جلسات على البحر", "مطاعم متنوّعة", "ممشى المرسى"],
    bestTimeAr: "العشا، وخصوصاً نهاية الأسبوع",
    // Corroborated: the Marina Crescent terraces are described as filling up
    // in the evening with groups alternating shisha and conversation, facing
    // the boats. Two independent searches said the same thing.
    shisha: true,
    setting: "mixed",
    seasonAr: "طول السنة، والجلسات الخارجية من أكتوبر لأبريل",
    // «كريسنت» is a keyword and not only a name because two records legitimately
    // talk about the same waterfront: مارينا مول is connected to this walkway and
    // says so. Once both spelled it the same way, a search for «مارينا كريسنت»
    // ranked the mall first — and شوق reads the top hit aloud, so second place is
    // a wrong answer said confidently.
    tagsAr: ["عشا", "بحر", "مطاعم", "كافيهات", "موعد", "عوائل", "ربع", "ممشى", "كريسنت"],
  },
  {
    slug: "fish-market",
    name: "Sharq Fish Market",
    nameAr: "سوق السمك",
    category: "restaurants",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.38645,
    lng: 47.97963,
    rating: 4.3,
    priceLevel: 2,
    emoji: "🐟",
    taglineAr: "تختار سمكتك من صيد اليوم.",
    descriptionAr:
      "على بحر شرق، وفيه صيد اليوم من الزبيدي والهامور والروبيان. تختار بنفسك وينظّفونه لك. والبيع الحين بصالة مؤقتة مكيّفة جنب المبنى القديم، لين يخلص تجديده.",
    highlightsAr: ["صيد اليوم طازج", "زبيدي وهامور وروبيان", "مزاد السمك كل يوم"],
    bestTimeAr: "الصبح للصيد الطازج",
    setting: "mixed",
    seasonAr: "طول السنة",
    tagsAr: ["سمك", "طازج", "مزاد", "بحر", "تسوّق"],
  },
  {
    slug: "hamad-al-mubarak-street",
    name: "Hamad Al Mubarak Street",
    nameAr: "شارع حمد المبارك",
    category: "coffee",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.3345,
    lng: 48.0692,
    rating: 4.2,
    priceLevel: 2,
    emoji: "☕",
    taglineAr: "مطاعم وقهوة ورا بعض بالسالمية.",
    descriptionAr:
      "شارع تجاري بالسالمية، أغلبه مطاعم: لبناني وهندي ومشاوي، وبينها محلات قهوة. زين لقهوة بعد الدوام أو عشا سريع.",
    highlightsAr: ["درايف ثرو للقهوة", "مطاعم لبنانية وهندية", "مشاوي"],
    bestTimeAr: "بعد العصر، وبالليل",
    setting: "mixed",
    seasonAr: "طول السنة",
    tagsAr: ["قهوة", "كافيهات", "درايف ثرو", "مطاعم", "ربع", "سهرة", "موعد"],
  },
  {
    slug: "tunis-street",
    name: "Tunis Street",
    nameAr: "شارع تونس",
    category: "restaurants",
    area: "Hawalli",
    areaAr: "حولي",
    lat: 29.3395,
    lng: 48.0217,
    rating: 4.1,
    priceLevel: 1,
    emoji: "🍽️",
    taglineAr: "حلويات شرقية وأكل شعبي في حولي.",
    descriptionAr:
      "من أشهر شوارع الأكل في حولي، ومعروف أكثر شي بحلوياته الشرقية مثل الكنافة النابلسية. وفيه أكل شامي ومصري وهندي، وأغلبه بأسعار بسيطة.",
    highlightsAr: ["كنافة وحلويات شرقية", "مطبخ شامي ومصري وهندي", "أسعار بسيطة"],
    bestTimeAr: "بالليل، خصوصاً نهاية الأسبوع",
    // Corroborated: Tunis Street in Hawally is listed as a row of shisha
    // cafés, one of them quoted with a price and a phone number.
    shisha: true,
    setting: "mixed",
    seasonAr: "طول السنة — أحلى بالليل",
    tagsAr: ["شاورما", "فطور", "حلويات", "حلا", "رخيص", "شامي", "مصري", "هندي", "سهرة", "سناك"],
  },
  /* ── Written from memory, checked on 23 December 2026 ────────────────────
   *
   * The eight below were written from general knowledge of Kuwait to widen
   * the catalogue, on the belief that «what the place is, when to go, what it
   * is like» needs no source. It does: checked, one no longer existed, one
   * had mostly stopped taking visitors, and six of the eight pins were wrong,
   * by 640 metres to 15 km. What a sentence here says about a place has a source now,
   * kept in data/place-facts.json, and anything added has to have one too.
   *
   * Still no `rating`: nobody has judged these, so nothing is shown. An
   * invented 4.5 would be a fabricated fact on the card and a thumb on the
   * scale of what شوق recommends.
   * ─────────────────────────────────────────────────────────────────────── */
  {
    slug: "kuwait-science-centre",
    name: "The Scientific Center",
    nameAr: "المركز العلمي",
    category: "family",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.34967,
    lng: 48.08932,
    priceLevel: 2,
    emoji: "🐠",
    taglineAr: "أكبر حوض أسماك بالكويت، وبوم على الشاطئ.",
    descriptionAr:
      "تشوف حيوانات الصحراء والساحل والبحر تحت سقف واحد، وآخرها حوض كبير فيه قروش وسلاحف. وفيه سينما آيماكس، وبرا بوم «فتح الخير» من ١٩٣٨، آخر بوم باقي من قبل النفط.",
    highlightsAr: ["حوض القروش", "بوم فتح الخير", "آيماكس"],
    bestTimeAr: "الصبح بأول ما يفتح، قبل الزحمة",
    setting: "indoor",
    seasonAr: "طول السنة — مكيّف بالكامل",
    tagsAr: ["مكيّف", "عوائل", "عيال", "حيوانات", "أسماك", "علوم", "تعليمي", "بحر", "آيماكس", "تراث"],
  },
  {
    slug: "al-kout-mall",
    name: "Al Kout Mall",
    nameAr: "الكوت مول",
    category: "shopping",
    area: "Fahaheel",
    areaAr: "الفحيحيل",
    lat: 29.07837,
    lng: 48.13867,
    priceLevel: 2,
    emoji: "🛍️",
    taglineAr: "مول على البحر، والنافورة الراقصة قدامه.",
    descriptionAr:
      "مجمّع الفحيحيل اللي يطل على الخليج مباشرة، وقدامه ممشى ونافورة راقصة منظرها أحلى بالليل. أقرب مول محترم لأهل المنطقة الجنوبية، ويجمع بين التسوّق وجلسة على البحر بنفس الطلعة.",
    highlightsAr: ["نافورة راقصة", "ممشى على البحر", "مطاعم بإطلالة"],
    bestTimeAr: "بعد المغرب، وقت النافورة",
    setting: "mixed",
    seasonAr: "أحلى من أكتوبر لأبريل",
    tagsAr: ["مكيّف", "بحر", "ماركات", "مطاعم", "كافيهات", "عوائل", "ممشى", "سهرة"],
  },
  {
    slug: "al-salam-palace",
    name: "Al Salam Palace Museum",
    nameAr: "قصر السلام",
    category: "culture",
    area: "Shuwaikh",
    areaAr: "الشويخ",
    lat: 29.35769,
    lng: 47.95294,
    priceLevel: 2,
    emoji: "🏛️",
    taglineAr: "كان قصر ضيوف الدولة، وصار متحف تاريخ الكويت.",
    descriptionAr:
      "قصر ضيوف الدولة من ١٩٦٤، تهدّم بالغزو وانرمّم وانفتح متحف بـ٢٠١٩. فيه ثلاث متاحف: حكّام الكويت، وقصة القصر نفسه، والحضارات اللي سكنت الديرة. الزيارة تحجزها من موقعهم، ومن عمر ١٢ وفوق.",
    highlightsAr: ["ثلاث متاحف داخله", "جولة بمرشد ساعتين", "قصة القصر والغزو"],
    bestTimeAr: "الصبح، والزيارة تاخذ ساعتين",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["مكيّف", "تاريخ", "متحف", "عمارة", "هدوء", "تراث", "حجز"],
  },
  {
    slug: "amricani-cultural-centre",
    name: "Amricani Cultural Centre",
    nameAr: "المركز الأمريكاني الثقافي",
    category: "culture",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.36771,
    lng: 47.962004,
    priceLevel: 1,
    emoji: "🕌",
    taglineAr: "دار الآثار الإسلامية، في أقدم مبنى طبي بالكويت.",
    descriptionAr:
      "كان مستشفى الإرسالية الأمريكية من بداية القرن الماضي. انرمّم وصار من مباني «دار الآثار الإسلامية»، وفيه معارض من مجموعة الصباح. الدخول مجاني وبدون حجز.",
    highlightsAr: ["مجموعة الصباح", "مبنى من بداية القرن الماضي", "معارض تتغيّر"],
    bestTimeAr: "وقت المعارض المؤقتة — راجع الموسم",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["مكيّف", "فن إسلامي", "متحف", "تاريخ", "هدوء", "معارض", "مجاناً"],
  },
  {
    slug: "sabah-al-ahmad-sea-city",
    name: "Sabah Al Ahmad Sea City",
    nameAr: "مدينة صباح الأحمد البحرية",
    category: "outdoors",
    area: "Khiran",
    areaAr: "الخيران",
    lat: 28.6634,
    lng: 48.3421,
    priceLevel: 3,
    emoji: "🏝️",
    taglineAr: "بحر داخل الصحراء، وشاليهات على حافته.",
    descriptionAr:
      "قنوات بحر محفورة بالصحراء، سوّت حوالي ٢٠٠ كيلومتر سواحل، وعليها شاليهات وفلل. أغلب الشواطئ لأهل البيوت، فاللي يزورها يأجّر هناك أو يروح المول اللي على الماي.",
    highlightsAr: ["قنوات مي محفورة", "شاليهات", "مول على الماي"],
    bestTimeAr: "نهاية الأسبوع، من نوفمبر لأبريل",
    setting: "outdoor",
    seasonAr: "شتاء وربيع — الصيف حار جداً",
    tagsAr: ["بحر", "قنوات", "شاليه", "هدوء", "عوائل", "نهاية الأسبوع", "راقي", "قوارب"],
  },
  {
    slug: "wafra-farms",
    name: "Wafra Farms",
    nameAr: "مزارع الوفرة",
    category: "outdoors",
    area: "Wafra",
    areaAr: "الوفرة",
    lat: 28.56255,
    lng: 48.06218,
    coordsUnverified: true,
    priceLevel: 1,
    emoji: "🌾",
    taglineAr: "خضرة وسط الصحراء، وأول تمر الموسم.",
    descriptionAr:
      "الحزام الزراعي جنوب الكويت: مزارع نخيل وخضار ومشاتل. أغلب المزارع وقّفت تستقبل زوّار، فاتصل بالمزرعة قبل. وأحلى شي فيها موسم الرطب.",
    highlightsAr: ["نخيل ورطب", "مشاتل", "خضار كويتي"],
    bestTimeAr: "الصبح، والرطب من نص يوليو لأول أغسطس",
    setting: "outdoor",
    seasonAr: "الشتاء للطلعة، والصيف للرطب",
    tagsAr: ["صحراء", "مزارع", "نخيل", "رطب", "هدوء", "عوائل", "رخيص", "طبيعة"],
  },
  {
    slug: "bait-lothan",
    name: "Bait Lothan",
    nameAr: "بيت لوذان",
    category: "culture",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.3298,
    lng: 48.0766,
    coordsUnverified: true,
    closed: "مسكّر من ٢٠١٦، والبيت نفسه انهدم.",
    priceLevel: 1,
    emoji: "🎨",
    taglineAr: "كان مرسم ومعرض لفنانين الكويت.",
    descriptionAr:
      "كان بيت كويتي على البحر، وصار مركز فنون فيه ورش خزف ورسم ومعارض لفنانين محليين. المركز وقّف بـ٢٠١٦، والبيت انهدم بعدها.",
    highlightsAr: ["كان مركز فنون", "وقّف بـ٢٠١٦", "البيت انهدم"],
    bestTimeAr: "ما عاد فيه شي تزوره",
    setting: "mixed",
    seasonAr: "ما عاد فيه شي تزوره",
    tagsAr: ["لوذان", "مركز لوذان", "بيت لوثان"],
  },
  {
    slug: "souq-al-watiya",
    name: "Souq Al Watiya",
    nameAr: "سوق الوطية",
    category: "shopping",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.36241,
    lng: 47.96294,
    priceLevel: 1,
    emoji: "🧺",
    taglineAr: "ذهب وساعات وملابس، ورا الشيراتون.",
    descriptionAr:
      "مجمّع محلات ورا الشيراتون، أشهر شي فيه الذهب. ومعاه ساعات وملابس وشنط وأحذية، ومطاعم فلبينية وهندية.",
    highlightsAr: ["ذهب وساعات", "ملابس وشنط", "أكل فلبيني وهندي"],
    bestTimeAr: "الصبح قبل الظهر",
    setting: "mixed",
    seasonAr: "طول السنة",
    tagsAr: ["ساعات", "ملابس", "شنط", "مجوهرات", "تسوّق", "شعبي"],
  },

  /* ── Eight more from memory, checked on 23 December 2026 ──────────────────
   *
   * None carries a rating: one nobody has measured is a fabricated fact
   * printed on a card and fed into search ranking. Their pins were guesses
   * too, all eight between 650 metres and 4.7 km off, and one of the eight
   * had been shut for restoration for most of two years.
   *
   * What is NOT here is as deliberate: the audit warns that «وجبات سريعة» has
   * a single place, and it still does, because the honest fix is a named
   * restaurant with a real address and a source. A guessed one would be a
   * fabricated place, which is worse than a thin category.
   */
  {
    slug: "salhia-complex",
    name: "Salhia Complex",
    nameAr: "الصالحية",
    category: "shopping",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.36406,
    lng: 47.96714,
    priceLevel: 3,
    emoji: "💎",
    taglineAr: "أرقى مجمع في وسط المدينة، ومن أقدمها.",
    // «يخلّيه» used to close this description, and it cost a real answer:
    // «صيدلية» is two edits from «يخليه», so asking for a pharmacy returned a
    // luxury mall — confidently wrong where empty was correct, since the
    // catalogue has no pharmacy. A filler verb in prose becomes an index term
    // like any other. Reworded to say the same with nothing to trip on.
    descriptionAr:
      "مجمع تسوّق راقي في قلب العاصمة، مفتوح من السبعينات ومربوط بفنادق ومكاتب. الماركات فيه عالمية والأجواء أهدى من المولات الكبيرة، وهو أسهل خيار إذا أنت بوسط المدينة.",
    highlightsAr: ["ماركات عالمية", "أهدى من المولات الكبيرة", "بقلب العاصمة"],
    bestTimeAr: "أيام الأسبوع، بعد العصر",
    setting: "indoor",
    seasonAr: "طول السنة — مكيّف",
    tagsAr: ["مكيّف", "ماركات", "راقي", "تسوّق", "هدوء", "مطاعم"],
  },
  {
    slug: "dickson-house",
    name: "Dickson House",
    nameAr: "بيت ديكسون",
    category: "culture",
    area: "Sharq",
    areaAr: "شرق",
    lat: 29.38386,
    lng: 47.97799,
    closed: "مسكّر للترميم من أول ٢٠٢٥، وقالوا يخلص خلال ٢٠٢٧.",
    priceLevel: 1,
    emoji: "🏚️",
    taglineAr: "بيت قديم على شارع الخليج، ويترمّم الحين.",
    descriptionAr:
      "كان بيت المعتمد البريطاني هارولد ديكسون وزوجته «أم سعود»، وصار مركز ثقافي فيه أثاثهم وصورهم ووثائقهم. موقّف الحين لأن البيت يترمّم.",
    highlightsAr: ["بيت المعتمد البريطاني", "صور ووثائق قديمة", "على شارع الخليج"],
    bestTimeAr: "لمّا يخلص الترميم",
    setting: "indoor",
    seasonAr: "موقّف للترميم",
    tagsAr: ["ديكسون", "بيت ديكسن", "متحف بيت ديكسون"],
  },
  {
    slug: "al-shaab-beach",
    name: "Al Shaab Beach",
    nameAr: "شاطئ الشعب",
    category: "outdoors",
    area: "Al Shaab",
    areaAr: "الشعب",
    lat: 29.35291,
    lng: 48.0307,
    coordsUnverified: true,
    priceLevel: 1,
    emoji: "🏖️",
    taglineAr: "مشية على البحر، بين العاصمة والسالمية.",
    descriptionAr:
      "كورنيش على شارع الخليج، تجدّد بفبراير ٢٠٢٥ وصار فيه ممشى ومسار للسياكل بطول ٥ كيلومتر. داخل المدينة وزين للمشي بعد الدوام، بس ما ننصح بالسباحة هني.",
    highlightsAr: ["ممشى ٥ كيلومتر", "مسار للسياكل", "غروب من الممشى"],
    bestTimeAr: "العصر لين الغروب",
    setting: "outdoor",
    seasonAr: "من أكتوبر لأبريل",
    tagsAr: ["بحر", "ممشى", "مشي", "سياكل", "عوائل", "غروب", "رياضة"],
  },
  {
    slug: "kuwait-fairground",
    name: "Kuwait International Fairground",
    nameAr: "معرض الكويت الدولي",
    category: "family",
    area: "Mishref",
    areaAr: "مشرف",
    lat: 29.27017,
    lng: 48.04687,
    priceLevel: 2,
    emoji: "🎪",
    taglineAr: "وين تصير المعارض الكبيرة كلها.",
    descriptionAr:
      "أرض المعارض في مشرف، وفيها صالات كبيرة تستضيف معرض الكتاب ومعارض السيارات والأثاث وغيرها طول السنة. الطلعة هني تعتمد على الجدول: إذا فيه معرض تصير طلعة يوم كامل للعائلة، وإذا ما فيه فما فيه شي تشوفه.",
    highlightsAr: ["صالات معارض كبيرة", "معرض الكتاب", "معارض ذهب وعطور وسيارات"],
    bestTimeAr: "وقت المعارض — راجع الجدول",
    setting: "indoor",
    seasonAr: "طول السنة — مكيّف",
    tagsAr: ["مكيّف", "معارض", "عوائل", "عيال", "يوم كامل"],
  },
  {
    slug: "souq-al-safafeer",
    name: "Souq Al Safafeer",
    nameAr: "سوق الصفافير",
    category: "shopping",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.36889,
    lng: 47.99061,
    priceLevel: 1,
    emoji: "🪔",
    taglineAr: "نحاس وحديد ينشغل باليد وبالطلب.",
    descriptionAr:
      "ورش نحاس وحديد جنب برج التجارية. تلقى فيها قدور وصواني ودلال، ويسوّون لك شوايات وصناديق بالطلب. بعض الورش وقّفت بـ٢٠٢٦، والباقي شغّال.",
    highlightsAr: ["قدور وصواني نحاس", "دلال قهوة", "حدادة بالطلب"],
    bestTimeAr: "الصبح، أيام الأسبوع",
    setting: "mixed",
    seasonAr: "من أكتوبر لأبريل",
    tagsAr: ["تراث", "حرف", "نحاس", "هدايا", "تسوّق"],
  },
  {
    slug: "sheikh-jaber-causeway",
    name: "Sheikh Jaber Causeway",
    nameAr: "جسر الشيخ جابر",
    category: "landmarks",
    area: "Subiya",
    areaAr: "الصبية",
    lat: 29.39924,
    lng: 47.93256,
    coordsUnverified: true,
    priceLevel: 1,
    emoji: "🌉",
    taglineAr: "٣٦ كيلومتر سواقة، والبحر من الصوبين.",
    descriptionAr:
      "من أطول الجسور البحرية في العالم، يوصل العاصمة بالصبية بأقل من نص ساعة. الطلعة هني هي السواقة نفسها، وتمر على جزيرتين صناعيتين. عبّ بنزين قبل: ما فيه استراحات على الجسر.",
    highlightsAr: ["٣٦ كم سواقة", "جزيرتين صناعيتين", "غروب من فوق الماي"],
    bestTimeAr: "وقت الغروب",
    setting: "outdoor",
    // Outdoor, but the whole outing happens inside a car with the air
    // conditioning on — the heat does not ruin it the way it ruins a beach.
    summerOk: true,
    seasonAr: "طول السنة — أنت بالسيارة",
    tagsAr: ["سواقة", "بحر", "جسر", "غروب", "معلم", "طلعة"],
  },
  {
    slug: "al-fanar-mall",
    name: "Al Fanar Mall",
    nameAr: "مجمع الفنار",
    category: "shopping",
    area: "Salmiya",
    areaAr: "السالمية",
    lat: 29.34105,
    lng: 48.07405,
    priceLevel: 2,
    emoji: "🛍️",
    taglineAr: "محلات ومطاعم على شارع سالم المبارك.",
    descriptionAr:
      "مجمع من أربع أدوار بالسالمية، فيه حوالي ١٣٠ محل ومطاعم، وتحته سينما تعرض أفلام هندية. أهدى من المولات الكبيرة.",
    highlightsAr: ["حوالي ١٣٠ محل", "أفلام هندية", "أهدى من المولات الكبيرة"],
    bestTimeAr: "بعد العصر",
    setting: "indoor",
    seasonAr: "طول السنة — مكيّف",
    tagsAr: ["مكيّف", "تسوّق", "مطاعم", "كافيهات", "هدوء"],
  },
  {
    slug: "modern-art-museum",
    name: "Museum of Modern Art",
    nameAr: "متحف الفن الحديث",
    category: "culture",
    area: "Kuwait City",
    areaAr: "مدينة الكويت",
    lat: 29.38469,
    lng: 47.98335,
    priceLevel: 1,
    emoji: "🖼️",
    taglineAr: "الفن الكويتي الحديث، في مدرسة من الثلاثينات.",
    descriptionAr:
      "متحف صغير بمبنى المدرسة الشرقية القديمة، يعرض أكثر من ٤٠٠ عمل لفنانين كويتيين وعالميين. هادي ومنسّق.",
    highlightsAr: ["أكثر من ٤٠٠ عمل فني", "مبنى مدرسة من ١٩٣٩", "هادي ومنسّق"],
    bestTimeAr: "أيام الدوام، الصبح أو بعد المغرب",
    setting: "indoor",
    seasonAr: "طول السنة",
    tagsAr: ["فن", "متحف", "هدوء", "معارض", "مكيّف", "مجاناً"],
  },
];

export function getPlace(slug: string): Place | undefined {
  return places.find((p) => p.slug === slug);
}

export function getFeaturedPlaces(): Place[] {
  return places.filter((p) => p.featured);
}

