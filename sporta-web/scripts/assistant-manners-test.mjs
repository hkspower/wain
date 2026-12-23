#!/usr/bin/env node
// سبورتا AI: how it behaves in a conversation (dropin/php-store/assistant-manners.php).
//
//   npm run test:assistant-manners    needs the rig's MariaDB (npm run sandbox); nothing is written and nothing leaves the machine
//
// WHAT IT HOLDS
//   1. A greeting is returned in kind, alone and in front of a question, in both languages; nobody is introduced twice.
//   2. The answer is in the language of the message, not of the page: the shop opens in Arabic and most of Kuwait reads English.
//   3. Someone who does not know what they want is asked who it is for and what for, and every choice offered has an answer.
//   4. A wrong answer is owned up to; the second miss in a row goes to a person, and an answer in between starts the count again.
//   5. Frustration and a complaint about the courier get an apology and a person, never a product or the delivery fee.
//   6. "Yes", "I'll take it", "in M?", "not these", "which one is better?" after pieces are acted on, from what the cards hold, and
//      nothing is ordered by a typed sentence.
//   7. ORDINARY QUESTIONS ARE LEFT ALONE: a message that only contains one of those words goes where it always went.
//   8. MUTANTS: the files are broken on purpose, in a copy; each must turn a check red.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ar, ask, runMutants, STORE } from './lib/assistant-asker.mjs'

const QUIET = process.argv.includes('--quiet')
let ok = 0
let fails = 0
const is = (cond, name, detail = '') => {
  if (cond) { ok++; if (!QUIET) console.log(`ok   ${name}`) } else { fails++; console.log(`FAIL ${name}${detail ? `  — ${String(detail).replace(/\n/g, ' / ').slice(0, 420)}` : ''}`) }
}
const head = (t) => { if (!QUIET) console.log(`\n== ${t}`) }

const G = { g: 1 }                                  // what the website and the app send with the first message: their welcome is on the screen
const slugs = (a) => a.items.map((p) => p.slug)
const NO_IDEA = /could not find anything|ما لقيت شي|do not have an answer|ما عندي جوابه/

