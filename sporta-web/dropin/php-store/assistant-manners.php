<?php
// سبورتا AI — its manners (2026-12-22, owner: "make sporta ai behavier").
//
// assistant-know.php knows the shop and assistant-mind.php remembers what was just talked about. This file is how Sporta AI
// BEHAVES in a conversation, the way a good person at the counter does:
//
//   it returns a greeting in kind («وعليكم السلام», "Good morning"), and does not introduce itself twice;
//   it answers in the language it is written to;
//   someone who does not know what they want gets a question and a few choices, not "I could not find anything";
//   a wrong answer is owned up to, and the second miss in a row goes to a person;
//   frustration is met with an apology and a person, never with a product search;
//   "yes", "I'll take it" and "not these" after pieces mean something, and are acted on;
//   small talk gets one short human line and the way back to the shop.
//
// WHOLE MESSAGES ONLY. A rule here reads the complete message, with the courtesies taken off its ends: "this is useless" is
// about the answer, "this jacket is useless in the rain" is not, and goes where it always went. Whatever carries a question, an
// order number or a phone is never taken here.
//
// It never places an order: "I'll take it" shows the piece and says how to add it. What it says of the shop (the fee, the days,
// the methods, the phone) is read from the owner's settings like every other answer.
//
// Include-only: loaded by assistant.php. Requested directly it is refused by the .htaccess beside it.
declare(strict_types=1);

/** What the last answer was, as behaviour ('hello', 'guide', 'wrong', 'take', …); for the suites. */
function assistant_manners_last(?string $set = null, bool $clear = false): ?string
{
    static $last = null;
    if ($clear) $last = null;
    if ($set !== null) $last = $set;
    return $last;
}

// ------------------------------------------------------------------ the language of the answer

/**
 * The language an answer is written in: the one the message is written in, when that is plain, else the one the talk is already
 * in ($had, from the note), else the page's. Seven in ten people in Kuwait do not read Arabic easily and the shop opens in
 * Arabic: "where is my order" typed there was answered in Arabic.
 *
 * Arabic letters are Arabic. Latin letters are English only when they make a SENTENCE: «hoodie», "cloudsoft leggings", "XL" and
 * Arabizi ("wain talabi") are what an Arabic speaker types too, and keep the language they had.
 */
function assistant_manners_lang(string $message, string $page, string $had = ''): string
{
    $page = $page === 'ar' ? 'ar' : 'en';
    $arabic = (int) preg_match_all('/[\x{0621}-\x{064A}\x{0671}-\x{06D3}]/u', $message);
    preg_match_all("/[a-z']+/", assistant_normalise($message), $m);
    $words = $m[0];
    // "do you have عباية" is an English question; «عندكم hoodie اسود» is an Arabic one.
    if ($arabic >= 2 && $arabic >= strlen(implode('', $words))) return 'ar';
    $keep = $arabic >= 2 ? 'ar' : ($had === 'ar' || $had === 'en' ? $had : $page);
    if (count($words) < 2 || $keep === 'en' || (function_exists('assistant_faq_arabizi') && assistant_faq_arabizi($message) !== null)) return $keep;
    static $say = null;
    $say ??= array_flip(['the', 'a', 'is', 'are', 'am', 'was', 'do', 'does', 'did', 'can', 'could', 'would', 'should', 'will', 'i', "i'm", "i'd", "i'll", 'my', 'me', 'you', 'your', 'we',
        'it', "it's", 'this', 'that', 'these', 'those', 'what', "what's", 'where', "where's", 'when', 'how', 'which', 'who', 'why', 'want', 'need', 'have', 'has', 'show', 'tell',
        'give', 'looking', 'find', 'any', 'some', 'something', 'anything', 'for', 'with', 'and', 'or', 'not', "don't", "didn't", "can't", "doesn't", 'to', 'of', 'on', 'in', 'about',
        'there', 'much', 'many', 'long', 'please', 'other', 'from']);
    $known = count(array_filter($words, fn (string $w): bool => isset($say[$w])));
    return $known >= 1 || count($words) >= 5 ? 'en' : $keep;
}

// ------------------------------------------------------------------ a greeting, returned

/**
 * What a message greets with and what a person says back. ['say' => the greeting returned ('' when there is none to return),
 * 'kinds' => which, 'rest' => the message without the greetings the router does not know («رمضان كريم»), null when there were none].
 * "Hi" and «هلا» return nothing here: any answer to them is a hello.
 */
function assistant_manners_hello(string $message, bool $ar): array
{
    static $kinds = [
        // kind => [what it looks like, Arabic, English, known to assistant_route()]
        'salam' => ['(?<!\p{L})(?:ال)?سلام(?: و)? ?(?:عليكم|عليك|عليج)(?: و? ?رحم[هت] الله)?(?: و? ?بركاته)?(?!\p{L})|^سلام(?!\p{L})|(?<![a-z])(?:a[sl][ -]?|a)?s+a+l+a+m+[ou]*[ -]?w?3?a?l+[aei]*y?k[aou]+m(?![a-z])|^(?:a[sl][ -]?|a)?s+a+l+a+m+u?(?![a-z])',
                    'وعليكم السلام ورحمة الله وبركاته.', 'Wa alaikum assalam.', true],
        'morning' => ['صباح(?:ج|ك)? ?(?:الخير|النور|الورد|الفل)|^صباحو|صبح(?:كم|ك|ج) الله بالخير|(?<![a-z])good morning(?![a-z])|^g?morning(?![a-z])', 'صباح النور.', 'Good morning.', true],
        'evening' => ['مسا(?:ء|ج|ك)? ?(?:الخير|النور|الورد)|مسا(?:كم|ك|ج) الله بالخير|(?<![a-z])good evening(?![a-z])|^evening(?![a-z])', 'مساء النور.', 'Good evening.', true],
        'afternoon' => ['(?<![a-z])good afternoon(?![a-z])', 'مساء النور.', 'Good afternoon.', true],
        'morning_l' => ['(?<![a-z])sabah? (?:al|el)? ?(?:khair|khayr|kheir|5air|5er|noor|nour)(?![a-z])', 'صباح النور.', 'Good morning.', false],
        'evening_l' => ['(?<![a-z])mass?a (?:al|el)? ?(?:khair|khayr|kheir|5air|5er|noor|nour)(?![a-z])', 'مساء النور.', 'Good evening.', false],
        'ramadan' => ['رمضان (?:كريم|مبارك)|مبارك عليك(?:م|ج)? الشهر|(?<![a-z])ramadh?an (?:kareem|karim|mubarak)(?![a-z])|(?<![a-z])happy ramadan(?![a-z])', 'الله أكرم، ومبارك عليك الشهر.', 'Ramadan Kareem to you too.', false],
        'eid' => ['عيد(?:كم|ك|ج)? (?:مبارك|سعيد)|عسا(?:كم|ك|ج) من عواده|(?<![a-z])(?:eid|eed|3eed) (?:mubarak|sa3eed|saeed)(?![a-z])|(?<![a-z])happy eid(?![a-z])', 'أيامك سعيدة، وعساك من عوّاده.', 'Eid Mubarak to you too.', false],
        'friday' => ['جمعه (?:مباركه|طيبه)|(?<![a-z])(?:jum+a|jumu?ah?|friday) mubarak(?![a-z])|(?<![a-z])blessed friday(?![a-z])', 'جمعة مباركة عليك.', 'A blessed Friday to you too.', false],
        'year' => ['كل (?:عام|سنه) وانت(?:م|و|ي)? (?:ب(?:الف )?خير|طيب(?:ين|ه)?)|(?<![a-z])kol 3am w ?en?to?[mou]* b5air(?![a-z])', 'وأنت بألف خير.', 'And the same to you.', false],
        'newyear' => ['(?<![a-z])happy new year(?![a-z])|سنه (?:جديده )?سعيده', 'كل عام وأنت بخير.', 'Happy New Year to you too.', false],
    ];
    $t = assistant_normalise($message);
    $say = [];
    $found = [];
    $rest = null;
    foreach ($kinds as $kind => [$re, $sayAr, $sayEn, $known]) {
        if (preg_match('/' . $re . '/u', $t) !== 1) continue;
        $say[] = $ar ? $sayAr : $sayEn;
        $found[] = $kind;
        $cut = !$known || ($kind === 'salam' && preg_match('/s+a+l+a+m+[ou]*w?3?a?l+[aei]*y?k/', $t) === 1);
        // "Good evening, how much is delivery?": the evening is the greeting's, and the question was read as one about hours.
        if (!$cut && in_array($kind, ['morning', 'evening', 'afternoon'], true)) {
            $left = assistant_after_greeting(preg_replace('/' . $re . '/u', ' ', $rest ?? $t) ?? '');
            $cut = preg_match('/[\p{L}\p{N}]{2,}/u', $left) === 1 && !in_array(assistant_route($left)[0], ['greeting', 'search', 'thanks'], true);
        }
        if ($cut) $rest = preg_replace('/' . $re . '/u', ' ', $rest ?? $t) ?? $rest;
    }
    $say = array_slice(array_values(array_unique($say)), 0, 2);
    if ($rest !== null) $rest = trim(preg_replace('/^[\s\p{P}]+|[\s\p{P}]+$/u', '', preg_replace('/\s+/u', ' ', $rest) ?? '') ?? '');
    return ['say' => implode(' ', $say), 'kinds' => $found, 'rest' => $rest];
}

