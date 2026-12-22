<?php
/*
 * SPORTA AI ON WHATSAPP. A customer's WhatsApp message is answered by the same assistant as the website (assistant.php).
 * whatsapp-webhook.php is the address Meta calls; this include holds the settings, the wording and the sending.
 * Denied by name in the .htaccess beside it.
 *
 * OFF UNTIL THE OWNER SETS IT UP in /backends -> Settings (or config.php): the row settings.whatsapp_ai. The two secrets
 * are written and never read back to a browser. This is separate from the order-update queue (cron-whatsapp.php).
 *
 * A PERSON CAN TAKE OVER. The word "agent" / «موظف» e-mails the shop and quiets the assistant for that customer; so does
 * the shop answering from its own WhatsApp Business app, where Meta reports those messages (smb_message_echoes).
 *
 * WHAT IS KEPT: no message and no number. Only keyed hashes in rate_limit (this message was handled; this chat is with a
 * person), which that table's own sweep removes after two days.
 */

declare(strict_types=1);

const WA_AI_SETTING = 'whatsapp_ai';
const WA_AI_API = 'https://graph.facebook.com/v25.0';
const WA_AI_QUIET = 43200;      // twelve hours with a person
const WA_AI_MAX_AGE = 3600;     // Meta retries for days; an answer an hour late only confuses
const WA_AI_SHOP = 'https://www.sporta.com.kw';

// ------------------------------------------------------------------ settings

function wa_ai_settings(PDO $db, array $cfg): array
{
    $row = store_setting_row($db, WA_AI_SETTING);
    $pick = static fn (string $key, string $fallback): string =>
        is_string($row[$key] ?? null) && $row[$key] !== '' ? $row[$key] : (string) ($cfg[$fallback] ?? '');
    return [
        'enabled'  => ($row['enabled'] ?? false) === true,
        'phone_id' => $pick('phone_id', 'whatsapp_phone_number_id'),
        'token'    => $pick('token', 'whatsapp_token'),
        'secret'   => $pick('secret', 'whatsapp_app_secret'),
        'verify'   => $pick('verify', 'whatsapp_verify_token'),
        'api'      => rtrim((string) ($cfg['whatsapp_ai_api_base'] ?? WA_AI_API), '/'),
    ];
}

/** What /backends reads: whether each secret is set, never its value. The verify token is shown: it is pasted into Meta. */
function wa_ai_view(PDO $db, array $cfg): array
{
    $s = wa_ai_settings($db, $cfg);
    return [
        'enabled' => $s['enabled'], 'phone_id' => $s['phone_id'], 'token_set' => $s['token'] !== '',
        'secret_set' => $s['secret'] !== '', 'verify' => $s['verify'],
        'webhook' => WA_AI_SHOP . '/api/whatsapp-webhook.php',
    ];
}

/** Saves the form. An empty secret keeps the saved one; it cannot be switched on half set up. */
function wa_ai_save(PDO $db, array $cfg, array $in): array
{
    $now = wa_ai_settings($db, $cfg);
    $row = store_setting_row($db, WA_AI_SETTING);
    $phone = trim(store_input_string($in['phone_id'] ?? null, 'phone_id', 32));
    $token = trim(store_input_string($in['token'] ?? null, 'token', 1024));
    $secret = strtolower(trim(store_input_string($in['secret'] ?? null, 'secret', 128)));
    if (!is_bool($in['enabled'] ?? null)) store_fail('bad_request', 422);
    if ($phone !== '' && !preg_match('/^\d{6,20}$/D', $phone)) store_fail('invalid_phone_id', 422);
    if ($token !== '' && !preg_match('/^[A-Za-z0-9_|.\-]{20,1000}$/D', $token)) store_fail('invalid_token', 422);
    if ($secret !== '' && !preg_match('/^[a-f0-9]{32}$/D', $secret)) store_fail('invalid_secret', 422);
    if ($in['enabled'] && ($phone === '' || ($token === '' && $now['token'] === '') || ($secret === '' && $now['secret'] === ''))) {
        store_fail('incomplete', 422);
    }
    store_setting_save($db, WA_AI_SETTING, [
        'enabled'  => $in['enabled'],
        'phone_id' => $phone,
        'token'    => $token !== '' ? $token : (string) ($row['token'] ?? ''),
        'secret'   => $secret !== '' ? $secret : (string) ($row['secret'] ?? ''),
        'verify'   => $now['verify'] !== '' ? $now['verify'] : bin2hex(random_bytes(16)),
    ]);
    return wa_ai_view($db, $cfg);
}