// [message, rule]. A rule: `manner` is assistant_manners_last(); `has` / `not` are tried on the reply; `cards` on what stands under it;
// `intent`; `next` = how many questions are offered. Asked as the first message of the website's chat.
const SAID = [
  // ---- greetings
  ['السلام عليكم', { manner: 'hello', has: [/^وعليكم السلام ورحمة الله وبركاته\. كيف أقدر أساعدك؟$/], next: 3 }],
  ['سلام عليكم ورحمة الله', { manner: 'hello', has: [/^وعليكم السلام/] }],
  ['assalamualaikum', { manner: 'hello', has: [/^Wa alaikum assalam\. How can I help\?$/] }],
  ['salam alaikum', { manner: 'hello', has: [/^Wa alaikum assalam\./] }],
  ['صباح الخير', { manner: 'hello', has: [/^صباح النور\./] }],
  ['مساء الخير', { manner: 'hello', has: [/^مساء النور\./] }],
  ['good morning', { manner: 'hello', has: [/^Good morning\. How can I help\?$/] }],
  ['Good evening!', { manner: 'hello', has: [/^Good evening\./] }],
  ['sabah al khair', { manner: 'hello', has: [/^Good morning\./] }],
  ['hi', { manner: 'hello', has: [/^Hi\. How can I help\?$/], next: 3 }],
  ['هلا والله', { manner: 'hello', has: [/^يا هلا\. كيف أقدر أساعدك؟$/] }],
  ['are you there?', { manner: 'hello', has: [/^Yes, I am here\./] }],
  ['عندي سؤال', { manner: 'hello', has: [/^أكيد، تفضل\.$/] }],
  ['شلونك', { manner: 'hello', has: [/^بخير الحمد لله، تسلم\. كيف أقدر أساعدك؟$/] }],
  ['i am fine and you', { manner: 'fine', has: [/^I am well, thank you\./] }],
  ['رمضان كريم', { manner: 'hello', has: [/^الله أكرم/] }],
  ['Eid Mubarak', { manner: 'hello', has: [/^Eid Mubarak to you too\./] }],
  ['عيدكم مبارك', { manner: 'hello', has: [/^أيامك سعيدة/] }],
  ['كل عام وانتم بخير', { manner: 'hello', has: [/^وأنت بألف خير\./] }],
  ['جمعة مباركة', { manner: 'hello', has: [/^جمعة مباركة عليك\./] }],
  ['happy new year', { manner: 'hello', has: [/^Happy New Year to you too\./] }],
  // …and in front of a question: the question is answered too
  ['السلام عليكم، وين طلبي؟', { intent: 'order_status', has: [/^وعليكم السلام ورحمة الله وبركاته\. أرسل لي رقم الطلب/] }],
  ['صباح الخير عندكم ليقنز', { intent: 'search', has: [/^صباح النور\. لقيت لك هذي القطع:$/], cards: (i) => i.length === 4 }],
  ['رمضان كريم، عندكم ليقنز؟', { intent: 'search', has: [/^الله أكرم، ومبارك عليك الشهر\. لقيت لك/], cards: (i) => i.every((p) => p.slug.includes('leggings')) }],
  ['good evening, how much is delivery?', { intent: 'delivery', has: [/^Good evening\. Delivery inside Kuwait/] }],
  ['صباح الخير، متى يوصل الطلب', { intent: 'delivery', has: [/^صباح النور\. التوصيل داخل الكويت/] }],
  ['good morning, I have a question', { manner: 'hello', has: [/^Good morning\. How can I help\?$/] }],
  ['السلام عليكم، ابي شي حلو', { manner: 'guide', has: [/^وعليكم السلام ورحمة الله وبركاته\. يسعدني أساعدك تختار/] }],
  // ---- someone who does not know what they want
  ['i want something nice', { manner: 'guide', has: [/^Happy to help you choose\. Who is it for/], cards: (i) => i.length === 0, next: 4 }],
  ['ابي شي حلو', { manner: 'guide', has: [/لمن تبيها، ولأي شي؟$/], cards: (i) => i.length === 0, next: 4 }],
  ["i don't know what to buy", { manner: 'guide' }], ['محتار شنو اخذ', { manner: 'guide' }], ['ساعدني اختار', { manner: 'guide' }], ['help me choose something', { manner: 'guide' }],
  ['what should i buy', { manner: 'guide' }], ['i am not sure what to get', { manner: 'guide' }],
  ['for me', { manner: 'who', has: [/^For men or for women\?$/], next: 3 }],
  ['surprise me', { intent: 'recommend', cards: (i) => i.length > 0 }],
  ['i want to order', { manner: 'order', has: [/confirm the order yourself/], cards: (i) => i.length === 0 }],
  ['تقدر تطلب لي', { manner: 'order', has: [/وتأكد الطلب بنفسك/] }],
  // ---- it was wrong, or not clear
  ["that's not what i meant", { manner: 'wrong', has: [/^Sorry, I misread that\./], next: 3 }],
  ['مو هذا اللي ابيه', { manner: 'wrong', has: [/^آسف، فهمتك غلط\./] }], ['هذا مو اللي ابيه', { manner: 'wrong' }],
  ['wrong answer', { manner: 'wrong' }], ["you don't understand me", { manner: 'wrong' }], ['ما فهمت علي', { manner: 'wrong' }],
  ["i don't understand", { manner: 'explain', has: [/^Sorry, that was not clear\./] }],
  ['asdfgh', { manner: 'lost', has: [/^I did not catch that\./], next: 3 }], ['???', { manner: 'lost' }], ['شسيبل', { manner: 'lost' }],
  // ---- upset
  ['you are stupid', { manner: 'upset', intent: 'contact', has: [/^I am sorry about this\. WhatsApp us on \+965/], not: [/photo|order number/], cards: (i) => i.length === 0 }],
  ['this bot is so useless', { manner: 'upset', intent: 'contact' }], ['ما منك فايدة', { manner: 'upset', has: [/^آسف على هذا\./] }], ['غبي', { manner: 'upset' }], ['this is frustrating', { manner: 'upset' }],
  ['the delivery was terrible', { manner: 'complaint', intent: 'contact', has: [/follow it up with the courier/], not: [/KWD/] }],
  ['المندوب وقح', { manner: 'complaint', intent: 'contact', has: [/مع المندوب/] }],
  ['خدمتكم سيئة', { manner: 'complaint', intent: 'contact', has: [/^نعتذر عن هذا/] }],
  ['nobody answered my message', { manner: 'nobody', intent: 'contact', has: [/^Sorry about that/] }], ['ما احد رد علي', { manner: 'nobody', intent: 'contact' }],
  ['i want to die', { manner: 'care', has: [/someone you trust/, /112/], cards: (i) => i.length === 0, next: 0 }],
  // ---- small talk
  ['yes', { manner: 'yes', next: 3 }], ['لا', { manner: 'no', has: [/^ولا يهمك/], next: 0 }], ['no', { manner: 'no' }],
  ['sorry', { manner: 'excuse', has: [/^No problem at all/] }], ['السموحة', { manner: 'excuse' }], ['wait', { manner: 'wait', has: [/^Take your time/] }], ['لحظة', { manner: 'wait' }],
  ['you are the best', { manner: 'kind', has: [/^Thank you, that is kind/] }], ['كفو', { manner: 'kind' }], ['i love you', { manner: 'kind' }], ['i am bored', { manner: 'bored', next: 2 }],
  ['انا تعبان اليوم', { manner: 'feelings', has: [/^سلامتك/] }], ['happy birthday', { manner: 'birthday' }], ['اليوم عيد ميلادي', { manner: 'birthday', has: [/^كل عام وأنت بخير\./, /كود هدية/] }],
  ['تصبح على خير', { manner: 'night', has: [/^وأنت من أهل الخير\.$/] }], ['good', { intent: 'thanks' }], ['great, thanks', { intent: 'thanks', has: [/^Happy to help/] }], ['no thanks', { manner: 'no' }],
  ['what can you do', { intent: 'info', has: [/brands and materials/, /a gift/] }], ['شنو تقدر تسوي', { has: [/الماركات والخامات/] }],
]

