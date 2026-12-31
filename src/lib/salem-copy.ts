/**
 * The typed chat's copy lives here, not in wain-ai.ts, because of where
 * wain-ai.ts is bundled: the call button reads it, so it sits in the chunk
 * every page loads, and an export stays in a module whenever any chunk uses
 * it. Kept beside WAIN_AI_COPY it put ~40 of /salem's sentences on every
 * route (measured 7 October, when the fallback lines pushed /search over its
 * budget). Imported by /salem alone.
 */
/**
 * `/salem`'s own copy — for the typed-chat UI itself. Named for and gendered
 * toward سالم now (`connecting`/`connected`/`failed` — see `SALEM_NAME`'s own
 * comment for the identity claim this makes). The chat runs سالم's own agent,
 * and its first line is whatever that agent sends on the wire, which this copy
 * cannot write: so there is no `greeting` here, and none is faked.
 */
export const WAIN_AI_CHAT_COPY = {
  placeholder: "اكتب رسالتك…",
  send: "إرسال",
  connecting: "ثواني…",
  connected: "متصل",
  disconnected: "خلصت المحادثة",
  // The three ways a session fails, said apart — one «جرّب مرة ثانية» for all
  // of them was wrong for each. The header says only that the line is down;
  // the banner under the transcript says which kind of down.
  offline: "مو متصل",
  failedTimeout: "طوّلنا نوصله — تأكد من النت وجرّب مرة ثانية.",
  failedDropped: "انقطع الاتصال في نص المحادثة — ابدأ من جديد.",
  // Said when a message could not be sent. The bubble is NOT drawn for it.
  sendFailed: "ما انرسلت رسالتك — تأكد من النت وأرسلها مرة ثانية.",
  // A reply is on its way (read by a screen reader as it appears).
  typing: "يكتب…",
  // Between the old conversation and the new one after «ابدأ من جديد», so a
  // fresh greeting does not land as if it were the next line of the old chat.
  newConversation: "— محادثة جديدة —",
  noResults: "ما لقيت شي عن",
  // Until the first line of a conversation arrives she has said nothing, and a
  // bare input box under an empty transcript reads as a page that did not load.
  starterLabel: "جرّب تسأل:",
  // The starters themselves are drawn by lib/salem-suggest-ui.tsx for the
  // hour (startersFor), so no list of them is here.
  // The typing dots vanished after 45s with no word; this is the word. It
  // said «منها» — her reply, on سالم's page — and the app always said «وصلنا».
  noReply: "ما وصلنا رد — جرّب مرة ثانية.",
  // Said under the dots when a reply is taking long, so a slow answer is not
  // indistinguishable from a dead one. His reply: it said «وترد».
  slow: "ثواني ويرد عليك…",
  reconnect: "ابدأ من جديد",
  // The chat's own tool call is answered with an error rather than left to
  // hang — see lib/salem-chat.ts — so this is what a visitor reads when they
  // tried to open a place or the map from here and could not. The call in the
  // header is سالم's own (persona="salem"), so the «كلّم شوق» below points at
  // her call from his page. Kept as it is: it is visible copy, for the owner.
  toolUnavailable: "ما أقدر أسوّيها من هني — دوّر بنفسك أو كلّم شوق.",
  failed: "ما قدرنا نوصله — جرّب مرة ثانية.",
  // The server refused for credits (2 and 7 October). No retry this minute
  // changes that, so he does not offer one: the page answers from وين's own
  // search (lib/agent-health.ts) and says so once, in the transcript. It used
  // to be «سالم مو متاح الحين» with a retry button that waited 30 seconds.
  // Not «الخدمة الصوتية»: the chat is typed, and a visitor who only typed was
  // told a voice had failed (2 December's scan, C26; the owner's wording).
  agentFallback: "الخدمة مو متاحة الحين — أجاوبك من دليل وين.",
  // The free build (no agent id for سالم, see wain-ai.ts): no agent behind the box,
  // so سالم answers from وين's own search inside the page. Every line here is
  // something this page does itself, so a greeting written in advance is
  // honest — unlike the agent's, where only the wire may speak first.
  freeGreeting: "هلا! أنا سالم. اكتب لي وش تبي، أو اسم منطقة، وأدوّر لك وين تطلع.",
  freeStatus: "جاهز",
  freeNotice: "اللي تكتبه يبقى بجهازك وما ينرسل لأحد.",
  freeEmpty: "ما لقيت لك شي — جرّب كلمة ثانية، مثل «قهوة» أو «بحر»، أو اسم منطقة.",
  // The same miss with an answer already on screen. It used to wipe the
  // chat's memory, so the «غيره» typed next asked «عن شنو؟» while the chip
  // under the old answer still worked (14 October). The answer stays now.
  freeEmptyKept: "ما لقيت لك شي — جرّب كلمة ثانية، والأماكن اللي قبل باقية فوق.",
  notConfigured: "المحادثة مو متاحة الحين.",
  // The chat's memory (lib/salem-followup.ts): what he says when a short
  // reply is read against his last answer rather than as a new question.
  moreIntro: "وهذي غيرها:",
  moreNone: "هذا كل اللي عندي — جرّب كلمة ثانية.",
  refineNone: "ما لقيت شي يجمع الاثنين — والأماكن اللي قبل باقية فوق.",
  // Before a narrowed answer whose first place did not move: the sentence
  // after it is the last reply word for word, and «بحر» then «أرخص» read as
  // ignored — the top three were already the cheapest, and every card that
  // changed was off the first screen (15 October). The price line only when
  // the order read the narrowing as cheaper (answer-order's `readAsks`), and
  // neither when it changed nothing at all: «ضيّقتها» would then be untrue.
  refineSameTop: "ضيّقتها لك — والأول ما تغيّر:",
  refineSameTopCheaper: "هذي أرخصها — والأول ما تغيّر:",
  where: "شوف المكان على الخريطة تحت.",
  /*
   * Four more replies the chat's memory reads (14 October), each of which was
   * searched and answered with a stranger: «كم مكان فيه؟» (a count, of the
   * answer on screen or of the whole guide), «الخامس» under four places (a
   * position past the end), «مو هذي» (a «no» to the answer, which stays), and
   * «كم سعره؟» (the guide holds a price band, never a price, and says so).
   */
  count: (found: string, query: string, seen: string | null) =>
    seen ? `لقيت ${found} عن «${query}» — وريتك ${seen} منها، وإذا تبي الباقي قول «غيره».` : `لقيت ${found} عن «${query}»، وهذا كل اللي عندي.`,
  countAll: (found: string) => `عندي ${found} بالكويت — قول لي وش تبي وأدوّر لك فيها.`,
  beyond: (ordinal: string, onScreen: string, more: boolean) =>
    `ما عندي ${ordinal} — اللي قدامك ${onScreen} بس.${more ? " قول «غيره» وأوريك غيرها." : ""}`,
  // «ما عندي خامس», and past the tenth by number: «ما عندي رقم ١٢».
  ordinals: ["أول", "ثاني", "ثالث", "رابع", "خامس", "سادس", "سابع", "ثامن", "تاسع", "عاشر"],
  ordinalNumber: (digits: string) => `رقم ${digits}`,
  reject: (one: boolean, more: boolean) =>
    one
      ? "ما عجبك؟ قول لي وش تبي بداله وأدوّر لك."
      : more
        ? "ما عجبتك؟ قول لي وش تبي بدالها، أو قول «غيره» وأوريك غيرها."
        : "ما عجبتك؟ قول لي وش تبي بدالها وأدوّر لك.",
  priceNote: (name: string, band: string) =>
    band ? `ما عندي أسعار ${name} بالضبط، بس المستوى «${band}».` : `ما عندي أسعار ${name} بالضبط.`,
  /*
   * What he says to a message that is not about places (lib/salem-followup.ts,
   * 8 October). Each of these was searched: «السلام عليكم» → «جرّب قصر
   * السلام», «مين أنت؟» → a bridge, «شكراً» and «هلا» → «ما لقيت شي». A
   * greeting in front of a question is answered with `opener`, then the
   * answer. None of them changes what the chat remembers.
   */
  opener: {
    salam: "وعليكم السلام!",
    greet: "هلا والله!",
    morning: "صباح النور!",
    evening: "مساء النور!",
  },
  askTail: "قول لي وش تبي — قهوة، بحر، مطعم، ولا طلعة عيال — وأدوّر لك.",
  social: {
    how: "الحمد لله بخير!",
    thanks: "العفو! إذا تبي شي ثاني قول لي.",
    afia: "الله يعافيك! إذا تبي شي ثاني قول لي.",
    who: "أنا سالم من «وين»، أدوّر لك وين تطلع بالكويت. قول لي وش تبي.",
    notShouq: "لا، أنا سالم. تبي شوق؟ اضغط على اسمها وكلّمها.",
    help: "اكتب لي وش تبي — «قهوة هادية»، «عشا على البحر»، أو اسم منطقة — وأعطيك أماكن على الخريطة، وتقدر ترسلها للربع.",
    bye: "الله يسلمك! حيّاك أي وقت.",
    ok: "تمام! إذا تبي غيرها قول «غيره»، أو اسألني عن شي ثاني.",
    okFresh: "تمام! قول لي وش تبي وأدوّر لك.",
    no: "أوكي! إذا احتجت شي قول لي.",
    // Somebody in distress (lib/social.ts, wholeAct). The same words as شوق's
    // line for it, and no places under them.
    care: "سلامتك أهم من كل شي. كلّم أحد تثق فيه الحين، وإذا الوضع خطر اتصل على ١١٢.",
  },
  // A follow-up with nothing to follow («غيره» as the first thing said), and
  // «قريب مني» on a page that never asks where you are.
  askSubject: "عن شنو؟ قول لي وش تبي — قهوة، بحر، مطعم، ولا طلعة عيال.",
  askArea: "ما أعرف وين أنت — قول لي منطقتك، مثل «السالمية» أو «حولي»، أو حدّد موقعك من الخريطة.",
  // A part of Kuwait the catalogue has nothing in: it used to be «ما لقيت شي…
  // جرّب… اسم منطقة», said to the name of a governorate.
  elsewhere: (area: string) => `ما عندي أماكن ب${area} للحين — جرّب «قهوة» أو «بحر» وأوريك اللي عندي.`,
  // An area named after an answer, with none of that answer's places in it.
  areaNone: (area: string) => `ما عندي منها شي ب${area} — والأماكن اللي قبل باقية فوق.`,
  // Under an answer: the map strip's one button, then the two beside each
  // other, or for one place the way there and its page (23 December).
  bigMap: "كبّر الخريطة",
  mapTitle: "خريطة الأماكن",
  share: "رسّلها للربع",
  seeAll: "شوف الكل",
  directions: "الاتجاهات",
  openPlace: "افتح الصفحة",
  // While the share panel's own code is on its way, and when it never came.
  loading: "لحظة…",
  shareFailed: "ما قدرنا نفتحها — جرّب مرة ثانية.",
  // The follow-up chips, to a screen reader: «تبي» was drawn before them.
  followLabel: "تبي",
  // What is left of the notice under the box once a message has gone.
  privacy: "الخصوصية",
  // The header's call button is his own: its label is callShouq in
  // SALEM_CALL_COPY (wain-ai.ts), «كلّم سالم».
  // The line over a question handed to him from شوق, so the chat says where it
  // picked up rather than looking like the visitor typed it.
  fromCall: "من مكالمتك مع شوق",
  fromShouq: "من جواب شوق",
  // The server's call-centre page, handing over the question asked there.
  fromCallCenter: "من مركز الاتصال",
  // After the question, the place picked with the agent before — it travels
  // with the job (lib/agent-job.ts).
  fromPicked: (name: string) => ` — واخترت «${name}»`,
  readAloud: "اقرا لي الردود",
  // The state, in words, for the button's tooltip and description (31 December):
  // the icon and its fill say it to a sighted visitor, the pressed state to a
  // screen reader, and the words say it on a desktop hover.
  readAloudOn: "مشغّل",
  readAloudOff: "مطفي",
} as const;