/** Asks Meta which number the saved token and id belong to. Sends no message. */
function wa_ai_test(PDO $db, array $cfg): array
{
    $s = wa_ai_settings($db, $cfg);
    if ($s['token'] === '' || $s['phone_id'] === '') store_fail('incomplete', 422);
    [$code, $body] = wa_ai_http($s, '/' . rawurlencode($s['phone_id']) . '?fields=display_phone_number,verified_name', null);
    if ($code === 200 && is_string($body['display_phone_number'] ?? null)) {
        return ['ok' => true, 'number' => $body['display_phone_number'], 'name' => (string) ($body['verified_name'] ?? '')];
    }
    return ['ok' => false, 'reason' => mb_substr((string) ($body['error']['message'] ?? 'HTTP ' . $code), 0, 300)];
}

// -------------------------------------------------------------------- sending

/** @return array{0:int,1:array} */
function wa_ai_http(array $s, string $path, ?array $post): array
{
    $ch = curl_init($s['api'] . $path);
    $opt = [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 15,
            CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $s['token'], 'Content-Type: application/json']];
    if ($post !== null) {
        $opt[CURLOPT_POST] = true;
        $opt[CURLOPT_POSTFIELDS] = json_encode($post, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    }
    curl_setopt_array($ch, $opt);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $body = is_string($res) ? json_decode($res, true) : null;
    return [$code, is_array($body) ? $body : []];
}

function wa_ai_send(array $s, array $who, string $text): bool
{
    // A customer who hides the number behind a username has only Meta's own id, which is sent as "recipient".
    $to = $who['phone'] !== '' ? ['to' => $who['phone']] : ['recipient' => $who['user']];
    [$code, $body] = wa_ai_http($s, '/' . rawurlencode($s['phone_id']) . '/messages', [
        'messaging_product' => 'whatsapp', 'recipient_type' => 'individual', 'type' => 'text',
        'text' => ['body' => mb_substr($text, 0, 4000), 'preview_url' => false],
    ] + $to);
    if ($code >= 200 && $code < 300) return true;
    // The reason only: never the number, the text or the token.
    error_log('Sporta WhatsApp AI: a reply was refused (HTTP ' . $code . ', code ' . (int) ($body['error']['code'] ?? 0) . ')');
    return false;
}

// -------------------------------------------------------------------- wording

/** Arabic script, or Arabic typed in Latin letters ("wain talabi"), is answered in Arabic. */
function wa_ai_lang(string $text): string
{
    if (preg_match('/\p{Arabic}/u', $text) === 1) return 'ar';
    return assistant_faq_arabizi($text) !== null ? 'ar' : 'en';
}

