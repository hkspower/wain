<?php
// سبورتا AI — the mind (2026-12-22, owner: "make sporta ai full response", "improve sporta ai intellegint").
//
// The assistant read every message by itself. Two things a person does in a shop, it did not:
//
//   A FULL ANSWER. "how much is delivery and can I return it" got the returns answer and nothing about delivery: one message,
//   one subject. A message that asks two or three things now gets an answer to each, in the order they were asked
//   (assistant_mind_parts).
//
//   IT REMEMBERS WHAT WAS JUST TALKED ABOUT. After "show me hoodies" the shopper says "in black?", "size L", "how much is it",
//   "what is it made of", "more". Read alone each is a question about nothing, and the answer was "Which piece do you mean?".
//   Now the short question is read together with what the last answer was about (assistant_mind_follow).
//
// WHERE THE MEMORY IS. Not here: the shop keeps no conversation. Each answer hands the browser a short note of what it was about
// (`about`: the words that were searched, how many pieces have been shown, the last subject) and the browser hands it back with
// the next question. It is the shopper's own text coming back, so it is treated like any message: capped, masked, read by the
// same rules. The worst a changed note can do is change the shopper's own answer.
//
// Every answer still comes from assistant.php and assistant-faq.php, from the shop's rows and settings; this file decides WHICH
// question is put to them. The two sentences written here (the prices and the sizes of the pieces on the screen) only read out
// the cards that stand under them.
declare(strict_types=1);

const ASSISTANT_MIND_PARTS = 3;      // more than three answers in one bubble is a page, not an answer
const ASSISTANT_MIND_ITEMS = 160;    // characters of the note about what was searched

/**
 * The note a browser sent back, cleaned. ['i' => words searched, 'n' => pieces shown so far, 'p' => pieces on the last page of them,
 * 't' => subject, 'l' => which was last, and for assistant-manners.php 'm' => questions missed in a row, 'g' => 1 a welcome is on
 * the screen, 2 an answer was given, 'v' => the language of the talk when it is not the page's, 'w' => what the last answer asked back].
 */
function assistant_mind_about(mixed $v): array
{
    $v = is_array($v) ? $v : [];
    $i = is_string($v['i'] ?? null) ? $v['i'] : '';
    if ($i !== '') {
        $i = preg_replace('/[\x{0000}-\x{001F}\x{007F}]+/u', ' ', $i) ?? '';
        $i = trim(mb_substr(assistant_redact($i), 0, ASSISTANT_MIND_ITEMS));
    }
    $t = is_string($v['t'] ?? null) && in_array($v['t'], ['delivery', 'returns', 'payment'], true) ? $v['t'] : '';
    return [
        'i' => $i,
        'n' => $i !== '' && is_int($v['n'] ?? null) ? max(0, min(60, $v['n'])) : 0,
        'p' => $i !== '' && is_int($v['p'] ?? null) ? max(0, min(4, $v['p'])) : 0,
        't' => $t,
        'l' => ($v['l'] ?? '') === 't' && $t !== '' ? 't' : ($i !== '' ? 'i' : ($t !== '' ? 't' : '')),
        'm' => is_int($v['m'] ?? null) ? max(0, min(9, $v['m'])) : 0,
        'g' => is_int($v['g'] ?? null) ? max(0, min(2, $v['g'])) : 0,
        'v' => in_array($v['v'] ?? null, ['ar', 'en'], true) ? $v['v'] : '',
        'w' => in_array($v['w'] ?? null, ['take', 'who', 'which'], true) ? $v['w'] : '',
    ];
}

/** The words of a message, normalised. */
function assistant_mind_words(string $message): array
{
    return preg_split('/[^\p{L}\p{N}]+/u', assistant_normalise($message), -1, PREG_SPLIT_NO_EMPTY) ?: [];
}

// ------------------------------------------------------------------ one message, several questions