// ------------------------------------------------------------------ a message about the talk itself

/** The message in one spelling, without marks and without the courtesies at its ends. */
function assistant_manners_text(string $message): string
{
    $t = preg_replace("/[^\\p{L}\\p{N}' ]+/u", ' ', assistant_normalise($message)) ?? '';
    $t = ' ' . trim(preg_replace('/\s+/u', ' ', $t) ?? $t) . ' ';
    // One spelling for what English writes three ways, so each rule below is written once.
    static $same = ["i'm|im" => 'i am', "you're|youre|ur" => 'you are', "it's|its" => 'it is', "that's|thats" => 'that is', "they're|theyre" => 'they are', "what's|whats" => 'what is',
        "don't" => 'do not', "didn't" => 'did not', "doesn't" => 'does not', "isn't" => 'is not', "aren't" => 'are not', "wasn't" => 'was not', "can't|cannot" => 'can not',
        "i'll" => 'i will', "i'd" => 'i would', 'u' => 'you', 'r' => 'are', 'wanna' => 'want to', 'pls|plz|plss' => 'please', 'smth|sth' => 'something'];
    foreach ($same as $from => $to) $t = preg_replace('/(?<= )(?:' . $from . ')(?= )/u', $to, $t) ?? $t;
    $open = 'ok|okay|oh|ah|aha|hm+|um+|well|so|please|then|but|and|hey|hi|hello|bro|dude|man|طيب|زين|اوكي|اوك|انزين|والله|يا|بس|اها|لو سمحت|لو سمحتو|من فضلك|حبيبي|اخوي|خوي|اختي|تري|صراحه|بصراحه|هلا|مرحبا';
    $close = 'please|now|then|bro|dude|man|guys|sir|really|لو سمحت|لو سمحتو|من فضلك|حبيبي|اخوي|خوي|اختي|الحين|والله|بليز|عاد|يا|شباب';
    for ($i = 0; $i < 4; $i++) {
        $s = preg_replace(['/^ (?:' . $open . ') (?=\S)/u', '/(?<=\S) (?:' . $close . ') $/u'], ' ', $t) ?? $t;
        if ($s === $t) break;
        $t = $s;
    }
    return trim($t);
}