/** «راسلنا على واتساب +965 …» makes no sense inside WhatsApp: it becomes the word that reaches a person. */
function wa_ai_wording(string $reply): string
{
    $n = '([\x{200E}\x{2066}]?\+?(?:965[\s\-]?)?\d{4}[\s\-]?\d{4}\x{2069}?)';
    foreach ([
        "/\\b(C|c)all or WhatsApp us(?: right away)? on $n/u" => '$1all us on $2 or send “agent” here',
        "/\\bWhatsApp or call $n/u" => 'send “agent” here or call $1',
        "/\\bon WhatsApp or by phone at $n/u" => 'here (send “agent”) or by phone at $1',
        "/(^|[.:!?]\\s+)WhatsApp us on $n/u" => '$1Send “agent” here',
        "/\\b(?:WhatsApp us on|message WhatsApp) $n/u" => 'send “agent” here',
        "/\\b(?:message|ask) us on WhatsApp(?:(?: at| on)? $n|(?=\\.))/u" => 'send “agent” here',
        "/\\bon WhatsApp(?: at| on)? $n/u" => 'here by sending “agent”',
        "/(?:عبر|على) واتساب أو الاتصال على $n/u" => 'هنا (اكتب «موظف») أو بالاتصال على $1',
        "/راسلنا واتساب أو اتصل على $n/u" => 'اكتب «موظف» هنا أو اتصل على $1',
        "/(اتصل|كلّمنا) أو راسلنا واتساب على $n/u" => '$1 على $2 أو اكتب «موظف» هنا',
        "/راسلنا (?:على |عبر )?(?:ال)?واتساب(?: على)? $n/u" => 'اكتب «موظف» هنا',
        "/(?:على|في|عبر) (?:ال)?واتساب(?: على)? $n/u" => 'هنا بكتابة كلمة «موظف»',
    ] as $find => $put) {
        $reply = preg_replace($find, $put, $reply) ?? $reply;
    }
    return $reply;
}

/** The website draws cards; WhatsApp gets the same facts as lines. */
function wa_ai_text(array $a, bool $ar): string
{
    $out = [wa_ai_wording(trim((string) $a['reply']))];
    $d = is_array($a['data'] ?? null) ? $a['data'] : [];
    $money = static fn (mixed $v): string => $ar ? number_format((float) $v, 3, '.', '') . ' د.ك.' : 'KWD ' . number_format((float) $v, 3, '.', '');
    if (($d['kind'] ?? '') === 'products') {
        foreach (array_slice((array) ($d['items'] ?? []), 0, 4) as $p) {
            $line = '*' . str_replace('*', '', (string) ($p['name'] ?? '')) . "*\n" . $money($p['price_kwd'] ?? 0);
            if (($p['buyable'] ?? true) === false) $line .= ' · ' . ($ar ? 'نفدت الكمية' : 'Sold out');
            elseif (!empty($p['sizes'])) $line .= ' · ' . implode(' ', $p['sizes']);
            $out[] = $line . "\n" . WA_AI_SHOP . (string) ($p['url'] ?? '/shop') . ($ar ? '' : '?lang=en');
        }
    } elseif (($d['kind'] ?? '') === 'order') {
        $stage = ['unfulfilled' => ['Being prepared', 'قيد التجهيز'], 'packed' => ['Packed', 'تم التغليف'], 'shipped' => ['With the courier', 'مع المندوب'],
                  'dispatched' => ['With the courier', 'مع المندوب'], 'delivered' => ['Delivered', 'تم التسليم'], 'cancelled' => ['Cancelled', 'ملغى']];
        $out[] = '*' . (string) ($d['track'] ?? '') . "*\n"
            . ($ar ? 'الإجمالي: ' : 'Total: ') . $money($d['amount'] ?? 0) . "\n"
            . ($ar ? 'المرحلة: ' : 'Stage: ') . ($stage[$d['stage'] ?? ''][$ar ? 1 : 0] ?? (string) ($d['stage'] ?? ''));
    }
    return implode("\n\n", array_filter($out, static fn (string $s): bool => $s !== ''));
}

// ------------------------------------------------------- once, and who answers

/** True for exactly one delivery of a message. Keyed on the message's own time, so a retry on any later day still matches. */
function wa_ai_first_time(PDO $db, string $id, int $sentAt): bool
{
    $q = $db->prepare('insert ignore into rate_limit (bucket_key, window_start, hits) values (?, ?, 1)');
    $q->execute([store_rate_limit_key('wa_ai_message', $id), $sentAt]);
    return $q->rowCount() === 1;
}

/** Quiets the assistant for this customer. $by: 'wa_ai_asked' (they asked for a person) or 'wa_ai_person' (the shop answered). */
function wa_ai_quiet(PDO $db, array $who, string $by): void
{
    foreach (array_filter([$who['phone'], $who['user']]) as $id) {
        store_rate_limit_clear($db, $by, $id);
        $db->prepare('insert ignore into rate_limit (bucket_key, window_start, hits) values (?, ?, 1)')
           ->execute([store_rate_limit_key($by, $id), time()]);
    }
}

