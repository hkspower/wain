<?php
/*
 * What shoppers thought of Sporta AI's answers. Two counters and the last questions whose answer was marked "not helpful",
 * so the owner can see what it gets wrong. An include: the .htaccess beside it refuses it by name.
 *
 * STORAGE. One row of the existing `settings` table ('assistant_feedback', JSON), so no migration. The row is bounded: at
 * most ASSISTANT_FEEDBACK_KEEP questions, each cut short, and the oldest dropped until it fits the TEXT column.
 *
 * WHAT IS KEPT. Only for "not helpful": the question and the answer, with card numbers and codes removed
 * (assistant_redact), then e-mail addresses, order numbers and any run of five or more digits masked too. No IP and no
 * account is stored; a name or address the shopper types in words stays in the text. A "helpful" vote is only counted.
 */

declare(strict_types=1);

const ASSISTANT_FEEDBACK_KEEP = 50;
const ASSISTANT_FEEDBACK_CHARS = 200;
const ASSISTANT_FEEDBACK_BYTES = 60000;

/** Removes what identifies a person or an order, then cuts to a length that keeps the row small. */
function assistant_feedback_clean(string $s): string
{
    $s = assistant_redact($s);
    $s = preg_replace('/[^\s@]+@[^\s@]+\.[^\s@]+/u', '[email]', $s) ?? '';
    $s = preg_replace('/(?<![A-Za-z])SP[ \-]?[A-Za-z0-9]*\d[A-Za-z0-9]*/iu', '[order]', $s) ?? '';
    $s = trim(preg_replace('/\s+/u', ' ', $s) ?? '');
    // Prices («10.000») are set aside first: the number rule below reads a dot as a phone's separator too.
    $prices = [];
    $s = preg_replace_callback('/(?<![\p{Nd}.])\p{Nd}{1,3}\.\p{Nd}{3}(?![\p{Nd}]|\.\p{Nd})/u', function (array $m) use (&$prices): string {
        $prices[] = $m[0];
        return "\u{E000}" . chr(64 + min(count($prices), 60)) . "\u{E001}";
    }, $s) ?? '';
    // Five or more digits, however they are spaced or punctuated (9988.7766, 99/88/77/66, «9988 - 7766»).
    $s = preg_replace('/\p{Nd}(?:[ \-_.\/()]{0,3}\p{Nd}){4,}/u', '[number]', $s) ?? '';
    $s = preg_replace_callback('/\x{E000}(.)\x{E001}/u', fn (array $m): string => $prices[ord($m[1]) - 65] ?? '', $s) ?? '';
    return mb_substr($s, 0, ASSISTANT_FEEDBACK_CHARS);
}

/** @return array{up:int,down:int,items:list<array<string,string>>} */
function assistant_feedback_decode(mixed $raw): array
{
    $v = is_string($raw) ? json_decode($raw, true) : null;
    return [
        'up'    => max(0, (int) ($v['up'] ?? 0)),
        'down'  => max(0, (int) ($v['down'] ?? 0)),
        'items' => array_values(array_filter(is_array($v['items'] ?? null) ? $v['items'] : [], 'is_array')),
    ];
}

/** Counts one vote; a "not helpful" one also keeps the question and the answer. Locked, so two votes never lose one. */
function assistant_feedback_record(PDO $db, bool $helpful, string $question, string $answer, string $lang): void
{
    $db->exec("insert ignore into settings (name, value) values ('assistant_feedback', '{}')");
    $db->beginTransaction();
    try {
        $q = $db->query("select value from settings where name = 'assistant_feedback' for update");
        $d = assistant_feedback_decode($q->fetchColumn());
        if ($helpful) {
            $d['up']++;
        } else {
            $d['down']++;
            $q2 = assistant_feedback_clean($question);
            if ($q2 !== '') {
                array_unshift($d['items'], ['q' => $q2, 'a' => assistant_feedback_clean($answer), 'lang' => $lang === 'ar' ? 'ar' : 'en',
                                            'at' => gmdate('Y-m-d\TH:i:s\Z')]);
                $d['items'] = array_slice($d['items'], 0, ASSISTANT_FEEDBACK_KEEP);
            }
        }
        $flags = JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE;
        $json = json_encode($d, $flags);
        while (strlen((string) $json) > ASSISTANT_FEEDBACK_BYTES && $d['items']) {
            array_pop($d['items']);
            $json = json_encode($d, $flags);
        }
        $db->prepare("update settings set value = ? where name = 'assistant_feedback'")->execute([(string) $json]);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
}

function assistant_feedback_read(PDO $db): array
{
    $q = $db->query("select value from settings where name = 'assistant_feedback'");
    return assistant_feedback_decode($q->fetchColumn());
}