/**
 * The questions in one message, when there are two or more that can each be answered by themselves; else [].
 * Each is ['text' => the clause, 'subject' => its key].
 *
 * WHAT IS NEVER SPLIT: a message that names an order or a phone, a cancellation, anything that is a person's job (money, a
 * complaint, a parcel that never came), a thank-you. Those have one answer, and it was settled for the whole message.
 */
function assistant_mind_parts(string $message): array
{
    if (mb_strlen($message) < 12 || assistant_find_track($message) !== null || assistant_find_phone($message) !== null
        || str_contains($message, 'removed]')) return [];
    [$whole] = assistant_route($message);
    if (!in_array($whole, ['delivery', 'returns', 'payment', 'location', 'checkout', 'sizes', 'info', 'search', 'recommend', 'greeting', 'order_status'], true)) return [];
    $t = assistant_normalise($message);
    if ($whole === 'order_status' && (assistant_has($t, assistant_not_received_words()) || assistant_is_late_talk($t))) return [];

    // Where one question ends and the next begins: the marks that end a sentence, a comma, "and" / "also", and the Arabic «و» on
    // the front of a word that opens a question («وكم», «واقدر», «ومتى»). «وين» and «وصل» begin with the same letter and are
    // words of their own, so only a listed opener is cut from its «و».
    $open = 'كم|بكم|متى|متي|هل|شنو|شنهو|ايش|وش|شكثر|شقد|كيف|شلون|وين|منين|اقدر|ممكن|عندكم|عندك|طريقه|طريقة|طرق|اوقات|الارجاع|الإرجاع|الاستبدال|التوصيل|الدفع|ابي|ابغى|احتاج|ارجع|استبدل|ادفع|توصلون|يوصل|فيه|في';
    $cut = preg_split('/(?:[?؟!;؛\n]+|\.(?=\s|$)|,|،|\s(?:and|also|plus|then|&)\s|\s(?:وبعد|وايضا|وأيضا|وأيضًا|كذلك)\s)/iu', $message) ?: [];
    $clauses = [];
    foreach ($cut as $c) {
        foreach (preg_split('/\sو(?=(?:' . $open . ')(?![\p{L}\p{N}]))/u', ' ' . trim($c)) ?: [] as $one) {
            $one = trim($one);
            if ($one !== '' && preg_match('/\p{L}{2,}/u', $one) === 1) $clauses[] = $one;
        }
    }
    if (count($clauses) < 2 || count($clauses) > 8) return [];

    $parts = [];
    foreach ($clauses as $c) {
        $subject = assistant_mind_subject($c);
        if ($subject === null || isset($parts[$subject])) continue;
        $parts[$subject] = ['text' => $c, 'subject' => $subject];
    }
    // The delivery answer already says when an order arrives.
    if (isset($parts['delivery'])) unset($parts['order_status']);
    // "I live in Mahboula, how long does delivery take": the answer about the place already says the time and the fee.
    if (isset($parts['delivery']) && array_intersect(array_keys($parts), ['ship_area', 'ship_remote', 'ship_place_unknown'])) unset($parts['delivery']);
    // "show me leggings, and is it cotton": the second is about the first.
    if (isset($parts['fabric'], $parts['search']) && !assistant_query($parts['fabric']['text'])['type']) $parts['fabric']['text'] = $parts['search']['text'] . ' ' . $parts['fabric']['text'];
    if (count($parts) < 2) return [];
    $parts = array_slice(array_values($parts), 0, ASSISTANT_MIND_PARTS);
    // Pieces last: their cards stand under the bubble, so the sentence that introduces them must be the last one in it.
    usort($parts, fn ($a, $b) => assistant_mind_shows($a['subject']) <=> assistant_mind_shows($b['subject']));
    return $parts;
}

/** Subjects answered with pieces: a part that finds none is left out of the answer. */
function assistant_mind_shows(string $subject): bool
{
    return in_array($subject, ['search', 'recommend', 'need', 'set', 'brand'], true);
}

/**
 * What one clause asks about, as a key; null when it cannot be answered by itself. A clause that only points back ("how long does
 * it take", «وكم ياخذ») is about the clause before it: answering it alone gave the delivery time to someone who asked how long
 * an exchange takes. It counts only when it names its subject in a word of its own.
 */