// Conversations on the website: [[messages], rule for the last answer, page]. `turn` tries the whole conversation.
const TALKS = [
  // nobody is introduced twice
  [['hi', 'hello'], { has: [/^Hi\. How can I help\?$/] }],
  [['show me leggings', 'السلام عليكم'], { has: [/^وعليكم السلام ورحمة الله وبركاته\. كيف أقدر أساعدك؟$/], lang: 'ar' }],
  // the language of the talk
  [['where is my order'], { lang: 'en', has: [/^Send me your order number/] }, 'ar'],
  [['do you have black leggings', 'XL'], { lang: 'en' }, 'ar'],
  [['do you have black leggings', 'hoodie'], { lang: 'en', has: [/^Here is what I found/] }, 'ar'],
  [['do you have black leggings', 'ابي ليقنز احمر'], { lang: 'ar', has: [/^لقيت لك/] }, 'ar'],
  [['do you have black leggings', 'ابي ليقنز احمر', 'XL'], { lang: 'ar' }, 'ar'],
  [['cloudsoft leggings'], { lang: 'ar', has: [/^لقيت لك/] }, 'ar'], [['hoodie'], { lang: 'ar' }, 'ar'], [['wain talabi'], { lang: 'ar', has: [/^أرسل لي رقم الطلب/] }, 'ar'], [['hi'], { lang: 'ar', has: [/^يا هلا/] }, 'ar'],
  [['كم التوصيل'], { lang: 'ar', has: [/^التوصيل داخل الكويت/] }, 'en'], [['كم التوصيل', 'XL'], { lang: 'ar' }, 'en'],
  [['do you have عباية'], { lang: 'en' }, 'ar'],
  [['hoodie', 'english please', 'hoodie'], { lang: 'en', has: [/^Here is what I found/] }, 'ar'],
  [['english please'], { manner: 'language', lang: 'en', has: [/^Of course, I will answer in English/] }, 'ar'],
  [["i don't understand arabic"], { manner: 'language', lang: 'en' }, 'ar'], [['تكلم عربي'], { manner: 'language', lang: 'ar', has: [/^أكيد، أجاوبك بالعربي/] }, 'en'],
  // help me choose, to the end
  [['help me choose', 'For women'], { cards: (i) => i.length === 4, nextHas: 'Something for the gym' }],
  [['help me choose', 'For women', 'Something for the gym'], { has: [/^These fit what you said: leggings, a top and a jacket\./, /From their pages:/], cards: (i) => i.every((p) => p.category !== 'men') }],
  [['i want something nice', 'for men', 'running'], { cards: (i) => i.length > 0 && i.every((p) => p.category === 'men' || p.category === 'accessories') }],
  [['محتار', 'للنساء', 'شي للجيم'], { has: [/^هذي على اللي قلته/], cards: (i) => i.every((p) => p.category !== 'men') }],
  [['for me', 'both'], { has: [/^For the gym/], cards: (i) => i.length === 4 }],
  // the second miss in a row is a person's; an answer in between starts again
  [['blah blah', 'xyz abc'], { manner: 'person', has: [/^Sorry, I am not getting what you need\. WhatsApp us on \+965/], not: [NO_IDEA], next: 3 }],
  [['how much is delivery', 'wrong', 'that is not what i asked'], { manner: 'person' }],
  [['بلا بلا بلا', 'مو هذا قصدي'], { manner: 'person', has: [/^آسف، ما قدرت أفهم/] }],
  [['blah blah', 'leggings', 'xyz abc'], { has: [NO_IDEA], not: [/not getting what you need/] }],
  // what was wrong, or not clear, is named
  [['how much is delivery', 'wrong'], { manner: 'wrong', has: [/about delivery\?$/], nextHas: 'How long does delivery take?' }],
  [['اقدر ارجع', 'مو هذا قصدي'], { manner: 'wrong', has: [/عن الإرجاع؟$/], nextHas: 'كيف أبدأ الإرجاع؟' }],
  [['how much is delivery', "i don't understand"], { manner: 'explain', has: [/^In short:/, /• Fee: 1 KWD/, /• Time: within 24 hours/, /• Areas: all of Kuwait/] }],
  [['can i return it', 'what do you mean'], { manner: 'explain', has: [/• A free return or exchange within 2 days of delivery/, /• The piece is unworn, with its tags/, /Returns page/] }],
  [['كيف أدفع', 'ما فهمت'], { manner: 'explain', has: [/^باختصار:/, /• نقدًا: للمندوب/] }],
  [['how much is delivery', 'yes'], { intent: 'thanks' }],
  // the pieces on the screen
  [['show me leggings', 'yes'], { manner: 'take', has: [/^Which one would you like\?/], cards: (i, t) => i.length === 4 && i.every((p, k) => p.slug === t[0].items[k].slug) }],
  [['show me leggings', 'yes', 'the third one'], { manner: 'take', has: [/^Good choice\. Choose its size below/], cards: (i, t) => i.length === 1 && i[0].slug === t[0].items[2].slug }],
  [['show me leggings', 'yes', '2'], { manner: 'take', cards: (i, t) => i.length === 1 && i[0].slug === t[0].items[1].slug }],
  [['show me leggings', 'the second one'], { not: [/Good choice/], cards: (i) => i.length === 1 }],
  [['show me leggings', 'i like the second one'], { manner: 'take', has: [/^Good choice/], cards: (i, t) => i.length === 1 && i[0].slug === t[0].items[1].slug }],
  [['وريني ليقنز', 'ابيها'], { manner: 'take', has: [/^أي وحدة تبي؟/], cards: (i) => i.length === 4 }],
  [['وريني ليقنز', 'حلوين', 'ابي الاولى'], { manner: 'take', has: [/^اختيار حلو\./], cards: (i, t) => i.length === 1 && i[0].slug === t[0].items[0].slug }],
  [['show me the cap', 'i want it'], { manner: 'take', has: [/comes in one size/], cards: (i) => i.length === 1 }],
  [['show me leggings', 'add to cart'], { manner: 'take' }], [['show me leggings', 'buy'], { manner: 'take' }], [['show me leggings', 'i want 2 of them'], { manner: 'take' }], [['show me leggings', 'beautiful'], { manner: 'take' }],
  [['show me leggings', "i don't like them"], { manner: 'others', has: [/^No problem\. Here are some more:$/], cards: (i, t) => i.length === 4 && !i.some((p) => t[0].items.some((x) => x.slug === p.slug)) }],
  [['وريني ليقنز', 'ما عجبوني', 'مو حلوين', 'مو ذوقي'], { manner: 'others', has: [/^ولا يهمك\. هذي كل القطع اللي عندي/], cards: (i) => i.length === 0 }],
  [['show me leggings', 'no'], { manner: 'no', has: [/another kind, colour or budget\?$/], nextHas: 'Show me more' }],
  [['show me leggings', 'what is this'], { manner: 'how', has: [/^These are pieces you can buy/], cards: (i) => i.length === 4 }],
  [['show me leggings', 'which one is better'], { manner: 'which', has: [/^I cannot call one better/, /• Lowest price: /], not: [/best|popular/], cards: (i) => i.length === 4 }],
  [['show me leggings', 'which one is better', 'Something for the gym'], { has: [/From their pages:/], cards: (i) => i.every((p) => p.slug.includes('leggings')) }],
  // …and what only looks like it
  [['show me leggings', "i'll take the black one"], { cards: (i) => i[0]?.slug.includes('black') }],
  [['show me leggings', 'can i return it'], { intent: 'returns' }], [['وريني ليقنز', 'ابي ارجعها'], { intent: 'returns' }], [['show me leggings', 'nice'], { intent: 'thanks' }], [['show me leggings', 'ok thanks'], { intent: 'thanks' }],
  [['show me leggings', 'what is this made of'], { has: [/78% nylon/] }], [['show me leggings', 'show me hoodies'], { cards: (i) => i.length > 0 && !i.some((p) => p.slug.includes('leggings')) }],
]