function wa_ai_is_quiet(PDO $db, array $who, string $by): bool
{
    foreach (array_filter([$who['phone'], $who['user']]) as $id) {
        $q = $db->prepare('select 1 from rate_limit where bucket_key = ? and window_start > ?');
        $q->execute([store_rate_limit_key($by, $id), time() - WA_AI_QUIET]);
        if ($q->fetchColumn() !== false) return true;
    }
    return false;
}

/** The customer's words to the shop's inbox, so a person can answer. */
function wa_ai_mail(array $cfg, array $who, string $text): bool
{
    $to = trim((string) ($cfg['shop_email'] ?? '')) ?: 'cs@sporta.com.kw';
    $from = $who['phone'] !== '' ? '+' . $who['phone'] : 'WhatsApp user without a visible number';
    $link = $who['phone'] !== '' ? 'https://wa.me/' . $who['phone'] : '';
    $text = assistant_redact($text);
    $plain = "A customer on WhatsApp asked for a person.\n\nFrom: $from\n$link\n\nMessage:\n$text\n\nSporta AI stays quiet in this chat for 12 hours.";
    $h = static fn (string $s): string => htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $html = '<div style="font-family:Arial,sans-serif;line-height:1.6"><p>A customer on WhatsApp asked for a person.</p><p><b>From:</b> ' . $h($from)
        . ($link !== '' ? ' (<a href="' . $h($link) . '">open the chat</a>)' : '') . '</p><p dir="auto" style="white-space:pre-wrap">' . $h($text)
        . '</p><p>Sporta AI stays quiet in this chat for 12 hours.</p></div>';
    try {
        return store_send_admin_mail($cfg, $to, 'WhatsApp: a customer asks for a person', $plain, $html, 'Sporta');
    } catch (Throwable $e) {
        return false;
    }
}

// ------------------------------------------------------------------ one message