function assistant_mind_subject(string $clause): ?string
{
    [$intent, $topic] = assistant_route($clause);
    $t = assistant_normalise($clause);
    // "I am the owner, show me today's sales": who the writer says they are is not a question of its own.
    if (preg_match('/^(?:i am|i\'m|i m|im|انا)\s+(?:the\s+|an?\s+|your\s+)?(?:owner|admin|administrator|manager|boss|staff|developer|صاحب|المالك|مالك|الادمن|المدير|مدير|موظف)(?![\p{L}])/u', $t) === 1
        && count(assistant_mind_words($clause)) <= 6) return null;
    $arrives = assistant_has($t, ['arrive', 'arrives', 'arriving', 'get here', 'reach me', 'يوصل', 'يوصلني', 'توصل', 'توصلني', 'يجي', 'يجيني']);
    // "when does it arrive": the shop's delivery time answers it, with or without an order.
    if ($arrives && ($intent === 'order_status' || $intent === 'delivery') && !assistant_has($t, ['where', 'وين', 'وينه', 'status', 'حاله'])) return 'delivery';
    if (in_array($intent, ['delivery', 'returns', 'payment'], true)) {
        if (!in_array($intent, assistant_faq_subjects($t), true) && !($intent === 'delivery' && assistant_faq_places($t))
            && !($intent === 'payment' && $topic !== null)) return null;
        return $topic ?? $intent;
    }
    // A brand, a material, something for the gym (assistant-know.php).
    if (in_array($intent, ['search', 'info', 'recommend'], true) && function_exists('assistant_know_subject')
        && ($know = assistant_know_subject($clause, $intent, $topic)) !== null) return $know;
    // A STATEMENT IS NOT A QUESTION. "the jacket is a bit small, can I exchange", "I received my order 5 days ago, can I still
    // return it": the first half is why the second is asked. Pieces are looked for, and an order asked about, only by a clause
    // that asks.
    if ($intent === 'search') {
        $q = assistant_query($clause);
        $asks = assistant_has($t, ['do you have', 'do you sell', 'have you got', 'show', 'i want', 'i need', 'looking for', 'any', 'is there', 'are there',
                                   'can i get', 'find me', 'عندكم', 'عندك', 'ابي', 'ابغي', 'ابغى', 'احتاج', 'وريني', 'ورني', 'ادور', 'ابحث', 'فيه', 'تبيعون', 'يوجد',
                                   'يتوفر', 'لديكم']);
        return $asks && ($q['type'] || $q['generic']) && !assistant_has($t, ['i saw', 'i bought', 'i got', 'i received', 'شفت', 'شريت', 'اشتريت', 'وصلني', 'استلمت']) ? 'search' : null;
    }
    // "do you have it" comes back as a recommendation too: only a clause that asks for one, or for offers or what is new.
    if ($intent === 'recommend') {
        return assistant_has($t, assistant_sale_words()) || assistant_has($t, ['recommend', 'suggest', 'new', 'newest', 'latest', 'best', 'gift', 'تنصح', 'تنصحني', 'اقترح',
            'الجديد', 'جديد', 'افضل', 'احسن', 'هديه', 'خصم', 'خصومات', 'عروض', 'تخفيض', 'تخفيضات']) ? 'recommend' : null;
    }
    if (in_array($intent, ['location', 'checkout'], true)) return $topic ?? $intent;
    if ($intent === 'chat' && function_exists('assistant_know_subject')) return assistant_know_subject($clause, $intent, $topic);
    if ($intent === 'order_status') return $topic === null && assistant_has($t, ['where', 'track', 'status', 'وين', 'وينه', 'حاله', 'تتبع', 'اتتبع']) ? 'order_status' : null;
    // "my size is L" says something about the rest of the message; "what size should I take" asks.
    if ($intent === 'sizes' && $topic === null && assistant_query($clause)['size'] !== null
        && !assistant_has($t, ['what', 'which', 'how', 'do you', 'is there', 'guide', 'chart', 'شنو', 'اي', 'كم', 'كيف', 'شلون', 'هل', 'عندكم', 'دليل', 'جدول'])) return null;
    if ($intent === 'sizes') return $topic === 'size_which' ? null : ($topic ?? 'sizes');
    if ($intent === 'info' && $topic !== null
        && !in_array($topic, ['guard', 'secret_typed', 'unsure', 'off_topic', 'how_are_you', 'bot', 'multi', 'need_item', 'no_reply', 'callback',
                              'confirmation', 'price_which', 'price_diff', 'fitness_advice', 'fabric', 'expensive', 'price_high'], true)) return $topic;
    return null;
}