// ORDINARY QUESTIONS THAT CONTAIN ONE OF THE WORDS. `manner` must be null, and the intent the one the shop's own answer has.
const LEFT = [
  ['this jacket is useless in the rain', null], ['i received the wrong item', 'contact'], ['this is not what i ordered', 'contact'], ['هذا مو اللي طلبته', 'contact'], ['wrong size', 'contact'], ['i want to return it', 'returns'],
  ["i don't like it can i return it", 'returns'], ['yes i received it but it is damaged', 'contact'], ['wait how much is delivery', 'delivery'], ['sorry where is my order', 'order_status'], ['help me track my order', 'order_status'],
  ['i want something for the gym', 'search'], ['thank you but where is my order', 'order_status'], ['cancel my order', 'cancel'], ['what is cotton', 'info'], ['what is the return policy', 'returns'], ['لو سمحت كم التوصيل', 'delivery'],
  ['your prices are ridiculous', 'contact'], ['the site is useless', 'contact'], ['ما ابي الطلب', 'cancel'], ['stop sending me messages', 'contact'], ['k', 'thanks'], ['good quality?', 'info'], ['nice shorts', 'search'], ['anything under 5', 'search'],
  ['شي جديد', 'recommend'], ['ابي شي رخيص', 'search'], ['do you deliver on friday', 'delivery'], ['can i order from saudi', 'delivery'], ['i want to order leggings', 'search'], ['ابي اطلب ليقنز', 'search'], ['محتار بين L و XL', 'sizes'], ['M?', 'sizes'],
  ['SP1UYQXK2LHQ06N', 'order_status'], ['no pockets?', null], ['is the second one free', null], ['i love the sculpt jacket', null], ['thanks', 'thanks'], ['bye', 'thanks'], ['can i talk to a person', 'contact'], ['who are you', 'info'],
]

