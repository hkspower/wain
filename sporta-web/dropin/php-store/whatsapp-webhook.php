<?php
// The address Meta calls for the shop's WhatsApp number (whatsapp-ai.php explains the rest). Two requests:
//   GET   Meta checks the address once: the verify token must match, and its challenge is sent back.
//   POST  a customer's message, signed with the app secret. An unsigned or wrongly signed body is refused before it is read.
declare(strict_types=1);
require __DIR__ . '/store.php';
require __DIR__ . '/whatsapp-ai.php';

$db = store_db();
$cfg = store_config();
$s = wa_ai_settings($db, $cfg);
$method = $_SERVER['REQUEST_METHOD'] ?? '';

if ($method === 'GET') {
    store_throttle($db, 'wa_ai_verify', 20, 60);
    $given = is_string($_GET['hub_verify_token'] ?? null) ? $_GET['hub_verify_token'] : '';
    $challenge = is_string($_GET['hub_challenge'] ?? null) ? $_GET['hub_challenge'] : '';
    if ($s['verify'] === '' || ($_GET['hub_mode'] ?? '') !== 'subscribe' || !hash_equals($s['verify'], $given)
        || !preg_match('/^[A-Za-z0-9_\-]{1,200}$/D', $challenge)) store_fail('forbidden', 403);
    header('Content-Type: text/plain; charset=utf-8');
    echo $challenge;
    exit;
}
if ($method !== 'POST') store_fail('method_not_allowed', 405);
// Nothing to check a signature with: the feature is not set up.
if ($s['secret'] === '') store_fail('not_found', 404);
if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 3145728) store_fail('request_too_large', 413);
$raw = (string) file_get_contents('php://input', false, null, 0, 3145729);
if (strlen($raw) > 3145728) store_fail('request_too_large', 413);
$sig = (string) ($_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? '');
if (!hash_equals('sha256=' . hash_hmac('sha256', $raw, $s['secret']), $sig)) store_fail('forbidden', 403);

$body = json_decode($raw, true);
// Meta wants its 200 at once and repeats what it does not get one for; the answering happens after it.
store_out_early(['ok' => true]);
if (!$s['enabled'] || $s['token'] === '' || !is_array($body) || ($body['object'] ?? '') !== 'whatsapp_business_account') exit;
require_once __DIR__ . '/assistant.php';
wa_ai_handle($db, assistant_effective_config($db, $cfg), $s, $body);