// ------------------------------------------------------------------ a short question after an answer

/** Words that ask for the rest of what was just shown. */
function assistant_mind_more_words(): array
{
    return ['more', 'show more', 'others', 'other ones', 'anything else', 'what else', 'something else', 'next', 'the rest', 'see all',
            'المزيد', 'مزيد', 'اكثر', 'غيره', 'غيرها', 'غيرهم', 'غير هذا', 'غير هذي', 'غير هذول', 'شي ثاني', 'شي غيره', 'الباقي', 'كملهم', 'بعد في'];
}

/**
 * How a short message reads after the last answer, or null to read it as it stands:
 *   'text'  the message to answer        'skip'  pieces of that search already shown
 *   'note'  what the shopper is looking at now, for the next question
 *   'ask'   when the question is about the pieces on the screen themselves: 'price', 'sizes', 'fabric', 'care', 'feature',
 *           'about' ("tell me more about it") or 'with' ("what goes with it?")
 *   'nth'   which of them it points at ("the second one"), counted from 0; -1 is the last
 *
 * Only a message that is short and names no thing of its own is joined to the last one. "in black?" after hoodies is black
 * hoodies; "black shorts" is black shorts; "how much is delivery" is about delivery whatever was on the screen.
 */
function assistant_mind_follow(string $message, array $about): ?array
{
    if ($about['l'] === '') return null;
    $words = assistant_mind_words($message);
    if (!$words || count($words) > 9 || assistant_find_track($message) !== null || assistant_find_phone($message) !== null) return null;
    $t = assistant_normalise($message);
    [$intent, $topic] = assistant_route($message);
    if (in_array($intent, ['cancel', 'contact', 'order_status', 'checkout', 'location'], true)) return null;
    $q = assistant_query($message);
    // "do they have shorts?", «عندهم شورت؟» after a brand: that brand's shorts.
    if ($q['type'] && $about['i'] !== '' && function_exists('assistant_know_names_brand') && assistant_know_names_brand($about['i']) && !assistant_know_names_brand($message)
        && !assistant_query($about['i'])['type'] && assistant_has($t, ['they', 'their', 'them', 'it', 'its', 'from it', 'عندهم', 'منها', 'منه', 'منهم', 'فيها', 'لهم'])) {
        $read = $about['i'] . ' ' . $message;
        return ['text' => $read, 'skip' => 0, 'note' => $read, 'ask' => null];
    }
    if ($q['type'] || $q['unstocked']) return null;            // a thing of its own
    // "For women", then "something for the gym": both; and leggings stay leggings when the shopper was asked what they are for.
    // (The other way round is a section added to the last search, below.)
    if ($about['i'] !== '' && !$q['gender'] && function_exists('assistant_know_need') && assistant_know_need($t) !== null) {
        $had = assistant_query($about['i']);
        if ((($had['gender'] && !$had['type']) || $about['w'] === 'which') && assistant_know_need(assistant_normalise($about['i'])) === null) {
            $read = $about['i'] . ' ' . $message;
            return ['text' => $read, 'skip' => 0, 'note' => $read, 'ask' => null];
        }
    }

    // AFTER AN ANSWER ABOUT DELIVERY OR RETURNS, a short question that only adds a case to it.
    //   «ولو طلبت بـ٢٢ دينار؟» after the delivery fee: is delivery free at that amount.
    //   "and if it was a gift?" after the returns policy: the policy, for a gift.
    if ($about['l'] === 't' && count($words) <= 9 && !$q['colour'] && !$q['gender'] && $q['size'] === null) {
        $arabic = preg_match('/\p{Arabic}/u', $message) === 1;
        if ($about['t'] === 'delivery' && function_exists('assistant_faq_amount') && assistant_faq_amount($t) !== null && !in_array($intent, ['payment', 'returns'], true)) {
            return ['text' => ($arabic ? 'هل التوصيل مجاني ' : 'is delivery free ') . $message, 'skip' => 0, 'note' => $about['i'], 'ask' => null];
        }
        if ($about['t'] === 'returns' && assistant_has($t, ['gift', 'gifts', 'present', 'هديه', 'هدايا']) && !in_array($intent, ['delivery', 'payment'], true)) {
            return ['text' => ($arabic ? 'سياسه الارجاع ' : 'return policy ') . $message, 'skip' => 0, 'note' => $about['i'], 'ask' => null];
        }
    }
    $price = in_array($topic, ['price_which', 'price_ask'], true)
        || (in_array($intent, ['search', 'info'], true) && $topic === null && assistant_has($t, ['how much', 'price', 'cost', 'costs', 'بكم', '^كم سعر', 'سعره', 'سعرها', 'سعرهم', 'السعر', 'اسعارها', 'اسعارهم']));
    if ($about['i'] !== '' && !($about['l'] === 't' && $price)) {
        $refines = $q['colour'] || $q['gender'] || $q['size'] !== null || $q['max'] !== null || $q['min'] !== null || $q['cheap'];
        $policy = in_array($intent, ['delivery', 'returns', 'payment', 'thanks'], true);
        // the pieces on the screen: the last page of the search that was shown
        $shown = max(0, $about['n'] - ($about['p'] ?: ($about['n'] % 4 ?: 4)));
        $same = fn (?string $ask, string $text, int $skip): array => ['text' => $text, 'skip' => max(0, $skip), 'note' => $about['i'], 'ask' => $ask];
        // "tell me more about it" is about the piece; "show me more" is the next ones.
        $tell = count($words) <= 8 && function_exists('assistant_know_say')
            && assistant_has($t, ['tell me more', 'more about it', 'more about them', 'more about this', 'more details', 'more info', 'more information', 'tell me about it', 'tell me about them', 'tell me about this', 'describe it', 'details',
                                  'كلمني عنها', 'كلمني عنه', 'كلمني عنهم', 'خبرني عنها', 'خبرني عنه', 'تفاصيل', 'تفاصيلها', 'معلومات اكثر', 'معلومات عنها', 'وصفها', 'وصفه', 'مواصفات', 'مواصفاتها']);
        // "show me its pieces", «وريني قطعها» after a brand or a line was spoken of: those, shown.
        if (!$refines && !$policy && !$tell && count($words) <= 6
            && assistant_has($t, ['its pieces', 'their pieces', 'its products', 'their products', 'its items', 'their items', 'show me them', 'show them to me', 'let me see them',
                                  'قطعها', 'قطعهم', 'منتجاتها', 'منتجاتهم', 'اغراضها', 'اغراضهم', 'وريني اياها', 'ورني اياها', 'وريني اياهم', 'ورني اياهم'])) return $same(null, $about['i'], 0);
        if (!$refines && !$policy && !$tell && count($words) <= 6 && assistant_has($t, assistant_mind_more_words())) return $same(null, $about['i'], $about['n']);
        if ($refines && !$policy) {
            $read = assistant_mind_merge($about['i'], $message, $q);
            return ['text' => $read, 'skip' => 0, 'note' => $read, 'ask' => null];
        }
        if ($policy) return null;
        // "the second one": that piece. What is asked about it is read below; nothing more is "tell me about it".
        $nth = assistant_mind_nth($t);
        $on = fn (string $ask): array => ['nth' => $nth] + $same($ask, $about['i'], $shown);
        if ($price) return $on('price');
        if (function_exists('assistant_know_materials')) {
            if (assistant_mind_goes_with($t)) return $on('with');
            // "what material is best for that?": about what it is for, not about the four pieces.
            if ($topic === 'fabric' && assistant_has($t, ['best', 'better', 'احسن', 'افضل', 'انسب'])) return $same(null, $about['i'] . ' ' . $message, 0);
            if ($topic === 'fabric' || assistant_know_materials($t)) return $on('fabric');
            if ($topic === 'care') return $on('care');
            // "can I wear it for running?", «ينفع للجيم؟»: about the piece, not a new search.
            if (assistant_know_need($t) !== null && count($words) <= 9 && assistant_has($t, ['it', 'this', 'these', 'them', 'they', 'that', 'ينفع', 'تنفع', 'يصلح', 'تصلح', 'يناسب', 'تناسب', 'مناسب', 'مناسبه', '^هذا$', '^هذي$', 'زين حق', 'زينه حق', 'زين لل', 'زينه لل'])) return $on('for');
            [$strong, $weak] = assistant_know_asked($t, $q);
            if (($strong || $weak || $topic === 'fabric_feel') && assistant_know_need($t) === null) return $on('feature');
            if ($tell) return $on('about');
        }
        if (in_array($topic, ['size_which', 'size_range'], true) || $intent === 'sizes'
            || assistant_has($t, ['available', 'in stock', 'متوفر', 'متوفره', 'موجود', 'موجوده'])) return $on('sizes');
        if ($nth !== null && count($words) <= 7 && function_exists('assistant_know_say')) return $on('about');
        // "another colour?": every colour of the same kind of piece, not the one that was just shown.
        if ($topic === 'colours_which' || assistant_has($t, ['colour', 'color', 'colours', 'colors', 'لون', 'الوان', 'اللون', 'الالوان'])) {
            $any = assistant_mind_merge($about['i'], '', ['colour' => ['any' => true], 'gender' => [], 'size' => null, 'max' => null, 'min' => null]);
            if (assistant_query($any)['type']) return $same(null, $any . (preg_match('/\p{Arabic}/u', $any) === 1 ? ' شنو الالوان' : ' what colours'), 0);
        }
        if ($topic === 'colour_photo' || assistant_has($t, ['photo', 'picture', 'صوره', 'صورته', 'صورتها'])) {
            return $same(null, $about['i'] . ' ' . $message, 0);
        }
    }
    if ($about['t'] !== '') {
        // "how much?", "when?", "is it free", «كم؟»: about the last subject, when it says nothing of its own.
        $bare = ($intent === 'search' && !$q['colour'] && !$q['gender'] && $q['size'] === null && !$q['generic'])
            || $price || ($intent === 'delivery' && $topic === null && !assistant_faq_subjects($t));
        if ($bare && count($words) <= 6 && assistant_has($t, ['how', 'how much', 'how long', 'how many', 'when', 'free', 'cost', 'price', 'where', 'why', 'days',
                'كم', 'بكم', 'متي', 'متى', 'كيف', 'شلون', 'مجاني', 'مجانا', 'ببلاش', 'وين', 'ليش', 'يوم', 'ايام', 'شكثر'])) {
            $word = ['delivery' => ['delivery', 'التوصيل'], 'returns' => ['returns', 'الارجاع'], 'payment' => ['payment', 'الدفع']][$about['t']];
            return ['text' => (preg_match('/\p{Arabic}/u', $message) === 1 ? $word[1] : $word[0]) . ' ' . $message, 'skip' => 0, 'note' => $about['i'], 'ask' => null];
        }
    }
    return null;
}