/** Every check a mutant can turn red, as [name, passed, detail]. */
async function checks(dir) {
  const out = []
  const put = (name, pass, detail = '') => out.push([name, !!pass, detail])
  const [a, b, c] = await Promise.all([
    ask([...SAID.map(([q]) => ({ say: [q], about: G })), ...LEFT.map(([q]) => ({ say: [q], about: G }))], { dir }),
    ask(TALKS.map(([say, , page]) => ({ say, page, about: G })), { dir }),
    // the same without a note: WhatsApp, and a page from before notes. The shop's own welcome is still said, after the greeting.
    ask(['hi', 'السلام عليكم', 'good morning', 'help me choose', 'i want to order', 'ابي شي للجيم'], { dir }),
  ])
  const judge = (label, talk, rule) => {
    const last = talk[talk.length - 1]
    const bad = []
    if ('manner' in rule && last.manner !== rule.manner) bad.push(`manner ${last.manner}`)
    if (rule.intent && last.intent !== rule.intent) bad.push(`intent ${last.intent}`)
    if (rule.lang && last.lang !== rule.lang) bad.push(`language ${last.lang}`)
    if (rule.next !== undefined && (last.next ?? []).length !== rule.next) bad.push(`offers ${JSON.stringify(last.next)}`)
    if (rule.nextHas && !(last.next ?? []).includes(rule.nextHas)) bad.push(`offers ${JSON.stringify(last.next)}`)
    for (const re of rule.has ?? []) if (!re.test(last.reply)) bad.push(`no ${re}`)
    for (const re of rule.not ?? []) if (re.test(last.reply)) bad.push(`has ${re}`)
    if (rule.cards && !rule.cards(last.items, talk)) bad.push(`cards ${slugs(last).join(',') || 'none'}`)
    put(label, bad.length === 0, `${bad.join('; ')} | ${last.reply}`)
  }
  SAID.forEach(([q, rule], i) => judge(`«${q}»${rule.manner ? ` ${rule.manner}` : ''}`, a.answers[i], rule))
  LEFT.forEach(([q, intent], i) => {
    const x = a.answers[SAID.length + i][0]
    put(`«${q}» is left to the rest of the assistant`, x.manner === null && (intent === null || x.intent === intent), `${x.manner} ${x.intent} ${x.reply}`)
  })
  TALKS.forEach(([talk, rule, page], i) => judge(`${page ? `[${page} page] ` : ''}${talk.map((q) => `«${q}»`).join(' then ')}`, b.answers[i], rule))
  const w = c.answers.map((t) => t[0])
  put('without a note the shop\'s welcome is said, after the greeting', w[0].canned.includes('greeting') && /^وعليكم السلام ورحمة الله وبركاته\. أهلًا بك في سبورتا/.test(w[1].reply) && /^Good morning\. Welcome to Sporta/.test(w[2].reply), w.slice(0, 3).map((x) => x.reply).join(' | '))
  put('…"help me choose" is guided there too, and an order is not promised', w[3].manner === 'guide' && w[4].manner === null && !/add it to your order/.test(w[4].reply), `${w[3].reply} | ${w[4].reply}`)
  // The size of the one piece on the screen, read from its own card.
  const s = b.rows.find((r) => r.sizes.length > 0 && Object.values(r.sizes).some((n) => n > 0) && r.kind === 'legging')
  const all = [...a.answers, ...b.answers, ...c.answers].flat()
  put('no answer says an order was placed', all.every((x) => !/(?:is|has been) (?:placed|ordered)|I (?:have )?(?:added|ordered)|تم (?:الطلب|تقديم)|أضفت(?:ها|ه)? لك/.test(x.reply)), all.find((x) => /I (?:have )?(?:added|ordered)/.test(x.reply))?.reply)
  put('every answer is in one language', all.every((x) => ar(x.reply) === (x.lang === 'ar')), all.filter((x) => ar(x.reply) !== (x.lang === 'ar')).map((x) => `${x.q}: ${x.reply}`).join(' | '))
  put('…and what it offers next is too', all.every((x) => (x.next ?? []).every((q) => ar(q) === (x.lang === 'ar'))), all.filter((x) => (x.next ?? []).some((q) => ar(q) !== (x.lang === 'ar'))).map((x) => `${x.q}: ${x.next}`).join(' | '))
  put('no answer has an empty place, or a word written twice', all.every((x) => !/\(\)|: \.|, \.|، \.|undefined|null| {2}|\b(\w{3,}) \1\b/.test(x.reply)), all.filter((x) => /\(\)|: \.|, \.|، \.|undefined|null| {2}|\b(\w{3,}) \1\b/.test(x.reply)).map((x) => `${x.q}: ${x.reply}`).join(' | '))
  put('nothing extra leaves with an answer', all.every((x) => x.keys.every((k) => ['intent', 'reply', 'data', 'source', 'about', 'next', 'lang', 'speak'].includes(k))), [...new Set(all.flatMap((x) => x.keys))].join(','))
  return { out, all, probe: s }
}