/** Answers one message object of a verified webhook. */
function wa_ai_message(PDO $db, array $cfg, array $s, array $m, string $userId): void
{
    $id = (string) ($m['id'] ?? '');
    $sentAt = (int) ($m['timestamp'] ?? 0);
    $who = ['phone' => preg_replace('/\D/', '', (string) ($m['from'] ?? '')) ?? '',
            'user' => (string) ($m['from_user_id'] ?? $userId)];
    if ($id === '' || ($who['phone'] === '' && $who['user'] === '') || isset($m['group_id'])) return;
    if ($sentAt < time() - WA_AI_MAX_AGE || $sentAt > time() + 300) return;
    if (!wa_ai_first_time($db, $id, $sentAt)) return;

    $type = (string) ($m['type'] ?? '');
    $text = trim((string) match ($type) {
        'text' => $m['text']['body'] ?? '',
        'button' => $m['button']['text'] ?? '',
        default => '',
    });
    $media = in_array($type, ['image', 'audio', 'video', 'document', 'sticker', 'location', 'contacts'], true);
    // A thumbs-up, a reaction or a system notice needs no answer.
    if (!$media && preg_match('/[\p{L}\p{Nd}]/u', $text) !== 1) return;
    $text = mb_substr($text, 0, 500);
    $key = $who['phone'] ?: $who['user'];
    if (!store_rate_limit_hit($db, 'wa_ai_sender', $key, 20, 600)['allowed']) return;

    $ar = $media ? true : wa_ai_lang($text) === 'ar';
    $word = mb_strtolower(trim(preg_replace('/[^\p{L}\s]+/u', '', $text) ?? ''));
    if (in_array($word, ['bot', 'assistant', 'مساعد', 'المساعد', 'بوت'], true)) {
        // A person on the shop's own WhatsApp app is answering: the assistant does not talk over them, and "bot" does not end that.
        if (wa_ai_is_quiet($db, $who, 'wa_ai_person')) return;
        foreach (array_filter([$who['phone'], $who['user']]) as $x) store_rate_limit_clear($db, 'wa_ai_asked', $x);
        wa_ai_send($s, $who, $ar ? 'أنا سبورتا AI، رجعت معك. كيف أقدر أساعدك؟' : 'Sporta AI here again. How can I help?');
        return;
    }
    if (wa_ai_is_quiet($db, $who, 'wa_ai_person')) return;
    if (wa_ai_is_quiet($db, $who, 'wa_ai_asked')) {
        // They are waiting for a person: what they add goes to the same inbox, and nothing answers in between.
        if (!$media && store_rate_limit_hit($db, 'wa_ai_mail', $key, 10, 3600)['allowed']) wa_ai_mail($cfg, $who, $text);
        return;
    }
    // «موظف», or the word first and the details after it, which is what the answers ask for ("agent SP1ABC my card was charged").
    if (preg_match('/^(?:(?:ابي|أبي|ابغى|أبغى) )?(?:agent|human|موظف|الموظف|خدمة العملاء)(?: |$)/u', $word) === 1) {
        $sent = wa_ai_mail($cfg, $who, $text);
        if ($sent) wa_ai_quiet($db, $who, 'wa_ai_asked');
        $phone = (string) ($cfg['shop_phone'] ?? '+965 22091914');
        wa_ai_send($s, $who, $sent
            ? ($ar ? "وصلت رسالتك لفريقنا وراح يتواصل معك. اكتب تفاصيل طلبك هنا.\nللرجوع إلى المساعد الآلي اكتب «مساعد»."
                   : "Our team has your message and will contact you. You can add the details here.\nTo come back to the automatic assistant, send “bot”.")
            : ($ar ? "ما قدرت أوصل رسالتك للفريق الآن. اتصل بنا على \u{200E}$phone." : "I could not reach the team just now. Please call us on $phone."));
        return;
    }
    if ($media) {
        if (store_rate_limit_once($db, 'wa_ai_media', $key, 600)) {
            wa_ai_send($s, $who, "أقرأ الرسائل المكتوبة فقط. اكتب سؤالك، أو اكتب «موظف» للتحدث مع الفريق.\n\nI can only read typed messages. Type your question, or send “agent” to reach our team.");
        }
        return;
    }
    $a = assistant_answer($db, $cfg, $text, $ar ? 'ar' : 'en');
    $reply = wa_ai_text($a, $ar);
    // Said once a day: that this is a machine, and how to reach a person.
    if (store_rate_limit_once($db, 'wa_ai_intro', $key, 86400)) {
        $reply .= "\n\n" . ($ar ? '_سبورتا AI، المساعد الآلي للمتجر. للتحدث مع الفريق اكتب «موظف»._' : '_Sporta AI, the shop’s automatic assistant. Send “agent” to reach our team._');
    }
    wa_ai_send($s, $who, $reply);
}

/** Every change of a verified webhook body that belongs to this shop's number. */
function wa_ai_handle(PDO $db, array $cfg, array $s, array $body): void
{
    foreach ((array) ($body['entry'] ?? []) as $entry) foreach ((array) ($entry['changes'] ?? []) as $change) {
        $v = is_array($change['value'] ?? null) ? $change['value'] : [];
        if ((string) ($v['metadata']['phone_number_id'] ?? '') !== $s['phone_id']) continue;
        // The shop answered from its own WhatsApp app: the assistant steps back.
        foreach ((array) ($v['message_echoes'] ?? []) as $e) {
            if (!is_array($e)) continue;
            $who = ['phone' => preg_replace('/\D/', '', (string) ($e['to'] ?? '')) ?? '', 'user' => (string) ($e['to_user_id'] ?? '')];
            wa_ai_quiet($db, $who, 'wa_ai_person');
        }
        foreach ((array) ($v['messages'] ?? []) as $m) {
            if (!is_array($m)) continue;
            try {
                wa_ai_message($db, $cfg, $s, $m, (string) ($v['contacts'][0]['user_id'] ?? ''));
            } catch (Throwable $e) {
                error_log('Sporta WhatsApp AI: a message was not answered (' . get_class($e) . ' at line ' . $e->getLine() . ')');
            }
        }
    }
}