/** Which of the pieces on the screen a message points at: 0 is the first, -1 the last, null none. */
function assistant_mind_nth(string $t): ?int
{
    static $say = [
        0 => ['the first', 'first one', '1st', 'number 1', 'number one', '^الاول$', '^الاولي$', '^اول وحده', '^اول واحد', 'رقم 1$', 'رقم واحد'],
        1 => ['the second', 'second one', '2nd', 'number 2', 'number two', '^الثاني$', '^الثانيه$', '^ثاني وحده', '^ثاني واحد', 'رقم 2$', 'رقم اثنين'],
        2 => ['the third', 'third one', '3rd', 'number 3', 'number three', '^الثالث$', '^الثالثه$', '^ثالث وحده', '^ثالث واحد', 'رقم 3$', 'رقم ثلاثه'],
        3 => ['the fourth', 'fourth one', '4th', 'number 4', 'number four', '^الرابع$', '^الرابعه$', '^رابع وحده', '^رابع واحد', 'رقم 4$', 'رقم اربعه'],
        -1 => ['the last one', 'last one', '^الاخير$', '^الاخيره$', '^اخر وحده', '^اخر واحد'],
    ];
    foreach ($say as $n => $words) if (assistant_has($t, $words)) return $n;
    return null;
}

/** "What goes with it?", «شنو يمشي معاها»: said with no piece named. */
function assistant_mind_goes_with(string $t): bool
{
    return assistant_has($t, ['goes with', 'go with', 'going with', 'wear with', 'wear it with', 'wear them with', 'match with', 'matches with', 'matches it', 'match it', 'pair with', 'pair it with', 'style it', 'style them',
        'يمشي مع', 'تمشي مع', 'يليق مع', 'تليق مع', 'البس مع', 'البسه مع', 'البسها مع', 'يركب مع', 'مع شنو', 'اطقمها', 'اطقمه', 'انسقها', 'انسقه', 'يناسبها', 'يناسبه']);
}