head('greetings, doubt, mistakes, frustration, small talk, the pieces on the screen')
const real = await checks(STORE)
for (const [name, pass, detail] of real.out) is(pass, name, detail)

head('a size is answered from the piece\'s own card')
{
  // Three leggings with known stock: M and L, only L, and sold out.
  const sql = ["delete from product_variants where slug like 'sculpt-leggings-%'", ...['black:M:4', 'black:L:2', 'grey:L:1', 'grey:M:0', 'navy:M:0'].map((x) => {
    const [c, z, n] = x.split(':')
    return `insert into product_variants (sku,slug,size,stock) values ('T-${c}-${z}','sculpt-leggings-${c}','${z}',${n})`
  })]
  const { answers } = await ask([
    { say: ['sculpt leggings in black', 'the first one', 'in M?'], about: G }, { say: ['sculpt leggings in grey', 'the first one', 'do you have it in M'], about: G },
    { say: ['sculpt leggings in black', "i'll take the first one in L"], about: G }, { say: ['sculpt leggings in grey', "i'll take the first one in M"], about: G }, { say: ['ليقنز سكالبت اسود', 'الاول', 'مقاس لارج'], about: G },
  ], { sql })
  const r = answers.map((t) => t[t.length - 1])
  is(/^Yes, size M is in stock\./.test(r[0].reply) && r[0].items.length === 1, '"in M?" of a piece that has M', r[0].reply)
  is(/^Size M is not in stock for this piece\. In stock: L\.$/.test(r[1].reply), '"do you have it in M" of one that has not: what it has', r[1].reply)
  is(/^Good choice, and size L is in stock\. Choose it below/.test(r[2].reply) && r[2].items.length === 1, '"I\'ll take the first one in L"', r[2].reply)
  is(/^Size M is not in stock/.test(r[3].reply), '…and in a size that is sold out', r[3].reply)
  is(/^نعم، مقاس \u200EL متوفر\./.test(r[4].reply), 'the same in Arabic', r[4].reply)
}

