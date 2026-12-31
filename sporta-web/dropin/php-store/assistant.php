<?php
// سبورتا AI — the shop assistant's brain.
//
// WHAT IT IS, AND THE ONE DECISION EVERYTHING ELSE FOLLOWS FROM
//
// Customers ask a shop four things: where is my order, when does it arrive, can
// I send it back, and do you have my size. Every one of those has a RIGHT
// ANSWER sitting in this database, and an answer that is merely plausible is
// worse than no answer at all — "your order shipped yesterday" invented by a
// language model is a complaint, a refund and a lost customer.
//
// So the facts are looked up, never generated. This file matches what the
// customer asked to an INTENT, runs a real query for it, and answers from the
// row. A language model is optional (see assistant_llm below) and is only ever
// allowed to phrase an answer around facts already fetched here — it is never
// the source of one, and the shop works completely without it.
//
// The intent matching is deliberately boring: normalise, then look for words.
// It is auditable, it costs nothing, it cannot be prompt-injected, it answers
// in milliseconds on shared hosting, and it is right or it says it does not know.
declare(strict_types=1);

// The knowledge layer: what was actually asked, and the answer built from the owner's settings (assistant-faq.php).
// A copy of this file loaded alone (the regression harness loads old revisions that way) simply has no second reading.
if (is_file(__DIR__ . '/assistant-faq.php')) require_once __DIR__ . '/assistant-faq.php';
// What a message asks when it asks several things, and what a short question means after the last answer (assistant-mind.php).
if (is_file(__DIR__ . '/assistant-mind.php') && is_file(__DIR__ . '/assistant-faq.php')) require_once __DIR__ . '/assistant-mind.php';
// Brands, materials, what a piece has, and pieces by what they are for (assistant-know.php).
if (is_file(__DIR__ . '/assistant-know.php') && is_file(__DIR__ . '/assistant-faq.php')) require_once __DIR__ . '/assistant-know.php';
// How it behaves in a conversation: greetings returned, doubt guided, misses owned up to, the language it is written to (assistant-manners.php).
if (is_file(__DIR__ . '/assistant-manners.php') && is_file(__DIR__ . '/assistant-mind.php') && is_file(__DIR__ . '/assistant-faq.php')) require_once __DIR__ . '/assistant-manners.php';

// ---------------------------------------------------------------- normalising
//
// ARABIC IS WHY THIS FUNCTION EXISTS. The same question arrives spelled a
// dozen ways and none of them are wrong:
//
//   أين طلبي / اين طلبي / وين طلبي / وين طلبى     — hamza, and ya vs alef maqsura
//   التوصيل / التوصيــل                            — tatweel, the decorative stretch
//   مَتى يوصل                                       — diacritics, common in careful typing
//   طلب رقم ٥                                       — Arabic-Indic digits
//
// A keyword list that does not fold these matches roughly none of them, which
// is exactly how "Arabic support" ships broken while the English tests pass.
function assistant_normalise(string $s): string
{
    $s = mb_strtolower(trim($s));
    // THE PHONE'S PUNCTUATION, NOT THE KEYBOARD'S. iOS types ’ in "what’s new"
    // and "where’s my parcel", and a keyword written with ' matched neither —
    // the two most natural phrasings of two real questions. A non-breaking
    // space pasted from an SMS is a space.
    $s = strtr($s, ["\u{2019}" => "'", "\u{2018}" => "'", "\u{02BC}" => "'", "\u{00A0}" => ' ']);
    // Zero-width and direction marks are formatting, never meaning — and one
    // pasted inside an order number used to cut it in half.
    $s = preg_replace('/[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}\x{FEFF}]/u', '', $s) ?? $s;
    // CONTRACTIONS TYPED WITHOUT THEIR APOSTROPHE are the contraction. A phone
    // keyboard in a hurry writes "didnt", "wasnt", "cant", "dont", and every
    // negation list in this file is spelled with the apostrophe — so "payment
    // went through but i didnt get an email" was no complaint at all (it was
    // answered with the payment-methods line, which invites a second payment)
    // while the same sentence with "didn't" reached a person. The fold is done
    // HERE, once, and keywords go through this function too (assistant_needle),
    // so a list written either way matches either spelling. Only the unambiguous
    // ones: "wont" and "cant" are not words, "ill", "id", "hed", "were" and
    // "well" are, and are left alone.
    $s = preg_replace('/(?<![a-z\x27])(did|does|do|is|are|was|were|has|have|had|would|could|should|ca|wo)nt(?![a-z])/',
                      "$1n't", $s) ?? $s;
    $map = [
        // Alef in all its forms, and the ta marbuta / ha confusion.
        'أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ٱ' => 'ا',
        'ى' => 'ي', 'ئ' => 'ي', 'ؤ' => 'و', 'ة' => 'ه',
        // Tatweel and the harakat: decoration, never meaning.
        'ـ' => '', 'ً' => '', 'ٌ' => '', 'ٍ' => '', 'َ' => '', 'ُ' => '', 'ِ' => '',
        'ّ' => '', 'ْ' => '', 'ٰ' => '',
    ];
    // STRETCHED LETTERS, as typed when someone is hurrying or saying the word out loud: «تووصيل» (the و doubled),
    // «ارجااع» (the ا doubled), «ابيي» (the ي doubled). Three or more of ANY Arabic letter is one letter; two alefs or
    // waws is one; two yaas is one only at the end of a word (see below). This runs BEFORE the letter map: the map itself makes a double و out of ؤ («مسؤول»
    // is «مسوول» after it), and that double is a real spelling, not a stretch. The keywords go through this function
    // too (assistant_needle), so a list that spells a word once still matches a stretched one. Measured on the rig:
    // «تووصيل كم» and «ارجااع المنتج» were «ما لقيت شي يطابق كلامك» before this.
    // Arabic-Indic and Eastern digits are not letters: «١٠٠٠» (1000) keeps its three zeros, so the lookahead skips a digit as the first char.
    $s = preg_replace('/(?![\x{0660}-\x{0669}\x{06F0}-\x{06F9}])(\p{Arabic})\1{2,}/u', '$1', $s) ?? $s;
    // A DOUBLED YA IN THE MIDDLE OF A WORD IS NOT A STRETCH: «تغيير» (change) is spelled with two yaas, and
    // collapsing it made the keyword «تغير», which sits inside «يتغير» (it changes). «يتغير المقاس بعد الغسيل
    // يصغر؟» was sent to returns. A yaa doubled at the END of a word is a stretch («ابيي»), and so is a doubled
    // alef or waw anywhere («ارجااع», «تووصيل»).
    $s = preg_replace('/([او])\1/u', '$1', $s) ?? $s;
    $s = preg_replace('/يي(?![\p{L}\p{N}])/u', 'ي', $s) ?? $s;
    $s = strtr($s, $map);
    // Arabic-Indic and Eastern Arabic-Indic digits -> ASCII, so an order number
    // or a budget typed on an Arabic keyboard still matches. The Arabic decimal
    // separator too, or «٥٫٥ د.ك» is two numbers.
    $s = strtr($s, ['٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9',
                    '۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9',
                    '٫'=>'.']);
    // THE ARABIC «ما» GLUED TO ITS VERB is the same negation as «ما» beside it:
    // «ماجاني تأكيد», «ماوصلني», «الطلب ماجا», «ماعاد ابي», «ماابي». Every list
    // here spells the negation as its own word, so a joined one matched nothing
    // and the sentence was told «ما لقيت شي» (a failed-search log, not a person).
    // Done AFTER the folding above, on the folded spelling, and only before a verb
    // the lists know — never «ماء», «ماركة», «ماستر», «ماتش» — keeping a leading و/ف.
    $s = preg_replace('/(?<![\p{L}\p{N}])([وف]?)ما(?=(?:جا|وصل|تاكد|ابي|ابغ|عاد|اشتي|انعمل|اندفع|استلم|تسلم|ظهر|طلع|صار|لقيت|يوصل|يجي|اقدر|يمديني|ينفع|انقبل|انرجع|رجع|نزل|بغيت|يشتغل|اشتغل|يفتح|فتح)|تم(?![\p{L}]))/u',
                      '$1ما ', $s) ?? $s;
    return trim(preg_replace('/\s+/u', ' ', $s) ?? $s);
}

// HOW A KEYWORD MATCHES, decided once per keyword and remembered.
//
// ENGLISH MATCHES WHOLE WORDS; ARABIC MATCHES INSIDE WORDS. They are opposite
// rules because the languages are built oppositely:
//
//   * Arabic glues its articles and prefixes on (التوصيل is "the delivery",
//     وبكم is "and how much"), so a word boundary would miss most real
//     questions. Substring stays the Arabic default.
//   * English does not, and substring matching there was a disaster: "hi"
//     sat inside shirt/white/this/which/ship, "hey" inside "they", "cod" inside
//     "code", "card" inside "cardigan", "fit" inside "fitness" — so "do you have
//     white t-shirts" was answered with a welcome and the T-shirt could not be
//     found in English at all.
//
// The small syntax, so each list stays readable:
//   word      English: whole word, plus a plural s on words of 4+ letters
//             ("returns", but "hi" never matches "his"). Arabic: substring.
//   word*     English stem: "deliver*" is delivery/delivered/deliveries.
//   ^word     Arabic, start of a word only: «^الغي» is ألغي but not للبالغين.
//   ^word$    Arabic, the whole word: «^هلا$» is هلا but not الهلال.
function assistant_needle(string $raw): array
{
    static $memo = [];
    if (isset($memo[$raw])) return $memo[$raw];
    $start = $raw !== '' && $raw[0] === '^';
    $end   = str_ends_with($raw, '$');
    $stem  = str_ends_with($raw, '*');
    $n = assistant_normalise(trim($raw, '^$*'));
    if ($n === '') return $memo[$raw] = ['none', ''];
    if (preg_match("/^[a-z0-9 '\\-]+$/", $n)) {
        // NEVER falls back to a substring test: that fallback is exactly the
        // bug this replaces ("they" still contained "hey").
        $tail = $stem ? '' : ((strlen($n) >= 4 ? 's?' : '') . '(?![a-z0-9])');
        return $memo[$raw] = ['re', '/(?<![a-z0-9])' . preg_quote($n, '/') . $tail . '/u'];
    }
    if ($start || $end) {
        return $memo[$raw] = ['re', '/' . ($start ? '(?<![\p{L}\p{N}])' : '') . preg_quote($n, '/')
                                    . ($end ? '(?![\p{L}\p{N}])' : '') . '/u'];
    }
    return $memo[$raw] = ['sub', $n];
}

// Does the (normalised) text contain any of these keywords? See above for how.
function assistant_has(string $hay, array $needles): bool
{
    foreach ($needles as $raw) {
        [$kind, $p] = assistant_needle($raw);
        if ($kind === 're' ? preg_match($p, $hay) === 1 : ($kind === 'sub' && str_contains($hay, $p))) return true;
    }
    return false;
}

// ------------------------------------------------------------------ intents
//
// The two lists that are read in two places, so they cannot drift apart.

// What a timing question sounds like. assistant_intent routes on it, and
// assistant_answer reads it again to decide whether "where is my order" was
// really "WHEN is my order" — one list, so the two can never disagree.
function assistant_delivery_words(): array
{
    // «متى أستلم الطلب» («when do I receive my order») went to the contact answer: a delivery time, not a call.
    return ['توصيل', 'شحن', 'يوصل', '^توصل', 'متي يصل', 'متي استلم', 'مندوب', 'يجي الطلب', 'كم يوم',
            // ROUND SIX: «الديليفري» / «الدلفري» (delivery, in Arabic script).
            'ديليفري', 'دليفري', 'ديلفري', 'دلفري', 'ديليفرى', 'تسلمون', 'تسلمني',
            // ROUND FIVE: the MSA future, «متى سيصل الطلب» / «متى سيصلني الطلب» — only «متي يصل» was here.
            'سيصل', 'سيصلني', 'سيصلك', 'سيوصل', 'متي سيصل', 'متي ستصل', 'متي ستصلني',
            // ROUND THREE (finding 16): «بأي وقت يصل الطلب؟», «موعد وصول الطلب» - the MSA present of «وصل».
            'وقت يصل', 'وقت وصول', 'موعد وصول', 'يصل الطلب', 'يصل طلبي',
            'tawseel', 'twseel', 'delivry',
            'deliver*', 'shipping', 'ship', 'shipped', 'arrive', 'arrived', 'arriving',
            // NOT a bare "how long": "how long are the leggings" is about the
            // garment, and was answered with the courier's timetable.
            'how long does', 'how long will', 'how long for', 'how long to', 'how long until',
            'how many days', 'how soon',
            // «متى يجيني الطلب», «كم ياخذ وقت؟». Not a bare «يجيني»: «المقاس
            // يجيني؟» is "will the size fit me".
            'متي يجيني', 'متي بيجيني', 'يجيني الطلب', 'ياخذ وقت', 'تاخذ وقت', 'كم ياخذ', 'كم تاخذ', 'كم يطول',
            // NOT a bare "when will", and not a bare "when will it / they"
            // either: those were the PARCEL's timetable for "when will they
            // call me back", "when will it be available in XL" and "when will
            // it go on sale". Only the parcel's own verbs: arrive (above),
            // come, get here, be delivered (deliver*), reach.
            'when will it come', 'when will they come', 'when does it come', 'will it reach', 'will they reach',
            'it reach me', 'when will i get it', 'when will i get my', 'when will i receive', 'when will i have it',
            'when will i have my', 'when do i get it', 'when do i get my', 'receive it', 'get here', 'get to me',
            'expect it', 'expect my', 'expect the parcel', 'expect the package', 'expect the order',
            // The courier is the delivery: "can the courier come in the
            // evening" was a greeting (by "evening"), "can the driver leave it
            // at the door" «ما لقيت شي».
            'courier', 'driver', 'delivery guy', 'delivery man',
            'get it today', 'get it tomorrow', 'have it today', 'have it tomorrow', 'come today', 'come tomorrow',
            'arrive today', 'arrive tomorrow', 'send it today', 'send it tomorrow', 'deliver today', 'deliver tomorrow',
            'it today', 'it tomorrow', 'by tomorrow', 'before friday', 'before the weekend'];
}

// "When will it be back" is about STOCK, not the courier. English only: the
// Arabic delivery words (يوصل/توصيل) never name a restock, and «يرجع» is also
// money coming back (a refund), which must reach the returns test. Not a bare
// "available": "is delivery available to Jahra" is a delivery question.
function assistant_restock_words(): array
{
    return ['restock*', 'back in stock', 'in stock again', 'be back', 'come back', 'coming back',
            'available again', 'sold out', 'in stock', 'new stock', 'it be available', 'they be available',
            'be available in', 'have size', 'have it in', 'have them in'];
}

// WHAT A SALE QUESTION SOUNDS LIKE — one list, read by the router and by the
// shelf (assistant_recommend), so «في تخفيض؟» cannot be routed to search while
// the shelf would have known it. It was two lists, and «تخفيض» and «عرض» sat
// only in the shelf's, which never saw them: «في تخفيض؟» and «في عرض؟» were
// answered «ما لقيت شي يطابق كلامك», which reads as "no deals".
//
// «عرض» as a whole word: it is inside «معرض» (a showroom) and «عرضه» (its
// width). «خصم» the NOUN only, anchored: the verb «انخصم» is money taken,
// sent to a person long before (assistant_money_complaint).
function assistant_sale_words(): array
{
    return ['^خصم$', '^الخصم$', '^بخصم$', '^والخصم$', 'في خصم', 'خصومات', 'عروض', '^عرض$', '^العرض$',
            '^بعرض$', 'تخفيض', 'تنزيلات', 'الجمعه البيضاء',
            'sale', 'on sale', 'discount*', 'offers', 'any offer', 'special offer', 'deals', 'any deal',
            'good deal', 'best deal', 'great deal', 'promo', 'promos', 'promotion*',
            'black friday', 'white friday'];
}

// MONEY TAKEN THAT SHOULD NOT HAVE BEEN. In Kuwaiti banking «خصم» is also the
// VERB "debited" — «انخصم المبلغ مرتين» is "the amount was taken twice" — and
// the shop's own stage_unpaid line says «إذا خُصم المبلغ من حسابك», so
// customers say it back. A substring 'خصم' answered those complaints with the
// discount shelf, and the shelf never reaches a person. They go to contact,
// which is handed off: somebody has to look at the payment.
//
// The discount NOUN is matched separately and anchored (assistant_sale_words),
// so «في خصم؟» is still a question about offers.
//
// THESE ALONE SAY MONEY MOVED, AND SAY IT IN THE PAST: each is a complaint on
// its own, even inside an "if". Round two listed the bare "money taken",
// "payment taken" and "two payments" here, and "is payment taken at delivery?",
// "can I split it into two payments" were emailed to staff as PAYMENT PROBLEMs
// — those are assistant_money_weak's, which a question about how paying works
// does not reach.
function assistant_money_words(): array
{
    return ['^انخصم', '^خصمو', '^خصمت', '^تم خصم', 'خصم مني', 'خصمو مني', 'انسحب المبلغ', '^انسحب', '^سحبو',
            'سحب مني', 'سحبت مني', 'دفعت مرتين', 'انخصم مرتين', 'تم الدفع مرتين', 'انحسب علي', 'انحسبت علي',
            'نزل من حسابي', 'نزلت من حسابي', 'طلع من حسابي', 'طلعت من حسابي', 'راح من حسابي', 'راحت من حسابي',
            'من حسابي مرتين', '^انحجز', 'المبلغ محجوز', 'محجوز من حسابي',
            'charged me twice', 'double charged', 'charged me', 'i was charged', 'was charged', 'were charged',
            'got charged', 'been charged', 'paid twice', 'money was taken', 'payment was taken', 'took my money',
            'took money', 'took the money', 'taken from my account', 'went through twice', 'charged my card',
            'card was charged', 'card got charged', 'billed twice', 'billed me', 'was billed', 'been billed',
            'double billed', 'was deducted', 'were deducted', 'got deducted', 'was debited', 'got debited',
            'money left my', 'left my account',
            // ROUND FOUR: the ways money is said to have gone that the lists above
            // did not hold. «اخذتوا فلوسي», «سحبتوا مني فلوس» ("you took my
            // money"), «رسالة خصم من البنك» (the bank's debit SMS) and Arabizi
            // "flosi inkhasmat marteen" went to the search box or the offers shelf,
            // and "I was overcharged" / "the money is gone" to nowhere.
            'اخذتوا فلوس', 'اخذتو فلوس', 'اخذتم فلوس', 'خذتوا فلوس', 'خذتو فلوس', 'خذيتو فلوس', 'خذيتوا فلوس', 'اخذو فلوس',
            'اخذتوا المبلغ', 'اخذتو المبلغ', 'اخذتم المبلغ', 'خذتو المبلغ', 'سحبتوا', 'سحبتو', 'سحبتم', 'دفعت مره ثانيه',
            'دفعت مره اخرى', 'رساله خصم', 'خصم من البنك', 'خصم من حسابي', 'خصم من بطاقتي', 'خصم من البطاقه', 'راحت فلوسي',
            'فلوسي راحت', 'فلوسي انخصم',
            'took my payment', 'took my cash', 'took the payment', 'taken my money', 'money is gone', 'money gone',
            'money was gone', 'money disappeared', 'overcharged', 'over charged', 'over-charged', 'charged too much',
            'charged extra', 'charged more than', 'wrongly charged', 'charged by mistake', 'charged again', 'paid again',
            'paid a second time', 'paid for a second time', 'paid it twice', 'paid two times', 'paid double',
            'double paid', 'payment done twice', 'payment made twice', 'transferred the money', 'transferred money',
            'i transferred', 'i have transferred', "i've transferred", 'deducted from', 'money deducted', 'amount deducted',
            'amount debited', 'debited from', 'charged to my card', 'charge on my card',
            // ROUND FIVE: the duplicate, the deduction as a noun, the hold, the debt, and the MSA
            // «تم السحب من بطاقتي» ("it was withdrawn from my card"). «دفع مكرر» is a duplicate payment.
            'double payment', 'duplicate payment', 'duplicated payment', 'duplicate charge', 'double charge', 'two charges',
            '2 charges', 'two deductions', '2 deductions', 'deduction message', 'deduction sms', 'debit message',
            'debit sms', 'you owe me', 'owe me money', 'owe me a refund',
            'دفع مكرر', 'سحب مكرر', 'خصم مكرر', '^تم السحب', '^تم سحب', '^تم الخصم من', 'مبلغ مكرر',
            // Arabizi: "inkhasam", "in7asab", "khasamo" (debited); the money itself is in $pay below.
            'inkhasm*', 'inkhasam*', 'enkhasm*', 'enkhasam*', 'in7asab*', 'in7asam*', 'inhasab*', 'khasamo', 'khasmo',
            'sa7abo', 'sa7abou', 'sahabo',
            // ROUND SIX (second review): money gone from the account, said as the bank statement shows it
            // or the Gulf way. "two transactions on my statement", "gone from my card", "you kept my
            // money" went to the failed-search log, and «نقص من حسابي» / «قصوا من حسابي» / «انقص رصيدي» /
            // «بنكي خصم» («نقص» and «قص» are how Kuwait says "was taken off") to «ما لقيت شي».
            'two transactions', '2 transactions', 'duplicate transaction*', 'double transaction*', 'transactions on my',
            'transaction on my statement', 'on my statement', 'on my bank statement', 'lost my money',
            'kept my money', 'keeping my money', 'kept the money', 'gone from my card', 'gone from my account',
            'gone from my bank', 'left my card', 'taken from my card', 'taken off my card', 'taken off my account',
            'انقص رصيدي', 'نقص رصيدي', 'نقص من حسابي', 'انقص من حسابي', 'نقص من رصيدي', 'انقص من رصيدي', 'نقص من بطاقتي',
            'انقص من بطاقتي', 'نقصو من', 'قصوا من حسابي', 'قصو من حسابي', 'قص من حسابي', 'قصوا من رصيدي', 'قصوا من بطاقتي',
            'طلع من بطاقتي', 'طلعت من بطاقتي', 'نزل من بطاقتي', 'نزلت من بطاقتي', 'راح من بطاقتي', 'راحت من بطاقتي',
            'راح من رصيدي', 'نزل من رصيدي', 'طلع من رصيدي', 'بنكي خصم', 'بنكي سحب', 'بنكي نقص', 'البنك خصم', 'البنك سحب',
            'خصم بنكي', 'عمليتين', 'عمليه مكرره', 'عمليه ثانيه من حسابي',
            // ROUND THREE (finding 3, 21): the bank as «بنكي», the Gulf «كرت» (a card; not «كرتون»), the card as the
            // thing the money left, and the dual «خصمين / خصمتين / سحبتين» (two deductions). «شفت خصم من بنكي من سبورتا»
            // went to the discount shelf and «نزل من كرتي» to the list of payment methods - which invites a second payment.
            'خصم من بنكي', 'خصم من كرتي', 'خصم من الكرت', 'خصم من الفيزا', 'خصم من كي نت', 'خصم من الماستر', 'خصم من رصيدي',
            'نزل من كرتي', 'نزلت من كرتي', 'طلع من كرتي', 'طلعت من كرتي', 'راح من كرتي', 'راحت من كرتي',
            'نزل من الكرت', 'نزلت من الكرت', 'طلع من الكرت', 'طلعت من الكرت', 'راح من الكرت', 'راحت من الكرت',
            'سحب من كرتي', 'سحبو من كرتي', 'سحب من الكرت', 'سحبو من الكرت', 'سحب من بنكي', 'خصموا من كرتي', 'خصمو من كرتي',
            'خصمين', 'خصمتين', 'سحبتين', 'سحبتان', 'خصمان'];
}

// Money words that say it moved only when the sentence is not asking how
// paying works: "charged twice" is a complaint, "will I be charged twice for
// delivery if I order 2 items" a question about the fee.
function assistant_money_weak(): array
{
    return ['charged twice', 'charged two times', 'double charge', 'deducted', 'debited', 'money taken',
            'payment taken', 'two payments', 'card charged', '^ينخصم', '^تنخصم', 'خصم المبلغ', 'سحب المبلغ',
            // ROUND FIVE: a hold on the card (it may be a hold the bank puts on a pending authorisation).
            'money on hold', 'money is on hold', 'funds on hold', 'amount on hold', 'payment on hold', 'on hold from my',
            'hold on my card', 'held on my card', '^ينسحب', '^تنسحب'];
}

// MONEY TAKEN, SAID THE WAY PEOPLE SAY IT. assistant_money_words held only the
// exact sentences the first review quoted, so "my card was charged but the order
// failed" got the payment-methods line, and «المبلغ نزل من حسابي والطلب ما انعمل»
// got «ما لقيت شي» — and n8n only logs a failed search, so nobody heard either.
//
// Three ways in: a past-tense phrase that alone says money moved; a weaker
// money phrase; or a payment word next to what went wrong (failed, pending,
// unpaid, «مو مؤكد»). "But" and «بس» only with a PAST money word — «تقبلون
// كي نت بس؟» is "KNET only?", not a complaint.
//
// NOT A QUESTION ABOUT HOW PAYING WORKS. The last two ways in are closed to a
// hypothetical ("what if my payment fails?", «اذا فشل الدفع شسوي؟») with no
// past money word in it, and to a sentence that opens by asking (is / will /
// can / do / هل) about WHEN or an instalment ("is my payment pending until
// delivery?", "can I split it into two payments", «يعني تقسيط»). Those are
// the payment or delivery questions they were before round two. "Double" is
// a complaint only next to money that moved — "do you charge double for
// express delivery" is a fee question. «حسابي» is not a payment word on its
// own: «فشل تسجيل الدخول لحسابي» is a log-in that failed.
//
// NOT A DISCOUNT QUESTION. "is the discount deducted automatically?" and «تم
// خصم ١٠٪ من السعر؟» say money came OFF, and were emailed to staff as somebody
// wanting a person. A message that names a discount and nothing that went wrong
// is left for the offers shelf.
// "WHAT DOES PENDING MEAN", "payment pending, is that normal": asking what a
// STATE is, with no failure word beside it. Not a payment problem (it was emailed
// to staff as PAYMENT PROBLEM: money taken, order not right) and not the list of
// payment methods either — the answer is that order's own stage, which is one
// look-up away: the router sends it to order_status, which asks for the number,
// and stage_unpaid then says what is true of it and where to write if money left.
function assistant_pending_meaning(string $t): bool
{
    return assistant_has($t, ['what does', 'what do you mean', 'what is', "what's", 'whats', 'meaning', 'mean',
                              'is that normal', 'is this normal', 'is it normal', 'يعني ايش', 'شنو يعني',
                              'وش يعني', 'معنى', 'طبيعي'])
        && assistant_has($t, ['pending', 'unpaid', 'not paid', 'معلق', 'غير مدفوع', 'مو مدفوع'])
        && !assistant_has($t, ['failed', 'fail', 'error', 'twice', 'charged', 'taken', 'deducted', 'فشل', 'مرتين', 'انخصم']);
}

// A NEGATED "PAID" IS NOT A PAID: "I haven't paid yet, how do I pay", «ما دفعت للحين». The message with the negated
// verb taken out, so that the past-tense money words ("paid", «دفعت», «حولت») are read only where the customer SAYS
// they paid. Otherwise "paid … yet … haven't" counted as money taken, and "I haven't paid yet" was apologised to
// as a payment problem (second review).
function assistant_unnegated_paid(string $t): string
{
    $x = preg_replace('/(?<![a-z])(?:haven\'t|have\s+not|hadn\'t|didn\'t|did\s+not|not|never|yet\s+to|still\s+need\s+to|need\s+to|want\s+to|how\s+(?:do|can|should)\s+i)\s+(?:\w+\s+)?(?:paid|pay|payed|made)(?![a-z])/', ' ', $t) ?? $t;
    return preg_replace('/(?<![\p{L}\p{N}])(?:ما|لم|لا|لسه)\s+(?:\p{L}+\s+)?(?:دفعت|ادفع|حولت)(?![\p{L}\p{N}])/u', ' ', $x) ?? $x;
}

function assistant_money_complaint(string $t): bool
{
    // «not paid» is NOT here (round three, finding 5): "I have not paid" and "not paid yet" are a customer who has yet to pay, and
    // were emailed to staff as PAYMENT PROBLEM. What the ORDER says about itself - "it shows not paid" - still is.
    $wrong = ['twice', 'two times', '2 times', 'failed', 'fail', 'error', 'pending', 'unpaid', 'says not paid', 'shows not paid',
              'showing not paid', 'status not paid', 'status is not paid', 'marked not paid', 'is still not paid',
              'not confirmed', 'no confirmation', 'no order', 'not placed', 'not go through', 'did not go through',
              "didn't go through", 'declined but', 'says unpaid', 'shows unpaid',
              'مرتين', 'مرتان', '^دبل', 'ما تاكد', 'ما تأكد', 'مو مؤكد', 'مب مؤكد', 'غير مؤكد', 'ما ظهر',
              'غير مدفوع', 'مو مدفوع', 'ما انعمل', 'ما اندفع', 'فشل', '^خطا', 'ايرور', 'معلق', 'ولا وصلني تاكيد',
              'ما وصلني تاكيد', 'والطلب ما',
              // ROUND FOUR: "I paid and nothing happened", "the page froze",
              // "my payment is stuck" — the payment is in a state the customer
              // cannot see into, and the money may have left.
              'nothing happened', 'nothing happen', 'no response', 'not responding', 'froze', 'frozen', 'freez*', 'stuck',
              'hung', 'timed out', 'timeout', 'crashed', 'did not get a confirmation', "didn't get a confirmation",
              'did not receive a confirmation', "didn't receive a confirmation", 'not get a confirmation',
              'without a confirmation', 'no email', 'marteen', 'marten', 'mrten', 'martein',
              'ما صار شي', 'ما صار شيء', 'ولا شي صار', 'ما وصلني ايميل', 'ما وصل ايميل', 'ما وصلني رساله', 'ما جاني تاكيد',
              'ما جا تاكيد',
              // ROUND SIX: the order that is NOT THERE after the money went, said the other ways — "order not
              // visible / missing / not showing", «ولا انعمل الطلب» (the «ولا» for «ما»), «ولم يتم تأكيد الطلب»,
              // «ولا شفت طلبي». Each used to be the payment-methods line, which invites a second payment.
              'not visible', 'order missing', 'order is missing', 'order not found', 'not showing', 'not show up', 'did not show',
              "didn't show", 'not appear*', 'order did not', "order didn't", "don't see my order", 'do not see my order',
              "can't see my order", 'cannot see my order', 'no sign of', 'ولا انعمل', 'ولا اندفع', 'ولم يتم تاكيد', 'لم يتم تاكيد',
              'لم يتم الطلب', 'ما تم تاكيد', 'ولا شفت', 'ما شفت طلبي', 'ما شفت الطلب', 'ما يظهر', 'ما لقيت طلبي', 'ما لقيت الطلب'];
    // «ما رجعت» of a REFUND is a chase (assistant_refund_status), not this.
    // Negated confirmation, with the noun between: "did not get a PAYMENT confirmation".
    $noConfirm = preg_match('/(?:did\s*not|didn\'t|never|no|without|not)\s+(?:get|got|receive|received|have|had)?\s*(?:a\s+|any\s+|the\s+|my\s+)?(?:payment\s+|order\s+|email\s+)?(?:confirmation|receipt|confirm)/', $t) === 1;
    $past = ['paid', 'payment went through', 'went through', 'was charged', 'got charged', 'were charged',
             'was taken', 'was deducted', 'دفعت', 'تم الدفع', 'انخصم', 'خصمو', 'سحبو',
             'i made a payment', 'i made the payment', 'made a payment', 'made the payment', 'payment made',
             'payment done', 'i transferred', 'transferred', 'paid already', 'already paid', 'لقد دفعت', 'قمت بالدفع',
             // ROUND SIX: «حولت المبلغ» / «تم تحويل المبلغ» — the customer's own transfer.
             'حولت', 'تم تحويل', 'payment went', 'money went'];
    $tp = assistant_unnegated_paid($t);
    // WHAT A COMPLAINT SAYS AFTER "BUT": something did NOT happen. "I paid …
    // but want to change the size" carries a past money word and a "but" and is
    // a customer with a change to make, not a payment problem — it was emailed
    // to staff as PAYMENT PROBLEM: money taken, order not right.
    $negAfter = ['nothing', 'not', 'no', 'never', 'failed', 'fail', "didn't", "hasn't", "haven't", "wasn't", "isn't", "can't",
                 'cannot', 'without', 'still', 'neither', '^ما$', '^لا$', '^لم$', '^ولا$', '^مو$', '^مب$', 'بدون', 'للحين',
                 'لحد الحين', 'لحد الان'];
    // Twice, on purpose: "I paid twice for the same item because I wanted two".
    // A mistake word beside it keeps it a complaint.
    $onPurpose = assistant_has($t, ['because i wanted', 'because i want', 'on purpose', 'intentionally', 'i wanted two',
                                    'wanted two', 'two items', '2 items', 'two of the same', 'عن قصد', 'لاني ابي', 'عشان ابي'])
        && !assistant_has($t, ['mistake', 'accident', 'failed', 'error', 'nothing', 'بالغلط', 'غلط', 'فشل']);
    if ($onPurpose) return false;
    $direct = assistant_has($t, assistant_money_words())
        // "they took KD 14 from my card", "you pulled 14 KD from my account": the money, a verb of taking, and WHERE it left
        // (round three, finding 3). A question that opens with how / when / what is taken out again just below.
        || preg_match('/(?<![a-z])(?:took|taken|pulled|withdrew|withdrawn|drew|drawn|removed|deducted|debited|charged)\s+(?:[\w.]+\s+){0,5}?(?:from|off|out\s+of)\s+(?:my|our)\s+(?:card|account|bank|visa|wallet|balance)(?![a-z])/', $t) === 1;
    // "I wasn't charged", "I haven't been charged yet", "the card was not charged": the customer is saying NO money moved. The
    // charge words are the same ones a complaint uses, and these were emailed to staff as PAYMENT PROBLEM (round three, finding
    // 5). A negated charge is not a complaint on its own; "…but the order failed" is still one, through $wrong below.
    if ($direct && preg_match('/(?:(?<![a-z])(?:not|never|no)|n\'t)\s+(?:\w+\s+){0,2}(?:charged|billed|deducted|debited)(?![a-z])/', $t) === 1
        && !assistant_has($t, ['twice', 'two times', 'double', 'مرتين'])) {
        $direct = false;
    }
    // The ways a payment is said to have gone MISSING, which need a payment word beside
    // them (round five). SPECIFIC ones — a page, a browser or a phone that stopped; a bank
    // page that did not send the customer back — can only be about paying. GENERIC ones —
    // «ما في طلب», «ولا شي», "nothing came" — also need the customer to say they paid, or
    // «ما في كي نت؟» ("is there no KNET?") would be a complaint.
    $lostSpecific = ['page closed', 'browser closed', 'tab closed', 'app closed', 'window closed', 'closed the page', 'closed the browser',
                     'closed the tab', 'closed the app', 'closed my browser', 'closed by itself', 'phone died', 'phone is dead',
                     'phone went dead', 'phone turned off', 'phone switched off', 'phone shut', 'battery died', 'ran out of battery',
                     'lost connection', 'lost signal', 'connection dropped', 'connection lost', 'connection cut', 'internet cut',
                     'internet dropped', 'internet went', 'session expired', 'session timed out', 'went blank', 'blank page',
                     'white page', 'white screen', 'came back blank', 'not redirected', 'never redirected', 'was not redirected',
                     'was never redirected', 'did not redirect', "didn't redirect", 'did not return me', "didn't return me",
                     'did not take me back', "didn't take me back", 'did not send me back', "didn't send me back",
                     'ما رجعني', 'ما رجع للموقع', 'ما رجعت للموقع', 'ما رجعنا للموقع', 'ما حولني', 'ما حولتني',
                     '^وقف', '^وقفت', '^علق', '^علقت', '^يعلق', '^تعلق', 'سكر المتصفح', 'سكرت الصفحه', 'سكرت المتصفح',
                     'اغلق المتصفح', 'اغلقت المتصفح', 'اغلقت الصفحه', 'انطفا', 'انطفى', 'انفصل النت', 'انقطع النت', 'انقطع الانترنت'];
    $lostBack = preg_match('/(?:not|n\'t|never)\s+(?:\w+\s+){0,2}(?:come|go|return|redirect\w*|take\s+me|send\s+me)\s+(?:me\s+)?back\s+(?:to\s+)?(?:the|your|this|my|sporta|its)\s+(?:\w+\s+)?(?:site|website|shop|store|page|sporta)/', $t) === 1;
    $lostGeneric = ['ما في طلب', 'مافي طلب', 'ما فيه طلب', 'ما في تاكيد', 'مافي تاكيد', 'ولا في تاكيد', 'ما في ايميل', 'مافي ايميل',
                    'ما في رساله', 'مافي رساله', 'ما في اشعار', 'مافي اشعار', 'ولا شي', 'ولا شيء', 'ما وصلني شي', 'ولا وصلني شي',
                    'ما وصل شي', 'ما وصلني اي شي', 'ما طلع لي', 'ما طلعلي', 'ما اجاني', 'ما جاني اشعار', 'ما جاني ايميل',
                    'لم اتلق', 'لم يظهر', 'ولم يظهر', 'لم تظهر', 'ما ظهر لي', 'لم يصلني تاكيد', 'ولم يصلني', 'اكثر من مره',
                    'اكثر من مرتين', 'مكرر', 'dfa3t w ma', 'ma wsalni', 'ma wasalni', 'ma wslni', 'ma jani', 'ma tm', 'ma sar',
                    'nothing came', 'nothing arrived', 'no order', 'no email', 'nothing in my email'];
    $paidWord = array_merge($past, ['paying', 'after payment', 'after the payment', 'after i paid', 'after paying', 'قمت بالدفع',
                                    'بعد الدفع', 'بعد ما دفعت', 'بالدفع', 'dfa3t', 'dfa3to', 'dafa3t', 'dafaet', 'dfaet']);
    // "Please confirm my payment": the customer paid and wants to hear that it arrived. A person
    // can see it; the payment-methods line is the one answer that invites a second payment.
    // Never a question that opens with is / how / when…: "how do I confirm my payment".
    $confirmAsk = ['did you receive my payment', 'have you received my payment', 'did you get my payment', 'payment received',
                   'confirm my payment', 'confirm the payment', 'confirm payment', 'please confirm', 'confirm receipt',
                   'payment completed', 'payment complete', 'payment is done', 'payment was done', 'payment done',
                   'وصلكم الدفع', 'وصلكم المبلغ', 'استلمتوا الدفع', 'استلمتم الدفع', 'استلمتوا المبلغ', 'تاكيد الدفع', 'اكدوا الدفع'];
    $startsAsking = preg_match('/^(?:is|are|will|would|can|could|do|does|should|how|what|when|where|why|هل|كيف|متي|وش|شنو|ايش)(?![\p{L}\p{N}])/u', $t) === 1;
    // An overcharge: what was taken is MORE than what was shown, or the discount did not land. "Paid" alone is
    // not enough for "the full price" — "I paid the full amount, when does it ship" is not a complaint — but
    // "charged / billed / deducted" are, and so is «انخصم المبلغ كامل».
    $overCharged = ['charged', 'billed', 'deducted', 'debited', 'taken', 'انخصم', 'انسحب', 'خصمو', 'سحبو', 'انحسب'];
    $overAny = ['charged', 'billed', 'paid', 'deducted', 'debited', 'انخصم', 'انسحب', 'دفعت', 'سحبو', 'خصمو', 'انحسب'];
    $overcharge = false;
    // A QUESTION THAT OPENS WITH when / how / what / where («متى», «كيف», «شلون», «وقت») is about how paying
    // works: "when is my card charged", "how is payment taken", «متى ينخصم المبلغ». Unless the sentence
    // says the money DID move (was / got / been, «تم»), says it moved twice, or owns a mistake: "when was
    // my card charged twice" is still a complaint. («Why» is left out: "why was I charged twice".)
    $opensAsking = preg_match('/^(?:when|how|what|where|متي|كيف|شلون|وقت|وش|شنو|ايش)(?![\p{L}\p{N}])/u', $t) === 1
        && !assistant_has($t, ['was', 'were', 'got', 'been', 'did', 'has', 'have', 'had', 'twice', 'two times', 'double', 'mistake',
                               'wrong', '^تم$', 'انخصم', 'خصمو', 'سحبو', 'مرتين', 'بالغلط', 'غلط']);
    // The strong money words that are really about WHEN money is taken ("when is the money deducted", "what gets charged to
    // my card", «متى ينخصم المبلغ») do not make a complaint when the sentence opens by asking.
    // A YES/NO QUESTION ABOUT WHEN the money is taken, with no past tense and no mistake: "is the amount deducted now or later",
    // "is the amount debited at once", "is my money deducted from my account at checkout". Those are how paying works (the
    // payment line), not a payment problem. A past word, a mistake or a failure keeps it a complaint.
    $askWhen = preg_match('/^(?:is|are|will|would|can|could|do|does|should|هل)(?![\p{L}\p{N}])/u', $t) === 1
        && assistant_has($t, ['now', 'immediately', 'at once', 'right away', 'straight away', 'instantly', 'later', 'at checkout',
                              'when i order', 'as soon as', 'مباشر', 'فورا', 'الحين', 'حالا', 'عند الطلب', 'بعدين', 'اول ما', 'وقت الطلب']);
    if ($direct && $askWhen && !assistant_has($t, ['was', 'were', 'got', 'been', 'did', 'has', 'have', 'had', 'already', 'twice',
            'two times', 'double', 'mistake', 'wrong', 'failed', 'fail', 'error', 'no order', 'not placed', 'without',
            'تم', 'انخصم', 'خصمو', 'سحبو', 'مرتين', 'بالغلط', 'غلط', 'للحين', 'فشل', 'خطا'])) {
        $direct = false;
    }
    if ($direct && $opensAsking && !assistant_has($t, array_diff(assistant_money_words(), ['money deducted', 'amount deducted',
            'deducted from', 'amount debited', 'debited from', 'charged to my card', 'charge on my card', '^تم السحب', '^تم سحب']))) {
        $direct = false;
    }
    // An overcharge outranks a discount word (below), whichever way the money word was found.
    $overcharge = assistant_has($t, ['overcharg*', 'over charged', 'over-charged'])
        || (assistant_has($t, ['full price', 'full amount', 'whole price', 'whole amount', 'كامل', 'كاملا', 'زياده'])
            && assistant_has($t, $overCharged))
        || (assistant_has($t, ['not applied', 'was not applied', "wasn't applied", 'did not apply', "didn't apply", 'more than the',
                               'more than listed', 'more than it', 'more than i', 'higher than', 'wrong total', 'wrong amount',
                               'wrong price', 'higher price', 'اكثر من السعر', 'اكثر من المفروض', 'اكثر من المبلغ', 'مو صحيح',
                               'مب صحيح']) && assistant_has($t, $overAny))
        || (preg_match('/\d[^.?!]{0,12}instead of\s+\d/', $t) === 1 && assistant_has($t, $overAny));
    // A LOOK-UP OF A PAYMENT THAT ALREADY HAPPENED: «استلمتوا الدفع؟», «وصلكم المبلغ؟», "did the payment go through". Asked, not
    // reported as lost; a complaint word or a past-tense money word keeps it a complaint.
    if (!$overcharge && !$noConfirm && !assistant_has($t, $wrong) && !assistant_has($t, $past)
        && assistant_has($t, ['استلمتوا الدفع', 'استلمتم الدفع', 'استلمتوا المبلغ', 'استلمتم المبلغ', 'وصلكم المبلغ', 'وصلكم الدفع',
                              'did the payment work', 'did my payment work', 'did the payment go through'])) {
        return false;
    }
    if (!$direct) {
        $hypothetical = !assistant_has($tp, $past)
            && assistant_has($t, ['if', 'what if', 'in case', 'what happens', '^اذا$', '^لو$', 'في حال', '^لنفرض',
                                  // "I don't want to be charged twice", "make sure I am not charged twice": a wish for the future.
                                  'make sure', 'be sure', 'to avoid', 'want to avoid', "don't want to be", 'do not want to be',
                                  "dont want to be", 'prevent', 'ensure', 'ما ابي ينخصم', 'ما ابغى ينخصم', 'اتاكد ان']);
        $howItWorks = assistant_pending_meaning($t) || assistant_has($t, ['تقسيط', 'اقساط', '^قسط', 'installment*', 'instalment*', 'split', 'tabby',
                                         'tamara', '^تابي$', 'تمارا', 'pay in two', 'pay in 2', 'in two payments', 'in 2 payments', 'two installments'])
            || $opensAsking
            || (preg_match('/(?:^|[.,!?؟،]\s*)(?:is|are|will|would|can|could|do|does|should|هل)\s/u', $t) === 1
                && assistant_has($t, ['when', 'at delivery', 'on delivery', 'upon delivery', 'until', 'before',
                                      'upfront', 'in advance', 'often', 'usually', 'normally', 'ever', 'متي',
                                      'عند الاستلام', 'عند التوصيل', 'قبل',
                                      // ROUND SIX: the other words for WHEN — "is my card charged immediately",
                                      // «هل ينخصم المبلغ مباشرة» — were a PAYMENT PROBLEM email to the shop.
                                      'immediately', 'instantly', 'straight away', 'straightaway', 'right away', 'at once', 'now',
                                      'later', 'at checkout', 'when i order', 'after i order', 'as soon as', 'مباشره', 'فورا',
                                      'عند الطلب', 'بعدين', 'حالا', 'الحين', 'اول ما', 'لما']));
        if (!$hypothetical && !$howItWorks) {
            $pay = ['payment', 'payments', 'paid', 'paying', 'charged', 'charge', 'money', 'amount', 'knet', 'bank', 'my card',
                    'billed', 'transaction', 'دفعت', 'الدفع', 'دفع', 'المبلغ', 'الفلوس', 'فلوسي', 'البطاقه', 'كي نت',
                    'البنك', 'العمليه', 'المصرف', 'بنكي', 'رصيدي', 'flosi', 'flousi', 'floosi', 'fulusi', 'dfa3t', 'dfa3to', 'dafa3t', 'dafaet', 'dfaet'];
            // A SENTENCE THAT OPENS BY ASKING (is / are / will / can / do / هل) and says nothing in the past tense
            // about money is asking how paying works, whichever word for WHEN it uses: "is my card charged", "will
            // it be deducted" (round six). A past word — was / got / been / «تم» / «انخصم» — or a mistake keeps it a
            // complaint.
            $yesNoAsk = preg_match('/^(?:is|are|will|would|can|could|do|does|should|هل)(?![\p{L}\p{N}])/u', $t) === 1
                && !assistant_has($t, ['was', 'were', 'got', 'been', 'did', 'has', 'have', 'had', 'already', 'twice', 'two times',
                                       'double', 'mistake', 'wrong', '^تم$', 'انخصم', 'خصمو', 'سحبو', 'مرتين', 'بالغلط', 'غلط', 'للحين']);
            $direct = (assistant_has($t, assistant_money_weak()) && !$yesNoAsk)
                || $overcharge
                || (assistant_has($t, $pay) && (assistant_has($t, $wrong) || $noConfirm
                    || (assistant_has($t, ['double']) && assistant_has($t, ['charged', 'paid', 'billed', 'taken', 'deducted']))
                    || (assistant_has($tp, $past) && assistant_has($t, ['but', 'however', 'and', 'then', 'yet', '^بس$', '^لكن$', '^بعدين$'])
                        && assistant_has($t, $negAfter))
                    || assistant_has($t, $lostSpecific) || $lostBack
                    || (assistant_has($t, $paidWord) && assistant_has($t, $lostGeneric))
                    || (!$startsAsking && assistant_has($t, $confirmAsk) && assistant_has($t, ['payment', 'paid', 'pay', 'knet', 'دفع', 'الدفع', 'المبلغ', 'كي نت']))));
        }
    }
    if (!$direct) return false;
    $discount = assistant_has($t, ['discount*', 'code', 'coupon*', 'promo*', 'voucher*', 'offer*', 'sale',
                                   'كود', 'كوبون', 'عرض', 'عروض', 'تخفيض', 'السعر', 'خصومات', '%', '٪', 'بالميه']);
    // A discount word suppresses the complaint (it is an offers question), unless something went wrong
    // — or the customer says what they were charged was MORE than the price, which is a billing dispute
    // whether or not a code was involved (round five).
    return !$discount || $overcharge || assistant_has($t, $wrong) || $noConfirm;
}

// OPENING HOURS. Sporta is an online shop with no door to open, so "what time do you close", "are you open now",
// «هل انتم مفتوحين» and «دوامكم» are answered with the location line (online only, how to reach us) rather than
// «ما لقيت شي» — which, with a hello in front, was the Welcome line and a question nobody was told about.
function assistant_hours_question(string $t): bool
{
    return assistant_has($t, ['opening hours', 'opening times', 'opening time', 'working hours', 'business hours', 'store hours',
                              'shop hours', 'office hours', 'closing time', 'what time do you open', 'what time do you close',
                              'what time are you open', 'what time does the shop', 'what time does the store', 'what time you close',
                              'what time you open', 'when do you open', 'when do you close', 'when are you open', 'when are you closed',
                              'are you open', 'are you closed', 'are you still open', 'is the shop open', 'is the store open',
                              'is the shop closed', 'is the store closed', 'do you open on', 'do you close', 'open on friday',
                              'open on sunday', 'open on saturday', 'open now', 'open today', 'open tonight', 'do you work on', 'do you work friday',
                              'تشتغلون', 'تداومون', 'دوام يوم',
                              'دوامكم', 'اوقات الدوام', 'ساعات الدوام', 'ساعات العمل', 'مواعيد العمل', 'مواعيد الدوام', 'اوقات العمل',
                              'وقت الدوام', 'متى تفتحون', 'متى تقفلون', 'متى تسكرون', 'متى تفتح', 'متى تسكر', 'متى تقفل', 'مفتوحين',
                              'فاتحين', 'مسكرين', 'مقفلين', 'تفتحون', 'تقفلون', 'تسكرون', 'وقت الاغلاق', 'وقت الافتتاح', 'وقت الفتح']);
}

// HAS MY PAYMENT WORKED? "did my payment go through", "payment status", "I already paid by knet, what now", «هل الدفع تم»,
// «دفعت كي نت». A customer unsure whether KNET charged them was told how to pay and could pay a second time (second
// review). The order's own look-up is the answer: it asks for the number and says paid or unpaid. (A payment that is
// said to have gone WRONG - no confirmation, no order - is the money rule's, which runs first.)
function assistant_payment_status(string $t): bool
{
    if (assistant_has($t, ['if', 'what if', 'in case', 'what happens', 'policy', '^اذا$', '^لو$', 'في حال', 'سياسه'])) return false;
    $tp = assistant_unnegated_paid($t);
    $pay = assistant_has($t, ['payment', 'payments', 'paid', 'pay', 'knet', 'k-net', 'card', 'charged', 'كي نت', 'الدفع', 'دفع', 'دفعت',
                              'المبلغ', 'حولت']);
    if (!$pay) return false;
    $status = assistant_has($t, ['go through', 'went through', 'gone through', 'been received', 'was received', 'is received',
                                 'received my payment', 'payment received', 'confirm*', 'status', 'did it work', 'worked',
                                 'successful', 'what now', 'what next', 'what do i do now', 'verify', 'verified', 'processed',
                                 'check my payment', 'check the payment', 'is it paid', '^تم$', 'انقبل', 'انقبلت', 'وصل الدفع',
                                 'did the payment work', 'payment work', 'وصلكم الدفع', 'وصلكم المبلغ', 'استلمتوا', 'استلمتم',
                                 'استلام الدفع', 'تم استلام', 'وصل المبلغ',
                                 'نجح', 'نجحت', 'تاكد', 'تاكيد', 'كيف اعرف', 'شلون اعرف']);
    $saidPaid = assistant_has($tp, ['i paid', 'i have paid', "i've paid", 'already paid', 'paid already', 'i made the payment',
                                    'i made a payment', 'دفعت', 'حولت', 'تم الدفع']);
    return $status || $saidPaid;
}

// UNAUTHORISED CHARGES, FRAUD AND DISPUTES. "someone used my card on your site", "I did not make this
// purchase", "chargeback", «حد استخدم بطاقتي في موقعكم» were answered with the payment methods, or
// «ما لقيت شي» (a search gap, which emails nobody). They are a person's, with the money line — and the
// payment-methods line was an invitation to pay again. A fraud word alone is enough; the softer phrases
// ("did not place", "without my permission") need money or a card beside them.
function assistant_fraud(string $t): bool
{
    if (assistant_has($t, ['fraud*', 'chargeback', 'charge back', 'unauthori*', 'احتيال', 'نصب علي', 'سرقو فلوسي', 'سرقه بطاقتي',
                           // ROUND THREE (finding 3): "I never ordered from you" and «ما طلبت شي منكم» need no money word - they
                           // are the whole complaint. "did not authorize / authorise" is the verb form of "unauthorized".
                           'never ordered from', "didn't order from", 'did not order from', 'never ordered anything',
                           'never ordered this', 'never placed this', 'never made this', 'did not authori*', "didn't authori*",
                           'not authori*', 'never authori*',
                           'ما طلبت شي منكم', 'ما طلبت منكم', 'ما اشتريت منكم', 'ما سويت طلب منكم', 'ما سويت اي طلب'])) return true;
    $money = assistant_has($t, ['card', 'charge', 'charged', 'payment', 'paid', 'bank', 'money', 'account', 'purchase', 'transaction',
                                'statement', 'بطاقتي', 'البطاقه', 'حسابي', 'المبلغ', 'فلوسي', 'خصم', 'انخصم', 'الدفع', 'دفعت',
                                'دفع', 'عمليه', 'العمليه', 'شراء', 'كرتي', 'الكرت', 'بنكي', 'رصيدي']);
    if (!$money) return false;
    return assistant_has($t, ['without my permission', 'without permission', 'without my knowledge', 'without my consent',
                              'without me knowing', 'did not make this', "didn't make this", 'did not make that', "didn't make that",
                              'did not place', "didn't place", 'did not order', "didn't order", 'not my order', 'not my purchase',
                              'not my transaction', 'someone used my', 'somebody used my', 'someone else used', 'used my card',
                              'my card was used', 'card has been used', 'card got used', 'card was stolen', 'stolen card',
                              'hacked', 'dispute', 'disputed', 'disputing',
                              'بدون علمي', 'بدون اذني', 'بدون موافقتي', 'بدون ما اعرف', 'ما طلبت شي', 'ما طلبت هذا', 'ما سويت طلب',
                              'ما اشتريت', 'استخدم بطاقتي', 'استخدمو بطاقتي', 'استخدموا بطاقتي', 'استخدمت بطاقتي', 'احد استخدم',
                              'حد استخدم', 'سرقو', 'سرق ', 'اعتراض على',
                              // ROUND THREE (finding 3, 21): a charge the customer does not know - "unknown", "suspicious",
                              // "I don't recognise this charge", «مشبوهة», «العملية هذي مو مني», «ما اعرف هالعملية» - and
                              // "ordered using my card" said of someone else. A noun beside it (card, charge, payment,
                              // statement, «بطاقتي») keeps "unknown size" and "I do not recognise this jacket" out.
                              'unknown', 'suspicious', 'unrecogni*', "don't recognise", "don't recognize", 'do not recognise',
                              'do not recognize', 'dont recognise', 'dont recognize',
                              'someone ordered', 'somebody ordered', 'someone bought', 'somebody bought', 'someone placed',
                              'someone made', 'someone paid', 'someone purchased', 'ordered using my', 'ordered with my',
                              'bought using my', 'bought with my',
                              'مشبوهه', 'مشبوه', 'مو مني', 'مب مني', 'موب مني', 'ما اعرف هذي', 'ما اعرف هالعمليه', 'ما اعرفها', 'ما اعرف هالمبلغ',
                              'ما سويتها', 'ما سويته', 'ما سويت هذي', 'ما سويت هالعمليه', 'مجهوله', 'عمليه غريبه']);
}

// THE COURIER TAKES THE MONEY. Checkout is cash on delivery, so a courier who
// asked for more, took a fee or kept the change is a money complaint, and a
// courier who never came, never called or was rude is a complaint about the
// delivery — and both were answered with the courier's own timetable, which
// ends «يصلك اتصال من المندوب قبل الوصول», or with «ما لقيت شي». [topic, or null]
function assistant_courier_problem(string $t): ?string
{
    if (!assistant_has($t, ['مندوب', 'السايق', 'الدليفري', 'driver', 'courier', 'delivery guy', 'delivery man',
                            'delivery boy', 'delivery person'])) {
        return null;
    }
    // Money AND a verb of taking or asking: «المندوب طلب مني رقم البيت» is not
    // a money complaint, «المندوب طلب اكثر من المبلغ» is.
    if (assistant_has($t, ['طلب مني', 'طلب اكثر', 'خذ مني', 'اخذ مني', 'زياده', 'اكثر من', 'الباقي', 'ما عطاني',
                           'asked for', 'asked me for', 'took', 'give me change', 'gave me change', 'give me the change',
                           'my change', 'more than', 'extra'])
        && assistant_has($t, ['دينار', 'فلوس', 'المبلغ', 'الباقي', 'زياده', 'kd', 'kwd', 'dinar*', 'money', 'change',
                              'cash', 'fee', 'charge*'])) {
        return 'money';
    }
    // Late as a fact, not a question: «المندوب يتأخر؟» and "will the courier
    // come late at night" are asking about delivery.
    if (assistant_has($t, ['ما جا', 'ما اجا', 'ما جاني', 'ما وصل', 'ما رد', 'ما يرد', 'ما اتصل', 'ما يتصل', 'وقح',
                           'قليل ادب', '^تاخر', '^متاخر', 'never came', "didn't come", 'did not come', "didn't show",
                           'did not show', 'no show', 'never showed', 'never called', "didn't call", 'did not call',
                           'not answering', "doesn't answer", "didn't answer", 'rude', 'is late', 'was late', 'came late',
                           'very late', 'so late', 'running late', 'late again', 'shouted', 'yelled', 'hung up',
                           // 2026-12-28: «المندوب كان أسلوبه سيئ», «المندوب قليل الأدب» and «المندوب صرخ علي» were answered
                           // with the delivery times, and «السايق تعامله سيئ» with "nothing in the shop matches".
                           'قليل الادب', 'قليله ادب', 'بدون ادب', 'مو مودب', 'مب مودب', 'غير مودب', 'مو محترم', 'مب محترم',
                           'غير محترم', 'ما احترمني', 'ما يحترم', 'اسلوبه سيي', 'اسلوبه مو', 'اسلوبه مب', 'اسلوبه زفت',
                           'اسلوبه خايس', 'اسلوب سيي', 'اسلوبه وقح', 'تعامله سيي', 'تعامله مو', 'تعامله مب', 'تعامله زفت',
                           'تعامل سيي', 'معاملته سييه', 'معامله سييه', 'صرخ علي', 'صارخ علي', 'يصارخ', 'عصب علي',
                           'رفع صوته', '^سبني', '^يسب', 'غلط علي', 'تطاول علي', 'disrespectful', 'impolite', 'bad attitude',
                           'bad manners', 'unprofessional', 'was mean', 'swore at', 'cursed at', 'insulted'])) {
        return 'courier';
    }
    return null;
}

// Hello, in the ways Kuwait says it. Anchored, because the bare substrings
// were inside real words: هلا in الهلال (an Al-Hilal shirt), صباح in صباح
// السالم (a delivery area), هاي in نهاية. Shared with assistant_answer, which
// strips these to see whether anything else was asked.
function assistant_greeting_words(): array
{
    // NOT «مع السلامه»: it starts with «السلام» and is GOODBYE, answered with
    // the thanks line (assistant_is_goodbye), never the welcome.
    return ['^سلام', '^السلام', '^مرحب', '^هلا$', '^هلاا', '^ياهلا', '^اهلا', '^اهلين', '^هلو$', '^هلوو',
            'صباح الخير', 'صباح النور', 'صباح الورد', '^صباحو', 'مساء الخير', 'مساء النور', 'مساء الورد',
            // «مسا» is how «مساء» is typed; «حياك/حياكم الله» is a welcome.
            'مسا الخير', 'مسا النور', '^حياك',
            'مساج الخير', 'مساج الله بالخير', 'مساكم الله بالخير', 'مساك الله بالخير', 'صبحكم الله بالخير',
            'صبحك الله بالخير', 'صباحج', 'قواكم الله', 'قواك الله', 'قواج الله', 'هلا وغلا', '^شخبارج', '^شخباركم',
            '^شحالك', '^شحالكم', '^شحالج', '^هلا$', 'halla', 'shakhbarkom', 'shakhbarich', 'shlonk', 'shlonich',
            // Kuwaiti هاي is also "this"; whole word only, and safe because a
            // greeting that carries a product question is searched anyway.
            '^هاي$', 'hala', 'marhaba',
            'hello', 'helo', 'helloo', 'hellooo', 'helloooo', 'hi', 'hii', 'hiii', 'hiiii', 'hey', 'heyy', 'heyyy',
            'heyyyy', 'hiya', 'yo', 'good morning', 'good evening', 'good afternoon', 'morning', 'evening', 'salam',
            'salamu', 'salaam', 'assalam', 'assalamu', 'asalamu', 'asalam',
            'anyone there', 'anybody there', 'any one there', 'you there', 'someone there',
            // SMALL TALK IS A HELLO. «شلونك» and "how are you" on their own were
            // searched, and answered "I could not find anything in the shop"
            // — then handed to staff as a failed search.
            '^شلونك', '^شلونج', '^شخبارك', '^اخبارك', '^علومك', 'كيف حالك', 'كيف الحال', '^كيفك$', 'شلون الحال',
            'shlonak', 'shlonik', 'shlonich', 'shlonkom', 'shlonkum', 'shakhbarak',
            'how are you', 'how are u', 'how r u', "how's it going", 'how is it going',
            "what's up", 'whats up', 'wassup'];
}

// "IS ANYONE THERE?" AND "I HAVE A QUESTION", as the whole message: a hello.
// «موجودين؟» and «احد موجود؟» named «موجود», which the "what do you have"
// rule read as a request for the shelf; «عندي استفسار» was searched. Whole
// message only — «الليقنز موجودين؟» is about leggings.
function assistant_is_presence(string $t): bool
{
    $t = preg_replace('/^[\s\p{P}]+/u', '', $t) ?? $t;
    return preg_match('/^(?:(?:هل|يا)\s+)?(?:(?:فيه|في|اكو)\s+)?(?:(?:احد|حد|احدن)\s*)?(?:موجود|موجودين|موجوده|هني|هنا)?[\s\p{P}]*$/u', $t) === 1
            && preg_match('/احد|حد|موجود/u', $t) === 1
        || preg_match('/^(?:i have|i got|i\'ve got|got) (?:a |an )?(?:quick |small |little )?(?:question|inquiry|enquiry|query)[\s\p{P}]*$/u', $t) === 1
        || preg_match('/^(?:(?:انا|ابي|ممكن)\s+)?(?:عندي\s+)?(?:سوال|استفسار|اسال|استفسر)(?:\s+(?:بسيط|صغير|لو سمحت|لو سمحتو))?[\s\p{P}]*$/u', $t) === 1
        // "help", "who are you", «انت روبوت؟»: the welcome says what it can do.
        || preg_match('/^(?:help|help me|help please|please help|i need help|need help|can you help(?: me)?|who are you|are you a bot|are you a robot|what can you do|مساعده|ساعدني|ابي مساعده|احتاج مساعده|ممكن مساعده|مين انت|من انت|انت روبوت|انت بوت|انتم روبوت|انتم بوت|انتو روبوت|انتو بوت|شنو تقدر تسوي)[\s\p{P}]*$/u', $t) === 1;
}

// GOODBYE IS THANKS, NOT HELLO. «مع السلامه» matched «^السلام» and was answered
// «أهلًا بك في سبورتا» as the customer left; "bye" and «ارجع لكم بعدين» ("I
// will get back to you") were searched — the second one, through «ارجع», as a
// RETURN. Tested before the returns words for that reason, and only for a
// return to the CONVERSATION: «ارجع لكم القطعة» ("return the item to you")
// carries no «بعدين» and is still a return.
function assistant_is_goodbye(string $t): bool
{
    // «باي» is also the Pay of «ابل باي» and «تي باي».
    if (assistant_has($t, ['ابل باي', 'تي باي', 'تي-باي', 'جوجل باي'])) return false;
    // "SEE YOU" AND "COME BACK LATER" ONLY AS THE WHOLE MESSAGE: "can I see you
    // in person" is a location question and "will the black leggings come back
    // later" a restock one, and both were thanked and let go.
    if (preg_match('/^(?:(?:ok|okay|thanks|thank you|great|cool|bye)[\s\p{P}]*)*(?:see you|see ya|i will come back later|i\'ll come back later|come back later)(?:\s+(?:later|soon|tomorrow|then))?[\s\p{P}]*$/u', $t)) {
        return true;
    }
    $farewell = ['مع السلامه', 'في امان الله', 'فمان الله', '^باي$', '^بااي', 'bye', 'byee', 'bye bye',
                 'goodbye', 'good bye', 'cya', 'talk later', 'talk to you later',
                 'get back to you', 'later then'];
    $comeBack = '/(?<![\p{L}])[بنا]?رجع\s*(?:ل[كي]م?|لكم)?\s*(?:بعدين|بعد شوي|لاحقا|بكره)(?![\p{L}])/u';
    if (!assistant_has($t, $farewell) && preg_match($comeBack, $t) !== 1) return false;

    // A GOODBYE IS A WHOLE MESSAGE, NOT A WORD INSIDE ONE (round three, finding 16). This used to be "the message contains
    // bye", and «بأي» - MSA «by which», the first word of «بأي طريقة يمكنني الدفع؟» - folds to «باي» and was a farewell: how to
    // pay, which size, how to track, how to return and when it arrives were all answered «الله يسلمك، وأنا هني إذا احتجت أي شي
    // ثاني» and the customer was let go. The same for "talk to you later, my order is late" and "goodbye, one more thing: can
    // I return the jacket" - the topic after the farewell was thrown away. Now the farewell words and the courtesies that go
    // with one are taken out, and it is a goodbye only if NOTHING else is left.
    static $strip = null;
    if ($strip === null) {
        $words = array_merge($farewell, assistant_thanks_words(), assistant_address_words(), [
            'see you', 'see ya', 'take care', 'have a nice day', 'have a great day', 'have a good day', 'have a good one',
            'good night', 'good evening', 'good morning', 'nice day', 'great day', 'ok', 'okay', 'okey', 'alright', 'all right',
            'great', 'cool', 'perfect', 'nice', 'good', 'sure', 'yes', 'yeah', 'yep', 'fine', 'well', 'so', 'then', 'now', 'later', 'soon',
            'tomorrow', 'again', 'i will', "i'll", 'ill', 'i am', "i'm", 'we will', "we'll", 'will', 'i', 'we', 'you', 'to', 'for', 'your',
            'help', 'everything', 'all', 'so much', 'a lot', 'very much', 'much', 'sir', 'madam', 'dear', 'my friend', 'friend', 'a', 'the',
            'sporta', 'team', 'guys', 'bro', 'thank', 'a bit', 'little', 'later on', 'in a bit',
            'تمام', 'اوكي', 'اوك', 'طيب', 'زين', 'ماشي', 'الله يعطيك العافيه', 'الله يسلمك', 'الله يحفظك', 'الله يوفقك', 'الله معك',
            'ان شاء الله', 'انشاءالله', 'ان شاءالله', 'باذن الله', 'يا', 'ياغالي', 'يالغالي', 'حبيبي', 'اخوي', 'لكم', 'لك', 'وياك', 'وياكم',
            'ارجع', 'نرجع', 'برجع', 'بعدين', 'بعد شوي', 'لاحقا', 'بكره', 'الحين', 'انا', 'نشوفكم', 'اشوفكم', 'اشوفك', 'نشوفك',
            'يوم سعيد', 'وقت سعيد', 'اجازه سعيده', 'ليلة سعيده', 'ليله سعيده', 'في حفظ الله', 'مع السلامه', 'سلامتك', 'السلام عليكم',
            'وعليكم', 'ورحمه الله', 'وبركاته', 'سلام'
        ]);
        usort($words, fn ($a, $b) => mb_strlen($b) <=> mb_strlen($a));
        $strip = [];
        foreach ($words as $raw) {
            [$kind, $p] = assistant_needle($raw);
            if ($kind === 're') $strip[] = $p;
            elseif ($kind === 'sub') $strip[] = '/(?<![\p{L}\p{N}])' . preg_quote($p, '/') . '(?![\p{L}\p{N}])/u';
        }
    }
    $rest = preg_replace($comeBack, ' ', $t) ?? $t;
    $rest = preg_replace($strip, ' ', $rest) ?? $rest;
    return preg_match('/[\p{L}\p{N}]/u', $rest) !== 1;
}

// HOW KUWAIT ADDRESSES A CHAT: «هلا شباب», «مرحبا بنات», "hi ladies". Taken
// out with the greeting, because these are also the gender words search reads
// — «شباب» is men's, «بنات» women's — and «هلا شباب» was answered with four
// pairs of men's shorts instead of the welcome. assistant_answer separately
// refuses to turn a greeting into a search on gender alone.
function assistant_address_words(): array
{
    return ['شباب', 'الشباب', 'بالشباب', 'بنات', 'البنات', 'رجال', 'الرجال', 'يا جماعه', 'جماعه',
            'الجماعه', 'اخوي', 'خوي', 'اختي', 'حبيبي', 'يا اخوان', 'اخوان',
            'ladies', 'girls', 'guys', 'man', 'gents', 'bro', 'brother', 'sis', 'boys', 'friends',
            'everyone', 'folks', 'mate', 'dude', 'fam'];
}

// "ok", «تمام», «اوكي» — the customer acknowledging an answer. As a WHOLE
// message only, so "ok do you have leggings" is still a search; answered with
// the thanks line, which fits them exactly. They were searched before, and
// told nothing in the shop matched.
//
// Followed by a form of address — «اوكي حبيبي», «تمام اخوي», "ok bro" — it is
// still an acknowledgement; and a message that is ONLY emoji ("👍", "🙏") is
// one too. Both were searched and answered «ما لقيت شي».
function assistant_is_ack(string $t): bool
{
    static $re = null, $emoji = '/^[\s\p{P}]*(?:\p{So}[\x{FE0F}\x{200D}\x{1F3FB}-\x{1F3FF}\s\p{P}]*)+$/u';
    if ($re === null) {
        $words = ['ok', 'okay', 'okey', 'okk', 'k', 'kk', 'tamam', 'tmam', 'cool', 'great', 'perfect',
                  'alright', 'all right', 'got it', 'noted', 'fine', 'nice', 'understood', 'تمام', 'اوكي', 'اوكيه', 'اوك',
                  'طيب', 'زين', 'ماشي', 'ممتاز', 'عدل', 'اها', 'حلو', 'خلاص', 'فهمت', 'فهمت عليك', 'تم',
                  // "My bad": «انا غلطان» was filed as a wrong-item complaint.
                  'انا غلطان', 'غلطان', 'my bad'];
        $addr = array_merge(['يا'], assistant_address_words());
        $q = fn (array $ws) => implode('|', array_map(fn ($w) => preg_quote(assistant_normalise($w), '/'),
                                                     // Longest first, so «فهمت عليك» is tried before «فهمت».
                                                     (function ($ws) { usort($ws, fn ($a, $b) => mb_strlen($b) <=> mb_strlen($a)); return $ws; })($ws)));
        $sep = '(?![\p{L}\p{N}])[\s\p{P}\p{S}]*';
        $re = '/^(?:(?:' . $q($words) . ')' . $sep . ')+(?:(?:' . $q($addr) . ')' . $sep . ')*$/u';
    }
    return $t !== '' && (preg_match($re, $t) === 1 || (preg_match($emoji, $t) === 1 && !assistant_unhappy_emoji($t)));
}

// AN EMOJI THAT IS NOT A THANK-YOU (round three, finding 9). A message made only of emoji was always an acknowledgement
// ("Great. I am here if you need anything else."), including 😡, 👎 and 😢, which is the one reply an angry customer must not
// get. The unhappy faces, the thumbs down, the broken heart and the rude gesture go to a person. Everything else - 👍 🙏 😊 ❤️ -
// is still an acknowledgement.
function assistant_unhappy_emoji(string $t): bool
{
    return preg_match('/[\x{1F620}-\x{1F625}\x{1F61E}\x{1F61F}\x{1F612}\x{1F614}\x{1F615}\x{1F616}\x{1F623}\x{1F629}\x{1F62B}\x{1F62D}\x{1F631}\x{1F641}\x{1F92C}\x{1F92E}\x{1F922}\x{1F44E}\x{1F494}\x{1F595}\x{1F4A9}\x{2639}\x{1F624}\x{1F621}]/u', $t) === 1;
}

// ======================================================== ROUND FOUR: PEOPLE
//
// The rules below decide when a customer needs a PERSON, and they share one
// shape: a few words that say it, and the words that say it is only a question
// about how things work. Every one of them is tested in test:assistant against
// the sentences the fourth review quoted AND the ordinary messages that must
// keep their old answers.

// An order, named. «طلب» with its clitics and possessives, "order", "parcel",
// "package". Not «طلبت» ("I ordered") or «اطلب» ("I order"), which are verbs.
function assistant_order_word(string $t): bool
{
    return preg_match('/(?<![a-z])(?:orders?|purchases?|parcels?|packages?)(?![a-z])/', $t) === 1
        || preg_match('/(?<![\p{L}\p{N}])[وفبل]?(?:ال)?طلب(?:ي|يه|يتي|ك|نا|ه|ها|ات|اتي)?(?![\p{L}\p{N}])/u', $t) === 1
        // «الاوردر» / «اوردري»: the loanword, as common as «الطلب» in Kuwait.
        || preg_match('/(?<![\p{L}\p{N}])[وفبل]?(?:ال)?اوردر(?:ي|ك|ه|ها|ات|اتي|نا)?(?![\p{L}\p{N}])/u', $t) === 1;
}

// The customer has an order to talk about: the word, an SP number, or the
// first-person verb ("I paid for the jacket", «اشتريت»).
function assistant_order_context(string $t, string $text): bool
{
    return assistant_order_word($t) || assistant_find_track($text) !== null
        || assistant_has($t, ['i paid for', 'i bought', 'i ordered', 'i purchased', 'i placed', 'دفعت', 'اشتريت', 'طلبت']);
}

// The CLAUSE a position sits in, up to that position: the text after the last
// comma, full stop, "and", "but", "so", "then", "because", "please", "never mind", «لكن», «بس». A negation
// belongs to the clause it is in — "I didn't pay, cancel my order" and "the site is
// not working, please cancel my order" cancel an order; the "didn't" and the "not"
// are about something else. The word «ما» that belongs to an ability verb («ما اقدر
// الغي طلبي», "I cannot cancel") is a wish that is failing, not a refusal, so it is
// taken out first. Byte offsets in, because preg_match(PREG_OFFSET_CAPTURE) gives bytes.
function assistant_clause_before(string $t, int $byteOffset): string
{
    $head = substr($t, 0, $byteOffset);
    $head = preg_replace('/(?<![\p{L}\p{N}])ما\s+(?:اقدر|يمديني|يمدي|قدرت|اعرف|ينفع|لقيت|ادري|عرفت|زبط)(?![\p{L}\p{N}])/u', ' ', $head) ?? $head;
    $parts = preg_split('/[,،;:.!?؟]+|(?<![\p{L}\p{N}])(?:and|but|so|then|because|please|pls|plz|kindly|never\s*mind|nevermind|forget\s+(?:it|that)|لكن|بس|لو سمحت|عفوا|خلاص)(?![\p{L}\p{N}])/u', $head);
    return $parts ? (string) end($parts) : $head;
}

// The words just BEFORE a position, up to three, in its clause — what a
// negation sits in. Split on spaces only: "don't" must stay one word.
//
// PUNCTUATION IS STRIPPED BY UNICODE CLASS, NOT BY BYTE. This used trim($x, ",.;:!?؟،()…")
// and PHP's trim() reads that list as BYTES: «؟» and «،» both begin with 0xD8, which
// is also the first byte of ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ — so every Arabic
// word starting with one of them lost its first byte («تم» came back as three
// invalid bytes) and every comparison against an Arabic word was false.
function assistant_words_before(string $t, int $byteOffset, int $n = 3): array
{
    $w = preg_split('/\s+/u', assistant_clause_before($t, $byteOffset), -1, PREG_SPLIT_NO_EMPTY) ?: [];
    $w = array_map(fn ($x) => preg_replace('/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/u', '', $x) ?? $x, $w);
    return array_slice(array_values(array_filter($w, fn ($x) => $x !== '')), -$n);
}

// WHAT A CANCEL IS ABOUT. "cancel my return request", "cancel the coupon", «الغي الكود», «الغي طلب
// الارجاع», "cancel my account", "cancel the jacket and keep the leggings" were all emailed to staff as "customer
// asked to CANCEL an order" - and staff acting on that subject cancelled the order the customer wanted to keep
// (second review). The words after the verb, up to the end of its clause, say what is being cancelled:
//   * an order (the word, an SP number) - the verb stays a cancellation, null;
//   * 'account' - an account, a membership, a subscription: the privacy request's;
//   * 'partial' - one item, or a named garment with "keep …": an order change, not the end of the order;
//   * 'other' - a return, an exchange, a refund, a code, a ticket: a person reads it.
// Nothing named at all ("cancel", "please cancel it") is the plain cancellation it always was.
function assistant_cancel_object(string $t, int $from): ?string
{
    $after = substr($t, $from);
    $seg = preg_split('/[,،;:.!?؟]+|(?<![\p{L}\p{N}])(?:and|but|so|because|since|as|if|then|لان|عشان|بس|لكن)(?![\p{L}\p{N}])/u', $after, 2)[0] ?? $after;
    // «طلب الارجاع» is a RETURN request, not an order: the noun «طلب» is taken out before the order test.
    $seg = preg_replace('/(?<![\p{L}\p{N}])(?:طلب|طلبي|طلبات)\s+(?:ال)?(?:ارجاع|استرجاع|استبدال|تبديل|استرداد)/u', ' الارجاع ', $seg) ?? $seg;
    $segOrder = assistant_order_word($seg) || assistant_find_track($seg) !== null;
    if (!$segOrder) {
        if (assistant_has($seg, ['account', 'profile', 'membership', 'subscription', 'newsletter', 'mailing list', 'حسابي', 'الحساب',
                                 'عضويتي', 'العضويه', 'اشتراك', 'الاشتراك', 'النشره'])) {
            return 'account';
        }
        if (assistant_has($seg, ['return', 'returns', 'exchange', 'refund', 'coupon*', 'code', 'codes', 'voucher*', 'promo*', 'discount*',
                                 'ticket', 'complaint', 'registration', 'alert', 'notification*', 'ارجاع', 'الارجاع', 'استرجاع', 'الاسترجاع',
                                 'استبدال', 'الاستبدال', 'تبديل', 'استرداد', 'الاسترداد', 'كود', 'الكود', 'كوبون', 'قسيمه', 'تذكره', 'شكوي'])) {
            return 'other';
        }
    }
    $keep = assistant_has($after, ['keep', 'except', 'only the', 'just the', 'but not', 'leave the', 'leave my', 'ابقي', 'خلي', 'احتفظ',
                                   'ماعدا', 'عدا']);
    if ($keep && !preg_match('/(?<![a-z])(?:entire|whole|all)\s+order/', $seg)) return 'partial';
    if (!$segOrder) {
        // One piece of an order, named by its kind or called an item: «الغي القطعة», "cancel the red jacket".
        if (preg_match('/(?<![a-z])(?:one|1|an?|the|this|that|my)\s+(?:[a-z\-]+\s+){0,2}(?:item|items|piece|pieces|product|products|size)(?![a-z])/', $seg) === 1
            || assistant_has($seg, ['القطعه', 'قطعه', 'المقاس', 'اللون', 'المنتج', 'الصنف'])
            || assistant_query($seg)['type']) {
            return 'partial';
        }
    }
    return null;
}

// CANCEL, AS A REQUEST. The cancel words used to be tested bare, so anything
// that contained one was a cancellation emailed to staff as such:
//   "please don't cancel my order", «لا تلغون طلبي»   (the opposite)
//   "why was my order cancelled", "SP… is it cancelled?"   (a question about a state)
//   "don't send me offers", "do not ship to Hawally, ship to Salmiya",
//   «لا تشحنون الحين انا مسافر»   (an opt-out, an address, a hold)
// — and a wrong CANCEL subject can drive a wrong cancel or do-not-ship on a
// paid order. Now:
//   * the verb or noun (cancel, cancellation, «الغي», «الغاء»…) is a request
//     unless a negation sits in the three words before it; a negated one is a
//     person's to read (contact), not a cancellation;
//   * "cancelled" is a STATE (order_status) unless it follows want / need /
//     have / get ("I want it cancelled");
//   * "don't send / don't ship" is a cancellation only beside an order word and
//     with no place or time in the sentence; otherwise it is a change to an
//     order, or an opt-out.
// Returns [intent, topic] or null.
function assistant_cancel_rule(string $t): ?array
{
    $neg = ['not', 'no', 'never', 'without', 'dont', "don't", 'didnt', "didn't", 'لا', 'ما', 'لم', 'لن', 'مو', 'مب'];
    $request = false;
    $negated = false;
    // English: base forms and nouns are requests; -ed is a state. The Arabizi «akansel»
    // ("I cancel") has a leading «a»/«ab» that "kansel" alone did not allow.
    //
    // THE TYPOS ARE THE SAME REQUEST. "cansel", "cancal", "canccel", "kancel", "canel" and "cancl" fell past a
    // regex that accepted only cancel[a-z]* and cancle[a-z]*, and an order that a customer was trying to stop
    // was answered with its status card (second review).
    $other = null;     // a cancel whose object is not an order (see assistant_cancel_object)
    $hold = false;     // "hold my delivery until Sunday": a change to an order, not a cancellation
    // A POLICY OR ABILITY QUESTION IS ANSWERED, NOT HANDED OFF. "what is your cancellation policy", "is
    // cancellation free", "if I cancel do I get a refund" asked nothing of staff; they were emailed as "customer
    // asked to CANCEL an order". The fixed cancel sentence IS the policy, so it is said under the returns intent
    // (which hands nothing off) with the 'cancel' topic.
    // (Not when an order number is quoted or the customer says they WANT to: that is a request that happens to ask a question.)
    if (assistant_find_track($t) === null
        && !assistant_has($t, ['want to cancel', 'need to cancel', 'wish to cancel', 'would like to cancel', 'like to cancel', 'please cancel',
                               'ابي الغي', 'ابغي الغي', 'ودي الغي', 'ابغى الغي'])
        && assistant_has($t, ['cancellation policy', 'cancelation policy', 'cancel policy', 'policy on cancel*', 'policy for cancel*',
                           'cancellation fee*', 'cancelation fee*', 'cancellation charge*', 'cancelation charge*',
                           'cancellation free', 'cancelation free', 'cancelling free', 'canceling free', 'cancelling cost',
                           'free to cancel', 'cancel for free', 'what happens if i cancel', 'what happens when i cancel',
                           'what if i cancel', 'if i cancel', 'if i cancelled', 'if i canceled', 'if we cancel',
                           'سياسه الالغاء', 'سياسه الغاء', 'رسوم الالغاء', 'الالغاء مجاني', 'الغاء مجاني', 'مجانا الالغاء',
                           'اذا الغيت', 'لو الغيت', 'اذا الغينا', 'لو الغينا'])) {
        return ['returns', 'cancel'];
    }
    if (preg_match_all('/(?<![a-z])((?:a|ab)?(?:kansel|kancel|cancel|cancle|cansel|cancal|canccel|canel|cancl)[a-z]*)(?![a-z])/', $t, $m, PREG_OFFSET_CAPTURE)) {
        foreach ($m[1] as [$word, $at]) {
            $clause = assistant_clause_before($t, $at);
            $isNeg = (bool) array_intersect(assistant_words_before($t, $at), $neg)
                // "I did not ASK you to cancel it", "I never told you to": the negation is on the
                // asking, and what follows is the shop's act, not a wish.
                || preg_match('/(?<![a-z])(?:did\s*not|didn\'?t|never|do\s*not|don\'?t)\s+(?:ask|asked|tell|told|request|requested|authori[sz]e|authori[sz]ed|want)(?:\s+\w+){0,2}\s*$/', $clause) === 1;
            // THE SHOP IS THE ONE WHO CANCELLED: "why did you cancel my order", "did you cancel
            // it", "who cancelled it". A question about a state, answered with the order's own
            // stage (the order-status words below).
            if (preg_match('/(?:^|[^a-z])(?:did|didn\'?t|why\s+did|why\s+would|how\s+come|have|has)\s+(?:you|they|sporta|the\s+shop|the\s+store|anyone|someone)(?:\s+guys)?(?:\s+(?:just|really|actually|already))?\s*$|(?:^|[^a-z])who\s*$/', $clause) === 1) {
                continue;
            }
            if (preg_match('/(?:ed|d)$/', $word)) {
                // A state, unless the customer is ASKING for it. The ask-verb must be ATTACHED to
                // the verb — "I want my order cancelled", "get it cancelled", "have SP… cancelled" —
                // not merely somewhere earlier in the sentence: "please tell me why my order was
                // cancelled", "I need to know if it was cancelled" and "have you cancelled my
                // order" are questions about what the shop did.
                $ask = preg_match('/(?<![a-z])(?:want|need|like|wish|get|make|have|had)\s+(?:(?:my|the|this|that|our|it|them|these|those|order|orders|parcel|purchase|please|sp[a-z0-9]{6,})\s+){1,3}(?:to\s+be\s+|be\s+)?$/', $clause . ' ') === 1;
                if (!$ask) continue;
            }
            if ($isNeg) { $negated = true; continue; }
            $obj = assistant_cancel_object($t, $at + strlen($word));
            if ($obj !== null) $other ??= $obj; else $request = true;
        }
    }
    // Arabizi: «abi alghi talabi», «bgait algi el talab», «ilghi el order», «elghi el talab», «alghy el order»,
    // «alghee talabi» — the cancel verb next to the order. The verb is spelled with any of a/e/i in front («ilghi»,
    // «elghi», «alghi»), gh or g or 8 for the ghain, and i / y / ee / ey for the ya; the order is «talab», «talabi»,
    // «order», «awrdar» (round three, finding 1: only «a»/«ab» + «gh»/«8» + «i», and only beside «talab», were read, so
    // «ilghi el order SP…» was answered with the order's stage and the order shipped).
    if (preg_match('/(?<![a-z0-9])(?:ab|a|e|i)?l(?:gh?|8)(?:ee|ey|i|y)(?![a-z])/', $t) === 1
        && assistant_has($t, ['talab', 'talabi', 'talabe', 'order', 'awrdar', 'ordar', 'awrder'])
        && !assistant_has($t, ['dont', "don't", 'la ', 'ma ', 'mu ', 'mb '])) {
        $request = true;
    }
    // «ma abi el talab», «mabi el order», «ma abgha talabi»: the Arabizi of «ما ابي الطلب» (I do not want the order). The
    // arabic-script ones are in the phrase list below; this is the same wish typed in Latin letters.
    if (preg_match('/(?<![a-z0-9])ma\s*a?(?:bi|bgh?a|bghi|b8a|bghait|b3a)\s+(?:(?:el|al|the|my|this)\s+)?(?:talab|talabi|talabe|order|awrdar|ordar)(?![a-z])/', $t) === 1) {
        $request = true;
    }
    // Arabic: a verb of cancelling or «الغاء», negated by لا / ما / لم before it. «الغ» ALONE is the MSA imperative
    // («ألغِ طلبي», «ألغ الطلب»: the hamza and the kasra are folded away, leaving «الغ»), and the Kuwaiti «كنسل» is read
    // as a WORD, not as a substring (round three, finding 2): «كنسل / اكنسل / كنسلوا» ask, but «انكنسل» (got cancelled),
    // «تكنسل», «كنسلت / كنسلتوا / كنسلتم» (I / you cancelled) and «تم كنسل» say it has happened - a status question.
    if (preg_match_all('/(?:(?<![\p{L}\p{N}])[وف]?(?:الغ(?:ي|و)|لغيت|تلغ(?:ي|و)|نلغ(?:ي|و)|يلغ(?:ي|و))|(?<![\p{L}\p{N}])[وف]?الغ(?![\p{L}\p{N}])|الغاء|(?<![\p{L}\p{N}])[وف]?ا?كنسل)/u', $t, $m, PREG_OFFSET_CAPTURE)) {
        foreach ($m[0] as [$word, $at]) {
            $before = assistant_words_before($t, $at);
            // «تم الغاء طلبي» says it HAS been cancelled — a state.
            if (in_array('تم', $before, true) && str_contains($word, 'الغاء')) continue;
            // The whole word the match is the start of. «الغيتوا / الغيتو / لغيتوا» is "you
            // cancelled" (past, plural), «الغيت» "I cancelled": a state, not an order to cancel.
            $token = preg_match('/\G\p{L}+/u', $t, $tk, 0, $at) === 1 ? $tk[0] : $word;
            if (preg_match('/^[وف]?ا?لغيت/u', $token) === 1) continue;
            // «كنسل» only as the imperative or the first person («كنسل / اكنسل / كنسلوا / كنسلي»): anything longer is a
            // tense or a person that says the order WAS cancelled («كنسلتوا» you cancelled, «كنسلنا» we cancelled).
            if (str_contains($word, 'كنسل') && preg_match('/^[وف]?ا?كنسل(?:ي|وا|و)?$/u', $token) !== 1) continue;
            // «تم كنسل الطلب»: done.
            if (str_contains($word, 'كنسل') && in_array('تم', $before, true)) continue;
            // «مين الغى طلبي», «ليش الغيتو»: who / why cancelled — the shop's act.
            // (Not «ليش ما اقدر الغي طلبي», where the ability «ما» is what is being asked about.)
            $raw = substr($t, 0, $at);
            if (preg_match('/(?<![\p{L}\p{N}])(?:ليش|ليه|لماذا|مين|منو)\s+(?:\p{L}+\s+)?$/u', $raw) === 1
                && preg_match('/(?<![\p{L}\p{N}])ما\s+(?:اقدر|يمديني|يمدي|قدرت|اعرف|ينفع|لقيت|ادري|عرفت|زبط)/u', $raw) !== 1) {
                continue;
            }
            if (array_intersect($before, $neg)) { $negated = true; continue; }
            $obj = assistant_cancel_object($t, $at + strlen($word));
            if ($obj !== null) $other ??= $obj; else $request = true;
        }
    }
    // STOP, HOLD, PAUSE — and "I do not need it any more". A customer who writes «وقفوا الطلب», "stop shipping my
    // order", "hold my order", «لا اريد الطلب», "I no longer need it" never used the word "cancel", and with an order
    // number was told, pleasantly, that the order is being prepared (second review). The order, the delivery or the
    // shipment must be the object, so "hold on" and "stop sending me offers" are not this. A negation in the clause
    // before the verb ("please don't stop my order") is the opposite wish and is a person's to read.
    $stopEn = '/(?<![a-z])(?:stop|hold|halt|pause|suspend|freeze)(?:ping)?(?![a-z])\s+(?:(?:shipping|sending|delivering|processing|preparing|packing|dispatching)\s+)?(?:(?:the|my|this|that|our|all|any)\s+){0,2}(?:(?:whole|entire)\s+)?(?:order|orders|delivery|deliveries|shipment|shipments|shipping|parcel|package|dispatch|purchase)(?![a-z])/';
    $stopAr = '/(?<![\p{L}\p{N}])[وف]?(?:ا?وقف(?:وا|و|ي)?|علق(?:وا|و)?|بطل(?:وا|و)?|كنسل(?:وا|و)?)(?![\p{L}\p{N}])\s+(?:\p{L}+\s+)?(?:ال)?(?:طلب(?:ي|يه|يتي|ك)?|طلبيه|شحنه|شحنتي|توصيل|اوردر(?:ي)?|طرد)(?![\p{L}\p{N}])/u';
    // A SECOND DELIVERY IN THE SAME SENTENCE IS A REDIRECT OR A RESCHEDULE, not the end of the order (round three, finding
    // 22): "stop delivery to Hawally, send it to Salmiya", "cancel the delivery tomorrow, deliver on Sunday". The cancel or
    // stop verb is half of what the customer wrote; "send it to …" / "deliver on …" is the other half, and a CANCEL subject
    // on the email is how a paid order that was only to move gets cancelled. A person reads it as a change to an order.
    $redirect = preg_match('/(?<![a-z])(?:send|ship|deliver|bring|forward|redirect|dispatch)\s+(?:it\s+|them\s+|the\s+order\s+|my\s+order\s+)?(?:to|at|on|by|after|before|for|next|tomorrow|later)(?![a-z])/', $t) === 1;
    // "SP… STOP IT", "please stop SP…", «وقفوه SP…»: the order NUMBER is the object (second review, second pass). The
    // stop verbs above need the order, the delivery or the shipment named after them, and a customer who quoted the
    // number and wrote only "stop it" / "hold it please" / «وقفوه» was answered with the order card — the one answer the
    // cancel rule exists to prevent. So, with an order number in the message, a stop or hold verb followed by nothing,
    // by "it / this / that / them", or by a courtesy, is the same request. The verb must be the END of its clause: "stop
    // sending me offers SP…" and "the page stopped" are untouched. A negation before it ("please don't stop it") and a
    // date or place beside it ("hold it until Sunday") are read by the same checks as every other stop.
    $stopIt = assistant_find_track($t) === null ? [] : [
        '/(?<![a-z])(?:stop|hold|halt|pause|suspend)(?![a-z])(?:\s+(?:it|this|that|them|everything|all|please|pls|plz|now|asap))*\s*(?=$|[,.!?؟]|\s+(?:please|pls|plz|sp[a-z0-9]{6,})(?![a-z0-9]))/u',
        '/(?<![\p{L}\p{N}])[وف]?ا?وقف(?:وا|و|ي)?(?:ه|ها|هم)?(?![\p{L}\p{N}])(?:\s+(?:لو سمحت|لو سمحتو|لو سمحتوا|الله يخليك|بليز|الحين|هذا|هذي|ذا))*\s*(?=$|[,.!?؟]|\s+sp[a-z0-9]{6,}(?![a-z0-9]))/u',
    ];
    foreach (array_merge([$stopEn, $stopAr], $stopIt) as $re) {
        if (!preg_match_all($re, $t, $m, PREG_OFFSET_CAPTURE)) continue;
        foreach ($m[0] as [$word, $at]) {
            // «تم كنسل الطلب» / «تم وقف الطلب»: it has been done - a status question, not a request.
            if (in_array('تم', assistant_words_before($t, $at), true)) continue;
            if (array_intersect(assistant_words_before($t, $at), $neg)) { $negated = true; continue; }
            // A date or a place beside it is a change to the delivery, not an end to the order.
            if ($redirect || assistant_has($t, ['until', 'till', 'next week', 'next month', 'after', 'tomorrow', 'travel*', 'trip', 'away', 'holiday',
                                   'vacation', 'weekend', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday',
                                   'address', 'عنوان', 'مسافر', 'سفر', 'لين', 'لحد', 'بعد', 'بكره', 'الاسبوع', 'عطله', 'اجازه',
                                   'الجمعه', 'السبت', 'الاحد'])) {
                $hold = true;
            } else {
                $request = true;
            }
        }
    }
    if (preg_match('/(?<![a-z])(?:(?:do\s*not|don\'t|never)\s+(?:need|want)|no\s+longer\s+(?:need|want|wish)|(?:do\s*not|don\'t)\s+wish)\s+(?:to\s+(?:keep|have|receive|get)\s+)?(?:(?:the|this|that|my|our|these|those)\s+)?(?:order|orders|parcel|package|purchase|delivery|shipment)(?![a-z])/', $t) === 1
        // "SP… I no longer need it": the number is the order, "it" is that order.
        || (preg_match('/(?<![a-z])(?:(?:do\s*not|don\'t)\s+(?:need|want)|no\s+longer\s+(?:need|want))\s+(?:it|this|that|them)(?![a-z])/', $t) === 1
            && assistant_find_track($t) !== null)
        || preg_match('/(?<![a-z])(?:want|need|like|wish)\s+(?:the|my|this|that)\s+(?:\w+\s+)?(?:order|purchase)\s+(?:to\s+be\s+)?(?:removed|deleted|dropped|stopped|halted|held|voided|undone|scrapped)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])no\s+need\s+(?:to|for)\s+(?:deliver|ship|send|prepare|pack|process|dispatch)/', $t) === 1
        // Taking it back BEFORE it comes is a cancellation (a return is for what has arrived).
        || preg_match('/(?<![a-z])(?:return|send\s+back|take\s+back|get\s+back|undo)\s+(?:my|the|this)\s+order\s+before\s+(?:it\s+)?(?:arrive|ship|leave|get|reach|come|is\s+deliver)/', $t) === 1
        // The Arabic of the same: «ما عاد ابي الطلب», «لا اريد الطلب», «لا ارغب بالطلب», «ما بغيت الطلب»,
        // «ما اشتي الطلب» (Yemeni), «ما عاد ابغى اشتري».
        || preg_match('/(?<![\p{L}\p{N}])(?:ما|لا|لم|مو|مب)\s+(?:عاد\s+)?(?:ابي|ابغي|ابغ|اريد|ارغب|بغيت|اشتي|ابغاه|ابيه|ابغيه)\s*(?:ب|في)?\s*(?:(?:هذا|هذي|هالـ?)\s+)?(?:ال)?(?:طلب(?:ي|يه|يتي)?|اوردر(?:ي)?|شحنه|شحنتي|طلبيه)(?![\p{L}\p{N}])/u', $t) === 1
        || preg_match('/(?<![\p{L}\p{N}])(?:ما|لا)\s+عاد\s+(?:ابي|ابغي|ابغ|اريد)\s+(?:اشتري|اطلب|اكمل|الشراء|الطلب|اشتريه|اطلبه)(?![\p{L}\p{N}])/u', $t) === 1
        || preg_match('/(?<![\p{L}\p{N}])(?:استرجع|ارجع|ارد|ردو|ارجعو)\s+(?:\p{L}+\s+)?(?:ال)?طلب(?:ي|يه)?\s+قبل(?:\s+(?:لا|ما|ان))?\s+[يت](?:وصل|طلع|جي|شحن|تجهز|سافر)/u', $t) === 1
        // ROUND THREE (finding 17): the wish to stop, worded WITHOUT cancel, stop, hold or "no longer need". With an order number
        // these were answered with the stage line ("it is being prepared"), without one with the order look-up or "I could not
        // find anything", and the order shipped. The phrase and the order (the word, or an SP number) must be ADJACENT, so
        // "never mind, where is my order", "forget it" and "I don't want to wait for my order" are untouched.
        || preg_match('/(?<![a-z])(?:(?:do\s*not|don\'t|dont|no\s+longer)\s+(?:want|wish|need|intend)\s+to\s+(?:continue|proceed|go\s+ahead|go\s+on|complete|finish)\s+(?:with\s+)?|(?:no\s+longer|not)\s+wish(?:es)?\s+to\s+proceed\s+with\s+|(?:forget|forgetting|refuse|refusing|reject|rejecting|decline|declining|abandon|abandoning|never\s*mind|(?:no\s+longer|not)\s+interested\s+in|(?:do\s*not|don\'t|dont)\s+bring|no\s+need\s+to\s+bring|(?:do\s*not|don\'t|dont)\s+send\s+me)\s+)(?:(?:the|my|this|that|our|these|those|order|orders|number|no\.?|#)\s+)*(?:orders?|purchases?|parcels?|packages?|shipments?|deliver(?:y|ies)|sp[a-z0-9]{6,})(?![a-z0-9])/', $t) === 1
        || preg_match('/(?<![a-z])(?:orders?|parcels?|purchases?|packages?|shipments?)\s+(?:is\s+|are\s+|was\s+)?(?:not|no\s+longer|n\'t)\s+(?:needed|required|wanted)(?![a-z])/', $t) === 1
        // «I made a mistake, I don't want the items»: an owned mistake and a wish to be rid of what was ordered. Not a parcel
        // already in hand (a return) and not a part of the order (a size, an address, an exchange).
        || (preg_match('/(?<![a-z])(?:mistake|accident\w*|mistaken\w*)(?![a-z])/', $t) === 1
            && preg_match('/(?<![a-z])(?:do\s*not|don\'t|dont)\s+(?:want|need)\s+(?:the|these|those|my|any|all)\s+(?:items?|things|stuff|goods|products?|pieces?|clothes)(?![a-z])/', $t) === 1
            && !assistant_cancel_elsewhere($t))) {
        $request = true;
    }
    if (assistant_has($t, ['الغ الطلب', 'ما ابي الطلب', 'ما ابي طلبي', 'ما ابغي الطلب', 'ما ابغي طلبي', 'مابي الطلب', 'مابي طلبي',
                           'مابغي الطلب', 'مابغي طلبي', 'بطل الطلب', 'اوقف الطلب',
                           "don't want the order", 'dont want the order', "don't want my order", 'dont want my order',
                           'do not want the order', 'do not want my order', 'no longer want'])) {
        // ("stop my order" is read below with the stop verbs, which look at a negation before them.)
        $request = true;
    }
    // «الغاء الاشتراك» / "cancel my subscription to the newsletter" is leaving a mailing list, not
    // cancelling an order: a privacy request (assistant_privacy_request), unless an order is named.
    if ($request && !assistant_order_word($t) && assistant_find_track($t) === null
        && assistant_has($t, ['الاشتراك', 'اشتراكي', 'النشره', 'القائمه البريديه', 'newsletter', 'subscription', 'mailing list'])) {
        return ['contact', 'privacy_request'];
    }
    if ($request && $redirect) { $request = false; $hold = true; }
    if ($request) return ['cancel', null];
    // A cancel whose object is NOT an order, or is only part of one: a return, a coupon, an account, one item.
    // A person reads these, with the subject that says which (never CANCEL: staff acting on it cancelled the
    // order the customer wanted to keep).
    if ($other !== null) {
        return $other === 'account' ? ['contact', 'privacy_request']
            : ($other === 'partial' ? ['contact', 'order_change'] : ['contact', null]);
    }
    if ($hold) return ['contact', 'order_change'];
    if ($negated) return ['contact', null];

    // "Don't send / don't ship": see the note above.
    if (assistant_has($t, ["don't send", 'do not send', 'dont send', "don't ship", 'do not ship', 'dont ship', "don't deliver",
                           'do not deliver', 'dont deliver', 'لا ترسلون', 'لا ترسلو', 'لا تشحنون', 'لا تشحنو', 'لا تطرشون',
                           'لا تطرشو', 'لا توصلون', 'لا توصلو', 'ما ترسلون',
                           // The Gulf «تجهز» (prepare), «تسلم» (hand over): «لا تجهزون طلبي», «لا تسلمون الطلب».
                           'لا تجهزون', 'لا تجهزو', 'لا تجهز', 'لا تجهزوا', 'لا تحضرون', 'لا تغلفون', 'لا تسلمون', 'لا تسلمو',
                           'لا تشحنوا', 'لا ترسلوا', 'لا توصلوا',
                           "don't prepare", 'do not prepare', "don't pack", 'do not pack', "don't process", 'do not process',
                           "don't dispatch", 'do not dispatch'])) {
        if (assistant_has($t, ['offers', 'offer', 'promo', 'promos', 'promotions', 'promotional', 'newsletter', 'messages',
                               'message', 'sms', 'texts', 'emails', 'email', 'notifications', 'ads', 'marketing',
                               'عروض', 'رسايل', 'رسائل', 'ترويج', 'اعلانات', 'ايميلات', 'ايميل', 'نشره'])) {
            return ['contact', null];
        }
        $placeOrTime = assistant_has($t, ['address', 'instead', 'different', 'another', 'to', 'at', 'after', 'before', 'until',
                                          'later', 'tomorrow', 'now', 'morning', 'evening', 'night', 'travel*', 'traveling',
                                          'away', 'holiday', 'vacation', 'عنوان', 'بدل', 'الحين', 'مسافر', 'سفر',
                                          'بعدين', 'بكره', 'بعد', 'قبل', 'الصبح', 'المسا', 'العصر', 'الليل', 'لين']);
        if (assistant_order_word($t) && !$placeOrTime) return ['cancel', null];
        return ['contact', 'order_change'];
    }
    return null;
}

// AN ORDER TO TAKE BACK, said the way people say it. «احذف طلبي», "remove my
// order", "I ordered twice by mistake", «الطلب مكرر», "I changed my mind about
// my order" had no cancel word, so with the number they got the order's stage
// and without it «ما لقيت شي». Tested AFTER the money rule: "I ordered twice and
// was charged twice" is a payment problem, not a cancellation. Only beside an
// order (the word, a number, "I ordered").
function assistant_cancel_extra(string $t, string $text): bool
{
    if (!assistant_order_context($t, $text)) return false;
    // Remove / delete / undo … the order. A few filler words allowed between, never
    // "item", "size" or "from": "remove an item from my order" is a change.
    if (preg_match('/(?<![a-z])(?:delete|remove|undo|drop|scrap|void|withdraw|revoke|discard)(?![a-z])\s+(?:(?:my|the|this|that|a|an|whole|entire|complete|last|previous|second|duplicate|duplicated|extra|double|same|first|new|other|please)\s+){0,3}(?:orders?|purchases?)(?![a-z])/', $t) === 1
        || assistant_has($t, ['احذف الطلب', 'احذف طلبي', 'احذفو الطلب', 'امسح الطلب', 'امسح طلبي', 'شيل الطلب', 'شيل طلبي',
                              'ازل الطلب', 'ازيلو الطلب'])) {
        return true;
    }
    $mistake = assistant_has($t, ['by mistake', 'by accident', 'mistakenly', 'accidentally', 'بالغلط', 'بغلط', 'عن غير قصد']);
    $past = assistant_has($t, ['before', 'previously', 'last time', 'last month', 'last year', 'always', 'usually', 'often',
                               'every time', 'من قبل', 'دايم', 'كل مره']);
    $asking = preg_match('/^(?:can|could|do|does|is|are|will|would|how|should|هل|كيف)\s/u', $t) === 1;
    if ($past || ($asking && !$mistake)) return false;
    // SOMEONE CHASING AN ORDER IS NOT UNDOING ONE. "where is my second order", "SP… status",
    // «وين طلبي» are tracking questions whatever else they say, unless a mistake is owned to.
    $tracking = assistant_has($t, ['where', 'when', 'status', 'track*', 'arrive', 'arrived', 'arrives', 'shipped', 'deliver*',
                                   'وين', 'متى', 'حاله', 'وصل', 'وصلت', 'يوصل', 'توصل']);
    // THE ONLY SIGNS OF A DUPLICATE MADE BY MISTAKE are a word that says so (duplicate, by mistake,
    // «مكرر», «بالغلط») or the same order placed twice. Not "again", not "second", not "extra", not
    // "two orders", not a bare "twice": those are a repeat customer ("I will order again"), a
    // customer with two orders ("my second order has not arrived", «طلبين») or a delivery fee
    // ("do I pay delivery twice") — and each was emailed to staff as "customer asked to CANCEL
    // an order". The word that matters is the one that says it was not meant.
    $sameOrderTwice = preg_match('/(?<![a-z])(?:placed|submitted|made|sent|ordered|put\s+in)\s+(?:the|my|this|that|same|it)\s+(?:same\s+)?(?:order|purchase|thing|one|it)?\s*(?:twice|two\s+times|2\s+times)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:order|purchase)\s+(?:was|got|is|has\s+been)\s+(?:placed|made|submitted|sent|ordered)\s+(?:twice|two\s+times|2\s+times)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])ordered\s+it\s+(?:twice|two\s+times|2\s+times)(?![a-z])/', $t) === 1
        || preg_match('/(?:طلبت|سويت|عملت|ارسلت|كررت)\s+(?:نفس\s+)?(?:ال)?(?:طلب|طلبيه|الطلبيه)\s+(?:مرتين|مرتان)/u', $t) === 1;
    if ($tracking && !$mistake && assistant_find_track($text) !== null && !$sameOrderTwice) return false;
    if (($sameOrderTwice && (!$tracking || $mistake))
        || preg_match('/(?<![a-z])(?:duplicate|duplicated|dupe)\s+(?:orders?|purchases?)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])double[d]?\s+(?:order|purchase)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:is|was)\s+the\s+(?:duplicate|dupe)(?![a-z])/', $t) === 1
        || assistant_has($t, ['مكرر', 'كررت الطلب'])) {
        return true;
    }
    // THE LOOSE ONES - a mistake, a change of mind, «ما ابيه» beside an order - are a cancellation only when the
    // sentence is about nothing else. A mistake IN the order (the address, the phone, the size, the colour, the
    // date), an exchange, and a parcel that has ALREADY ARRIVED are not "cancel my order": they were emailed as
    // CANCEL with no topic, which the comments on assistant_cancel_rule say can drive a wrong cancel or a
    // do-not-ship on a paid order (second review). Those go to assistant_order_change and to returns.
    if (assistant_cancel_elsewhere($t)) return false;
    return ($mistake && preg_match('/(?<![a-z])(?:ordered|order|placed|purchase|bought)(?![a-z])/', $t) === 1)
        || assistant_has($t, ['changed my mind', 'change of mind', 'changed my decision'])
        || assistant_has($t, ['غيرت رايي', 'غيرت راي', 'غيرت فكرتي'])
        || ($mistake && assistant_has($t, ['طلبت', 'الطلب', 'طلبي']))
        || (assistant_has($t, ['ما ابيه', 'ما ابغاه', 'ما ابغيه']) && assistant_order_word($t));
}

// A sentence that names a PART of an order, an exchange or a parcel already in hand: the loose cancel words
// ("by mistake", "changed my mind", «ما ابيه») do not make it a cancellation. (assistant_cancel_extra)
function assistant_cancel_elsewhere(string $t): bool
{
    return assistant_has($t, ['address', 'phone', 'mobile', 'whatsapp', 'size', 'colour', 'color', 'date', 'name', 'quantity', 'email',
                              'exchange*', 'swap', 'replace*', 'return', 'returned', 'returning',
                              'عنوان', 'العنوان', 'جوال', 'هاتف', 'مقاس', 'لون', 'تاريخ', 'موعد', 'اسم', 'كميه', 'ايميل',
                              'استبدال', 'استبدل', 'ابدل', 'تبديل', 'ارجاع', 'ارجع', 'استرجاع', 'استرجع'])
        || assistant_received($t);
}

// The parcel is already in the customer's hands: arrived, received, «وصلني», «استلمت», «تسلمت». Not "has it
// arrived?" (a question) and not "did not arrive" (assistant_receipt_dispute).
function assistant_received(string $t): bool
{
    if (assistant_has($t, ["didn't", 'did not', 'not yet', 'never', "haven't", 'have not', "hasn't", 'has not', 'ما استلمت', 'ما تسلمت',
                           'لم استلم', 'لم اتسلم', 'ما وصل', 'لم يصل', 'للحين', 'لسه'])) {
        return false;
    }
    return assistant_has($t, ['i received', 'i have received', "i've received", 'i got my order', 'i got the order', 'has arrived',
                              'have arrived', 'it arrived', 'order arrived', 'parcel arrived', 'package arrived', 'arrived today',
                              'was delivered', 'got delivered', 'been delivered', 'came today', 'i collected',
                              'استلمت', 'تسلمت', 'وصلني', 'وصلت', 'وصل الطلب', 'جاني الطلب', 'جاتني', 'استلمنا', 'تسلمنا']);
}

// "I RECEIVED IT AND I DO NOT WANT IT": a return, with its 14 days, not a cancellation of something that has
// already come. «الطلب وصلني بس ما ابيه», «استلمت الطلب وما ابيه», "I received my order but I changed my mind".
function assistant_received_regret(string $t): bool
{
    return assistant_received($t)
        && assistant_has($t, ['changed my mind', 'change of mind', "don't want", 'do not want', 'dont want', "don't like", 'do not like',
                              'not what i wanted', 'غيرت رايي', 'غيرت راي', 'غيرت فكرتي', 'ما ابيه', 'ما ابغاه', 'ما ابغيه',
                              'ما ابي', 'ما ابغي', 'ما عجبني', 'ما عجبتني', 'ما حبيت']);
}

// "I CHANGED MY MIND", AND NOTHING ELSE. assistant_cancel_extra rightly needs an
// order beside it (a change of mind about a colour is not a cancellation), so the
// bare «غيرت رايي», «بدلت رايي», "I changed my mind" — with at most an "ok", a
// "sorry" or a «خلاص» around it — fell to search and was told «ما لقيت شي يطابق
// كلامك». As the WHOLE message it is a customer with something to undo and
// nothing said about what: a person reads it (contact, no topic — not a CANCEL
// subject, which drove a wrong cancel once already), and the contact line gives
// them the way to say which order. Anything more in the sentence — a colour, a
// size, an order — keeps its own rule.
function assistant_change_of_mind_alone(string $t): bool
{
    $lead = '(?:(?:ok|okay|no|sorry|actually|hmm|hm|wait|hi|hello|hey|please|pls|plz|well|um|uh|so|oh|خلاص|لا|اسف|اسفه|طيب|تمام|انا|والله|بس|عفوا|لو سمحت|لو سمحتو|اوكي)[\s\p{P}]*)*';
    $tail = '(?:[\s\p{P}]*(?:please|pls|plz|sorry|thanks|thank you|now|خلاص|لو سمحت|لو سمحتو|الله يخليك|شكرا|اسف|اسفه|الحين))*[\s\p{P}]*';
    // …and what may follow it: "I don't want it", "about buying", «ما ابي», «ما ابيه». Still only a change of mind and a
    // don't-want clause - a colour, a size or an order named keeps its own rule.
    $dontEn = '(?:[,.;\s]*(?:and\s+|but\s+|so\s+)?(?:i\s+)?(?:do\s*not|don\'t|no\s+longer)\s+(?:want|need|wish)(?:\s+(?:it|this|that|them|anything|any\s*more|to\s+(?:buy|order|continue|proceed|purchase)))*(?:\s+(?:any\s*more|anymore))?)?';
    $aboutEn = '(?:\s+(?:about|on|regarding)\s+(?:buying|ordering|purchasing|it|this|that|everything|the\s+whole\s+thing))?';
    $dontAr = '(?:\s*(?:و|بس|لكن)?\s*(?:ما|لا)\s*(?:عاد\s+)?(?:ابي|ابغي|ابغ|ابيه|ابغيه|ابغاه|اريد|ارغب)(?:\s+(?:ابي|ابغي|ابيه))*(?:\s+(?:اشتري|اطلب|اكمل|الشراء))?)?';
    return preg_match('/^' . $lead . '(?:i(?:\'ve|\'d| have| had)?\s+)?(?:changed|change)\s+(?:my|our)\s+mind' . $aboutEn . $dontEn . $tail . '$/u', $t) === 1
        || preg_match('/^' . $lead . '(?:غيرت|بدلت)\s+(?:رايي|راي|فكرتي|رايينا|فكرتنا)' . $dontAr . $tail . '$/u', $t) === 1
        // «ما ابي ابي غيرت رايي»: the don't-want said first.
        || preg_match('/^' . $lead . '(?:ما|لا)\s*(?:ابي|ابغي|ابيه)(?:\s+(?:ابي|ابغي|ابيه))*\s+(?:غيرت|بدلت)\s+(?:رايي|راي|فكرتي)' . $tail . '$/u', $t) === 1;
}

// WITHDRAWING CONSENT OR ASKING FOR ONE'S DATA — to stop messages, be taken off a list, have an account
// or a number deleted, or to know what the shop holds and whom it is shared with. The shop messages its
// customers (order updates, a birthday email), and the Privacy page (the Privacy component under the app's
// pages) tells them to ask on WhatsApp or by email; the assistant used to answer these as a failed product
// search. A person's job, with its own line
// (privacy_request) that says where to write. "Delete my order" is not here: it is a cancellation, and its
// rule runs first.
function assistant_privacy_request(string $t): bool
{
    // An ORDER being removed or stopped is cancel's; "remove an item from my order" is a change to one.
    if (assistant_has($t, ['my order', 'the order', 'an item', 'order number', 'tracking number', 'طلبي', 'الطلب'])
        && !assistant_has($t, ['my data', 'my details', 'my information', 'my account', 'my number', 'my email', 'personal', 'بياناتي', 'حسابي', 'رقمي'])) {
        return false;
    }
    return assistant_has($t, ['unsubscribe', 'un-subscribe', 'unsubscribed', 'opt out', 'opt-out', 'optout', 'opting out',
                              'stop sending me', 'stop emailing me', 'stop texting me', 'stop messaging me', 'stop calling me',
                              'stop contacting me', 'stop whatsapping me', 'stop the messages', 'stop the emails', 'stop the texts',
                              'stop your messages', 'stop your emails', 'stop your texts', 'no more messages', 'no more emails',
                              'no more texts', 'remove me from', 'take me off', 'take me out of', 'remove my number', 'remove my email',
                              'remove my phone', 'remove my details', 'remove my data', 'remove my information', 'remove my name',
                              'delete my account', 'delete my data', 'delete my details', 'delete my information', 'delete my personal',
                              'delete my number', 'delete my email', 'delete my phone', 'delete my name', 'erase my', 'erase all my',
                              'close my account', 'deactivate my account', 'privacy', 'personal data', 'personal information',
                              'what data', 'what information do you', 'what details do you', 'data do you keep', 'data do you hold',
                              'information do you keep', 'information do you hold', 'do you share my', 'do you sell my', 'gdpr',
                              'right to be forgotten',
                              'وقفوا الرسايل', 'وقفو الرسايل', 'وقف الرسايل', 'وقفوا الرسائل', 'وقفو الرسائل', 'وقف الرسائل',
                              'وقفوا الايميلات', 'وقفوا الاعلانات', 'ما ابي رسايل', 'ما ابغي رسايل', 'ما ابي رسائل', 'ما ابغي رسائل',
                              'ما ابي اعلانات', 'ما ابي ايميلات', 'ما ابي اشعارات', 'مابي رسايل', 'مابي رسائل', 'احذفوا رقمي', 'احذفو رقمي',
                              'احذف رقمي', 'امسحوا رقمي', 'امسح رقمي', 'شيلوا رقمي', 'شيل رقمي', 'احذف حسابي', 'احذفوا حسابي',
                              'امسح حسابي', 'امسحوا حسابي', 'الغاء حسابي', 'احذف بياناتي', 'احذفوا بياناتي', 'امسح بياناتي',
                              'امسحوا بياناتي', 'احذف ايميلي', 'احذفوا ايميلي', 'الغاء الاشتراك', 'الغاء اشتراكي', 'خصوصيه',
                              'سياسه الخصوصيه', 'بياناتي', 'معلوماتي الشخصيه', 'شنو البيانات', 'وش البيانات', 'ايش البيانات']);
}

// A PERSON ASKED FOR BY NAME, tested before the topic rules. "I want to talk to
// a human about my order" named the order, so it was asked for the order number;
// "speak to a manager about my return" got the returns policy; "customer
// support", "representative", «المدير», «في احد يرد؟» got «ما لقيت شي». A
// person-word beside a talk-word, or a person-word on its own as the whole
// message. «ankle support leggings» has no talk-word and is a product.
function assistant_person_request(string $t): bool
{
    // The message with its courtesies taken off, to see whether it is ONLY a person-word.
    $bare = ' ' . preg_replace('/[\p{P}\p{S}]+/u', ' ', $t) . ' ';
    foreach (['please', 'pls', 'plz', 'hi', 'hello', 'hey', 'i need', 'i want', 'need', 'want', 'a', 'an', 'the', 'ابي', 'ابغى',
              'ودي', 'ممكن', 'لو سمحت', 'احتاج'] as $filler) {
        $bare = preg_replace('/(?<![\p{L}\p{N}])' . preg_quote($filler, '/') . '(?![\p{L}\p{N}])/u', ' ', $bare) ?? $bare;
    }
    $bare = trim(preg_replace('/\s+/u', ' ', $bare) ?? $bare);
    if (in_array($bare, ['support', 'customer support', 'customer service', 'customer care', 'live support', 'tech support',
                         'help desk', 'helpdesk', 'representative', 'rep', 'agent', 'live agent', 'live chat', 'livechat',
                         'operator', 'manager', 'supervisor', 'human', 'real person', 'person', 'staff', 'someone', 'somebody',
                         'الدعم', 'الدعم الفني', 'دعم فني', 'دعم', 'خدمه العملاء', 'المدير', 'مدير', 'المسوول', 'مسوول', 'موظف',
                         'موظفين', 'انسان', 'شخص', 'ممثل', 'ادمن', 'مشرف', 'المشرف'], true)) {
        return true;
    }
    // «احد» / «شخص» AS WORDS, NOT AS SUBSTRINGS (round three, finding 6): «احد» is inside «الأحد» (Sunday) and «واحد» (one),
    // and «يوصلني الطلب يوم الأحد» ("will it reach me on Sunday") was a request for a person together with «وصلني» (now
    // only «وصلني بـ / مع / على» - "connect me to"). «يوم الاحد» is taken out first, whatever the spelling.
    $tPerson = preg_replace('/يوم\s+(?:ال)?احد/u', ' ', $t) ?? $t;
    $person = assistant_has($tPerson, ['كاستمر سيرفس', 'كستمر سيرفس', 'كاستمر سرفس', 'كاستمر كير', 'كستمر كير', 'سابورت', 'تيك سابورت',
                                 'human', 'a person', 'real person', 'agent', 'representative', 'manager', 'supervisor',
                                 'operator', 'staff', 'employee', 'team member', 'customer service', 'customer support',
                                 'customer care', 'someone', 'somebody', 'anyone', 'anybody', 'ahad', 'a7ad', 'موظف', 'موظفه', 'انسان',
                                 '^شخص$', '^الشخص$', 'مدير', 'المدير', 'مسوول', 'المسوول', 'ممثل', 'خدمه العملاء', '^الدعم', '^احد$', 'ادمن',
                                 'مشرف']);
    $talk = assistant_has($t, ['talk to', 'talk with', 'speak to', 'speak with', 'chat with', 'connect me', 'transfer me',
                               'put me through', 'put me on', 'get me', 'let me talk', 'let me speak', 'need to talk',
                               'need to speak', 'want to talk', 'want to speak', 'would like to speak', 'would like to talk',
                               'call me', 'can i talk', 'can i speak', 'could i speak', 'could i talk', 'اكلم', 'اتكلم', 'اتواصل', 'كلم', 'كلموني', 'كلمني', 'حولني',
                               // MSA «أريد التحدث إلى المدير», «أود التحدث مع أحد», «ابي اتحدث مع احد» (round three, finding 7): only
                               // اكلم / اتكلم were here. «تحدث» as a stem takes التحدث, اتحدث, نتحدث; «مراسله» is writing to them.
                               'تحدث', 'مراسله', 'راسل', 'اراسل',
                               'akalem', 'akalim', 'a7ki', 'ahki'])
        // «وصلني» is "connect me" only with its object - «وصلني بالمدير», «وصلني مع موظف». Bare, it is "reached me", and
        // «يوصلني الطلب» / «وصلني الجاكيت» are about a parcel.
        || preg_match('/(?<![\p{L}\p{N}])وصلني\s+(?:ب\p{L}|(?:مع|على|ع)(?![\p{L}]))/u', $t) === 1;
    // «someone/anyone» are in everyday sentences ("anyone know if…"), so they count
    // only with a talk-word, like every other person-word: the pair is the rule.
    if ($person && $talk) return true;
    // "I need a human", "I want an agent", "get me a manager": the person-word DIRECTLY after the want. "need a" /
    // "want a" used to be talk-words, so "I want a gift for someone", "I need a jacket for my manager" and "a uniform
    // for my staff" — a shopper buying FOR someone — were read as asking for a person. With "for" after it, or a
    // garment between, it is a purchase.
    if (preg_match('/(?<![a-z])(?:need|want|get\s+me|give\s+me|find\s+me)\s+(?:a|an|the|your)\s+(?:real\s+|live\s+|human\s+)?(?:human|person|agent|representative|rep|manager|supervisor|operator|member\s+of\s+staff|staff\s+member|team\s+member|employee|customer\s+(?:service|support|care))(?![a-z])(?=\s*$|\s*[.,!?]|\s+(?:please|pls|plz|now|asap|to|who|that|about|regarding|with|on|in|from|and|or|thanks|thank)(?![a-z]))/', $t) === 1) return true;
    // «تتصلون علي», «احد يتصل فيني», «ابيكم تتصلون», «تكلمني»: the Gulf IMPERFECT of "call me" (second review). They
    // contain neither «اتصل» nor «اتصال», so the call a customer asked for went to the failed-search log. Also the Arabic-script
    // «كاستمر سيرفس» and the Arabizi spellings.
    // (Not about the courier: «ممكن المندوب يتصل علي قبل؟» is "can the courier call me first" - a delivery question.)
    if (assistant_has($t, ['تتصلون', 'يتصلون', 'تتصل علي', 'تتصل فيني', 'تتصل بي', 'يتصل علي', 'يتصل فيني', 'يتصل بي', 'تتصلو', 'يتصلو',
                           'تكلمني', 'يكلمني', 'تكلموني', 'يكلموني', 'تكلمون', 'تتواصلون', 'تتواصلو', 'يتواصل معي', 'تتواصل معي',
                           'ykalemni', 'ykalimni', 'tkalemni', 'tkalimni', 'ykalemny', 'tkalemny'])
        && !assistant_has($t, ['مندوب', 'المندوب', 'السواق', 'سواق', 'courier', 'driver', 'rider', 'delivery guy', 'delivery man'])) {
        return true;
    }
    // «في احد يرد؟», «احد يساعدني», "is anyone available to help": asking whether a person is there.
    return assistant_has($t, ['احد يرد', 'حد يرد', 'احد يساعد', 'حد يساعد', 'احد يجاوب', 'حد يجاوب', 'احد يكلمني', 'احد يتواصل',
                              'someone to help', 'anyone to help', 'someone who can help', 'ahad yrod', 'ahad yrid']);
}

// CHANGING AN ORDER that exists: the address, the phone number, the size, the
// colour, the name, when it comes, where it goes. A person's job — the order
// may not have left yet — and it was answered with the location line («Sporta
// is an online shop — there is no branch to visit»), the delivery timetable,
// the returns policy or «send me your order number». Address, phone, name and
// place need no order word ("update my address"); size, colour and item need
// one ("change the size on my order"), because without it «اغير المقاس» is an
// exchange and the returns policy is the answer.
function assistant_order_change(string $t, string $text): bool
{
    $change = '(?:change|changing|update|updating|edit|editing|modify|correct|fix|amend|replace|alter|switch)';
    // A HOLD WITH A DATE: "hold it until sunday", «وقفوه لين الاحد». It moves when the order goes; it is not a stop.
    if (preg_match('/(?<![a-z])(?:hold|keep|pause|wait)(?:\s+(?:it|them|my\s+order|the\s+order|my\s+parcel))?\s+(?:off\s+)?(?:until|till|til|for)\s+(?:\w+\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|next|weekend|\d)/', $t) === 1
        || preg_match('/(?:وقف|اوقف|خلوه|خلوها|خله|خليه)[^.?!؟]{0,20}?(?:لين|لحد)\s+(?:يوم\s+)?(?:الاحد|الاثنين|الثلاثاء|الاربعاء|الخميس|الجمعه|السبت|بكره|بكرا|الاسبوع)/u', $t) === 1) {
        return true;
    }
    // POSTPONING, RESCHEDULING (round three, finding 22): "please postpone the delivery", "deliver after Eid", "I will be
    // traveling, please deliver later", «ابي تأجيل التوصيل», «اجلوا التوصيل لين يوم الاحد». They contain a delivery word and
    // no change word, so they were answered with the 24-hour timetable and the courier arrived while the customer was away.
    // The verb has to be the customer's instruction ("postpone it", "please deliver later", a message that BEGINS with
    // "deliver after …"): "can you deliver on Friday?" and "when will you deliver" are still questions about the service.
    if (preg_match('/(?<![a-z])(?:postpone|postponing|reschedule|rescheduling|defer|put\s+off|push\s+back)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])delay\s+(?:the|my)\s+(?:\w+\s+)?(?:delivery|deliveries|order|shipment|parcel|package)(?![a-z])/', $t) === 1
        || preg_match('/(?:^|[,.;]\s*|(?<![a-z])(?:please|pls|plz|kindly)\s+)deliver\s+(?:it\s+|them\s+|my\s+order\s+)?(?:later|after|next|on|at|by|in\s+\d|tomorrow|when)(?![a-z])/', $t) === 1
        || assistant_has($t, ['تاجيل التوصيل', 'تاجيل الطلب', 'تاجيل الشحن', 'تاجيل الشحنه', 'تاجيل التسليم', 'تاجيل موعد', 'تاجيل الاوردر',
                              'اجلوا', 'اجلو التوصيل', 'اجل التوصيل', 'اجل الطلب', 'اجل الشحن', 'اجل الشحنه',
                              'تغيير موعد التوصيل', 'غير موعد التوصيل', 'تعديل موعد التوصيل', 'موعد ثاني للتوصيل'])) {
        return true;
    }
    // The things that need no order beside them.
    if (preg_match('/(?<![a-z])' . $change . '(?![a-z])[^.?!]{0,30}(?<![a-z])(?:address|phone|mobile|telephone|email|location|delivery time|delivery date|delivery area|house|building|block|street|flat|apartment)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:wrong|incorrect)\s+(?:delivery\s+)?address(?![a-z])/', $t) === 1
        || preg_match('/(?<![\p{L}])(?:اغير|نغير|تغيير|اعدل|نعدل|تعديل|اصحح|تصحيح|ابدل|تبديل)\s+(?:ال)?عنوان(?![\p{L}])/u', $t) === 1
        || assistant_has($t, ['wrong address', 'change address', 'change my address', 'change the address',
                              'اغير العنوان', 'تغيير العنوان', 'العنوان غلط', 'عنوان غلط', 'غيرت العنوان',
                              'اعدل العنوان', 'تعديل العنوان', 'اغير عنواني', 'تغيير عنواني', 'اعدل عنواني',
                              'غيرت عنواني', 'عنواني غلط', 'اغير رقم الجوال', 'اغير رقم الهاتف', 'اغير رقمي', 'تغيير رقم الجوال',
                              'تغيير رقم الهاتف', 'تعديل رقم الجوال', 'اعدل رقم الجوال', 'عنوان ثاني', 'عنوان اخر',
                              'عنوان جديد', 'عنوان مختلف', 'مكان ثاني',
                              // ROUND FIVE: the same thing said as a predicate — «غلطت في العنوان», «رقم الجوال غلط»,
                              // «عنواني تغير», «انتقلت لبيت جديد» — which the noun-first phrases above never matched.
                              'غلطت في العنوان', 'غلطت بالعنوان', 'غلطت في رقم', 'غلطت بالرقم', 'غلطت في الرقم', 'رقم الجوال غلط',
                              'رقم الهاتف غلط', 'رقم التلفون غلط', 'رقمي غلط', 'عنواني تغير', 'عنواني تغيير', 'تغير عنواني',
                              'تغير رقمي', 'تغير رقم الجوال', 'انتقلت لعنوان', 'انتقلت الى عنوان', 'انتقلت لبيت', 'انتقلت الى بيت',
                              'انتقلت لمنطقه', 'عنواني الجديد'])) {
        return true;
    }
    // "my address is wrong", "the address is incorrect", "the phone number on my order is wrong", "I made a mistake in
    // the address", "I have a new address", "wrong phone number on my order". The order number and the tracking number
    // are not in the list: «the order number is wrong» is not a change to an order.
    $subj = '(?:address|location|(?:phone|mobile|telephone|contact)\s+number|email|e-mail)';
    $bad  = '(?:wrong|incorrect|not\s+correct|not\s+right|mistaken|a\s+mistake|a\s+typo|typo|new|different|changed|outdated|old)';
    if (preg_match('/(?<![a-z])' . $subj . '(?:\s+(?:on|in|for)\s+(?:my|the)\s+(?:order|parcel|delivery))?\s+(?:is|was|are|has\s+been|had|seems|looks)\s+(?:\w+\s+)?' . $bad . '(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:mistake|typo|error)\s+(?:in|with|on)\s+(?:my|the)\s+(?:\w+\s+)?' . $subj . '(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:have|got|moved\s+to)\s+(?:a\s+)?new\s+' . $subj . '(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])my\s+new\s+' . $subj . '(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:wrong|incorrect)\s+(?:delivery\s+)?(?:phone|mobile|contact)\s+number(?![a-z])/', $t) === 1) {
        return true;
    }
    // To another place, said of the order that exists: "send it to a different
    // address", "send my order to my office instead". Not "can you ship to a
    // different country", which is the delivery question.
    $it = '(?:it|them|my\s+(?:order|parcel|package|items?)|the\s+(?:order|parcel|package))';
    if (preg_match('/(?<![a-z])(?:send|ship|deliver|forward|redirect|bring|route)\s+' . $it . '(?![a-z])[^.?!]{0,30}(?<![a-z])(?:to|at)(?![a-z])[^.?!]{0,30}(?<![a-z])(?:different|another|new|other|instead)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:send|ship|deliver|forward|redirect|bring)\s+' . $it . '(?![a-z])[^.?!]{0,40}(?<![a-z])instead(?![a-z])/', $t) === 1) {
        return true;
    }
    // A part of the order: with the order named.
    $parts = '(?:size|colour|color|item|items|product|piece|quantity|qty|number|name|phone|address)';
    $order = assistant_order_context($t, $text);
    if ($order && (preg_match('/(?<![a-z])' . $change . '(?![a-z])[^.?!]{0,40}(?<![a-z])' . $parts . '(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:change|update|edit|modify|amend|alter)\s+(?:my|the)\s+order(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])want\s+to\s+' . $change . '(?![a-z])/', $t) === 1)) {
        return true;
    }
    // A MISTAKE OR A CHANGE OF MIND ABOUT A PART OF THE ORDER: "I selected the wrong size by mistake in my order", "I changed
    // my mind about the size in my order", «غيرت رايي بخصوص مقاس طلبي», «بالغلط حطيت عنوان غلط في طلبي». They were CANCEL
    // (by the order word beside the loose cancel words), which can drive a wrong cancel on a paid order. The customer owns a
    // mistake or a new wish about one detail: a person changes it if the order has not left (second review). An EXPLICIT
    // mistake or change-of-mind word only, so "I ordered the wrong size" (an exchange) keeps its returns answer.
    if ($order && assistant_has($t, ['by mistake', 'by accident', 'mistakenly', 'accidentally', 'changed my mind', 'change of mind',
                                     'بالغلط', 'بغلط', 'غيرت رايي', 'غيرت راي', 'غيرت فكرتي', 'عن غير قصد'])
        && preg_match('/(?<![a-z])(?:size|colour|color|address|phone|mobile|date|name|quantity|email)(?![a-z])|مقاس|لون|عنوان|جوال|هاتف|رقم|تاريخ|اسم|كميه|ايميل/u', $t) === 1
        && !assistant_received($t)) {
        return true;
    }
    return $order && preg_match('/(?:اغير|تغيير|اعدل|تعديل|غيرت|اصحح|تصحيح|حدث)[^.?!؟]{0,30}(?:المقاس|اللون|الاسم|القطعه|الكميه|الرقم|الموقع|الايميل)/u', $t) === 1;
}

// NO ORDER NUMBER, said out loud. «نسيت رقم الطلب» and "I lost my order number"
// were asked for the number again, for ever. A person finds an order by the
// phone number on it.
function assistant_no_number(string $t): bool
{
    if (assistant_has($t, ['order number', 'tracking number', 'tracking id', 'track id', 'tracking code', 'رقم الطلب',
                              'رقم التتبع', 'رقم طلبي', 'رقم الطلبيه', 'كود التتبع'])
        && assistant_has($t, ['lost', 'forgot', 'forgotten', 'dont have', "don't have", 'do not have', 'no order number',
                              'without', 'cant find', "can't find", 'cannot find', 'can not find', 'dont know', "don't know",
                              'do not know', 'dont remember', "don't remember", 'ما عندي', 'ما معي', 'نسيت', 'ضيعت', 'ضاع',
                              'ضاعت', 'ما لقيت', 'ما اعرف', 'ما اذكر', 'ما اتذكر', 'مو معي', 'مب معي', 'مسحت'])) return true;
    // "where is my order, I lost the number", «رقم طلبي ما احفظه بس جوالي …»: the number named apart from the order, or by a
    // word the list above does not hold. An order has to be the subject.
    if (!assistant_has($t, ['order', 'orders', 'parcel', 'package', 'shipment', 'طلب', 'طلبي', 'الطلب', 'طلبيه', 'طلبيتي', 'الطلبيه', 'اوردر', 'الاوردر', 'شحنه', 'شحنتي'])) return false;
    return preg_match('/(?<![a-z])(?:lost|forgot|forgotten|misplaced|deleted|(?:don\'?t|do not|cant|can\'?t|cannot)\s+(?:have|know|remember|find))\s+(?:the|its|my|that)\s+(?:number|no|id|code|reference)(?![a-z])/', $t) === 1
        || preg_match('/(?:نسيت|ضيعت|ضاع|مسحت|ما احفظ|مو حافظ|مب حافظ|مو حافظه|ما اذكر|ما اتذكر|ما اعرف)\s+(?:ال)?رقم(?:ه|ها)?(?![\p{L}])/u', $t) === 1
        || preg_match('/(?<![\p{L}])(?:ال)?رقم(?:ه|ها)?\s+(?:\S+\s+){0,2}?(?:ما احفظه|ما احفظها|مو حافظه|مب حافظه|مو حافظها|ضاع|ضايع|نسيته|ضيعته|مسحته|مو عندي|مب عندي)(?![\p{L}])/u', $t) === 1;
}

// WHAT "IT DID NOT COME" SOUNDS LIKE, as a status question — read by the
// router (so a late order is still asked for its number), by assistant_answer
// (so the 24-hour promise is not made to someone who says it did not arrive)
// and by assistant_order (a DELIVERED order that "never arrived" is a dispute,
// not a return window).
function assistant_not_received_words(): array
{
    // (Answer-side only: as bare words in the ROUTER they would take "do you deliver late at night", "is it still not in
    // stock" and «للحين تبيعون هذا؟» for a tracking question.)
    return array_merge(assistant_late_words(), ['late', 'running late', 'not here', 'still not', 'ما استلمت', 'لم استلم', 'للحين']);
}

// A PARCEL THAT IS LATE OR HAS NOT COME, said any way — ONE list, read by the router (so each is a tracking question
// asked WITHOUT the 24-hour promise) and, through assistant_not_received_words, by assistant_answer. They used to be
// two lists that disagreed: "haven't arrived" was in one, "never came" and "delayed" in the other, and a customer whose
// parcel was days late was re-told the timetable (delivery rule) or «ما لقيت شي» (search). Phrases, not bare words: a
// bare "delay" or "late" is also "do you deliver late at night" and "will there be a delay".
function assistant_late_words(): array
{
    return ['did not arrive', "didn't arrive", 'never arrived', 'not arrived', "hasn't arrived", 'has not arrived',
            "haven't arrived", 'have not arrived', "hadn't arrived", 'not received', 'never received', "haven't received",
            'have not received', "hasn't come", 'has not come', "haven't come", 'have not come', "didn't come", 'did not come',
            'never came', 'not here yet', 'nothing arrived', 'nothing came', 'still waiting',
            'is delayed', 'are delayed', 'was delayed', 'got delayed', 'been delayed', 'order delayed', 'parcel delayed',
            'package delayed', 'delivery delayed', 'shipment delayed', 'delayed order', 'delayed parcel', 'delayed delivery',
            'ما وصل', 'ما وصلني', 'ما جاني', 'ما جات', 'ما جاتني', 'ما جانا', 'لم يصل', 'لم تصل', 'لم يصلني', 'مو واصل', 'موب واصل',
            'تاخر', 'متاخر', 'لم تصلني', 'لم تصلنا', 'ما وصلنا', 'متاخره', 'تاخرت'];
}

// A MESSAGE THAT SAYS A PARCEL IS LATE OR HAS NOT COME — the words (assistant_late_words) and the ways of counting days:
// "it has been a week and I have nothing", "delivery took 3 days", "3 days and no delivery", «صار لي ٥ ايام انتظر». Read by
// the router, and by assistant_answer so the 24-hour promise is not made to someone whose hours have already passed.
function assistant_is_late_talk(string $t): bool
{
    return assistant_has($t, assistant_late_words())
        // "It has been 5 days and nothing", «صار لي ٥ ايام انتظر».
        || (preg_match('/(?<![a-z])been\s+(?:\d+|a|one|two|three|four|five|six|seven|a\s+few|several)\s+(?:days?|weeks?)(?![a-z])/', $t) === 1
            && assistant_has($t, ['nothing', 'still', 'not', 'waiting', 'yet', "haven't", "hasn't", 'never']))
        // "delivery took 3 days", "3 days and no delivery", "waited 4 days": the promise has gone by.
        || preg_match('/(?<![a-z])(?:took|taking|waited|waiting)\s+(?:\w+\s+){0,2}\d+\s+(?:days?|weeks?)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z\d])\d+\s+(?:days?|weeks?)(?![a-z])\s*(?:and|but|now|already|later|,)?\s*(?:and\s+)?(?:no|nothing|still|not|without)(?![a-z])/', $t) === 1
        || (preg_match('/صار\s*لي\s*(?:\d+\s*)?(?:ايام|يوم|يومين|اسبوع|اسبوعين|اسابيع)/u', $t) === 1
            && assistant_has($t, ['انتظر', 'ما', 'لا', 'للحين', 'ولا']));
}

// A PARCEL THE CUSTOMER SAYS THEY NEVER GOT — a person's job, because the
// courier and the shop now disagree and money may be lost. Three ways in:
// "it says delivered but I never got it" (a delivered-word and a not-received
// word), a plain "I did not receive it" / «ما استلمت», and a parcel that is
// lost («الطلب ضايع»). Not a late order ("still waiting", «ما وصل»): that is a
// tracking question and keeps its old answer — the order's own stage decides
// whether it is a dispute (assistant_order).
function assistant_receipt_dispute(string $t): bool
{
    $negReceipt = assistant_has($t, ['not receive', 'did not receive', "didn't receive", 'never received', 'never got',
                                     'did not get', "didn't get", "haven't got", 'have not got', 'not got', 'got nothing',
                                     'received nothing', 'nothing arrived', 'nothing came', 'but i never', 'but i did not',
                                     'but nothing', 'not received', "haven't received", 'have not received',
                                     'ما استلمت', 'ما استلمنا', 'ما استلمته', 'لم استلم', 'لم نستلم', 'ما تسلمت', 'ما حصلت',
                                     'ما تسلمنا', 'ما تسلمته', 'لم نتسلم', 'لم اتسلم', 'ما اتسلمت',
                                     'ما وصلني', 'ما وصل', 'ما جاني', 'ما جاتني', 'لم يصلني', 'لم يصل', 'ولا استلمت']);
    $delivered = assistant_has($t, ['delivered', 'تم التسليم', 'تم توصيل', 'تم التوصيل', 'واصل', 'سلمو', 'سلمتو', 'سلموني',
                                    'وصل الطلب', 'وصلكم الطلب', 'قالو وصل', 'يقولون وصل', 'يقول وصل', 'مكتوب وصل', 'تسليم']);
    if ($delivered && $negReceipt) return true;
    // "I did not receive …" is a parcel only when what was not received IS the
    // parcel: "I did not receive a confirmation email", «ما استلمت الرسالة» and «ما
    // استلمت المبلغ» are about something else.
    if (preg_match('/(?<![a-z])(?:did not|didn\'t|never)\s+(?:receive[d]?|get|got)\s+(?:my\s+|the\s+|any\s+|an?\s+)?(?:order|parcel|package|item|items|delivery|shipment|goods|products?|stuff|it|them)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:got|received)\s+nothing(?![a-z])|(?<![a-z])nothing\s+(?:arrived|came)(?![a-z])/', $t) === 1
        || (assistant_has($t, ['ما استلمت', 'لم استلم', 'ما استلمنا', 'ما تسلمت', 'لم نستلم', 'ما تسلمنا', 'ما تسلمته', 'لم نتسلم', 'لم اتسلم'])
            && !assistant_has($t, ['المبلغ', 'الفلوس', 'فلوسي', 'رساله', 'الرساله', 'ايميل', 'الايميل', 'اتصال', 'مكالمه', 'كود',
                                   'رمز', 'تاكيد', 'فاتوره', 'اشعار', 'رد']))) {
        return true;
    }
    if (assistant_has($t, ['lost', 'got lost', 'ضايع', 'ضايعه', 'ضاع', 'ضاعت', 'مفقود', 'مفقوده'])
        && assistant_has($t, ['order', 'parcel', 'package', 'shipment', 'طلب', 'الطلب', 'طلبي', 'الشحنه', 'شحنتي',
                              'الطرد', 'الطلبيه'])
        && !assistant_has($t, ['number', 'confirmation', 'receipt', 'email', 'invoice', 'tracking', 'رقم', 'ايميل', 'فاتوره',
                               'تاكيد'])) {
        return true;
    }
    // "Never arrived, I want my money back": the parcel is gone AND the money is wanted.
    return assistant_has($t, ['never arrived', 'did not arrive', "didn't arrive", 'not arrived', "hasn't arrived",
                              'has not arrived', 'never came', 'did not come', "didn't come", 'ما وصل', 'ما وصلني', 'ما جاني',
                              'لم يصل', 'لم يصلني', 'ما جات', 'ما جاتني'])
        && assistant_has($t, ['money back', 'refund*', 'my money', 'فلوسي', 'فلوس', 'المبلغ', 'استرداد', 'ارجاع المبلغ']);
}

// A REFUND OR MONEY OWED, being waited for — not the returns policy. "Where is
// my refund", «ما رجعتو لي فلوسي», «كم يوم يرجع المبلغ» were answered with "start a
// return" (to someone who already returned the item), the 24-hour delivery
// timetable (by the bare «كم يوم») or «ما لقيت شي», and none reached a person.
// A noun for money coming back, and a word that says it has not (where, when,
// how long, still, yet, «متى», «وين», «ما رجع»). "Can I get a refund" is a
// POLICY question and keeps the returns answer.
function assistant_refund_status(string $t, ?string $text = null): bool
{
    if (assistant_has($t, ['can i get a refund', 'can i get my money back', 'can i have a refund', 'do you offer',
                           'do you give', 'do you do refunds', 'refund policy', 'how do i get a refund',
                           'how can i get a refund', 'how to get a refund', 'how do refunds work', 'is it possible',
                           'is it still possible', 'am i entitled', 'am i eligible', 'are refunds', 'is there a refund',
                           'do i get a refund', 'will i get a refund', 'what is your refund', 'what is the refund',
                           'where can i get a refund', 'where do i get a refund', 'where do i request', 'where can i request',
                           // ROUND SIX: "can I STILL get a refund", "am I still eligible" ask what the policy is; the word
                           // «still» made each a chase ("Sorry for the wait … we will check on your refund") and a
                           // refund-status email to staff.
                           'can i still', 'could i still', 'am i still', 'do i still', 'will i still', 'would i still',
                           'still eligible', 'still entitled', 'still allowed', 'where to request', 'where to ask',
                           'where to claim', 'where to apply', 'where do i ask', 'where can i ask', 'how to request', 'how to claim',
                           'هل ترجعون', 'هل تسترجعون', 'هل في استرجاع', 'هل يمكن', 'هل ممكن', 'سياسه'])) {
        return false;
    }
    // HOW LONG DOES A REFUND TAKE is the returns POLICY, asked by someone who has not returned anything: "how long does
    // a refund take", "how soon is the refund", "where does the refund go", "when will I get my refund IF I return it",
    // «اذا رجعت القطعة متى تنزل الفلوس». They were answered "Sorry for the wait… we will check on your refund" and a
    // refund-status email went to staff. A status is asked by someone who has the thing in hand: "my refund", "I
    // returned it", «ارجعت», an SP number. A hypothetical ("if I return", «لو رجعت», "after a return") is never one.
    if (assistant_has($t, ['if i return', 'if i send', 'if i sent', 'if i want to return', 'if i decide', 'if i cancel', 'after i return',
                           'after returning', 'after a return', 'after the return', 'after return', 'once i return', 'when i return',
                           'if you refund', 'if it is returned', 'if returned', 'بعد الارجاع', 'بعد الاسترجاع', 'بعد ما ارجع', 'بعد ما ارجعها',
                           'اذا رجعت', 'اذا ارجعت', 'لو رجعت', 'لو ارجعت', 'اذا استرجعت', 'لو استرجعت', 'اذا ارجع', 'لو ارجع'])) {
        return false;
    }
    $already = assistant_has($t, ['i returned', 'i have returned', "i've returned", 'i sent it back', 'i sent them back', 'i sent back',
                                  'i already returned', 'my refund', 'my return', 'my returned', 'i requested', 'i asked for a refund',
                                  'i submitted', 'i made a return', 'i have not received my', "i haven't received my", 'ارجعت', 'استرجعت',
                                  'رجعت القطعه', 'رجعت الطلب', 'طلبت استرجاع', 'طلبت الاسترجاع', 'طلبت استرداد', 'طلبي'])
        || ($text !== null && assistant_find_track($text) !== null);
    if (!$already && assistant_has($t, ['how long does', 'how long do', 'how long will', 'how long is the refund', 'how long is a refund',
                                        'how long for', 'how many days does', 'how many days do', 'how many days will', 'how many days for',
                                        'how soon is', 'how soon does', 'how soon do', 'how soon will', 'how fast', 'where does the refund',
                                        'where do refunds', 'where does a refund', 'كم ياخذ', 'كم تاخذ', 'كم يستغرق', 'كم تستغرق', 'وين تروح', 'وين يروح'])) {
        return false;
    }
    $noun = assistant_has($t, ['refund*', 'money back', 'reimburs*', 'ريفند', 'الريفند', 'رفند', 'استرداد', 'المسترد', 'مسترد', 'الاسترجاع حقي',
                               'استرجاعي', 'استرجاع المبلغ', 'استرجاع فلوس', 'استرجاع الفلوس']);
    $money = (assistant_has($t, ['المبلغ', 'الفلوس', 'فلوسي', 'فلوس', 'my money', 'the money', 'the amount'])
            && assistant_has($t, ['رجع', 'ترجع', 'يرجع', 'استرجع', 'تنزل', 'ينزل', 'تتحول', 'يتحول', 'تحول', 'back', 'returned',
                                  'refunded', 'credited']))
        // «وين فلوسي» / "where is my money": nothing else needed.
        || (assistant_has($t, ['فلوسي', 'my money']) && assistant_has($t, ['وين', 'متى', 'where', 'when']))
        // "I cancelled but money is not back" (round three, finding 10): the money, and that it has not come back.
        || preg_match('/(?<![a-z])(?:money|payment|amount)\s+(?:is\s+|has\s+|was\s+|have\s+)?(?:still\s+)?(?:not|never|n\'t)\s+(?:been\s+)?(?:back|returned|refunded|credited|received)(?![a-z])/', $t) === 1;
    if (!$noun && !$money) return false;
    return assistant_has($t, ['where', 'when', 'how long', 'how many days', 'how soon', 'how much longer', 'still', 'yet',
                              'waiting', 'not received', 'never received', "haven't received", 'have not received',
                              "didn't receive", 'did not receive', 'did not get', "didn't get", 'not got', 'never got',
                              'no refund', 'not refunded', 'been refunded', "hasn't been", 'has not been', 'status',
                              // "refund took too long", "the refund is taking too long" (round three, finding 10): the past
                              // tense - 'taking so long' and 'taking long' were here, 'took' was not.
                              'took too long', 'took so long', 'took long', 'taking too long', 'took forever', 'took ages', 'taken too long',
                              'taken so long', 'has taken', 'not back', 'is not back',
                              'update on', 'follow up', 'chasing', 'taking so long', 'taking long', 'did not come back',
                              "didn't come back", 'not come back', 'never came back', 'has not come back', "hasn't come back",
                              'not returned', 'never returned', 'متى', 'وين',
                              'كم يوم', 'كم بقي', 'للحين', 'لحد الحين', 'ما رجع', 'ما استلمت', 'لم استلم', 'لم يصل',
                              'لم ترجع', 'لم يرجع', 'ما وصل', 'ما جاني', 'انتظر', 'انتظار', 'ما نزل', 'ما تحول',
                              'ما انسترجع', 'ما استرجع',
                              // ROUND SIX: «ما انرجعت الفلوس», «رجعت القطعة ولا استلمت الفلوس» (the «ولا» for «ما»).
                              'ما انرجع', 'ولا استلمت', 'ولا نزلت', 'ما نزلت', 'ولا وصلت']);
}

// A PAYMENT THAT WILL NOT GO THROUGH: "my card was declined", "I can't pay",
// "knet not working", "the payment page does not open", «رفض البطاقة»,
// «كي نت ما يفتح». They hit the payment-methods line, because the checkout rule
// needs a checkout word. The order cannot be completed, and WhatsApp can place
// it — checkout_problem. Not a hypothetical ("what if my card is declined?")
// and not a how-to.
function assistant_payment_trouble(string $t): bool
{
    if (assistant_has($t, ['if', 'what if', 'in case', 'what happens', '^اذا$', '^لو$', 'في حال', '^لنفرض', 'policy', 'سياسه'])) {
        return false;
    }
    // A gift card or a card holder is a thing to buy, not a way to pay.
    if (assistant_has($t, ['gift card', 'gift cards', 'giftcard', 'card holder', 'cardholder', 'بطاقه هديه', 'بطاقات هدايا'])) return false;
    if (assistant_has($t, ["can't pay", 'cant pay', 'cannot pay', 'can not pay', 'unable to pay', "couldn't pay", 'could not pay',
                           "won't let me pay", 'wont let me pay', 'not able to pay', 'ما اقدر ادفع', 'ما قدرت ادفع',
                           'ما يمديني ادفع', 'ما يخليني ادفع', 'ما اعرف ادفع', 'مو قادر ادفع',
                           // ROUND FIVE: «اكمل الدفع» ("complete the payment") and the MSA «تعذر».
                           'ما اقدر اكمل الدفع', 'ما قدرت اكمل الدفع', 'ما يمديني اكمل الدفع', 'ما اقدر اكمل الشراء',
                           'ما قدرت اكمل الشراء', 'تعذر الدفع', 'تعذر علي الدفع', 'تعذر اتمام الدفع', 'لا استطيع الدفع',
                           'لم استطع الدفع', 'unable to complete the payment', 'unable to complete payment',
                           "can't complete the payment", 'cannot complete the payment', "can't complete payment"])) {
        return true;
    }
    $pay = assistant_has($t, ['knet', 'k-net', 'كي نت', 'كينت', 'payment', 'payments', 'pay', 'paying', 'card', 'visa', 'mastercard',
                              'بطاق', 'فيزا', 'ماستر', 'الدفع', 'دفع', 'ادفع', 'tpay', 't-pay', 'تي باي', 'apple pay',
                              'ابل باي',
                              // ROUND FIVE: the Gulf word for a card is «كرت» (not «كرتون», a carton).
                              '^كرت$', '^كرتي$', '^الكرت$', '^بالكرت$', '^كرتك$', '^كرتكم$']);
    // ROUND THREE (finding 4): the GENERIC way to say it - "I have a problem with my payment", "payment issue", "something is
    // wrong with my payment", "payment failure", "payment unsuccessful", «عندي مشكلة بالدفع», «الدفع ما زبط», «الدفع ما راح»,
    // «حاولت ادفع كم مرة ما مشت». All were the payment-methods line ("At checkout you can pay …") for a customer who had just
    // tried them - and may already have been charged. A pay word beside a problem word is a checkout problem for a person
    // (a money word beside it was a money complaint long before this). A hypothetical was returned above, and «ما راح» is
    // only read as "did not go" when it follows the payment word - «ما راح ادفع» is "I will not pay".
    if ($pay && (assistant_has($t, ['problem', 'problems', 'issue', 'issues', 'trouble', 'failure', 'unsuccessful', 'not successful',
                                    'wrong with', 'مشكله', 'مشاكل', 'ما زبط', 'ما مشت', 'ما مشى',
                                    "doesn't accept", 'does not accept', 'not accepting',
                                    "won't accept", 'will not accept', "isn't accepting", 'is not accepting', 'stopped working'])
        || preg_match('/(?:الدفع|دفع|الكرت|البطاقه|الكي نت|كي نت|العمليه)\s+ما\s+(?:راح|زبط|مشت|مشى|مشي|ضبط|مر|اشتغل)(?![\p{L}])/u', $t) === 1)) {
        return true;
    }
    return $pay && assistant_has($t, ['declined', 'decline', 'rejected', 'refused', 'not working', "isn't working", 'is not working',
                                      "doesn't work", 'does not work', "didn't work", 'did not work', 'not opening', "won't open",
                                      "doesn't open", 'does not open', 'not open', 'not loading', "won't load", "doesn't load",
                                      'does not load', 'keeps failing', 'رفض', 'مرفوض', 'مرفوضه', 'ما يشتغل', 'ما اشتغل',
                                      'مو شغال', 'ما يفتح', 'ما فتح', 'ما تفتح', 'ما يحمل', 'ما يطلع', 'معطل', 'عطلان',
                                      // ROUND FIVE: «ما يمشي», «ما يقبل / ما قبل», «ما يمر», «واقف», «تعذر», and a card that
                                      // «ما يمر» — what a Gulf customer says of a payment that will not go through.
                                      'ما يمشي', 'ما مشى', 'ما مشي', 'ما يقبل', 'ما قبل الكرت', 'ما قبل البطاق', 'ما قبل الكي نت', 'ما قبل الفيزا', 'ما قبلت', 'ما تقبل', 'ما يمر', 'ما مر', 'ما تمر',
                                      'واقف', 'واقفه', 'تعذر', 'ما قدرت اكمل', 'ما اقدر اكمل', 'ما يكمل',
                                      'declining', 'gets declined', 'keeps declining', 'not going through', "isn't going through",
                                      'does not go through', "doesn't go through", 'will not go through', "won't go through"]);
}

// WHEN WILL IT BE BACK. A restock question names no garment ("when will you
// restock", "is XL coming back", «متى يتوفر مقاس XL») and found nothing, or the
// size guide. It cannot be answered from here, so it is a person's — with the
// item and the size. NOT when a garment is named: "when will the black leggings
// be back in stock" is shown the leggings, whose cards say what is in stock.
function assistant_restock_question(string $t, array $c): bool
{
    if ($c['type']) return false;
    // "I'll be back tomorrow" is a goodbye, not a restock question.
    if (preg_match("/(?<![a-z])(?:i|we)(?:'ll|'m going to|\\s+will|\\s+shall|\\s+am going to)\\s+(?:be|come)\\s+back/", $t) === 1) return false;
    // "COME BACK" / "BE BACK" MEAN STOCK ONLY NEXT TO STOCK. Bare, they took "the bank page did not come back to your
    // site", "will you come back to me about my complaint" and "the page will not come back" and emailed them to staff
    // as "customer asks when an item is back in stock". A size ("is XL coming back") or a stock word is what makes them one.
    $stockCtx = $c['size'] !== null || assistant_has($t, ['stock', 'available', 'availability', 'size', 'sizes', 'item', 'items',
                                                           'piece', 'pieces', 'product', 'products', 'collection', 'range', 'sold out',
                                                           'out of stock', 'again']);
    if ($stockCtx && assistant_has($t, ['coming back', 'come back', 'be back'])
        && !assistant_has($t, ['back to me', 'back to you', 'back to us', 'back to the site', 'back to your site', 'back to the website'])) {
        return true;
    }
    return assistant_has($t, ['restock*', 'back in stock', 'in stock again',
                              'available again', 'more stock', 'new stock', 'متى يتوفر', 'متى بيتوفر', 'متى تتوفر',
                              'متى يرجع', 'متى ترجع', 'متى تجيبون', 'متى تحصلون', 'تتوفر مره ثانيه', 'يتوفر مره ثانيه',
                              // «متى ينزل المقاس XL» (round three, finding 11): "when does the size come down" is the Gulf way of
                              // asking when a size is back; «ينزل» alone is also "goes on sale", so the size must be named.
                              'متى ينزل المقاس', 'متى بينزل المقاس', 'متى تنزل المقاسات', 'متى ينزل مقاس', 'متى بينزل مقاس',
                              'متى ينزلون المقاس', 'متى ينزل سايز', 'متى يجي المقاس', 'متى يتوفر المقاس'])
        || preg_match('/(?<![a-z])when\s+(?:will|do|does|are|is)\b[^.?!]{0,40}(?<![a-z])(?:available|in stock|back(?!\s+(?:to|at|on)\b))(?![a-z])/', $t) === 1;
}

// The thank-you words, one list: the router tests it, and
// assistant_after_thanks takes the same words out to see what else was asked.
function assistant_thanks_words(): array
{
    // «تسلم» as a WHOLE word only: unanchored it sat inside «تسلمت» (I took delivery), «تسلمنا» (we received) and «تسلمون»
    // (you deliver), and «تسلمت الطلب وفيه مشكلة» and «متى تسلمون الطلب» were answered "you're welcome" with nobody told.
    return ['شكرا', 'مشكور', 'يعطيك العافيه', '^تسلم$', '^تسلمين$', '^تسلمي$', 'ماقصرت', 'الله يعافيك', 'قصرت', 'العافيه', 'ثانكس', 'ثانكيو', 'يسلمك',
            'جزاك الله', 'يجزاك', 'shukran', 'shokran', 'mashkoor', 'thanks', 'thank you', 'thx', 'tnx', 'thnx', 'thanx',
            'appreciate it', 'cheers', 'thank u', 'thanku', 'ty', 'tysm'];
}

// What the message says AFTER the thanks words are taken out — so "do you have
// black leggings, thanks" can be seen to be a question. The same job
// assistant_after_greeting does for a hello.
function assistant_after_thanks(string $t): string
{
    static $res = null;
    if ($res === null) {
        $res = [];
        foreach (assistant_thanks_words() as $raw) {
            [$kind, $p] = assistant_needle($raw);
            if ($kind === 're') $res[] = $p;
            elseif ($kind === 'sub') $res[] = '/' . preg_quote($p, '/') . '/u';
        }
    }
    return trim(preg_replace($res, ' ', $t) ?? $t);
}

// Ordered, and the order is the policy: a message mentioning both an order
// number and delivery is a question about THAT order, so order_status is
// tested before delivery. The catch-all is last and admits ignorance rather
// than guessing.
//
// Returns [intent, topic]. The topic is null except for the kinds of `contact`
// that each get their own sentence and their own email subject — 'money'
// (paid and it went wrong), 'complaint' (a wrong or damaged item),
// 'coupon_problem' (a code that will not apply), 'checkout_problem' (an order
// that cannot be completed), 'site_problem' (the website itself) and 'courier'
// — and the two kinds of `thanks` that are not a thank-you ('bye', 'ack'). They
// are still `contact` and `thanks` to everything that reads the intent — the
// widget, the handoff, the tests that were written before the topic existed.
function assistant_route_base(string $text): array
{
    $t = assistant_normalise($text);

    // CANCELLING IS TESTED BEFORE EVERYTHING, INCLUDING THE ORDER NUMBER.
    // "ألغي طلبي SP1AU702NKHTKDV" carries a track ID, so it used to be read as
    // a tracking question and answered with a status report — the customer
    // asked to stop an order and was told, pleasantly, that it is being
    // prepared. Someone who says "cancel" while quoting the order number is
    // cancelling THAT order, so cancel wins over both branches below.
    //
    // WHAT COUNTS AS CANCELLING is assistant_cancel_rule's to decide: the verb
    // at the START of a word, never inside one («الغي» sits inside «للبالغين»,
    // "for adults"), the conjugations listed, and — round four — a NEGATION
    // before it ("don't cancel", «لا تلغون»), a STATE ("was it cancelled?") and
    // an opt-out or a change of address ("don't send me offers", "don't ship to
    // Hawally") are NOT a cancellation. They used to be, and each was emailed to
    // staff as "customer asked to CANCEL an order".
    $cancel = assistant_cancel_rule($t);
    if ($cancel !== null) {
        // MONEY THAT MOVED OUTRANKS A CANCEL WISH. "I was charged twice, please cancel the duplicate" and «ابي الغي
        // الطلب لأن انخصم مني مرتين» were handed off as a CANCEL: the double charge was never named, and staff acting
        // on the subject could cancel the order the customer wanted and leave the duplicate payment where it was. It
        // is the payment problem, with the cancel wish in the same message for the person to read.
        if ($cancel[0] === 'cancel'
            && ((assistant_money_complaint($t) && assistant_has($t, assistant_money_words())) || assistant_fraud($t))) {
            return ['contact', 'money'];
        }
        return $cancel;
    }

    // MONEY TAKEN WRONGLY IS A PERSON'S JOB (assistant_money_complaint), and it
    // outranks an order number and the returns words: "I was charged twice
    // for SP…, I want a refund" needs somebody to look at the payment, not the
    // status card or the 14-day policy.
    // (An unauthorised charge, fraud or a dispute is the same job: assistant_fraud.)
    if (assistant_money_complaint($t) || assistant_fraud($t)) return ['contact', 'money'];

    // "What does payment pending mean" is asked about an order: its number gets
    // its own stage (assistant_pending_meaning).
    if (assistant_pending_meaning($t)) return ['order_status', null];

    // AN ORDER TO TAKE BACK that has no cancel word in it: "remove my order",
    // "I ordered twice by mistake", «الطلب مكرر». After the money rule, so a
    // double charge is still a payment problem.
    if (assistant_cancel_extra($t, $text)) return ['cancel', null];

    // A PARCEL ALREADY IN HAND that the customer does not want is a RETURN (14 days, free), not a cancellation
    // (assistant_received_regret) — and not the order card either.
    if (assistant_received_regret($t)) return ['returns', null];

    // "I changed my mind", alone: a person's, with no CANCEL subject, because the
    // message names no order (assistant_change_of_mind_alone). And the same sentence with "I don't want it" after
    // it: the customer has said they want something undone and not what, which is a person's to read — never
    // «ما لقيت شي». (About a colour or a size with no order named it is still that product's rule.)
    if (assistant_change_of_mind_alone($t)) return ['contact', null];

    // LEAVING THE LIST, OR ASKING WHAT THE SHOP HOLDS. "unsubscribe me", "stop emailing me", "delete my
    // account", "what data do you keep" were searched, found nothing and logged as a gap that emails
    // nobody — while the Privacy page tells customers to ask the shop, and the shop does message them.
    // After the cancel rules, so "delete my order" is still a cancellation.
    if (assistant_privacy_request($t)) return ['contact', 'privacy_request'];

    // The courier asked for more, kept the change, never came, was rude
    // (assistant_courier_problem) — before delivery, which «المندوب» names.
    $courier = assistant_courier_problem($t);
    if ($courier !== null) return ['contact', $courier];

    // A PERSON, ASKED FOR BY NAME — before every topic rule. "I want to talk to a
    // human about my order" is not a request for the order number, and "speak to
    // a manager about my return" is not a request for the returns policy.
    if (assistant_person_request($t)) return ['contact', null];

    // OPENING HOURS: an online shop with no door (assistant_hours_question). Before the complaint words, which read
    // «مفتوح» ("opened") as a box that arrived opened, and before the greeting rule, so "hi what time do you close" is
    // answered rather than welcomed.
    if (assistant_hours_question($t)) return ['location', null];

    // AN INVOICE, ASKED FOR. "I need an invoice" / «احتاج فاتورة» fell through to the search and was told «ما لقيت شي»,
    // although the shop has one: /invoice/<order number>, linked from the tracking page. A problem WITH an invoice (wrong
    // total, a charge it shows, one that never came) is a person's job: it is handed off, never answered with the link.
    if (assistant_has($t, ['invoice', 'invoices', 'فاتوره', 'الفاتوره', 'فاتورتي', 'فاتورتنا', 'فواتير'])) {
        return assistant_has($t, ['wrong', 'incorrect', 'error', 'mistake', 'missing', 'twice', 'charged', 'overcharg*', 'not ', "n't",
                                  'غلط', 'خطا', 'ناقص', 'مرتين', 'انخصم', 'ما ', 'مو '])
            ? ['contact', null] : ['invoice', null];
    }

    // A CODE THAT WILL NOT APPLY. «الكود ما اشتغل» and "my promo code is not
    // working" were told "if you have one, enter it at checkout" — which they
    // had just done — and the coupon line never reaches a person.
    // …AND A DISCOUNT THAT DID NOT LAND, WITH NO WORD "CODE" IN IT (round three, finding 20): "the discount did not apply",
    // "my 10% discount didn't apply at checkout", «الخصم ما اشتغل», «ما نزل الخصم», «العرض ما اشتغل». They were answered with
    // the sale shelf - "Nothing is marked down right now" - to a customer who had just been charged full price, and nobody
    // was told. A discount or promo word WITH a failure phrase is the same coupon_problem; a plain "what is on sale" has no
    // failure phrase and stays a shelf, and a hypothetical ("what if the discount does not apply") is a question.
    if (assistant_has($t, ['discount*', 'promo', 'promos', 'promotion*', '^الخصم$', '^خصم$', '^والخصم$', '^العرض$', '^عرض$', 'تخفيض'])
        && !assistant_has($t, ['if', 'what if', 'in case', 'what happens', '^اذا$', '^لو$', 'في حال'])
        && assistant_has($t, ['not working', "isn't working", 'is not working', 'not work', "doesn't work", 'does not work',
                              "didn't work", 'did not work', "won't work", 'not apply', "doesn't apply", 'does not apply',
                              "didn't apply", 'did not apply', 'not applied', "wasn't applied", 'was not applied',
                              'not applying', "isn't applying", 'not get the', "didn't get the", 'did not get the',
                              "didn't receive the", 'did not receive the', 'not taken off', 'not deducted', 'not showing',
                              'not valid', 'expired', 'invalid',
                              'ما اشتغل', 'ما يشتغل', 'مو شغال', 'ما زبط', 'ما يزبط', 'ما نزل', 'ما ينزل', 'ما انحسب', 'ما يتحسب',
                              'ما انطبق', 'ما ينطبق', 'ما طلع', 'ما ظهر', 'ما اخذت', 'ما انحط', 'ما ضبط'])) {
        return ['contact', 'coupon_problem'];
    }
    if (assistant_has($t, ['code', 'codes', 'coupon*', 'voucher*', 'promocode', 'كود', 'الكود', 'كوبون', 'قسيمه'])
        && assistant_has($t, ['not working', 'isn\'t working', 'is not working', 'not work', "doesn't work",
                              'does not work', "didn't work", 'did not work', "won't work", 'wont work', 'invalid',
                              'expired', 'not valid', 'not accepted', 'rejected', 'not apply', "doesn't apply",
                              'not applying', 'not applied', "won't apply", "isn't applying",
                              'error', 'ما اشتغل', 'ما يشتغل', 'مو شغال', 'ما زبط', 'ما ضبط', 'ما يزبط', 'ما ينفع',
                              'منتهي', 'غلط', 'ما انقبل', 'ما ينقبل', 'مرفوض', 'خطا', 'ما طلع لي خصم', 'ما نزل الخصم',
                              'ما ينزل الخصم', 'ما خصم'])) {
        return ['contact', 'coupon_problem'];
    }

    // A PAYMENT THAT WILL NOT GO THROUGH — "my card was declined", "I can't pay",
    // "knet not working", «كي نت ما يفتح». Answered with the list of payment
    // methods before, to someone who had just tried them.
    if (assistant_payment_trouble($t)) return ['contact', 'checkout_problem'];

    // CHANGING AN ORDER — the address (said with «غلط», "the address is wrong",
    // so it is settled here, before the complaint words below read that «غلط» as
    // a wrong ITEM), the phone number, the size, the colour, where it goes, when.
    // A person's job; assistant_order_change has the words.
    if (assistant_order_change($t, $text)) return ['contact', 'order_change'];

    // A REFUND BEING WAITED FOR, and a parcel that never came. Before the
    // returns words and the order number: «وين فلوسي», "where is my refund" and
    // "SP… never arrived, I want my money back" are not the returns policy and
    // not a status look-up. The refund first — «لم أستلم المبلغ المسترد» says
    // "did not receive", and it is the money that did not come.
    if (assistant_refund_status($t, $text)) return ['contact', 'refund'];
    if (assistant_no_number($t)) return ['contact', 'no_number'];
    if (assistant_receipt_dispute($t)) return ['contact', 'not_received'];
    // A LATE ORDER WITH A MONEY WISH, AND AN ORDER THE CUSTOMER CANCELLED THAT CAME ANYWAY (round three, finding 10). "my order is
    // late and I want my money back" matched the returns words («money back») and was told the 14-day policy "free within 14 days
    // of delivery" for a parcel that has not been delivered; "I cancelled my order but the courier came" matched «cancelled» (a
    // state) and then «courier» (a delivery word) and was told the 24-hour timetable. Neither is a policy question: a parcel the
    // customer is waiting for and wants refunded, and a do-not-ship that was not honoured, are a person's. A hypothetical or a
    // "can I" stays the policy question.
    $askingPolicy = assistant_has($t, ['if', 'what if', 'in case', 'what happens', 'policy', 'can i', 'could i', 'will i', 'do i get',
                                       'am i', 'how do', 'how can', 'how long', '^اذا$', '^لو$', 'في حال', 'سياسه', 'هل']);
    $lateAndRefund = (assistant_is_late_talk($t) || assistant_has($t, ['is late', 'was late', 'running late', 'very late', 'too late',
                                                                       'late order', 'is delayed', 'been delayed']))
        && assistant_has($t, ['money back', 'refund*', 'my money', 'فلوسي', 'استرداد', 'ارجاع المبلغ', 'استرجاع المبلغ']);
    if ($lateAndRefund && !$askingPolicy) return ['contact', 'not_received'];
    if (preg_match('/(?<![a-z])(?:i|we)(?:\s+(?:have|had|already|did|just|also))*\s+cancel(?:l)?ed\s+(?:\w+\s+){0,3}(?:order|purchase|it|them)?[^.?!]{0,30}(?<![a-z])(?:but|yet|and|still|however)(?![a-z])[^.?!]{0,40}(?<![a-z])(?:came|arrived|delivered|deliver|sent|send|shipped|ship|brought|bring|showed|coming|dispatched|turned\s+up|is\s+here)(?![a-z])/', $t) === 1
        && !$askingPolicy) {
        return ['contact', null];
    }

    // What the message names as a product — read by the complaint, payment and
    // size rules below.
    $c = assistant_query($text);

    // AN ORDER THAT CANNOT BE COMPLETED. The checkout line ("complete your
    // order from your bag") was said to "checkout not working", «ما اقدر اكمل
    // الطلب» and "I cannot place the order, it gives an error" — the one step
    // that had just failed, with no number and nobody told. A checkout word
    // with a problem word is a person's job; so is ordering on WhatsApp, and a
    // size that is not there when the customer tries to buy, which the same
    // WhatsApp message solves. Before the complaint words, which read "the size
    // is missing" in "I want to place the order" as a missing ITEM.
    $checkoutWords = ['كمل الطلب', 'كمل طلبي', 'اكمل الطلب', 'اكمل طلبي', 'نكمل الطلب', 'اتمام الطلب', 'اتمم الطلب',
                      'اتمام الشراء', 'اكمل الشراء', '^اطلب$', 'اسوي طلب', 'checkout', 'check out', 'complete my order',
                      'complete the order', 'complete my purchase', 'complete the purchase', 'finish my order',
                      'place my order', 'place the order', 'place an order', 'place order', 'order on whatsapp',
                      'order through whatsapp', 'order by whatsapp', 'order via whatsapp'];
    $checkoutBad = ['not working', "isn't working", 'is not working', "doesn't work", 'does not work', 'error', 'fail*',
                    'stuck', 'crash*', "can't", 'cant', 'cannot', 'can not', "won't", 'unable', 'problem', 'issue',
                    'keeps', 'bug', 'freez*', 'loading', 'missing', 'not available', 'out of stock', 'sold out',
                    'whatsapp', 'ما اقدر', 'ما قدرت', 'ما يمديني', 'ما يمدي', 'ما يخليني', 'ما خلاني', '^خطا',
                    'ايرور', 'ما يشتغل', 'مو شغال', 'ما اشتغل', 'يعلق', '^علق', 'ما يفتح', 'مشكله', 'فشل',
                    'ما يرضي', 'مو موجود', 'مب موجود', 'غير موجود', 'مو متوفر', 'غير متوفر', 'عطلان', 'خربان', 'واتس'];
    // "Order failed" / «ما انعمل الطلب» with no money word is the same thing
    // (with one, it was a money complaint above).
    if ((assistant_has($t, $checkoutWords) && assistant_has($t, $checkoutBad)
         && !assistant_has($t, ["can't wait", 'cant wait', 'cannot wait']))
        || assistant_has($t, ["can't order", 'cant order', 'cannot order', 'unable to order', "can't place",
                              'cannot place', 'unable to place', "can't complete", 'cannot complete',
                              "won't let me order", "won't let me check", 'ما اقدر اطلب', 'ما قدرت اطلب',
                              'ما يمديني اطلب', 'order failed', 'order did not go through', "order didn't go through",
                              'الطلب فشل', 'فشل الطلب', 'ما انعمل الطلب', 'الطلب ما انعمل', 'ما تم الطلب', 'الطلب ما تم',
                              'الطلب ما يكمل', 'ما يكمل الطلب', 'الطلب ما يكتمل', 'ما يكتمل الطلب', 'ما اكتمل الطلب', 'الطلب ما اكتمل'])) {
        return ['contact', 'checkout_problem'];
    }

    // A WRONG OR DAMAGED ITEM IS A PERSON'S JOB TOO. "wrong item delivered" got
    // the 24-hour delivery line, «وصلني مقاس غلط» the size guide, and «القطعة
    // فيها عيب» «ما لقيت شي» — which n8n only logs. Tested before the order
    // number, delivery, sizes and returns, all of which those sentences touch.
    //
    // Not a hypothetical ("if it arrives damaged can I return it?", «اذا طلع
    // فيه عيب» — that is the returns question), and not the customer's own
    // slip ("I ordered the wrong size", «طلبت مقاس غلط» — that is an exchange).
    // A question about the POLICY ("how do you deal with damaged items") is
    // not a complaint about an order either.
    //
    // ONLY ABOUT SOMETHING THAT ARRIVED. The complaint line asks for the order
    // number and a photo, and staff get "WRONG OR DAMAGED ITEM received" — so
    // "the website is broken", "the photos are missing", "size M is missing"
    // and «المقاسات ناقصة؟» were all asked for a photo of a parcel that never
    // existed. The phrases that can only describe an item stand alone; the
    // rest («ناقص», "broken", "missing", «غلط»…) need something that arrived
    // beside them — a delivery word, the order, the piece — or, for physical
    // damage, the garment itself. "stain resistant", "do you cover damage" and
    // «انا غلطان» ("my bad") are not complaints at all.
    $hypothetical = assistant_has($t, ['if', 'what if', 'in case', 'how do you', 'what happens', 'policy',
                                       'what do you do', '^اذا$', '^لو$', '^لنفرض', 'في حال', 'سياسه']);
    // A WORRY BEFORE BUYING is not a complaint about something delivered: "how do I avoid ordering the wrong size", "I
    // am worried about getting the wrong size", "I always get the wrong size online", "make sure it doesn't arrive
    // damaged", "afraid the colour is different from the picture". They are the "do you have my size" family. Only
    // while nothing is said to have arrived (got / received / came / arrived / delivered / sent me).
    $worry = assistant_has($t, ['avoid', 'worried', 'worry', 'afraid', 'scared', 'nervous', 'concerned', 'anxious', "don't want",
                                'dont want', 'do not want', "i don't want", 'always get', 'always order', 'always buy', 'make sure',
                                'be sure', 'before ordering', 'before i order', 'before buying', 'before i buy', 'to avoid', 'prevent',
                                'ensure', 'خايف', 'خايفه', 'اخاف', 'ابي اتاكد', 'قبل اطلب', 'قبل ما اطلب', 'اتجنب'])
        && !assistant_has($t, ['arrived', 'received', 'got', 'came', 'delivered', 'sent me', 'وصلني', 'وصلت', 'استلمت', 'جاني', 'جاتني']);
    $ownSlip = assistant_has($t, ['i ordered the wrong', 'i chose the wrong', 'i picked the wrong', 'i bought the wrong',
                                  'ordered the wrong', 'my mistake', 'طلبت مقاس غلط', 'اخترت مقاس غلط', 'طلبت غلط',
                                  'اخترت غلط', 'غلطتي', 'طلبت لون غلط']);
    $notComplaint = assistant_has($t, ['do you cover', 'resistant', 'stainproof', 'waterproof', '^غلطان', '^غلطانه']);
    $itemOnly = ['wrong item', 'wrong order', 'wrong product', 'wrong size', 'wrong colour', 'wrong color', 'wrong one',
                 'wrong thing', 'not what i ordered', 'damaged', 'defect*', 'faulty', 'torn', 'ripped', 'stained',
                 'a stain', 'stain on', 'stains on', 'hole in', 'holes in', 'has a hole', 'have a hole', 'has holes',
                 'have holes', 'arrived dirty', 'came dirty', 'is dirty', 'are dirty', 'was dirty', 'smells',
                 'smell bad', 'bad smell', 'arrived used', 'looks used', 'already used', 'been used', 'worn already',
                 'already worn', 'been worn', 'second hand', 'not as pictured', 'not like the picture',
                 'not like the photo', 'different from the picture', 'different from the photo', 'not as shown',
                 'not as described', 'colour is different', 'color is different', 'is fake', 'are fake', 'a fake',
                 'looks fake', 'not original', 'counterfeit', 'something wrong with my order',
                 'something wrong with the item', 'different from what i ordered', 'different to what i ordered',
                 'different than what i ordered', 'not the same as what i ordered', 'differs from what i ordered', 'ملبوس من قبل', 'مو نفس الصوره', 'مب نفس الصوره', 'غير عن الصوره',
                 'مو مثل الصوره', 'مب مثل الصوره', 'يختلف عن الصوره', 'مختلف عن الصوره', 'غير الصوره', 'معيوب',
                 'مشقوق', '^انشق', 'مكسور', '^انكسر', 'تالف', 'ممزق', 'موب اللي طلبت', 'مو اللي طلبت',
                 'مب اللي طلبت', 'غير اللي طلبت', 'ما طلبته', 'فيه عيب', 'فيها عيب', 'لون غلط', 'مقاس غلط',
                 // ROUND FOUR: the same complaint in other words. MSA «خاطئ/خاطئة»
                 // ("wrong") was nowhere; «مختلفا عما طلبت» ("different from what I
                 // ordered"), «لا يطابق الصورة», «متضررة» ("damaged"); and faults
                 // that are not a wrong item but a bad one — a colour that faded,
                 // stitching that came apart, a fabric you can see through.
                 '^خاطي', 'عما طلبت', 'عما طلبته', 'عما اطلب', 'مختلف عن طلبي', 'مختلف عن اللي', 'لا يطابق', 'ما يطابق',
                 'لا تطابق', 'ما تطابق', 'غير مطابق', '^متضرر', 'color faded', 'colour faded', 'faded after', 'has faded',
                 'have faded', 'started fading', 'is fading', 'came apart', 'fell apart', 'coming apart', 'stitching came',
                 'stitching is', 'stitching has', 'stitching was', 'stitching fell', 'stitches came', 'stitches are',
                 'loose stitching', 'loose thread', 'loose threads', 'threads coming', 'are see through', 'is see through',
                 'are seethrough', 'is seethrough', 'are see-through', 'is see-through', 'became see through',
                 'become see through', 'went see through', 'turned see through', 'got see through', 'poor quality', 'bad quality', 'low quality', 'cheap quality',
                 'shrunk', 'shrank', 'peeling', 'pilling'];
    // Not a bare "used" or "worn": "what is this item used for", "can I return
    // worn items?" are questions; "arrived used", "already worn" are above.
    $needsArrival = ['broken', 'missing', 'stain', 'hole', 'holes', 'dirty', 'is wrong', 'was wrong',
                     'are wrong', 'damage', '^غلط', 'خربان', '^خرب', '^عيب', 'ناقص', 'مستعمل', 'ملبوس', '^وسخ', '^وصخ',
                     'ريحه', 'ريحته', 'مقلد', 'تقليد', 'مو اصلي', 'مب اصلي',
                     // "I ordered M but got L" / "received L instead of M": only about
                     // something that ARRIVED ("leggings instead of shorts" is a search).
                     'instead of', 'different colour', 'different color', 'different size', 'different one',
                     'different item', 'different product', 'different thing', 'not what i asked', 'not what i wanted',
                     'not the one i ordered', 'not the size', 'not the colour', 'not the color', '^خطا',
                     // ROUND FIVE: a box that was empty or had been opened, an order that is incomplete, and the Gulf «لون ثاني /
                     // مقاس ثاني» ("a different colour / size") and «قطعة وحدة بس» ("one piece only").
                     'empty', 'was opened', 'been opened', 'arrived opened', 'came opened', 'opened already', 'incomplete',
                     'not complete', 'not all of', 'لون ثاني', 'مقاس ثاني', 'لون مختلف', 'مقاس مختلف', 'لون غير', 'مقاس غير',
                     'وحده بس', 'واحده بس', 'ناقصني', 'ناقصه', 'مفتوح', 'مفتوحه', 'فاضي', 'فاضيه'];
    // A PART of the garment that is broken: "the zipper is broken", «الزبر خربان».
    // A question about the part ("does the zipper work", "a jacket with a zipper")
    // has no fault word and is not a complaint.
    $partFault = assistant_has($t, ['zipper', 'zip', 'zips', 'drawstring', 'velcro', 'elastic', 'waistband', 'seam', 'seams',
                                    'strap', 'straps', 'زبر', 'الزبر', 'سوسته', 'السوسته', 'زيب', 'الزيب',
                                    'سحاب'])
        && assistant_has($t, ['broken', 'stuck', 'jammed', 'not working', "doesn't work", 'does not work', 'came off', 'fell off',
                              'ripped', 'torn', 'snapped', 'split', 'خربان', '^خرب', 'مكسور', 'معطل', 'ما يشتغل', 'ما يسكر',
                              'ما يقفل', 'طاح', 'طايح', 'انقطع', 'تقطع', 'مقطوع', 'عالق']);
    // "I ordered M but got L": what was asked for, "but", what came.
    $mismatch = preg_match('/(?<![a-z])(?:ordered|asked for|wanted|chose|picked)(?![a-z])\s+(?:a\s+|an\s+|the\s+)?(?:size\s+)?\S+[^.?!]{0,40}(?<![a-z])but(?![a-z])\s+(?:i\s+|they\s+|you\s+)?(?:got|received|was sent|sent me|came|arrived|get|receive)(?![a-z])/', $t) === 1;
    $physical = ['broken', 'stain', 'hole', 'holes', 'dirty', 'torn', 'خربان', '^خرب', '^عيب', 'ناقص', 'مستعمل',
                 '^وسخ', '^وصخ', 'ريحه', 'ريحته'];
    $arrivedVerb = assistant_has($t, ['arrived', 'arrive', 'received', 'got', 'came', 'delivered', 'sent me', 'you sent',
                                      'وصل', 'وصلني', 'وصلت', 'وصلتني', 'استلمت', 'جاني', 'جاتني']);
    $arrived = $arrivedVerb || assistant_has($t, ['item', 'items', 'piece', 'parcel', 'package', 'box', 'my order', 'the order',
                                                  'in my order', 'القطعه', 'قطعه', 'الطلب', 'طلبي', 'الطلبيه', 'الشحنه',
                                                  'الكرتون']);
    // A QUESTION about the garment ("do the leggings have a hole for the
    // phone?", "is any item missing from the set?", «هل القطعة مستعملة؟») is
    // not a complaint unless something is said to have ARRIVED.
    $asking = preg_match('/^(?:do|does|is|are|can|could|will|would|should|هل)\s/u', $t) === 1;
    // ROUND FIVE: a parcel that came short, empty, opened or in the wrong colour or size, said the Gulf way («جاني لون
    // ثاني», «وصلني قطعة وحدة بس»). They need something that ARRIVED beside them, like every needsArrival word.
    $short = preg_match('/(?<![a-z])(?:only|just)\s+(?:one|1|two|2)\s+(?:\w+\s+){0,4}(?:arrived|came|received|delivered|was\s+sent|were\s+sent)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:received|got|arrived|came)\s+(?:\w+\s+){0,3}only\s+(?:one|1|two|2)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:missing|short|not\s+all)\s+(?:\w+\s+){0,2}(?:items?|pieces?)(?![a-z])/', $t) === 1 && $arrivedVerb;
    // "I received the order and there is a problem" («تسلمت الطلب وفيه مشكلة»): something arrived and is wrong, whatever
    // the problem is - a person reads it. Only the PAST ("received", «استلمت», «تسلمت»), not "when will it arrive …".
    $gotWithProblem = !$asking && assistant_received($t)
        && assistant_has($t, ['problem', 'problems', 'issue', 'issues', 'مشكله', 'مشاكل', 'مشكلتي']);
    if (!$hypothetical && !$worry && !$ownSlip && !$notComplaint && (!$asking || $arrivedVerb)
        && ($gotWithProblem || assistant_has($t, $itemOnly) || $partFault || $mismatch || $short
            || (assistant_has($t, $needsArrival) && ($arrived || ($c['type'] && assistant_has($t, $physical)))))) {
        return ['contact', 'complaint'];
    }
    // ANGER, OR PLAIN DISSATISFACTION: "I am not satisfied", "this is unacceptable", "you are useless", «خدمتكم سيئة»,
    // «مو راضي», «نصابين», "is this a scam". No product, no order, no question the shop can answer — a customer who is
    // unhappy and is told to try another word for the item, or the size guide. A person, with the complaint line. Not
    // a hypothetical ("what if I am not satisfied", the satisfaction guarantee is a policy question).
    if (!$hypothetical && assistant_has($t, ['not satisfied', 'unsatisfied', 'dissatisfied', 'not happy with', 'unacceptable', 'useless',
                                             'disappointed', 'disappointing', 'ridiculous', 'fed up', 'terrible service', 'awful service',
                                             'horrible service', 'bad service', 'worst service', 'poor service', 'pathetic', 'scam',
                                             // 2026-12-27: the same complaint said the other way round ("your service is terrible") was
                                             // searched as a product and answered "I could not find anything".
                                             'service is terrible', 'service is awful', 'service is horrible', 'service is bad',
                                             'service is poor', 'service is the worst', 'service was terrible', 'service was awful',
                                             'service was horrible', 'service was bad', 'service was poor', 'terrible experience',
                                             'awful experience', 'horrible experience', 'bad experience', 'worst experience',
                                             'scammers', 'rip off', 'ripoff', 'rip-off',
                                             'خدمتكم سيئه', 'خدمتكم زفت', 'خدمتكم ضعيفه', 'خدمه سيئه', 'خدمه زفت', 'خدمه ضعيفه', 'مو راضي',
                                             'مب راضي', 'غير راضي', 'ما رضيت', 'نصابين', 'نصاب', 'احتيال', 'حرامي', 'حراميه', 'زباله',
                                             'مخيبين', 'خيبتوا ظني', 'خيبه امل'])) {
        return ['contact', 'complaint'];
    }
    // A GARMENT THAT CAME AND DOES NOT FIT: "the jacket I received is too small"
    // was a search for jackets "in stock in that size". It is an exchange, and the
    // returns policy says how.
    if ($arrivedVerb && !$asking && !$hypothetical
        && assistant_has($t, ['too small', 'too big', 'too large', 'too tight', 'too loose', "doesn't fit", 'does not fit',
                              "didn't fit", 'did not fit', 'not fit', 'صغير علي', 'كبير علي', 'صغيره علي', 'كبيره علي',
                              'ما يناسب', 'ما ركب', 'ضيق علي', 'واسع علي',
                              // ROUND FIVE: «استلمت الجاكيت وهو صغير» — the size word with no «علي» after it.
                              '^صغير', '^كبير', '^ضيق', '^واسع', 'وهو صغير', 'وهو كبير', 'وهي صغيره', 'وهي كبيره', 'وهو ضيق', 'وهو واسع',
                              'طلع صغير', 'طلع كبير', 'طلعت صغيره', 'طلعت كبيره'])) {
        return ['returns', null];
    }

    // THE WEBSITE ITSELF. A page, a link, the app, a button, the log-in, the
    // photos — with something wrong with it — is a person's job, with its own
    // sentence (a screenshot helps, an order number may not exist). "I can't
    // find the leggings on the site" names a garment: that is a search.
    $site = assistant_has($t, ['website', 'site', 'page', 'link', 'app', 'button', 'login', 'log in', 'sign in',
                               'password', 'photo', 'photos', 'picture', 'pictures', 'image', 'images', 'add to bag',
                               'add to cart', 'الموقع', 'الصفحه', 'الرابط', 'اللينك', 'التطبيق', 'الابلكيشن', 'الزر',
                               'الزرار', 'تسجيل الدخول', 'كلمه السر', 'كلمه المرور', 'حسابي', 'الصور', 'السله']);
    if ($site && !($c['type'] && assistant_has($t, ["can't find", 'cannot find', 'ما لقيت', 'مو لاقي']))
        && assistant_has($t, ['broken', 'not working', "isn't working", 'is not working', "doesn't work",
                              'does not work', 'not loading', "won't load", 'not opening', "won't open", 'down',
                              'error', 'crash*', 'stuck', 'freez*', 'bug', 'glitch', 'missing', 'blank', "can't",
                              'cant', 'cannot', 'can not', 'unable', 'problem', 'issue', 'something wrong', 'keeps',
                              'خربان', '^خرب', 'ما يشتغل', 'مو شغال', 'ما يفتح', 'ما تفتح', 'ما فتح', 'يعلق', '^علق',
                              '^خطا', 'ايرور', 'مشكله', 'ما يحمل', 'ما تحمل', 'ما يطلع', 'ما تطلع', 'فشل', 'ما اقدر',
                              'ما قدرت', 'ما يمديني', 'ما يخليني', 'عطلان', 'واقف'])) {
        return ['contact', 'site_problem'];
    }

    // GOOD NEWS ABOUT AN ORDER needs no person and no timetable (round three, finding 9): "my order arrived thank you so much" was
    // the 24-hour delivery line (by "arrived") and "the order arrived, thanks!" «send me your order number» (by "my order"),
    // while the Arabic «وصل الطلب وكل شي تمام» worked only because the Arabic words are in no list. The parcel is in hand
    // (assistant_received), the customer is pleased or thankful, nothing is wrong, and nothing is asked.
    $newsQuestion = preg_match('/^(?:has|have|did|does|is|are|was|were|will|when|where|how|what|why|can|could|would|should|هل|متى|وين|كيف|ليش)(?![\p{L}\p{N}])/u', $t) === 1
        || preg_match('/[?؟]/u', $text) === 1;
    if (!$newsQuestion && assistant_received($t)
        && (assistant_has($t, assistant_thanks_words()) || assistant_has($t, ['perfect', 'great', 'excellent', 'amazing', 'awesome', 'love', 'loved',
                                                                              'happy', 'fantastic', 'wonderful', 'good', 'nice', 'beautiful',
                                                                              'ممتاز', 'رائع', 'تمام', 'حلو', 'الحمدلله', 'الحمد لله', 'يجنن',
                                                                              'جميل', 'روعه', 'كل شي زين', 'زين']))
        && !assistant_has($t, ['but', 'however', 'though', 'although', 'problem*', 'issue*', 'wrong', 'damage*', 'broken', 'missing', 'late',
                               'delay*', 'not', 'no', 'never', 'without', 'torn', 'stain*', 'dirty', 'small', 'big', 'tight', 'loose',
                               'return*', 'refund*', 'exchange*', 'complain*', 'bad', 'poor', 'disappoint*', 'instead',
                               '^لكن$', '^بس$', 'مشكله', 'مشاكل', 'غلط', 'خربان', 'ناقص', 'تاخر', '^مو$', '^ما$', '^مب$', '^لا$', 'ارجاع', 'استبدال',
                               'صغير', 'كبير', 'ضيق', 'واسع', 'عيب', 'معيوب', 'تالف', 'سيء', 'زباله', 'استرجاع'])
        && preg_match('/n\'t/', $t) !== 1) {
        return ['thanks', assistant_has($t, assistant_thanks_words()) ? null : 'ack'];
    }

    // Goodbye, and "I will get back to you" — before the returns words, which
    // «ارجع لكم بعدين» would otherwise hit.
    if (assistant_is_goodbye($t)) return ['thanks', 'bye'];

    // DAMAGE, ASKED ABOUT IN ADVANCE: "if it arrives damaged", "how do you deal
    // with damaged items", "do you cover damage in delivery". The returns
    // policy is the answer, not «ما لقيت شي» and not the delivery timetable.
    if (assistant_has($t, ['damage', 'damaged', 'defect*', 'faulty', 'broken', 'عيب', 'تالف', 'خربان', 'معيوب'])
        && ($hypothetical || assistant_has($t, ['do you cover', 'cover damage', 'guarantee', 'warranty', 'ضمان', 'كفاله',
                                                'how do you deal']))) {
        return ['returns', null];
    }

    // "Back to the home page" is navigation, not a return.
    $navBack = assistant_has($t, ['ارجع للصفحه', 'ارجع للرئيسيه', 'ارجع للقائمه', 'ارجع للموقع', 'back to the home page',
                                  'back to the homepage', 'back to home']);

    // SENDING SOMETHING BACK IS NOT A TRACKING QUESTION, for the same reason
    // cancelling is not: "I want to return my order" and «ابي ارجع طلبي» name
    // the order, so they were answered "send me your order number" and the
    // 14-day free return was never mentioned. Only the unambiguous words are
    // tested here; «رجعت» also means "I came back", so it waits until after
    // the order and delivery questions below.
    //
    // «بدّل لي المقاس» as a whole word, never a substring: «بدلة رياضية» is a
    // tracksuit. "I want my money back" and «ابي فلوسي ترجع» are refunds.
    // ("returning customer" is a shopper who has bought before, not a return.)
    $tRet = preg_replace('/returning\s+(?:customers?|clients?|shoppers?|buyers?|visitors?|members?|users?)/', ' ', $t) ?? $t;
    if (!$navBack && assistant_has($tRet, ['ارجاع', 'ارجع', 'استرجاع', 'استرجع', 'استبدال', 'استبدل', 'ابدل', 'تبديل',
                           // ROUND SIX: English written in Arabic script, how Kuwait says it — «ريتيرن», «ريفند»,
                           // «ايكسشينج», «اكسشنج». «ابي ريتيرن» was «ما لقيت شي».
                           'ريتيرن', 'رتيرن', 'ريفند', 'رفند', 'ايكسشينج', 'اكسشينج', 'ايكسشنج', 'اكسشنج', 'ايكس تشينج', 'اكستشينج',
                           // «شنو اللي يصير اذا ما عجبني» («what happens if I don't like it») is a return question.
                           'ما عجبني', 'ما يعجبني', 'مو عاجبني', 'ما ناسبني',
                           '^بدل$', '^بدلي$', '^بدلو', '^نبدل', '^تبدل', 'استرد',
                           'مرتجع', 'استرداد', 'اغير المقاس', 'تغيير المقاس', 'اغير اللون', 'تغيير اللون',
                           'طلبت مقاس غلط', 'اخترت مقاس غلط', 'طلبت غلط', 'اخترت غلط', 'arja3', 'retrun',
                           'فلوسي ترجع', 'ابي فلوسي', 'ترجعون فلوسي', 'ترجعولي فلوسي',
                           'return', 'returned', 'returning', 'returnable', 'returnables', 'refund*', 'exchange*', 'send back', 'send it back', 'send them back',
                           'swap', 'ordered the wrong', 'chose the wrong', 'picked the wrong', 'bought the wrong',
                           'money back'])) {
        return ['returns', null];
    }
    if ($navBack) return ['search', null];

    // "SP" on its own is somebody about to paste an order number. It used to
    // be a product search, and "sp" is inside "Sports", so they were shown a
    // sports bra.
    if (preg_match('/^\s*sp[\W_]*$/iu', $t)) return ['order_status', null];

    // AN ORDER NUMBER IS THE QUESTION, whatever words surround it. Someone who
    // pastes SP1AU702NKHTKDV and nothing else is asking about that order.
    if (assistant_find_track($text) !== null) return ['order_status', null];

    // "TAKE ME TO CHECKOUT", AND "HOW DO I ORDER". The recommend line used to
    // promise "I will take you through checkout", and «كمل الطلب» / "ok take me
    // to checkout" were then answered «ما لقيت شي» and handed to staff as
    // failed searches; "how do I place an order" and «كيف اطلب» still were.
    // Not a bare "check out": "check out the define jacket" is a look, not a
    // purchase. And not when the message is really about paying, a code or the
    // fee AT checkout — those have their own answers below. A how-to-order
    // that names the garment is shown the garment (search), with its Add button.
    if ((assistant_has($t, ['كمل الطلب', 'كمل طلبي', 'اكمل الطلب', 'نكمل الطلب', 'اتمام الطلب', 'اتمم الطلب',
                            'checkout', 'proceed to checkout', 'take me to checkout', 'go to checkout',
                            'how do i check out', 'how to check out', 'ready to check out', 'check out now',
                            'complete my order', 'complete the order', 'finish my order', 'place my order',
                            'place the order'])
         || preg_match('/^(?:اي |ok |okay )?(?:نكمل|كمل|اكمل|check out)[\s\p{P}]*$/u', $t)
         // 2026-12-27: "I want to order", said and nothing else, was searched as a product and answered "I could not find anything".
         || preg_match('/^(?:i (?:want|wanna|need|would like) to|i\'d like to|id like to|can i|how can i|i want) (?:order|buy|place an order|make an order)(?: (?:from (?:you|here|sporta|the site|the website|your site|your website)|online|now|something))?[\s\p{P}]*$/u', $t) === 1
         || (!$c['type'] && assistant_has($t, ['how do i order', 'how do i place', 'how to order', 'how to place',
                                               'how can i order', 'how can i place', 'how do i buy', 'how to buy',
                                               'how can i buy', 'how do you order', 'كيف اطلب', 'كيف اسوي طلب',
                                               'كيف اشتري', 'شلون اطلب', 'شلون اشتري', 'شلون اسوي طلب',
                                               'طريقه الطلب', 'كيف الطلب'])))
        && !assistant_has($t, ['pay', 'paying', 'payment', 'knet', 'cash', 'visa', 'card', 'code', 'coupon*', 'discount*',
                               'deliver*', 'fee', 'charge*', 'deduct*', 'debit*', 'money', 'دفع', 'ادفع', 'كي نت', 'كاش', 'بطاق', 'كود',
                               'كوبون', 'خصم', 'توصيل', 'رسوم', 'المبلغ', 'الفلوس'])) {
        return ['checkout', null];
    }

    // CHANGING AN ORDER is a person's job: "can I add another item to my
    // order", «ابي اعدل الطلب» named the order and were asked for its number.
    // And "I have a problem", said and nothing else, is somebody who wants one.
    // "I HAVE A PROBLEM" BEHIND A HELLO (round three, finding 8): "hi, I have a problem", «هلا عندي مشكلة», «السلام عليكم فيه
    // مشكلة» got the Welcome line and nobody was told, while the same words without the hello reached a person. The greeting is
    // taken off first and what is left is read by the same pattern.
    $problemOnly = '/^(?:i have|i\'ve got|i got|there is|there\'s|we have|got)\s+(?:a\s+|an\s+)?(?:small\s+|big\s+)?(?:problem|issue)(?:\s+with\s+(?:my|the)\s+order)?[\s\p{P}]*$|^(?:(?:انا\s+)?عندي|في|فيه)\s+مشكله(?:\s+(?:في|ب|بال)\s*(?:الطلب|طلبي))?[\s\p{P}]*$|^مشكله[\s\p{P}]*$|^(?:a\s+)?problem[\s\p{P}]*$|^(?:there\s+)?(?:is|was)\s+(?:a\s+|an\s+)(?:small\s+|big\s+)?(?:problem|issue)[\s\p{P}]*$/u';
    $afterHello = preg_replace('/^[\s\p{P}]+/u', '', assistant_after_greeting($t)) ?? '';
    if (assistant_has($t, ['change my order', 'change the order', 'edit my order', 'modify my order', 'add to my order',
                           'add another item to my order', 'add something to my order', 'to my order',
                           'اعدل الطلب', 'اعدل طلبي', 'تعديل الطلب', 'اضيف للطلب', 'اضيف على الطلب', 'اضيف قطعه للطلب',
                           'اغير الطلب', 'اغير طلبي'])
        || preg_match($problemOnly, $t)
        || (assistant_has($t, assistant_greeting_words()) && $afterHello !== '' && preg_match($problemOnly, $afterHello))) {
        return ['contact', null];
    }

    // COLLECTING IT IN PERSON is a location question: "can I pick up my order"
    // named "my order" and was asked for the order number.
    if (assistant_has($t, ['pick up my order', 'pickup my order', 'pick up the order', 'collect my order',
                           'pick it up myself', 'استلم بنفسي', 'اجي استلم', 'استلمه بنفسي'])) {
        return ['location', null];
    }

    // 'tracking', not 'track': "do you have a tracksuit" contains "track", and
    // a substring match on it answered a shopping question with a request for
    // an order number. A bare "track" as the whole message is the same
    // question as "tracking". Not a bare "my parcel" either: "when will my
    // parcel arrive" is a delivery question.
    // «الطلب ملغي؟» ("is the order cancelled?") asks about a state, so it is
    // answered with the request for the SP number, not as a product miss.
    // A LATE ORDER is a tracking question: «الطلب متأخر», "still waiting for my
    // package" got «ما لقيت شي». So is the commonest Kuwaiti "it hasn't come",
    // «ما جاني» / «ما جات», and "order not received".
    // "Cancelled" is a STATE here — «ملغي», "was my order cancelled?", "SP… is it
    // cancelled?" — and is answered with the order's own stage. As a request it
    // was taken by assistant_cancel_rule long before.
    if (assistant_has($t, ['cancelled', 'canceled', 'تم الغاء', 'تم الغا',
                           // «كنسل» as a STATE (round three, finding 2): «تم كنسل الطلب», «انكنسل», «كنسلتوا طلبي». As a request it
                           // was taken by assistant_cancel_rule; what reaches here says it has happened.
                           'تم كنسل', '^انكنسل', '^وانكنسل', '^تكنسل', 'كنسلتو', 'كنسلتم', 'كنسلنا', 'طلبي', 'طلبيتي', 'وين طلب', 'اين طلب', 'تتبع', 'رقم الطلب', 'حاله الطلب',
                           'وين الطلب', 'الطلب حقي', 'ما وصلني', 'ما وصل', 'مو واصل', 'موب واصل', 'ملغي', '^انلغ',
                           // ROUND SIX: the Gulf word for the shipment and the parcel, and the loanword «اوردر» /
                           // «ديليفري» as the thing being looked for. «وين شحنتي» was the delivery timetable (by «شحن»).
                           'وين الشحنه', 'وين شحنتي', 'اين الشحنه', 'اين شحنتي', 'وين الطرد', 'اين الطرد', 'وين طردي', 'وين الاوردر',
                           'وين اوردري', 'اين الاوردر', 'اوردري', 'وين الديليفري', 'وين الدليفري', 'وين الدلفري',
                           'has it shipped', 'has it been shipped', 'has my order shipped', 'has it been sent', 'did it ship',
                           'is it shipped', 'been shipped yet', 'shipped yet', 'courier picked', 'picked it up', 'picked up my',
                           'تاخر', 'متاخر', 'انتظر الطلب', 'انتظر الشحنه', 'ما جاني', 'ما جانا', 'ما جات', 'ما جاتني',
                           '^ما جا$', 'لم يصل', 'لم تصل', 'وين وصل', 'talabi', 'el talab',
                           'my order', 'where is my order', 'tracking', 'track my', 'track order',
                           'order status', 'order number', 'my oder', 'is late', 'running late', 'waiting for my',
                           'where is my', 'where are my', 'where is my parcel', 'where is my package', "where's my",
                           'wheres my', 'placed an order', 'update on my', 'not received', 'never received',
                           'never arrived', 'not arrived', "hasn't arrived", 'has not arrived', "didn't arrive",
                           'did not arrive', "hasn't come", 'has not come', "haven't received", 'have not received'])
        // ROUND FIVE: one list for a parcel that is late or has not come (assistant_late_words), so "haven't
        // arrived", "delayed", "never came", "still waiting" and «تأخر» are all a tracking question.
        || assistant_is_late_talk($t)
        // "where is the jacket I ordered / bought", «وين الجاكيت اللي طلبته»: a look-up of that order, not a search
        // for the jacket (which showed three of them with Add buttons).
        || preg_match('/(?<![a-z])where(?:\'s| is| are)\s+(?:the|my)\s+(?:[a-z\-]+\s+){0,3}(?:i|that i|which i)\s+(?:ordered|bought|purchased|placed|paid)(?![a-z])/', $t) === 1
        || preg_match('/(?<![\p{L}\p{N}])(?:وين|اين)\s+(?:ال)?\p{L}+(?:\s+\p{L}+)?\s+(?:اللي|الي|الذي)\s+(?:طلبت|شريت|اشتريت|دفعت)/u', $t) === 1
        // "has my parcel been dispatched", "is my package sent": a look-up of the shipment, not the courier's timetable.
        || preg_match('/(?<![a-z])(?:has|have|is|was|were|did)\s+(?:my|the|our)\s+(?:parcel|package|order|shipment)\s+(?:been\s+|was\s+|got\s+)?(?:dispatched|sent|shipped)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:my|the|our)\s+(?:parcel|package|order|shipment)\s+(?:has\s+been|was|is|got\s+been)\s+(?:dispatched|sent|shipped)(?![a-z])/', $t) === 1
        || preg_match('/(?<![a-z])(?:is|was)\s+(?:my|the|our)\s+(?:parcel|package|order|shipment)\s+sent(?![a-z])/', $t) === 1
        || preg_match('/^track\W*$/u', $t)
        || preg_match('/(?<![a-z])i (?:ordered|placed an order)\b.*\b(?:ago|yesterday|days|week|still|nothing)\b/u', $t)
        ) {
        return ['order_status', null];
    }
    // "Cash on delivery?" names the courier but asks how to pay — and so does
    // «ادفع للمندوب؟»: «مندوب» is a delivery word, and it was answered with the
    // courier's timetable before «ادفع» was ever looked at.
    // And "is payment taken at delivery?", "can I pay when it arrives?": WHEN
    // the money is taken, which the delivery words below would have answered
    // with the timetable. Not when a fee is asked about — that IS delivery.
    if (assistant_has($t, ['cash on delivery', 'pay on delivery', 'payment on delivery', 'pay the courier',
                           'pay the driver', 'pay at the door', 'payment upon delivery', 'pay upon delivery'])
        || (assistant_has($t, ['دفع', '^ادفع', '^تدفع', '^ندفع', 'كاش', '^نقدا$', '^نقدي$', '^نقد$', '^النقد$', 'cash',
                               'كي نت', 'بطاقه', 'knet', 'card', 'visa'])
            && assistant_has($t, ['مندوب', 'المندوب', 'الاستلام', 'استلام', 'الباب', 'عند التوصيل', 'courier', 'driver',
                                  'delivery guy', 'delivery man'])
            // «هل تم استلام الدفع» asks whether a payment ARRIVED, not how to pay at the door.
            && !assistant_has($t, ['تم استلام', 'استلمتوا', 'استلمتم', 'وصلكم']))
        || (assistant_has($t, ['pay', 'payment', 'paying', 'money', 'cash'])
            && assistant_has($t, ['at delivery', 'on delivery', 'upon delivery', 'when it arrives', 'when it comes',
                                  'when i receive', 'when i get it', 'when i order', 'until delivery', 'before delivery',
                                  'in advance', 'upfront'])
            && !assistant_has($t, ['fee', 'fees', 'cost', 'how much', 'price', 'charge*']))) {
        return ['payment', null];
    }
    // A SALE OR A REPLY, ASKED WITH "WHEN WILL": "when will it go on sale",
    // "when will they call me back". The delivery words below no longer hold a
    // bare "when will it/they", but a message that ALSO names the courier
    // ("when will the courier call me back") is about a person replying.
    // Not with a delivery verb: "when will you deliver my discounted item" is
    // about the parcel.
    if (assistant_has($t, ['when will', 'when do', 'when are']) && assistant_has($t, array_merge(assistant_sale_words(), ['cheaper']))
        && !assistant_has($t, ['deliver*', 'arrive*', 'ship', 'shipped', 'shipping', 'reach'])) {
        return ['recommend', null];
    }
    // ("when will it reach me" is the parcel, so 'reach me' is in the contact
    // list further down, after delivery has had its turn.)
    // (Not "thanks for the quick reply": that is a thank-you, and was paged as a
    // request for a person.)
    if (assistant_has($t, ['call me back', 'call back', 'contact me', 'reply', 'replies', 'respond',
                           'get back to me', 'come back to me', 'be back to me', 'answer my', 'email me', 'message me', 'text me'])
        && preg_match('/(?:thanks?|thank you|thx|شكرا)\s+(?:you\s+)?(?:so much\s+)?for\s+(?:the|your)\s+(?:\w+\s+)?(?:reply|replies|response|responses)/u', $t) !== 1) {
        return ['contact', null];
    }
    if ((assistant_has($t, assistant_delivery_words()) && !assistant_has($t, assistant_restock_words()))
        || preg_match('/^how long\W*$/u', $t)) {
        return ['delivery', null];
    }
    // The ambiguous returns words, now that order and delivery have had their
    // turn: «رجعت الطلب» is a return, «رجعت اسأل عن طلبي» was answered above.
    // Word-initial only, so «الطقم يرجع؟» (is the set coming back in stock?) is
    // not a returns question.
    if (assistant_has($t, ['^رجع', 'يرجع لي', 'ترجع لي', 'ترجعون'])) return ['returns', null];

    // WHEN WILL IT BE BACK, with no garment named: "when will you restock", "is
    // XL coming back", «متى يتوفر مقاس XL». It found nothing, or the size guide.
    // A person can say; the item and the size are what to send.
    if (assistant_restock_question($t, $c)) return ['contact', 'restock'];

    // A GIFT CARD IS A THING TO BUY, NOT A WAY TO PAY. "do you sell gift cards"
    // was answered with the payment methods. It is searched — and the shop
    // carries none, so search says so plainly (assistant_vocab 'unstocked').
    if (assistant_has($t, ['gift card', 'gift cards', 'giftcard', 'gift voucher', 'gift certificate',
                           'بطاقه هديه', 'بطاقات هدايا', 'بطاقه هدايا', 'بطاقات هديه', 'كرت هديه', 'قسيمه هديه',
                           'قسيمه شرائيه'])) {
        return ['search', null];
    }

    // Whole words, so "cardigan" and "discount code" are not payment questions.
    // A bare "card" IS one when no product is named — "can I use my card",
    // "card accepted?" lost their answer when it was dropped — but never "card
    // holder", which is a thing to buy; the same shape as the "phone" rule
    // below. «بطاقة» the same way, in an Arabic-first shop: «تقبلون البطاقات؟»
    // and «بطاقة ائتمان» were «ما لقيت شي». «كاش» and «تابي» are whole words
    // because كاشخ ("stylish") and كتابي contain them. "paypal" by name: "pay"
    // is a whole word now and no longer matched inside it; the answer lists
    // what IS accepted.
    // (Round five: a question about WHEN the money is taken — "when is my card charged", «متى ينخصم المبلغ» — reaches
    // here now that the money rule leaves it alone, and is a question about paying.)
    // HAS MY PAYMENT WORKED? (assistant_payment_status) — a look-up, not the list of ways to pay.
    if (assistant_payment_status($t)) return ['order_status', null];
    // "Twice" keeps a charge a complaint (that was decided by assistant_money_complaint long before this line), so what still
    // reaches here with "twice" in it is a QUESTION or a wish about charges: "will it be charged twice if I order two", "I
    // don't want to be charged twice" (round three, finding 5). Those are how paying works, not a PAYMENT PROBLEM.
    $dupCharge = assistant_has($t, ['twice', 'two times', 'double', 'مرتين']);
    $dupAsk = $dupCharge && (preg_match('/^(?:will|would|can|could|do|does|is|are|should|هل)(?![\p{L}\p{N}])/u', $t) === 1
        || assistant_has($t, ['if', 'what if', 'in case', 'make sure', "don't want to be", 'do not want to be', 'dont want to be',
                              'to avoid', 'prevent', 'ensure', '^لو$', '^اذا$']));
    if (assistant_has($t, ['^ينخصم', '^تنخصم', '^ينسحب', '^تنسحب', 'خصم المبلغ', 'سحب المبلغ', 'خصم المبلغ', 'payment taken',
                           'money taken', 'card charged', 'gets charged', 'get charged', 'is charged', 'be charged', 'deducted',
                           'debited', 'deduct the money', 'deduct the amount', 'deduct money', 'deduct my', 'debit the card',
                           'debit my', 'تخصمون', 'يخصمون', 'تخصم المبلغ', 'يخصم المبلغ'])
        && (!$dupCharge || $dupAsk)
        && !assistant_has($t, ['discount*', 'code', 'coupon*', 'promo*', 'voucher*', 'offer*',
                               'sale', 'كود', 'كوبون', 'خصومات', 'تخفيض', 'عرض', 'عروض'])) {
        return ['payment', null];
    }
    if (assistant_has($t, ['دفع', 'كي نت', 'كينت', 'فيزا', 'ماستر', 'الدفع عند الاستلام', 'ائتمان', 'ابل باي',
                           // ROUND THREE (finding 5): the total to pay and the bank as a way to pay. «كم المبلغ الكلي», «شكثر
                           // المبلغ», "do you accept bank transfer", «تحويل بنكي», "which bank do you use" were PAYMENT PROBLEM
                           // emails (by the last-resort money rule); they are questions about paying, and the payment line
                           // answers them. A bare "paid" is a payment word too: "I haven't paid yet" was «ما لقيت شي».
                           'المبلغ الكلي', 'المبلغ الاجمالي', 'مجموع الطلب', 'المجموع الكلي', 'الاجمالي', 'كم المبلغ', 'شكثر المبلغ',
                           'تحويل بنكي', 'تحويل مصرفي', 'حواله بنكيه', 'اي بنك', 'ايش بنك', 'اي مصرف',
                           'bank transfer', 'wire transfer', 'bank deposit', 'which bank', 'what bank', 'order total', 'total amount',
                           'total price', 'grand total', 'the total', 'my total', 'paid', 'haven\'t paid', 'have not paid',
                           'امريكان اكسبريس', 'اميكس', '^نقدا$', '^نقدي$', '^نقد$', '^النقد$', 'تي باي', 'تي-باي',
                           '^كاش$', '^الكاش$', 'بالكاش', 'اقساط', 'اقسط', 'تقسيط', '^تابي$', 'تمارا', 'adfa3',
                           'knet', 'visa', 'mastercard', 'master card', 'pay', 'pays', 'paying', 'payment',
                           'credit card', 'debit card', 'by card', 'with card', 'with a card', 'my card',
                           'accept card', 'take card', 'card payment', 'card accepted',
                           'accept debit', 'accept credit', 'paypal', 'pay pal', 'amex', 'american express',
                           'cash', 'cod', 'tpay', 't-pay', 'tabby', 'tamara', 'installment*', 'apple pay'])
        || (assistant_has($t, ['card', 'بطاق', '^كرت$', '^كرتي$', '^الكرت$', '^بالكرت$', '^كرتك$', '^كرتكم$']) && !$c['type']
            && !assistant_has($t, ['card holder', 'cardholder', 'card case', 'card wallet', 'card sleeve',
                                   'حامل بطاقات', 'محفظه بطاقات', 'محفظه']))) {
        return ['payment', null];
    }

    // A garment, as opposed to an accessory: a bag or a cap has no fit.
    $garment = (bool) array_diff_key($c['type'], ['bag' => 1, 'cap' => 1, 'strap' => 1, 'accessory' => 1]);

    // A FIT QUESTION ABOUT A NAMED GARMENT is still a fit question. "does the
    // jacket run small" and "is the jacket small" name a jacket AND a size
    // word (small = S), so the next rule read them as a search for size S and
    // answered with "the closest pieces" for a size nobody asked for. "in
    // small" / "size small" is a size the shopper wants, and stays a search.
    $fitPhrase = (assistant_has($t, ['run small', 'runs small', 'running small', 'run big', 'runs big',
                                     'run large', 'runs large', 'true to size', 'fit small', 'fits small',
                                     'fit big', 'fits big', 'fit large', 'fits large', 'come up small',
                                     'comes up small', 'come up big', 'comes up big', 'size up', 'size down'])
                  || preg_match('/(?<![a-z])(?:is|are)\s+(?:the|this|it|these|they|those)(?:\s+[a-z\-]+){0,3}?\s+(?:too\s+|very\s+|a bit\s+|a little\s+)?(?:small|big|large|tight|loose)[\s\p{P}]*$/u', $t))
                 && !preg_match('/(?<![a-z])(?:in|size|available)\s+(?:small|medium|large)(?![a-z])/u', $t);
    if ($fitPhrase && ($garment || !$c['type'])) return ['sizes', null];

    // WHICH SIZES ARE THERE, ASKED ABOUT A NAMED GARMENT, IS A STOCK QUESTION (round three, finding 11). "what sizes are in stock
    // for the define jacket", "sculpt jacket sizes available", "what sizes do the leggings come in", «هل يتوفر الجاكيت بمقاس كبير»
    // and «ابي الاسود بمقاس M» were answered with the size-guide boilerplate while product_variants held the answer - the sizes
    // that are really in stock - and the search below states it from the per-size rows. The guide stays for FIT: a chart, "what
    // size should I get", "does it run small", how to measure.
    // («مقاس كبير» / «بمقاس صغير» NAMES a size - large, small - so it is not the fit adjective.)
    $advT = preg_replace('/(?:ب?مقاس|ب?سايز)\s*(?:كبير|صغير|ضيق|واسع)/u', ' ', $t) ?? $t;
    $adviceAsk = assistant_has($advT, ['should i', 'recommend*', 'suggest*', 'chart', 'guide', 'measure', 'measurement*', 'fit', 'fits', 'fitting',
                                    'true to size', 'run small', 'runs small', 'run big', 'runs big', 'size up', 'size down', 'which size',
                                    'what size do i', 'what size am i', 'what is my size', "what's my size", 'how do i choose',
                                    'how to choose', 'how do i pick', 'between', 'تنصح', 'انصح', 'جدول', 'دليل', 'قياس', 'اي مقاس',
                                    'وش مقاسي', 'شنو مقاسي', 'كيف اختار', 'ركب', 'يركب', 'يناسب',
                                    // «الليقنز مقاساته صغيرة؟» (do its sizes run small) is a fit question, however many sizes it names.
                                    'too small', 'too big', 'too large', 'too tight', 'too loose', 'صغير', 'كبير', 'ضيق', 'واسع']);
    $stockAsk = assistant_has($t, ['sizes', 'available', 'availability', 'in stock', 'come in', 'comes in', 'coming in', 'stock',
                                   'متوفر', 'متوفره', 'متاح', 'متاحه', 'موجود', 'يتوفر', 'تتوفر', 'مقاسات']);
    if ($garment && $c['type'] && $stockAsk && !$adviceAsk && assistant_has($t, ['size', 'sizes', 'مقاس', 'مقاسات', 'سايز', 'come in', 'comes in'])) {
        return ['search', null];
    }
    // A colour and a size with no garment: «ابي الاسود بمقاس M», "the black one in medium" - the colour's pieces that come in it.
    if (!$c['type'] && $c['colour'] && $c['size'] !== null && !$adviceAsk) return ['search', null];

    // A PRODUCT NAMED WITH A SIZE IS A SHOPPING QUESTION. «ليقنز مقاس M» and
    // "size large jacket" contain the size words below, and got the size-guide
    // sentence instead of the leggings that come in M. An accessory has no
    // size at all, so «شنطة كبيرة» (a large bag) is never a fit question.
    if ($c['type'] && $c['size'] !== null) return ['search', null];
    if (!$garment && $c['type'] && assistant_has($t, ['كبير', 'صغير'])) return ['search', null];
    // A garment with a bare «صغير/كبير/ضيق/واسع» and nothing else asked:
    // «الجاكيت صغير؟» is "does the jacket come up small", and was answered with
    // four jacket cards. Anything else named — a colour, a model — and it is
    // a search again.
    $fitAdj = ['صغير', 'كبير', 'ضيق', 'واسع'];
    if ($garment && assistant_has($t, ['^صغير', '^كبير', '^ضيق', '^واسع']) && !$c['colour']
        && !array_diff($c['free'], $fitAdj)) {
        return ['sizes', null];
    }
    // And a size with nothing else named is a sizing question: "XL?",
    // «عندكم XL؟», "is this available in medium" — and so is a size that is
    // "missing" or one the shopper is "between": "is the XL missing?",
    // «ناقص مقاس M؟», "I'm between M and L".
    if ($c['size'] !== null && !$c['type'] && !$c['colour'] && !array_diff($c['free'], ['missing', 'ناقص', 'between'])) {
        return ['sizes', null];
    }

    // A THING THE SHOP DOES NOT SELL, WITH A SIZE ("running shoes size 43", «حذاء مقاس 43», "nike shoes size 42", "do you
    // have size 42?") is not a sizing question: the size guide answered it with "every item that comes in sizes has a size
    // guide", so the shopper believed the shop sells shoes - while "do you have shoes" said plainly that it does not. It is
    // searched, and the search says so (assistant_search: not_carried). A number between 36 and 48 beside a size word and no
    // garment is a shoe size (assistant_query marks it unstocked).
    if (!$c['type'] && ($c['unstocked'] || assistant_has($c['t'], assistant_other_brand_words()))) return ['search', null];

    // Fit phrases, not bare «صغير/كبير»: those were inside «شنطة صغيرة» and
    // «خصومات كبيرة». A whole-word "fit" is safe now that English needles are
    // whole words — it can no longer match fitness or outfit — except as a
    // STYLE of a named garment: "slim fit joggers" is a search for joggers.
    $fitStyle = $c['type'] && assistant_has($t, ['slim fit', 'regular fit', 'relaxed fit', 'loose fit',
                                                  'oversized fit', 'oversize fit', 'skinny fit', 'tight fit',
                                                  'athletic fit', 'muscle fit', 'compression fit',
                                                  'tapered fit', 'straight fit', 'boxy fit']);
    // «سايز» is "size" in Arabic script - except in «اوفر سايز» (oversize), which is a style of garment.
    $sayz = assistant_has($t, ['سايز', 'سايزات']) && !assistant_has($t, ['اوفر', 'اوفرسايز', 'oversize*', 'over size']);
    if (($sayz || !$fitStyle && assistant_has($t, ['مقاس', 'مقاسات', 'حجم', 'مقاس صغير', 'مقاس كبير', 'صغير علي', 'كبير علي',
                           'صغيره علي', 'كبيره علي', 'يجي صغير', 'يجي كبير', 'يطلع صغير', 'يطلع كبير',
                           'طلع صغير', 'طلع كبير',
                           'size', 'sizing', 'measurement', 'fit', 'fits', 'fitting', 'fit guide',
                           'true to size', 'run small', 'runs small', 'run big', 'runs big', 'run large',
                           'runs large', 'how long are', 'قياس', 'القياسات']))
        || preg_match('/^(عندكم |do you have |is there |any )?(size |مقاس )?(xs|s|m|l|xl|xxl|xxxl|2xl|3xl|small|medium|large|لارج|ميديم|سمول|اكس لارج)( available| متوفر| موجود)?[\s\p{P}]*$/u', $t)) {
        return ['sizes', null];
    }
    // A request for a SUGGESTION, not a search for a named thing. "وش تنصح",
    // "شنو الأكثر مبيعا", "recommend something" name no product, so product
    // search would find nothing and the customer would be told the shop has
    // nothing — when the honest answer is a shelf of what is in stock. Kept
    // AFTER sizes/returns so "what size do you recommend" stays a sizing
    // question. Offers, codes, new arrivals and gifts land here too: it is the
    // intent whose answer is a real shelf. Not bare «جديد/الجديد» («ابي الجاكيت
    // الجديد» is a search), and not a bare "offer" ("do you offer this in XL").
    // The sale words are assistant_sale_words — the shelf reads the same list.
    // Not a bare "deal" either: "how do you deal with damaged items" is not
    // asking for offers.
    //
    // NEW, TRENDING, THE LATEST — in any word order, when no garment or colour is
    // named: «وش عندكم جديد», «فيه جديد؟», «منتجات جديدة», «وش نزل جديد», "latest
    // collection", "any new models", "what's trending", "top sellers". The old list
    // held only «شنو الجديد»-shaped phrases, so each of those was a search for the
    // word «جديد» and came back «ما لقيت شي». A NAMED new piece («ابي الجاكيت
    // الجديد», "new leggings in black") is still a search.
    if (!$c['type'] && !$c['colour']
        && assistant_has($t, ['^جديد', '^الجديد', '^جديده', '^الجديده', '^جديدين', 'new models', 'new model', 'new designs',
                              'new design', 'new styles', 'new style', 'new products', 'new product', 'new pieces',
                              'new colours', 'new colors', 'new season', 'new drop', 'new release*', 'latest collection',
                              'latest arrivals', 'latest models', 'latest designs', 'latest styles', 'latest products',
                              'latest drop', "what's the latest", 'whats the latest', 'newest', 'trending', 'trend*',
                              'top seller*', 'top selling', 'bestseller', 'popular now'])) {
        return ['recommend', null];
    }
    if (assistant_has($t, assistant_sale_words())
        || assistant_has($t, ['انصح', 'تنصح', 'نصيحه', 'اقترح', 'اقتراح', 'وش تنصح', 'شنو تنصح',
                              'الاكثر مبيعا', 'الافضل', 'الاكثر طلبا', 'كود خصم',
                              'كود', 'كوبون', 'قسيمه', 'شنو الجديد', 'وش الجديد', 'ايش الجديد', 'الجديد عندكم', 'شي جديد',
                              'جديدكم', 'وصل جديد', 'هديه', 'هدايا', 'للعيد', 'شي حلو للعيد',
                              'recommend*', 'suggest*', 'suggestion', 'best seller*', 'bestseller*',
                              'popular', 'what should i', 'featured', 'promo*', 'coupon*', 'voucher*', 'new arrival*',
                              "what's new", 'whats new', 'what is new', 'anything new', 'new items', 'new item',
                              'new stuff', 'new collection', 'new in', 'gift*'])) {
        return ['recommend', null];
    }
    // A person. Not a bare "phone" while a product is named: the Gymshark
    // Phone Strap is in the catalogue, and asking for it by name handed the
    // shopper to staff as somebody wanting a human — and not "phone holder /
    // case / armband" either, which name a thing to buy with no type the
    // dictionary knows.
    if (assistant_has($t, ['كاستمر سيرفس', 'كستمر سيرفس', 'كاستمر كير', 'سابورت', 'mushkila', 'moshkela', 'mushkilah', 'ma3 shakhs', 'a7ad',
                           // ROUND THREE (finding 7): «هاتفكم», «بريدكم», «مراسلتكم», «رقم المدير», "give me a call", "ring me",
                           // "my number is … please call" asked for a way to reach somebody and were told nothing matched.
                           'هاتفكم', 'هاتفك', 'جوالكم', 'بريدكم', 'البريد الالكتروني', 'ايميلكم', 'مراسلتكم', 'رقم المدير', 'رقم مدير',
                           'give me a call', 'give me a ring', 'ring me', 'gimme a call', 'my number is', 'please call', 'call us', 'phone you',
                           'تواصل', 'اتصال', 'خدمه العملاء', '^موظف', '^الموظف', 'انسان', 'واتساب', 'رقمكم', 'اكلم',
                           'كلموني', '^كلمني', 'اتصل', 'واتس', 'رقم التلفون', 'رقم الهاتف', 'تلفونكم', 'ايميل',
                           'اشتكي', 'شكوي', 'يرد علي', 'تردون', 'ترد علي', 'محد يرد', 'akalim',
                           'contact*', 'human', 'agent', 'speak to', 'speak with', 'whatsapp', 'email', 'e-mail',
                           'phone number', 'your number', 'call you', 'call me', 'customer service',
                           'customer care', 'talk to', 'a person', 'real person', 'complain*', 'reach me',
                           'reach you', 'telephone'])
        || (assistant_has($t, ['phone']) && !$c['type']
            && !preg_match('/phone\s+(?:holder|case|cover|armband|arm band|strap|pouch|mount|stand|bag|band|belt|sleeve|clip)/u', $t))) {
        return ['contact', null];
    }
    // WHERE THE SHOP IS. There is no branch to visit — Sporta is online only,
    // delivering across Kuwait — but "وين موقعكم" fell through to product
    // search and came back "I did not quite follow that", which reads as a shop
    // hiding its address. Saying plainly that it is an online shop is both true
    // and the more useful answer. Kept after `delivery`, so "متى يوصل لموقعي"
    // stays a delivery question. Not a bare "your store": "do you have
    // leggings in your store" is a search.
    // «هل لديكم متجر في الكويت» («do you have a store in Kuwait») was «هذا السؤال ما عندي جوابه».
    if (assistant_has($t, ['وين موقعكم', 'موقعكم', 'مقركم', 'عنوانكم', 'فرع', 'فروع', 'محل', 'متجر في الكويت', 'لديكم متجر', 'عندكم متجر', '^وينكم', 'مكانكم',
                           'القاكم', 'الاقيكم', 'معرض', 'وين تلقونكم', 'زياره', 'استلم بنفسي', 'اجي استلم',
                           'where are you', 'your location', 'address', 'branch*', 'store location',
                           'showroom', 'visit you', 'shop location', 'where is your shop', 'where is your store',
                           'visit your shop', 'visit your store', 'physical store', 'physical shop', 'a store',
                           'a shop in', 'are you in kuwait', 'based in', 'located', 'pickup', 'pick up', 'pick it up',
                           // "online only?" is the same question, and so is
                           // «انتو بالكويت؟». Phrases, not «بالكويت»: «توصلون
                           // ليقنز بالكويت» is not asking where the shop is.
                           'online only', 'only online', 'online store only', 'online shop only', 'is it an online',
                           'are you online', 'shop i can visit', 'store i can visit', 'in person', 'انتو بالكويت',
                           'انتم بالكويت', 'موجودين بالكويت', 'اونلاين بس', 'بس اونلاين', '^ازور', '^نزور',
                           'اين يقع', 'وين يقع'])) {
        return ['location', null];
    }

    // "IS ANYONE THERE?" / «موجودين؟» / «عندي استفسار», with or without a
    // hello: a hello. Before the "what do you have" rule, which read «موجود».
    // And a hello whose every other word is a courtesy («السلام عليكم
    // موجودين؟») is a hello, whatever «موجود» means elsewhere.
    if (assistant_is_presence($t) || assistant_is_presence(assistant_after_greeting($t))
        || (assistant_has($t, assistant_greeting_words()) && !preg_match('/[\p{L}\p{N}]{2,}/u', assistant_after_greeting($t)))) {
        return ['greeting', null];
    }

    // "WHAT DO YOU HAVE / SELL" names nothing, and every word of it is a stop
    // word, so it was searched, found nothing and answered «ما لقيت شي يطابق
    // كلامك في المتجر» — the shop telling a new customer it has nothing, as
    // the first reply of the chat, then logging it as a failed search. It is
    // a request for the shelf. Not a restock question ("when will it be back
    // in stock"), which is about one thing the shelf would not show.
    if (!$c['type'] && !$c['colour'] && !$c['gender'] && !$c['free'] && !$c['generic'] && $c['size'] === null
        && $c['max'] === null && !$c['cheap']
        && !assistant_has($t, ['when', 'متي', 'restock*', 'be back', 'come back', 'again', 'يرجع', 'ترجع'])
        && assistant_has($t, ['عندكم', 'عندك', 'شعندكم', 'تبيعون', 'تبيع', 'متوفر', 'موجود', 'منتجات',
                              'منتجاتكم', 'بضاعه', 'بضاعتكم', 'تشكيله', 'تشكيلتكم', 'ورني', 'وريني',
                              // "you have", not "have": "I have a question" is not a
                              // request for the shelf.
                              'you have', 'you got', 'you sell', 'you carry', 'you stock', 'your products',
                              'your range', 'your collection', 'products', 'catalog', 'catalogue', 'everything',
                              'show me', 'in stock', 'is available', "what's available", 'whats available'])) {
        return ['recommend', null];
    }

    // A greeting that also carries a product question is searched by
    // assistant_answer; here it is only recognised.
    if (assistant_has($t, assistant_greeting_words())) return ['greeting', null];

    // An angry or sad emoji on its own is somebody who needs a person, not a "thank you" (assistant_unhappy_emoji).
    if (assistant_unhappy_emoji($t) && preg_match('/^[\s\p{P}]*(?:\p{So}[\x{FE0F}\x{200D}\x{1F3FB}-\x{1F3FF}\s\p{P}]*)+$/u', $t) === 1) return ['contact', null];

    // An acknowledgement — "ok", «تمام» — gets a line of its own, not a search.
    if (assistant_is_ack($t)) return ['thanks', 'ack'];

    // THANKS IS AN ANSWER, NOT A SEARCH. "شكرا" matched nothing and became a
    // product search, so the shop ended a conversation it had just handled well
    // with "I did not quite follow that" — the last thing the customer reads.
    // Tested LAST so that "thanks, where is my order" is still about the order.
    //
    // …AND ONLY IF NOTHING ELSE WAS ASKED. "do you have black leggings, thanks",
    // «ابي ليقنز اسود شكرا», «يعطيك العافية عندكم شورت؟» are product questions with
    // a courtesy in them, and were answered "Happy to help" with no product shown.
    // What the thanks words leave (and the hello and the forms of address, which
    // are search's to ignore) is read like a greeting's: a kind of garment, a
    // colour, who it is for, a size, a budget, "cheapest", "sportswear", something
    // the shop does not sell, or a brand it does not carry makes it a search. "thanks
    // a lot", "thank you so much", "thanks for your help" name none and stay thanks.
    if (assistant_has($t, assistant_thanks_words())) {
        $q = assistant_query(assistant_after_greeting(assistant_after_thanks($t)));
        if ($q['type'] || $q['colour'] || $q['gender'] || $q['size'] !== null || $q['max'] !== null || $q['cheap']
            || $q['generic'] || $q['unstocked'] || assistant_has($q['t'], assistant_other_brand_words())) {
            return ['search', null];
        }
        return ['thanks', null];
    }

    // NOTHING MATCHED, BUT THE MESSAGE IS ABOUT AN ORDER OR ABOUT MONEY. The router used to end with an unconditional
    // `search`, so «طلبي فيه شي غريب», «الطلب ماجا» and a hundred spellings nobody listed were told "nothing in the shop
    // matches" and logged as a failed product search - which the workflow records and emails to no one - while a
    // cancellation, a parcel or a payment waited for a person (second review). A message that names the customer's own
    // order, or money, and names no product, goes to a person; the contact line gives them the way to say what.
    // (A product word - a garment, a colour, a size, a budget - keeps it a search.)
    $named = $c['type'] || $c['colour'] || $c['gender'] || $c['unstocked'] || $c['generic'] || $c['size'] !== null || $c['max'] !== null
        || $c['cheap'];
    if (!$named) {
        // PAST-TENSE WORDS FOR MONEY THAT MOVED, not the nouns (round three, finding 5). "bank", "money", «المبلغ», «بنكي», "statement"
        // and "transaction" are in "do you accept bank transfer", «كم المبلغ الكلي», "is it worth the money", «تحويل بنكي», and each
        // was emailed to staff as PAYMENT PROBLEM. «فلوسي» and «رصيدي» ("my money", "my balance") stay: the customer is talking about
        // their own. A question that opens by asking, and a negated or hypothetical charge ("I wasn't charged", "make sure I am not
        // charged"), are not a report that money was taken.
        $asksHow = preg_match('/^(?:how\s+much|how\s+many|do\s+you|does|is|are|will|would|can|could|should|which|what|whats|what\'s|where|when|why|كم|شكثر|هل|كيف|وش|شنو|ايش|اي|متى)(?![\p{L}\p{N}])/u', $t) === 1;
        $notMoved = preg_match('/(?:(?<![a-z])(?:not|never|no)|n\'t)\s+(?:\w+\s+){0,2}(?:charged|billed|deducted|debited)(?![a-z])/', $t) === 1
            || assistant_has($t, ['make sure', 'be sure', 'to avoid', 'ما انخصم', 'ما انسحب', 'ما سحبو', 'ما خصمو']);
        if (!$asksHow && !$notMoved
            && assistant_has($t, ['فلوسي', 'رصيدي', 'charged', 'deducted', 'debited', 'انخصم', 'سحبو'])) {
            return ['contact', 'money'];
        }
        // "my order", «طلبي», «الطلب» — the customer's OWN order. A bare English "order" is also the verb ("can I order
        // without an account"), so it is only "my / this / that order".
        if (preg_match('/(?<![a-z])(?:my|this|that|our)\s+(?:\w+\s+)?(?:order|orders|parcel|package|purchase|shipment)(?![a-z])/', $t) === 1
            || preg_match('/(?<![\p{L}\p{N}])[وفبل]?(?:ال)?(?:طلب(?:ي|يه|يتي|ك|نا|ه|ها|ات|اتي)?|اوردر(?:ي|ك|ه|ها|ات|اتي|نا)?)(?![\p{L}\p{N}])/u', $t) === 1) {
            // GOOD NEWS ABOUT AN ORDER needs no person: «الطلب وصل وكل شي تمام», "my order came, all good".
            if (assistant_has($t, ['تمام', 'ممتاز', 'رائع', 'الحمدلله', 'الحمد لله', 'great', 'perfect', 'excellent', 'all good', 'love it',
                                   'happy with']) && !assistant_has($t, ['لكن', 'بس', 'but', 'however', 'problem', 'issue', 'مشكله'])) {
                return ['thanks', 'ack'];
            }
            return ['contact', null];
        }
    }

    return ['search', null];
}

// THE ROUTER, IN TWO READINGS (2026-11-26). assistant_route_base() above is the router as six review rounds left it:
// it settles what a message is ABOUT, and everything it does not recognise becomes a product search. The second
// reading (assistant-faq.php) then asks what was actually asked: "do you ship to Saudi?" is about delivery, and its
// answer is not the Kuwait timetable. Measured on 588 shopper questions, the first reading alone answered 30 in 100.
//
// Arabic typed in Latin letters gets one more chance: when the first reading finds nothing ("search"), the message is
// read again as the Arabic it spells («wain ma7alkom» is «وين محلكم»), and that reading is used when it says something.
function assistant_route(string $text): array
{
    [$intent, $topic] = assistant_route_read($text);
    return [$intent, $topic];
}

/**
 * [intent, topic, the message as it was read]. The third is the typed message, or the same message with its Arabizi and
 * dialect words respelt (assistant_faq_respell) when THAT reading is the one that was used: the search and the answers
 * must read the spelling the router did.
 */
function assistant_route_read(string $text): array
{
    $base = assistant_route_base($text);
    if (!function_exists('assistant_faq_route')) return [$base[0], $base[1], $text];
    $read = $text;
    $spelt = assistant_faq_respell($text);
    if ($spelt !== null) {
        // What the message says when its Arabizi is read as Arabic. It replaces a first reading that found nothing or
        // only a general subject; a cancellation, a person's job with its own subject and an order number are kept as
        // the typed message has them («alghee talabi» is a cancellation in the old router's own Latin spelling).
        $again = assistant_route_base($spelt);
        $soft = $base[1] === null && in_array($base[0], ['search', 'greeting', 'recommend', 'sizes', 'delivery', 'payment', 'location', 'order_status', 'thanks'], true)
            && !($base[0] === 'order_status' && assistant_find_track($text) !== null);
        if (!$soft && $base[0] === 'contact' && $base[1] === null && in_array($again[0], ['order_status', 'checkout'], true)) $soft = true;
        // «ابي ارد الطلب», «هونت عن الطلب», «طرشتوا الطلب غلط»: the word «الطلب» alone led to a person, and the Kuwaiti verb
        // beside it says what is wanted. Someone who asked for a person or a number keeps that answer.
        if (!$soft && $base[0] === 'contact' && $base[1] === null && ($again === ['info', 'jobs'] || assistant_faq_route($spelt, $again) === ['info', 'jobs'])) $soft = true;
        // «ابي ابدل العنوان»: the verb of an exchange, on the address of an order.
        if (!$soft && $base === ['returns', null] && str_contains($spelt, 'العنوان') && (assistant_faq_route($spelt, $again) ?? $again) === ['contact', 'order_change']) $soft = true;
        if (!$soft && $base[0] === 'contact' && $base[1] === null && in_array($again[0], ['returns', 'cancel', 'delivery', 'payment', 'info'], true)
            && !assistant_has(assistant_normalise($text), ['تواصل', 'اتصل', 'اتصال', 'اكلم', 'كلم', 'رقم', 'واتس', 'موظف', 'خدمه', 'ايميل', 'contact', 'call', 'phone', 'whatsapp', 'human', 'agent'])) $soft = true;
        // «يوصل لين تحت؟» asks how long the garment is, not when it is delivered.
        if ($soft && $base[0] === 'delivery' && $again[0] === 'search' && (assistant_faq_route($spelt, $again)[1] ?? '') === 'size_length') { $base = $again; $read = $spelt; }
        // «موقعكم ثقة؟» asks whether the site can be trusted, not where the shop is: «موقع» is both "site" and "location" (2026-12-27).
        elseif ($soft && $base[0] === 'location' && $again[0] === 'search' && assistant_faq_route($spelt, $again) === ['info', 'about_company']) { $base = $again; $read = $spelt; }
        elseif ($soft && ($again[0] !== 'search' || $base[0] === 'search')) { $base = $again; $read = $spelt; }
        elseif ($soft) $read = $spelt;
    }
    // A HELLO IN FRONT OF A QUESTION («السلام عليكم، بضاعتكم اصليه؟», "hi, do you ship to Saudi?"): the question is read
    // by itself. Only a specific answer of the second reading replaces the hello; everything else is left to the
    // greeting's own rule in assistant_answer (which searches what the hello leaves).
    if ($base[0] === 'greeting') {
        $rest = trim(assistant_after_greeting(assistant_normalise($read)));
        if (preg_match('/[\p{L}\p{N}]{2,}/u', $rest) === 1 && !assistant_is_presence($rest)) {
            $restBase = assistant_route_base($rest);
            $specific = assistant_faq_route($rest, $restBase);
            if ($specific !== null) return [$specific[0], $specific[1], $read];
        }
    }
    $faq = assistant_faq_route($read, $base) ?? $base;
    return [$faq[0], $faq[1], $read];
}

function assistant_intent(string $text): string
{
    return assistant_route($text)[0];
}

// An order number as the customer will type it: in either alphabet's digits,
// with a stray space or hyphen after the SP, or an invisible mark pasted
// inside it.
//
// NOT ANY WORD THAT STARTS WITH "SP". The old pattern was SP + six letters, so
// "sportswear for women" — the shop's own tagline is SPORTS WEAR — was answered
// "I could not find an order with the number SPORTSWEAR", and so were
// "Puma Speedcat" and "speedcross shoes". Real numbers come from makeTrackId
// (attempt.js, in src/lib): SP + two base36 integers, uppercased. Nearly all carry
// a digit; the ~1.5% that do not are still printed in CAPITALS on the
// confirmation, which an English word typed into a chat is not. The accepted
// cost: a digit-free number retyped in lowercase is missed (and "my order"
// around it still asks for the number, rather than answering wrongly).
function assistant_find_track(string $text): ?string
{
    $raw = strtr($text, ['٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9',
                         '۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9',
                         "\u{00A0}" => ' ']);
    $raw = preg_replace('/[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}\x{FEFF}]/u', '', $raw) ?? $raw;
    if (preg_match_all('/(?<![A-Za-z0-9])SP[ \-]?([A-Za-z0-9]{6,28})(?![A-Za-z0-9])/i', $raw, $mm, PREG_SET_ORDER)) {
        foreach ($mm as $m) {
            // Do not raise the 10: SPAI + Date.now().toString(36) is exactly 10.
            if (preg_match('/\d/', $m[1]) || (strlen($m[1]) >= 10 && $m[0] === strtoupper($m[0]))) {
                return 'SP' . strtoupper($m[1]);
            }
        }
    }
    return null;
}

// ------------------------------------------------ returns and exchanges, checked from chat
//
// Owner decision (2026-12-09: "add return and exchange to sporta ai", then "lookup and eligibility"): Sporta AI CHECKS an
// order for a return or an exchange and says which of its pieces can still go back, and how the window stands. It never
// files a request from chat: the request is sent on the Returns page, under the form's own rules (returns.php). The check is
// the verified lookup that page uses (returns_lookup): the order number AND the phone recorded at checkout must both match.
// A wrong pair gets the same "not found" as the route and nothing more, and the check shares the route's counter (12 a minute
// a client), so the chat cannot be used to try pairs faster than the page can. With neither an order number nor a phone
// named, the policy answers stay as they were.

// The phone the customer typed, as the shop stores it (965 and eight digits), or null. The order number is set aside first,
// so its digits are never read as a phone.
function assistant_find_phone(string $text): ?string
{
    $clean = preg_replace('/(?<![A-Za-z0-9])SP[ \-]?[A-Za-z0-9]{6,28}(?![A-Za-z0-9])/i', ' ', store_ascii_digits($text)) ?? '';
    if (preg_match_all('/(?<!\p{Nd})\+?(?:00)?(?:965)?[ \-]?[569][ \-]?\d{3}[ \-]?\d{4}(?!\p{Nd})/u', $clean, $mm)) {
        foreach ($mm[0] as $candidate) {
            $phone = store_phone($candidate);
            if ($phone !== null) return $phone;
        }
    }
    return null;
}

// The answer to a return or exchange question that names an order or a phone: [reply, complete], or null when neither is named
// (the policy answer then stands). complete is false when the question still lacks the order or the phone: the caller keeps the
// policy sentence after the request, so a shopper who asks without the details still reads the window and the page.
function assistant_return_check(PDO $db, string $message, bool $ar): ?array
{
    $track = assistant_find_track($message);
    $phone = assistant_find_phone($message);
    if ($track === null && $phone === null) return null;
    if ($phone === null) {
        return [$ar
            ? 'ابعت رقم الهاتف اللي عطيتنا إياه وقت الطلب مع رقم الطلب، وأشيك لك أي القطع تقدر ترجعها أو تستبدلها.'
            : 'Send the phone number you gave at checkout with the order number, and I will check which pieces you can return or exchange.', false];
    }
    if ($track === null) {
        return [$ar
            ? 'ابعت رقم الطلب (يبدأ بـ SP) مع رقم الهاتف اللي عطيتنا إياه وقت الطلب، وأشيك لك أي القطع تقدر ترجعها أو تستبدلها.'
            : 'Send the order number (it starts with SP) with the phone number you gave at checkout, and I will check which pieces you can return or exchange.', false];
    }
    require_once __DIR__ . '/returns.php';
    // The route's own counter, so the chat and the Returns page share one limit for a verified lookup.
    if (!store_rate_limit_hit($db, 'return_lookup', store_client_identity(), 12, 60)['allowed']) {
        return [$ar
            ? 'طلبات كثيرة في دقيقة واحدة. جرّب بعد دقيقة، أو افتح صفحة الإرجاع.'
            : 'Too many checks in one minute. Try again in a minute, or open the Returns page.', true];
    }
    $found = returns_lookup($db, ['track_id' => $track, 'phone' => $phone]);
    if ($found === null) {
        return [$ar
            ? 'ما قدرت أطابق رقم الطلب مع رقم الهاتف. تأكد من الاثنين (رقم الهاتف هو اللي عطيتنا إياه وقت الطلب)، أو افتح صفحة الإرجاع.'
            : 'I could not match that order number with that phone number. Check both (the phone number is the one you gave at checkout), or open the Returns page.', true];
    }
    return [assistant_return_reply($found, $ar), true];
}

// The sentence for a verified lookup (returns_lookup's answer). It says what the order's pieces allow and the window; the
// request itself is sent on the Returns page.
function assistant_return_reply(array $found, bool $ar): string
{
    $o = $found['order'];
    $p = $found['policy'];
    $days = (int) $p['window_days'];
    $track = (string) $o['track_id'];
    $allowR = (bool) $p['allow_return'];
    $allowX = (bool) $p['allow_exchange'];
    if (!$allowR && !$allowX) {
        return $ar
            ? 'الإرجاع والاستبدال متوقفان حاليًا، فما نقدر نستقبل طلبًا الآن.'
            : 'Returns and exchanges are switched off at the moment, so we cannot take a request now.';
    }
    if ($ar) {
        $action = $allowR && $allowX ? 'إرجاع أو استبدال' : ($allowR ? 'إرجاع' : 'استبدال');
    } else {
        $action = $allowR && $allowX ? 'a return or an exchange' : ($allowR ? 'a return' : 'an exchange');
    }
    if (($o['fulfilment_status'] ?? '') !== 'delivered') {
        return $ar
            ? "الطلب {$track} ما انستلم بعد. تقدر تطلب {$action} خلال {$days} يومًا من الاستلام، من صفحة الإرجاع."
            : "Order {$track} has not been delivered yet. You can request {$action} within {$days} days of delivery, on the Returns page.";
    }
    $lines = [];
    foreach ($o['items'] as $it) {
        $qty = (int) ($it['remaining_qty'] ?? 0);
        if ($qty < 1) continue;
        $name = $ar ? trim((string) ($it['name_ar'] ?? '')) : '';
        if ($name === '') $name = trim((string) ($it['name_en'] ?? '')) ?: ($ar ? 'قطعة' : 'item');
        $label = $name;
        if (($it['size'] ?? '') !== '') $label .= ($ar ? ' - مقاس ' : ' - size ') . $it['size'];
        if ($qty > 1) $label .= ' × ' . $qty;
        $lines[] = $label;
    }
    $open = 0;
    foreach ($found['requests'] as $r) {
        if (in_array($r['status'] ?? '', ['submitted', 'under_review', 'approved', 'pickup_scheduled', 'received'], true)) $open++;
    }
    $openEn = $open > 0 ? ' You already have an open request on this order; follow it on the Returns page.' : '';
    $openAr = $open > 0 ? ' عندك طلب مفتوح على هذا الطلب، تابعه من صفحة الإرجاع.' : '';
    // No line rows at all (most orders carry none): the pieces are not known here, so no claim is made about them.
    if (empty($o['items'])) {
        return $ar
            ? "ما قدرت أحدد قطع الطلب {$track} من هنا. تقدر تطلب {$action} من صفحة الإرجاع برقم الطلب ورقم الهاتف، أو راسلنا على واتساب."
            : "I cannot see the pieces of order {$track} here. You can request {$action} on the Returns page with the order number and phone, or message us on WhatsApp.";
    }
    if (!$lines) {
        return $ar
            ? "كل قطع الطلب {$track} عليها طلب إرجاع أو استبدال. تابعه من صفحة الإرجاع."
            : "Every piece of order {$track} already has a return or exchange request. Follow it on the Returns page.";
    }
    if ($ar) {
        $list = implode('، ', $lines);
        $head = $o['eligibility'] === 'manual_review'
            ? "الطلب {$track} انستلم قبل أكثر من {$days} يومًا، أو ما عندنا تاريخ الاستلام، فطلبك يراجعه فريقنا. القطع: {$list}."
            : "تقدر تطلب {$action} لهذي القطع من الطلب {$track}، خلال {$days} يومًا من الاستلام، إذا كانت غير ملبوسة وبطاقاتها عليها: {$list}.";
        return $head . ' أرسل الطلب من صفحة الإرجاع برقم الطلب ورقم الهاتف نفسهما.' . $openAr;
    }
    $list = implode(', ', $lines);
    $head = $o['eligibility'] === 'manual_review'
        ? "Order {$track} was delivered more than {$days} days ago, or its delivery date is not recorded, so our team will review the request. Pieces: {$list}."
        : "You can request {$action} for these pieces of order {$track}, within {$days} days of delivery, if they are unworn with their tags: {$list}.";
    return $head . ' Send it on the Returns page with the same order number and phone number.' . $openEn;
}

// ------------------------------------------------------- the shop's vocabulary
//
// PRODUCT SEARCH COMPARES WORDS, NOT STRINGS, AND BOTH SIDES GO THROUGH THE
// SAME PIPELINE: normalise -> join multi-word names -> split -> stem. The
// catalogue, the question, the stop words and the dictionary below all take
// the same path.
//
// That rule is the fix. Search used to fold the QUESTION (أ→ا, ة→ه, harakat
// dropped) and then LIKE it against the RAW Arabic column, which MariaDB does
// not fold. So «أحمر» and «احمر» both found nothing (four red products exist),
// «حقيبة» typed exactly as the catalogue spells it found nothing, and «رغبي»
// missed «رَغبي». Every hamza colour was dead for Arabic shoppers.

// Names that are two words to a shopper and one thing to the shop. Run on
// both sides, before splitting, or "tank top" is two product types at once.
// Skipped for a single word, which none of these can match.
function assistant_prefold(string $f): string
{
    if (!preg_match('/[\s\-]/', $f)) return $f;
    static $rules = null;
    $b = '(?<![\p{L}\p{N}])';
    $e = '(?![\p{L}\p{N}])';
    $rules ??= [
        "/{$b}sweat[\\s\\-]?shirts?{$e}/u"         => 'sweatshirt',
        "/{$b}t[\\s\\-]?shirts?{$e}/u"             => 'tshirt',
        '/سويت\s?شيرت/u'                           => 'سويتشيرت',
        '/تي\s?شيرت/u'                             => 'تيشيرت',
        "/{$b}sports?\\s?bras?{$e}/u"              => 'bra',
        "/{$b}tank\\s?tops?{$e}/u"                 => 'tank',
        '/تانك\s?توب/u'                            => 'تانك',
        "/{$b}(?:اكس\\s?لارج|x[\\s\\-]?large){$e}/u" => 'xl',
        "/{$b}gym\\s?shark{$e}/u"                  => 'gymshark',
        '/جيم\s?شارك/u'                            => 'جيمشارك',
        "/{$b}ان بي ايه{$e}/u"                     => 'nba',
        "/{$b}ايه تي اي{$e}/u"                     => 'ate',
        "/{$b}اي سبورت وير{$e}/u"                  => 'eyesportwear',
        "/{$b}eye\\s?sport\\s?wear{$e}/u"          => 'eyesportwear',
        // Pants to a shopper, one word to the shop: "track pants" was the
        // free word "track" (on no card) beside the type.
        "/{$b}(?:sweat|track|jogging|jog)[\\s\\-]?pants?{$e}/u" => 'trackpants',
        // "Top sellers" is a request for the best-sellers shelf, not for the
        // garment "top".
        "/{$b}top[\\s\\-]?(?:sellers?|selling|rated|picks?){$e}/u" => 'bestseller',
        // A gift card is one thing, and not one the shop sells (unstocked).
        "/{$b}gift[\\s\\-]?(?:cards?|vouchers?|certificates?){$e}/u" => 'giftcard',
        '/(?:بطاق|كرت|قسيم)[اهت]*\s(?:هدي[هة]|هدايا|شرايي[هة])/u' => 'جفتكارد',
        // Two words for one thing, as Kuwait says it (2026-12-22): a yoga mat, a water bottle, a sports bra, a ball.
        "/{$b}(?:ال)?سجاد[هة]\\s(?:ال)?(?:يوغا|يوجا|رياض\\p{L}*|تمرين|تمارين|جيم|نادي){$e}/u" => 'mat',
        "/{$b}(?:ال)?(?:بطل|غرشه|دبه|قنينه|مطاره|قوطي)\\s(?:ال)?(?:ماي|مي|ماء|مويه){$e}/u" => 'bottle',
        "/{$b}هاف\\s?زي?ب{$e}/u"                  => 'سحاب',
        "/{$b}سبورت\\s?برا{$e}/u"                  => 'bra',
        "/{$b}(?:ملابس|هدوم)\\sداخليه{$e}/u"        => 'ملابسداخليه',
        "/{$b}قميص\\sنوم{$e}/u"                    => 'بجامه',
        "/{$b}حبل\\s(?:نط|قفز){$e}/u"              => 'حبلنط',
        "/{$b}(?:عندكم|عندك|ابي|ابغي|بغيت|اشتري|تبيعون|اكو|فيه|في)\\s(?:ال)?كور(?:ه|ات){$e}/u" => 'عندكم طنباخيه',
    ];
    return preg_replace(array_keys($rules), array_values($rules), $f) ?? $f;
}

// One word, reduced to what it shares with its plural and its article.
//
// English: a trailing s, when three letters remain (leggings→legging).
// Arabic: ONE leading article (ال/وال/بال/فال/لل) and then ONE suffix
// (ات/ين/ون/ه), each only when three letters remain. Deliberately not «يه»:
// stripping it deleted the nisba ي, so «رياضية» became «رياض» and «نسائية»,
// «طاقية», «صدرية» never met their own dictionary words.
function assistant_stem(string $w): string
{
    if (preg_match('/^[a-z0-9]+$/', $w)) {
        return (strlen($w) >= 4 && str_ends_with($w, 's') && !str_ends_with($w, 'ss')) ? substr($w, 0, -1) : $w;
    }
    if (preg_match('/^(?:وال|بال|فال|لل|ال)(\p{L}{3,})$/u', $w, $m)) $w = $m[1];
    if (preg_match('/^(\p{L}{3,}?)(?:ات|ين|ون|ه)$/u', $w, $m)) $w = $m[1];
    return $w;
}

// Any text -> the words search compares.
function assistant_tokens(string $s): array
{
    $out = [];
    foreach (preg_split('/[^\p{L}\p{N}]+/u', assistant_prefold(assistant_normalise($s)), -1, PREG_SPLIT_NO_EMPTY) ?: [] as $w) {
        $out[] = assistant_stem($w);
    }
    return $out;
}

// WHAT A SHOPPER MEANS, as a small fixed dictionary: kinds of garment, colours,
// and who it is for. Written as real words — the pipeline folds and stems them
// at load, exactly as it does the catalogue, so a needle can never be compared
// raw against a stemmed word (which is how «نسائي» once matched nothing).
function assistant_concept_words(): array
{
    return [
        'type' => [
            'short'   => ['short', 'shorts', 'شورت', 'شرت', 'شرتات', 'برمودا', 'هاف', 'هافات'],
            'legging' => ['legging', 'leggings', 'leggins', 'tights', 'ليقنز', 'ليجنز', 'لقنز', 'ليغنز',
                          // The same word as Kuwait types it (2026-12-22).
                          'ليكنز', 'لكنز', 'ليقينز', 'ليجينز', 'ليغينز', 'لقينز', 'لجنز', 'ليقنس', 'ليقن', 'ليجن'],
            'tshirt'  => ['tshirt', 'tee', 'shirt', 'تيشيرت', 'تيشرت', 'فانيلة', 'فنايل', 'قميص', 'شيرت', 'فنيلة', 'تشيرت', 'تيشورت', 'قمصان'],
            // HOODIES ARE CARRIED: the category is «سبورتا أوتلت» / Hoodies &
            // Jackets (products.js, in src/lib), and the SEO copy advertises them.
            // They were in 'unstocked', so «عندكم هودي؟» was told "we do not
            // carry that". A hoodie is a sweatshirt or a jacket to this shop,
            // so it names both; «هوديز» meets «هودي» by the prefix rule below.
            //
            // BROKEN PLURALS ARE WORDS OF THEIR OWN. Arabic plurals a noun by
            // changing its inside — جاكيت → جواكيت, شنطة → شنط, بنطلون → بناطيل —
            // which no suffix rule and no prefix rule can reach. «جواكيت» is in
            // the shop's own category name («سبورتا أوتلت») and found nothing.
            // The outlet is the outerwear category (its storefront name, «سبورتا أوتلت» / Sporta Outlet): a search for the name finds its pieces.
            'jacket'  => ['jacket', 'جاكيت', 'جاكت', 'جواكيت', 'جواكت', 'hoodie', 'hoodies', 'hoody', 'هودي', 'sporta outlet', 'outlet', 'سبورتا أوتلت', 'أوتلت', 'اوتلت',
                          'جكيت', 'جكت', 'جاكيتات', 'سترة', 'كوت', 'اكوات', 'معطف'],
            'top'     => ['top', 'توب', 'بلوزة', 'بلايز', 'بلوزات', 'بلوز', 'اتواب', 'توبات'],
            'bra'     => ['bra', 'ستيان', 'برا', 'صدرية', 'سوتيان', 'سنتيان', 'صديرية', 'صداري'],
            'bag'     => ['bag', 'backpack', 'حقيبة', 'شنطة', 'شنط', 'حقائب', 'جنطة', 'جناط', 'جنط', 'شناط'],
            'cap'     => ['cap', 'hat', 'كاب', 'طاقية', 'قبعة', 'قحفية', 'قحافي', 'كابات', 'طواقي', 'كبوس', 'كبابيس'],
            'pant'    => ['pants', 'trousers', 'joggers', 'jogger', 'sweatpants', 'trackpants', 'بنطال', 'بنطلون',
                          'بناطيل', 'بنطلونات', 'سروال', 'سراويل', 'ترنك',
                          'بنطرون', 'بناطرين', 'بنطلونه', 'بناطل', 'ترنق', 'ترينق', 'ترينج'],
            'tank'    => ['tank', 'vest', 'stringer', 'singlet', 'تانك', 'ستراينجر', 'شيال', 'علاقي'],
            'sweat'   => ['sweatshirt', 'سويتشيرت', 'سويت', 'hoodie', 'hoodies', 'hoody', 'هودي', 'هوديات', 'بلوفر', 'كنزة'],
            'strap'   => ['strap', 'armband', 'حزام'],
            // The CATEGORY, by its storefront name (products.js, in src/lib):
            // Accessories / «إكسسوارات». English found it through the category
            // column ('accessories'); the Arabic name found nothing. Every row
            // in that category carries the word, so it is a type like any other.
            'accessory' => ['accessories', 'accessory', 'إكسسوارات', 'اكسسوارات', 'إكسسوار', 'اكسسوار'],
        ],
        'colour' => [
            // Arabizi colours too: "leggings aswad" is black leggings.
            'black'  => ['black', 'onyx', 'أسود', 'سوداء', 'فاحم', 'aswad', 'sowda', 'swda', 'بلاك',
                          // The feminine and the plural as Kuwait says them: «سوده», «حمره», «بيضه» (and «سود», «حمر», «بيض», the same stem).
                          'سودة'],
            'navy'   => ['navy', 'كحلي', 'نيلي', 'نيفي'],
            'grey'   => ['grey', 'gray', 'steel', 'رمادي', 'رصاصي', 'فولاذي', 'جراي', 'قراي', 'فيراني'],
            'red'    => ['red', 'cherry', 'أحمر', 'حمراء', 'كرزي', 'a7mar', 'ahmar', 'hamra', 'ريد', 'حمرة', 'عنبري'],
            'green'  => ['green', 'army', 'olive', 'أخضر', 'خضراء', 'زيتي', 'عسكري', 'قرين', 'خضرة', 'جيشي', 'فستقي', 'تفاحي'],
            'brown'  => ['brown', 'taupe', 'coffee', 'بني', 'قهوة', 'قهوائي', 'قهوجي', 'كاكاوي', 'شوكولاتي', 'جملي'],
            'white'  => ['white', 'أبيض', 'بيضاء', 'abyad', 'abyadh', 'baidha', 'وايت', 'بيضة'],
            'pink'   => ['pink', 'وردي', 'زهري', 'بمبي', 'فوشي', 'فوشيا'],
            'purple' => ['purple', 'iris', 'بنفسجي', 'موف', 'ليلكي', 'باذنجاني'],
            'blue'   => ['blue', 'royal', 'أزرق', 'زرقاء', 'ملكي', 'سماوي', 'بلو', 'زرقة'],
            // COLOURS THE SHOP DOES NOT HAVE TODAY are still colours. As free
            // words, "yellow shorts" found the shorts and said "Here is what I
            // found:" over red and green ones; named as a colour, the reply
            // says that colour is not in (found_colour) and staff hear of it.
            'yellow' => ['yellow', 'أصفر', 'صفراء', 'صفرة', 'ليموني'],
            'orange' => ['orange', 'برتقالي', 'برتغالي', 'اورنج'],
            'beige'  => ['beige', 'cream', 'بيج', 'بيجي', 'كريمي', 'سكري', 'لحمي', 'عاجي'],
            'gold'   => ['gold', 'golden', 'ذهبي'],
            'silver' => ['silver', 'فضي'],
            'maroon' => ['maroon', 'burgundy', 'عنابي', 'خمري', 'ماروني'],
            'turquoise' => ['turquoise', 'teal', 'تركواز', 'تركوازي', 'فيروزي'],
        ],
        'gender' => [
            // Compared with the product's category by EQUALITY, never LIKE:
            // '%men%' is inside 'women'.
            // A gift "for my sister" is a gift for a woman: the family words say who it is for, as «زوجتي» always did.
            'men'   => ['men', 'man', 'male', 'gents', 'رجالي', 'رجال', 'شباب', 'شبابي', 'husband', 'زوجي', 'rjali', 'rijali',
                        'brother', 'father', 'dad', 'boyfriend', 'اخوي', 'ابوي', 'خطيبي'],
            'women' => ['women', 'woman', 'ladies', 'lady', 'female', 'girls', 'نسائي', 'نساء', 'حريمي', 'حريم',
                        'بنات', 'بناتي', 'wife', 'زوجتي', 'حريمات', 'nisai', 'nisa2i', 'harimi',
                        'sister', 'mother', 'mom', 'mum', 'girlfriend', 'اختي', 'امي', 'خطيبتي'],
        ],
    ];
}

// The concepts one stemmed word names: [[group, concept], ...].
//
// Equality, plus a PREFIX for Arabic garment words of four letters or more,
// because Arabic inflects a garment more than a plural s: «بنطلون» stems to
// «بنطل», and «بنطلونات» to «بنطلون», which starts with it. Colours and English
// words are equality only — "bluetooth" is not a colour.
//
// With $clitic, a one-letter و/ب/ف/ل glued to the front is tried off — but
// only when what remains is a dictionary word. Stripping it unconditionally
// turns «بلوزه» (a blouse) into «لوز» (almonds).
function assistant_concepts_of(string $tok, bool $clitic = false): array
{
    static $exact = null, $prefix = [], $memo = [];
    $key = ($clitic ? '1' : '0') . $tok;
    if (isset($memo[$key])) return $memo[$key];
    if ($exact === null) {
        $exact = [];
        foreach (assistant_concept_words() as $group => $concepts) {
            foreach ($concepts as $concept => $words) {
                foreach ($words as $w) {
                    foreach (assistant_tokens($w) as $s) {
                        $exact[$s][] = [$group, $concept];
                        if ($group === 'type' && !preg_match('/^[a-z0-9]+$/', $s) && mb_strlen($s) >= 4) {
                            $prefix[] = [$s, $group, $concept];
                        }
                    }
                }
            }
        }
    }
    $hit = $exact[$tok] ?? [];
    if (!$hit) {
        foreach ($prefix as [$n, $g, $k]) if (str_starts_with($tok, $n)) $hit[] = [$g, $k];
    }
    if (!$hit && $clitic && preg_match('/^[وبفل](\p{L}{3,})$/u', $tok, $m)) $hit = assistant_concepts_of($m[1]);
    return $memo[$key] = $hit;
}

// The three word lists search needs besides the dictionary, folded once.
function assistant_vocab(): array
{
    static $v = null;
    if ($v !== null) return $v;
    $set = function (array $words): array {
        $s = [];
        foreach ($words as $w) foreach (assistant_tokens($w) as $tok) $s[$tok] = true;
        return $s;
    };
    return $v = [
        // The padding every question is made of, in both languages, the
        // greeting words, sizes and money words (read separately), and the
        // shop's own name — which is also a brands row, and in greetings.
        'stop' => $set([
            'هل', 'عندكم', 'عندك', 'عندكو', 'عندي', 'فيه', 'فيها', 'على', 'الى', 'ابي', 'ابيه', 'ابغى', 'ابغا',
            'ودي', 'بدي', 'تبي', 'ممكن', 'لون', 'الوان', 'ابحث', 'اريد', 'بغيت', 'شنو', 'ايش', 'وين', 'شلون',
            'كيف', 'متى', 'ليش', 'حقي', 'حقك', 'الطلب', 'طلبي', 'للحين', 'الحين', 'الان', 'اليوم', 'ولا', 'اذا',
            'هذا', 'هذي', 'هذه', 'هاي', 'اقدر', 'نقدر', 'تقدر', 'عليه', 'عليها', 'متوفر', 'متوفرة', 'موجود',
            'يوجد', 'اللي', 'زين', 'حلو', 'سمحت', 'منتج', 'منتجات', 'قطعة', 'قطع', 'نوع', 'انواع', 'عطني',
            'ورني', 'اشوف', 'ايضا', 'بعد', 'غير', 'واحد', 'شيء', 'مقاس', 'مقاسات', 'سعر', 'بكم',
            'مرحبا', 'هلا', 'السلام', 'سلام', 'عليكم', 'صباح', 'الخير', 'مساء', 'اهلا',
            'لارج', 'ميديم', 'ميديوم', 'سمول', 'دينار', 'دنانير', 'ارخص', 'رخيص', 'اقل', 'تحت', 'دون', 'حدود', 'بحدود',
            'the', 'and', 'you', 'have', 'has', 'had', 'are', 'was', 'for', 'want', 'wanna', 'need', 'any', 'with',
            'from', 'show', 'some', 'something', 'anything', 'please', 'pls', 'looking', 'look', 'got', 'get', 'its',
            'there', 'here', 'your', 'what', 'where', 'when', 'how', 'can', 'could', 'would', 'will', 'this', 'that',
            'these', 'those', 'which', 'they', 'them', 'their', 'does', 'did', 'mine', 'our', 'sell', 'buy', 'stock',
            'available', 'availability', 'size', 'sizes', 'price', 'prices', 'much', 'cost', 'colour', 'color',
            'one', 'ones', 'like', 'also', 'just', 'only', 'all', 'really', 'very', 'about', 'tell', 'give', 'see',
            'find', 'store', 'shop', 'online', 'item', 'items', 'product', 'products', 'piece', 'pieces', 'thing',
            'things', 'other', 'another', 'more', 'same', 'good', 'nice', 'best', 'great', 'new', 'talk', 'someone',
            'help', 'question', 'hi', 'hello', 'hey', 'sporta', 'سبورتا', 'small', 'medium', 'large', 'xxl', 'xxxl',
            '2xl', '3xl', 'kd', 'kwd', 'dinar', 'dinars', 'fils', 'under', 'below', 'less', 'than', 'cheap',
            'cheaper', 'cheapest', 'max',
            // The words a price question is made of ("the most expensive piece in the shop", «مو غالي», «ارخص قطعة تبيعونها»).
            'expensive', 'inexpensive', 'affordable', 'pricey', 'priciest', 'dearest', 'most', 'least', 'lowest', 'highest', 'priced',
            'اغلي', 'الاغلي', 'غالي', 'غاليه', 'المحل', 'محل', 'محلكم', 'المتجر', 'متجر', 'متجركم', 'تبيعونها', 'تبيعونه', 'تبيعوها', 'معقول',
            // THE WORDS A BUDGET IS MADE OF (round three, finding 12): "my budget is 10 KD", "around 10 KD", "between 10 and 15",
            // «ميزانيتي ١٠», «تقريبا ١٠», «بين ٥ و١٠» - read by assistant_query, and not products. As free words they were on no
            // card and every budget search ended "I could not find anything in the shop".
            'budget', 'around', 'roughly', 'approximately', 'approx', 'between', 'within', 'maximum', 'upto',
            'ميزانيتي', 'ميزانيه', 'الميزانيه', 'تقريبا', 'حوالي', 'نحو', 'بين', 'اقصى', 'لحد',
            // A restock question names no product: "when will it be back in
            // stock" found the BACKpack. ("restock" itself stays a word, so
            // "when will you restock XL" is not read as a bare size.)
            'back', 'again', 'soon',
            // "What do you have / sell" is made of these, and names nothing:
            // the router sends it to the shelf (assistant_route).
            'everything', 'catalog', 'catalogue', 'collection', 'range', 'carry', 'selling', 'sells',
            'شعندكم', 'تبيعون', 'تبيع', 'تبيعو', 'منتجاتكم', 'بضاعه', 'بضاعتكم', 'تشكيله', 'تشكيلتكم', 'وريني',
            'الموجود', 'المتوفر',
            // Praise is not a product. "comfy leggings" is leggings, and as a
            // free word "comfy" would be on no card and turn a real match
            // into "not exactly what you asked for" (found_other).
            'cute', 'comfy', 'comfortable', 'pretty', 'beautiful', 'stylish', 'cool', 'awesome', 'lovely',
            'حلوه', 'جميل', 'جميله', 'مريح', 'مريحه', 'كشخه', 'كشخ', 'كاشخ', 'روعه',
            // HOW KUWAIT ASKS TO BUY. None of these is a product, and round two
            // read each as a word missing from the top card: «ابي اشتري ليقنز»,
            // «عطوني ليقنز», «تكفون عندكم ليقنز», "do you guys sell shorts",
            // MSA «هل لديكم», and Arabizi "3indkum leggings?".
            'اشتري', 'نشتري', 'اطلب', 'نطلب', 'عطوني', 'اعطني', 'تعرضون', 'تعرض', 'محتاج', 'محتاجه', 'لديكم', 'لديك',
            'تكفون', 'تكفى', 'سمحتو', 'سمحتي', 'ضروري', 'شفت', 'شفتها', 'حصلت', 'بنفس', 'ابغي', 'اريده', 'ابيها',
            // ("sister", "mum" and "mom" were here: they now say who a gift is for, with «اختي» and «امي».)
            'guys', 'asap', 'order', 'daughter', 'son', 'friend', 'like', 'buy', 'purchase',
            'abi', 'abgha', '3indkum', '3indkom', '3ndkm', '3ndkom', '3ndkum', 'endkom', 'fi', 'fe', 'wain', 'wen', 'el',
            'shno', 'shnu',
            // A courtesy is not a product (assistant_route reads the thanks first).
            'thanks', 'thank', 'thx', 'tnx', 'thnx', 'thanx', 'cheers', 'appreciate', 'shukran', 'shokran', 'mashkoor',
            'شكرا', 'مشكور', 'يعطيك', 'العافيه', 'تسلم', 'يسلمك', 'ماقصرت', 'ثانكس', 'ثانكيو', 'يعافيك',
            // THE SMALL WORDS OF A KUWAITI SENTENCE (2026-12-22): «خاطري بليقنز حق النادي», «حصلولي جاكيت شوي ثقيل», «عطنا
            // وحده خوش». None of these names a product, and each was a word no card carries.
            'خاطري', 'باللون', 'بلون', 'نبي', 'نبغي', 'ودنا', 'ابغاه', 'ابغاها', 'يبيلي', 'ييب', 'ييبلي', 'ييبوا', 'ييبولي', 'حصلي', 'حصلولي', 'دورلي', 'دوروا', 'ادور',
            'طلعلي', 'طلعولي', 'عطنا', 'عطيني', 'وروني', 'ورونا', 'وريه', 'علمني', 'علموني', 'خبرني', 'خبروني', 'قولي', 'قولوا', 'منكم', 'معاكم',
            'اكو', 'ماكو', 'حقت', 'مال', 'مالت', 'عشان', 'علشان', 'شوي', 'شويه', 'وايد', 'حيل', 'كلش', 'مره', 'يعني', 'تري', 'تره', 'صج',
            'يلا', 'يالله', 'انزين', 'خوش', 'زينه', 'حلوين', 'جذي', 'هذاك', 'هذيك', 'ذاك', 'هالحين', 'توني', 'وحده', 'وحدتين', 'ثنتين',
            'عليك', 'امر', 'هنت', 'يخليك', 'يحفظك', 'حبيبي', 'حبيبتي', 'الغالي', 'سايز', 'السايز', 'مناسب', 'شكثر', 'اشكثر', 'شقد', 'شكد',
        ]),
        // Words that mean "sportswear" and nothing narrower. A message made
        // only of these is a request for the shelf, not a failed search —
        // otherwise the shop would say it does not carry gym clothes.
        'generic' => $set([
            'ملابس', 'لبس', 'رياضي', 'رياضية', 'رياضة', 'جيم', 'تمرين', 'تمارين', 'ركض', 'جري', 'بالغين', 'للبالغين',
            'كبار', 'هدوم', 'اهدوم', 'نادي', 'قيم', 'رياضه', 'clothes', 'clothing', 'wear', 'activewear', 'sportswear', 'sport', 'sports', 'sporting', 'gym', 'workout',
            'training', 'outfit', 'fitness', 'exercise', 'running', 'jogging', 'yoga', 'adult', 'adults',
        ]),
        // Things Sporta does not sell today — every word checked against the
        // catalogue (no product name or category holds one) and the category
        // list (Women, Men, Sporta Outlet, Accessories). Hoodies were
        // here, and are carried. Only consulted when the catalogue did not
        // find the word itself: a hit on a product named after it always
        // wins, so the day the owner adds shoes, shoes are found and this
        // list says nothing.
        'unstocked' => $set([
            'shoe', 'shoes', 'sneaker', 'sneakers', 'trainers', 'boot', 'boots', 'sock', 'socks', 'protein',
            'supplement', 'supplements', 'mat', 'swimwear', 'swimsuit', 'tracksuit', 'ticket', 'tickets', 'تذكره', 'تذاكر',
            'bottle', 'حذاء', 'احذية', 'جزمة', 'جزم', 'كوتش', 'جوارب', 'شراب', 'شرابات', 'بروتين', 'مكملات',
            'مايوه', 'تراكسوت', 'شوز', 'سنيكرز',
            // «بدلة رياضية» is a tracksuit (stemmed «بدل»), never the returns
            // verb — that one is routed long before search.
            'بدلة', 'بدلات',
            // What Kuwait calls the things the shop does not sell (2026-12-22): «نعال», «زنوبه», «دلاغ» (socks), «نفنوف» (a dress),
            // «طنباخيه» (a ball), «قلفزات» (gloves), «غرشه» (a bottle). As free words they were "I found nothing", and nobody was
            // told the shop does not carry them.
            'نعال', 'نعلة', 'نعل', 'زنوبة', 'زنوبات', 'شحاطة', 'شحاطات', 'شبشب', 'صندل', 'صنادل', 'جوتي', 'جواتي', 'دلاغ', 'دلاغات', 'دلاقات',
            'دلاغة', 'نفنوف', 'نفانيف', 'فستان', 'فساتين', 'دراعة', 'دراعات', 'تنورة', 'تنانير', 'دشداشة', 'دشاديش', 'بشت', 'غترة', 'شماغ',
            'عباية', 'عبايات', 'عبي', 'شيلة', 'ملفع', 'ملافع', 'حجاب', 'حجابات', 'نقاب', 'بجامة', 'بجامات', 'بجايم', 'بيجامة', 'بكيني',
            'ملابسداخليه', 'بوكسر', 'بوكسرات', 'نظارة', 'نظارات', 'عطر', 'عطور', 'دمبل', 'دمبلز', 'دمبلات', 'اثقال', 'تردميل', 'حبلنط', 'طنباخية',
            'طمباخية', 'قفاز', 'قفازات', 'قلفزات', 'جلفزات', 'غرشة', 'مطارة', 'شيكر', 'مضرب', 'مضارب',
            // Gift cards: folded to one word by assistant_prefold. "do you sell
            // gift cards" was answered with the payment methods.
            'giftcard', 'جفتكارد',
        ]),
    ];
}

// BRANDS AND TEAMS THE SHOP DOES NOT CARRY — an explicit list, checked
// against the catalogue (no product or brand row holds one). They are the one
// kind of leftover word search can prove is missing: "nike shorts" are shorts,
// and not Nike's, so the reply says it does not have exactly that
// (found_other) and staff hear of the demand. Any OTHER word that is on no
// card — "asap", «تكفون», "cotton", «خصر عالي» — proves nothing, because the
// catalogue's names record type and colour only, so it keeps "Here is what I
// found". Round two said «ما عندنا اللي طلبته بالضبط» to every such word.
function assistant_other_brand_words(): array
{
    return ['nike', 'adidas', 'puma', 'reebok', 'under armour', 'under armor', 'underarmour', 'lululemon', 'asics',
            'new balance', 'fila', 'skechers', 'jordan', 'jordans', 'champion', 'columbia', 'north face', 'decathlon',
            'alo yoga', 'hilal', 'al hilal', 'nassr', 'al nassr', 'ittihad', 'real madrid', 'barcelona', 'barca',
            'liverpool', 'arsenal', 'chelsea', 'man united', 'manchester', 'juventus', 'psg', 'bayern', 'ac milan',
            'نايكي', 'نايك', 'اديداس', 'ريبوك', 'بوما', 'اندر ارمر', 'لولوليمون', 'اسيكس', 'نيو بالانس', 'سكيتشرز',
            'جوردن', '^الهلال', '^هلال', '^النصر', '^الاتحاد', 'ريال مدريد', 'برشلونه', 'برشلونة', 'ليفربول',
            'ارسنال', 'تشيلسي', 'مانشستر', 'يوفنتوس', 'بايرن', 'القادسيه'];
}

// 2026-12-28: BRANDS THE SHOP HAS LISTED BEFORE. The site's own code still names them, and the catalogue may or may not hold
// one of their products today. "Do you have Gymshark?" was answered "nothing in the shop matches that", and "gymshark
// leggings" with "Here is what I found:" over another brand's leggings. Never a fixed "we do not carry it": the catalogue on
// sale today decides (assistant_brand_gone). The key is the brand's own token in the catalogue, the list is how it is typed.
function assistant_past_brands(): array
{
    return ['gymshark' => ['gymshark', 'gym shark', 'جيم شارك', 'جيمشارك', 'جم شارك', 'جمشارك'],
            'rheo'     => ['rheo']];
}

// True when the message names one of those brands and no product on sale today carries it.
function assistant_brand_gone(array $cat, string $t): bool
{
    foreach (assistant_past_brands() as $token => $typed) {
        if (isset($cat['brands'][$token]) || !assistant_has($t, $typed)) continue;
        // A piece on sale that carries the brand in its NAME («Gymshark Phone Strap») with no brand tag on it: the brand is
        // in the shop. "Not in the shop right now" was said over that very piece's card.
        foreach ($cat['rows'] ?? [] as $p) if (in_array($token, $p['_tok'] ?? [], true)) continue 2;
        return true;
    }
    return false;
}

// 2026-12-28: HOW A BRAND ON SALE IS TYPED IN ARABIC when the owner entered its Arabic name in Latin letters. AHED's Arabic
// name in the catalogue is "AHED", so «عهد», «ليقنز عهد» and «شنو عندكم من عهد» found nothing or lost the brand. Only what a
// shopper types is widened: the name shown on a card stays the owner's. Used only for a brand that has a product on sale.
function assistant_brand_aliases(): array
{
    return ['ahed' => ['عهد']];
}

// A size the shopper named, as the shop stores it (STORE_SIZES), or null.
// Not "xs" (the shop has none), and never the s of "women's" or the m of
// "I'm" — the apostrophe is the guard, and normalise has already folded the
// iPhone's curly one into it.
function assistant_size_token(string $f): ?string
{
    // "XS" too: the shop has none, and "black leggings size xs" was the size
    // guide instead of "not in that size, here are the closest". And never the
    // m of "i m" typed without its apostrophe ("hi i m new here").
    if (preg_match("/(?<![\\p{L}\\p{N}'])(5xl|4xl|3xl|2xl|xxxl|xxl|xl|xxs|xs|s|(?<!\\bi )m|l)(?![\\p{L}\\p{N}'])/u", $f, $m)) {
        return ['xxl' => '2XL', 'xxxl' => '3XL'][$m[1]] ?? strtoupper($m[1]);
    }
    if (preg_match('/(?<![\p{L}\p{N}])(small|medium|large|سمول|ميديم|ميديوم|لارج)(?![\p{L}\p{N}])/u', $f, $m)) {
        return ['small' => 'S', 'سمول' => 'S', 'medium' => 'M', 'ميديم' => 'M', 'ميديوم' => 'M',
                'large' => 'L', 'لارج' => 'L'][$m[1]];
    }
    return null;
}

/**
 * "the cheapest piece", «شنو اغلى قطعة عندكم»: 'low', 'high' or null. The superlative only: "why is it so expensive" is about a
 * price and "anything cheaper?" continues a search, and each has its own answer.
 */
function assistant_price_extreme(string $t): ?string
{
    $thing = '(?:شي|شيء|قطعه|قطعة|حاجه|منتج|وحده|واحد|سعر|ما\s)';
    if (preg_match('/(?<![a-z])(?:cheapest|least expensive|lowest[- ]priced?|lowest price)(?![a-z])|(?<!\p{L})(?:ال)?ارخص\s+' . $thing . '|(?<!\p{L})الارخص(?!\p{L})/u', $t) === 1) return 'low';
    if (preg_match('/(?<![a-z])(?:most expensive|priciest|dearest|highest[- ]priced?|highest price)(?![a-z])|(?<!\p{L})(?:ال)?اغل[يى]\s+' . $thing . '|(?<!\p{L})الاغل[يى](?!\p{L})/u', $t) === 1) return 'high';
    return null;
}

/** The colours a shopper may name, as they are said back: [English, Arabic]. */
const ASSISTANT_COLOUR_NAMES = ['black' => ['black', 'أسود'], 'navy' => ['navy', 'كحلي'], 'grey' => ['grey', 'رمادي'], 'red' => ['red', 'أحمر'], 'green' => ['green', 'أخضر'], 'brown' => ['brown', 'بني'],
    'white' => ['white', 'أبيض'], 'pink' => ['pink', 'وردي'], 'purple' => ['purple', 'بنفسجي'], 'blue' => ['blue', 'أزرق'], 'yellow' => ['yellow', 'أصفر'], 'orange' => ['orange', 'برتقالي'],
    'beige' => ['beige', 'بيج'], 'gold' => ['gold', 'ذهبي'], 'silver' => ['silver', 'فضي'], 'maroon' => ['maroon', 'عنابي'], 'turquoise' => ['turquoise', 'تركواز']];

/** The colours the shop has pieces of right now, the commonest first: [key => [English, Arabic]]. */
function assistant_colours_here(array $cat): array
{
    $n = [];
    foreach ($cat['rows'] as $p) if ($p['_in_stock']) foreach (array_keys($p['_colour']) as $c) $n[$c] = ($n[$c] ?? 0) + 1;
    arsort($n);
    return array_intersect_key(array_replace(array_fill_keys(array_keys($n), null), ASSISTANT_COLOUR_NAMES), $n);
}

/** What a message asks of the pieces it names: 'price', 'sizes', or null. */
function assistant_search_asks(string $t): ?string
{
    if (preg_match('/(?<![a-z])(?:how much|what(?:\'s| is) the price|price of|prices? for|the price|cost of|how many (?:kd|dinars?))(?![a-z])|(?<!\p{L})(?:بكم|بجم|كم سعر|كم السعر|كم سعره|كم سعرها|سعره|سعرها|سعرهم|اسعاره|اسعارها|كم يكلف|كم تكلف|كم قيمه|كم قيمته|كم حقه|كم حقها)(?!\p{L})/u', $t) === 1) return 'price';
    if (preg_match('/(?<![a-z])(?:bestseller|(?:best|top)[- ]?sell(?:er|ers|ing)|most popular|sells? (?:the )?most)(?![a-z])|(?:ال)?اكثر\s+(?:مبيع|مبيعا|طلب|طلبا|شي ينباع)|الاكثر مبيع/u', $t) === 1) return 'best';
    if (preg_match('/(?<![a-z])(?:wash|washes|washing|washed|shrinks?|shrunk|dryer|tumble|iron|ironing|bleach|fades?)(?![a-z])|(?<!\p{L})(?:يصغر|تصغر|يكش|تكش|ينكمش|تنكمش|اغسل|اغسله|اغسلها|غسلت|غسلته|غسلتها|ينغسل|تنغسل|الغسيل|غسيل|مجفف|نشافه|اكوي|اكويه|يبهت|تبهت)(?!\p{L})/u', $t) === 1) return 'care';
    if (preg_match('/(?<![a-z])(?:what|which) sizes?(?![a-z])|(?<![a-z])sizes? (?:are |is )?(?:left|available|in stock|do you have|you have|does it come)|(?<![a-z])(?:available|remaining) sizes?(?![a-z])|comes? in (?:what|which) sizes?|(?<!\p{L})(?:شنو|اي|ايش|وش|شو)\s+(?:ال)?مقاسات?|(?<!\p{L})(?:ال)?مقاسات\s+(?:ال)?(?:متوفره|موجوده|باقيه|الباقيه)|مقاساته|مقاساتها|مقاساتهم/u', $t) === 1) return 'sizes';
    return null;
}

// What a message asks for, as search reads it: the concepts it names, the
// words left over, a size, a budget, and whether it wants the cheapest.
function assistant_query(string $text): array
{
    $t = assistant_normalise($text);
    $f = assistant_prefold($t);
    $v = assistant_vocab();
    // "NOT TIGHT" IS NOT "TIGHTS". "something for running, not tight" was read as leggings (tights), the one piece that was
    // ruled out. A negated "tight", and the words for a loose cut, ask for pieces that do not cling; they are taken out of the
    // words that are searched.
    $loose = false;
    $f = preg_replace_callback('/(?<![\p{L}\p{N}])(?:(?:not|nothing|no|isn\'t|aren\'t|without being)\s+(?:too\s+|so\s+|very\s+|that\s+|super\s+|skin\s*)?(?:tight|tights|fitted|clingy|skin ?tight)|non[- ]tight|loose(?:r|[- ]fit(?:ting)?)?|baggy|roomy|relaxed fit|oversized?)(?![\p{L}\p{N}])'
        . '|(?<![\p{L}\p{N}])(?:(?:مو|مب|مش|موب|غير|بدون|ما ابي|ما ابيه|ما ابيها|مابي)\s+(?:شي\s+)?(?:ضيق|ضيقه|لاصق|لاصقه|ماسك|ماسكه|مخصر|مخصره)|واسع|واسعه|وسيع|وسيعه|فضفاض|فضفاضه)(?![\p{L}\p{N}])/u',
        function () use (&$loose) { $loose = true; return ' '; }, $f) ?? $f;
    // "Is it tight?", "too tight": the adjective, never the garment (that one is "tights").
    $f = preg_replace('/(?<![a-z])tight(?![a-z])/', ' ', $f) ?? $f;
    $extreme = assistant_price_extreme($f);
    $q = ['t' => $t, 'seq' => [], 'type' => [], 'colour' => [], 'gender' => [], 'free' => [], 'generic' => false,
          'unstocked' => false, 'unstocked_words' => [], 'colour_words' => [],
          'size' => assistant_size_token($f), 'max' => null, 'min' => null, 'loose' => $loose, 'low' => $extreme === 'low', 'dear' => $extreme === 'high',
          // «مو غالي», "not too expensive", "affordable": the cheaper pieces first, as "cheap" always meant.
          'cheap' => (bool) preg_match('/(?<![a-z])(?:cheap|cheaper|cheapest|inexpensive|affordable|budget[- ]friendly|low[- ]priced?|least expensive|not (?:too |so |that |very )?(?:expensive|pricey))(?![a-z])|ارخص|رخيص|(?:مو|مب|مش|موب|غير)\s+غالي|سعر(?:ه|ها)?\s+(?:زين|معقول|حلو|مناسب)/u', $f)];
    // A budget: "under 5 kd", «أقل من ١٠ دينار». Digits are already ASCII. ROUND THREE (finding 12), in the order the shopper
    // means them:
    //   * "between 10 and 15", "from 10 to 15", "10-15 kd", «بين ١٠ و١٥» - BOTH bounds (min and max), inclusive;
    //   * "under / below / less than / cheaper than 10", «اقل من ١٠», «تحت ١٠», «دون ١٠» - STRICTLY less: 10.000 KD is not
    //     "under 10 KD", and the sweatshirt at exactly 10.000 was shown (max is one fil short of the number);
    //   * "up to / within / at most / max 10", "my budget is 10", "budget 10 kd", «بحدود ١٠», «ميزانيتي ١٠», «بـ ١٠ دنانير» -
    //     10 is the ceiling (inclusive);
    //   * "around / about / roughly / approximately 10", «تقريبا ١٠» - a band of a fifth either side.
    // Fils are kept in whole numbers; the product's price is read as fils too (assistant_catalogue).
    $num = '(\d+(?:\.\d+)?)';
    $unit = '\s*(?:kd|kwd|dinars?|دينار|دنانير|د\.?ك)';
    $kd = fn (string $x): int => (int) round((float) $x * 1000);
    if (preg_match('/(?<![\p{L}\p{N}])(?:between|from|بين|من)\s*' . $num . '\s*(?:kd|kwd|dinars?|دينار|دنانير|د\.?ك)?\s*(?:and|to|till|until|-|و|الى|الي|لين|لحد)\s*' . $num . '(?![\d.])/u', $f, $m)
        || preg_match('/(?<![\p{L}\p{N}.])' . $num . '\s*(?:kd|kwd|dinars?|دينار|دنانير|د\.?ك)?\s*(?:-|to|الى|الي)\s*' . $num . '\s*(?:kd|kwd|dinars?|دينار|دنانير|د\.?ك)/u', $f, $m)) {
        $lo = $kd($m[1]);
        $hi = $kd($m[2]);
        if ($lo > $hi) [$lo, $hi] = [$hi, $lo];
        $q['min'] = $lo;
        $q['max'] = $hi;
    } elseif (preg_match('/(?:under|below|less than|cheaper than|lower than|اقل من|ارخص من|تحت|دون)\s*' . $num . '/u', $f, $m)) {
        $q['max'] = max(0, $kd($m[1]) - 1);
    } elseif (preg_match('/(?:up to|بحدود|حدود)\s*' . $num . '/u', $f, $m)
        // "budget 10", «ميزانيتي ١٠»: the word itself says it is money. "within 24 hours" is not a price, so the words that are
        // also used for time need the currency after the number.
        || preg_match('/(?:budget(?:\s+is|\s+of)?|ميزانيتي|ميزانيه|الميزانيه)\s*(?:is|of|around|about)?\s*' . $num . '/u', $f, $m)
        || preg_match('/(?:within|at most|no more than|not more than|maximum|max|اقصى|لحد)\s*(?:is|of)?\s*' . $num . $unit . '/u', $f, $m)
        || preg_match('/(?<![\p{L}\p{N}])ب\s*' . $num . $unit . '/u', $f, $m)) {
        $q['max'] = $kd($m[1]);
    } elseif (preg_match('/(?:around|about|roughly|approximately|approx|تقريبا|حوالي|نحو)\s*' . $num . $unit . '/u', $f, $m)) {
        $mid = $kd($m[1]);
        $q['min'] = (int) round($mid * 0.8);
        $q['max'] = (int) round($mid * 1.2);
    }
    foreach (preg_split('/[^\p{L}\p{N}]+/u', $f, -1, PREG_SPLIT_NO_EMPTY) ?: [] as $w) {
        $w = assistant_stem($w);
        // Every word in the order it was typed, for assistant_line_named: whether
        // a line's name sits NEXT TO a kind of garment.
        $q['seq'][] = $w;
        // Three letters or more. Two-letter words matched INSIDE product names:
        // «ما» is in «رمادي», so "my order has not arrived" got grey leggings —
        // and, because cards came back, no member of staff was ever told.
        if (mb_strlen($w) < 3 || ctype_digit($w) || isset($v['stop'][$w])) continue;
        if (isset($v['generic'][$w])) { $q['generic'] = true; continue; }
        $c = assistant_concepts_of($w, true);
        if ($c) {
            foreach ($c as [$g, $k]) {
                $q[$g][$k] = true;
                // The colour AS TYPED, as well as the colour it names: "taupe"
                // is brown, but the three pieces called Taupe should lead the
                // two called Coffee Brown (assistant_score).
                if ($g === 'colour') $q['colour_words'][] = $w;
            }
            continue;
        }
        if (isset($v['unstocked'][$w])) { $q['unstocked'] = true; $q['unstocked_words'][] = $w; }
        $q['free'][] = $w;
    }
    // A SHOE SIZE: a number from 36 to 48 beside "size" / «مقاس» / «سايز» and no garment named. The shop's sizes are letters
    // (S to 3XL), so this is a size of something it does not sell. Counted as the unstocked word "shoe" (and a free word, so
    // the query is not read as "browse") - "do you have size 42?" is then "we do not carry that", not the size guide.
    if (!$q['type'] && !$q['unstocked']
        && preg_match('/(?:size|sizes|مقاس|سايز|no\.?|number|رقم)\s*(?:is\s+)?(?:3[6-9]|4[0-8])(?![\d.])|(?<![\d.])(?:3[6-9]|4[0-8])\s*(?:size|مقاس|سايز)/u', $f) === 1) {
        $q['unstocked'] = true;
        $q['unstocked_words'][] = 'shoe';
        $q['free'][] = 'shoe';
    }
    $q['free'] = array_values(array_unique($q['free']));
    $q['colour_words'] = array_values(array_unique($q['colour_words']));
    return $q;
}

// --------------------------------------------------------------------- tools
//
// Each returns [reply, data] — data being anything the widget can render as
// something better than a sentence (an order card, a row of products).

//
// Returns [reply, data, escalate]. `escalate` is null for an ordinary answer, and
// a contact topic ('not_received', 'late_order') when the order itself says a
// person must look — the widget still gets the order card and intent
// order_status; assistant_answer sends the handoff.
//
// $complaint is "the customer says it did not come / is late". It changes two
// things. With no number: the request for it also says what to do WITHOUT one,
// and makes no 24-hour promise to someone who says that hour has passed. With a
// DELIVERED order: it is a dispute — the courier says delivered and the customer
// says nothing came — not "delivered, you have 14 days to return it".
// The status of an order (stage, payment, delivery, late), for the shopper who holds BOTH its number and the phone
// recorded at checkout (owner decision 2026-12-31: "yes", after the review found the number alone was enough to read an
// order's amount, payment method and time). Without the phone, or with one that does not match, nothing of the order is
// said: the same fixed sentences as before, so no caller can tell a wrong phone from an unknown number. Callers that compare
// the reply with a stage sentence (refund, cancelled) simply get the phone sentence and fall through.
function assistant_order(PDO $db, array $cfg, ?string $track, bool $ar, bool $eta = false, bool $complaint = false, ?string $phone = null): array
{
    if ($track === null) {
        // "When will my order arrive?" with no number used to get only "send
        // me your order number" — a timing question answered with no time,
        // while «متى يوصل الطلب» (no "my") got the 24 hours. The split followed
        // the possessive, not the language. Now both hear the promise.
        $key = $complaint ? 'ask_track_missing' : ($eta ? 'ask_track_eta' : 'ask_track');
        return [assistant_canned($cfg, $key, $ar), null, null];
    }
    if ($phone === null) {
        return [$ar
            ? 'ابعت رقم الهاتف اللي عطيتنا إياه وقت الطلب مع رقم الطلب، وأقولك وين وصل طلبك.'
            : 'Send the phone number you gave at checkout with the order number, and I will tell you where the order stands.', null, null];
    }
    // A wrong pair is tried against the same counter as the returns check (12 a minute a client), so the number cannot be
    // walked through faster than the Returns page allows.
    if (!store_rate_limit_hit($db, 'order_lookup', store_client_identity(), 12, 60)['allowed']) {
        return [$ar
            ? 'طلبات كثيرة في دقيقة واحدة. جرّب بعد دقيقة، أو افتح صفحة الإرجاع.'
            : 'Too many checks in one minute. Try again in a minute, or open the Returns page.', null, null];
    }
    $q = $db->prepare('select track_id, customer_phone, amount, payment_status, payment_method,
                              fulfilment_status, created_at, timestampdiff(HOUR, created_at, now()) as age_hours,
                              timestampdiff(HOUR, fulfilled_at, now()) as delivered_hours
                       from orders where track_id = ?');
    $q->execute([$track]);
    $o = $q->fetch();
    // A phone that does not match gets the same sentence as an unknown number: it does not say the order exists.
    if (!$o || store_phone((string) $o['customer_phone']) !== $phone) {
        // NOT "your order is on its way". An order number that does not exist
        // is usually a typo, and saying so is the useful answer.
        //
        // A FIXED SENTENCE, with no number echoed back. It used to quote the
        // number the visitor typed, which made every invented SP token a NEW
        // sentence — and every new sentence is a new signature, i.e. a paid
        // synthesis anyone could mint in a loop. It also promised "a colleague
        // will follow up" if they sent a phone number; nothing stored the
        // number, so the next message was answered "I did not follow that".
        return [assistant_canned($cfg, 'no_order', $ar), null, null];
    }

    $paid = $o['payment_status'] === 'paid';
    $ful  = (string) $o['fulfilment_status'];
    $escalate = null;
    // HOW LONG IS TOO LONG. The stage lines promise "within 24 hours" and "on its
    // way", and said so of an order six days old — a stuck order was reassured
    // instead of looked at. Past `assistant_late_hours` (48 by default; the
    // promise is 24 and a day of slack is the courier's) a packed, shipped or
    // not-yet-started order is LATE: no promise, a way to reach a person, and a
    // handoff. Read from the database's own clock, like created_at.
    // FLOOR 24 (Sporta AI scan F10): the stage lines promise 24 hours, and a setting of 1 made every order "late" and e-mailed the staff about each.
    $lateHours = store_config_int($cfg['assistant_late_hours'] ?? null, 48, 24, PHP_INT_MAX);   // '' or junk is the default 48, not the floor (config-5)
    $late = (int) ($o['age_hours'] ?? 0) >= $lateHours;
    // The wording is driven by BOTH columns, because they answer different
    // questions and a customer feels the difference: an unpaid order is not
    // late, it is unfinished, and telling them it is "being prepared" would
    // send them to wait for a parcel that will never be packed.
    //
    // CANCELLED FIRST, whatever the payment state. Staff can cancel from the
    // admin, and 'cancelled' matched no branch, so it fell to "being prepared,
    // delivery within 24 hours" — the customer who cancelled was told it was
    // on its way.
    //
    // REFUNDED AND VOIDED BEFORE ALL OF THAT (Sporta AI scan F4, 2026-11-18). refunds.mysql.sql made these two payment states real: the
    // owner records a refund or a void made in the KPay portal. Neither is 'paid', so a refunded order fell to stage_unpaid ("payment is
    // not confirmed ... if money was taken, WhatsApp us") - the opposite of what happened to a customer whose money went back. Said first,
    // whatever the fulfilment column holds, because a refunded order that was already delivered is still a refunded order.
    $pay = (string) $o['payment_status'];
    if ($pay === 'refunded') {
        $line = assistant_canned($cfg, 'stage_refunded', $ar);
    } elseif ($pay === 'voided') {
        $line = assistant_canned($cfg, 'stage_voided', $ar);
    } elseif ($ful === 'cancelled') {
        $line = assistant_canned($cfg, 'stage_cancelled', $ar);
    } elseif (!$paid && $o['payment_method'] !== 'cod') {
        $line = assistant_canned($cfg, 'stage_unpaid', $ar);
    } elseif ($ful === 'delivered') {
        if ($complaint) {
            $line = assistant_canned($cfg, 'not_received', $ar);
            $escalate = 'not_received';
        } else {
            // THE 14 DAYS RUN FROM DELIVERY, so they can be over (round three, finding 19). stage_delivered promises "you have 14
            // days from delivery to return"; said of an order delivered 68 days ago it was a promise this customer's own order
            // cannot keep, and the shop would refuse at pickup or honour something its Returns page does not say. Past the window
            // the line makes no promise and says where to write. The delivery stamp is fulfilled_at. An order delivered before the
            // stamp existed has none; it is judged by the date it was PLACED, with a week's grace for the delivery itself (the
            // window is surely over for an order placed three weeks ago, and not surely over for one placed 20 days ago).
            // The window is the owner's (settings.returns_policy), read into $cfg['_returns'] by assistant_answer.
            $winDays = (int) ($cfg['_returns']['window_days'] ?? 2);
            if ($winDays < 1 || $winDays > 60) $winDays = 2;
            $windowOver = $o['delivered_hours'] !== null
                ? (int) $o['delivered_hours'] >= $winDays * 24
                : (int) ($o['age_hours'] ?? 0) >= ($winDays + 7) * 24;
            $line = assistant_canned($cfg, $windowOver ? 'stage_delivered_old' : 'stage_delivered', $ar);
        }
    } elseif ($late) {
        $line = assistant_canned($cfg, 'stage_late', $ar);
        $escalate = 'late_order';
    } elseif ($ful === 'shipped' || $ful === 'dispatched') {
        $line = assistant_canned($cfg, 'stage_shipped', $ar);
    } elseif ($ful === '' || $ful === 'unfulfilled' || $ful === 'pending') {
        // A cash-on-delivery order is placed but nobody has started on it yet.
        // This used to fall through to "being prepared", which is a claim about
        // work that has not begun and was shown for a month-old order.
        $line = assistant_canned($cfg, 'stage_received', $ar);
    } else {
        $line = assistant_canned($cfg, 'stage_packing', $ar);
    }

    return [$line, [
        'kind'    => 'order',
        'track'   => $o['track_id'],
        'amount'  => number_format((float) $o['amount'], 3, '.', ''),
        'paid'    => $paid,
        'method'  => $o['payment_method'],
        'stage'   => $ful,
        'placed'  => $o['created_at'],
    ], $escalate];
}

// THE CATALOGUE, LOADED ONCE AND COMPARED IN PHP.
//
// Not LIKE in SQL any more: MariaDB does not fold Arabic the way normalise
// does, and a LIKE cannot rank. 46 rows today and ?r=products already hands
// the whole catalogue to every visitor, so this exposes nothing and costs
// about a millisecond. Each row carries what search and the shelf need: its
// words, its concepts, its live price (store_effective_price — the number
// checkout charges), and whether anything is left to buy.
function assistant_catalogue(PDO $db): array
{
    static $cache = [];
    $id = spl_object_id($db);
    if (isset($cache[$id])) return $cache[$id];
    $rows = $db->query(
        'select p.id, p.slug, p.name_en, p.name_ar, p.price, p.sale_price, p.sale_starts_at, p.sale_ends_at,
                p.category, p.featured, p.featured_sort, p.created_at, p.brand_slug, p.image, p.images,
                p.desc_en, p.desc_ar,
                b.name_en as brand_en, b.name_ar as brand_ar,
                (select count(*) from product_variants v where v.slug = p.slug) as nvar,
                (select group_concat(v.size) from product_variants v where v.slug = p.slug and v.stock > 0) as sizes
           from products p
           left join brands b on b.slug = p.brand_slug and b.active = 1
          where p.active = 1'
    )->fetchAll();
    // Only what the shop lists (name, price, SKU, photo: product-listable.php): the assistant must not recommend a card the shopper cannot open.
    require_once __DIR__ . '/product-listable.php';
    $rows = store_filter_listable($db, $rows);
    // The fabric (products.fabric, added by fabric.mysql.sql): read only when the column exists, in its own literal query.
    if (store_column_exists($db, 'products', 'fabric')) {
        $fab = [];
        foreach ($db->query('select slug, fabric from products')->fetchAll() as $f) $fab[(string) $f['slug']] = $f['fabric'];
        foreach ($rows as &$p) $p['fabric'] = $fab[(string) $p['slug']] ?? null;
        unset($p);
    }
    $stop = assistant_vocab()['stop'];
    $brands = [];
    $brandToks = [];
    // The photograph each listed product shows in the shop (product-listable.php): its own image column when that names a
    // path under /images/products/, else the file named after the slug. Read once per request, for every row.
    $photoUrls = function_exists('store_product_photo_urls') ? store_product_photo_urls(array_column($rows, 'slug')) : [];
    foreach ($rows as &$p) {
        $p['_photo'] = $photoUrls[(string) $p['slug']] ?? null;
        $eff = store_effective_price($p);
        $p['_fils'] = $eff['fils'];
        $p['_sale'] = $eff['on_sale'];
        // The storefront's rule (ProductCard): sold out when it has sizes and
        // every size is out. Without this, three sold-out leggings filled the
        // top three slots, each with an Add button.
        $p['_sizes'] = ($p['sizes'] ?? null) !== null ? explode(',', (string) $p['sizes']) : [];
        // A size the shop does not sell (outside STORE_SIZES) is not one the card can offer, so it does not make the piece buyable.
        $p['_in_stock'] = (int) $p['nvar'] === 0 || assistant_card_sizes($p['_sizes']) !== [];
        $bt = [];
        if (($p['brand_slug'] ?? null) !== null && $p['brand_en'] !== null) {
            $alias = implode(' ', assistant_brand_aliases()[(string) $p['brand_slug']] ?? []);
            foreach (assistant_tokens($p['brand_en'] . ' ' . $p['brand_ar'] . ($alias !== '' ? ' ' . $alias : '')) as $tok) {
                if (mb_strlen($tok) >= 3 && !isset($stop[$tok])) {
                    $bt[] = $tok;
                    $brands[$tok][$p['brand_slug']] = true;
                }
            }
            $brandToks[$p['brand_slug']] = array_unique(array_merge($brandToks[$p['brand_slug']] ?? [], $bt));
        }
        $p['_tok'] = array_values(array_unique(array_merge(
            assistant_tokens($p['name_en'] . ' ' . $p['name_ar'] . ' ' . (string) $p['category']), $bt)));
        $p['_type'] = [];
        $p['_colour'] = [];
        foreach ($p['_tok'] as $tok) {
            foreach (assistant_concepts_of($tok) as [$g, $k]) {
                if ($g === 'type') $p['_type'][$k] = true;
                if ($g === 'colour') $p['_colour'][$k] = true;
            }
        }
        // Who it is for comes from the category, never the name. Outerwear
        // and accessories are for anyone.
        $p['_gender'] = in_array($p['category'], ['men', 'women'], true) ? $p['category'] : null;
    }
    unset($p);
    return $cache[$id] = ['rows' => $rows, 'brands' => $brands, 'brand_tokens' => $brandToks,
                          'lines' => assistant_line_names($db, $rows)];
}

// THE NAMES OF THE SHOP'S LINES AND BRANDS — the words that, missing from the
// top card, prove "we do not have exactly that" (found_other): "sculpt
// shorts" names a line that has no shorts. Not every word of every name:
// "Gymshark PHONE Strap" made "is there a phone pocket in the leggings" a
// claim that the leggings have none, which nothing here knows.
//
//   * the first word of each English name (Sculpt, Cloudsoft, Vanquish …);
//   * its Arabic spelling: the word every Arabic name of that line shares
//     (كلاودسوفت, not «ظهر» — "back", in only the two backpacks);
//   * every active brand's name, in both languages.
function assistant_line_names(PDO $db, array $rows): array
{
    $v = assistant_vocab();
    $plain = fn (string $t) => mb_strlen($t) >= 3 && !isset($v['stop'][$t]) && !isset($v['generic'][$t])
                               && !assistant_concepts_of($t);
    $lines = [];
    $arabic = [];
    foreach ($rows as $p) {
        $first = assistant_tokens((string) $p['name_en'])[0] ?? '';
        if ($first === '' || !$plain($first)) continue;
        $lines[$first] = true;
        $arabic[$first][] = array_values(array_unique(array_filter(assistant_tokens((string) $p['name_ar']), $plain)));
    }
    foreach ($arabic as $sets) {
        if (count($sets) >= 2) foreach (array_intersect(...$sets) as $t) $lines[$t] = true;
    }
    try {
        foreach ($db->query('select name_en, name_ar from brands where active = 1')->fetchAll() as $b) {
            foreach (assistant_tokens($b['name_en'] . ' ' . $b['name_ar']) as $t) if ($plain($t)) $lines[$t] = true;
        }
    } catch (Throwable $e) {
        // A shop without the brands table has no brand names to know.
    }
    return $lines;
}

// IS THIS WORD USED AS THE NAME OF A LINE, or as an ordinary word that happens
// to be one? The first word of every English product name is a "line" (Sculpt,
// Cloudsoft, Vanquish — and Energy, Define, Street, Flash, Denver, and the
// brand ATE), and a line word missing from the top card is the proof of "we do
// not have exactly that". But "leggings for high ENERGY workouts", "leggings
// that DEFINE my shape", "jacket for the STREET" and "leggings I ATE" use the
// same words as English, and were told "we do not have exactly that" over
// cards that fit, and logged as a failed search.
//
// A line is NAMED when it stands beside a kind of garment, a colour or who it is
// for ("sculpt shorts", "vanquish leggings", "black define jacket"), or is the
// only thing the message says ("sculpt?"). Two words apart is not beside.
function assistant_line_named(array $q, string $w): bool
{
    $seq = $q['seq'] ?? [];
    if (count($seq) <= 1) return true;
    $named = function (?string $tok): bool {
        if ($tok === null) return false;
        foreach (assistant_concepts_of($tok, true) as [$g]) if (in_array($g, ['type', 'colour', 'gender'], true)) return true;
        return false;
    };
    foreach ($seq as $i => $tok) {
        if ($tok !== $w) continue;
        if ($named($seq[$i - 1] ?? null) || $named($seq[$i + 1] ?? null)) return true;
    }
    return false;
}

// A free word against a product's words: equal, or the start of one when the
// word is long enough to mean something ("sculpt", «سكالبت»), or the END of a
// compound name ("soft" in Cloudsoft — found by the old LIKE search, lost when
// search moved to words). The compound must be at least three letters longer
// than the word, so this is a name built from it, not an inflection. Never
// anywhere else inside a word — that is how "tee" found the Steel Grey jacket.
function assistant_word_hit(array $productTokens, string $w): bool
{
    $n = mb_strlen($w);
    foreach ($productTokens as $pt) {
        if ($pt === $w) return true;
        if ($n >= 4 && (str_starts_with($pt, $w) || (str_ends_with($pt, $w) && mb_strlen($pt) >= $n + 3))) return true;
    }
    return false;
}

// Is this word in any product's words at all (assistant_word_hit, over the
// whole catalogue)?
function assistant_word_anywhere(array $cat, string $w): bool
{
    foreach ($cat['rows'] as $p) if (assistant_word_hit($p['_tok'], $w)) return true;
    return false;
}

// Is this product from one of the brands the shopper named? By its brand row,
// or by the brand's name sitting in its own name (Vanquish is both).
function assistant_brand_hit(array $p, array $named, array $cat): bool
{
    if (($p['brand_slug'] ?? null) !== null && isset($named[$p['brand_slug']])) return true;
    foreach (array_keys($named) as $slug) {
        foreach ($cat['brand_tokens'][$slug] ?? [] as $tok) if (in_array($tok, $p['_tok'], true)) return true;
    }
    return false;
}

// How well a product answers the question. Kind of garment and brand weigh
// most, then colour, then who it is for, then any other word it matches.
function assistant_score(array $p, array $q, array $free, array $brands, array $cat): int
{
    $s = 0;
    if ($q['type'] && array_intersect_key($p['_type'], $q['type'])) $s += 10;
    if ($brands && assistant_brand_hit($p, $brands, $cat)) $s += 10;
    if ($q['colour'] && array_intersect_key($p['_colour'], $q['colour'])) $s += 5;
    // The colour word itself in the name ranks its exact pieces first.
    foreach ($q['colour_words'] ?? [] as $w) if (assistant_word_hit($p['_tok'], $w)) $s += 4;
    if ($q['gender'] && $p['_gender'] !== null && isset($q['gender'][$p['_gender']])) $s += 3;
    // With no kind named, a word of the product's own name IS the kind: "pink
    // sculpt" led with the pink Naples bra (colour 9 against name 4) and said
    // "Here is what I found:" over it. The Sculpt pieces lead now, and the
    // reply says the colour is the part that is missing (found_colour).
    $nameWeight = $q['type'] ? 4 : 10;
    foreach ($free as $w) if (assistant_word_hit($p['_tok'], $w)) $s += $nameWeight;
    return $s;
}

// The query's free words that are really brand names (NBA, «جيم شارك»).
function assistant_split_brands(array $q, array $cat): array
{
    $brands = [];
    $free = [];
    foreach ($q['free'] as $w) {
        if (isset($cat['brands'][$w])) $brands += $cat['brands'][$w];
        else $free[] = $w;
    }
    return [$brands, $free];
}

// Product search over both languages at once. The shopper types in whichever
// they think in, and the catalogue is stored in both.
//
// Returns [reply, data, missed, asked] — `missed` is true when something the
// shopper asked for was not found, which is what decides the n8n handoff now
// that a miss can still come back with cards. `asked` is true when the text
// named anything search can read: a kind, a colour, a brand, who it is for, a
// budget or size, "sportswear", or any other word — found or not. A greeting
// is turned into a search on it (assistant_answer), so «مرحبا، عندكم احذية؟»
// hears "not carried" and «هلا، عندكم نايكي؟» reaches staff, exactly as they
// would without the hello.
//
// RANKED, AND FILTERED BY WHAT WAS NAMED. Every word used to be OR'd into one
// LIKE with no ORDER BY and LIMIT 4, so "navy leggings" showed a navy backpack
// and a navy sweatshirt and neither navy legging. Now: a named kind of garment
// is a filter (leggings only), a named gender drops the other one, a named
// brand or budget is a filter, colour and other words rank. Then in stock
// before sold out, and four.
//
// $skip: how many of the same pieces the shopper has already been shown ("show me more", assistant-mind.php). `more` in the
// data is how many are left after these four.
function assistant_search(PDO $db, array $cfg, string $text, bool $ar, int $skip = 0): array
{
    $q = assistant_query($text);
    $cat = assistant_catalogue($db);
    [$brands, $free] = assistant_split_brands($q, $cat);
    $named = $q['type'] || $q['colour'] || $q['gender'] || $brands;
    $filtered = $q['max'] !== null || $q['cheap'] || $q['dear'] || $q['loose'] || $q['size'] !== null;
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $kwd = fn (int $fils): string => function_exists('assistant_faq_kwd') ? assistant_faq_kwd($fils, $ar) . ($ar ? ' د.ك' : ' KWD') : number_format($fils / 1000, 3, '.', '') . ($ar ? ' د.ك' : ' KWD');
    // A COLOUR ASKED FOR WITH NO ITEM: «في اللون», «ابي لون ثاني», "the colour", "what colors". Nothing in it names a product,
    // so there is nothing to search: ask which item, which the shopper can answer. Not a failed search, and no staff email.
    if (!$q['type'] && !$q['colour'] && !$q['gender'] && !$brands && !$filtered && !$q['unstocked']
        && preg_match('/(?<!\p{L})(?:colou?rs?|الوان|ألوان|اللون|لون)(?!\p{L})/u', $text) === 1
        && !array_filter($free, fn ($w) => assistant_word_anywhere($cat, $w))) {
        return [assistant_canned($cfg, 'need_item', $ar), null, false, false];
    }
    // "gym stuff", «ملابس جيم حلوه»: "sportswear" with words no product
    // carries is still a request for the shelf, not a failed search.
    if ($q['generic'] && !$named && !$filtered && !$q['unstocked'] && $free
        && !array_filter($free, fn ($w) => assistant_word_anywhere($cat, $w))) {
        $free = [];
    }
    $browse = !$named && !$free;
    $asked = !$browse || $filtered || $q['generic'];

    if ($browse && !$filtered) {
        // Only "sportswear" words: that is a request for the shelf.
        if ($q['generic']) {
            [$r, $d] = assistant_shelf_answer($db, $cfg, $cat, $q, [], $ar, false, false);
            return [$r, $d, false, true];
        }
        // Nothing searchable at all: honest ignorance, and staff are told.
        return [assistant_canned($cfg, 'no_idea', $ar), null, true, false];
    }

    $hits = [];
    foreach ($cat['rows'] as $p) {
        if ($q['type'] && !array_intersect_key($p['_type'], $q['type'])) continue;
        if ($q['gender'] && $p['_gender'] !== null && !isset($q['gender'][$p['_gender']])) continue;
        if ($brands && !assistant_brand_hit($p, $brands, $cat)) continue;
        if ($q['max'] !== null && $p['_fils'] > $q['max']) continue;
        if ($q['min'] !== null && $p['_fils'] < $q['min']) continue;
        $score = assistant_score($p, $q, $free, $brands, $cat);
        if (!$browse && $score === 0) continue;
        $hits[] = [$score, $p];
    }
    // "NOT TIGHT", «شي واسع»: the kinds that cling are put aside when anything else answers the question. How loose a piece
    // sits is on no page, so the sentence below says where to see it.
    $loose = false;
    if ($q['loose'] && $hits) {
        $easy = array_values(array_filter($hits, fn ($h) => !array_intersect_key($h[1]['_type'], ['legging' => 1, 'bra' => 1, 'top' => 1])));
        if ($easy) { $hits = $easy; $loose = !$q['type']; }
    }
    // A COLOUR THE SHOP HAS NOTHING IN, asked for by itself («عندكم شي وردي؟»): said, with the colours there are. It used to
    // be "I could not find anything that matches", which is what a typo is told.
    if (!$hits && $q['colour'] && !$q['type'] && !$brands && !$free && !$q['unstocked']) {
        $here = assistant_colours_here($cat);
        $asked = array_values(array_filter(array_map(fn ($c) => ASSISTANT_COLOUR_NAMES[$c][$ar ? 1 : 0] ?? null, array_keys(array_diff_key($q['colour'], $here)))));
        $have = array_values(array_filter(array_map(fn ($n) => $n[$ar ? 1 : 0] ?? null, $here)));
        if ($asked && $have) {
            $list = function_exists('assistant_faq_list') ? assistant_faq_list($have, $ar) : implode($ar ? '، ' : ', ', $have);
            return [$L('ما عندنا شي باللون ال' . $asked[0] . ' الحين. الألوان الموجودة عندنا: ' . $list . '.', 'We have nothing in ' . $asked[0] . ' right now. The colours we have: ' . $list . '.'), null, true, $asked];
        }
    }

    // A size the shopper named, in stock. If nothing has it, the closest
    // pieces are shown and the reply SAYS they are the closest.
    //
    // TWO THINGS THE SIZE FILTER MUST NOT DO (round three, finding 18):
    //   * It must not hide a colour that EXISTS. "the cherry red jacket in M" - cherry red is in stock, in L only - kept only the
    //     pieces with an M, which are other colours, and the reply was found_colour: "we do not have that in this colour". The
    //     colour is there; the SIZE is not. When the size filter leaves no piece of the colour asked for but the colour is
    //     among the unfiltered matches, those are shown and the reply is found_near ("could not find that size in stock").
    //   * It must not judge a product that has no sizes. A backpack has no product_variants rows at all, so "small bag" and
    //     "backpack size L" were told "I could not find that size in stock" about pieces that are not sold by size. With a kind
    //     of product named, a bag, cap or strap with no size rows passes the size test (nvar = 0).
    $relaxed = false;
    if ($q['size'] !== null && $hits) {
        // (A kind that is not sold by size: a bag, a cap, a strap - the router's own non-garment list. A LEGGING with no size
        // rows still does not "have" XL; only the kinds that have no fit are exempt.)
        $noSize = fn ($h) => (int) $h[1]['nvar'] === 0 && $h[1]['_type'] !== []
            && array_diff_key($h[1]['_type'], ['bag' => 1, 'cap' => 1, 'strap' => 1, 'accessory' => 1]) === [];
        $fitsSize = fn ($h) => in_array($q['size'], $h[1]['_sizes'], true) || ($q['type'] && $noSize($h));
        $hasColour = fn ($h) => !$q['colour'] || array_intersect_key($h[1]['_colour'], $q['colour']);
        $sized = array_values(array_filter($hits, $fitsSize));
        if ($sized) {
            $colourAll = array_values(array_filter($hits, $hasColour));
            if ($q['colour'] && $colourAll && !array_filter($sized, $hasColour)) {
                $hits = $colourAll;
                $relaxed = true;
            } else {
                $hits = $sized;
            }
        } else {
            $relaxed = true;
        }
    }
    // Sold-out matches never take a slot an in-stock one could fill.
    $live = array_values(array_filter($hits, fn ($h) => $h[1]['_in_stock']));
    $allOut = $hits && !$live;
    if ($live) $hits = $live;
    // A COLOUR THAT IS THERE IS THE ANSWER. "black leggings" showed the two black ones and then eight in other colours under
    // "Here is what I found:", and «في منها اسود؟» after hoodies did the same. When pieces of the colour asked for are among the
    // matches, they are the matches. (When none is, the cards stay and the reply says the colour is not there: found_colour.)
    // Only when a best match is itself of that colour: "pink sculpt" in a shop with no pink Sculpt still leads with Sculpt and
    // says the colour is missing, and is not answered with a pink bra.
    if ($q['colour'] && $hits) {
        $topScore = max(array_map(fn ($h) => $h[0], $hits));
        $inColour = array_values(array_filter($hits, fn ($h) => (bool) array_intersect_key($h[1]['_colour'], $q['colour'])));
        if ($inColour && array_filter($inColour, fn ($h) => $h[0] === $topScore)) $hits = $inColour;
    }

    if (!$hits) {
        // SAID PLAINLY, when it is something the shop does not sell: the
        // question was understood, and "I did not follow" was untrue. Checked
        // AFTER the lookup, so it stays true the day the owner adds shoes.
        if ($q['unstocked']) {
            [$r, $d] = assistant_shelf_answer($db, $cfg, $cat, $q, $brands, $ar, false, false);
            return [$d ? assistant_canned($cfg, 'not_carried', $ar) : $r, $d, true, $asked];
        }
        // Honest ignorance, not a shelf of unrelated guesses. "do you sell live
        // goldfish" should hear what the shop CAN help with.
        return [assistant_canned($cfg, 'no_idea', $ar), null, true, $asked];
    }

    // "The cheapest", "the most expensive": the price orders the whole answer. "Cheap" alone orders the pieces that match equally well.
    $extreme = $q['low'] ? 1 : ($q['dear'] ? -1 : 0);
    usort($hits, fn ($a, $b) =>
        [$extreme * $a[1]['_fils'], $b[0], $b[1]['_in_stock'], $q['cheap'] ? $a[1]['_fils'] : 0, $b[1]['_sale'], (int) $b[1]['featured'],
         (int) $a[1]['featured_sort'], $a[1]['name_en']]
        <=>
        [$extreme * $b[1]['_fils'], $a[0], $a[1]['_in_stock'], $q['cheap'] ? $b[1]['_fils'] : 0, $a[1]['_sale'], (int) $a[1]['featured'],
         (int) $b[1]['featured_sort'], $b[1]['name_en']]);
    if ($skip > 0 && $skip >= count($hits)) return [assistant_canned($cfg, 'no_more', $ar), null, false, $asked];
    // THE PIECE THAT WAS NAMED, AND WHAT WAS ASKED OF IT. "What sizes are left in the black Sculpt leggings" showed ten leggings and
    // said nothing of sizes; «التانك الكحلي في منه ميديم؟» showed the tank and did not say which sizes it does have. When the
    // words single out one to three pieces (they alone carry the top score), those are the answer: their price, their sizes, or
    // whether the size is there, in words, over their own cards.
    $told = null;
    if ($skip === 0 && !$allOut && ($named || $free) && function_exists('assistant_mind_say')) {
        $best = array_values(array_filter($hits, fn ($h) => $h[0] === $hits[0][0]));
        $ask = assistant_search_asks($q['t']);
        // Not when the message is about something else that only shares a word with a piece: "a ticket to the Denver Nuggets game" is
        // not the cap. Every word that could name a product has to be on the pieces themselves.
        $other = array_filter(array_diff($free, ['left', 'remaining', 'remain', 'bestseller', 'منه', 'منها', 'فيه', 'فيها', 'باقي', 'الباقي', 'باقيه']),
            fn ($w) => !array_filter($best, fn ($h) => assistant_word_hit($h[1]['_tok'], $w)));
        // (How to wash it is asked in words that are on no card, so that question is let through.)
        if (count($best) <= 3 && (!$other || $ask === 'care') && ($ask !== null || $q['size'] !== null) && $extreme === 0) {
            $items = assistant_products_payload($db, array_map(fn ($h) => $h[1], $best), $ar)['items'];
            $names = function_exists('assistant_faq_list') ? assistant_faq_list(array_column($items, 'name'), $ar) : implode(', ', array_column($items, 'name'));
            if ($q['size'] !== null && $ask !== 'price' && $ask !== 'care') {
                $sz = ($ar ? "\u{200E}" : '') . $q['size'];
                $with = array_values(array_filter($items, fn ($p) => in_array($q['size'], $p['sizes'], true)));
                if ($with) {
                    $told = $L('نعم، مقاس ' . $sz . ' متوفر: ' . assistant_faq_list(array_column($with, 'name'), true) . '.', 'Yes, size ' . $sz . ' is in stock: ' . assistant_faq_list(array_column($with, 'name'), false) . '.');
                } elseif (array_filter($items, fn ($p) => $p['has_sizes'])) {
                    $told = $L('مقاس ' . $sz . ' مو متوفر الحين. ', 'Size ' . $sz . ' is not in stock right now. ') . assistant_mind_say('sizes', $items, $ar);
                }
            } elseif ($ask === 'care') {
                // How to wash it, from its own page; a page that carries no care line is said to carry none.
                $told = function_exists('assistant_know_say') ? assistant_know_say($db, $cfg, 'care', array_column($items, 'slug'), $text, $ar) : '';
            } elseif ($ask === 'best') {
                // Nothing here reads sales, so no piece is called the best seller: that is said, over the piece that was named.
                $told = $L('ما عندي هني أرقام المبيعات، فما أقدر أقول لك إذا هي الأكثر مبيعًا. هذي القطعة اللي سألت عنها:', 'I do not have sales figures here, so I cannot say whether it sells the most. This is the piece you asked about:');
            } elseif ($ask !== null) {
                $told = assistant_mind_say($ask, $items, $ar);
            }
            if ($told !== null && $told !== '') $hits = $best; else $told = null;
        }
    }
    $rows = array_map(fn ($h) => $h[1], array_slice($hits, $skip, 4));
    $payload = assistant_products_payload($db, $rows, $ar);
    $payload['more'] = max(0, count($hits) - $skip - count($rows));
    if ($skip > 0) return [assistant_canned($cfg, 'found_more', $ar), $payload, false, $asked];
    if ($told !== null) {
        if (function_exists('assistant_know_last')) assistant_know_last('named');
        return [$told, $payload, false, $asked];
    }

    // EVERYTHING THAT MATCHED IS SOLD OUT. "Here is what I found:" over a cap whose every size is at 0, with a Choose-size
    // button, sent the customer to a sold-out page and the shop never said so (second review). It is said plainly, the
    // cards stay so the customer can see what was meant (without a buy button: in_stock false, buyable false), and staff
    // hear of the demand - it is a miss like any other.
    if ($allOut) return [assistant_canned($cfg, 'sold_out', $ar), $payload, true, $asked];

    // A word that names a product, as opposed to one the shop does not sell.
    $realFree = array_values(array_diff($free, $q['unstocked_words']));
    $hitTop = false;
    foreach ($realFree as $w) if (assistant_word_hit($rows[0]['_tok'], $w)) { $hitTop = true; break; }

    // A THING THE SHOP DOES NOT SELL, WITH A COLOUR, IS STILL NOT CARRIED.
    // "black shoes" found black T-shirts by the colour and said "Here is what
    // I found:" over them. When the only kind of thing named is unstocked and
    // nothing else asked for is on the top card, it is said plainly, over the
    // same cards — and staff hear about the miss.
    // …and "a ticket to the Denver Nuggets game" is not the Nuggets cap, nor "Vanquish shoes" the Vanquish tank: the thing asked for
    // is not sold, whatever other word of the message is on a card. (The day a card carries the word itself, it is found.)
    $soldAs = false;
    foreach ($q['unstocked_words'] as $w) if (assistant_word_hit($rows[0]['_tok'], $w)) $soldAs = true;
    if ($q['unstocked'] && !$q['type'] && !$soldAs) {
        return [assistant_canned($cfg, 'not_carried', $ar), $payload, true, $asked];
    }

    // "Here is what I found" is a claim, and each way it can be untrue has its
    // own sentence — the most specific first:
    //
    //   found_colour  «جاكيت سماوي», "yellow shorts": the kind is here, the
    //                 colour is not. Not "the closest pieces" — army green is
    //                 not close to sky blue; it is the same jacket in another
    //                 colour, and the sentence says exactly that.
    //   found_near    "leggings in XL" with no XL left: the closest pieces.
    //   found_other   "nike shorts", «تيشيرت الهلال»: a brand or team the shop
    //                 does not carry (assistant_other_brand_words), or the name
    //                 of one of the shop's own lines or brands that the top
    //                 card lacks ("sculpt shorts": Sculpt has no shorts) —
    //                 assistant_line_names. Both are provable. Any other
    //                 leftover word is not — the names record type and colour
    //                 only — so it stays 'found'.
    //
    // The colour and the other-word misses are MISSES: the demand ("Nike",
    // "yellow") is something the shop wants to hear about, and `missed` is
    // what sends it to n8n. "Here is what I found:" over non-Nike shorts used
    // to be missed=false, so nobody ever learned it was asked for.
    $colourMiss = $q['colour'] && !array_intersect_key($rows[0]['_colour'], $q['colour']);
    $otherMiss = assistant_has($q['t'], assistant_other_brand_words()) || assistant_brand_gone($cat, $q['t']);
    foreach ($realFree as $w) {
        if (!$otherMiss && isset($cat['lines'][$w]) && !assistant_word_hit($rows[0]['_tok'], $w)
            && assistant_line_named($q, $w)) {
            $otherMiss = true;
        }
    }
    $key = $colourMiss ? 'found_colour' : ($relaxed ? 'found_near' : ($otherMiss ? 'found_other' : 'found'));
    $reply = (string) assistant_canned($cfg, $key, $ar);
    if ($key === 'found' && $extreme !== 0) {
        if (function_exists('assistant_know_last')) assistant_know_last('extreme');
        // The price that was asked for is said, with the piece that carries it: a card alone leaves the shopper to work it out.
        $top = $rows[0];
        $name = trim((string) ($ar ? ($top['name_ar'] ?: $top['name_en']) : ($top['name_en'] ?: $top['name_ar'])));
        $among = $named || $free;
        $reply = $extreme > 0
            ? $L(($among ? 'أرخص سعر فيها ' : 'أرخص سعر عندنا ') . $kwd((int) $top['_fils']) . ': ' . $name . '. والباقي بعده من الأرخص للأغلى.',
                 'The lowest price ' . ($among ? 'among these' : 'in the shop') . ' is ' . $kwd((int) $top['_fils']) . ': ' . $name . '. The rest follow, cheapest first.')
            : $L(($among ? 'أغلى سعر فيها ' : 'أغلى سعر عندنا ') . $kwd((int) $top['_fils']) . ': ' . $name . '. والباقي بعده من الأغلى للأرخص.',
                 'The highest price ' . ($among ? 'among these' : 'in the shop') . ' is ' . $kwd((int) $top['_fils']) . ': ' . $name . '. The rest follow, dearest first.');
    } elseif ($key === 'found' && $loose) {
        if (function_exists('assistant_know_last')) assistant_know_last('loose');
        $reply = $L('هذي القطع اللي ما تلصق على الجسم. وسع كل قطعة تشوفه في صورها، لأنه مو مكتوب في صفحتها:', 'These are the pieces that do not cling. How loose each one sits is best seen in its photos: it is not written on its page.');
    }
    return [$reply, $payload, $colourMiss || $otherMiss, $asked];
}

// THE SHELF: what the shop puts in front of someone who asks for ideas.
// Real rows only, ordered by what the catalogue actually knows — what was
// asked for (kind, gender, brand), in stock, a live sale price, what the owner
// featured, newest. Filters fall back to the whole shelf rather than to
// nothing. $saleOnly keeps only live sale prices; $newest leads with the most
// recently added, which is the one sense of "new" the database can prove.
function assistant_shelf(array $cat, array $q, array $brands, bool $saleOnly, bool $newest, int $skip = 0): array
{
    $pool = array_values(array_filter($cat['rows'], fn ($p) => !$saleOnly || $p['_sale']));
    $fit = array_values(array_filter($pool, fn ($p) =>
        (!$q['type'] || array_intersect_key($p['_type'], $q['type']))
        && (!$q['gender'] || $p['_gender'] === null || isset($q['gender'][$p['_gender']]))
        && (!$brands || assistant_brand_hit($p, $brands, $cat))));
    if ($fit) $pool = $fit;
    $live = array_values(array_filter($pool, fn ($p) => $p['_in_stock']));
    if ($live) $pool = $live;
    $scored = array_map(fn ($p) => [assistant_score($p, $q, [], $brands, $cat), $p], $pool);
    usort($scored, fn ($a, $b) => $newest
        ? [$b[0], (string) $b[1]['created_at'], (int) $b[1]['id']] <=> [$a[0], (string) $a[1]['created_at'], (int) $a[1]['id']]
        : [$b[0], $b[1]['_sale'], (int) $b[1]['featured'], (int) $a[1]['featured_sort'], (int) $b[1]['id']]
          <=> [$a[0], $a[1]['_sale'], (int) $a[1]['featured'], (int) $b[1]['featured_sort'], (int) $a[1]['id']]);
    return array_map(fn ($s) => $s[1], array_slice($scored, $skip, 4));
}

// The shelf, with the one sentence that is true of it. "Most popular" and
// "some on offer" used to be said over every shelf: nothing here reads sales,
// and the sandbox shelf had no sale price on it. Now "on offer" is said only
// when a card on screen carries a live sale price, and asking for offers when
// there are none gets the shelf with that said plainly.
//
// NO MARKED-DOWN ITEM IS NOT "NO OFFER". An automatic discount rule takes money
// off at checkout (store_discounts_for) with no item marked down at all, and
// telling that customer there is nothing on offer is how they leave before
// checkout would have given it to them. So when an automatic rule is live it
// is said (offers_auto); otherwise no_offers says only what it proves — no
// item is marked down — and where a code goes, because a code from a promo
// bar or a message is the other kind of deal it cannot see.
function assistant_shelf_answer(PDO $db, array $cfg, array $cat, array $q, array $brands, bool $ar, bool $sale, bool $newest, int $skip = 0): array
{
    $key = null;
    $rows = $sale ? assistant_shelf($cat, $q, $brands, true, $newest, $skip) : [];
    if ($skip > 0) {
        // "Show me more" of a shelf: the next four of the same one, or that it is the end of it.
        if (!$rows && !$sale) $rows = assistant_shelf($cat, $q, $brands, false, $newest, $skip);
        if (!$rows) return [assistant_canned($cfg, 'no_more', $ar), null];
        return [assistant_canned($cfg, 'found_more', $ar), assistant_products_payload($db, $rows, $ar)];
    }
    if ($sale && !$rows) $key = assistant_auto_discount_live($db) ? 'offers_auto' : 'no_offers';
    if (!$rows) $rows = assistant_shelf($cat, $q, $brands, false, $newest);
    if (!$rows) return [assistant_canned($cfg, 'no_idea', $ar), null];
    $payload = assistant_products_payload($db, $rows, $ar);
    $key ??= in_array(true, array_column($payload['items'], 'sale'), true) ? 'recommend_sale' : 'recommend';
    return [assistant_canned($cfg, $key, $ar), $payload];
}

// Is an automatic discount rule taking money off orders right now? The same
// four tests store_discounts_for applies before it counts one (active, kind
// auto, inside its window, uses left). Its minimum order and category are not
// knowable without a cart, which is why offers_auto says "when your order
// qualifies". False when the table cannot be read: a shop without the promo
// SQL has no rules, and the sentence is then the no_offers one, which is true.
function assistant_auto_discount_live(PDO $db): bool
{
    try {
        foreach ($db->query("select starts_at, ends_at, usage_limit, used_count from discounts
                              where kind = 'auto' and active = 1")->fetchAll() as $d) {
            if (function_exists('store_window_open') && !store_window_open($d['starts_at'], $d['ends_at'])) continue;
            if ((int) $d['usage_limit'] > 0 && (int) $d['used_count'] >= (int) $d['usage_limit']) continue;
            return true;
        }
    } catch (Throwable $e) {
        return false;
    }
    return false;
}

// What the shop wants to put in front of someone who asks "what do you
// recommend" or "what's on offer". It reads the question now: "recommend
// something for women" and «تنصحني بليقنز» used to get the same four men's
// Vanquish items as everybody else.
function assistant_recommend(PDO $db, array $cfg, string $message, bool $ar, int $skip = 0): array
{
    // "Black Friday" and «الجمعة البيضاء» name a sale, not a colour.
    $q = assistant_query(preg_replace('/\b(?:black|white) friday\b|الجمع[ةه] البيضاء/iu', ' ', $message) ?? $message);
    $t = assistant_normalise($message);
    $cat = assistant_catalogue($db);
    [$brands] = assistant_split_brands($q, $cat);
    // A COUPON QUESTION GETS A COUPON ANSWER. «عندي كوبون» and "do you have a
    // discount code" were answered with four tank tops: the one with a code was
    // not told where it goes, the one without was not told there is none to
    // give. No cards — a shelf is not what was asked. "At checkout" and no
    // more: the live storefront is a build this repo does not have, so the
    // field's label is not something this sentence can promise.
    if (assistant_has($t, ['code', 'codes', 'coupon*', 'voucher*', 'promocode', 'كود', 'كوبون', 'قسيمه'])) {
        return [assistant_canned($cfg, 'coupon', $ar), null];
    }
    // The router's own list (assistant_sale_words), so a question it sends
    // here as a sale question is read here as one. "when will it be cheaper"
    // is one too.
    $sale = assistant_has($t, assistant_sale_words()) || assistant_has($t, ['cheaper']);
    $newest = assistant_has($t, ['new arrival*', "what's new", 'whats new', 'what is new', 'anything new', 'new items',
                                 'new item', 'new stuff', 'new collection', 'new in', 'latest', 'newest', 'new models',
                                 'new model', 'new designs', 'new design', 'new styles', 'new style', 'new products',
                                 'new product', 'new pieces', 'trending', 'شنو الجديد', 'وش الجديد', 'ايش الجديد',
                                 'الجديد عندكم', 'شي جديد', 'جديدكم', 'وصل جديد', '^جديد', '^الجديد', '^جديده', '^الجديده',
                                 '^جديدين']);
    return assistant_shelf_answer($db, $cfg, $cat, $q, $brands, $ar, $sale, $newest, $skip);
}

// ONE shape for a product the widget can add to the cart, so search and
// recommend cannot disagree about what a buyable item looks like.
//
// It carries a NUMERIC price for the cart to display a running total — but that
// number is never authoritative: create_order re-prices every line from the
// products table, so a tampered price here changes what the customer SEES for a
// moment and nothing about what they are charged. The three-decimal string is
// what is shown; the number is what the cart sums.
//
// THE PRICE IS store_effective_price's, the same rule ?r=products and
// create_order use. It used to show any non-null sale_price — an expired sale,
// one that had not started, one above the list price — and flag it "sale",
// a number the shop would not charge. A row without the window columns would
// silently bring that back (a missing key reads as "no bound"), so it refuses.
// PRODUCT DETAILS (owner, 2026-12-03: "add products data at sporta ai", answer "word to word"): a question about a NAMED
// product ("what is the Air Max made of", "ايش مواد الكوفية") gets the owner's own description of that product, quoted
// exactly as it is saved in the shop's own language, and its fabric when one is recorded. A product with no text says so
// and points to WhatsApp; nothing is written by the assistant. Returns [reply, data] or null when the message is not
// a question about one product.
/** Does the message carry the whole name of one product, its colour included ("Cloudsoft Leggings — Navy")? */
function assistant_names_one_product(PDO $db, string $message): bool
{
    $low = mb_strtolower($message);
    foreach ((assistant_catalogue($db)['rows'] ?? []) as $p) {
        foreach (['name_en', 'name_ar'] as $k) {
            $full = mb_strtolower(trim((string) $p[$k]));
            if (mb_strlen($full) >= 4 && preg_match('/\s[—–-]\s/u', $full) === 1 && mb_strpos($low, $full) !== false) return true;
        }
    }
    return false;
}

function assistant_product_detail(PDO $db, string $message, bool $ar): ?array
{
    $low = mb_strtolower($message);
    // Only words that ask about the PRODUCT ITSELF. "about", "what is" and "عن" are too broad: they turned an order complaint, or a
    // policy question that names a product, into a product answer (review of 2026-12-03).
    $asks = preg_match('/\b(made of|material|fabric|describe|description|details?)\b/u', $low) === 1
        || preg_match('/(مصنوع|مصنوعة|قماش|خامة|خامه|وصف|تفاصيل)/u', $low) === 1;
    if (!$asks) return null;
    // The full name (with its colour) beats the base name (without it). A question that names only the piece matches the base name.
    $best = null; $bestLen = 0; $bestFull = false;
    foreach ((assistant_catalogue($db)['rows'] ?? []) as $p) {
        foreach (['name_en', 'name_ar'] as $k) {
            $full = mb_strtolower(trim((string) $p[$k]));
            $base = mb_strtolower(trim(preg_split('/\s(?:[\x{2014}\x{2013}\-]|\x{FFFD})\s/u', (string) $p[$k])[0] ?? ''));
            $isFull = mb_strlen($full) >= 4 && mb_strpos($low, $full) !== false;
            $isBase = mb_strlen($base) >= 4 && mb_strpos($low, $base) !== false;
            if (!$isFull && !$isBase) continue;
            $len = $isFull ? mb_strlen($full) : mb_strlen($base);
            if ($best === null || ($isFull && !$bestFull) || ($isFull === $bestFull && $len > $bestLen)) {
                $best = $p; $bestLen = $len; $bestFull = $isFull;
            }
        }
    }
    if ($best === null) return null;
    $desc = trim((string) ($ar ? $best['desc_ar'] : $best['desc_en']));
    $fabric = trim((string) (assistant_card_fabric_text($best['fabric'] ?? null, $ar) ?? ''));
    // What its product page says besides the owner's text: the fabric and the features of its line (assistant-know.php).
    $page = function_exists('assistant_know_piece') ? assistant_know_piece($best) : ['fabric' => null, 'features' => []];
    if ($fabric === '') $fabric = (string) ($page['fabric'][$ar ? 1 : 0] ?? '');
    $name = $ar ? $best['name_ar'] : $best['name_en'];
    if ($desc === '' && $fabric === '') {
        $reply = $ar
            ? 'ما عندي وصف مكتوب لـ ' . $name . ' هنا. اسأل على واتساب وبنجاوبك.'
            : 'I do not have a written description for ' . $name . ' here. Ask us on WhatsApp and we will answer.';
    } else {
        $lines = [];
        if ($desc !== '') $lines[] = $desc;
        if ($fabric !== '') $lines[] = ($ar ? 'القماش: ' : 'Fabric: ') . $fabric;
        foreach ($page['features'] as $f) $lines[] = '• ' . $f[$ar ? 1 : 0];
        $reply = implode("\n", $lines);
    }
    return [$reply, assistant_products_payload($db, [$best], $ar)];
}

// THE CARD'S PHOTOGRAPH: the product's own image column when it names a path under /images/products/ (the admin's upload
// writes that), else the file the shop finds by the slug. Only same-origin paths of that folder, never a URL a row could
// point anywhere with (assistant_products_payload is read by the browser and drawn as an <img>).
function assistant_card_image(array $p): ?string
{
    foreach ([$p['image'] ?? null, $p['images'] ?? null] as $raw) {
        if (!is_string($raw) || $raw === '') continue;
        $first = trim(explode(',', $raw)[0]);
        if (strpos($first, '/images/products/') === 0 && strpos($first, '..') === false
            && preg_match('#^/images/products/[A-Za-z0-9._/-]{1,200}$#', $first)
            // The file must really be there: a row can name a photo that was moved or never uploaded, and the card would then
            // show a broken picture. Checked against the same folder store_product_photo_urls() scans; otherwise the file-name
            // fallback below is used.
            && is_file(dirname(__DIR__) . $first)) return assistant_card_image_light($first);
    }
    $file = $p['_photo'] ?? null;
    return is_string($file) && $file !== '' ? assistant_card_image_light($file) : null;
}

/**
 * 2026-12-28: THE LIGHT COPY OF A CARD'S PHOTOGRAPH. The card draws its picture about 104 px wide, and the full-size
 * photograph was sent for it (260 KB on average, up to 485 KB). The shop already keeps a 640 px WebP copy of most
 * photographs in /images/products/responsive/<name>-640.webp (22 KB on average): that copy is sent instead, when it is
 * on disk AND not older than the photograph. A copy older than its photograph is skipped (the photograph was replaced
 * after the copy was made, and the copy would show the old picture), and so is a missing one: both keep the
 * photograph itself, exactly as before. Same folder rule as catalogue.php's store_catalogue_small_copy(), plus the age
 * test that one does not make.
 */
function assistant_card_image_light(string $path): string
{
    if (preg_match('~^(/images/products)/([A-Za-z0-9_.-]{1,120})\.(?:jpe?g|png|webp)$~Di', $path, $m) !== 1) return $path;
    $root = dirname(__DIR__);
    $rel  = $m[1] . '/responsive/' . $m[2] . '-640.webp';
    if (!is_file($root . $rel) || !is_file($root . $path)) return $path;
    $copyAt  = @filemtime($root . $rel);
    $photoAt = @filemtime($root . $path);
    if ($copyAt === false || $photoAt === false || $copyAt < $photoAt) return $path;
    return $rel;
}

/**
 * The fabric as a shopper reads it: the stored "cotton:80,elastane:20" becomes "cotton 80%, elastane 20%" (English) or the
 * Arabic words, the same wording as the product page. A stored value with no known material is dropped (fabric.php does the
 * same), so a hand-written row never puts a raw code on a card. Without the helpers, the stored text is cut as before.
 */
function assistant_card_fabric_text($stored, bool $ar): ?string
{
    if (!is_string($stored) || trim($stored) === '') return null;
    // The chat path does not load fabric.php (api.php loads it only for the products route), so load it here, as
    // assistant-faq.php does; otherwise every card would show the raw stored text.
    if (!function_exists('store_fabric_decode') && is_file(__DIR__ . '/fabric.php')) require_once __DIR__ . '/fabric.php';
    if (!function_exists('store_fabric_decode') || !function_exists('assistant_faq_fabric_text')) {
        return assistant_card_text($stored, 120);
    }
    $parts = store_fabric_decode($stored);
    if ($parts === null) return null;
    return assistant_card_text(assistant_faq_fabric_text($parts, $ar), 120);
}

// A piece of the owner's text, for a card: whitespace collapsed, control characters dropped, cut at a word near $max with an
// ellipsis. Null when there is nothing left, so the card draws no empty line.
function assistant_card_text(string $text, int $max): ?string
{
    // Control characters, zero-width characters, the bidi overrides and isolates: none of them is text a card should carry (the
    // left-to-right and right-to-left marks are kept, Arabic and English punctuation use them). Invalid UTF-8 cannot be cleaned
    // by the /u pattern, so it is dropped and the drop is logged, never shown as an empty line without a trace.
    $clean = preg_replace('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\x{200B}-\x{200D}\x{202A}-\x{202E}\x{2060}-\x{2064}\x{2066}-\x{2069}\x{FEFF}]+/u', ' ', $text);
    if ($clean === null) {
        // Logged once per request, not once per card: a bad row in a 32-product catalogue would otherwise write 32 lines per chat.
        static $logged = false;
        if (!$logged) { $logged = true; error_log('Sporta AI card: a product text is not valid UTF-8 and was left off the card'); }
        return null;
    }
    $t = trim(preg_replace('/\s+/u', ' ', $clean) ?? '');
    if ($t === '') return null;
    if (mb_strlen($t) <= $max) return $t;
    $cut = mb_substr($t, 0, $max);
    $sp = mb_strrpos($cut, ' ');
    if ($sp !== false && $sp > $max * 0.6) $cut = mb_substr($cut, 0, $sp);
    return rtrim($cut, " ,;:.-") . '…';
}

/**
 * 2026-12-28: THE CARD'S DESCRIPTION LINE, left off when it says nothing the name does not. Seen on the site: the card for
 * «تانك فانكويش — كحلي» carried the line «تانك فانكويش، كحلي.» under it, the name a second time. A description whose
 * letters and digits are all the name's (in either language's name, any punctuation, any order of the same words) is
 * no description: the card then draws no line, as it does for a product with none. Anything that adds a word is kept.
 */
function assistant_card_desc(array $p, bool $ar): ?string
{
    $desc = assistant_card_text((string) ($ar ? ($p['desc_ar'] ?? '') : ($p['desc_en'] ?? '')), 240);
    if ($desc === null) return null;
    $words = static function (string $s): array {
        $s = assistant_normalise($s);
        $s = preg_replace('/[^\p{L}\p{N}]+/u', ' ', $s) ?? $s;
        return array_values(array_filter(explode(' ', trim($s)), static fn (string $w): bool => $w !== ''));
    };
    $d = $words($desc);
    if (!$d) return null;
    foreach ([(string) ($p['name_ar'] ?? ''), (string) ($p['name_en'] ?? '')] as $name) {
        $n = $words($name);
        if ($n && !array_diff($d, $n)) return null;
    }
    return $desc;
}

// The sizes with stock, in the shop's own order (STORE_SIZES), and only names the shop defines. Never a count.
function assistant_card_sizes(array $sizes): array
{
    $ok = [];
    foreach ($sizes as $z) {
        $z = trim((string) $z);
        if ($z !== '' && in_array($z, STORE_SIZES, true)) $ok[$z] = true;
    }
    return array_values(array_filter(STORE_SIZES, static fn (string $z): bool => isset($ok[$z])));
}

function assistant_products_payload(PDO $db, array $rows, bool $ar): array
{
    return [
        'kind'  => 'products',
        'items' => array_map(function ($p) use ($ar) {
            if (!array_key_exists('sale_starts_at', $p) || !array_key_exists('sale_ends_at', $p)
                || !array_key_exists('nvar', $p)) {
                throw new LogicException('assistant_products_payload needs rows from assistant_catalogue');
            }
            $eff = store_effective_price($p);
            $list = $eff['on_sale'] ? (float) store_kwd((int) round((float) $p['price'] * 1000)) : null;
            return [
                'slug'      => $p['slug'],
                // A product named in one language only is named in the other by it (catalogue.php does the same): a card with no name
                // is a link with no words.
                'name'      => $ar ? (trim((string) $p['name_ar']) !== '' ? $p['name_ar'] : $p['name_en'])
                                   : (trim((string) $p['name_en']) !== '' ? $p['name_en'] : $p['name_ar']),
                'name_en'   => $p['name_en'],
                'name_ar'   => $p['name_ar'],
                'price'     => store_kwd($eff['fils']),
                'price_kwd' => $eff['fils'] / 1000,
                // The price before the sale, shown struck through, and only when a sale is on.
                'list_price_kwd' => $list,
                'sale'      => $eff['on_sale'],
                'category'  => $p['category'],
                // THE SHOP'S OWN CARD FIELDS (Sporta AI: "use products images and all info"). The photograph is the one the shop
                // shows; the link is the product page; the description and fabric are the owner's text, cut to a card; the brand is
                // the tagged brand. Sizes are the NAMES of the sizes with stock, in the shop's order, never a count.
                'image'     => assistant_card_image($p),
                'url'       => '/product/' . $p['slug'],
                'desc'      => assistant_card_desc($p, $ar),
                // …and, when the owner has not written one, the fabric line the product page itself shows (assistant-know.php).
                'fabric'    => assistant_card_fabric_text($p['fabric'] ?? null, $ar)
                                 ?? (function_exists('assistant_know_card_fabric') ? assistant_know_card_fabric($p, $ar) : null),
                'brand'     => assistant_card_text((string) ($ar ? ($p['brand_ar'] ?? '') : ($p['brand_en'] ?? '')), 60),
                'sizes'     => assistant_card_sizes($p['_sizes'] ?? []),
                // Whether it needs a size chosen first. A garment with per-size
                // stock rows must be picked in a size before it can be ordered —
                // create_order refuses it with size_required_<slug> otherwise —
                // so the widget sends those to the product page instead of
                // dropping a size-less line in the bag that fails at checkout.
                'has_sizes' => (int) $p['nvar'] > 0,
                // Whether any size is left (the storefront's own rule, assistant_catalogue). A card that is
                // sold out says so and offers no buy button.
                'in_stock'  => (bool) ($p['_in_stock'] ?? true),
                // The widget shows an Add button on a buyable row. The order it
                // eventually places goes through the SAME create_order every
                // other checkout uses, priced server-side; this flag is a UI
                // affordance, not an authority. It follows stock: a sold-out
                // piece is shown but not offered.
                'buyable'   => (bool) ($p['_in_stock'] ?? true),
            ];
        }, $rows),
    ];
}

// ------------------------------------------------------------ fixed answers
//
// THE CHECKOUT, AS IT IS RIGHT NOW. The delivery fee and the payment methods
// are the owner's settings, and a bank method is only offered once its gateway
// config is ready — so they are read, never written into a sentence. Null when
// the settings cannot be read at all, and the sentences then say what they
// said before (true, if less specific).
function assistant_checkout_facts(PDO $db): ?array
{
    if (!function_exists('store_public_checkout_setting')) return null;
    try {
        return store_public_checkout_setting($db);
    } catch (Throwable $e) {
        return null;
    }
}

// THE RETURNS POLICY AND THE SHIPPING SETTING, laid into $cfg for the fixed sentences (assistant_canned) and the
// order card (assistant_order). A key already there is kept; a row or a table that cannot be read leaves the key
// null, and the sentences then say what the code's defaults are (14 days, both actions, the flat fee, every area).
function assistant_policy_facts(PDO $db, array $cfg): array
{
    if (!array_key_exists('_returns', $cfg)) {
        $cfg['_returns'] = null;
        try {
            if (function_exists('store_returns_rules')) $cfg['_returns'] = store_returns_rules($db);
        } catch (Throwable $e) {}
    }
    if (!array_key_exists('_shipping', $cfg)) {
        $cfg['_shipping'] = null;
        try {
            if (function_exists('store_shipping_public')) $cfg['_shipping'] = store_shipping_public($db);
        } catch (Throwable $e) {}
    }
    return $cfg;
}

// "How do I pay" answered with the methods actually on offer. It used to be
// "shown at checkout … choose one of the options shown there", which answers
// nothing, including "do you take Visa". No card brands and no QR are named:
// the shop does not promise what the gateway decides.
function assistant_payment_line(?array $c, bool $ar, string $phone): string
{
    if ($c === null) {
        // «إتمام الطلب», the name every other line gives checkout.
        return $ar ? 'تظهر طرق الدفع المتاحة لطلبك عند إتمام الطلب قبل تأكيده. اختر إحدى الطرق المعروضة هناك.'
                   : 'The payment methods currently available for your order are shown at checkout before you confirm it. Choose one of the options shown there.';
    }
    $names = ['knet' => ['بكي نت', 'by KNET'], 'tpay' => ['إلكترونيًا عبر تي-باي', 'online with T-Pay'],
              'cod' => ['نقدًا عند الاستلام', 'cash on delivery']];
    $list = [];
    foreach ((array) ($c['methods'] ?? []) as $m) if (isset($names[$m])) $list[] = $names[$m][$ar ? 0 : 1];
    if (!$list) {
        return $ar ? 'الدفع غير متاح في الموقع الآن. راسلنا على واتساب ' . "\u{200E}" . $phone . ' ونساعدك.'
                   : 'Payment is not available on the site right now. Message us on WhatsApp ' . $phone . ' and we will help.';
    }
    if ($ar) return 'عند إتمام الطلب تقدر تدفع ' . implode(' أو ', $list) . '.';
    $last = array_pop($list);
    return 'At checkout you can pay ' . ($list ? implode(', ', $list) . ' or ' : '') . $last . '.';
}

// What happens with each method on offer, after the line that names them (2026-12-22, owner: "make sporta ai full response").
// Only the two a customer can choose, and only while checkout offers them.
function assistant_payment_how(?array $c, bool $ar): string
{
    $methods = (array) ($c['methods'] ?? []);
    $out = '';
    if (in_array('knet', $methods, true)) {
        $out .= $ar ? ' مع كي نت تدفع ببطاقتك في صفحة البنك قبل تأكيد الطلب.' : ' With KNET you pay by card on the bank\'s page before the order is confirmed.';
    }
    if (in_array('cod', $methods, true)) {
        $out .= $ar ? ' والنقد تدفعه للمندوب لما يوصلك الطلب.' : ' Cash is paid to the courier when the order arrives.';
    }
    return $out;
}

// THE SENTENCES THE SHOP CAN SAY WITHOUT LOOKING ANYTHING UP, and the reason
// they live in a table instead of inside the switch that used to hold them:
// the voice cache is warmed from this list, so a sentence that exists twice is
// a sentence the warmer buys in one spelling and the customer requests in
// another. Nothing breaks visibly — the shop just pays for audio it already
// owns, on the exact answers it says most often, for ever.
//
// One list, read by both. Edit a line here and the warmer warms the new one.
// The two that depend on settings (delivery, payment) are built from
// $cfg['_checkout'], which the answer and the warmer resolve the same way.
// THE OWNER'S DELIVERY-TIME TEXT, READY TO SIT INSIDE A SENTENCE (2026-12-27).
//
// /backends -> Shipping holds a free-text time per governorate, in two languages. On 2026-12-27 the live rows were
// "Delivery within 24 hours of ordering" in English for all six governorates and «خلال ٢٤ ساعه من الطلب» in Arabic for
// the Capital only. Two things went wrong with that, and both were said to customers:
//   1. The English label went into the sentences whole: "Delivery inside Kuwait is Delivery within 24 hours of ordering",
//      "confirmed orders arrive Delivery within 24 hours of ordering". The leading "Delivery" is the label's, not the
//      sentence's, so it is dropped when a time follows it, and "Within" loses its capital mid-sentence.
//   2. Every Arabic delivery answer said, for five governorates one after the other, that it had no delivery time "in
//      Arabic" and to ask on WhatsApp, although the owner had written the very same English text for all six and had
//      translated it himself on the Capital row.
// assistant_ship_times() gives each governorate its time in both languages. A row with one language borrows the other
// ONLY from the owner's own translation of the identical text on another row (and only when that text has exactly one
// translation). Nothing is translated here and no time is invented: with no such row the answer still says to ask.
function assistant_ship_time_phrase(string $text, bool $ar): string
{
    $t = rtrim(trim($text), " .،");
    if ($t === '') return '';
    if ($ar) {
        $s = preg_replace('/^(?:مد[ةه]\s+التوصيل|يتم\s+التوصيل|التوصيل\s+يكون|التوصيل)\s*:?\s*(?=(?:خلال|في|بعد|من|نفس|اليوم|باجر|بكر[ةه]|غد[اًا]*|[0-9٠-٩])(?![\p{L}]))/u', '', $t);
        return is_string($s) && $s !== '' ? $s : $t;
    }
    $s = preg_replace('/^(?:delivery\s+time|delivery|delivered|we\s+deliver)\s*(?::|\bis\b)?\s*(?=(?:within|in|by|same|next|up\s+to|about|around|from|between|the\s+same|the\s+next|today|tomorrow|less\s+than|under|[0-9])\b)/i', '', $t);
    if (!is_string($s) || $s === '') $s = $t;
    if (preg_match('/^(?:Within|In|By|Same|Next|Up|About|Around|From|Between|The|Today|Tomorrow|Less|Under)\b/', $s) === 1) $s = lcfirst($s);
    return $s;
}

function assistant_ship_times(array $zones): array
{
    $key = static fn (string $s): string => mb_strtolower(trim((string) preg_replace('/\s+/u', ' ', $s)));
    $raw = [];
    $toAr = [];
    $toEn = [];
    foreach ($zones as $gov => $z) {
        if (!is_array($z)) $z = [];
        $te = rtrim(trim((string) ($z['time_en'] ?? '')), " .،");
        $ta = rtrim(trim((string) ($z['time_ar'] ?? '')), " .،");
        $raw[$gov] = [$te, $ta];
        if ($te !== '' && $ta !== '') {
            $toAr[$key($te)][$key($ta)] = $ta;
            $toEn[$key($ta)][$key($te)] = $te;
        }
    }
    $out = [];
    foreach ($raw as $gov => [$te, $ta]) {
        if ($te !== '' && $ta === '' && count($toAr[$key($te)] ?? []) === 1) $ta = (string) reset($toAr[$key($te)]);
        if ($ta !== '' && $te === '' && count($toEn[$key($ta)] ?? []) === 1) $te = (string) reset($toEn[$key($ta)]);
        $out[$gov] = ['en' => assistant_ship_time_phrase($te, false), 'ar' => assistant_ship_time_phrase($ta, true)];
    }
    return $out;
}

function assistant_canned(array $cfg, string $intent, bool $ar): ?string
{
    $phone = (string) ($cfg['shop_phone'] ?? '+965 22091914');
    $email = (string) ($cfg['shop_email'] ?? 'cs@sporta.com.kw');
    // THE NUMBER READS BACKWARDS IN AN ARABIC BUBBLE without a left-to-right
    // mark in front of it: measured in Chromium at dir=rtl, "+965 22091914"
    // displayed as "22091914 965+". The site's own pages (Terms, About) carry
    // the same mark. Arabic lines use $phoneRtl; English lines use $phone.
    // assistant_speech_prep drops the mark before anything is read aloud.
    $phoneRtl = "\u{200E}" . $phone;

    // The fee, from the owner's setting. A literal 1000 fallback, not the
    // constant: this table is built on every call, including from the warmer.
    // At 1000 fils the sentences are byte-for-byte the ones the shop always
    // said, so audio already in the cache stays valid.
    $fils = max(0, (int) ($cfg['_checkout']['delivery_fee_fils'] ?? 1000));
    $fee = $fils % 1000 === 0 ? (string) intdiv($fils, 1000) : number_format($fils / 1000, 3, '.', '');
    $feeAr = strtr($fee, ['0'=>'٠','1'=>'١','2'=>'٢','3'=>'٣','4'=>'٤','5'=>'٥','6'=>'٦','7'=>'٧','8'=>'٨','9'=>'٩','.'=>'٫']);

    // THE RETURNS WINDOW AND THE TWO SWITCHES ARE THE OWNER'S (/backends -> returns policy, settings.returns_policy), and
    // so are the governorates, their fees and the free-delivery threshold (/backends -> Shipping, settings.shipping).
    // The sentences said "14 days", "return or exchange" and "X KWD to every area" whatever those rows held: on
    // 2026-11-26 the live shop's window was 2 days and delivery was free from 20 KWD. Read by assistant_answer and by
    // the warmer into $cfg['_returns'] / $cfg['_shipping']; with no row every sentence is byte for byte what it was.
    $rp = is_array($cfg['_returns'] ?? null) ? $cfg['_returns'] : [];
    $win = (int) ($rp['window_days'] ?? 2);
    if ($win < 1 || $win > 60) $win = 2;
    $canReturn = ($rp['allow_return'] ?? true) !== false;
    $canExchange = ($rp['allow_exchange'] ?? true) !== false;
    if (!$canReturn && !$canExchange) { $canReturn = true; $canExchange = true; }
    $dEn = $win === 1 ? '1 day' : $win . ' days';
    $dAr = $win === 1 ? 'يوم واحد' : ($win === 2 ? 'يومين' : strtr((string) $win, ['0'=>'٠','1'=>'١','2'=>'٢','3'=>'٣','4'=>'٤','5'=>'٥','6'=>'٦','7'=>'٧','8'=>'٨','9'=>'٩']) . ($win <= 10 ? ' أيام' : ' يومًا'));

    $sh = is_array($cfg['_shipping'] ?? null) ? $cfg['_shipping'] : null;
    $everyArea = true;
    $closed = ['ar' => [], 'en' => []];
    $ownTime = ['ar' => [], 'en' => []];
    $askTime = ['ar' => [], 'en' => []];
    $open = 0;
    $minFils = $fils;
    $maxFils = $fils;
    $freeOver = 0;
    if ($sh !== null && is_array($sh['zones'] ?? null) && $sh['zones']) {
        $govNames = ['capital' => ['Capital', 'العاصمة'], 'hawalli' => ['Hawalli', 'حولي'], 'farwaniya' => ['Farwaniya', 'الفروانية'],
                     'mubarak-al-kabeer' => ['Mubarak Al-Kabeer', 'مبارك الكبير'], 'ahmadi' => ['Ahmadi', 'الأحمدي'], 'jahra' => ['Jahra', 'الجهراء']];
        $fees = [];
        $shipTimes = assistant_ship_times($sh['zones']);
        foreach ($sh['zones'] as $gov => $z) {
            if (($z['enabled'] ?? true) === false) {
                $everyArea = false;
                $closed['en'][] = $govNames[$gov][0] ?? (string) $gov;
                $closed['ar'][] = $govNames[$gov][1] ?? (string) $gov;
            } else {
                $fees[] = max(0, (int) ($z['fee_fils'] ?? $fils));
                $open++;
                // A governorate with its own delivery-time text (/backends -> Shipping) is not promised the standard one.
                // The texts come through assistant_ship_times: the label's leading "Delivery" is dropped, and a row
                // written in one language takes the owner's own translation of the same text from another row.
                $te = (string) ($shipTimes[$gov]['en'] ?? '');
                $ta = (string) ($shipTimes[$gov]['ar'] ?? '');
                // A time written in ONE language is not printed inside a sentence of the other: there the line says to ask.
                if ($te === '' && $ta !== '') $askTime['en'][] = $govNames[$gov][0] ?? (string) $gov;
                if ($ta === '' && $te !== '') $askTime['ar'][] = $govNames[$gov][1] ?? (string) $gov;
                if ($te !== '') $ownTime['en'][$govNames[$gov][0] ?? (string) $gov] = $te;
                if ($ta !== '') $ownTime['ar'][$govNames[$gov][1] ?? (string) $gov] = $ta;
            }
        }
        if ($fees) { $minFils = min($fees); $maxFils = max($fees); }
        $freeOver = max(0, (int) ($sh['free_over_fils'] ?? 0));
    }
    $kwd = fn (int $f): string => $f % 1000 === 0 ? (string) intdiv($f, 1000) : number_format($f / 1000, 3, '.', '');
    $arNum = fn (string $x): string => strtr($x, ['0'=>'٠','1'=>'١','2'=>'٢','3'=>'٣','4'=>'٤','5'=>'٥','6'=>'٦','7'=>'٧','8'=>'٨','9'=>'٩','.'=>'٫']);
    if ($minFils === $maxFils) {
        $costEn = $minFils > 0 ? 'it costs ' . $kwd($minFils) . ' KWD' : 'it is free';
        $costAr = $minFils > 0 ? 'ورسوم التوصيل ' . $arNum($kwd($minFils)) . ' د.ك' : 'ومجاني';
        $whereEn = $everyArea ? ' to every area' : ' to the governorates we deliver to';
        $whereAr = $everyArea ? ' لجميع مناطق الكويت' : ' للمحافظات التي نوصّل لها';
    } else {
        $costEn = 'the fee is ' . $kwd($minFils) . ' to ' . $kwd($maxFils) . ' KWD depending on the governorate';
        $costAr = 'ورسوم التوصيل من ' . $arNum($kwd($minFils)) . ' إلى ' . $arNum($kwd($maxFils)) . ' د.ك حسب المحافظة';
        $whereEn = '';
        $whereAr = '';
    }
    $extraEn = '';
    $extraAr = '';
    if ($freeOver > 0 && $maxFils > 0) {
        $extraEn .= ' Delivery is free for orders of ' . $kwd($freeOver) . ' KWD or more.';
        $extraAr .= ' والتوصيل مجاني للطلبات من ' . $arNum($kwd($freeOver)) . ' د.ك وأكثر.';
    }
    if (!$everyArea) {
        $extraEn .= ' We are not delivering to ' . implode(' or ', $closed['en']) . ' at the moment.';
        $extraAr .= ' لا نوصّل حاليًا إلى ' . implode(' ولا ', $closed['ar']) . '.';
    }
    // THE DELIVERY TIME. "Within 24 hours" is the shop's published promise and what every governorate gets with no text
    // of its own. One text for every open governorate replaces it; a text for some is said after it, by name.
    $whenEn = 'within 24 hours';
    $whenAr = 'خلال ٢٤ ساعة';
    foreach ($askTime['en'] as $name) $extraEn .= ' For ' . $name . ' I do not have the delivery time in English here: ask us on WhatsApp ' . $phone . '.';
    foreach ($askTime['ar'] as $name) $extraAr .= ' ما عندي هني مدة التوصيل إلى ' . $name . ' بالعربي: اسألنا على واتساب ' . $phoneRtl . '.';
    foreach (['en', 'ar'] as $lng) {
        $own = $ownTime[$lng];
        if (!$own) continue;
        if (count($own) === $open && count(array_unique($own)) === 1) {
            if ($lng === 'en') $whenEn = (string) reset($own); else $whenAr = (string) reset($own);
            continue;
        }
        foreach ($own as $name => $text) {
            if ($lng === 'en') $extraEn .= ' Delivery time for ' . $name . ': ' . $text . '.';
            else $extraAr .= ' مدة التوصيل إلى ' . $name . ': ' . $text . '.';
        }
    }
    // What can come back, by the two switches.
    // "You can REQUEST a free return or exchange" is the live About page's own sentence. The line used to open "Returns
    // and exchanges are free", an entitlement; what the shop publishes is a request its team reviews (scan 2026-11-26).
    $backEn = $canReturn && $canExchange ? 'You can request a free return or exchange' : ($canReturn ? 'You can request a free return' : 'You can request a free exchange');
    $backAr = $canReturn && $canExchange ? 'تقدر تطلب إرجاع أو استبدال مجانًا' : ($canReturn ? 'تقدر تطلب إرجاع مجانًا' : 'تقدر تطلب استبدال مجانًا');
    // THE EXCEPTION, AS THE LIVE SHOP WRITES IT. This said "women's clothing can be returned but not exchanged". The rule
    // is a per-product flag (products.no_exchange, the owner's to set in /backends), the Returns page accepts the request
    // either way, and a flagged product's page says "Ask us to review exchange options for this item": a flat "no"
    // for every women's piece was stricter than anything the shop publishes (scan 2026-11-26).
    $tailEn = $canReturn && $canExchange ? '; some items need our review before an exchange.'
        : ($canReturn ? '; exchanges are not offered at the moment.' : '; returns for a refund are not offered at the moment.');
    $tailAr = $canReturn && $canExchange ? '، وبعض القطع يحتاج استبدالها إلى مراجعتنا أولًا.'
        : ($canReturn ? '، والاستبدال غير متاح حاليًا.' : '، والإرجاع غير متاح حاليًا.');
    // «لديك يومان», but «خلال يومين»: the dual changes with its place in the sentence, the other counts do not.
    $dArNom = $win === 2 ? 'يومان' : $dAr;
    $doEn = $canReturn ? 'return' : 'exchange';
    $doAr = $canReturn ? 'ترجع' : 'تستبدل';

    // HOW TO ORDER, IN ONE ANSWER (2026-12-27). "How do I order?" got one sentence, "add to your bag, then complete your
    // order from the bag", and the customer had to ask three more questions to learn what an order needs, how it is paid
    // and what delivery costs. Every fact added is one this assistant already states elsewhere from the owner's own
    // settings: the guest order (the knowledge layer's order_account), the payment methods (assistant_payment_line) and
    // the fee and free-delivery threshold (/backends -> Shipping). Nothing new is promised.
    if ($minFils === $maxFils) {
        $orderFeeEn = $minFils > 0 ? 'Delivery costs ' . $kwd($minFils) . ' KWD' : 'Delivery is free';
        $orderFeeAr = $minFils > 0 ? 'رسوم التوصيل ' . $arNum($kwd($minFils)) . ' د.ك' : 'التوصيل مجاني';
    } else {
        $orderFeeEn = 'Delivery costs ' . $kwd($minFils) . ' to ' . $kwd($maxFils) . ' KWD depending on the governorate';
        $orderFeeAr = 'رسوم التوصيل من ' . $arNum($kwd($minFils)) . ' إلى ' . $arNum($kwd($maxFils)) . ' د.ك حسب المحافظة';
    }
    if ($freeOver > 0 && $maxFils > 0) {
        $orderFeeEn .= ', and it is free for orders of ' . $kwd($freeOver) . ' KWD or more';
        $orderFeeAr .= '، والتوصيل مجاني للطلبات من ' . $arNum($kwd($freeOver)) . ' د.ك وأكثر';
    }

    $t = [
        'delivery' => [
            'ar' => 'التوصيل داخل الكويت ' . $whenAr . ' للطلبات المؤكدة، ' . $costAr . $whereAr . '.' . $extraAr . ' يصلك اتصال من المندوب قبل الوصول.',
            'en' => 'Delivery inside Kuwait is ' . $whenEn . ' for confirmed orders, and ' . $costEn . $whereEn . '.' . $extraEn . ' The courier calls before arriving.',
        ],
        'returns' => [
            // 14 days must match /returns and the Product structured data.
            // Free, the condition (/terms §5), the one exception the product
            // pages state, and HOW to start — /returns takes the order number
            // and the phone on the order. It used to end "contact us … to
            // arrange the request", with no channel, and «لترتيب الطلب» read
            // as "to arrange the ORDER".
            //
            // The exception in the SAME sentence as the promise, saying what is
            // still allowed (a return), rather than a promise of "return or
            // exchange" taken back one sentence later. The phone sits in its
            // own sentence: Arabic-Indic ١٤ and the Western-digit number never
            // share one (the rule test:arabic holds translations.js to, and
            // assistant-test holds these lines to).
            'ar' => $backAr . ' خلال ' . $dAr . ' من الاستلام إذا كانت القطعة غير ملبوسة وبطاقاتها عليها' . $tailAr . ' ابدأ من صفحة الإرجاع برقم طلبك ورقم الهاتف المسجّل فيه، أو راسلنا على واتساب ' . $phoneRtl . '.',
            // "the phone NUMBER on the order": "the phone" alone reads as the
            // handset. And the exception says what IS allowed, in full words.
            'en' => $backEn . ' within ' . $dEn . ' of delivery if the item is unworn with its tags' . $tailEn . ' Start on our Returns page with your order number and the phone number on the order, or WhatsApp us on ' . $phone . '.',
        ],
        'payment' => [
            'ar' => assistant_payment_line($cfg['_checkout'] ?? null, true, $phone) . assistant_payment_how($cfg['_checkout'] ?? null, true),
            'en' => assistant_payment_line($cfg['_checkout'] ?? null, false, $phone) . assistant_payment_how($cfg['_checkout'] ?? null, false),
        ],
        'sizes' => [
            // The size guide's own advice, unconditionally: it says take the
            // larger one, not "for the oversized fits". And only items that
            // come in sizes have a guide — a backpack does not.
            'ar' => 'تجد دليل المقاسات في صفحة كل قطعة لها مقاسات. إذا كنت بين مقاسين ننصح بالمقاس الأكبر، وإذا احترت راسلنا على واتساب ' . $phoneRtl . '.',
            'en' => 'Every item that comes in sizes has a size guide on its page. If you are between two sizes, we recommend the larger one — and if you are unsure, message us on WhatsApp ' . $phone . '.',
        ],
        'contact' => [
            'ar' => 'يسعدنا خدمتك عبر واتساب أو الاتصال على ' . $phoneRtl . '، أو عبر البريد ' . $email,
            'en' => 'We are happy to help on WhatsApp or by phone at ' . $phone . ', or by email at ' . $email,
        ],
        // THE KINDS OF `contact` THAT ARE NOT "WE ARE HAPPY TO HELP". A
        // double charge opened with «يسعدنا خدمتك» reads as not having heard
        // it. Each is still handed to a person (assistant_route's topic), and
        // each says what to bring, so the first WhatsApp message can be acted on.
        //
        // TRUE EITHER WAY. The money line used to open «نعتذر عن هذا» and was,
        // for a while, said to "what if my payment fails?" — an apology for
        // something that had not happened. Routing no longer sends those here,
        // and the line no longer assumes: IF money went wrong, this is the way.
        'money' => [
            'ar' => 'إذا انخصم منك مبلغ بالغلط أو صار خطأ في الدفع، راسلنا على واتساب ' . $phoneRtl . ' ومعك رقم الطلب، ونراجع الدفع. لا ترسل لنا رقم بطاقتك أبدًا.',
            'en' => 'If money was taken by mistake or a payment went wrong, WhatsApp us on ' . $phone . ' with your order number and we will check the payment. Never send us your card number.',
        ],
        // "If you have one" and "a photo OR SCREENSHOT of the problem": the
        // line asked for "a photo of what arrived" of people whose parcel had
        // not, and routing still cannot be sure every complaint is a parcel.
        'complaint' => [
            'ar' => 'نعتذر عن هذا. راسلنا على واتساب ' . $phoneRtl . ' ومعك رقم الطلب إذا عندك، وصورة توضّح المشكلة، ونساعدك. لا ترسل لنا رقم بطاقتك.',
            'en' => 'Sorry about that. WhatsApp us on ' . $phone . ' with your order number if you have one and a photo or screenshot of the problem, and we will help. Please do not send us your card number.',
        ],
        // An order that will not go through: what to send so staff can place it.
        // No apology, because "can I order on WhatsApp" lands here too.
        'checkout_problem' => [
            'ar' => 'راسلنا على واتساب ' . $phoneRtl . ' واكتب لنا القطع والمقاسات اللي تبيها، ونساعدك تكمّل طلبك. لا ترسل لنا رقم بطاقتك.',
            'en' => 'WhatsApp us on ' . $phone . ' with the items and sizes you want, and we will help you complete your order. Please do not send us your card number.',
        ],
        // The website itself: a screenshot, and no order number it may not have.
        'site_problem' => [
            'ar' => 'نعتذر عن هذا. راسلنا على واتساب ' . $phoneRtl . ' ومعك صورة للشاشة إذا تقدر، ونساعدك.',
            'en' => 'Sorry about that. WhatsApp us on ' . $phone . ' with a screenshot if you can, and we will help.',
        ],
        // A courier who never came, never called or was rude. (A courier who
        // took too much is 'money'.)
        'courier' => [
            'ar' => 'نعتذر عن هذا. راسلنا على واتساب ' . $phoneRtl . ' ومعك رقم الطلب، ونتابع الموضوع مع المندوب.',
            'en' => 'Sorry about that. WhatsApp us on ' . $phone . ' with your order number and we will follow it up with the courier.',
        ],
        // ROUND FOUR: the kinds of `contact` for a parcel that did not come, a
        // refund being waited for, a change to an order, a restock question and a
        // customer without the order number. Each is handed to a person, and each
        // says what to bring so the first WhatsApp message can be acted on.
        // No promise of a time: nothing here knows one.
        'not_received' => [
            'ar' => 'نعتذر عن هذا. راسلنا على واتساب ' . $phoneRtl . ' ومعك رقم الطلب، ونتحقق من الشحنة مع المندوب.',
            'en' => 'Sorry about that. WhatsApp us on ' . $phone . ' with your order number and we will check the parcel with the courier.',
        ],
        'refund' => [
            'ar' => 'نعتذر عن التأخير. راسلنا على واتساب ' . $phoneRtl . ' ومعك رقم الطلب، ونتحقق من حالة استرداد مبلغك.',
            'en' => 'Sorry for the wait. WhatsApp us on ' . $phone . ' with your order number and we will check on your refund.',
        ],
        'order_change' => [
            'ar' => 'راسلنا على واتساب ' . $phoneRtl . ' مع رقم الطلب والتعديل الذي تريده، ونرى ما نستطيع فعله.',
            'en' => 'WhatsApp us on ' . $phone . ' with your order number and what you would like changed, and we will see what we can do.',
        ],
        'restock' => [
            'ar' => 'لا أستطيع معرفة موعد توفر القطعة من هنا. راسلنا على واتساب ' . $phoneRtl . ' واكتب لنا القطعة والمقاس، ونخبرك إن كانت ستتوفر.',
            'en' => 'I cannot see restock dates from here. WhatsApp us on ' . $phone . ' with the item and the size, and we will tell you if it is coming back.',
        ],
        // ROUND FIVE: stopping messages, or seeing / correcting / deleting what the shop holds. The Privacy
        // page (section 6, "Your choices") says to write on WhatsApp or by email, so this line says the same
        // and nothing more: no promise of a time, no claim that it has been done.
        'privacy_request' => [
            'ar' => 'لإيقاف رسائلنا، أو لمعرفة ما نحتفظ به عنك أو تصحيحه أو حذفه، راسلنا على واتساب ' . $phoneRtl . ' أو بالبريد ' . $email . ' وسنرد عليك.',
            'en' => 'To stop our messages, or to see, correct or delete what we hold about you, WhatsApp us on ' . $phone . ' or email ' . $email . ' and we will respond.',
        ],
        'no_number' => [
            'ar' => 'لا مشكلة. راسلنا على واتساب ' . $phoneRtl . ' مع رقم الهاتف الذي طلبت به، ونبحث عن طلبك.',
            'en' => 'No problem. WhatsApp us on ' . $phone . ' with the phone number you ordered with and we will find your order.',
        ],
        // The two reasons a code is refused at checkout (store_discounts_for:
        // its window, its minimum order), said as possibilities, not as a
        // diagnosis nothing here has made.
        'coupon_problem' => [
            'ar' => 'نعتذر إن الكود ما اشتغل. أحيانًا يكون منتهيًا أو له حد أدنى للطلب. راسلنا على واتساب ' . $phoneRtl . ' ومعك الكود ونشيّك عليه.',
            'en' => 'Sorry the code did not work. Sometimes a code has expired or needs a minimum order. WhatsApp us on ' . $phone . ' with the code and we will check it.',
        ],
        // WHAT THE SHOP CAN HONESTLY PROMISE ABOUT CANCELLING. There is no
        // self-service cancel button, and inventing one would send the customer
        // hunting for a control that does not exist. So it says the true thing:
        // be quick, reach a human, and if it has already gone out, the published
        // route — a return within 14 days — is the way. It used to add "refuse
        // it at the door", which no policy page says.
        'cancel' => [
            // «كلّمنا أو راسلنا واتساب», not the calque «تواصل معنا باتصال أو
            // واتساب» ("contact us by call or WhatsApp").
            // The return it points to carries its condition, as returns does.
            'ar' => 'نقدر نلغي الطلب قبل ما يطلع مع المندوب. كلّمنا أو راسلنا واتساب على ' . $phoneRtl
                  . ' فورًا ومعك رقم الطلب. وإذا كان طلع للتوصيل، تقدر ' . $doAr . ' القطع غير الملبوسة وبطاقاتها عليها خلال ' . $dAr . ' من الاستلام.',
            'en' => 'We can cancel an order before it leaves with the courier. Call or WhatsApp us right away on ' . $phone
                  . ' with your order number. If it has already gone out for delivery, you can ' . $doEn . ' it within ' . $dEn . ' of delivery as long as it is unworn with its tags.',
        ],
        // The invoice is a page, not a file the shop sends: /invoice/<order number>, linked from the tracking page. The
        // order number is what opens it, so it is asked for, and a person is the way out for a copy. Since 2026-11-12 the order
        // number alone opens the items, totals and payment state but hides the full name and street address (api.php
        // ?r=invoice, 'limited'), so the answer says so and names the way to a copy with the full address.
        'invoice' => [
            'ar' => 'افتح الفاتورة من صفحة تتبع الطلب: اكتب رقم طلبك (يبدأ بـ SP) ويظهر رابطها. للخصوصية تعرض المنطقة فقط بدون العنوان الكامل؛ لنسخة فيها العنوان الكامل راسلنا على واتساب ' . $phoneRtl . '.',
            'en' => 'Open your invoice from the Track order page: enter your order number (it starts with SP) and the link appears. For privacy it shows your area, not your full address; for a copy with the full address, message us on WhatsApp ' . $phone . '.',
        ],
        // ONLINE ONLY, SAID PLAINLY. There is no branch, and a shop that will
        // not say where it is reads as one with something to hide.
        'location' => [
            // ٢٤ and the phone number in separate sentences, as in returns.
            // "For confirmed orders", as delivery and ask_track_eta say it.
            'ar' => 'سبورتا متجر إلكتروني، ما عندنا فرع تزوره. نوصّل ' . ($everyArea ? 'لجميع مناطق الكويت' : 'داخل الكويت') . ' ' . $whenAr . ' للطلبات المؤكدة. وتقدر تتواصل معنا على '
                  . $phoneRtl . ' أو ' . $email,
            'en' => 'Sporta is an online shop — there is no branch to visit. We deliver ' . ($everyArea ? 'to every area in Kuwait' : 'inside Kuwait') . ' ' . $whenEn . ' for confirmed orders, and you can reach us on '
                  . $phone . ' or ' . $email,
        ],
        // One voice per reply: it used to open in Gulf first person and close
        // in formal MSA with a calque («يومًا سعيدًا من سبورتا»).
        'thanks' => [
            'ar' => 'العفو، وأنا هني إذا احتجت أي شي ثاني.',
            'en' => 'Happy to help. I am here if you need anything else.',
        ],
        // «العفو» is the answer to THANKS. To «مع السلامة» Kuwait says «الله
        // يسلمك», and to «اوكي» / «تمام» something like «حاضرين».
        'bye' => [
            'ar' => 'الله يسلمك، وأنا هني إذا احتجت أي شي ثاني.',
            'en' => 'Take care. I am here if you need anything else.',
        ],
        'ack' => [
            'ar' => 'حاضرين، وأنا هني إذا احتجت أي شي ثاني.',
            'en' => 'Great. I am here if you need anything else.',
        ],
        // What the chips ask about, payment included, as an Arabic list joined
        // with و rather than English commas.
        // The owner's own welcome when one is saved in /backends -> Sporta AI
        // (assistant_effective_config puts it in assistant_welcome_ar/_en), else
        // the shop's sentence. Either way it is ONE fixed sentence per language,
        // so it stays rewordable, warmable and signable like the one it replaces.
        'greeting' => [
            'ar' => (is_string($cfg['assistant_welcome_ar'] ?? null) && $cfg['assistant_welcome_ar'] !== '') ? $cfg['assistant_welcome_ar']
                : 'أهلًا بك في سبورتا. أقدر أتحقق من طلبك، وأشرح لك التوصيل والإرجاع والدفع، وأساعدك في اختيار المنتج والمقاس.',
            'en' => (is_string($cfg['assistant_welcome_en'] ?? null) && $cfg['assistant_welcome_en'] !== '') ? $cfg['assistant_welcome_en']
                : 'Welcome to Sporta. I can check your order, explain delivery, returns and payment, and help you choose a product and a size.',
        ],
        // Not reachable as an intent — these are the fixed replies the two
        // database-backed tools fall back to, and the voice warms them too
        // because "send me your order number" is said many times a day.
        'ask_track' => [
            'ar' => 'أرسل لي رقم الطلب (يبدأ بـ SP) وسأتحقق من حالته فورًا.',
            'en' => 'Send me your order number (it starts with SP) and I will check it right away.',
        ],
        // The same request, for someone who asked WHEN: the promise first.
        'ask_track_eta' => [
            'ar' => 'التوصيل داخل الكويت ' . $whenAr . ' للطلبات المؤكدة. أرسل لي رقم الطلب (يبدأ بـ SP) وسأتحقق من حالته فورًا.',
            'en' => 'Delivery inside Kuwait is ' . $whenEn . ' for confirmed orders. Send me your order number (it starts with SP) and I will check it right away.',
        ],
        // The same request, for someone who says it did not come or is late: no
        // 24-hour promise (the hour has passed), and a way out if there is no number.
        'ask_track_missing' => [
            'ar' => 'أرسل لي رقم الطلب (يبدأ بـ SP) وسأتحقق من حالته فورًا. وإن لم يكن معك، راسلنا على واتساب ' . $phoneRtl . ' مع رقم الهاتف المسجّل في الطلب.',
            'en' => 'Send me your order number (it starts with SP) and I will check it right away. If you do not have it, WhatsApp us on ' . $phone . ' with the phone number on the order.',
        ],
        // An order past its promise: neither "within 24 hours" nor "on its way".
        'stage_late' => [
            'ar' => 'نعتذر منك: طلبك تأخر أكثر مما نتوقع. راسلنا على واتساب ' . $phoneRtl . ' مع رقم الطلب ونتابعه فورًا.',
            'en' => 'We are sorry: your order is taking longer than we expect. WhatsApp us on ' . $phone . ' with the order number and we will chase it up.',
        ],
        'stage_received' => [
            'ar' => 'استلمنا طلبك وهو بانتظار التأكيد من فريقنا قبل التجهيز. إذا مرّ وقت طويل، أرسل لنا رقم الطلب على واتساب ' . $phoneRtl . '.',
            'en' => 'We have received your order and it is waiting for our team to confirm it before preparation. If it has been a while, message us the order number on WhatsApp ' . $phone . '.',
        ],
        // «استلمنا طلبك», not «تم استلام الطلب»: everywhere else here «الاستلام»
        // means DELIVERY (١٤ يومًا من الاستلام), so the passive read as "the order
        // was delivered".
        'stage_packing' => [
            'ar' => 'استلمنا طلبك وهو قيد التجهيز. الطلبات المؤكدة داخل الكويت تصل ' . $whenAr . '.',
            'en' => 'We have your order and it is being prepared. Confirmed orders inside Kuwait arrive ' . $whenEn . '.',
        ],
        'stage_shipped' => [
            'ar' => 'الطلب مع المندوب الآن وفي طريقه إليك.',
            'en' => 'Your order is with the courier and on its way to you.',
        ],
        // The moment the return window starts, so it says how to use it — with
        // the condition and the exception IN the promise, as returns has them.
        // It promised an exchange for every delivered order, women's leggings
        // included, which the shop refuses at pickup.
        // «ما عدا … فإرجاع فقط», the shape returns has: «الاستبدال متاح إلا
        // للملابس النسائية» excepted from nothing, and gave the exchange no
        // window or condition.
        'stage_delivered' => $canReturn && $canExchange ? [
            'ar' => 'تم تسليم هذا الطلب. لديك ' . $dArNom . ' من الاستلام لإرجاع أو استبدال أي قطعة غير ملبوسة وبطاقاتها عليها، وبعض القطع يحتاج استبدالها إلى مراجعتنا أولًا. ابدأ من صفحة الإرجاع.',
            'en' => 'This order has been delivered. You have ' . $dEn . ' from delivery to return an unworn item with its tags, or to exchange it — some items need our review before an exchange. Start on our Returns page.',
        ] : [
            // One of the two is switched off in /backends: only the other is offered.
            'ar' => 'تم تسليم هذا الطلب. لديك ' . $dArNom . ' من الاستلام ' . ($canReturn ? 'لإرجاع' : 'لاستبدال') . ' أي قطعة غير ملبوسة وبطاقاتها عليها. ابدأ من صفحة الإرجاع.',
            'en' => 'This order has been delivered. You have ' . $dEn . ' from delivery to ' . $doEn . ' an unworn item with its tags. Start on our Returns page.',
        ],
        // The same order once the window has closed: no promise, and where to write. A person can still look (returns.php sends an
        // old or undated delivery to manual review rather than refusing it).
        'stage_delivered_old' => [
            // A request made after the window is not refused by the code (returns.php sends it to manual review), so the
            // line does not say the door is shut.
            'ar' => 'تم تسليم هذا الطلب قبل أكثر من ' . $dAr . '، يعني بعد مدة ' . ($canReturn && $canExchange ? 'الإرجاع والاستبدال' : ($canReturn ? 'الإرجاع' : 'الاستبدال')) . '. الطلب اللي يتقدم الحين ما يُرفض تلقائيًا، فريقنا يراجعه. ابدأ من صفحة الإرجاع، أو راسلنا على واتساب ' . $phoneRtl . ' مع رقم الطلب.',
            'en' => 'This order was delivered more than ' . $dEn . ' ago, which is past the ' . ($canReturn && $canExchange ? 'return and exchange' : ($canReturn ? 'return' : 'exchange')) . ' window. A request made now is not refused automatically: our team reviews it. Start on our Returns page, or message us on WhatsApp ' . $phone . ' with the order number.',
        ],
        // TRUE FOR pending, failed AND review. It used to say "try again from
        // the order tracking page", but the gateways only start a new attempt
        // for a pending order whose stock is still held — a declined one is
        // 'failed', and 'review' is the state where the money may already have
        // been taken, so that sentence invited a second payment.
        'stage_unpaid' => [
            'ar' => 'لم يتأكد دفع هذا الطلب، لذلك لم يدخل التجهيز. إذا خُصم المبلغ من حسابك، راسلنا على واتساب ' . $phoneRtl . ' مع رقم الطلب، وإن لم يُخصم يمكنك الطلب من جديد.',
            'en' => 'Payment for this order is not confirmed, so it has not gone into preparation. If money was taken from your account, WhatsApp us on ' . $phone . ' with the order number; if not, you can order again.',
        ],
        'stage_cancelled' => [
            'ar' => 'تم إلغاء هذا الطلب، لذلك لن يُجهَّز ولن يُوصَّل. إذا كان لديك سؤال عنه، راسلنا على واتساب ' . $phoneRtl . ' مع رقم الطلب.',
            'en' => 'This order has been cancelled, so it will not be prepared or delivered. If you have a question about it, message us on WhatsApp ' . $phone . ' with the order number.',
        ],
        // payment_status 'refunded': every fils went back by a Credit made in the KPay portal. No promise about days (the bank decides),
        // no "will not be prepared" (the order may have been delivered), and a way to reach a person.
        'stage_refunded' => [
            'ar' => 'تم استرجاع مبلغ هذا الطلب إلى بطاقتك، وموعد ظهوره في حسابك يعتمد على البنك. إذا كان لديك سؤال، راسلنا على واتساب ' . $phoneRtl . ' مع رقم الطلب.',
            'en' => 'The money for this order has been refunded to your card. When it shows in your account depends on your bank. If you have a question, message us on WhatsApp ' . $phone . ' with the order number.',
        ],
        // payment_status 'voided': the transaction was voided before it settled, so nothing was charged to keep.
        'stage_voided' => [
            'ar' => 'تم إلغاء عملية الدفع لهذا الطلب قبل اكتمالها، فلن يُخصم المبلغ، وإن ظهر مؤقتًا في حسابك فسيعود عن طريق البنك. إذا كان لديك سؤال، راسلنا على واتساب ' . $phoneRtl . ' مع رقم الطلب.',
            'en' => 'The payment for this order was voided before it was completed, so you will not be charged; if the amount shows in your account for a while, your bank will release it. If you have a question, message us on WhatsApp ' . $phone . ' with the order number.',
        ],
        'no_order' => [
            'ar' => 'ما لقيت طلب بهذا الرقم. رقم الطلب يبدأ بـ SP ويظهر في صفحة تأكيد الطلب. تأكد منه هناك، أو راسلنا على واتساب ' . $phoneRtl . ' وأرسل معه رقم الجوال اللي كتبته وقت الطلب، ونحدد لك الطلب.',
            'en' => 'I could not find an order with that number. Order numbers start with SP and are on your order confirmation page. Check it there, or message us on WhatsApp ' . $phone . ' with the phone number you gave at checkout, and we will find it.',
        ],
        // Honest for a product miss AND an unrecognised question. It used to
        // say "I did not follow" to a question it had understood, and «لم أفهم
        // طلبك» reads first as "I did not understand your ORDER".
        // The way to reach a person is IN the line (round three, finding 7): a request for somebody that no rule recognised ends
        // here, and a sentence with no phone or email left that customer with nowhere to go.
        'need_item' => [
            'ar' => 'أي قطعة تقصد؟ قل لي اسمها أو نوعها، مثلا "هودي" أو "شورت"، وأعرض لك الألوان المتوفرة فيها.',
            'en' => 'Which item do you mean? Tell me its name or type, for example "hoodie" or "shorts", and I will show you the colours it comes in.',
        ],
        'no_idea' => [
            'ar' => 'ما لقيت شي يطابق كلامك في المتجر. جرّب اسم القطعة أو نوعها، مثل "هودي" أو "شورت"، أو لأي شي تبيها، مثل "شي للجيم". وأقدر أساعدك في طلبك أو التوصيل أو الإرجاع أو الدفع أو المقاسات. ولأي شي ثاني راسلنا على واتساب ' . $phoneRtl . '.',
            'en' => 'I could not find anything in the shop that matches that. Try the item name or type, for example "hoodie" or "shorts", or what it is for, for example "something for the gym". I can also help with your order, delivery, returns, payment or sizes. For anything else, WhatsApp us on ' . $phone . '.',
        ],
        // THE SEARCH FAMILY SPEAKS ONE REGISTER — Kuwaiti, like no_idea, which
        // sits beside them in the same conversation. 'found' was formal
        // («وجدت هذه المنتجات») while its siblings were Gulf, so one search
        // answered in two voices.
        'found' => [
            'ar' => 'لقيت لك هذي القطع:',
            'en' => 'Here is what I found:',
        ],
        // "Show me more" (assistant-mind.php): the next four, and the end of them.
        'found_more' => [
            'ar' => 'وهذي قطع ثانية:',
            'en' => 'Here are some more:',
        ],
        // What the shopper was looking at and what they add now fit no piece together (assistant_answer).
        'found_apart' => [
            'ar' => 'ما لقيت قطعة تجمع الاثنين، وهذي نتيجة كلامك الأخير بروحه:',
            'en' => 'No piece matches both, so here is what I found for this alone:',
        ],
        'no_more' => [
            'ar' => 'هذي كل القطع اللي عندي لهذا البحث. قل لي نوع أو لون أو مقاس ثاني وأدوّر لك.',
            'en' => 'That is everything I have for this. Tell me another type, colour or size and I will look again.',
        ],
        // Not «طلبك» here either, for the same reason as no_idea. The three
        // near-misses each say which part was missing (assistant_search).
        // Size only: a missing colour is found_colour, and "closest" was untrue
        // of four other-coloured jackets.
        'found_near' => [
            'ar' => 'ما لقيت المقاس اللي طلبته متوفر، وهذي أقرب القطع عندنا:',
            'en' => 'I could not find that size in stock, so here are the closest pieces we have:',
        ],
        // "That IN this colour", not "this colour": a pink bra is in stock, so
        // «ما عندنا هذا اللون» was untrue of "pink jacket" — and "the same
        // pieces" was untrue of "yellow for men", which named no piece.
        'found_colour' => [
            'ar' => 'ما عندنا اللي تبيه بهذا اللون حاليًا، وهذي ألوان ثانية:',
            'en' => 'We do not have that in this colour right now; here are other colours:',
        ],
        'found_other' => [
            'ar' => 'ما عندنا اللي طلبته بالضبط، بس هذي قطع من نفس النوع:',
            'en' => 'We do not have exactly that, but here are pieces of the same kind:',
        ],
        // «للأسف ما عندنا هذا النوع» — NEGATION FIRST, unmistakably. «هذا ما
        // عندنا حاليًا» reads first as "THIS IS what we have", right above four
        // unrelated cards.
        // Everything that matched is out of stock in every size. Says so first, and does not promise a date.
        'sold_out' => [
            'ar' => 'للأسف هذا خلص من كل المقاسات حاليًا:',
            'en' => 'Sorry, that is sold out in every size right now:',
        ],
        'not_carried' => [
            'ar' => 'للأسف ما عندنا هذا النوع حاليًا، بس هذي قطع من تشكيلتنا ممكن تعجبك:',
            'en' => 'Sorry, we do not carry that right now, but here are a few pieces you might like:',
        ],
        // Each says only what the shelf query proves. "Most popular" is not
        // one of those things: nothing here reads sales.
        //
        // NO FIRST-PERSON PROMISE TO CHECK OUT. "I will take you through
        // checkout" is a control the assistant does not have, on the path that
        // leads to buying: «كمل الطلب» was then answered «ما لقيت شي». The bag
        // is the site's, and is where checkout starts.
        'recommend' => [
            'ar' => 'هذي مختارات من تشكيلتنا. أضف اللي يعجبك للسلة وكمّل الطلب من صفحة السلة.',
            'en' => 'Here are a few picks from our range. Add what you like to your bag and check out from there.',
        ],
        'recommend_sale' => [
            'ar' => 'هذي مختارات من تشكيلتنا، وبعضها عليه عرض الحين. أضف اللي يعجبك للسلة وكمّل الطلب من صفحة السلة.',
            'en' => 'Here are a few picks from our range, some of them on offer right now. Add what you like to your bag and check out from there.',
        ],
        // About marked-down ITEMS only, which the query proves, and said only
        // when no automatic rule is live (assistant_auto_discount_live). Not
        // "no offers": a code is a deal too, and nothing here can see one.
        'no_offers' => [
            'ar' => 'ما فيه قطع عليها تخفيض الحين، وإذا عندك كود خصم تقدر تكتبه عند إتمام الطلب. هذي مختارات من تشكيلتنا.',
            'en' => 'Nothing is marked down right now, and if you have a discount code you can enter it at checkout. Here are a few picks from our range.',
        ],
        // An automatic rule is live. Its minimum order and category need a
        // cart to check, hence "when your order qualifies".
        'offers_auto' => [
            'ar' => 'فيه خصم تلقائي الحين، وينحسب لك عند إتمام الطلب إذا انطبقت شروطه على طلبك. هذي مختارات من تشكيلتنا.',
            'en' => 'There is an automatic discount on right now, taken off at checkout when your order qualifies. Here are a few picks from our range.',
        ],
        // A coupon question (assistant_recommend). "At checkout", not a named
        // field: the live checkout is a build this repo does not have. The live
        // API takes a discount_code with the order, so the field is likely
        // there — and if it is not, or the code is refused, the WhatsApp route
        // still holds. THE OWNER SHOULD CONFIRM the live checkout has a code
        // box before this ships (SPORTA-AI-VOICE.md).
        'coupon' => [
            'ar' => 'ما أقدر أعطيك كود خصم من هني. إذا عندك كود، تقدر تكتبه عند إتمام الطلب، وإذا ما اشتغل راسلنا على واتساب ' . $phoneRtl . '.',
            'en' => 'I cannot give out discount codes here. If you have one, you can enter it at checkout, and if it does not work, WhatsApp us on ' . $phone . '.',
        ],
        // "Take me to checkout": where it is, and nothing the widget may not
        // have. (in_cart, "Added to your bag … shall we check out?", is gone:
        // nothing ever said it, the warmer bought audio for it, and it invited
        // exactly the reply that had no answer.)
        // Both halves are verbs, and no button is named: the live storefront
        // is a build this repo does not have, so its labels are not ours to
        // promise. "How do I order" and "take me to checkout" both land here.
        // 2026-12-27: it now also says what the order needs, that no account is needed, how it is paid and what delivery
        // costs (see $orderFeeEn above). The first sentence is unchanged.
        'checkout' => [
            // Every step, not only the first and the last (2026-12-22, owner: "make sporta ai full response").
            'ar' => 'افتح القطعة واختر مقاسها وأضفها للسلة. بعدين كمّل طلبك من السلة: اكتب اسمك ورقم هاتفك وعنوانك، واختر طريقة الدفع، وأكّد الطلب. ما تحتاج حساب.'
                . ' ' . assistant_payment_line($cfg['_checkout'] ?? null, true, $phone) . ' ' . $orderFeeAr . '.',
            'en' => 'Open a piece, choose its size and add it to your bag. Then complete your order from the bag: write your name, phone number and address, choose how to pay, and confirm. You do not need an account.'
                . ' ' . assistant_payment_line($cfg['_checkout'] ?? null, false, $phone) . ' ' . $orderFeeEn . '.',
        ],
    ];
    // A GREETING IS ANSWERED IN KIND (2026-12-27). «السلام عليكم» is how most Kuwaiti customers open a chat, and it got
    // «أهلًا بك في سبورتا» with no «وعليكم السلام»; «صباح الخير» got no «صباح النور». The welcome itself (the owner's own
    // line when one is saved) is unchanged and follows the answer. Three fixed lines per language, so they stay warmable.
    foreach (['greeting_salam' => ['وعليكم السلام. ', 'Wa alaikum assalam. '],
              'greeting_morning' => ['صباح النور. ', 'Good morning. '],
              'greeting_evening' => ['مساء النور. ', 'Good evening. ']] as $gk => $gp) {
        $t[$gk] = ['ar' => $gp[0] . $t['greeting']['ar'], 'en' => $gp[1] . $t['greeting']['en']];
    }

    return $t[$intent][$ar ? 'ar' : 'en'] ?? null;
}

// Every key of the table above, in the order the warmer buys them.
function assistant_canned_keys(): array
{
    $keys = ['delivery', 'returns', 'payment', 'sizes', 'contact', 'money', 'complaint', 'coupon_problem',
            'checkout_problem', 'site_problem', 'courier',
            'cancel', 'location', 'invoice', 'thanks', 'bye', 'ack', 'greeting', 'ask_track', 'ask_track_eta',
            'stage_received', 'stage_packing', 'stage_shipped', 'stage_delivered', 'stage_delivered_old', 'stage_unpaid',
            'stage_cancelled', 'stage_refunded', 'stage_voided', 'no_order', 'no_idea', 'need_item', 'found', 'found_near', 'found_colour', 'found_other', 'found_more', 'found_apart', 'no_more',
            'not_carried', 'sold_out', 'recommend', 'recommend_sale', 'no_offers', 'offers_auto', 'coupon', 'checkout',
            'not_received', 'refund', 'order_change', 'restock', 'no_number', 'stage_late', 'ask_track_missing', 'privacy_request'];
    // The three greetings in kind are fixed lines only where the manners layer is not loaded (see $greetKind in
    // assistant_answer_one): with it they are never said, and a voice bought for them would be money for nothing.
    if (!function_exists('assistant_manners_finish')) array_push($keys, 'greeting_salam', 'greeting_morning', 'greeting_evening');
    return $keys;
}

// Which greeting a hello is, so it can be answered in kind (assistant_canned: greeting_salam / _morning / _evening).
// Null for every other hello («هلا», "hi"), which the welcome line already answers.
function assistant_greeting_kind(string $message): ?string
{
    $t = assistant_normalise($message);
    if (assistant_has($t, ['السلام عليكم', 'سلام عليكم', 'السلام عليك', 'سلام عليك', '^سلام$', 'salam', 'salamu', 'salaam', 'assalam', 'assalamu',
                           'asalamu', 'asalam'])) return 'greeting_salam';
    if (assistant_has($t, ['صباح الخير', 'صباح النور', 'صباح الورد', '^صباحو', 'صبحكم الله بالخير', 'صبحك الله بالخير', 'good morning'])) return 'greeting_morning';
    if (assistant_has($t, ['مساء الخير', 'مساء النور', 'مساء الورد', 'مسا الخير', 'مسا النور', 'مساج الخير', 'مساج الله بالخير', 'مساكم الله بالخير',
                           'مساك الله بالخير', 'good evening'])) return 'greeting_evening';
    return null;
}

// A connection for the warmer, or null — never store_db()'s exit. The same
// DSN and options store_db() uses, with a short connect timeout so a
// database that is down costs the warmer three seconds, not a minute.
function assistant_db_or_null(array $cfg): ?PDO
{
    if ((string) ($cfg['db_name'] ?? '') === '') return null;
    try {
        return new PDO(
            'mysql:host=' . ($cfg['db_host'] ?? 'localhost') . ';dbname=' . $cfg['db_name'] . ';charset=utf8mb4',
            (string) ($cfg['db_user'] ?? ''), (string) ($cfg['db_pass'] ?? ''),
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
             PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_TIMEOUT => 3]
        );
    } catch (Throwable $e) {
        return null;
    }
}

// Every fixed sentence, both languages — what the voice warmer buys up front,
// and the only sentences that are ever signed for speech (assistant_answer).
// Derived from the table above, so it cannot list a sentence the shop no
// longer says or miss one it just started saying.
//
// The settings-dependent lines are resolved here the same way the answer
// resolves them: from $cfg['_checkout'] when the caller already has it, else
// from the database. cron-voice.php calls this with the config alone, so it
// reads the same row the API reads, and warms the sentence the API will say.
//
// A DATABASE THAT IS DOWN DOES NOT STOP THE WARMER. store_db() answers a
// failed connection with store_out(500) — an exit no try/catch can see — so
// the warmer and its status page used to die on a DB outage although only
// two of the lines read a setting. assistant_db_or_null() connects without
// that exit; with no database the two lines take their defaults (the 1 KWD
// fee, the "shown at checkout" payment sentence) and the rest warm as usual.
function assistant_canned_lines(array $cfg, ?PDO $db = null): array
{
    if (!array_key_exists('_checkout', $cfg) || !array_key_exists('_returns', $cfg) || !array_key_exists('_shipping', $cfg)) {
        $db ??= assistant_db_or_null($cfg);
        if (!array_key_exists('_checkout', $cfg)) $cfg['_checkout'] = $db !== null ? assistant_checkout_facts($db) : null;
        if ($db !== null) $cfg = assistant_policy_facts($db, $cfg);
    }
    $keys = assistant_canned_keys();
    $out = ['ar' => [], 'en' => []];
    foreach ($keys as $k) {
        $out['ar'][] = assistant_canned($cfg, $k, true);
        $out['en'][] = assistant_canned($cfg, $k, false);
    }
    return $out;
}

// ------------------------------------------------------ the optional LLM seam
//
// Returns null unless a key is configured, and null is the normal case. When
// it IS configured the model receives the shop's answer, the data behind it,
// and the customer's message, and is asked only to word the reply.
//
// It is never given the database, never asked what an order's status is, and
// its answer is discarded if the request fails or is slow — the deterministic
// reply is already in hand, so the fallback costs nothing. A shop assistant
// that breaks when a card expires or an API has an outage is worse than one
// that is merely plain.

// The request, extracted so the test can assert exactly what is sent.
//
// THE FACTS ARE IN `system`, THE CUSTOMER IS IN `messages`. They used to share
// one user string, "FACTS: … CUSTOMER: …", so a customer could type their own
// FACTS section. And "say you will pass it to a colleague" is gone: a handoff
// only happens for contact, cancel and a failed search, so a reworded
// delivery answer promised a follow-up nobody would ever receive.
//
// NO SENTENCE COUNT. "Two sentences at most" told the model to squeeze the
// returns answer — four conditions, an exception for women's clothing — into
// two, and the easy way to do that is to drop the exception. assistant_llm_
// accept only refuses ADDED numbers and addresses, so "free returns within 14
// days" with no exception would have passed: a promise the shop refuses at
// pickup. The model is told to keep every condition, and no longer than the
// shop's own answer, instead.
//
// Haiku 5.5 thinks by default and its first content block can be a thinking
// block; thinking off and low effort keep a rewording inside the 6 s timeout
// and ASSISTANT_LLM_MAX_TOKENS. Sent ONLY to that family: other models the
// owner might configure reject one or both fields with a 400.
//
// The token budget fits the longest bubble the model may be asked to reword
// (ASSISTANT_LLM_MAX_CHARS) in Arabic, which costs more tokens per character
// than English; a reply cut off at the budget is discarded, not shown.
const ASSISTANT_LLM_MAX_TOKENS = 700;
function assistant_llm_request(array $cfg, string $message, string $reply, ?array $data, bool $ar): array
{
    $json = $data ? (string) json_encode($data, JSON_UNESCAPED_UNICODE) : '';
    // THE REGISTER, NAMED. "Reply in Arabic" let the model pick one, so with
    // a key configured the found / found_near / not_carried family — Kuwaiti
    // on purpose, like no_idea beside it — came back in whatever voice it chose.
    // "The SHOP ANSWER's register", not "Kuwaiti": the order-stage lines are
    // plain formal Arabic, and the prompt said otherwise of them.
    $system = ($ar ? 'Reply in Arabic. Keep the register of the SHOP ANSWER (Kuwaiti/Gulf where it is Gulf, plain formal Arabic where it is formal). '
                   : 'Reply in English. ')
        . 'You are the assistant for Sporta, a sportswear shop in Kuwait. Reword the SHOP ANSWER for the customer. '
        . 'Keep every number, price, phone number, email address and order number exactly as written. '
        . 'Never add a status, price, fee, discount, date, stock level or promise of follow-up. '
        . 'If the customer asks for anything the SHOP ANSWER does not cover, output the SHOP ANSWER unchanged. '
        . 'Keep every condition of the SHOP ANSWER — who and what it applies to, every exception, every number — '
        . 'and do not make it longer than the SHOP ANSWER.'
        . "\n\nSHOP ANSWER:\n" . $reply
        . ($json !== '' ? "\n\nDATA (reference only; never output JSON):\n" . $json : '');
    $model = (string) ($cfg['ai_model'] ?? 'claude-haiku-5-5');
    // The customer's words reach the model through assistant_redact, like the handoff: a pasted card is not sent anywhere.
    $req = ['model' => $model, 'max_tokens' => ASSISTANT_LLM_MAX_TOKENS, 'system' => $system,
            'messages' => [['role' => 'user', 'content' => assistant_redact($message)]]];
    if (str_starts_with($model, 'claude-haiku-5')) {
        $req['thinking'] = ['type' => 'disabled'];
        $req['output_config'] = ['effort' => 'low'];
    }
    return $req;
}

// The longest reply the model may send. ABOVE the longest fixed sentence in
// either language (returns: about 260 characters in English, 230 in Arabic)
// with room for a rewording to say it more warmly — and the test measures
// that it stays so. 400 was set when a two-sentence rule kept replies short;
// it still fits.
const ASSISTANT_LLM_MAX_CHARS = 540;      // one and a half times the longest fixed sentence (356 characters since the how-to-order line took the payment and fee, 2026-12-31)

// The model's text, or null — and null whenever it is anything but a
// rewording of what the shop already said. A cut-off reply (max_tokens), a
// refusal, an over-long bubble, or ANY number, SP order number, link or email
// address that is not in the shop's own answer and data sends the
// deterministic reply instead. Numbers are compared as whole tokens, so an
// invented "4" does not pass on the "24" in the facts; the SP pattern is
// case-sensitive and needs a digit, so "Sporta" is not an order number.
//
// AND IN THE OTHER DIRECTION. It only refused what the model ADDED, so the
// contact answer with its direction mark dropped (which shows «22091914 965+»
// in the RTL bubble) passed, and so did «الإرجاع مجاني خلال 14 يومًا» — the
// returns answer with the unworn/tags condition and the women's-clothing
// exception gone, in Western digits. "Keep every condition" was a request.
// Now it is checked:
//   * every number, phone, email and SP number the shop said is still there;
//   * every condition word the shop said is still there (women's clothing,
//     unworn, tags, "confirmed orders");
//   * in Arabic, Western digits only where the shop wrote them (the phone),
//     and the phone's left-to-right mark is put back if it was dropped;
//   * no longer than 1.3× the shop's own sentence.
//
// AND WHAT THE WORDS MEAN, as far as words can show it. Presence was not
// enough: «تقدر ترجع القطعة الملبوسة … والاستبدال للملابس النسائية فقط»
// kept "women's clothing" and «ملبوس» and inverted both; "Returns are not
// free", "Your order has shipped and arrives today", "Everything is free
// today!" all passed. So:
//   * the condition phrases are matched whole — «غير ملبوس», «فإرجاع فقط»,
//     "returned but not exchanged" — not their nouns;
//   * a phone in the shop's answer must come back exactly, «‎+965 …» in
//     Arabic, so «965 22091914» (which reads «22091914 965» in the bubble) is
//     refused;
//   * a word that changes a promise — not, free, today, half, %, shipped,
//     only, without … — may not appear more often than the shop said it.
// The first line of defence is that policy lines are never sent at all
// (assistant_llm_rewordable); this is the second.
function assistant_llm_accept(?array $j, string $reply, ?array $data, bool $ar = false): ?string
{
    if ($j === null || ($j['stop_reason'] ?? '') !== 'end_turn') return null;
    $out = '';
    foreach ((array) ($j['content'] ?? []) as $b) {
        if (is_array($b) && ($b['type'] ?? '') === 'text') { $out = trim((string) ($b['text'] ?? '')); break; }
    }
    if ($out === '' || mb_strlen($out) > ASSISTANT_LLM_MAX_CHARS) return null;
    $tok = function (string $s): array {
        $s = strtr($s, ['٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9',
                        '۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9','٫'=>'.']);
        preg_match_all('/\d+(?:\.\d+)?|(?<![A-Za-z0-9])SP(?=[A-Z0-9]*\d)[A-Z0-9]{4,}|https?:\/\/\S+|www\.\S+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/u', $s, $m);
        return array_map(fn ($x) => rtrim($x, '.,'), $m[0]);
    };
    $allowed = $tok($reply . ' ' . ($data ? (string) json_encode($data, JSON_UNESCAPED_UNICODE) : ''));
    $got = $tok($out);
    foreach ($got as $t) if (!in_array($t, $allowed, true)) return null;
    foreach ($tok($reply) as $t) if (!in_array($t, $got, true)) return null;
    if (mb_strlen($out) > (int) ceil(mb_strlen($reply) * 1.3)) return null;
    $nr = assistant_normalise($reply);
    $no = assistant_normalise($out);
    foreach (['unworn', 'tag', 'confirmed', 'our review', 'within 14 days', 'مراجعتنا',
              'غير ملبوس', 'بطاقات', 'المؤكدة'] as $w) {
        $w = assistant_normalise($w);
        if (str_contains($nr, $w) && !str_contains($no, $w)) return null;
    }
    // Words that change a promise: no more of them than the shop said. English
    // as whole words; Arabic of four letters or more as a piece of a word
    // («مجان» is in مجاني, مجانًا, مجانيان), shorter Arabic as a whole word
    // after an optional و/ف/ب/ال («بس» is inside «ملابس»).
    $count = function (string $hay, string $w): int {
        if ($w === "n't") return substr_count($hay, $w);
        if (preg_match('/^[a-z\' ]+$/', $w)) {
            return preg_match_all('/(?<![a-z0-9])' . preg_quote($w, '/') . '(?![a-z0-9])/u', $hay);
        }
        if (mb_strlen($w) >= 4) return mb_substr_count($hay, $w);
        return preg_match_all('/(?<![\p{L}\p{N}])(?:[وفب]|ال|وال|بال)?' . preg_quote($w, '/') . '(?![\p{L}\p{N}])/u', $hay);
    };
    foreach (['not', "n't", 'no', 'never', 'free', 'today', 'tomorrow', 'half', 'shipped', 'only', 'except',
              'without', 'worn', 'optional', 'guarantee', 'guaranteed', 'same day', 'غير', 'مجان', 'اليوم', 'بكره',
              'نص', 'نصف', 'فقط', 'بس', 'بدون', 'الا', 'ما عدا', 'ملبوس', 'شحن', 'انشحن'] as $w) {
        $w = assistant_normalise($w);
        if ($count($no, $w) > $count($nr, $w)) return null;
    }
    // A NEGATION THE SHOP SAID MAY NOT DISAPPEAR. The loop above stops a "not" from
    // being ADDED; this stops one from being DROPPED, which is the same lie the
    // other way round. Counted across the English and Arabic negations together,
    // so "could not find" may become "isn't in stock" but not "is in stock".
    $negs = fn (string $h) => array_sum(array_map(fn ($w) => $count($h, assistant_normalise($w)),
        ['not', "n't", 'no', 'never', 'cannot', 'ما', 'لا', 'لم', 'لن', 'للاسف', 'بدون']));
    if ($negs($nr) > $negs($no)) return null;
    if (substr_count($out, '%') + substr_count($out, '٪') > substr_count($reply, '%') + substr_count($reply, '٪')) return null;
    if ($ar) {
        // Western digit runs only where the shop's Arabic has them.
        preg_match_all('/[0-9]+/', $reply, $rm);
        preg_match_all('/[0-9]+/', $out, $om);
        foreach ($om[0] as $d) if (!in_array($d, $rm[0], true)) return null;
        // Two digit systems in one sentence is the mix test:arabic forbids.
        foreach (preg_split('/(?<=[.!؟?])\s+/u', $out) ?: [] as $sentence) {
            if (preg_match('/[٠-٩]/u', $sentence) && preg_match('/[0-9]/', $sentence)) return null;
        }
        $out = preg_replace('/(?<!\x{200E})\+(?=\d)/u', "\u{200E}+", $out) ?? $out;
    }
    // The phone exactly as the shop wrote it, mark and all.
    if (preg_match_all('/\x{200E}?\+\d[\d ]{5,}\d/u', $reply, $pm)) {
        foreach ($pm[0] as $phone) if (!str_contains($out, $phone)) return null;
    }
    return $out;
}

// WHICH ANSWERS A MODEL MAY REWORD AT ALL. Only the ones that carry no
// policy: what search found, the shelf, a hello, a thank-you, "nothing
// matched". Never returns, cancel, delivery, payment, an order's stage, the
// money, complaint and checkout lines, a coupon or an offer — each is a
// condition or a promise, and a rewording that keeps every word can still
// turn it round.
function assistant_llm_rewordable(array $cfg, string $reply, bool $ar): bool
{
    // NOT found_near / found_colour / found_other / not_carried / no_idea. Each is
    // a claim about STOCK made by its negation — "I could not find that size in
    // stock", "we do not carry that" — and a rewording that drops the "not" says
    // the opposite of what the database found ("Great news, those pieces are
    // available in that size") over cards that are not. They are the shop's
    // sentence or nothing. (assistant_llm_accept also refuses a lost negation, for
    // any line it is ever given.)
    foreach (['found', 'recommend', 'greeting', 'thanks', 'bye', 'ack'] as $k) {
        if (assistant_canned($cfg, $k, $ar) === $reply) return true;
    }
    return false;
}

function assistant_llm(array $cfg, string $message, string $reply, ?array $data, bool $ar): ?string
{
    return assistant_llm_call($cfg, $message, $reply, $data, $ar)['text'];
}

// The same call, with what happened: the /backends "Test" button reports it.
//   status  off        no key or no address: nothing was sent
//           answered   the model answered and the answer passed assistant_llm_accept
//           refused    the model answered (200) and its answer was thrown away
//           http_error the API answered with another status (401 = the key was refused)
//           no_answer  no answer at all (timeout, DNS, connection)
// Never the key, never the API's response body: only the status code.
function assistant_llm_call(array $cfg, string $message, string $reply, ?array $data, bool $ar): array
{
    $key = (string) ($cfg['ai_key'] ?? '');
    $url = (string) ($cfg['ai_url'] ?? '');
    if ($key === '' || $url === '') return ['text' => null, 'status' => 'off', 'http' => 0, 'ms' => 0];
    $t0 = microtime(true);

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        // Short on purpose. This runs while a customer waits on a Kuwaiti
        // mobile connection, and the deterministic answer is already written.
        CURLOPT_TIMEOUT => 6,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'x-api-key: ' . $key,
            'anthropic-version: 2023-06-01',
        ],
        CURLOPT_POSTFIELDS => json_encode(assistant_llm_request($cfg, $message, $reply, $data, $ar), JSON_UNESCAPED_UNICODE),
    ]);
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $ms = (int) round((microtime(true) - $t0) * 1000);
    if ($code !== 200 || !is_string($body)) {
        return ['text' => null, 'status' => $code === 0 ? 'no_answer' : 'http_error', 'http' => $code, 'ms' => $ms];
    }
    $j = json_decode($body, true);
    $text = assistant_llm_accept(is_array($j) ? $j : null, $reply, $data, $ar);
    return ['text' => $text, 'status' => $text === null ? 'refused' : 'answered', 'http' => 200, 'ms' => $ms];
}

// ------------------------------------------------- the owner's settings
//
// /backends -> "Sporta AI" (owner request 2026-11-11, "make sporta ai setup at
// backends"). Two rows of the existing `settings` table, no migration:
//
//   settings.assistant_config  { enabled, ai_enabled, welcome_ar, welcome_en,
//                                ai_model, late_hours, handoff_phone, handoff_email }
//   settings.assistant_secret  { ai_key }  WRITE-ONLY: no route returns it, the
//                                admin only ever learns "set / not set".
//
// THE CONFIG FILE STAYS THE FALLBACK. Every field means "use the server's value"
// when it is empty ('' / 0), and a shop with neither row behaves exactly as it
// did before this screen existed: assistant_effective_config returns $cfg
// unchanged. A saved value OVERRIDES config.php (the live config is root-owned
// and read-only, which is why the owner needs a screen at all).
//
// WHAT IS NOT EDITABLE HERE, ON PURPOSE: the model's ADDRESS (ai_url). The admin
// never sees the API key, but an admin who could point ai_url at their own host
// would be sent the key the server holds on the next question. The address is
// config.php's, or the Anthropic API when the config names none.
//
// Every value is validated on save (assistant_settings_save) AND again on read,
// so a row edited by hand in phpMyAdmin degrades to "use the server's value",
// never to a broken answer.
const ASSISTANT_SETTINGS_ROW = 'assistant_config';
const ASSISTANT_SECRET_ROW = 'assistant_secret';
const ASSISTANT_WELCOME_MAX = 300;
const ASSISTANT_LATE_HOURS_MAX = 720;      // 30 days
const ASSISTANT_DEFAULT_AI_URL = 'https://api.anthropic.com/v1/messages';
const ASSISTANT_DEFAULT_AI_MODEL = 'claude-haiku-5-5';   // the same default assistant_llm_request uses
const ASSISTANT_DEFAULT_LATE_HOURS = 48;                 // the same default assistant_order uses
const ASSISTANT_DEFAULT_PHONE = '+965 22091914';         // the same defaults assistant_canned uses
const ASSISTANT_DEFAULT_EMAIL = 'cs@sporta.com.kw';

/** Off when the effective config says so. Absent means on. */
function assistant_is_off(array $cfg): bool
{
    return ($cfg['assistant_enabled'] ?? true) === false;
}

/** The one sentence the assistant says while it is switched off: it is off, and how to reach a person. */
function assistant_off_line(array $cfg, bool $ar): string
{
    $phone = (string) ($cfg['shop_phone'] ?? ASSISTANT_DEFAULT_PHONE);
    $email = (string) ($cfg['shop_email'] ?? ASSISTANT_DEFAULT_EMAIL);
    return $ar
        ? 'المساعد متوقف حاليًا. يسعدنا خدمتك عبر واتساب أو الاتصال على ' . "\u{200E}" . $phone . '، أو عبر البريد ' . $email
        : 'The assistant is switched off right now. We are happy to help on WhatsApp or by phone at ' . $phone . ', or by email at ' . $email;
}

// ---- one validator per field. $strict: on a bad value, store_fail(code) (the
// save) or return the "use the server's value" default (the read).
function assistant_setting_fail(bool $strict, string $code, mixed $fallback): mixed
{
    if ($strict) store_fail($code);
    return $fallback;
}

function assistant_clean_bool(mixed $v, bool $default, string $field, bool $strict): bool
{
    if ($v === null) return $default;
    if (is_bool($v)) return $v;
    if ($v === 1 || $v === '1') return true;
    if ($v === 0 || $v === '0') return false;
    return assistant_setting_fail($strict, 'invalid_assistant_' . $field, $default);
}

/** Plain text, one paragraph, no markup, no link, no price. '' = the shop's own sentence. */
function assistant_clean_welcome(mixed $v, string $lang, bool $strict): string
{
    $field = 'assistant_welcome_' . $lang;
    if ($v === null) return '';
    if (!is_string($v) || !mb_check_encoding($v, 'UTF-8') || strlen($v) > 4096) return assistant_setting_fail($strict, 'invalid_' . $field, '');
    // White space (newlines included) becomes one space: the widget shows one bubble.
    $t = preg_replace('/[\x00-\x1F\x7F\x{2028}\x{2029}]+/u', ' ', $v) ?? '';
    $t = trim(preg_replace('/\s+/u', ' ', $t) ?? '');
    if ($t === '') return '';
    if (mb_strlen($t) > ASSISTANT_WELCOME_MAX) return assistant_setting_fail($strict, 'too_long_' . $field, '');
    // No markup: the widget shows text, and a "<" here is a paste from somewhere else.
    if (preg_match('/[<>]/', $t)) return assistant_setting_fail($strict, 'html_in_' . $field, '');
    // No link: the shop's assistant is not where a link a shopper did not expect
    // should come from (a stolen admin login would make it a phishing line).
    if (preg_match('~(?:[a-z][a-z0-9+.\-]*://|www\.|\b[a-z0-9\-]+\.(?:com|net|org|kw|io|me|ly|co)\b)~i', $t)) {
        return assistant_setting_fail($strict, 'link_in_' . $field, '');
    }
    // No price: every number a shopper is charged comes from store_price_lines(),
    // the same rule as the site-content editor (store_content_has_price).
    if (defined('STORE_CONTENT_PRICE_RE') && preg_match(STORE_CONTENT_PRICE_RE, $t)) {
        return assistant_setting_fail($strict, 'price_in_' . $field, '');
    }
    return $t;
}

/** An Anthropic model id: lower case letters, digits, dots and hyphens. '' = the server's. */
function assistant_clean_model(mixed $v, bool $strict): string
{
    if ($v === null) return '';
    if (!is_string($v)) return assistant_setting_fail($strict, 'invalid_assistant_ai_model', '');
    $t = trim($v);
    if ($t === '') return '';
    if (!preg_match('/^[a-z0-9][a-z0-9.\-]{2,63}$/D', $t)) return assistant_setting_fail($strict, 'invalid_assistant_ai_model', '');
    return $t;
}

/** Whole hours, 1 to 720. 0 = the server's (48 when the config has none). */
function assistant_clean_hours(mixed $v, bool $strict): int
{
    if ($v === null || $v === '' || $v === 0 || $v === '0') return 0;
    if (is_int($v)) $n = $v;
    elseif (is_string($v) && preg_match('/^[0-9]{1,4}$/D', trim($v))) $n = (int) trim($v);
    elseif (is_float($v) && floor($v) === $v) $n = (int) $v;
    else return assistant_setting_fail($strict, 'invalid_assistant_late_hours', 0);
    if ($n < 24 || $n > ASSISTANT_LATE_HOURS_MAX) return assistant_setting_fail($strict, 'invalid_assistant_late_hours', 0);
    return $n;
}

/**
 * The number the assistant gives for WhatsApp and calls, kept in the form its
 * sentences print ("+965 22091914"). Accepts spaces, dashes, brackets, a leading
 * + or 00, Arabic-Indic digits; eight digits alone are a Kuwaiti number.
 */
function assistant_clean_phone(mixed $v, bool $strict): string
{
    if ($v === null) return '';
    if (!is_string($v) || strlen($v) > 64) return assistant_setting_fail($strict, 'invalid_assistant_handoff_phone', '');
    $s = trim(strtr($v, [
        '٠'=>'0','١'=>'1','٢'=>'2','٣'=>'3','٤'=>'4','٥'=>'5','٦'=>'6','٧'=>'7','٨'=>'8','٩'=>'9',
        '۰'=>'0','۱'=>'1','۲'=>'2','۳'=>'3','۴'=>'4','۵'=>'5','۶'=>'6','۷'=>'7','۸'=>'8','۹'=>'9',
        "\u{200E}" => '', "\u{200F}" => '',
    ]));
    if ($s === '') return '';
    if (!preg_match('/^\+?[0-9][0-9 ()\-]{5,22}$/D', $s)) return assistant_setting_fail($strict, 'invalid_assistant_handoff_phone', '');
    $plus = str_starts_with($s, '+');
    $d = preg_replace('/[^0-9]/', '', $s) ?? '';
    if (!$plus && str_starts_with($d, '00')) { $d = substr($d, 2); $plus = true; }
    if (!$plus && strlen($d) === 8) $d = '965' . $d;
    if (strlen($d) < 8 || strlen($d) > 15 || $d[0] === '0') return assistant_setting_fail($strict, 'invalid_assistant_handoff_phone', '');
    return (str_starts_with($d, '965') && strlen($d) === 11) ? '+965 ' . substr($d, 3) : '+' . $d;
}

/** The same address rule as the site-content contact e-mail (no ? & # %, so it can never carry a second recipient). */
function assistant_clean_email(mixed $v, bool $strict): string
{
    if ($v === null) return '';
    if (!is_string($v) || strlen($v) > 254) return assistant_setting_fail($strict, 'invalid_assistant_handoff_email', '');
    $t = trim($v);
    if ($t === '') return '';
    if (strlen($t) > 120 || filter_var($t, FILTER_VALIDATE_EMAIL) === false
        || !preg_match('~^[A-Za-z0-9.!$*+/=^_{|}\~\-]+@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)+$~D', $t)) {
        return assistant_setting_fail($strict, 'invalid_assistant_handoff_email', '');
    }
    return $t;
}

/**
 * A plausible API key: 20 to 256 of letters, digits, "-" and "_" ("sk-ant-api03-..."
 * is one). The refusal never names the value, and nothing here logs it.
 */
function assistant_clean_key(mixed $v, bool $strict): string
{
    if (!is_string($v)) return assistant_setting_fail($strict, 'invalid_ai_key', '');
    $t = trim($v);
    if (!preg_match('/^[A-Za-z0-9_\-]{20,256}$/D', $t)) return assistant_setting_fail($strict, 'invalid_ai_key', '');
    return $t;
}

/** One settings row as an array; [] when it is absent or not JSON. */
function assistant_settings_row(PDO $db, string $name): array
{
    if (function_exists('store_setting_row')) return store_setting_row($db, $name);
    $q = $db->prepare('select value from settings where name = ?');
    $q->execute([$name]);
    $v = json_decode((string) ($q->fetchColumn() ?: ''), true);
    return is_array($v) ? $v : [];
}

/**
 * The saved settings, every field re-validated. `saved` says whether the row
 * exists at all: only then do its switches override the config.
 */
function assistant_settings(PDO $db): array
{
    $raw = assistant_settings_row($db, ASSISTANT_SETTINGS_ROW);
    return [
        'saved'         => $raw !== [],
        'enabled'       => assistant_clean_bool($raw['enabled'] ?? null, true, 'enabled', false),
        'ai_enabled'    => assistant_clean_bool($raw['ai_enabled'] ?? null, true, 'ai_enabled', false),
        'welcome_ar'    => assistant_clean_welcome($raw['welcome_ar'] ?? null, 'ar', false),
        'welcome_en'    => assistant_clean_welcome($raw['welcome_en'] ?? null, 'en', false),
        'ai_model'      => assistant_clean_model($raw['ai_model'] ?? null, false),
        'late_hours'    => assistant_clean_hours($raw['late_hours'] ?? null, false),
        'handoff_phone' => assistant_clean_phone($raw['handoff_phone'] ?? null, false),
        'handoff_email' => assistant_clean_email($raw['handoff_email'] ?? null, false),
    ];
}

/** The key saved in /backends, or ''. Read by the server only. */
function assistant_secret_key(PDO $db): string
{
    $raw = assistant_settings_row($db, ASSISTANT_SECRET_ROW);
    return isset($raw['ai_key']) ? assistant_clean_key($raw['ai_key'], false) : '';
}

/**
 * $cfg with the owner's saved values laid over it. Nothing saved, or a database
 * that cannot be read: $cfg exactly as it came (today's behaviour).
 */
function assistant_effective_config(?PDO $db, array $cfg): array
{
    if ($db === null) return $cfg;
    try {
        $s = assistant_settings($db);
        $key = assistant_secret_key($db);
    } catch (Throwable $e) {
        // A missing table or a lost connection must not take the assistant down
        // with it: the config file still describes a working assistant.
        return $cfg;
    }
    if ($s['saved']) $cfg['assistant_enabled'] = $s['enabled'];
    if ($s['welcome_ar'] !== '') $cfg['assistant_welcome_ar'] = $s['welcome_ar'];
    if ($s['welcome_en'] !== '') $cfg['assistant_welcome_en'] = $s['welcome_en'];
    if ($s['ai_model'] !== '') $cfg['ai_model'] = $s['ai_model'];
    if ($s['late_hours'] > 0) $cfg['assistant_late_hours'] = $s['late_hours'];
    if ($s['handoff_phone'] !== '') $cfg['shop_phone'] = $s['handoff_phone'];
    if ($s['handoff_email'] !== '') $cfg['shop_email'] = $s['handoff_email'];
    // ONE CONTACT, NOT TWO. /backends -> Site content holds the phone, WhatsApp number and e-mail every page shows;
    // the assistant had its own pair and never read that one, so an owner who changed the shop's number there kept an
    // assistant that gave out the old one. The assistant's own saved value still wins; without one, the shop's does.
    try {
        if (($s['handoff_phone'] === '' || $s['handoff_email'] === '') && function_exists('store_site_content')) {
            $contact = store_site_content($db)['contact'];
            $num = preg_replace('/\D+/', '', (string) ($contact['whatsapp'] !== '' ? $contact['whatsapp'] : $contact['phone'])) ?? '';
            // Only a number that IS a Kuwaiti phone: 8 digits, or 965 and 8. A link with other digits in it
            // ("https://wa.me/96522091914?text=1" reads 965220919141) would be quoted wrong, so it keeps the config's.
            if (strlen($num) === 8) $num = '965' . $num;
            if ($s['handoff_phone'] === '' && strlen($num) === 11 && str_starts_with($num, '965')) {
                $cfg['shop_phone'] = '+965 ' . substr($num, 3);
            }
            $mail = (string) $contact['email'];
            if ($s['handoff_email'] === '' && $mail !== '' && filter_var($mail, FILTER_VALIDATE_EMAIL) !== false && strlen($mail) <= 120) {
                $cfg['shop_email'] = $mail;
            }
        }
    } catch (Throwable $e) {
        // No row, no table: the config's own contact stands.
    }
    if ($key !== '') {
        $cfg['ai_key'] = $key;
        // A config without an address (ai_url absent or '') would otherwise make
        // the saved key do nothing. Only when the ADMIN supplied a key: a config
        // that names no address and no key stays without the model, as before.
        if ((string) ($cfg['ai_url'] ?? '') === '') $cfg['ai_url'] = ASSISTANT_DEFAULT_AI_URL;
    }
    // "AI phrasing off" stops the model whichever key is in force, the config's included.
    if ($s['saved'] && !$s['ai_enabled']) $cfg['ai_key'] = '';
    return $cfg;
}

/**
 * What /backends shows: the saved values, the server's values beside them (what
 * an empty field falls back to), and the key only as set / not set.
 */
function assistant_admin_view(PDO $db, array $cfg): array
{
    $s = assistant_settings($db);
    $eff = assistant_effective_config($db, $cfg);
    $serverKey = trim((string) ($cfg['ai_key'] ?? '')) !== '';
    $adminKey = assistant_secret_key($db) !== '';
    return [
        'enabled'       => $s['saved'] ? $s['enabled'] : !assistant_is_off($cfg),
        'ai_enabled'    => $s['ai_enabled'],
        'welcome_ar'    => $s['welcome_ar'],
        'welcome_en'    => $s['welcome_en'],
        'ai_model'      => $s['ai_model'],
        'late_hours'    => $s['late_hours'],
        'handoff_phone' => $s['handoff_phone'],
        'handoff_email' => $s['handoff_email'],
        'ai_key_set'    => $adminKey,
        // What an empty field means: the values the config (or the code) gives.
        'server' => [
            'ai_key_set'    => $serverKey,
            'ai_model'      => (string) ($cfg['ai_model'] ?? ASSISTANT_DEFAULT_AI_MODEL),
            'late_hours'    => store_config_int($cfg['assistant_late_hours'] ?? null, ASSISTANT_DEFAULT_LATE_HOURS, 1, PHP_INT_MAX),
            'handoff_phone' => (string) ($cfg['shop_phone'] ?? ASSISTANT_DEFAULT_PHONE),
            'handoff_email' => (string) ($cfg['shop_email'] ?? ASSISTANT_DEFAULT_EMAIL),
            'welcome_ar'    => (string) assistant_canned($cfg, 'greeting', true),
            'welcome_en'    => (string) assistant_canned($cfg, 'greeting', false),
        ],
        // Whether a question would reach the model now (a key and an address in force).
        'ai_active' => trim((string) ($eff['ai_key'] ?? '')) !== '' && trim((string) ($eff['ai_url'] ?? '')) !== '',
        'limits' => ['welcome' => ASSISTANT_WELCOME_MAX, 'late_hours' => ASSISTANT_LATE_HOURS_MAX],
    ];
}

/**
 * The save. Every field is validated; a field the body does not carry keeps its
 * saved value. The key: `ai_key` (a non-empty string) replaces it, `ai_key_clear`
 * (true) removes it, neither keeps it. Answers assistant_admin_view, never the key.
 */
function assistant_settings_save(PDO $db, array $cfg, mixed $b): array
{
    if (!is_array($b) || ($b !== [] && array_is_list($b))) store_fail('invalid_assistant_settings');
    $cur = assistant_settings($db);
    $has = static fn (string $k): bool => array_key_exists($k, $b);
    $next = [
        'enabled'       => $has('enabled') ? assistant_clean_bool($b['enabled'], true, 'enabled', true) : $cur['enabled'],
        'ai_enabled'    => $has('ai_enabled') ? assistant_clean_bool($b['ai_enabled'], true, 'ai_enabled', true) : $cur['ai_enabled'],
        'welcome_ar'    => $has('welcome_ar') ? assistant_clean_welcome($b['welcome_ar'], 'ar', true) : $cur['welcome_ar'],
        'welcome_en'    => $has('welcome_en') ? assistant_clean_welcome($b['welcome_en'], 'en', true) : $cur['welcome_en'],
        'ai_model'      => $has('ai_model') ? assistant_clean_model($b['ai_model'], true) : $cur['ai_model'],
        'late_hours'    => $has('late_hours') ? assistant_clean_hours($b['late_hours'], true) : $cur['late_hours'],
        'handoff_phone' => $has('handoff_phone') ? assistant_clean_phone($b['handoff_phone'], true) : $cur['handoff_phone'],
        'handoff_email' => $has('handoff_email') ? assistant_clean_email($b['handoff_email'], true) : $cur['handoff_email'],
    ];
    $clear = $has('ai_key_clear') ? assistant_clean_bool($b['ai_key_clear'], false, 'ai_key_clear', true) : false;
    $newKey = null;
    if ($has('ai_key') && $b['ai_key'] !== null && $b['ai_key'] !== '') {
        if ($clear) store_fail('ai_key_conflict');
        $newKey = assistant_clean_key($b['ai_key'], true);
    }
    // Both rows in one transaction: a key saved beside a refused setting is not half a save.
    $db->beginTransaction();
    try {
        store_setting_save($db, ASSISTANT_SETTINGS_ROW, $next);
        if ($newKey !== null) store_setting_save($db, ASSISTANT_SECRET_ROW, ['ai_key' => $newKey]);
        elseif ($clear) store_setting_save($db, ASSISTANT_SECRET_ROW, ['ai_key' => '']);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        // The message of a PDO error never carries a bound value, but say nothing anyway.
        error_log('Sporta assistant settings save failed');
        store_fail('save_failed', 500);
    }
    return assistant_admin_view($db, $cfg);
}

/**
 * The "Test" button: one fixed sample question (a hello, in the language asked)
 * through the assistant as the shop is configured now, then through the model.
 * Fixed, not typed: a typed question could be a cancel or a complaint, and those
 * email the shop. Nothing is handed off and nothing is signed for speech here.
 */
function assistant_admin_test(PDO $db, array $cfg, string $lang): array
{
    $ar = $lang === 'ar';
    $eff = assistant_effective_config($db, $cfg);
    $eff['n8n_webhook'] = '';
    $eff['tts_key'] = '';
    $question = $ar ? 'مرحبا' : 'hello';
    // The shop's own answer first (no model), so the result can show both.
    $shopCfg = $eff;
    $shopCfg['ai_key'] = '';
    $shopCfg['assistant_enabled'] = true;
    $shop = assistant_answer($db, $shopCfg, $question, $lang);
    $reply = (string) $shop['reply'];
    $ai = assistant_llm_call($eff, $question, $reply, is_array($shop['data'] ?? null) ? $shop['data'] : null, $ar);
    $text = $ai['text'];
    unset($ai['text']);
    return [
        'enabled'    => !assistant_is_off($eff),
        'lang'       => $ar ? 'ar' : 'en',
        'question'   => $question,
        'shop_reply' => $reply,
        'ai'         => $ai + ['model' => (string) ($eff['ai_model'] ?? ASSISTANT_DEFAULT_AI_MODEL)],
        'reply'      => $text ?? $reply,
        'source'     => $text !== null && $text !== $reply ? 'shop+ai' : 'shop',
        // What a shopper would be told right now, when the assistant is off.
        'off_reply'  => assistant_is_off($eff) ? assistant_off_line($eff, $ar) : null,
    ];
}

// ------------------------------------------------------------------- the ask

// What is left of a greeting once the greeting is taken out — so "صباح
// الخير، عندكم ليقنز؟" can be seen to be a leggings question.
function assistant_after_greeting(string $t): string
{
    static $res = null;
    if ($res === null) {
        $res = [];
        // What else a hello is made of. Every word left over is now SEARCHED
        // (assistant_answer), so the courtesies have to be here, or «مرحبا،
        // شلون الحال؟» would be answered as a failed search for «الحال».
        $fill = ['عليكم', 'ورحمه الله', 'وبركاته', 'الخير', 'النور', 'والله', 'يا', 'عندي سؤال', 'سؤال', 'ممكن',
                 'مساعده', 'ساعدني', 'سبورتا', 'وسهلين', 'وسهلا', 'سهلا', 'حياك', 'حياكم', 'الحال', 'الاحوال',
                 'عساك', 'عساكم', 'بخير', 'طيبين', 'الغالي', 'يالغالي', 'طال عمرك', 'الله', 'اخباركم', 'اخبارك',
                 'استفسار', 'استفسر', 'اسالك', 'اسال', 'تساعدني', 'تساعدوني', 'احتاج', 'موجود', 'موجودين', 'احد',
                 'وغلا', 'بالغالي', 'بالحبايب', 'فيك', 'فيكم', 'حالكم', 'بسيط',
                 'there', 'all', 'team', 'i need help', 'need help', 'help', 'doing', 'today', 'hope', 'well',
                 'dear', 'sir', 'madam', 'again', 'i have a question', 'question', 'please', 'pls', 'sporta', 'ask', 'asking',
                 'quick', 'inquiry', 'enquiry', 'assistance', 'available', 'alaikum', 'alikum', 'alaykum', 'anyone',
                 'wallah',
                 // INTRODUCTIONS AND ACQUAINTANCE (round three, finding 8): "hello my name is Ahmed", "hi, first time here", "hi
                 // I found you on instagram", "hello I am a returning customer", «هلا شفتكم بالانستقرام», «مرحبا اول مرة اطلب
                 // منكم», «مساء النور وياكم» are a hello with some news about the customer; every word left was SEARCHED and the
                 // customer was told "I could not find anything in the shop" - and staff got a failed-search email. A
                 // QUESTION after them ("hi, first time here, do you deliver to Jahra?") is still what is left, and is answered.
                 'first time', 'new here', 'new customer', 'returning customer', 'returning', 'customer', 'regular customer',
                 'found you', 'saw you', 'saw your', 'found your', 'heard about you', 'heard about your', 'instagram', 'snapchat',
                 'tiktok', 'twitter', 'friend told me', 'name is', 'my name', 'nice to meet you', 'pleased to meet you', 'meet you',
                 'اول مره', 'اولمره', 'اطلب منكم', 'اشتري منكم', 'شفتكم', 'شفت حسابكم', 'شفت اعلانكم', 'لقيتكم', 'سمعت عنكم', 'بالانستقرام', 'الانستقرام',
                 'انستقرام', 'بالسناب', 'السناب', 'سناب', 'بالتيك توك', 'تيك توك', 'وياكم', 'وياك', 'معاكم', 'معاك', 'تشرفنا',
                 'اسمي', 'زبون جديد', 'عميل جديد', 'زبونه جديده', 'متابع', 'متابعكم', 'اتابعكم'];
        $addr = assistant_address_words();
        foreach (array_merge(assistant_greeting_words(), $fill, $addr) as $g) {
            $open = $g[0] === '^' && !str_ends_with($g, '$');
            $isAddr = in_array($g, $addr, true);
            $g = assistant_normalise(trim($g, '^$*'));
            if ($g === '') continue;
            // «^مرحب» is a word START, so it takes the rest of the word with it.
            // A form of address is not one after "for": "anything for a man",
            // «حق الشباب» name who it is FOR, and that is search's to read.
            $res[] = '/(?<![\p{L}\p{N}])' . ($isAddr ? '(?<!for )(?<!for a )(?<!for my )(?<!حق )' : '')
                   . preg_quote($g, '/') . ($open ? '\p{L}*' : '(?![\p{L}\p{N}])') . '/u';
        }
    }
    // A NAME is not a question either: "my name is Ahmed", "I am Ahmed", «انا احمد», «ابو محمد», «ام خالد». The word after the
    // introduction goes with it - one word, the shape a name has; anything longer (-"I am looking for leggings") keeps its
    // tail, which is the question.
    $t = preg_replace('/(?<![\p{L}\p{N}])(?:(?:my name is|name is)\s+[a-z]+|(?:i am|i\'m|this is)\s+(?!(?:looking|interested|trying|wondering|searching|new|an?|the|from|here|just|also|really|so|very|not|going|planning|thinking|wanting|hoping|after|for|buying|ordering|shopping|asking|writing|calling|contacting|available|in|at|on|about)(?![a-z]))[a-z]+|(?:انا|اني|ابو|ابوي|ام)\s+\p{L}+)(?![\p{L}\p{N}])/u', ' ', $t) ?? $t;
    return trim(preg_replace($res, ' ', $t) ?? $t);
}

// DOES WHAT A GREETING LEAVES ASK FOR ANYTHING? Round two searched whatever
// was left and answered the search whenever it "named anything" — including
// a word that hits nothing — so «مرحبا عندي استفسار», «هلا وغلا», "hi, I have
// an inquiry" and 21 more of 55 ordinary openers were told «ما لقيت شي يطابق
// كلامك في المتجر» and logged as failed searches. The remainder is a question
// only when it names something search reads: a kind of garment, a colour, a
// brand (carried or not), the name of one of the shop's lines, something the shop does
// not sell, "sportswear", a budget, a size — or who it is for when that is
// plainly a target ("for my wife", «للبنات», «حق الرجال») rather than a form of
// address («هلا شباب», which assistant_after_greeting has already taken out).
function assistant_greeting_asks(PDO $db, string $rest): bool
{
    $q = assistant_query($rest);
    if ($q['type'] || $q['colour'] || $q['unstocked'] || $q['generic'] || $q['size'] !== null || $q['max'] !== null
        || $q['cheap'] || assistant_has($q['t'], assistant_other_brand_words())) {
        return true;
    }
    $cat = assistant_catalogue($db);
    [$brands, $free] = assistant_split_brands($q, $cat);
    if ($brands) return true;
    // A line or brand of the shop's own ("hi, sculpt?") — not any word of any
    // name: «هلا، ما ظهر لي شي» is not a question about the backpack «حقيبة ظهر».
    foreach ($free as $w) if (isset($cat['lines'][$w])) return true;
    if (!$q['gender']) return false;
    $words = preg_split('/[^\p{L}\p{N}]+/u', $q['t'], -1, PREG_SPLIT_NO_EMPTY) ?: [];
    foreach ($words as $i => $w) {
        if (!array_filter(assistant_concepts_of(assistant_stem($w), true), fn ($c) => $c[0] === 'gender')) continue;
        $prev = $words[$i - 1] ?? '';
        $prev2 = $words[$i - 2] ?? '';
        if (in_array($prev, ['for', 'حق', 'لل'], true) || ($prev2 === 'for' && in_array($prev, ['my', 'a', 'the', 'our'], true))
            || str_starts_with($w, 'لل') || in_array($w, ['wife', 'husband', 'زوجتي', 'زوجي'], true)) {
            return true;
        }
    }
    return false;
}

// A QUESTION THE GREETING RULE DOES NOT RECOGNISE. assistant_greeting_asks knows a garment, a colour, a brand, a size, a
// budget and a target; "hi do you have wholesale prices", «هلا، عندكم خدمة طباعة؟», "hello do you have school uniform" name
// none, kept the greeting intent, and got the fixed Welcome line - the question ignored, and no handoff either, because the
// gap handoff is the search intent's. What is left after the hello is a question when it holds a question word, or two or
// more words that are not courtesies (assistant_after_greeting has taken those out). It is then searched, so it reaches the
// honest "nothing matches" line and the gap handoff exactly as it would without the hello.
function assistant_greeting_question(string $rest): bool
{
    // The CONTENT words: what assistant_query keeps after the stop words, the courtesies, the sizes and the
    // budget words are gone - "can you help me", "I have an inquiry", «كيف حالكم» keep none.
    // ("who are you", «مين انت», "help" are the hello's own questions, answered by the Welcome line.)
    if (assistant_is_presence($rest)) return false;
    $free = assistant_query($rest)['free'];
    if (count($free) >= 2) return true;
    return $free && assistant_has($rest, ['what', 'when', 'where', 'how', 'why', 'which', 'who', 'do you', 'does', 'is there', 'are there',
                                          'can i', 'can you', 'هل', 'كم', 'متى', 'وين', 'شنو', 'ايش', 'وش', 'ليش', 'كيف', 'عندكم', 'عندك',
                                          'تبيعون', 'تسوون', 'يوجد', 'لديكم', 'تقدمون']);
}

/**
 * THE ANSWER TO A MESSAGE. What it asks is decided first (assistant-mind.php): two or three questions in one message are each
 * answered, and a short question is read together with what the last answer was about ($about, the note the browser hands back;
 * null from a caller that keeps none). The answer itself is assistant_answer_one's.
 *
 * It carries three things more than one answer does: `about`, the note for the next question; `next`, two or three questions
 * that usually follow; and `lang`, the language it is written in, which is the shopper's own ($lang is the page's).
 */
function assistant_answer(PDO $db, array $cfg, string $message, string $lang, mixed $about = null): array
{
    if (!function_exists('assistant_mind_parts') || assistant_is_off($cfg)) {
        $out = assistant_answer_one($db, $cfg, $message, $lang);
        unset($out['miss']);
        return $out;
    }
    $note = assistant_mind_about($about);
    $manners = function_exists('assistant_manners');
    $page = $lang === 'ar' ? 'ar' : 'en';
    if ($manners) {
        assistant_manners_last(null, true);
        $lang = assistant_manners_lang($message, $page, $note['v']);
    }
    $ar = $lang === 'ar';
    // «كلمني عن الماركة» is "tell me about it"; «كلمني» alone is "call me". The first is spelled so that nothing reads the second in it.
    $read = preg_replace('/(?<!\p{L})كلم(?:ني|يني|نا|ونا)\s+عن(?=\s)/u', 'قول لي عن', assistant_redact($message)) ?? assistant_redact($message);
    $asked = $read;
    $skip = 0;
    $looking = $read;
    $out = null;
    $before = '';         // a sentence that opens the answer ("No problem.")
    $follow = null;
    // ABOUT THE TALK ITSELF (assistant-manners.php): a greeting, "help me choose", "that is wrong", "I'll take it", "not these".
    $said = $manners ? assistant_manners($db, $cfg, $read, $note, $ar) : null;
    if (isset($said['answer'])) {
        $out = $said['answer'];
        if (isset($out['lang'])) { $lang = $out['lang']; $ar = $lang === 'ar'; }
        if (isset($out['handoff'])) assistant_handoff_person($db, $cfg, $read, $out['reply'], 'contact', $lang, $out['handoff']);
        unset($out['lang'], $out['handoff']);
    } elseif ($said !== null) {
        $before = $said['before'] ?? '';
        $read = $said['read'] ?? $read;
        $looking = $read;
        $follow = $said['follow'] ?? null;
    }
    $parts = $out === null && $follow === null ? assistant_mind_parts($read) : [];
    if ($parts) {
        $out = assistant_answer_parts($db, $cfg, $parts, $lang, assistant_route($read)[0]);
        if ($out !== null) { $looking = $out['looking'] ?? $read; unset($out['looking']); }
    }
    if ($out === null) {
        $follow ??= assistant_mind_follow($read, $note);
        if ($follow !== null) {
            // Read with the last answer in mind, when that finds something. A search that comes back with nothing is put aside
            // and the message is read as it stands.
            $try = assistant_answer_one($db, $cfg, $follow['text'], $lang, $follow['skip'], true);
            $items = ($try['data']['kind'] ?? '') === 'products' ? $try['data']['items'] : [];
            if ($follow['ask'] !== null && $items) {
                // A question about the pieces on the screen: when the last answer was one piece, that one; "the second one" is the second.
                if ($note['n'] === 1) $items = array_values(array_filter($items, fn ($p) => ($p['name'] ?? '') === $note['i'])) ?: $items;
                $nth = $follow['nth'] ?? null;
                $one = $nth === null ? null : ($items[$nth < 0 ? count($items) - 1 : $nth] ?? null);
                if ($one !== null) $items = [$one];
                if ($one !== null && $follow['ask'] === 'about' && (string) ($one['brand'] ?? '') !== '' && assistant_route($note['i'])[1] === 'brands') {
                    // "tell me about the second one" after the list of brands: the brand, not the piece that stands for it.
                    $read = ($ar ? 'قول لي عن ' : 'tell me about ') . $one['brand'];
                    $looking = $read;
                    $said = '';
                } elseif ($follow['ask'] === 'with') {
                    // What goes with it is a question of its own once the piece has its name.
                    $read = ($ar ? 'شنو يمشي مع ' : 'what goes with ') . trim((string) preg_replace('/\s+[—–-]\s+/u', ' ', (string) ($items[0]['name'] ?? '')));
                    $looking = $read;
                    $said = '';
                } elseif (in_array($follow['ask'], ['take', 'size', 'which', 'how'], true)) {
                    $said = assistant_manners_take($follow['ask'], $items, $follow['size'] ?? null, $ar);
                } else {
                    $said = in_array($follow['ask'], ['price', 'sizes'], true) ? assistant_mind_say($follow['ask'], $items, $ar)
                        : assistant_know_say($db, $cfg, $follow['ask'], array_column($items, 'slug'), $read, $ar);
                }
                if ($said !== '') {
                    $out = ['intent' => 'search', 'reply' => $said, 'data' => ['kind' => 'products', 'items' => $items, 'more' => $one !== null || $note['n'] === 1 ? 0 : ($try['data']['more'] ?? 0)], 'source' => 'shop'];
                    // One piece picked out of several is what is talked about from here on.
                    $looking = $one !== null ? (string) $one['name'] : $follow['note'];
                    $skip = $one !== null ? 0 : $follow['skip'];
                }
            } elseif (in_array($follow['ask'], ['take', 'size', 'which', 'how'], true)) {
                // The pieces are not there any more: how to order, then.
                $out = ['intent' => 'checkout', 'reply' => (string) assistant_canned($cfg, 'checkout', $ar), 'data' => null, 'source' => 'shop'];
            } elseif ($follow['ask'] === null && ($follow['skip'] > 0 || $try['data'] || $try['intent'] !== 'search')) {
                $read = $follow['text'];
                $skip = $follow['skip'];
                $looking = $follow['note'];
                $cfg['_again'] = $skip === 0 && $follow['note'] === $follow['text'];      // the same need, narrowed: its advice is not said twice
            } elseif ($follow['ask'] === null && $follow['note'] === $follow['text'] && assistant_mind_words($follow['text'])) {
                // "in purple" after "shorts under 5": no piece is both. What the message finds alone is shown, and said to be that.
                $out = assistant_answer_one($db, $cfg, $read, $lang);
                if ($out['data'] && $out['reply'] === assistant_canned($cfg, 'found', $ar)) {
                    $out['reply'] = (string) assistant_canned($cfg, 'found_apart', $ar);
                    unset($out['speak']);
                }
            }
        }
        $out ??= assistant_answer_one($db, $cfg, $read, $lang, $skip);
    }
    $missed = 0;
    if ($manners) ['answer' => $out, 'missed' => $missed] = assistant_manners_finish($cfg, $out, $asked, $note, $ar, $before);
    unset($out['miss']);
    // `w`: what this answer asked back, so "the second one" after "which one would you like?" is an answer to it.
    $asks = $manners ? assistant_manners_last() : null;
    $out['about'] = ['m' => $missed, 'g' => 2, 'v' => $lang === $page ? '' : $lang,
                     'w' => $asks === 'who' || $asks === 'which' ? $asks : ($asks === 'take' && count($out['data']['items'] ?? []) > 1 ? 'take' : '')] + assistant_mind_note($note, $out, $looking, $skip);
    // "For women" is half of what helps to choose: the other half is offered.
    if (!isset($out['next']) && $manners && ($out['data']['kind'] ?? '') === 'products' && ($asks === 'which' || ($skip === 0 && assistant_manners_only_who($looking)))) {
        $out['next'] = $ar ? ['شي للجيم', 'شي لكل يوم', 'عرض المزيد'] : ['Something for the gym', 'Something for every day', 'Show me more'];
    }
    $out['next'] ??= assistant_mind_next($out, $ar);
    $out['lang'] = $lang;
    return $out;
}

/** An answer to each of the questions of one message, one paragraph each; null when fewer than two of them have one. */
function assistant_answer_parts(PDO $db, array $cfg, array $parts, string $lang, ?string $whole = null): ?array
{
    $texts = [];
    $data = null;
    $intent = null;       // the first part's, unless the message as a whole has one that is not a search
    if (!in_array($whole, ['search', 'info', 'greeting', 'chat', null], true)) $intent = $whole;
    $looking = null;
    foreach ($parts as $p) {
        $a = assistant_answer_one($db, $cfg, $p['text'], $lang, 0, true);
        if (assistant_mind_shows($p['subject']) && !$a['data']) continue;                      // nothing was found for it: no paragraph
        $r = trim((string) $a['reply']);
        foreach ($texts as $had) if ($r === '' || str_contains($had, $r)) continue 2;
        $texts[] = $r;
        if ($data === null && $a['data']) { $data = $a['data']; $looking = $p['text']; }
        elseif (($data['kind'] ?? '') === 'products' && ($a['data']['kind'] ?? '') === 'products') {
            // Two parts that both found pieces: some of each, and no "more", because more of which would not be plain.
            $had = array_column($data['items'], 'slug');
            $new = array_values(array_filter($a['data']['items'], fn ($x) => !in_array($x['slug'], $had, true)));
            if ($new) $data = ['kind' => 'products', 'items' => array_merge(array_slice($data['items'], 0, 2), array_slice($new, 0, 2)), 'more' => 0];
        }
        $intent ??= $a['intent'];
    }
    // `looking`: the part that found the pieces, for the note (only that much of the message is something to look for).
    return count($texts) < 2 ? null : ['intent' => $intent, 'reply' => implode("\n\n", $texts), 'data' => $data, 'source' => 'shop', 'looking' => $looking];
}

// One question, answered. $skip: pieces of the same search already shown. $quiet: a part of a longer message, or a reading that is
// being tried: nobody is mailed about it and no model is asked.
function assistant_answer_one(PDO $db, array $cfg, string $message, string $lang, int $skip = 0, bool $quiet = false): array
{
    $ar = $lang === 'ar';
    // SWITCHED OFF in /backends -> Sporta AI (or 'assistant_enabled' => false in
    // the config). The live storefront is a compiled build whose widget cannot be
    // hidden from here, and an error status would show the shopper "something went
    // wrong". So the route still answers 200 in the shape the widget already
    // renders, with one fixed sentence that says the assistant is off and how to
    // reach a person: no search, no order lookup, no model, no hand-off, no voice.
    if (assistant_is_off($cfg)) {
        return ['intent' => 'contact', 'reply' => assistant_off_line($cfg, $ar), 'data' => null, 'source' => 'shop', 'off' => true];
    }
    // Nothing that looks like a card number, a CVV or an expiry is carried past this line (assistant_redact).
    $message = assistant_redact($message);
    // What the customer typed, for the hand-off. Everything else reads the respelt message (Arabizi as Arabic, a few
    // dialect words as the search vocabulary spells them), so the router, the search and the answers agree on it.
    $typed = $message;
    [$intent, $topic, $message] = assistant_route_read($message);
    $reply = null;
    $data = null;
    $missed = false;
    $next = null;       // the questions to offer after this answer, when it has its own (assistant-know.php)
    $lost = false;      // nothing was found and nothing was understood: two of these in a row go to a person (assistant-manners.php)
    // RETURNS AND EXCHANGES, CHECKED FROM CHAT (assistant_return_check): a return or exchange question that names an order or a phone
    // is answered from the verified lookup, before the policy answers below. With neither named, those answers stand as they were.
    $returnsTopic = false;
    // A REFUND ASKED OF AN ORDER BY ITS NUMBER («SP… متى ترجع فلوسي»): when the order's own record says the money went back, or
    // the payment was voided, that is the answer. Any other state keeps the refund sentence, which ends with a person.
    if ($intent === 'contact' && ($rfTrack = assistant_find_track($message)) !== null
        && assistant_has(assistant_normalise($message), ['refund', 'refunded', 'money back', 'my money', 'فلوسي', 'فلوس', 'المبلغ', 'مبلغي', 'استرداد', 'استرجاع المبلغ'])) {
        [$rfLine] = assistant_order($db, $cfg, $rfTrack, $ar, false, false, assistant_find_phone($message));
        if (in_array($rfLine, [assistant_canned($cfg, 'stage_refunded', $ar), assistant_canned($cfg, 'stage_voided', $ar)], true)) {
            $reply = $rfLine;
            $intent = 'order_status';
            $topic = null;
        }
    }
    // AN ORDER THAT WAS CANCELLED, REFUNDED OR VOIDED has nothing to send back. Said from the order's own state (what anyone who
    // holds the number is told about it), before a phone number is asked for: «طلبي SP… ابي ارجعه» of a cancelled order was asked
    // for the phone and told about the two days, and with both it heard "has not been delivered yet".
    if ($reply === null && $intent === 'returns' && ($goneTrack = assistant_find_track($message)) !== null) {
        [$goneLine] = assistant_order($db, $cfg, $goneTrack, $ar, false, false, assistant_find_phone($message));
        if ($goneLine === assistant_canned($cfg, 'stage_cancelled', $ar)) {
            $gonePhone = (string) ($cfg['shop_phone'] ?? '+965 22091914');
            $reply = $ar
                ? 'الطلب ' . "\u{200E}" . $goneTrack . ' ملغي، فما في شي منه ترجعه أو تستبدله. وإذا عندك سؤال عنه، راسلنا على واتساب ' . "\u{200E}" . $gonePhone . ' مع رقم الطلب.'
                : 'Order ' . $goneTrack . ' has been cancelled, so there is nothing of it to return or exchange. If you have a question about it, message us on WhatsApp ' . $gonePhone . ' with the order number.';
            $returnsTopic = true;
        } elseif (in_array($goneLine, [assistant_canned($cfg, 'stage_refunded', $ar), assistant_canned($cfg, 'stage_voided', $ar)], true)) {
            $reply = $goneLine;
            $returnsTopic = true;
        }
    }
    if ($reply === null && $intent === 'returns' && function_exists('assistant_return_check')) {
        $rc = assistant_return_check($db, $message, $ar);
        if ($rc !== null) {
            $reply = $rc[1] ? $rc[0] : $rc[0] . ' ' . (string) assistant_canned($cfg, 'returns', $ar);
            $returnsTopic = true;   // set again just below the knowledge layer's reset, which runs after this block
        }
    }
    // A contact topic when an ORDER's own state says a person must look
    // (assistant_order): the widget keeps intent order_status and the card.
    $escalate = null;

    if (function_exists('assistant_faq_last')) assistant_faq_last(null, true);
    // A return or exchange answered from the lookup (above) is a returns topic for the knowledge layer's reader.
    if ($returnsTopic && function_exists('assistant_faq_last')) assistant_faq_last('returns');
    // The answers built from settings read them now: the checkout row for the two that name the fee and the methods,
    // the returns policy and the shipping row for every answer that can quote a window, a fee or an area. A hello and
    // a thank-you quote none and do not pay for the lookup.
    if ($intent === 'payment' || $intent === 'delivery' || $intent === 'checkout') $cfg['_checkout'] = assistant_checkout_facts($db);
    if ($intent !== 'greeting' && $intent !== 'thanks') $cfg = assistant_policy_facts($db, $cfg);

    // A GREETING THAT ALSO ASKS FOR SOMETHING. «السلام عليكم، عندكم شورت؟» is how
    // a Gulf customer opens a chat, and it got the welcome line and nothing
    // else while the shop has the shorts.
    //
    // WHAT IS SEARCHED IS WHAT THE GREETING LEAVES — the hello, the
    // courtesies and the form of address («يا شباب», "ladies") taken out — and
    // only when that remainder names something search reads
    // (assistant_greeting_asks). «مرحبا، عندكم احذية؟», "hi, do you have
    // shoes?" and «هلا، عندكم نايكي؟» are searched — "not carried", a handoff —
    // exactly as they would be without the hello, while «مرحبا عندي استفسار»
    // and "hi there, quick question" stay the welcome they were before round
    // two. With the address words gone first, «هلا شباب» has nothing left and
    // stays a hello, while «عندكم شي للبنات؟» is the women's shelf.
    // A TOPIC OF THE KNOWLEDGE LAYER is answered there, from the owner's settings, whatever the intent it kept
    // (assistant-faq.php). [reply, data, missed]: `missed` keeps the shop told about a brand it does not carry.
    // BRANDS, MATERIALS, FEATURES AND NEEDS (assistant-know.php). A product named with its colour keeps its own text, below.
    if ($reply === null && function_exists('assistant_know_answer') && !assistant_names_one_product($db, $message)) {
        $know = assistant_know_answer($db, $cfg, $message, $intent, $topic, $ar, $skip);
        if ($know !== null) {
            $reply = $know['reply'];
            $data = $know['data'];
            $missed = $know['missed'];
            $intent = $know['intent'];
            $next = $know['next'];
        }
    }
    // A NAMED PRODUCT's own text comes before the generic topics, but only for an info or search question, and only when the topic
    // is about the product itself (fabric, features, description). Never a policy, an order or a complaint (review of 2026-12-03).
    if ($reply === null && ($intent === 'info' || $intent === 'search') && ($topic === null || in_array($topic, ['fabric', 'features', 'description'], true))) {
        $pd = assistant_product_detail($db, $message, $ar);
        if ($pd !== null) { $reply = $pd[0]; $data = $pd[1]; }
    }
    if ($reply === null && function_exists('assistant_faq_answer')) {
        $known = $topic !== null ? assistant_faq_answer($db, $cfg, $topic, $ar, $message) : null;
        // …and two of the old subjects are said better when the message asks about the RULE (assistant_faq_reword).
        $known ??= assistant_faq_reword($db, $cfg, $intent, $topic, $ar, $message);
        if ($known !== null) {
            $reply = $known[0];
            $data = $known[1];
            $missed = (bool) ($known[2] ?? false);
        }
    }
    if ($reply === null && $intent === 'greeting') {
        $rest = assistant_after_greeting(assistant_normalise($message));
        // «هلا، ابي شي للجيم»: what the hello leaves may be a need or a brand, and that has its own answer.
        $know = preg_match('/[\p{L}\p{N}]{2,}/u', $rest) && function_exists('assistant_know_answer')
            ? assistant_know_answer($db, $cfg, $rest, 'search', null, $ar, $skip) : null;
        if ($know !== null) {
            [$reply, $data, $missed, $intent, $next] = [$know['reply'], $know['data'], $know['missed'], $know['intent'], $know['next']];
        } elseif (preg_match('/[\p{L}\p{N}]{2,}/u', $rest) && (assistant_greeting_asks($db, $rest) || assistant_greeting_question($rest))) {
            [$reply, $data, $missed] = assistant_search($db, $cfg, $rest, $ar);
            $intent = 'search';
            $lost = !$data && $reply === assistant_canned($cfg, 'no_idea', $ar);
        }
    }
    if ($topic === 'unsure') $lost = true;

    if ($reply === null) {
        switch ($intent) {
            case 'order_status':
                $tn = assistant_normalise($message);
                // "It did not arrive" / "it is late" is not "when will it arrive": it
                // gets no 24-hour promise (the hour has passed), and with a delivered
                // order it is a dispute (assistant_order).
                $complaint = assistant_has($tn, assistant_not_received_words()) || assistant_is_late_talk($tn);
                $eta = !$complaint && assistant_has($tn, assistant_delivery_words());
                [$reply, $data, $escalate] = assistant_order($db, $cfg, assistant_find_track($message), $ar, $eta, $complaint, assistant_find_phone($message));
                break;
            case 'search':
                [$reply, $data, $missed] = assistant_search($db, $cfg, $message, $ar, $skip);
                // NOTHING FOUND, and the question never named a product: it is not told "try another word for the
                // item", it is told what the assistant can help with and how to reach a person. It is still a gap
                // (the hand-off below tells the shop what was asked).
                // NOTHING FOUND because the garment is listed under another section ("women's t-shirt": ours are under
                // Men): the pieces are shown, with where they are listed.
                if (!$data && function_exists('assistant_faq_other_section') && $reply === assistant_canned($cfg, 'no_idea', $ar)) {
                    $o = assistant_faq_other_section($db, $cfg, $message, $ar);
                    if ($o !== null) { [$reply, $data] = $o; $missed = false; }
                }
                // NOTHING FOUND because the shop has none of that kind of garment today: said, with what it has.
                if (!$data && function_exists('assistant_know_none_of') && $reply === assistant_canned($cfg, 'no_idea', $ar)) {
                    $none = assistant_know_none_of($db, $message, $ar);
                    if ($none !== null) [$reply, $data] = $none;
                }
                if (!$data && function_exists('assistant_faq_is_question')
                    && $reply === assistant_canned($cfg, 'no_idea', $ar) && assistant_faq_is_question($message)) {
                    $u = assistant_faq_answer($db, $cfg, 'unsure', $ar, $message);
                    if ($u !== null) { $reply = $u[0]; $lost = true; }
                }
                if (!$data && $reply === assistant_canned($cfg, 'no_idea', $ar)) $lost = true;
                break;
            case 'recommend':
                [$reply, $data] = assistant_recommend($db, $cfg, $message, $ar, $skip);
                break;
            default:
                // Everything else is a fixed sentence — see assistant_canned().
                // A `contact` with a topic (money, a complaint, a code) has a
                // sentence of its own.
                // The live engine's greeting in kind (2026-12-27) stands only where the manners layer is not loaded: with it,
                // assistant_manners_finish() returns the greeting itself, and both together said "Good morning. Good morning."
                $greetKind = ($intent === 'greeting' && $topic === null && !function_exists('assistant_manners_finish'))
                    ? assistant_greeting_kind($message) : null;
                $reply = ($topic !== null ? assistant_canned($cfg, $topic, $ar) : null)
                    ?? ($greetKind !== null ? assistant_canned($cfg, $greetKind, $ar) : null)
                    ?? assistant_canned($cfg, $intent, $ar)
                    ?? assistant_canned($cfg, 'greeting', $ar);
        }
        // The second thing a message asked ("…and does the courier call first?"), in one sentence after the answer.
        if (function_exists('assistant_faq_suffix') && is_string($reply)) {
            $reply .= assistant_faq_suffix($intent, $topic, $message, $ar, $intent === 'order_status' && $data !== null);
        }
    }
    // A piece named beside the question («ابي جاكيت ديفاين بس خايف ما اقدر ارجعه»): the answer, and the piece under it.
    if ($data === null && is_string($reply) && $skip === 0 && function_exists('assistant_know_beside')) {
        $beside = assistant_know_beside($db, $cfg, $message, $intent, $topic, $reply, $ar);
        if ($beside !== null) [$reply, $data] = $beside;
    }

    // The model, if there is one, only rewords what is already true. Its
    // answer repeated word for word is no rewording at all.
    $better = !$quiet && assistant_llm_rewordable($cfg, $reply, $ar) ? assistant_llm($cfg, $message, $reply, $data, $ar) : null;
    if ($better === $reply) $better = null;
    $final = $better ?? $reply;

    // Hand off to n8n exactly where the assistant runs out: the customer asked
    // for a person, or the question found nothing the shop sells. Handing off
    // every message would make the workflow a transcript log, which is not what
    // it is for.
    // `cancel` joins them because it is the one intent where the fixed answer
    // is not the end of the matter: the customer has asked to stop something
    // that is moving, the shop can only honour it by acting, and the reply
    // tells them to telephone. If nobody is told, the answer is advice nobody
    // followed up — so it goes out with the other two.
    //
    // THROTTLED, in two buckets. Every handoff is an email in the shop's
    // inbox, and 30 messages a minute from one IP was 30 emails of whatever
    // text the sender wrote. A person/cancel request is limited like a
    // support ticket (6 per 10 minutes), and failed searches have their own
    // bucket, so a burst of nonsense cannot starve a real cancellation. Only
    // counted when a handoff would actually be sent.
    //
    // KEYED LIKE EVERY OTHER LIMITER: store_client_identity(), i.e. an IPv6
    // client by its /64. The raw address let a host that owns a /64 present a new
    // source per request and never meet the cap — 25 requests from 25 addresses
    // of one subnet were 25 emails to the shop, with text the sender chose.
    //
    // AN ORDER THAT NEEDS A PERSON (assistant_order's `escalate`: a delivered
    // order the customer says never came, an order days past its promise) is
    // handed off as a `contact` with that topic, although the widget is still
    // answered with intent order_status and the order card.
    $handoffIntent = $escalate !== null ? 'contact' : $intent;
    $handoffTopic  = $escalate ?? $topic;
    $person = $handoffIntent === 'contact' || $handoffIntent === 'cancel';
    $gap    = $intent === 'search' && ($missed || !$data) && $skip === 0;
    if (($person || $gap) && !$quiet) assistant_handoff_person($db, $cfg, $typed, $final, $handoffIntent, $lang, $handoffTopic, $person);

    $out = ['intent' => $intent, 'reply' => $final, 'data' => $data,
            'source' => $better === null ? 'shop' : 'shop+ai'];
    if ($next) $out['next'] = $next;
    if ($lost) $out['miss'] = true;

    // The signature, not the audio. Speech is a second request the visitor
    // makes only if they press the speaker — synthesising every answer aloud
    // would bill the shop for words nobody listened to, and would put a
    // ten-second upstream call in front of a reply that is already written.
    //
    // ONLY THE SHOP'S OWN FIXED SENTENCES ARE SIGNED. Signing whatever was
    // said made every sentence the visitor could steer — an invented order
    // number echoed back, a model's rewording — a new paid synthesis, minted
    // in a loop. The shop's sentences are a fixed, warmable set, and every
    // non-model answer is one of them. The settings-dependent ones are
    // compared as built for THIS answer; the rest do not depend on them.
    if (assistant_speech_available($cfg) && $better === null) {
        if (!array_key_exists('_checkout', $cfg)) $cfg['_checkout'] = null;
        if (!array_key_exists('_returns', $cfg)) $cfg['_returns'] = null;
        if (!array_key_exists('_shipping', $cfg)) $cfg['_shipping'] = null;
        if (in_array($final, assistant_canned_lines($cfg)[$ar ? 'ar' : 'en'], true)) {
            $out['speak'] = assistant_speech_sig($cfg, $final, $lang);
        }
    }

    return $out;
}

// One handoff, when the shop has a workflow to hand it to and the sender is under the limit of that kind (see above).
function assistant_handoff_person(PDO $db, array $cfg, string $typed, string $said, string $intent, string $lang, ?string $topic, bool $person = true): void
{
    if ((string) ($cfg['n8n_webhook'] ?? '') === '' || (string) ($cfg['n8n_secret'] ?? '') === '') return;
    if (function_exists('store_rate_limit_hit')
        && !store_rate_limit_hit($db, $person ? 'assistant_handoff_person' : 'assistant_handoff_gap', store_client_identity(), $person ? 6 : 10, 600)['allowed']) return;
    assistant_handoff($cfg, $typed, $said, $intent, $lang, $topic);
}

// ------------------------------------------------------------------- the voice
//
// ELEVENLABS, PROXIED — the key never reaches the browser, and neither does
// the ability to spend it.
//
// The obvious build is an endpoint that takes text and returns speech. That
// endpoint is a free text-to-speech service for the entire internet, billed to
// this shop: one loop posting Moby-Dick a paragraph at a time is the whole
// month's budget. So the browser cannot ask for arbitrary speech at all.
//
// Every assistant reply comes back with a SIGNATURE — HMAC of the exact text,
// keyed on cron_key, which only the server knows. say.php synthesises text
// whose signature verifies and refuses everything else. The browser can
// therefore ask for the sentence the shop just said to it, and for nothing
// else, ever.
function assistant_speech_sig(array $cfg, string $text, string $lang): string
{
    // Truncated to 32 hex characters: this is an anti-abuse tag on a public
    // sentence, not a secret, and 128 bits is far past what forging it is
    // worth. The full digest would only make the URL longer.
    return substr(hash_hmac('sha256', $lang . "\0" . $text, (string) ($cfg['cron_key'] ?? '')), 0, 32);
}

function assistant_speech_available(array $cfg): bool
{
    return ($cfg['tts_key'] ?? '') !== '' && ($cfg['tts_voice_id'] ?? '') !== ''
        && ($cfg['cron_key'] ?? '') !== '';
}

// ------------------------------------------------- what the sentence SOUNDS like
//
// THE TEXT ON SCREEN AND THE TEXT TO READ ALOUD ARE NOT THE SAME STRING, and
// assuming they were is the difference between a voice that sounds like a shop
// and one that sounds broken. Two cases, both of which happen on the most
// important sentences the assistant says:
//
//   "لم أجد طلبًا بالرقم SP1AU702NKHTKDV"
//       A fifteen-character random Latin token sitting in an Arabic sentence.
//       A multilingual model treats it as a WORD and tries to pronounce it —
//       the customer hears a syllable soup and cannot check it against the SMS
//       in their other hand, which is the entire reason that sentence exists.
//       Spaced out, it is read as characters: ess, pee, one, ay, you…
//
//   "+965 22091914"
//       Eight digits in a row is a NUMBER to a TTS model, so it says "twenty-two
//       million, ninety-one thousand, nine hundred and fourteen". Nobody can
//       dial that. Phone numbers are read digit by digit in every language.
//
// This runs AFTER the signature check and does NOT change the cache key: what
// is signed and cached is the sentence the shop actually said. This is a
// pronunciation hint applied on the way out, so fixing pronunciation never
// invalidates a signature the browser is already holding.
function assistant_speech_prep(string $text, string $lang): string
{
    // The left-to-right mark in front of the phone number in Arabic replies
    // (see assistant_canned) is for the eye, not the ear.
    $text = str_replace("\u{200E}", '', $text);

    // Order numbers, spelled. 4+ trailing characters so SP-anything is caught,
    // and the whole token is upper-cased first so the model does not read a
    // lowercase run as a word.
    $text = preg_replace_callback('/\b(SP[A-Za-z0-9]{4,28})\b/', function ($m) {
        return implode(' ', str_split(strtoupper($m[1])));
    }, $text) ?? $text;

    // Long digit runs — phone numbers, and nothing else the shop says. Prices
    // are three-decimal (4.000 KWD) and must NOT be split: "four point zero
    // zero zero" is right and "four zero zero zero" is not, so the pattern
    // requires 7+ digits with no decimal point attached.
    // (?!\d|\.\d): a number followed by a FULL STOP that ends the sentence ("...on WhatsApp 22091914.") is a phone number; one followed by
    // a point and a digit ("4.000") is a price. The first version refused any following point, so twelve of the shop's own sentences
    // were read as "twenty-two million..." (Sporta AI scan F7).
    $text = preg_replace_callback('/(?<![\d.])(\d{7,})(?!\d|\.\d)/', function ($m) {
        return implode(' ', str_split($m[1]));
    }, $text) ?? $text;

    // A country code reads as a number too: +965 is "plus nine sixty-five".
    $text = preg_replace_callback('/\+(\d{1,4})\b/', function ($m) use ($lang) {
        return ($lang === 'ar' ? 'زائد ' : 'plus ') . implode(' ', str_split($m[1]));
    }, $text) ?? $text;

    // AN EMAIL ADDRESS IS NOT A WORD. "cs@sporta.com.kw" was handed to the
    // model whole and came back as a syllable — and this is the CONTACT answer,
    // the one sentence whose entire job is to be written down by someone
    // holding a phone. Spoken as its parts, it can be transcribed.
    $text = preg_replace_callback('/([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/',
        function ($m) use ($lang) {
            $at  = $lang === 'ar' ? ' آت ' : ' at ';
            $dot = $lang === 'ar' ? ' دوت ' : ' dot ';
            // The local part is spelled out — "cs" is initials, not a word —
            // while the domain is left as words joined by "dot", because
            // "sporta" is the brand and must sound like itself.
            $user = implode(' ', str_split($m[1]));
            $host = str_replace('.', $dot, $m[2]);
            return $user . $at . $host;
        }, $text) ?? $text;

    // THE CURRENCY. "1 KWD" was read letter by letter as "kay double-you dee",
    // and «د.ك» fares no better — both appear in the delivery answer, which is
    // among the three sentences this shop says most. Expanded to the spoken
    // name, after the digit rules above so a price is still read as a number.
    $text = $lang === 'ar'
        ? (preg_replace('/\bد\.?\s?ك\b/u', 'دينار كويتي', $text) ?? $text)
        : (preg_replace(['/(?<![\d.])1(?:\.0+)?\s*KWD\b/u', '/\bKWD\b/u'], ['1 Kuwaiti dinar', 'Kuwaiti dinars'], $text) ?? $text);

    return trim(preg_replace('/[ \t]+/u', ' ', $text) ?? $text);
}

// The JSON body sent to ElevenLabs — extracted so the test can assert exactly
// what the shop asks for without reaching the real API.
//
// KUWAITI ARABIC, MADE DELIBERATE. The multilingual model DETECTS language per
// request, and detection is a coin-flip on the shop's most important sentences:
// an Arabic reply carrying a Latin order token, or an English product name,
// can tip the whole sentence into the wrong phoneme set — the customer hears
// "SP-one-A" read as Arabic letters, or حولي read with English vowels. Setting
// language_code removes the guess. It is sent ONLY when configured, because
// eleven_multilingual_v2 does not accept it while eleven_turbo_v2_5 and
// eleven_flash_v2_5 (the faster models, recommended for Arabic in the config)
// do — so an installation on the old model is unaffected and one on the new
// model gets enforced Kuwaiti Arabic.
function assistant_tts_body(array $cfg, string $model, string $text, string $lang): array
{
    $body = [
        // PRONOUNCED, not displayed — see assistant_speech_prep.
        'text' => assistant_speech_prep($text, $lang),
        // Multilingual, or Arabic letters get read with English phonemes.
        'model_id' => $model,
        'voice_settings' => [
            // Stability low-ish so the read has some life in it; too high and a
            // shop greeting sounds like a station announcement.
            'stability'         => (float) ($cfg['tts_stability'] ?? 0.45),
            'similarity_boost'  => (float) ($cfg['tts_similarity'] ?? 0.8),
            'style'             => (float) ($cfg['tts_style'] ?? 0.0),
            'use_speaker_boost' => (bool)  ($cfg['tts_speaker_boost'] ?? true),
        ],
    ];
    // Explicit language, when the installation set one AND the model is not the
    // one that rejects it. Default '' = let the model detect, the old behaviour.
    $langCode = trim((string) ($cfg['tts_language_code'] ?? ''));
    if ($langCode !== '' && $model !== 'eleven_multilingual_v2') {
        $body['language_code'] = $langCode;
    }
    return $body;
}

// ----------------------------------------------------- what the format IS
//
// `tts_format` was allowed to be anything ElevenLabs accepts, and everything
// downstream assumed mp3 anyway: the cache file ended in `.mp3`, the response
// said `audio/mpeg`, and the "is this really audio" guard looked for an MPEG
// frame. Set `pcm_44100` for lossless and every one of those three was wrong —
// the shop cached a file it mislabelled and the browser was handed samples it
// could not decode.
//
// One place decides now, and everything reads it from here.
//
// RAW PCM IS NOT A PLAYABLE FILE, and this is the part that surprises people:
// `pcm_*` returns headerless little-endian 16-bit samples. There is no format
// marker, no sample rate, nothing for a decoder to work from — <audio> refuses
// it. So PCM is wrapped in a 44-byte WAV header on the way to disk, and what
// is cached and served is a real .wav. That is still lossless; it is the same
// samples with the sample rate written down in front of them.
function assistant_voice_kind(array $cfg): array
{
    $f = (string) ($cfg['tts_format'] ?? 'mp3_22050_32');
    if (str_starts_with($f, 'pcm_')) {
        return ['ext' => 'wav', 'mime' => 'audio/wav', 'wrap' => 'wav',
                'rate' => (int) (explode('_', $f)[1] ?? 44100)];
    }
    if (str_starts_with($f, 'ulaw_')) return ['ext' => 'wav', 'mime' => 'audio/wav', 'wrap' => 'raw', 'rate' => 0];
    if (str_starts_with($f, 'opus_')) return ['ext' => 'ogg', 'mime' => 'audio/ogg', 'wrap' => 'raw', 'rate' => 0];
    return ['ext' => 'mp3', 'mime' => 'audio/mpeg', 'wrap' => 'raw', 'rate' => 0];
}

// The 44 bytes that turn samples into a file. Mono, 16-bit — what ElevenLabs
// returns for every pcm_* format.
function assistant_wav_header(int $bytes, int $rate): string
{
    $ch = 1; $bits = 16;
    $byteRate = $rate * $ch * $bits / 8;
    return 'RIFF' . pack('V', 36 + $bytes) . 'WAVE'
         . 'fmt ' . pack('V', 16) . pack('v', 1) . pack('v', $ch)
         . pack('V', $rate) . pack('V', (int) $byteRate)
         . pack('v', (int) ($ch * $bits / 8)) . pack('v', $bits)
         . 'data' . pack('V', $bytes);
}

function assistant_voice_dir(array $cfg): string
{
    return (string) ($cfg['tts_cache_dir'] ?? sys_get_temp_dir() . '/sporta-voice');
}

// WHERE A SENTENCE'S AUDIO LIVES — the ONE implementation of the cache key.
//
// It was briefly computed in three places (here, and twice in cron-voice.php),
// which is how a warm cache and a cold lookup end up disagreeing about the
// same sentence: the warmer fills one path and the customer's request checks
// another, so the shop pays for audio it already owns and nobody notices,
// because everything still works.
//
// The key is the sentence AS WRITTEN, not as pronounced — pronunciation is
// applied on the way out and must never invalidate a signature the browser is
// already holding. It is bound to the voice, the model and the format too:
// change any of those in config and the shop must buy new audio rather than
// serve the old voice from disk for ever.
function assistant_voice_path(array $cfg, string $text, string $lang): string
{
    $hash = hash('sha256', implode("\0", [
        $lang,
        (string) ($cfg['tts_voice_id'] ?? ''),
        (string) ($cfg['tts_model'] ?? 'eleven_multilingual_v2'),
        (string) ($cfg['tts_format'] ?? 'mp3_22050_32'),
        // Bound to the language code too: turning on enforced Arabic changes how
        // a sentence sounds, so the shop must buy new audio rather than serve
        // the detected-language read from disk for ever.
        (string) ($cfg['tts_language_code'] ?? ''),
        $text,
    ]));
    return assistant_voice_dir($cfg) . '/' . $hash . '.' . assistant_voice_kind($cfg)['ext'];
}

// Returns the mp3 bytes, from cache when possible.
//
// CACHING IS NOT AN OPTIMISATION HERE, it is most of the design. The shop's
// answers repeat: "delivery within 24 hours", "returns within 14 days", the
// greeting. Those are the same bytes every time, so they are synthesised once
// and served from disk for ever after. Only the shop's fixed sentences are
// ever signed (assistant_answer), so after the warmer has run, a customer's
// press costs nothing.
function assistant_speak(array $cfg, string $text, string $lang): ?string
{
    if (!assistant_speech_available($cfg)) return null;

    $dir    = assistant_voice_dir($cfg);
    $file   = assistant_voice_path($cfg, $text, $lang);
    $model  = (string) ($cfg['tts_model'] ?? 'eleven_multilingual_v2');
    // 22 kHz / 32 kbps mono. Speech, not music: at 128 kbps (the API default)
    // the same sentence is four times the bytes with nothing a listener can
    // hear for it, and these are played on Kuwaiti mobile data.
    $format = (string) ($cfg['tts_format'] ?? 'mp3_22050_32');
    if (is_readable($file)) return (string) file_get_contents($file);

    if (!is_dir($dir)) @mkdir($dir, 0700, true);

    // A RECENT FAILURE IS REMEMBERED (round three, finding 14). When the provider times out or answers 5xx, every press of the same
    // cold sentence used to make its own 10-second attempt, one after another, each holding an Apache worker - six presses were
    // 10, 20, 30, 40, 50 and 60 seconds, and one client at the allowed 30 a minute could hold the site's workers. A marker file
    // beside the audio, for `tts_fail_ttl` seconds (30 by default), says "the provider is down; do not call it again yet", and
    // every press inside the window answers at once. Only an UPSTREAM fault (no answer, a timeout, a 5xx) writes it: a wrong key
    // or a quota answer is the owner's to fix and is retried at once, as before.
    $failTtl  = max(0, (int) ($cfg['tts_fail_ttl'] ?? 30));
    $failFile = $file . '.fail';
    $recentlyFailed = fn (): bool => $failTtl > 0 && is_file($failFile) && (time() - (int) @filemtime($failFile)) < $failTtl;
    if ($recentlyFailed()) return null;

    // SINGLE FLIGHT. Two customers pressing the speaker on the same new
    // sentence at the same moment used to mean two synthesis calls billed for
    // one file, and — worse — two processes writing the same path, which
    // interleaves into an mp3 that plays as a burst of noise. The second
    // request now waits for the first and serves what it wrote.
    //
    // THE WAIT HAS A DEADLINE. It was a blocking flock(LOCK_EX): PHP's max_execution_time counts CPU seconds, so a worker
    // parked in flock was never interrupted, and Apache's Timeout does not cover a script blocked on a lock. The wait is now a
    // LOCK_NB loop that gives up after one upstream timeout (the holder's own call cannot take longer) and answers null, which
    // `say` turns into a 502 at once; it also stops waiting the moment the holder wrote the file or recorded a failure.
    $lockPath = $file . '.lock';
    $lock = @fopen($lockPath, 'c');
    if ($lock !== false) {
        $deadline = microtime(true) + max(1, (int) ($cfg['tts_timeout'] ?? 10)) + 1.0;
        while (!@flock($lock, LOCK_EX | LOCK_NB)) {
            if (is_readable($file)) { @fclose($lock); return (string) file_get_contents($file); }
            if ($recentlyFailed() || microtime(true) >= $deadline) { @fclose($lock); return null; }
            usleep(50000);
        }
        // The winner wrote it while this process was waiting on the lock.
        if (is_readable($file)) {
            @flock($lock, LOCK_UN); @fclose($lock); @unlink($lockPath);
            return (string) file_get_contents($file);
        }
        // …or it failed while this process was waiting: do not call the provider again for the same outage.
        if ($recentlyFailed()) { @flock($lock, LOCK_UN); @fclose($lock); return null; }
    }

    // The base URL is configurable for one reason only: the test suite points
    // it at a fake gateway. It defaults to the real one and the owner never
    // sets it.
    $base = rtrim((string) ($cfg['tts_url'] ?? 'https://api.elevenlabs.io'), '/');
    $url  = $base . '/v1/text-to-speech/' . rawurlencode((string) $cfg['tts_voice_id'])
          . '?output_format=' . rawurlencode($format);
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        // A customer is waiting and reading the same words on screen. If the
        // voice is slow, the voice is skipped — it is an enhancement, and an
        // enhancement that blocks the answer has stopped being one.
        CURLOPT_TIMEOUT => (int) ($cfg['tts_timeout'] ?? 10),
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Accept: audio/mpeg',
            'xi-api-key: ' . $cfg['tts_key'],
        ],
        CURLOPT_POSTFIELDS => json_encode(assistant_tts_body($cfg, $model, $text, $lang), JSON_UNESCAPED_UNICODE),
    ]);
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err  = curl_error($ch);
    curl_close($ch);

    $release = function () use ($lock, $lockPath) {
        if ($lock !== false) { @flock($lock, LOCK_UN); @fclose($lock); @unlink($lockPath); }
    };

    // AN mp3 IS NOT THE ONLY THING THIS CAN RETURN. A wrong key answers 401
    // with a JSON body, an exhausted quota 429, an unknown voice 404 — and
    // every one of those used to become a silent `null`, i.e. a speaker button
    // that does nothing, with no way for the owner to find out why. The reason
    // is written down now. The log sits beside knet-payments.log ABOVE the web
    // root; it records status and reason, never the key.
    if ($code !== 200 || !is_string($body) || $body === '') {
        $why = $err !== '' ? $err : substr((string) $body, 0, 300);
        assistant_voice_log($cfg, sprintf('tts %d %s', $code, str_replace("\n", ' ', $why)));
        // An outage (nothing came back, or a 5xx) is remembered for the next presses; a 4xx is not (see above).
        if ($failTtl > 0 && ($code === 0 || $code >= 500)) @touch($failFile);
        $release();
        return null;
    }
    // A JSON error body served with a 200 is not audio, and must not be cached
    // as though it were — a cached error plays as silence for ever and never
    // retries. The test differs by format: an mp3 announces itself with an ID3
    // tag or a frame sync, while PCM is raw samples with no marker at all, so
    // for those the only honest check is that it does not look like the JSON
    // error it would otherwise be.
    $kind = assistant_voice_kind($cfg);
    $looksAudio = $kind['ext'] === 'mp3'
        ? (str_starts_with($body, 'ID3') || $body[0] === "\xFF")
        : ($body[0] !== '{' && $body[0] !== '<' && strlen($body) > 256);
    if (!$looksAudio) {
        assistant_voice_log($cfg, 'tts 200 but body is not ' . $kind['ext'] . ': ' . substr($body, 0, 200));
        $release();
        return null;
    }

    // Samples become a file. Done before the write, so what is cached is what
    // is served and nothing has to remember to wrap it again later.
    if ($kind['wrap'] === 'wav') {
        $body = assistant_wav_header(strlen($body), $kind['rate']) . $body;
    }

    // ATOMIC. Write to a temp file in the same directory and rename it into
    // place — rename(2) is atomic on the same filesystem, so a reader either
    // sees no file or sees the whole file, never a half-written one.
    $tmp = $file . '.' . bin2hex(random_bytes(6)) . '.part';
    if (@file_put_contents($tmp, $body) === strlen($body)) {
        @chmod($tmp, 0600);
        @rename($tmp, $file);
        @unlink($failFile);
    } else {
        @unlink($tmp);
    }
    $release();
    return $body;
}

// One line per failure, above the web root. Silent if it cannot write —
// logging is diagnosis, and diagnosis must never take the shop down.
function assistant_voice_log(array $cfg, string $line): void
{
    $path = (string) ($cfg['tts_log'] ?? '');
    if ($path === '') {
        $dir = (string) ($cfg['tts_cache_dir'] ?? sys_get_temp_dir() . '/sporta-voice');
        $path = dirname($dir) . '/sporta-voice.log';
    }
    @file_put_contents($path, gmdate('c') . ' ' . $line . "\n", FILE_APPEND | LOCK_EX);
    @chmod($path, 0600);
}

// Delete cached audio nobody has asked for in a long time.
//
// THE CACHE IS UNBOUNDED WITHOUT THIS. Only the fixed sentences above are
// signed for speech now, so the live set is small — but every change of voice,
// model, format, delivery fee or payment method leaves the previous audio on
// disk under keys nobody will ask for again, in a directory the owner cannot
// see over FTP without going looking. Pruned by last ACCESS where the
// filesystem records it, so a line that is still being played stays.
function assistant_voice_prune(array $cfg, int $maxAgeDays = 90): int
{
    $dir = (string) ($cfg['tts_cache_dir'] ?? sys_get_temp_dir() . '/sporta-voice');
    if (!is_dir($dir)) return 0;
    $cut = time() - ($maxAgeDays * 86400);
    $gone = 0;
    // EVERY audio extension, not just mp3. Pruning only .mp3 while the shop is
    // configured for lossless would let the cache grow without limit and report
    // "0 deleted" while doing it — and lossless files are the ones that make a
    // disk quota matter.
    foreach ((glob($dir . '/*.{mp3,wav,ogg}', GLOB_BRACE) ?: []) as $f) {
        // atime, falling back to mtime: shared hosts often mount noatime, and
        // in that case atime IS mtime, which is the conservative answer.
        $seen = max((int) @fileatime($f), (int) @filemtime($f));
        if ($seen > 0 && $seen < $cut && @unlink($f)) $gone++;
    }
    // Abandoned lock/part files from a process that died mid-synthesis.
    foreach (array_merge(glob($dir . '/*.lock') ?: [], glob($dir . '/*.part') ?: [], glob($dir . '/*.fail') ?: []) as $f) {
        if ((int) @filemtime($f) < time() - 3600) @unlink($f);
    }
    return $gone;
}

// ------------------------------------------------- WHAT NEVER LEAVES THE SERVER
//
// A CARD NUMBER IS NOT A QUESTION. A customer whose payment has just failed is exactly the person who pastes their
// card to prove it ("I was charged twice, my card is 4111 1111 1111 1111 exp 12/27 cvv 123"), and the money and
// checkout replies never told them not to. That text was relayed verbatim to the n8n webhook, which emails it to the
// shop, and could be sent to the language model - against Privacy section 2 (the shop never sees or stores card
// numbers). So before anything is handed off or reworded, a run of 13 to 19 digits (grouped by single spaces, dashes or
// dots, in either alphabet's digits; Luhn-valid or not), a CVV / CVC / PIN / OTP and an expiry written beside one are
// replaced with a marker. Order numbers (SP…), phone numbers (8 digits), prices and dates are not touched. The
// routing is unaffected: nothing here reads a long digit run.
function assistant_redact(string $s): string
{
    // The card number: 13-19 digits, grouped as people group them. ROUND THREE (finding 15): the separator between two digits
    // is up to three of space, no-break space (and the other Unicode spaces), dash, dot or slash - "4111  1111  1111  1111" (two
    // spaces), "4111 - 1111 - 1111 - 1111", "4111/1111/1111/1111" and a number pasted with NBSPs were not masked. The cost is
    // that two long numbers written next to each other ("99998888 / 22091914") read as one; that is a message masked too much,
    // which is the side to err on for a card.
    // REVIEW 2026-11-18 (Sporta AI scan F3): the separator is ANY one to three characters that are not digits, not only spaces, dashes,
    // dots and slashes - a left-to-right mark after each group, a comma, a letter, a stray symbol all let a number through - and the
    // run may be up to 31 digits, so a number written as five groups is masked whole and leaves no trailing group.
    // An order number ("SP" then digits) is not the start of a card: "SP26112600011 55512345" (the order and the phone on it)
    // read as one 21-digit run and was masked whole, so the order could not be looked up (review 2026-11-26, finding 2).
    // Only a number SHAPED like an order number is let through: "SP" then 8 to 13 digits in one run. A card glued to "sp"
    // (16 digits, or groups of four) is still masked whole (review 2026-12-02).
    // AN ORDER NUMBER WITH LETTERS, THEN A PHONE (2026-12-09): "SP1UYQXK2LHQ06N 96599887766" was read as ONE 13-digit card, because the
    // order's last digits and the phone's eleven sit two characters apart, and the whole message was answered as a card warning. A card
    // has no letters, so a token with both letters and digits is set aside as a private-use placeholder (no digit in it, so nothing joins to it) and put
    // back, unchanged, after the card rule. A card glued to "SP" with digits only is not set aside (review 2026-12-02 still holds).
    $setAside = [];
    // The placeholder is a private-use character; a customer's own copy of it is removed so it can never be swapped for an order (review 2026-12-09, fifth).
    $s = str_replace("\u{E000}", '', $s);
    // REVIEW 2026-12-09 (second review, blocker, still open after the first fix): a set-aside token may hold at most 10 digits. Order numbers are
    // "SP" plus base-36 characters (about 4 digits in 14 characters), and card digits split by a letter ("SP411111111111a1111") are not
    // order digits. The digit-only order number is "SP" plus exactly 11 digits (the date-and-sequence form), so only that length is let
    // through unmasked after SP; 8 to 13 digits after SP were let through before and split cards passed ("SP411111111111 1111").
    // REVIEW 2026-12-09 (third and fourth reviews; owner decision: mask it): after SP and exactly 11 digits the run is an order only when no digit
    // follows it on the same line within 3 characters. An order and its phone typed on one line ("SP26112600011 55512345") is masked as a card; the
    // phone on its own line is kept. The card run has no upper bound (a run of 32 or more was never masked before).
    $s = preg_replace_callback('/(?<![A-Za-z0-9])SP[ \-]?(?![A-Za-z0-9]*\d(?:[A-Za-z0-9]*\d){10})(?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{6,28}(?![A-Za-z0-9])/i',
        static function (array $m) use (&$setAside): string { $setAside[] = $m[0]; return "\u{E000}"; }, $s);
    if ($s === null) return '[message removed]';
    // A card run may hold set-aside orders: the placeholder counts as a separator, so "4111 1111 SPAB12CD 1111 1111" is one card. The card
    // callback writes back the placeholders it swallowed, after the mask, so the orders are put back where they were and in order (review 2026-12-09,
    // sixth: the placeholder used to break a card run, and a card split by an order passed unmasked).
    $s = preg_replace_callback('/(?<![\p{Nd}])(?!(?<=[Ss][Pp])\p{Nd}{11}(?![^\p{Nd}\n]{0,3}\p{Nd}))(?:\p{Nd}[^\p{Nd}\n]{0,3}?){12,}\p{Nd}(?![\p{Nd}])/u',
        static fn (array $m): string => '[card number removed]' . str_repeat("\u{E000}", substr_count($m[0], "\u{E000}")), $s);
    // REVIEW 2026-12-09 (fourth review, minor): a PCRE failure on a huge input (JIT stack) must never pass the text through unmasked; the whole
    // message is withheld instead. The route caps messages at 500 characters, so this is a guard, not a path.
    if ($s === null) return '[message removed]';
    // A security code, a PIN or a one-time code, with its digits.
    //
    // The keyword is matched on the customer's OWN spelling, so the Arabic is written for both: «كلمة السر» (ta marbuta) as well
    // as «كلمه», «الأمان» as «الامان», «سي في في» with the article («السي في في 123») or a prefix («والسي في في»). The word and its
    // digits may have a few words between them ("pin number is 1234", "security code on the back: 123", "OTP was 482913", «الرقم
    // السري للبطاقة 1234», «كود التحقق 482913», «الرقم السري تبعي 1234») - no digit, full stop or question mark in the gap, so
    // the mask never swallows a second sentence or another number.
    $word = '(?:cvv2?|cvc2?|csc|cid|cav2?|security\s*(?:code|number|no\.?)|card\s*(?:security|verification)\s*(?:code|number)|'
          . 'pin(?:\s*(?:number|code|no\.?))?|otp|one[\s\-]*time\s*(?:code|password|pin)|verification\s*(?:code|number)|'
          . 'auth(?:entication|orization|orisation)?\s*code|sms\s*code|secret\s*(?:code|number)|passcode|passwor?d|'
          . '(?:ال)?(?:رمز|كود|رقم)\s*(?:ال)?(?:[أاإ]مان|تحقق|سري|حماي[ةه]|[أاإ]من|تأكيد|تاكيد|الدخول|التحقق|السري|[أاإ]لأمان)|'
          . '(?:ال)?رمز|(?:ال)?سي\s*في\s*في|(?:ال)?سي\s*في\s*سي|(?:ال)?باسورد|(?:ال)?بن\s*كود|كلم[ةه]\s*(?:ال)?(?:سر|مرور)|(?:ال)?او\s*تي\s*بي)';
    $s = preg_replace_callback('/(?<![\p{L}\p{N}])[وبلفك]?' . $word . '(?![\p{L}])[^\p{Nd}.?!؟\n]{0,40}?(?<![\p{Nd}])\p{Nd}{3,8}(?![\p{Nd}])/iu',
                      static fn (array $m): string => '[code removed]' . str_repeat("\u{E000}", substr_count($m[0], "\u{E000}")), $s);
    if ($s === null) return '[message removed]';
    // An expiry written as such ("exp 12/27", "valid thru 12-2027", «تاريخ الانتهاء ١٢/٢٧») …
    $s = preg_replace_callback('/(?<![\p{L}\p{N}])(?:exp(?:iry|iration|ires|\.)?|valid(?:\s+(?:thru|through|until|till))?|تاريخ\s*الانتهاء|تاريخ\s*الأنتهاء|انتهاء)\s*(?:date)?\s*(?:is|=|:|#|-)?\s*\p{Nd}{1,2}\s*[\/\-]\s*\p{Nd}{2,4}(?![\p{Nd}])/iu', static fn (array $m): string => '[expiry removed]' . str_repeat("\u{E000}", substr_count($m[0], "\u{E000}")), $s);
    if ($s === null) return '[message removed]';
    // … and one that follows a removed number with nothing to name it.
    $s = preg_replace('/(\[card number removed\][^\p{Nd}\n]{0,12})\p{Nd}{1,2}\s*[\/\-]\s*\p{Nd}{2,4}(?![\p{Nd}])/u', '$1[expiry removed]', $s);
    if ($s === null) return '[message removed]';
    // The order numbers set aside above go back in, in the order they were read.
    if ($setAside) {
        $s = preg_replace_callback('/\x{E000}/u', static function () use (&$setAside): string { return (string) (array_shift($setAside) ?? ''); }, $s);
        if ($s === null) return '[message removed]';
    }
    return $s;
}

// ---------------------------------------------------------------------- n8n
//
// One outbound webhook, fired when the assistant has reached the end of what
// it can do — the customer asked for a person, or the question fell through to
// the catch-all. n8n decides what happens next: WhatsApp, an email, a row in a
// sheet. None of that belongs in a shop's PHP.
//
// AS CLOSE TO FIRE AND FORGET AS PHP GETS. The customer is waiting for an
// answer that is already written; whether an automation platform acknowledged
// the handoff is not their problem and must never delay them or fail their
// request. It is still a synchronous call — mod_php has no
// fastcgi_finish_request — so it is bounded hard: half a second to connect,
// a second and a half in all. It was four seconds, measured in full on every
// "phone strap" while the webhook was slow, and ten with a slow model too.
// A fully non-blocking handoff would be an outbox drained by cron, as
// fulfilment_outbox is.
// The body the workflow receives - its own function so a test can read exactly what would be sent. The customer's
// words go through assistant_redact first: nothing that looks like a card ever reaches the shop's mailbox.
function assistant_handoff_payload(array $cfg, string $message, string $reply, string $intent, string $lang,
                                   ?string $topic = null): string
{
    return (string) json_encode([
        'source'  => 'sporta-ai',
        'intent'  => $intent,
        'topic'   => $topic,
        'lang'    => $lang,
        'message' => assistant_redact($message),
        'reply'   => $reply,
        'at'      => gmdate('c'),
    ], JSON_UNESCAPED_UNICODE);
}

function assistant_handoff(array $cfg, string $message, string $reply, string $intent, string $lang,
                           ?string $topic = null): void
{
    $url    = (string) ($cfg['n8n_webhook'] ?? '');
    $secret = (string) ($cfg['n8n_secret'] ?? '');
    if ($url === '') return;
    // NO SECRET, NO SEND. An unset n8n_secret used to sign the payload with an
    // EMPTY KEY, and the workflow at the other end verified it against the same
    // empty key and accepted it — so the signature check passed while
    // protecting nothing, which is worse than having none, because the design
    // and the comments both say the handoff is authenticated.
    //
    // The webhook URL is not a secret; it leaks through browser history,
    // screenshots and support tickets, and that is exactly why the signature
    // exists. Without a key, anyone holding the URL can make this shop email
    // itself text they wrote, presented as a customer's words. Refuse instead.
    if ($secret === '') return;

    // `topic` says WHY a `contact` needs a person — 'money' (paid, and it went
    // wrong), 'complaint' (a wrong or damaged item), 'coupon_problem' — so the
    // workflow's email subject can say "payment problem" instead of "asked for
    // a person". Null for everything else.
    $payload = assistant_handoff_payload($cfg, $message, $reply, $intent, $lang, $topic);

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT_MS => 500,
        CURLOPT_TIMEOUT_MS => 1500,
        // Sub-second timeouts need this on libcurl builds with the
        // synchronous resolver, or the alarm-based timeout is ignored.
        CURLOPT_NOSIGNAL => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            // A webhook URL stops being a secret the moment it is in a browser
            // history or a screenshot. The signature is what lets the workflow
            // tell this shop from anyone who has seen the URL.
            'X-Sporta-Signature: ' . hash_hmac('sha256', $payload, $secret),
        ],
        CURLOPT_POSTFIELDS => $payload,
    ]);
    curl_exec($ch);
    curl_close($ch);
}