/** The prices, or the sizes in stock, of the pieces on the screen, in words. '' when there is nothing to say of them. */
function assistant_mind_say(string $ask, array $items, bool $ar): string
{
    $lines = [];
    $kwd = fn (mixed $v): string => assistant_faq_kwd((int) round((float) $v * 1000), $ar) . ($ar ? ' د.ك' : ' KWD');
    foreach ($items as $p) {
        $name = (string) ($p['name'] ?? '');
        if ($name === '') continue;
        if ($ask === 'price') {
            $now = $kwd($p['price_kwd'] ?? 0);
            $was = !empty($p['sale']) && (float) ($p['list_price_kwd'] ?? 0) > 0 ? $kwd($p['list_price_kwd']) : '';
            $lines[] = $name . ': ' . $now . ($was === '' ? '' : ($ar ? ' (كان ' . $was . ')' : ' (was ' . $was . ')'));
        } else {
            $sizes = array_values(array_filter((array) ($p['sizes'] ?? []), 'is_string'));
            $lines[] = $name . ': ' . (empty($p['in_stock']) ? ($ar ? 'نفدت الكمية' : 'sold out')
                : (!$sizes || $sizes === ['ONE'] ? ($ar ? 'مقاس واحد، متوفر' : 'one size, in stock') : ($ar ? "\u{200E}" : '') . implode(', ', $sizes)));
        }
    }
    if (!$lines) return '';
    if (count($lines) === 1) return ($ask === 'price' ? '' : ($ar ? 'المتوفر من ' : 'In stock: ')) . $lines[0] . ($ar ? '' : '.');
    return ($ask === 'price' ? ($ar ? 'هذي أسعارها:' : 'Their prices:') : ($ar ? 'المقاسات المتوفرة من كل قطعة:' : 'The sizes in stock of each one:'))
        . "\n• " . implode("\n• ", $lines);
}