head('the owner\'s settings')
{
  const [ship, back, own] = await Promise.all([
    ask([{ say: ['how much is delivery', "i don't understand"], about: G }, { say: ['كم التوصيل', 'ما فهمت'], about: G }], { sql: ["insert into settings (name, value) values ('shipping', '{\"v\":1,\"free_over_fils\":20000,\"zones\":{\"jahra\":{\"enabled\":false}}}') on duplicate key update value=values(value)"] }),
    ask([{ say: ['can i return it', 'what do you mean'], about: G }], { sql: ["insert into settings (name, value) values ('returns_policy', '{\"window_days\":7,\"allow_return\":true,\"allow_exchange\":false}') on duplicate key update value=values(value)"] }),
    ask([{ say: ['hi', 'hi'], about: G }], { sql: ["insert into settings (name, value) values ('assistant_config', '{\"welcome_en\":\"Welcome from the owner.\",\"welcome_ar\":\"\\u0623\\u0647\\u0644\\u064b\\u0627\"}') on duplicate key update value=values(value)"] }),
  ])
  const last = (x, i) => x.answers[i][x.answers[i].length - 1].reply
  is(/Fee: 1 KWD, free from 20 KWD/.test(last(ship, 0)) && /except Jahra/.test(last(ship, 0)), '"in short" says the owner\'s fee, free amount and closed governorate', last(ship, 0))
  is(/١ د\.ك، ومجانًا من ٢٠ د\.ك/.test(last(ship, 1)) && /ما عدا الجهراء/.test(last(ship, 1)), '…in Arabic too', last(ship, 1))
  is(/A free return within 7 days/.test(last(back, 0)) && !/exchange/.test(last(back, 0)), '"in short" says the owner\'s days, and no exchange when it is off', last(back, 0))
  is(/Welcome from the owner\./.test(own.answers[0][0].reply) && !/Welcome from the owner/.test(own.answers[0][1].reply), 'a welcome the owner wrote is said once, on the first hello', own.answers[0].map((x) => x.reply).join(' | '))
}

head('the note, and the questions it offers')
{
  const bad = [{ m: 99, g: 99, v: 'fr', w: 'drop table' }, { m: '3', g: null, v: ['ar'], w: 7 }, { m: -4, g: -1, v: 'AR', w: 'TAKE' }]
  const { answers } = await ask(bad.map((about) => ({ say: ['how much is delivery', 'hello'], about })))
  const notes = answers.flat().map((x) => x.about)
  is(notes.every((n) => n.m >= 0 && n.m <= 9 && n.g === 2 && ['', 'ar', 'en'].includes(n.v) && ['', 'take', 'who', 'which'].includes(n.w)), 'a note that was tampered with goes back clean', JSON.stringify(notes))
  is(answers[0][0].intent === 'delivery' && /^Delivery/.test(answers[0][0].reply), '…and only the count of misses was believed, which an answer clears', answers[0][0].reply)

  // Every question it offers, asked in the conversation it is offered in, has an answer that is not "say that again".
  const offered = new Map()
  for (const x of real.all) for (const q of x.next ?? []) { const k = `${x.about?.i ?? ''}|${x.about?.t ?? ''}|${x.lang}|${q}`; if (!offered.has(k)) offered.set(k, { say: [q], about: { ...x.about, m: 0 }, page: x.lang, after: x.q }) }
  const list = [...offered.values()]
  const { answers: next } = await ask(list)
  const dead = next.map((t, i) => [list[i], t[0]]).filter(([, x]) => x.canned.length > 0 || NO_IDEA.test(x.reply) || ['wrong', 'lost', 'person', 'explain'].includes(x.manner))
  is(list.length > 40 && dead.length === 0, `each of the ${list.length} questions it offers has an answer`, dead.slice(0, 6).map(([l, x]) => `after «${l.after}»: «${l.say[0]}» -> ${x.reply.slice(0, 60)}`).join(' | '))
  is(real.all.every((x) => (x.next ?? []).length <= 4 && (x.next ?? []).every((q) => q.length <= 40)), 'never more than four of them, and each is short')
  const deny = readFileSync(join(STORE, '.htaccess'), 'utf8').match(/<FilesMatch "\^\(([^)]+)\)\\\.php\$">/)?.[1].split('|') ?? []
  is(deny.includes('assistant-manners'), 'the file cannot be opened from outside', deny.join(','))
}