/** Letters pressed at random: four or more that are neighbours on a keyboard ("asdfgh", «شسيبل»). */
function assistant_manners_mash(string $w): bool
{
    if (str_contains($w, ' ') || mb_strlen($w) < 4 || mb_strlen($w) > 24) return false;
    $near = 0;
    for ($i = 0; $i + 3 <= mb_strlen($w); $i++) {
        $three = mb_substr($w, $i, 3);
        foreach (['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'poiuytrewq', 'lkjhgfdsa', 'ضصثقفغعهخحج', 'شسيبلاتنمك', 'جحخهعغفقثصض', 'كمنتالبيسش'] as $row) {
            if (mb_strpos($row, $three) !== false) { $near++; break; }
        }
    }
    return $near >= max(2, mb_strlen($w) - 3);
}

/**
 * A message about the talk, answered; null when it is about the shop and the rest of the assistant reads it.
 *   ['answer' => the whole answer]                                      it was about the talk
 *   ['follow' => how the last pieces are read (assistant-mind.php), 'before' => a sentence to open with]
 *   ['read' => the message to answer instead, 'before' => …]           «رمضان كريم، عندكم ليقنز؟»
 */
function assistant_manners(PDO $db, array $cfg, string $message, array $note, bool $ar): ?array
{
    if (mb_strlen($message) > 160 || str_contains($message, 'removed]') || assistant_find_track($message) !== null || assistant_find_phone($message) !== null) return null;
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $phone = ($ar ? "\u{200E}" : '') . (string) ($cfg['shop_phone'] ?? '+965 22091914');
    $answer = function (string $kind, string $reply, array $next = [], array $more = []): array {
        assistant_manners_last($kind);
        return ['answer' => $more + ['intent' => 'chat', 'reply' => $reply, 'data' => null, 'source' => 'shop', 'next' => $next]];
    };
    $help = $L('كيف أقدر أساعدك؟', 'How can I help?');
    $needs = $L('قطعة، أو طلبك، أو التوصيل، أو الإرجاع', 'a piece, your order, delivery or a return');
    $start = [$L('شي للجيم', 'Something for the gym'), $L('وين طلبي؟', 'Where is my order?'), $L('كم رسوم التوصيل؟', 'How much is delivery?')];

    // «رمضان كريم»: a greeting no router rule knows, alone or in front of a question.
    $hello = assistant_manners_hello($message, $ar);
    if ($hello['rest'] !== null) {
        if (preg_match('/[\p{L}\p{N}]{2,}/u', assistant_after_greeting($hello['rest'])) !== 1) {
            return $answer('hello', $hello['say'] . ' ' . $help, assistant_manners_starts($ar), ['intent' => 'greeting']);
        }
        return ['read' => $hello['rest'], 'before' => $hello['say']];
    }

    // «السلام عليكم، ابي شي حلو»: what the greeting leaves is the message (the greeting itself is returned by assistant_manners_finish).
    $w = assistant_manners_text($hello['kinds'] ? assistant_after_greeting(assistant_normalise($message)) : $message);
    $words = $w === '' ? 0 : count(explode(' ', $w));
    if ($words > 14) return null;
    $is = fn (string $re): bool => $w !== '' && preg_match('/^(?:' . $re . ')$/u', $w) === 1;
    $pieces = $note['l'] === 'i' && $note['i'] !== '';
    $topic = $note['l'] === 't' ? $note['t'] : '';
    // the pieces on the screen, as assistant_mind_follow() counts them
    $page = $pieces ? max(0, $note['n'] - ($note['p'] ?: ($note['n'] % 4 ?: 4))) : 0;
    $on = fn (string $ask, ?int $nth = null, ?string $size = null): array => ['follow' => ['text' => $note['i'], 'skip' => $page, 'note' => $note['i'], 'ask' => $ask, 'nth' => $nth, 'size' => $size]];

    // ---------------------------------------------------------------- someone who needs more than a shop
    if ($is('(?:i )?(?:want to|am going to|will|feel like|think about) ?(?:die|dying|kill myself|killing myself|suicide|end my life|hurt myself|hurting myself)|(?:kill myself|suicide|suicidal|i am suicidal)'
        . '|(?:ابي|ابغي|راح|بروح|اريد|افكر)? ?(?:اموت|انتحر|انتحار|اقتل نفسي|اوذي نفسي|انهي حياتي)')) {
        return $answer('care', $L('آسف إنك تمر بهذا. كلّم شخصًا تثق فيه الآن، وفي الحالات الطارئة اتصل على ' . "\u{200E}" . '112.',
                                  'I am sorry you are going through this. Please talk to someone you trust now, and in an emergency call 112.'));
    }

    // ---------------------------------------------------------------- upset with the answers
    static $bad = 'stupid|dumb|idiot|useless|worthless|rubbish|trash|garbage|hopeless|terrible|horrible|awful|annoying|worst|pathetic|lame|bad|very bad|frustrating|ridiculous|nonsense|not smart|hate|hate you|hate this|hate it|suck|sucks|shut up|fuck|fuck you|fuck off|shit|bullshit|wtf|damn|a waste of time|waste of time|wasting my time';
    static $badAr = 'غبي|غبيه|اغبي|غباء|حمار|تافه|سخيف|سخيفه|فاشل|فاشله|زفت|خايس|خايسه|ما منك فايده|ما منه فايده|ما منكم فايده|ماله فايده|مالك فايده|بلا فايده|بدون فايده|عديم الفايده|مزعج|ما تفهم|ما تفهم شي|ما يفهم|ما يفهم شي|ما تعرف شي|طفشتني|طفشتوني|رفعت ضغطي|نرفزتني|قهر|يقهر|قهرتني|سيي|سيء|مضيعه وقت|ضيعت وقتي|كلام فاضي|هبله|اهبل';
    if ($is('(?:(?:you|you are|this is|it is|that is|this|i|what a|what an|the|your|such an?|this (?:bot|ai|chat|assistant|thing|robot)(?: is)?|your (?:bot|ai|chat|assistant)(?: is)?|the (?:bot|ai|assistant)(?: is)?|sporta ai(?: is)?|you guys are) )?(?:(?:so|very|really|just|a|an|the|such|totally|completely|all|pretty|too) )*(?:' . $bad . ')(?: (?:bot|ai|robot|assistant|chat|answer|answers|machine|app|you|this|it|man|one))*'
        . '|(?:this|it|that) is a joke|(?:(?:انت|انتي|انتم|انتو|هذا|هالبوت|البوت|هالمساعد|المساعد|الذكاء|انه|صج|والله|واحد|كلش) )*(?:' . $badAr . ')(?: (?:مره|وايد|جدا|والله|انت|هالبوت|البوت|المساعد|بصراحه))*')) {
        return $answer('upset', $L('آسف على هذا. راسلنا على واتساب ' . $phone . ' ويساعدك شخص من فريقنا، أو قل لي بكلمات بسيطة شنو تحتاج وأحاول مرة ثانية.',
                                   'I am sorry about this. WhatsApp us on ' . $phone . ' and someone on our team will help you, or tell me in a few words what you need and I will try again.'),
            $start, ['intent' => 'contact', 'handoff' => 'complaint']);
    }

    // "The delivery was terrible", «المندوب وقح»: said of the shop's work, not of the chat. It was answered with the delivery fee.
    if (preg_match('/^(?:(?:the|your|my) )?(delivery|courier|driver|delivery (?:guy|man)|shipping|service|customer service|support|order|parcel|quality|experience)(?: (?:is|was|were|are))?(?: (?:so|very|really|just|too|the|a))* (?:' . $bad . '|rude|disappointing|disgusting|unacceptable)$/u', $w, $m) === 1
        || preg_match('/^(?:ال)?(توصيل|مندوب|سايق|خدمه|خدمتكم|جوده|تجربه|طلب|طلبي|قطعه|توصيلكم|مندوبكم)(?: (?:كان|كانت|عندكم|حيل|وايد|مره|جدا|والله))* (?:' . $badAr . '|سييه|سيءه|تعبان|تعبانه|زباله|وصخه|وقح|قليل ادب|قليل الادب|مو زين|مو زينه)(?: (?:وايد|مره|جدا|والله))*$/u', $w, $m) === 1) {
        $courier = preg_match('/^(?:delivery|courier|driver|shipping|توصيل|مندوب|سايق)/u', $m[1]) === 1;
        return $answer('complaint', (string) assistant_canned($cfg, $courier ? 'courier' : 'complaint', $ar), [], ['intent' => 'contact', 'handoff' => $courier ? 'courier' : 'complaint']);
    }
    if ($is('(?:no ?one|nobody) (?:has |ever |is )?(?:called|answered|answering|answers|replied|replying|replies|responded|contacted|contacts)(?: (?:me|back|my .{1,24}|on whatsapp|yet))*|you (?:did not|do not|never) (?:call|answer|reply|respond|contact)(?: (?:me|back|on whatsapp|my .{1,24}))+'
        . '|ما ?(?:احد|حد) (?:رد|يرد|كلمني|اتصل|اتصل فيني|جاوبني|رد علي|يرد علي|تواصل معاي|تواصل معي)(?: (?:علي|للحين|الي الان))*|ما ?(?:رديتو|رديتوا|رديتم|تردون|اتصلتو|اتصلتوا)(?: (?:علي|فيني|للحين))*')) {
        return $answer('nobody', $L('نعتذر عن هذا. راسلنا على واتساب ' . $phone . ' ومعك رقم الطلب إذا عندك، ويرد عليك فريقنا.', 'Sorry about that. WhatsApp us on ' . $phone . ' with your order number if you have one, and our team will answer you.'),
            [], ['intent' => 'contact', 'handoff' => 'complaint']);
    }

    // ---------------------------------------------------------------- the answer was wrong
    $not = '(?:مو|مب|موب|مهو|ما هو|مش|مي|ليس)';
    if ($is('(?:no )?(?:(?:that|this|it|you|your answer|the answer) (?:is|are|was) )?not (?:what i|the one i|what we) (?:meant|mean|asked|asked for|asked about|want|wanted|need|needed|said|am asking|am asking for|am asking about|am looking for|was looking for|was asking)(?: for| about)?'
        . '|(?:no )?(?:(?:that|this|it|you|your answer|the answer) (?:is|are|was) )?(?:(?:totally|completely|all|just) )?(?:wrong|incorrect|not correct|not right|not true|the wrong answer|a wrong answer|wrong answer)'
        . '|(?:no )?you (?:do not|did not|are not|can not) (?:understand|get|understood|understanding|listen|listening|answer|answering|answered|hear|read)(?: me| it| my question| the question| what i (?:mean|said|asked))*'
        . '|(?:no )?you misunderst(?:ood|and)(?: me)?|i did not (?:ask|mean|say|want)(?: about| for)? (?:that|this|it)|i asked (?:about |for )?something else|(?:that|this|it) does not answer my question|(?:that|this) is not my question|answer my question|i (?:do not|did not) (?:want|ask for) (?:that|this)'
        . '|(?:(?:that|this|it) (?:is|was|did) )?not (?:helpful|help|answer my question)|(?:that|this|it) does not help|no help|you are not helping|not that'
        . '|(?:لا )?(?:هذا |هذي |هذول )?' . $not . ' (?:هذا |هذي |هذه |جذي |جذيه |كذا )?(?:اللي |الي |الذي )?(?:ابيه|ابيها|ابي|ابغاه|ابغي|اريده|اريد|قصدي|اقصده|اقصد|قصدته|سوالي|سالت عنه|سالت عنها|سالت)'
        . '|(?:لا )?ما (?:فهمت علي|فهمت عليه|فهمتني|فهمت قصدي|تفهم علي|سالت عن هذا|سالتك عن هذا|قصدت هذا|جاوبت علي سوالي|جاوبت سوالي|جاوبتني|جاوبت|رديت علي سوالي|فادني|افادني|ساعدتني)'
        . '|(?:لا )?(?:' . $not . ' (?:فاهم علي|فاهمني|فاهمه علي|صح|صحيح|مفيد)|غلط|خطا|جوابك غلط|الجواب غلط|هذا غلط|كلامك غلط|فهمتني غلط|فهمت غلط|جاوب علي سوالي)')) {
        $sorry = $L('آسف، فهمتك غلط.', 'Sorry, I misread that.');
        if ($topic !== '') {
            [$name, $ask] = [
                'delivery' => [$L('التوصيل', 'delivery'), [$L('كم رسوم التوصيل؟', 'How much is delivery?'), $L('كم ياخذ التوصيل؟', 'How long does delivery take?'), $L('أغيّر عنوان طلبي؟', 'Can I change my address?')]],
                'returns' => [$L('الإرجاع', 'returns'), [$L('كيف أبدأ الإرجاع؟', 'How do I start a return?'), $L('أقدر أبدّل المقاس؟', 'Can I exchange the size?'), $L('متى يرجع لي المبلغ؟', 'When do I get my money back?')]],
                'payment' => [$L('الدفع', 'payment'), [$L('أقدر أدفع كاش؟', 'Can I pay in cash?'), $L('أقدر أدفع بالبطاقة؟', 'Can I pay by card?'), $L('كم رسوم التوصيل؟', 'How much is delivery?')]],
            ][$topic];
            return $answer('wrong', $sorry . ' ' . $L('شنو تبي تعرف عن ' . $name . '؟', 'What would you like to know about ' . $name . '?'), $ask, ['miss' => true]);
        }
        if ($pieces) {
            return $answer('wrong', $sorry . ' ' . $L('قل لي نوع القطعة، أو لونها، أو لأي شي تبيها، وأدوّر لك من جديد.', 'Tell me the kind of piece, its colour, or what it is for, and I will look again.'),
                [$L('شي للجيم', 'Something for the gym'), $L('شنو الماركات عندكم؟', 'What brands do you have?'), $L('ورني الجديد', 'Show me what is new')], ['miss' => true]);
        }
        return $answer('wrong', $sorry . ' ' . $L('شنو تحتاج: ' . $needs . '؟', 'What do you need: ' . $needs . '?'), $start, ['miss' => true]);
    }

    // ---------------------------------------------------------------- the answer was not clear
    if ($is('i (?:do not|did not|can not) (?:understand|get|follow|got)(?: it| that| this| you| what you mean| what you said| anything)?|(?:what )?do you mean|what (?:do you mean|does (?:that|this|it) mean|you mean)(?: by (?:that|this))?|what (?:is|are) (?:this|that|these|those|it|they)|what|huh|wdym'
        . '|(?:can you )?explain(?: (?:that|it|this|more|again|better|to me))*|(?:can you )?(?:say|repeat)(?: (?:it|that|this|again))+|repeat|come again|(?:it is |that is |this is )?(?:not clear|unclear|confusing|too long|complicated|too complicated)|i am confused|(?:in )?simple(?: words| english)?|simpler|make it (?:simple|simpler|short|shorter)|(?:a )?short(?:er)? answer|in short|summar(?:y|ise|ize)(?: it| that)?'
        . '|(?:لا )?(?:ما|مو|مب) (?:فهمت|افتهمت|فاهم|فاهمه|فهمتك|فهمتها|فهمت شي|فهمت عليك|فاهم عليك|فاهمه عليك|فاهم شي)|شنو يعني|يعني شنو|شنو يعني هذا|شلون يعني|يعني شلون|يعني كيف|كيف يعني|شقصدك|شنو قصدك|وش تقصد|وش قصدك|(?:ممكن )?(?:وضح|وضحلي|وضح لي|وضح اكثر|اشرح|اشرح لي|اشرحلي|فهمني|عيد|عيدها|عيد كلامك)|' . $not . ' واضح|باختصار|اختصر|اختصرلي|بكلمات بسيطه|شنو|شنو (?:هذا|هذي|هذول)')) {
        if ($topic !== '') return $answer('explain', $L('باختصار:', 'In short:') . "\n• " . implode("\n• ", assistant_manners_short($db, $cfg, $topic, $ar)), assistant_mind_next(['intent' => $topic, 'data' => null], $ar));
        if ($pieces) return $on('how');
        return $answer('explain', $L('آسف، ما كان كلامي واضح. شنو تحتاج: ' . $needs . '؟', 'Sorry, that was not clear. What do you need: ' . $needs . '?'), $start);
    }

    // ---------------------------------------------------------------- the pieces on the screen
    $which = '(?:اول وحده|ثاني وحده|ثالث وحده|رابع وحده|اخر وحده|اول واحد|ثاني واحد|ثالث واحد|رابع واحد|الاول|الاولي|الثاني|الثانيه|الثالث|الثالثه|الرابع|الرابعه|الاخير|الاخيره)';
    if ($pieces) {
        $q = assistant_query($message);
        $plain = !$q['type'] && !$q['unstocked'] && !$q['colour'] && !$q['gender'] && $q['max'] === null && $q['min'] === null && !$q['cheap'];
        // "not these", «مو حلوين»: the next ones.
        if ($is('(?:no )?(?:i )?(?:do not|did not) (?:really )?like (?:it|them|these|this|those|any|that|any of (?:them|these|those)|this one|the colou?rs?)|(?:no )?not (?:these|those|them|this one|that one|this|my style|my taste|my type|for me|nice|what i like)|none of (?:these|them|those)'
            . '|(?:they are|it is|these are|this is) (?:ugly|boring|not nice|not my style|not good|not pretty|too plain)|ugly|boring|(?:something|anything|show me something|show me anything) different|different ones|other options|any other options|i want others?|others please'
            . '|(?:لا )?(?:ما|مو|مب|موب) (?:عجبني|عجبوني|عجبتني|عجبني شي|حلو|حلوه|حلوين|ذوقي|من ذوقي|ستايلي|حبيته|حبيتها|حبيتهم|يعجبني|يعجبوني|تعجبني)(?: ولا (?:وحده|واحد|شي|قطعه))?|(?:لا )?' . $not . ' (?:هذي|هذول|هذيل|هذا|هذولا)|ما ابي (?:هذي|هذول|هذا|هذيل|ها)|ابي (?:شي )?(?:غير|غيرهم|غيرها|غيره|ثاني|مختلف)(?: (?:هذول|هذي|هذا|عنهم))?|غير (?:هذي|هذول|هذا|هذيل)|(?:فيه|عندكم|شنو) (?:غيرهم|غيرها|غيره)|شي مختلف|خيارات ثانيه')) {
            assistant_manners_last('others');
            return ['follow' => ['text' => $note['i'], 'skip' => $note['n'], 'note' => $note['i'], 'ask' => null], 'before' => $L('ولا يهمك.', 'No problem.')];
        }
        // The answer to "which one would you like?": "the second one", "2", «الثانية».
        $nth = assistant_mind_nth(assistant_normalise($message));
        if ($nth === null && preg_match('/^(?:the |number |no |رقم )?(1|2|3|4|first|second|third|fourth|last)$/u', $w, $n) === 1) {
            $nth = ['1' => 0, '2' => 1, '3' => 2, '4' => 3, 'first' => 0, 'second' => 1, 'third' => 2, 'fourth' => 3, 'last' => -1][$n[1]];
            if ($note['w'] !== 'take') return $on('about', $nth);
        }
        if ($nth !== null && $note['w'] === 'take' && $words <= 4) return $on('take', $nth, $q['size']);
        // "beautiful", «يجننون»
        if ($is('(?:(?:they are|it is|these are|this is|this one is|that is|انها|انه|هذي|هذول|والله) )?(?:(?:so|very|really|وايد|مره) )*(?:beautiful|lovely|gorgeous|stunning|amazing|awesome|cute|pretty|excellent|very nice|so nice|nice one|حلو|حلوه|حلوين|روعه|رايع|رايعه|رايعين|جميل|جميله|جميلين|يجنن|تجنن|يجننون|خطير|خطيره|كشخه|فخم|فخمه|رهيب|رهيبه)(?: (?:وايد|مره|والله|جدا))*')) return $on('take');
        // "I'll take it", «ابيها», "the second one in L", "add it to my order": that piece, and how to add it.
        $size = $q['size'];
        $bare = trim(preg_replace(['/(?<!\S)(?:in |بمقاس |بسايز |مقاس |سايز |قياس )?(?:size )?(?:xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl|small|medium|large|extra large|سمول|ميديم|ميديوم|لارج|اكس لارج)(?: size)?(?!\S)/u', '/\s+/u'], ' ', $w) ?? $w);
        $take = 'buy|order|purchase|checkout|check out|(?:(?:i (?:want|need|will take|would like|will have)|give me|get me|make it) )?(?:2|3|4|5|two|three|four|five|a couple|a pair)(?: of)? (?:it|them|these|those|this|that|pieces|of each)|(?:ابي|ابغي|باخذ|عطني) (?:ثنتين|اثنين|حبتين|قطعتين|ثلاث|ثلاثه|وحدتين)(?: (?:منها|منه|منهم))?'
            . '|(?:(?:yes|yeah|no|great|perfect|good|nice) )?(?:(?:i|we|let me|can i|could i|may i|please|how (?:do|can) i)(?: (?:will|would like to|want to|would love to|think i will|am going to|need to))? )?(?:just )?(?:take|buy|get|have|order|purchase|grab|want|choose|pick|go with|go for|add|like|love|need|give me)'
            . ' (?:it|this|that|one|them|these|those|both|this one|that one|(?:the |number )?(?:first|second|third|fourth|last|1st|2nd|3rd|4th|one|two|three|four|1|2|3|4)(?: one)?)(?: (?:in|to|into|on|for me|now|my|the|bag|cart|basket|order|trolley|too|one|very much|a lot|so much))*'
            . '|(?:the |number )(?:first|second|third|fourth|last|1st|2nd|3rd|4th|1|2|3|4)(?: one)? (?:is )?(?:nice|good|great|please|perfect|looks (?:nice|good|great))|add (?:to|in) (?:my |the )?(?:bag|cart|basket|order)|i want to (?:order|buy)(?: (?:now|something))?|buy now|order now|(?:that|this) (?:one )?(?:please|is perfect|is the one)'
            . '|(?:(?:اي|ايه|نعم|تمام|خلاص|اوكي|يلا|انا) )?(?:ابي|ابغا|اريد|باخذ|بخذ|اخذ|بشتري|اشتري|اطلب|بطلب|احجز|خذيت|حبيت|نبي|بناخذ)(?:ه|ها|هم)(?: (?:بالسله|في السله|للسله|بالطلب|للطلب|لي|في طلبي|بطلبي|الحين|كلهم))*'
            . '|(?:(?:اي|ايه|نعم|تمام|خلاص|اوكي|يلا|انا) )?(?:ابي|ابغي|اريد|باخذ|بخذ|اخذ|بشتري|اشتري|اطلب|بطلب|عجبني|عجبتني|حبيت|يعجبني|تعجبني|ابي اخذ|ابي اطلب|ابي اشتري|ممكن اخذ|ممكن اطلب|اقدر اطلب|اقدر اخذ|عطني|عطوني)(?: (?:هذا|هذي|هذه|هذول|هاي|القطعه|القطعه هذي))?(?: ' . $which . ')?'
            . '|(?:ابي |ابغي |كيف |شلون |اقدر |ممكن )?(?:اطلب|اشتري|احجز|اضيف|ضيف|ضيفي|حط|حطي)(?:ه|ها|هم)(?: (?:بالسله|في السله|للسله|بالطلب|للطلب|لي|في طلبي|بطلبي|الي السله|الي الطلب))*';
        // One piece on the screen and a size: that size of that piece.
        if ($size !== null && $note['n'] === 1 && $plain && preg_match('/^(?:(?:do you have|have you got|is there|can i (?:get|have)|is|are|i am|i wear|i need|i want|my size is|what about|how about|and|got|any) ?)?(?:it|this|that|one|them|they|a|the)? ?(?:available|in stock|left|come in|in)?(?: please)?$|^(?:(?:فيه|عندكم|متوفر|متوفره|موجود|موجوده|ابي|مقاسي|انا|البس|طيب|يجي|شنو عن) ?)*(?:منه|منها|فيه|فيها|لها|له)? ?(?:متوفر|متوفره|موجود|موجوده)?$/u', $bare) === 1) return $on('size', null, $size);
        // Bare verbs («ابي», «عجبني», "I want") say nothing of a piece by themselves, unless there is only one on the screen.
        $only = preg_match('/^(?:ابي|ابغي|اريد|اخذ|باخذ|بخذ|بشتري|اشتري|اطلب|بطلب|حبيت|عطني|عطوني|ابي اخذ|ممكن اخذ|اقدر اخذ)$/u', $bare) === 1 && $nth === null && $size === null;
        if ($plain && !$only && preg_match('/^(?:' . $take . ')$/u', $bare) === 1) return $on('take', $nth, $size);
        // "Which one is better?": what can be told from the pieces themselves.
        if ($is('(?:and )?(?:which|what)(?: one| of (?:them|these|those))?(?: (?:is|are|do you|would you|should i|to|looks?))?(?: (?:the|better|best|nicest|nicer|recommend|suggest|prefer|advise|choose|pick|take|get|buy|good|more popular|popular))*|(?:any )?difference(?: between them)?|what is the difference(?: between (?:them|these))?|compare (?:them|these)|help me decide'
            . '|(?:و)?(?:اي|شنو|وش) (?:وحده|واحد|وحده منهم|واحد منهم|قطعه)?(?: ?(?:احسن|افضل|احلي|اخذ|تنصحني|تنصح|تنصحني فيها|انسب|ازين))*|(?:شنو|وش) (?:الفرق|الفرق بينهم|فرقهم)|(?:ايهم|ايهما|اي منهم) (?:احسن|افضل|احلي|انسب)')) return $on('which');
    }

    // ---------------------------------------------------------------- yes, no, and the words around them
    if ($is('(?:very |all |sounds |looks )?(?:good|great)|ok good|جميل|كويس|كويس جدا|حلو كذا|حلو جذي')) return ['read' => $L('تمام', 'ok')];
    if ($is('(?:yes|yeah|yep|yup|yea|sure|of course|definitely|absolutely|go ahead|why not|please do|yes (?:please|i do|i want|i am|of course|sure|that is it|exactly)|exactly|correct|that is right|right'
        . '|(?:اي|ايه|ايوه|ايوا|اي نعم|نعم|اكيد|طبعا|اي والله|اي ابي|نعم ابي|ليش لا|يلا|يلله|يالله|صح|بالضبط))(?: (?:yes|yeah|please|اي|نعم|اكيد|طبعا))*')) {
        if ($pieces) return $on('take');
        if ($topic !== '') return ['read' => $L('تمام', 'ok')];
        return $answer('yes', $L('زين. شنو تدوّر: ' . $needs . '؟', 'Good. What are you looking for: ' . $needs . '?'), $start);
    }
    if ($is('(?:no|nope|nah) (?:thanks|thank you|thx)|لا (?:شكرا|مشكور|مشكوره|مشكورين|يعطيك العافيه)|no|nope|nah|no no|not really|no way|not now|not yet|none|nothing|no nothing|لا|لاء|لا لا|كلا|مو الحين|ما ابي|لا ما ابي|لا ابي|ولا شي|لا ولا شي|ولا وحده')) {
        if ($pieces) {
            return $answer('no', $L('ولا يهمك. شنو تبي بدالها: نوع ثاني، أو لون، أو ميزانية؟', 'No problem. What would you like instead: another kind, colour or budget?'),
                [$L('عرض المزيد', 'Show me more'), $L('في أرخص؟', 'Anything cheaper?'), $L('شي للجيم', 'Something for the gym')]);
        }
        return $answer('no', $L('ولا يهمك، وأنا هني إذا احتجت أي شي.', 'No problem. I am here if you need anything.'));
    }

    // ---------------------------------------------------------------- "help me choose"
    $nice = '(?:nice|good|cool|cute|pretty|beautiful|stylish|special|great|to buy|to wear|for me|for myself)';
    $niceAr = '(?:حلو|زين|كشخه|مرتب|عجيب|يجنن|فخم|مميز|راقي|حلو لي|زين لي|لي|يعجبني)';
    // A size, a colour or a kind of piece in it ("not sure between L and XL") is a question with an answer of its own.
    $named = assistant_query($message);
    if (!$named['type'] && !$named['colour'] && $named['size'] === null && !$named['unstocked'] && $is('(?:i (?:want|need|would like|am looking for|want to buy|want to get|want to see|am searching for) |looking for |give me |find me |get me |do you have )?(?:something|anything)(?: ' . $nice . ')*'
        . '|i want to (?:buy|shop)(?: (?:something|from you|online))?(?: ' . $nice . ')*|i want to order something(?: ' . $nice . ')*|i do not know(?: what(?: to (?:buy|get|choose|pick|wear|order|take)| i (?:want|need|should (?:buy|get|take|wear|choose)))| which(?: one)?(?: to (?:buy|choose|pick|get|take))?)?'
        . '|i am not sure(?: what(?: to (?:buy|get|choose|pick|wear|order)| i want)| which(?: one)?(?: to (?:buy|choose|pick|get))?)?|(?:can you |could you |please )?help me (?:to )?(?:choose|pick|decide|shop|find something|buy)(?: (?:something|one|' . $nice . '))*|help choosing|i need help (?:choosing|deciding|to choose)|(?:i )?can not (?:decide|choose)'
        . '|what should i (?:buy|get|wear|choose|pick|order|take)|choose for me|pick (?:for me|something for me|one for me)|you choose|you pick'
        . '|(?:ابي|ابغي|اريد|احتاج|ادور|ادور علي|عطني|شوف لي|عندكم|نبي|محتاج|محتاجه) شي(?: ' . $niceAr . ')*|شي ' . $niceAr
        . '|(?:انا )?(?:محتار|محتاره|متردد|متردده)(?: (?:شنو|وش|ايش|اي وحده|بين) ?.{0,24})?|(?:ما|مو) (?:اعرف|ادري|عارف|عارفه) (?:شنو|وش|ايش) (?:اخذ|اشتري|اختار|البس|اطلب|ابي|ابغي|اختار لي)|(?:ما|مو) (?:ادري|اعرف|عارف|عارفه)'
        . '|(?:ممكن |تقدر )?(?:ساعدني|تساعدني|ساعديني) (?:اختار|في الاختيار|اشتري|انقي|القي شي|الاقي شي|بالاختيار)(?: (?:شي|قطعه|مقاس))?(?: ' . $niceAr . ')*|(?:شنو|وش|ايش) (?:اخذ|اشتري|اختار|البس|اطلب)|(?:ابي|ابغي|اريد|بغيت|ودي) (?:اشتري|اتسوق|اشتري شي|اطلب شي|اشتري منكم)(?: ' . $niceAr . ')*|نقي لي|اختار لي|انت اختار|انت نقي')) {
        return $answer('guide', $L('يسعدني أساعدك تختار. لمن تبيها، ولأي شي؟', 'Happy to help you choose. Who is it for, and what will it be worn for?'),
            [$L('شي للجيم', 'Something for the gym'), $L('للنساء', 'For women'), $L('للرجال', 'For men'), $L('هدية', 'A gift')]);
    }
    if ($is('surprise me|show me (?:something|anything)(?: ' . $nice . ')*|فاجيني|فاجاني|(?:وريني|ورني) شي(?: ' . $niceAr . ')*')) return ['read' => $L('شنو تنصحني', 'what do you recommend')];
    if ($is('(?:it is )?(?:for )?(?:me|myself|just me|for me)|(?:حقي|لي|لي انا|لنفسي|حق نفسي|انا)')) {
        return $answer('who', $L('للرجال ولا للنساء؟', 'For men or for women?'), [$L('للرجال', 'For men'), $L('للنساء', 'For women'), $L('شي للجيم', 'Something for the gym')]);
    }
    if ($note['w'] === 'who' && $is('both|either|any|all|unisex|does not matter|it does not matter|اثنينهم|الاثنين|كلهم|اي واحد|ما يفرق|عادي')) return ['read' => $L('شي للجيم', 'something for the gym')];
    if ($is('(?:(?:اقدر|ممكن|ابي) )?(?:اطلب|الطلب) (?:بالتلفون|بالتليفون|بالهاتف|بالواتساب|بالواتس|عن طريق الواتساب|من الواتساب|علي الواتساب)')) return ['read' => 'رقم الواتساب'];
    // Taking an order: on the website and in the app only ($note['g'] is theirs). WhatsApp takes none.
    if ($note['g'] > 0 && $is('i want to (?:order|make an order|place an order)(?: (?:now|from you|here|online))?|(?:ابي|ابغي|اريد|ودي|بغيت) (?:اطلب|اسوي طلب|اطلب منكم)|(?:can you |could you |will you |please )?(?:order|take my order|take an order|make an order|place an order|buy|order it|buy it)(?: (?:for me|for us|here|from here))?(?: here)?|can i order (?:here|from here|with you|from you|in the chat|in this chat)'
        . '|(?:(?:ممكن|تقدر|اقدر|ابيك) )?(?:تطلب لي|تطلبلي|تطلب عني|اطلب لي|تاخذ طلبي|خذ طلبي|تسوي لي طلب|اطلب من هني|اطلب من هنا|اطلب منك|اطلب هني)')) {
        return $answer('order', $L('أكيد. قل لي القطعة اللي تبيها وأعرضها لك. تختار مقاسها وتضيفها إلى طلبك، وتكتب عنوانك، وتشوف المجموع، وتأكد الطلب بنفسك.',
                                   'Of course. Tell me the piece you want and I will show it to you. You choose its size, add it to your order, write your address, see the total and confirm the order yourself.'),
            [$L('شي للجيم', 'Something for the gym'), $L('ورني الجديد', 'Show me what is new'), $L('كيف أدفع؟', 'How can I pay?')]);
    }

    // ---------------------------------------------------------------- small talk
    if ($is('(?:i am |we are )?(?:so |very |really )?sorry(?: about that| for that| my mistake)?|my (?:apologies|mistake|bad|fault)|apologies|oops|typo|never ?mind|nvm|forget it|forget that|it is ok|it is okay|it is fine|no problem|no worries|do not worry'
        . '|(?:انا )?(?:اسف|اسفه|متاسف|متاسفه)(?: علي .{0,16})?|معذره|عذرا|اعذرني|السموحه|سامحني|سامحوني|العذر|ما عليه|ما عليك|خلاص ما عليه|انسي|انسي الموضوع|ولا يهمك|لا تشيل هم')) {
        return $answer('excuse', $L('ولا يهمك. ', 'No problem at all. ') . $help, $start);
    }
    if ($is('excuse me|pardon(?: me)?|لو سمحت|لو سمحتو|عفوا|من فضلك|معاك احد|حد هني')) return $answer('attention', $L('أهلًا، تفضل. ', 'Yes, of course. ') . $help, $start);
    if ($is('wait|hold on|(?:just )?(?:(?:one|a|1|two|2) (?:moment|second|sec|seconds|minute|min|minutes|mins)|moment|sec|minute)|give me a (?:moment|second|minute|sec|min)|let me (?:check|think|see|look|decide|ask)(?: .{0,24})?|i (?:will|need to|want to|have to) think(?: about it)?|thinking|i am thinking|brb|be right back|later|maybe later'
        . '|لحظه|لحظات|لحظه شوي|ثواني|ثانيه|ثانيه وحده|دقيقه|دقايق|دقيقه وحده|شوي|شوي بس|اصبر|اصبر شوي|صبر|انتظر|انطر|انطرني|خلني (?:افكر|اشوف|اشيك|اسال)(?: .{0,16})?|خليني (?:افكر|اشوف|اشيك|اسال)(?: .{0,16})?|بفكر|افكر|بفكر فيها|بشوف|يمكن بعدين|بعدين')) {
        return $answer('wait', $L('خذ راحتك، وأنا هني.', 'Take your time. I am here.'));
    }
    if ($is('(?:you are|you|that is|that was|this is|it is|what a) (?:(?:so|very|really|such|a|the|an) )*(?:great|amazing|awesome|excellent|wonderful|brilliant|fantastic|smart|clever|helpful|nice|sweet|kind|funny|best|good|cute|genius|perfect|legend)(?: (?:bot|ai|robot|assistant|job|work|answer|service|one|help))*|(?:good|great|nice|excellent|amazing) (?:bot|ai|assistant|job|work|answer|service)|well done|you rock|(?:i )?(?:love|like|adore) (?:you|sporta|you guys|this shop|your shop|your store|this ai|it here)|i am (?:happy|impressed)|wow'
        . '|(?:انت |انتي |والله |انا |يا )*(?:احبك|احبج|احبكم|احب سبورتا|كفو|كفو عليك|شاطر|شاطره|رائع|رايع|رايعه|روعه|عجيب|عجيبه|ذكي|ذكيه|فنان|اسطوره|قمه|عاشت ايدك|عاشت ايدكم|صح لسانك|بطل|مبدع|خوش (?:مساعد|رد|جواب|خدمه|شغل|بوت)|بيض الله وجهك|ما شاء الله|ماشاء الله|ماشالله|واو)(?: (?:عليك|والله|انت|يا بطل))*')) {
        return $answer('kind', $L('تسلم، هذا من ذوقك. أقدر أساعدك في شي ثاني؟', 'Thank you, that is kind. Can I help with anything else?'));
    }
    if ($is('i am (?:good|fine|ok|okay|great|well|very well|doing (?:good|well|great)|all good)(?: (?:thanks|thank you))?(?: (?:and you|how are you|what about you))?|(?:and|what about|how about) you|(?:انا )?(?:بخير|الحمد لله|الحمدلله|بخير الحمد لله|بخير والحمد لله|تمام الحمد لله|زين الحمد لله)(?: (?:وانت|وانتي|وانتو))?|وانت|وانتي|وانت شلونك|انت شلونك')) {
        return $answer('fine', (preg_match('/you$|وانت|شلونك/u', $w) === 1 ? $L('بخير، تسلم. ', 'I am well, thank you. ') : $L('الحمد لله. ', 'Glad to hear it. ')) . $help, $start);
    }
    if ($is('(?:i am |i feel )?(?:so |very |really )?bored|(?:انا )?(?:ملان|ملانه|طفشان|طفشانه|زهقان|زهقانه|ضايق خلقي|ملل)')) {
        return $answer('bored', $L('نغيّر الجو؟ أقدر أعرض لك الجديد، أو شي للجيم.', 'Let us change that. I can show you what is new, or something for the gym.'), [$L('ورني الجديد', 'Show me what is new'), $L('شي للجيم', 'Something for the gym')]);
    }
    if ($is('i (?:am|feel) (?:(?:so|very|really|a bit|feeling|a little) )*(?:sad|tired|sick|ill|unwell|stressed|down|exhausted|not well|not feeling well|depressed|not ok|not okay|not good)|(?:انا )?(?:تعبان|تعبانه|مريض|مريضه|زعلان|زعلانه|حزين|حزينه|متضايق|متضايقه|مكتيب|مكتيبه|مو بخير|مو زين)(?: (?:وايد|مره|اليوم|شوي))?')) {
        return $answer('feelings', $L('سلامتك، ما تشوف شر. وأنا هني إذا احتجت أي شي.', 'I am sorry to hear that. I hope it gets better soon, and I am here if you need anything.'));
    }
    if ($is('(?:hey )?(?:happy birthday|happy bday)(?: to (?:me|you))?|(?:today is|it is) my (?:birthday|bday)(?: today)?|my (?:birthday|bday) is today|(?:اليوم )?عيد ميلادي(?: اليوم)?|عيد ميلاد سعيد|كل عام وانا بخير')) {
        $gift = preg_match('/my b|ميلادي/u', $w) === 1 && function_exists('assistant_faq_answer') ? assistant_faq_answer($db, $cfg, 'birthday_gift', $ar, $message) : null;
        return $answer('birthday', $L('كل عام وأنت بخير. ', 'Happy birthday. ') . ($gift !== null ? $gift[0] : $help), [$L('ورني الجديد', 'Show me what is new'), $L('شي للجيم', 'Something for the gym')]);
    }
    if ($is('good night|goodnight|gn|sweet dreams|تصبح علي خير|تصبحون علي خير|تصبحين علي خير')) return $answer('night', $L('وأنت من أهل الخير.', 'Good night.'), [], ['intent' => 'thanks']);

    // ---------------------------------------------------------------- "English, please"
    if (preg_match('/^(?:(?:can|could|do|will) you )?(?:please )?(?:(?:speak|talk|write|reply|answer|respond|chat|switch|change|say it|continue)(?: to me| with me)?(?: to| in)? )?(?:in )?(arabic|english)$/u', $w, $m) === 1
        || preg_match('/^i (?:want|prefer|speak|need|only speak|understand)(?: it)?(?: in)?(?: only)? (arabic|english)(?: only)?$/u', $w, $m) === 1
        || preg_match('/^(?:(?:ممكن|تقدر|تعرف|ابي|ابيك) )?(?:(?:تكلم|تتكلم|تكلمني|كلمني|تحجي|احجي|تحچي|احچي|رد|ترد|جاوب|جاوبني|تجاوبني|اكتب|اكتبلي|تكتب|حول|غير|قول لي عن)(?: لي| علي| معاي)? )?(?:الي |ل)?(?:ب)?(?:ال)?(عربي|عربيه|انجليزي|انقليزي|انجليزيه|انقلش)$/u', $w, $m) === 1) {
        $to = in_array($m[1], ['arabic', 'عربي', 'عربيه'], true) ? 'ar' : 'en';
        return $answer('language', $to === 'ar' ? 'أكيد، أجاوبك بالعربي. كيف أقدر أساعدك؟' : 'Of course, I will answer in English. How can I help?', assistant_manners_starts($to === 'ar'), ['lang' => $to]);
    }
    if (preg_match('/^i (?:do not|can not) (?:speak|understand|read|know|write)(?: any)? (arabic|english)$/u', $w, $m) === 1 || preg_match('/^(?:انا )?ما (?:اعرف|افهم|اتكلم|اقرا) (?:ال)?(عربي|انجليزي|انقليزي|انقلش)$/u', $w, $m) === 1) {
        $to = in_array($m[1], ['arabic', 'عربي'], true) ? 'en' : 'ar';
        return $answer('language', $to === 'ar' ? 'ولا يهمك، أجاوبك بالعربي. كيف أقدر أساعدك؟' : 'No problem, I will answer in English. How can I help?', assistant_manners_starts($to === 'ar'), ['lang' => $to]);
    }

    // ---------------------------------------------------------------- nothing that can be read
    if (!assistant_is_ack(assistant_normalise($message)) && (($w === '' && preg_match('/[\p{L}\p{N}\p{So}]/u', $message) !== 1) || $is('test|testing|test test|1 2 3|123|1234|تجربه|تيست|abc|\d{1,7}|(?![sml]$)\p{L}') || assistant_manners_mash($w))) {
        return $answer('lost', $L('ما فهمت هذي. شنو تدوّر: ' . $needs . '؟', 'I did not catch that. What are you looking for: ' . $needs . '?'), $start, ['miss' => true]);
    }
    return null;
}

/** Pieces found by who they are for and nothing else: what comes next is what they are for. */
function assistant_manners_only_who(string $looking): bool
{
    $q = assistant_query($looking);
    return $q['gender'] && !$q['type'] && !$q['colour'] && $q['size'] === null && $q['max'] === null && $q['min'] === null
        && (!function_exists('assistant_know_need') || assistant_know_need(assistant_normalise($looking)) === null);
}

/** The questions offered after a hello. */
function assistant_manners_starts(bool $ar): array
{
    return $ar ? ['شي للجيم', 'ورني الجديد', 'وين طلبي؟'] : ['Something for the gym', 'Show me what is new', 'Where is my order?'];
}

/** The last subject again in three short lines, from the owner's settings. */
function assistant_manners_short(PDO $db, array $cfg, string $topic, bool $ar): array
{
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $f = assistant_faq_facts($db, $cfg, 'manners');
    if ($topic === 'delivery') {
        $s = assistant_faq_shipping($f, $ar);
        $free = $s['free'] > 0 && $s['max'] > 0 ? $L('، ومجانًا من ' . assistant_faq_kwd($s['free'], $ar) . ' د.ك', ', free from ' . assistant_faq_kwd($s['free'], $ar) . ' KWD') : '';
        return [
            $s['max'] === 0 ? $L('الرسوم: مجانًا', 'Fee: free') : $L('الرسوم: ', 'Fee: ') . $s['fee'] . $free,
            $L('المدة: ', 'Time: ') . $s['when'],
            $s['closed'] ? $L('المناطق: كل الكويت ما عدا ' . implode(' و', $s['closed']) . ' حاليًا', 'Areas: all of Kuwait except ' . implode(' and ', $s['closed']) . ' for now') : $L('المناطق: كل الكويت', 'Areas: all of Kuwait'),
        ];
    }
    if ($topic === 'returns') {
        $what = $f['ret'] && $f['exch'] ? $L('إرجاع أو استبدال مجانًا', 'A free return or exchange') : ($f['ret'] ? $L('إرجاع مجانًا', 'A free return') : $L('استبدال مجانًا', 'A free exchange'));
        return [
            $what . $L(' خلال ', ' within ') . assistant_faq_days($f['days'], $ar) . $L(' من الاستلام', ' of delivery'),
            $L('القطعة غير ملبوسة وبطاقاتها عليها', 'The piece is unworn, with its tags'),
            $L('ابدأ من صفحة الإرجاع برقم الطلب ورقم الهاتف', 'Start on the Returns page with your order number and phone number'),
        ];
    }
    $out = [];
    foreach ((array) ($f['checkout']['methods'] ?? []) as $m) {
        if ($m === 'knet') $out[] = $L('كي نت: ببطاقتك في صفحة البنك قبل تأكيد الطلب', 'KNET: with your card, on the bank\'s page before the order is confirmed');
        if ($m === 'cod') $out[] = $L('نقدًا: للمندوب لما يوصلك الطلب', 'Cash: to the courier when the order arrives');
        if ($m === 'tpay') $out[] = $L('تي-باي: إلكترونيًا قبل تأكيد الطلب', 'T-Pay: online, before the order is confirmed');
    }
    return $out ?: [assistant_payment_line($f['checkout'], $ar, (string) ($cfg['shop_phone'] ?? '+965 22091914'))];
}

/**
 * "I'll take it", said of the pieces that stand under this sentence. $ask 'take', 'size' ("do you have it in M?"), 'which' ("which
 * one is better?"), or 'how' for someone who asks what the pieces are. The size is answered from the card itself: in stock, not, or one size.
 */
function assistant_manners_take(string $ask, array $items, ?string $size, bool $ar): string
{
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $z = fn (string $s): string => ($ar ? "\u{200E}" : '') . $s;
    assistant_manners_last($ask);
    if ($ask === 'how') {
        return count($items) === 1
            ? $L('هذي قطعة تقدر تشتريها: اختر مقاسها بالأسفل وأضفها إلى طلبك، أو اسألني عن خامتها ومقاساتها.', 'This is a piece you can buy: choose its size below and add it to your order, or ask me about its fabric and sizes.')
            : $L('هذي قطع تقدر تشتريها: اختر مقاس القطعة بالأسفل وأضفها إلى طلبك، أو اسألني عن وحدة منها، مثل «الثانية».', 'These are pieces you can buy: choose a size below and add the piece to your order, or ask me about one of them, for example “the second one”.');
    }
    if ($ask === 'which') {
        // The site shows no reviews and no sales figures, so nothing is called the best: the lowest price and the most sizes are facts.
        $buy = array_values(array_filter($items, fn (array $p): bool => ($p['buyable'] ?? true) !== false && !empty($p['in_stock']))) ?: $items;
        if (count($buy) < 2) return assistant_manners_take('take', $buy, null, $ar);
        $price = fn (array $p): int => (int) round((float) $p['price_kwd'] * 1000);
        $count = fn (array $p): int => count((array) ($p['sizes'] ?? []));
        $low = array_values(array_filter($buy, fn (array $p): bool => $price($p) === min(array_map($price, $buy))));
        $most = array_values(array_filter($buy, fn (array $p): bool => $count($p) === max(array_map($count, $buy))));
        $names = fn (array $ps): string => implode($L(' و', ' and '), array_column($ps, 'name'));
        $kwd = assistant_faq_kwd($price($low[0]), $ar) . ($ar ? ' د.ك' : ' KWD');
        $lines = [];
        if (count($low) === count($buy)) $lines[] = $L('سعرها واحد: ', 'They cost the same: ') . $kwd;
        elseif (count($low) <= 2) $lines[] = $L('الأقل سعرًا: ', 'Lowest price: ') . $names($low) . $L('، ', ', ') . $kwd;
        else $lines[] = $L('أقل سعر فيها: ', 'The lowest price among them: ') . $kwd;
        if (count($most) <= 2 && count($most) < count($buy)) $lines[] = $L('الأكثر مقاسات: ', 'Most sizes in stock: ') . $names($most) . ' (' . $z(implode(', ', (array) $most[0]['sizes'])) . ')';
        return $L('ما أقدر أقول إن وحدة أحسن، بس هذا الفرق:', 'I cannot call one better, but here is how they differ:') . "\n• " . implode("\n• ", $lines) . "\n" . $L('قل لي لأي شي تبيها، وأقرّب لك الاختيار.', 'Tell me what it will be worn for and I will narrow it down.');
    }
    if (count($items) > 1) return $L('أي وحدة تبي؟ اختر مقاسها بالأسفل وأضفها إلى طلبك، أو قل لي «الثانية».', 'Which one would you like? Choose its size below and add it to your order, or tell me “the second one”.');
    $p = $items[0];
    $sizes = array_values(array_filter((array) ($p['sizes'] ?? []), 'is_string'));
    $good = $ask === 'size' ? $L('نعم', 'Yes') : $L('اختيار حلو', 'Good choice');
    if (($p['buyable'] ?? true) === false || empty($p['in_stock'])) return $L('للأسف، هذي القطعة نفدت الحين.', 'Sorry, this piece is sold out right now.');
    if (empty($p['has_sizes']) || !$sizes || $sizes === ['ONE']) {
        return $ask === 'size' ? $L('هذي القطعة مقاس واحد. أضفها إلى طلبك بالأسفل.', 'This piece comes in one size. Add it to your order below.')
            : $L('اختيار حلو. هي مقاس واحد، أضفها إلى طلبك بالأسفل.', 'Good choice. It comes in one size: add it to your order below.');
    }
    if ($size !== null && !in_array($size, $sizes, true)) {
        return $L('مقاس ' . $z($size) . ' غير متوفر من هذي القطعة. المتوفر: ' . $z(implode(', ', $sizes)) . '.', 'Size ' . $size . ' is not in stock for this piece. In stock: ' . implode(', ', $sizes) . '.');
    }
    if ($size !== null) return $good . $L(($ask === 'size' ? '، مقاس ' : '، ومقاس ') . $z($size) . ' متوفر. اختره بالأسفل وأضفها إلى طلبك.', $ask === 'size' ? ', size ' . $size . ' is in stock. Choose it below and add the piece to your order.' : ', and size ' . $size . ' is in stock. Choose it below and add the piece to your order.');
    return $L('اختيار حلو. اختر مقاسها بالأسفل وأضفها إلى طلبك.', 'Good choice. Choose its size below and add it to your order.');
}

// ------------------------------------------------------------------ the last word on every answer

/**
 * An answer as it leaves: the greeting returned in front of it, no second introduction, and a person when two in a row were
 * missed. $note is the note that came with the question; ['answer', 'missed' => misses in a row now].
 */
function assistant_manners_finish(array $cfg, array $out, string $message, array $note, bool $ar, string $before = ''): array
{
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $was = (string) $out['reply'];
    $miss = !empty($out['miss']);
    unset($out['miss']);
    $missed = $miss ? $note['m'] + 1 : 0;

    if ($missed >= 2) {
        // THE SECOND MISS IN A ROW IS A PERSON'S JOB. The same "I could not find anything" twice is a machine that does not listen.
        $phone = ($ar ? "\u{200E}" : '') . (string) ($cfg['shop_phone'] ?? '+965 22091914');
        assistant_manners_last('person');
        $out['reply'] = $L('آسف، ما قدرت أفهم اللي تحتاجه. راسلنا على واتساب ' . $phone . ' ويساعدك شخص من فريقنا، أو اسألني عن قطعة أو طلبك أو التوصيل أو الإرجاع.',
                           'Sorry, I am not getting what you need. WhatsApp us on ' . $phone . ' and someone on our team will help you, or ask me about a piece, your order, delivery or a return.');
        $out['next'] = [$L('شي للجيم', 'Something for the gym'), $L('وين طلبي؟', 'Where is my order?'), $L('كم رسوم التوصيل؟', 'How much is delivery?')];
        $out['data'] = null;
        $out['intent'] = 'contact';
    } elseif (($out['intent'] ?? '') === 'greeting') {
        $welcome = (string) assistant_canned($cfg, 'greeting', $ar);
        $own = trim((string) ($cfg[$ar ? 'assistant_welcome_ar' : 'assistant_welcome_en'] ?? '')) !== '';
        // The website and the app already show a welcome when the chat opens (note g = 1), so "hi" there is not answered with a
        // second one, unless the owner wrote it. After an answer (g = 2) nobody is introduced again.
        $short = $note['g'] >= 2 || ($note['g'] === 1 && !$own);
        $at = strpos($was, $welcome);
        if ($at !== false) {
            $t = assistant_normalise($message);
            $hello = $before !== '' ? $before : assistant_manners_hello($message, $ar)['say'];
            $well = trim(substr($was, 0, $at));                                          // "I am well, thank you."
            $ask = $well === '' && assistant_is_presence($t);
            $open = '';
            if ($hello === '' && $well === '' && $short) {
                $open = $L('يا هلا.', 'Hi.');
                if ($ask && assistant_has($t, ['question', 'inquiry', 'enquiry', 'query', 'سوال', 'استفسار', 'اسال', 'استفسر'])) $open = $L('أكيد، تفضل.', 'Of course, go ahead.');
                elseif ($ask && assistant_has($t, ['help', 'مساعده', 'ساعدني'])) $open = $L('أكيد.', 'Of course.');
                elseif ($ask || assistant_has($t, ['you there', 'anyone there', 'anybody there', 'someone there'])) $open = $L('نعم، أنا هني.', 'Yes, I am here.');
            }
            $tail = !$short ? $welcome : ($open === $L('أكيد، تفضل.', 'Of course, go ahead.') ? '' : $L('كيف أقدر أساعدك؟', 'How can I help?'));
            $out['reply'] = trim(implode(' ', array_filter([$hello, $well, $open, $tail], fn (string $s): bool => $s !== '')));
            $out['next'] = assistant_manners_starts($ar);
            assistant_manners_last('hello');
        }
    } else {
        // «السلام عليكم، وين طلبي؟»: the greeting is returned first. Not to a goodbye or a thank-you, which has its own.
        $hello = $before !== '' ? $before : (($out['intent'] ?? '') !== 'thanks' && empty($out['off']) ? assistant_manners_hello($message, $ar)['say'] : '');
        if ($hello !== '' && !str_starts_with($was, $hello)) $out['reply'] = $hello . ' ' . $was;
    }
    if ($out['reply'] !== $was) unset($out['speak']);      // the signature is for the sentence as it was
    return ['answer' => $out, 'missed' => min(9, $missed)];
}