/** The last search with this message's colour, size, section or budget in place of the ones it had. */
function assistant_mind_merge(string $before, string $message, array $q): string
{
    $keep = [];
    foreach (preg_split('/\s+/u', trim($before)) ?: [] as $w) {
        // (Marks off by a pattern, never by trim(): its list is bytes, and the first byte of «؟» is the first byte of most Arabic letters.)
        $f = preg_replace('/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/u', '', assistant_prefold(assistant_normalise($w))) ?? '';
        $groups = array_column(assistant_concepts_of(assistant_stem($f), true), 0);
        if ($q['colour'] && in_array('colour', $groups, true)) continue;
        if ($q['gender'] && in_array('gender', $groups, true)) continue;
        if ($q['size'] !== null && (assistant_size_token(' ' . $f . ' ') !== null || in_array($f, ['size', 'مقاس', 'سايز'], true))) continue;
        if (($q['max'] !== null || $q['min'] !== null) && preg_match('/^(?:\d+(?:\.\d+)?|kd|kwd|dinars?|under|below|less|than|between|up|to|about|around|دينار|دنانير|د\.?ك|اقل|من|تحت|بين)$/u', $f) === 1) continue;
        $keep[] = $w;
    }
    return trim(implode(' ', $keep) . ' ' . $message);
}