head('the files broken on purpose: each mutant turns a check red')
{
  const FILE = 'assistant-manners.php'
  await runMutants([
    ['a greeting is not returned', FILE, (s) => s.replace("        $say[] = $ar ? $sayAr : $sayEn;\n", '')],
    ['the answer is in the language of the page', FILE, (s) => s.replace("    return $known >= 1 || count($words) >= 5 ? 'en' : $keep;", '    return $keep;')],
    ['a product name typed in English turns the answer English', FILE, (s) => s.replace("    return $known >= 1 || count($words) >= 5 ? 'en' : $keep;", "    return 'en';")],
    ['the language of the talk is forgotten', 'assistant.php', (s) => s.replace("'v' => $lang === $page ? '' : $lang,", "'v' => '',")],
    ['the shop introduces itself on every hello', FILE, (s) => s.replace("$short = $note['g'] >= 2 || ($note['g'] === 1 && !$own);", '$short = false;')],
    ['nobody who is unsure is guided', FILE, (s) => s.replace("return $answer('guide', $L('يسعدني أساعدك تختار.", "return null; return $answer('guide', $L('يسعدني أساعدك تختار.")],
    ['the second miss says the same sentence again', FILE, (s) => s.replace('    if ($missed >= 2) {', '    if ($missed >= 99) {')],
    ['misses are counted over the whole talk, not in a row', FILE, (s) => s.replace("$missed = $miss ? $note['m'] + 1 : 0;", "$missed = $note['m'] + ($miss ? 1 : 0);")],
    ['an insult is answered as a broken parcel', FILE, (s) => s.replace("return $answer('upset',", "return null; return $answer('upset',")],
    ['a complaint about the courier gets the delivery fee', FILE, (s) => s.replace("return $answer('complaint',", "return null; return $answer('complaint',")],
    ['"not what I ordered" is read as a wrong answer', FILE, (s) => s.replace('قصدته|سوالي|سالت عنه', 'قصدته|سوالي|طلبته|سالت عنه')],
    ['"not these" shows the same pieces again', FILE, (s) => s.replace("'skip' => $note['n'], 'note' => $note['i'], 'ask' => null]", "'skip' => $page, 'note' => $note['i'], 'ask' => null]")],
    ['"yes" after pieces is a search', FILE, (s) => s.replace("        if ($pieces) return $on('take');\n        if ($topic", '        if ($topic')],
    ['"the third one" after "which one?" only describes it', FILE, (s) => s.replace("if ($nth !== null && $note['w'] === 'take' && $words <= 4) return $on('take', $nth, $q['size']);", '')],
    ['a size that is sold out is called in stock', FILE, (s) => s.replace('if ($size !== null && !in_array($size, $sizes, true)) {', 'if (false) {'), async (dir) => {
      const { answers } = await ask([{ say: ['show me leggings', "i'll take the second one in 5XL"], about: G }], { dir })
      return [['a size the piece has not is not in stock', !/size 5XL is in stock/.test(answers[0][1].reply), answers[0][1].reply]]
    }],
    ['"for the gym" after "for women" forgets the women', 'assistant-mind.php', (s) => s.replace("if ((($had['gender'] && !$had['type']) || $about['w'] === 'which')", "if (($about['w'] === 'which')")],
    ['leggings are forgotten when the shopper says what they are for', 'assistant-mind.php', (s) => s.replace("|| $about['w'] === 'which')", '|| false)')],
    ['one piece is called the best', FILE, (s) => s.replace('I cannot call one better, but here is how they differ:', 'This one is the best and most popular:')],
    ['a word inside a longer question is enough', FILE, (s) => s.replace("preg_match('/^(?:' . $re . ')$/u', $w) === 1;", "preg_match('/(?:' . $re . ')/u', $w) === 1;")],
  ], async (dir) => (await checks(dir)).out, is)
}

console.log(`\n${ok} ok, ${fails} FAIL`)
process.exit(fails ? 1 : 0)