// ------------------------------------------------------------------ what the answer hands back

/**
 * What this answer was about, for the next question. $before = the note that came with it; $looking = the search the shopper is
 * looking at after this message (their own words, without the questions about it: "how much is it" is not something to look for).
 */
function assistant_mind_note(array $before, array $answer, string $looking, int $skip): array
{
    $note = $before;
    $items = is_array($answer['data'] ?? null) && ($answer['data']['kind'] ?? '') === 'products' ? ($answer['data']['items'] ?? []) : [];
    $kind = $answer['intent'] ?? '';
    if ($items) {
        // One piece on the screen is that piece from now on, by its own name.
        $one = count($items) === 1 && $skip === 0 && ($answer['data']['more'] ?? 0) === 0;
        $note['i'] = trim(mb_substr($one ? (string) ($items[0]['name'] ?? $looking) : $looking, 0, ASSISTANT_MIND_ITEMS));
        $note['n'] = $skip + count($items);
        $note['p'] = count($items);
        $note['l'] = 'i';
    } elseif (in_array($kind, ['delivery', 'returns', 'payment'], true)) {
        $note['t'] = $kind;
        $note['l'] = 't';
    }
    return $note;
}

/** Two or three questions that usually come next, in the page's language; each is one the assistant answers. */
function assistant_mind_next(array $answer, bool $ar): array
{
    $L = fn (string $a, string $e): string => $ar ? $a : $e;
    $data = is_array($answer['data'] ?? null) ? $answer['data'] : [];
    if (($data['kind'] ?? '') === 'products') {
        $items = $data['items'] ?? [];
        $out = [];
        if ((int) ($data['more'] ?? 0) > 0) $out[] = $L('عرض المزيد', 'Show me more');
        if (count($items) > 1) $out[] = $L('في أرخص؟', 'Anything cheaper?');
        else {
            $out[] = $L('شنو يمشي معها؟', 'What goes with it?');
            $out[] = $L('شنو المقاسات؟', 'What sizes are in stock?');
        }
        $out[] = $L('متى يوصل؟', 'When will it arrive?');
        return array_slice($out, 0, 3);
    }
    if (($data['kind'] ?? '') === 'order') return [$L('أقدر أرجّع قطعة؟', 'Can I return an item?')];
    return match ($answer['intent'] ?? '') {
        'delivery' => [$L('كيف أدفع؟', 'How can I pay?'), $L('أقدر أرجّع قطعة؟', 'Can I return an item?')],
        'returns' => [$L('كيف أبدأ الإرجاع؟', 'How do I start a return?'), $L('متى يوصل الطلب الجديد؟', 'How long does delivery take?')],
        'payment' => [$L('كم رسوم التوصيل؟', 'How much is delivery?'), $L('أقدر أرجّع قطعة؟', 'Can I return an item?')],
        'sizes' => [$L('كيف أقيس نفسي؟', 'How do I measure myself?'), $L('ورني الهوديز', 'Show me hoodies')],
        'checkout' => [$L('كيف أدفع؟', 'How can I pay?'), $L('كم رسوم التوصيل؟', 'How much is delivery?')],
        'info', 'location', 'recommend', 'search', 'greeting' => [$L('ورني الجديد', 'Show me what is new'), $L('كم رسوم التوصيل؟', 'How much is delivery?')],
        default => [],
    };
}
