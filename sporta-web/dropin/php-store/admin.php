<?php
// Sporta admin API — what the React /backends screen calls.
// Place at public_html/api/. Every route below ?r=login requires the session.
//
// The shapes returned here are the SAME shapes admin/api.js already hands the
// screens expected — stats keys, order columns, nested product names on
// items — so the admin UI does not know or care which backend it is on. The
// contract is the UI's, not the database's.

declare(strict_types=1);
require __DIR__ . '/store.php';

// Admin responses contain customer, order and inventory data. Browsers and
// shared proxies must never reuse them after sign-out or expose them through a
// back/forward cache snapshot.
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

// Same as api.php: a non-text `r` (`?r[]=x`) is the empty route, never a TypeError.
$r = is_string($_GET['r'] ?? null) ? $_GET['r'] : '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$db = store_db();

// ---------------------------------------------------------------- throttling
// This file had NONE, and the login windows are not a substitute for it.
//
// Those windows are PER ACCOUNT (and, for a browser the owner has signed in
// from, per account and browser) — five failures per fifteen minutes. They
// say nothing about an attacker who sprays one guess across a hundred
// addresses, or who simply hammers ?r=me (unauthenticated, and it runs a count
// over admin_users on every call). Neither is slowed by an account window,
// and both are free database load on shared hosting.
//
// The ceiling is deliberately high. An admin opening the dashboard fires a
// dozen requests before they have touched anything — stats, revenue, orders,
// items, products — and a limit that interrupts real work is one that gets
// removed. This is a bound on machines, not on people.
//
// LOGIN ATTEMPTS are counted separately inside store_login() before password
// hashing: one bucket follows the client and one the normalised email (or the
// email plus this browser's device cookie). A wrong password locks no account
// row — only wrong phone codes do. A valid password clears only the account
// bucket it was charged to; it never clears the client spray bucket.
// Signed-in dashboard requests never touch either login bucket.
store_throttle($db, 'admin', 240, 60);

if ($r === 'google_available' && $method === 'GET') {
    $cfg = store_config();
    store_out(['available' => !empty($cfg['google_oauth_client_id'])
        && !empty($cfg['google_oauth_client_secret'])]);
}

// ------------------------------------------------------------------- session
if ($r === 'login' && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 16384) store_fail('request_too_large', 413);
    $b = store_body(16384);
    $who = store_login(
        is_string($b['email'] ?? null) ? $b['email'] : '',
        is_string($b['password'] ?? null) ? $b['password'] : ''
    );
    if (!empty($who['need_code'])) store_out(['need_code' => true], 202);
    if (!empty($who['need_password_change'])) {
        store_out(['email' => $who['email'], 'need_password_change' => true], 202);
    }
    store_out(['email' => $who['email']]);
}

if ($r === 'login_code' && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 16384) store_fail('request_too_large', 413);
    $b = store_body(16384);
    $who = store_login_code(is_string($b['code'] ?? null) ? $b['code'] : '');
    store_out(['email' => $who['email']]);
}

// Device passcode (quick unlock). Public on purpose: the sign-in screen asks before it shows a passcode box. The
// status answer is 'enabled' only for a browser that has signed in here before (see store_passcode_public_status).
if ($r === 'passcode_status' && $method === 'GET') {
    store_out(store_passcode_public_status(store_db(), is_string($_GET['email'] ?? null) ? $_GET['email'] : ''));
}

if ($r === 'passcode_login' && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) store_fail('request_too_large', 413);
    $b = store_body(4096);
    $who = store_passcode_login(
        is_string($b['email'] ?? null) ? $b['email'] : '',
        is_string($b['passcode'] ?? null) ? $b['passcode'] : ''
    );
    store_out(['email' => $who['email']]);
}

if ($r === 'logout' && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    $leaving = store_session_admin();
    if ($leaving !== null) store_admin_event($db, $leaving, 'logout');
    // Clears the cookie as well as the server-side session. Emptying $_SESSION
    // and calling session_destroy() left the browser holding an id — expired
    // server-side, but still sent on every request, and still the thing an
    // attacker with the cookie would replay against a session PHP had not yet
    // collected. Nothing to end when the request carried no session — and
    // asking must not create one (see store_session_resume()).
    if (store_session_resume()) store_session_end();
    store_out(['ok' => true]);
}

if ($r === 'me') {
    // Looks for a session, never makes one: an anonymous ?r=me is the most
    // common request this file gets (every visitor to /backends), and a
    // session file made for each would live 30 days.
    store_session_resume();
    if (!empty($_SESSION['pending_admin_id']) && time() - (int)($_SESSION['pending_at'] ?? 0) <= 300) {
        store_out(['need_code' => true], 202);
    }
    $pendingChange = store_pending_password_change();
    if ($pendingChange !== null) {
        store_out(['email' => $pendingChange['email'], 'need_password_change' => true], 202);
    }
    // store_session_admin(), not store_session_start(): an expired session must
    // read as signed OUT here, or the dashboard renders around a session every
    // other route will refuse.
    $who = store_session_admin();
    if ($who === null) {
        // Not signed in — so answer the OTHER question the screen needs before
        // it offers a password box: is there anything to sign in to? Without
        // this, a server whose SQL was never imported and a server with no
        // account both look like a plain login, and the first thing the owner
        // learns is that their correct password is "wrong". One cheap count on
        // a tiny table, and only on the signed-out path.
        if ((int)$db->query('select count(*) from admin_users')->fetchColumn() === 0) {
            store_fail('no_admin_account', 409);
        }
        store_out(null);
    }
    store_out(['email' => $who['email']]);
}

if ($r === 'change_initial_password' && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1'
        || strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 8192) store_fail('request_too_large', 413);
    store_throttle($db, 'admin_initial_password', 12, 900);
    $pending = store_pending_password_change();
    if ($pending === null) store_fail('setup_expired', 401);
    $body = store_body(8192);
    $password = is_string($body['password'] ?? null) ? $body['password'] : '';
    if (strlen($password) < 12 || strlen($password) > 1024) store_fail('password_length', 400);
    $db->beginTransaction();
    try {
        $q = $db->prepare(
            'select password_hash, must_change_password, temporary_password_used_at
               from admin_users where id = ? for update'
        );
        $q->execute([(int)$pending['id']]);
        $current = $q->fetch();
        if (!$current || (int)$current['must_change_password'] !== 1
            || $current['temporary_password_used_at'] === null
            || !hash_equals((string)$pending['password_hash'], (string)$current['password_hash'])) {
            $db->rollBack();
            store_session_end();
            store_fail('setup_expired', 401);
        }
        if (store_admin_verify_password($password, (string)$current['password_hash'])) {
            $db->rollBack();
            store_fail('password_reused', 400);
        }
        $db->prepare(
            'update admin_users set password_hash = ?, passcode_hash = null, passcode_failed = 0, passcode_locked_until = null, must_change_password = 0,
                    temporary_password_expires_at = null, temporary_password_used_at = null,
                    failed_attempts = 0, locked_until = null, google_sub = null where id = ?'
        )->execute([store_admin_hash_password($password), (int)$pending['id']]);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
    // The first-password change is recorded in the owner's activity log (PHP-12). It is written only after the
    // commit, so a refused change leaves no row.
    store_admin_event($db, ['id' => (int)$pending['id'], 'email' => (string)$pending['email']], 'change_initial_password');
    // The next sign-in uses the permanent password and, where enabled, MFA.
    store_session_end();
    store_out(['ok' => true]);
}

// ---------------------------------------------------------- password reset
// These two routes intentionally sit before the session gate.  They never
// reveal whether an email exists: the same 200 response is returned for a
// typo, an unknown address, and a real address.  Tokens are random, single
// use, stored only as SHA-256 hashes, and expire after thirty minutes.
if (($r === 'forgot_password' || $r === 'reset_password') && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 12288) store_fail('request_too_large', 413);
    $body = store_body(12288);

    if ($r === 'forgot_password') {
        $email = is_string($body['email'] ?? null)
            ? mb_strtolower(trim($body['email'])) : '';
        $validEmail = strlen($email) <= 254 && filter_var($email, FILTER_VALIDATE_EMAIL);

        // Count the client and the normalised address independently. Both are
        // hit before either can return, so a blocked IP cannot rotate emails
        // for free and rotating IPs cannot repeatedly mail one administrator.
        // The address counter is used for delivery suppression only: known and
        // unknown addresses still receive the same generic 200 response.
        $clientRate = store_rate_limit_hit(
            $db, 'admin_password_reset_ip', store_client_identity(), 8, 900
        );
        $emailRate = $validEmail
            ? store_rate_limit_hit($db, 'admin_password_reset_identity', $email, 3, 1800)
            : null;
        if (!$clientRate['allowed']) {
            store_rate_limit_fail($clientRate['retry_after']);
        }

        // THE ANSWER GOES OUT BEFORE THE WORK. Everything below — the lookup,
        // the token, the mail relay — happens only for a real account, and
        // done first it made a real address answer measurably slower than an
        // unknown one: the response time said which addresses were admins.
        // Now every address gets the same {ok:true} at the same moment, and
        // the work happens after it (see store_out_early). The per-address
        // window above still caps mail to one admin at three per half hour.
        store_out_early(['ok' => true]);
        try {
            // Keep reset credentials and used rows bounded without a cron. The
            // account index serves normal lookups; this small capped sweep
            // removes only credentials that have been unusable for a day.
            if (random_int(1, 20) === 1) {
                $db->exec(
                    'delete from admin_password_resets
                      where (expires_at < date_sub(now(), interval 1 day))
                         or (used_at is not null and used_at < date_sub(now(), interval 1 day))
                      limit 200'
                );
            }

            if ($validEmail && $emailRate['allowed']) {
                $q = $db->prepare('select id, email from admin_users where email = ? limit 1');
                $q->execute([$email]);
                $user = $q->fetch();
                if ($user) {
                    $raw = bin2hex(random_bytes(32));
                    $hash = hash('sha256', $raw);
                    $db->prepare(
                        'insert into admin_password_resets (admin_id, token_hash, expires_at, request_ip)
                         values (?, ?, date_add(now(), interval 30 minute), ?)'
                    )->execute([
                        (int)$user['id'],
                        $hash,
                        // An HMAC of the client, not a plain SHA-256: every
                        // IPv4 address hashed plainly is recovered by trying
                        // all 2^32 of them.
                        store_rate_limit_key('admin_reset_ip', store_client_ip()),
                    ]);
                    $newResetId = (int)$db->lastInsertId();

                    $cfg = store_config();
                    $base = trim((string)($cfg['admin_reset_url'] ?? 'https://www.sporta.com.kw/backends'));
                    // This is a configured origin/path, never a request Host
                    // header.  A malformed setting is ignored rather than
                    // creating a link to an attacker-controlled host.
                    $parts = parse_url($base);
                    if (($parts['scheme'] ?? '') !== 'https'
                        || !in_array(strtolower((string)($parts['host'] ?? '')), ['sporta.com.kw', 'www.sporta.com.kw'], true)) {
                        $base = 'https://www.sporta.com.kw/backends';
                    }
                    // Fragments are not sent to the web server, proxy access
                    // log or HTTP referrer. AdminApp consumes and removes this
                    // token immediately. Query-string links from older emails
                    // continue to work in the client for backwards compatibility.
                    $base = explode('#', $base, 2)[0];
                    $link = $base . '#reset=' . rawurlencode($raw);
                    $safeLink = htmlspecialchars($link, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                    $subject = 'Sporta Backends password reset';
                    $text = "A password reset was requested for your Sporta Backends account.\n\n"
                          . "Open this link within 30 minutes to choose a new password:\n{$link}\n\n"
                          . "If you did not request this, you can ignore this email. Your password will not change.\n";
                    $html = '<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033">'
                          . '<h2>Reset your Sporta Backends password</h2>'
                          . '<p>This link expires in 30 minutes and can be used once.</p>'
                          . '<p><a href="' . $safeLink . '" style="display:inline-block;background:' . STORE_BRAND_DARK . ';color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:700">Choose a new password</a></p>'
                          . '<p style="font-size:13px;color:#64748b">If you did not request this, ignore this email. Your password will not change.</p>'
                          . '</div>';
                    $mailCfg = $cfg;
                    $mailCfg['mail_from'] = store_admin_recovery_sender($cfg);
                    if (store_send_admin_mail($mailCfg, (string)$user['email'], $subject, $text, $html)) {
                        // Only invalidate older links after the replacement was
                        // actually delivered. A mail outage must not destroy
                        // the last usable recovery email.
                        $db->prepare(
                            'update admin_password_resets set used_at = now()
                              where admin_id = ? and id <> ? and used_at is null'
                        )->execute([(int)$user['id'], $newResetId]);
                    } else {
                        // The browser already has its generic answer; remove
                        // the undelivered credential.
                        $db->prepare('delete from admin_password_resets where id = ?')->execute([$newResetId]);
                        error_log('Sporta admin password reset mail failed');
                    }
                }
            }
        } catch (Throwable $e) {
            // The response has been sent. Nothing may follow it, and the
            // reason belongs in the server log only.
            error_log('Sporta admin password reset failed after response: ' . get_class($e));
        }
        exit;
    }

    // Reset requests are throttled separately above.  Token submissions need
    // their own bucket as well: expired or malformed links must not be used to
    // make an unbounded stream of database lookups, while a legitimate user
    // can still retry a mistyped password without locking the account.
    store_throttle($db, 'password_reset_verify', 20, 300);
    $token = is_string($body['token'] ?? null) ? strtolower(trim($body['token'])) : '';
    $password = is_string($body['password'] ?? null) ? $body['password'] : '';
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) store_fail('invalid_reset_token', 400);
    if (strlen($password) < 12 || strlen($password) > 1024) store_fail('password_length', 400);

    $hash = hash('sha256', $token);
    $db->beginTransaction();
    try {
        $q = $db->prepare(
            'select r.id, r.admin_id, u.email
               from admin_password_resets r join admin_users u on u.id = r.admin_id
              where r.token_hash = ? and r.used_at is null and r.expires_at > now()
              limit 1 for update'
        );
        $q->execute([$hash]);
        $row = $q->fetch();
        if (!$row) {
            $db->rollBack();
            store_fail('invalid_reset_token', 400);
        }
        // A recovery also unlinks Google sign-in: a linked Google account must not survive a password reset
        // and get back in without the new password (review finding, admin-google.php:197).
        $db->prepare('update admin_users set password_hash = ?, passcode_hash = null, passcode_failed = 0, passcode_locked_until = null, must_change_password = 0,
                      temporary_password_expires_at = null, temporary_password_used_at = null,
                      failed_attempts = 0, locked_until = null, google_sub = null where id = ?')
           ->execute([store_admin_hash_password($password), (int)$row['admin_id']]);
        $db->prepare('update admin_password_resets set used_at = now() where admin_id = ? and used_at is null')
           ->execute([(int)$row['admin_id']]);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
    // The owner's activity log records a completed reset (PHP-12). This route sits before the session gate, so
    // the row names the account the token belonged to. Written only after the commit; store_admin_event() never throws.
    store_admin_event($db, ['id' => (int)$row['admin_id'], 'email' => (string)$row['email']], 'reset_password');
    // A reset is proof of the mailbox, so it also empties the account's
    // SHARED sign-in window. Otherwise a stranger who keeps that window full
    // (five wrong passwords every fifteen minutes) would leave the owner, on
    // a browser they have never signed in from, holding a brand-new password
    // they cannot use. Browsers with a device cookie never needed this; a
    // reset is how a new browser gets in. The client window is left alone.
    store_rate_limit_clear($db, 'admin_login_identity', store_login_identity((string)$row['email']));
    store_out(['ok' => true]);
}

// Everything below this line is an admin.
$admin = store_require_admin();

if ($r === 'passcode_info' && $method === 'GET') {
    $q = $db->prepare('select passcode_hash is not null as is_set from admin_users where id = ?');
    $q->execute([(int)$admin['id']]);
    store_out(['set' => (int)$q->fetchColumn() === 1]);
}

if (in_array($r, ['passcode_set', 'passcode_clear'], true) && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) store_fail('request_too_large', 413);
    $b = store_body(4096);
    $password = is_string($b['password'] ?? null) ? $b['password'] : '';
    if ($password === '' || strlen($password) > 1024) store_fail('wrong_password', 403);
    // THE CURRENT PASSWORD IS A GUESS, and this route had no counter of its own.
    // The only limit was the 240-a-minute client bucket, so a stolen admin
    // session could test the password at about 14,000 an hour and never meet the
    // five-failure sign-in lock. Count each check against THIS account before it
    // runs, on the same five per fifteen minutes as sign-in. A right password
    // gives its hit back below, so only wrong guesses keep it.
    $passwordGate = store_rate_limit_hit($db, 'admin_passcode_password', (string)$admin['id'], 5, 900);
    if (!$passwordGate['allowed']) store_rate_limit_fail($passwordGate['retry_after']);
    if ($r === 'passcode_clear') {
        store_passcode_change($db, $admin, $password, null);
    } else {
        store_passcode_change($db, $admin, $password, is_string($b['passcode'] ?? null) ? $b['passcode'] : '');
    }
    store_rate_limit_refund($db, $passwordGate);
    store_out(['set' => $r === 'passcode_set']);
}

if ($r === 'activity_log' && $method === 'GET') {
    $page = $_GET['page'] ?? '1';
    if (!is_string($page) || !preg_match('/^[1-9][0-9]{0,3}$/D', $page)
        || (int)$page > 500) store_fail('invalid_page', 400);
    $limit = 50;
    $offset = ((int)$page - 1) * $limit;
    $q = $db->prepare('select id, actor_email, action_key, created_at
                        from admin_activity_log order by id desc limit ? offset ?');
    $q->bindValue(1, $limit + 1, PDO::PARAM_INT);
    $q->bindValue(2, $offset, PDO::PARAM_INT);
    $q->execute();
    $rows = $q->fetchAll();
    store_out(['events' => array_slice($rows, 0, $limit), 'has_more' => count($rows) > $limit]);
}

// Only completed changes belong in the activity history. Some POST endpoints
// are reads or session checks, and must not appear as administrator edits.
$activityActions = [
    // mfa_confirm turns the second factor on and issues the recovery codes, so
    // it is the one MFA step that must leave a row (PHP-05). crm_note edits a
    // customer record like crm_save does (PHP-12).
    'google_unlink', 'mfa_cancel', 'mfa_start', 'mfa_confirm', 'crm_save', 'crm_create', 'crm_note', 'call_save', 'call_done',
    'support_update', 'support_reply', 'return_status', 'clear_cache',
    'payment_config', 'fulfilment', 'cod_paid', 'card_settled',
    'product_image_upload', 'product_save', 'product_active', 'product_delete', 'brand_save',
    // brand_delete was missing, so removing a brand for good — the one brand
    // write that cannot be undone — was the one that left no trace.
    'brand_active', 'brand_delete', 'brand_assign', 'product_fabric_save', 'customer', 'sync', 'inventory_adjust',
    'inventory_variant_save', 'set_stock', 'variants_create', 'slide_save', 'slide_delete',
    'slide_reorder', 'font_upload', 'font_delete', 'checkout_settings',
    'inventory_finance', 'theme_settings', 'topbar_settings', 'seo_save',
    'settings_save', 'block_customer', 'unblock_customer', 'discount_save',
    'discount_active', 'discount_delete',
    // passcode_set and passcode_clear are NOT listed here: store_passcode_change()
    // writes their row itself, and listing them too wrote every change twice (AUTH-06).
    'content_save', 'returns_policy_save', 'language_save', 'assistant_settings_save', 'shipping_save', 'loyalty_settings_save',
    'site_icon_save', 'site_icon_reset', 'catalogue_settings_save',
    // Sign in with Apple's keys, saved from /backends: the action is logged, the values never are.
    'apple_settings_save', 'whatsapp_ai_save',
    // The owner's categories (categories.php): the list saved, and products moved from one category to another.
    'categories_save', 'categories_move',
    // A photograph renamed or removed from the shop's folder is an administrator change.
    'photo_rename', 'photo_delete',
    // Instagram auto-post (instagram.php): the account, the schedule, and every post added, changed, approved or removed.
    'instagram_connect', 'instagram_disconnect', 'instagram_schedule', 'instagram_save', 'instagram_approve', 'instagram_unapprove', 'instagram_delete',
];
if ($method === 'POST' && in_array($r, $activityActions, true)) {
    register_shutdown_function(static function () use ($db, $admin, $r): void {
        $status = http_response_code();
        if (is_int($status) && $status >= 200 && $status < 300) {
            store_admin_event($db, $admin, $r);
        }
    });
}

if ($r === 'google_status' && $method === 'GET') {
    $cfg = store_config();
    $q = $db->prepare('select google_sub from admin_users where id = ?');
    $q->execute([$admin['id']]);
    store_out(['configured' => !empty($cfg['google_oauth_client_id']) && !empty($cfg['google_oauth_client_secret']),
        'linked' => (string)$q->fetchColumn() !== '']);
}

if ($r === 'google_unlink' && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1'
        || strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    $db->prepare('update admin_users set google_sub = null where id = ?')->execute([$admin['id']]);
    store_out(['linked' => false]);
}

// ----------------------------------------------------- Sign in with Apple status
// The admin's read-only Apple card: apple_status() in apple-lib.php (booleans and the public return address), plus how many customers
// have signed in with Apple. No key, no secret and no setting is written here; the keys are set on the server's store configuration.
if ($r === 'apple_status' && $method === 'GET') {
    require_once __DIR__ . '/apple-lib.php';
    require_once __DIR__ . '/apple-settings.php';
    $cfg = apple_effective_config($db, store_config());
    $linked = 0;
    if (store_column_exists($db, 'customer_accounts', 'apple_sub')) {
        $linked = (int)$db->query("select count(*) from customer_accounts where apple_sub is not null and apple_sub <> ''")->fetchColumn();
    }
    store_out(apple_status($cfg) + ['linked_customers' => $linked]);
}

// The Apple form in /backends (apple-settings.php): read it, and save it. The secret is written and never sent back: the view says
// only whether one is set. A save answers the same view, so the card can show what was stored. Bad input is a 422 with a token.
if ($r === 'apple_settings' && $method === 'GET') {
    require_once __DIR__ . '/apple-lib.php';
    require_once __DIR__ . '/apple-settings.php';
    store_out(apple_settings_view($db, store_config()));
}

if ($r === 'apple_settings_save' && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1'
        || strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    require_once __DIR__ . '/apple-lib.php';
    require_once __DIR__ . '/apple-settings.php';
    $in = store_body(8192);
    $eff = apple_effective_config($db, store_config());
    $check = apple_settings_check($in, [
        'services_id' => (string)($eff['apple_services_id'] ?? ''),
        'state_secret' => (string)($eff['apple_state_secret'] ?? ''),
    ]);
    if (!$check['ok']) store_fail($check['error'], 422);
    apple_settings_save($db, $check['clean']);
    store_out(apple_settings_view($db, store_config()));
}

// Sporta AI on WhatsApp (whatsapp-ai.php): the connection form. The token and the app secret are written and never sent back.
if ($r === 'whatsapp_ai' && $method === 'GET') {
    require_once __DIR__ . '/whatsapp-ai.php';
    store_out(wa_ai_view($db, store_config()));
}
if (($r === 'whatsapp_ai_save' || $r === 'whatsapp_ai_test') && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json'
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') store_fail('bad_request', 403);
    require_once __DIR__ . '/whatsapp-ai.php';
    if ($r === 'whatsapp_ai_save') store_out(wa_ai_save($db, store_config(), store_body(8192)));
    store_throttle($db, 'wa_ai_test', 10, 60);
    store_out(wa_ai_test($db, store_config()));
}

// Instagram auto-post (instagram.php). Every write answers with the whole screen again. The key is written and never sent back.
if ($r === 'instagram' && $method === 'GET') {
    require_once __DIR__ . '/instagram.php';
    store_out(ig_view($db, store_config()));
}
if (in_array($r, ['instagram_connect', 'instagram_disconnect', 'instagram_schedule', 'instagram_save', 'instagram_approve', 'instagram_unapprove', 'instagram_delete'], true) && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1'
        || strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json'
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') store_fail('bad_request', 403);
    require_once __DIR__ . '/instagram.php';
    $cfg = store_config();
    $in = store_body($r === 'instagram_save' ? IG_BODY : 16384);
    if ($r === 'instagram_connect') {
        store_throttle($db, 'instagram_connect', 10, 60);
        store_out(ig_connect($db, $cfg, $in));
    }
    if ($r === 'instagram_disconnect') store_out(ig_disconnect($db, $cfg));
    if ($r === 'instagram_schedule') store_out(ig_schedule($db, $cfg, $in));
    if ($r === 'instagram_save') ig_save($db, $in);
    if ($r === 'instagram_approve') ig_approve($db, $cfg, (int)$admin['id'], $in);
    if ($r === 'instagram_unapprove') ig_unapprove($db, $in);
    if ($r === 'instagram_delete') ig_delete($db, $in);
    store_out(ig_view($db, $cfg));
}

// ----------------------------------------------------- sign-in passcode setup
// Enrollment is a separate, password-confirmed step. Until a current phone
// code is verified, the secret stays in the server session and login remains
// password-only. Backup codes are generated and hashed in the same database
// transaction that enables TOTP, so enrollment cannot half-complete.
if ($r === 'mfa_status' && $method === 'GET') {
    $q = $db->prepare('select totp_enabled from admin_users where id = ?');
    $q->execute([$admin['id']]);
    store_out(['enabled' => (int)$q->fetchColumn() === 1]);
}

if (in_array($r, ['mfa_start', 'mfa_confirm', 'mfa_cancel'], true) && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1'
        || strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) store_fail('request_too_large', 413);
    $body = store_body(4096);

    if ($r === 'mfa_cancel') {
        store_session_start();
        unset($_SESSION['pending_totp_secret'], $_SESSION['pending_totp_at'],
              $_SESSION['pending_totp_admin_id'], $_SESSION['pending_totp_password_hash'],
              $_SESSION['pending_totp_attempts']);
        store_out(['ok' => true]);
    }

    store_throttle($db, 'mfa_setup', 12, 600);
    if ($r === 'mfa_start') {
        $q = $db->prepare('select email, password_hash, totp_enabled from admin_users where id = ?');
        $q->execute([$admin['id']]);
        $user = $q->fetch();
        if (!$user || (int)$user['totp_enabled'] === 1) store_fail('already_enabled', 409);
        if (!store_admin_verify_password((string)($body['password'] ?? ''), (string)$user['password_hash'])) {
            store_fail('bad_credentials', 401);
        }
        // Fail before offering a setup key if the additive migration has not
        // been installed. Enabling without backup-code storage risks lockout.
        try { $db->query('select 1 from admin_recovery_codes limit 1'); }
        catch (PDOException $e) { store_fail('mfa_storage_missing', 503); }

        $secret = store_totp_generate_secret();
        store_session_start();
        $_SESSION['pending_totp_secret'] = $secret;
        $_SESSION['pending_totp_at'] = time();
        $_SESSION['pending_totp_admin_id'] = (int)$admin['id'];
        $_SESSION['pending_totp_password_hash'] = hash('sha256', (string)$user['password_hash']);
        $_SESSION['pending_totp_attempts'] = 0;
        $issuer = 'Sporta Backends';
        $uri = 'otpauth://totp/' . rawurlencode($issuer . ':' . $user['email'])
             . '?secret=' . rawurlencode($secret) . '&issuer=' . rawurlencode($issuer)
             . '&algorithm=SHA1&digits=6&period=30';
        store_out(['secret' => $secret, 'uri' => $uri, 'expires_in' => 600]);
    }

    store_session_start();
    $secret = (string)($_SESSION['pending_totp_secret'] ?? '');
    $since = (int)($_SESSION['pending_totp_at'] ?? 0);
    $pendingId = (int)($_SESSION['pending_totp_admin_id'] ?? 0);
    $passwordFingerprint = (string)($_SESSION['pending_totp_password_hash'] ?? '');
    if ($secret === '' || $since < 1 || time() - $since > 600
        || $pendingId !== (int)$admin['id'] || $passwordFingerprint === '') {
        unset($_SESSION['pending_totp_secret'], $_SESSION['pending_totp_at'],
              $_SESSION['pending_totp_admin_id'], $_SESSION['pending_totp_password_hash'],
              $_SESSION['pending_totp_attempts']);
        store_fail('setup_expired', 401);
    }
    $step = store_totp_verify($secret, (string)($body['code'] ?? ''));
    if ($step === null) {
        $_SESSION['pending_totp_attempts'] = (int)($_SESSION['pending_totp_attempts'] ?? 0) + 1;
        if ($_SESSION['pending_totp_attempts'] >= 5) {
            unset($_SESSION['pending_totp_secret'], $_SESSION['pending_totp_at'],
                  $_SESSION['pending_totp_admin_id'], $_SESSION['pending_totp_password_hash'],
                  $_SESSION['pending_totp_attempts']);
            store_fail('setup_expired', 429);
        }
        store_fail('bad_code', 401);
    }

    $codes = store_recovery_codes_generate();
    $db->beginTransaction();
    try {
        $q = $db->prepare('select password_hash, totp_enabled from admin_users where id = ? for update');
        $q->execute([$admin['id']]);
        $current = $q->fetch();
        if (!$current || (int)$current['totp_enabled'] === 1
            || !hash_equals(hash('sha256', (string)$current['password_hash']), $passwordFingerprint)) {
            throw new RuntimeException('setup_changed');
        }
        // A passcode set before the phone code existed is void once it is on: a browser that signed in with the password alone (before the
        // code) holds a device cookie, and the passcode must not stand in for a second factor it never passed (review 2026-12-22).
        $q = $db->prepare('update admin_users set totp_secret = ?, totp_enabled = 1, totp_last_step = ?, passcode_hash = null, passcode_failed = 0, passcode_locked_until = null where id = ? and totp_enabled = 0');
        $q->execute([$secret, $step, $admin['id']]);
        if ($q->rowCount() !== 1) throw new RuntimeException('setup_changed');
        store_recovery_replace($db, (int)$admin['id'], $codes);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        if ($e instanceof RuntimeException && $e->getMessage() === 'setup_changed') {
            store_fail('setup_expired', 409);
        }
        store_fail('mfa_storage_missing', 503);
    }
    unset($_SESSION['pending_totp_secret'], $_SESSION['pending_totp_at'],
          $_SESSION['pending_totp_admin_id'], $_SESSION['pending_totp_password_hash'],
          $_SESSION['pending_totp_attempts']);
    // Other sessions lose access after the enrollment change. Keep this
    // password-confirmed session current so the backup codes can be saved.
    $_SESSION['admin_auth_fingerprint'] = store_admin_fingerprint([
        'password_hash' => $current['password_hash'],
        'totp_enabled' => 1,
        'totp_secret' => $secret,
    ]);
    store_out(['enabled' => true, 'recovery_codes' => $codes]);
}

// ------------------------------------------------------- internal CRM
// All CRM reads and writes sit after the admin session gate. Phone contacts
// describe guest-order contact points; account contacts use the account ID.
// They are never silently joined by matching phone or email strings.
if (in_array($r, ['crm_list', 'crm_detail', 'crm_save', 'crm_create', 'crm_note'], true)) {
    require_once __DIR__ . '/crm.php';
    // REVIEW 2026-12-03 (blocker 2): the CRM reads orders.customer_email, which the applied migrations do not create. Until the owner
    // applies it (a backup first), the CRM says so plainly instead of failing with a 500 on every route.
    if (!store_column_exists($db, 'orders', 'customer_email')) store_fail('crm_schema_missing', 503);
    $isWrite = in_array($r, ['crm_save', 'crm_create', 'crm_note'], true);
    if ($method !== ($isWrite ? 'POST' : 'GET')) store_fail('method_not_allowed', 405);
    store_throttle($db, $isWrite ? 'crm_write' : 'crm_read', $isWrite ? 30 : 60, 60);
    if ($isWrite) {
        if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1' ||
            strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json' ||
            ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') store_fail('bad_request', 403);
        if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 8192) store_fail('request_too_large', 413);
    }
    $page = static function (string $name): int {
        $raw = $_GET[$name] ?? '1';
        if (!is_string($raw) || !preg_match('/^[1-9][0-9]{0,3}$/D', $raw) || (int)$raw > 500) {
            store_fail('invalid_page');
        }
        return (int)$raw;
    };
    if ($r === 'crm_list') {
        $query = $_GET['q'] ?? '';
        $status = $_GET['status'] ?? 'all';
        $source = $_GET['source'] ?? 'all';
        $due = $_GET['due'] ?? '0';
        if (!is_string($query) || mb_strlen($query) > 80 || preg_match('/[\x00-\x1f\x7f]/u', $query)
            || !is_string($status) || !in_array($status, ['all','new','active','follow_up','vip','inactive'], true)
            || !is_string($source) || !in_array($source, ['all','account','phone'], true)
            || !is_string($due) || !in_array($due, ['0','1'], true)) store_fail('invalid_filter');
        store_out(crm_list($db, $query, $page('page'), $status, $source, $due === '1'));
    }
    if ($r === 'crm_detail') {
        $key = $_GET['key'] ?? null;
        if (!is_string($key) || crm_parse_key($key) === null) store_fail('invalid_contact');
        $detail = crm_detail($db, $key, $page('orders_page'), $page('notes_page'));
        if ($detail === null) store_fail('not_found', 404);
        store_out($detail);
    }
    $body = store_body(8192);
    $input = in_array($r, ['crm_save', 'crm_create'], true) ? crm_save_input($body) : crm_note_input($body);
    if (isset($input['error'])) store_fail($input['error']);
    try {
        if ($r === 'crm_save') store_out(['contact' => crm_save($db, $input, (string)$admin['email'])]);
        if ($r === 'crm_create') store_out(['contact' => crm_create($db, $input, (string)$admin['email'])], 201);
        store_out(['note' => crm_add_note($db, $input, (string)$admin['email'])]);
    } catch (InvalidArgumentException $e) {
        if ($e->getMessage() === 'contact_exists') store_fail('contact_exists', 409);
        store_fail($e->getMessage() === 'not_found' ? 'not_found' : 'invalid_contact', 404);
    }
}

// ------------------------------------------------------- call log
// The shop's phone line, as a record: who rang, why, the order, and a callback owed. Internal only; nothing dials.
if (in_array($r, ['call_list', 'call_save', 'call_done'], true)) {
    require_once __DIR__ . '/calls.php';
    $isWrite = $r !== 'call_list';
    if ($method !== ($isWrite ? 'POST' : 'GET')) store_fail('method_not_allowed', 405);
    store_throttle($db, $isWrite ? 'call_write' : 'call_read', $isWrite ? 30 : 60, 60);
    if ($isWrite) {
        if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1' ||
            strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json' ||
            ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') store_fail('bad_request', 403);
        if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) store_fail('request_too_large', 413);
    }
    if ($r === 'call_list') store_out(call_list($db));
    $body = store_body(4096);
    try {
        if ($r === 'call_save') {
            $input = call_input($body);
            if (isset($input['error'])) store_fail($input['error']);
            store_out(['call' => call_save($db, $input, (string)$admin['email'])], 201);
        }
        $id = $body['id'] ?? null;
        if (!is_int($id) && !(is_string($id) && ctype_digit($id) && strlen($id) <= 18)) store_fail('invalid_id');
        store_out(['call' => call_done($db, (int)$id, (string)$admin['email'])]);
    } catch (InvalidArgumentException $e) {
        if ($e->getMessage() === 'not_found') store_fail('not_found', 404);
        store_fail('not_a_callback', 409);
    }
}

// ------------------------------------------------------ customer profiles
if (in_array($r, ['profiles_list', 'profile_detail'], true)) {
    require_once __DIR__ . '/profiles.php';
    if ($method !== 'GET') store_fail('method_not_allowed', 405);
    store_throttle($db, 'profiles_read', 90, 60);
    if ($r === 'profiles_list') {
        $query = $_GET['q'] ?? ''; $page = $_GET['page'] ?? '1';
        if (!is_string($query) || mb_strlen($query) > 80 || preg_match('/[\x00-\x1f\x7f]/u', $query) || !is_string($page) || !preg_match('/^[1-9][0-9]{0,3}$/D', $page) || (int)$page > 500) store_fail('invalid_filter');
        store_out(profiles_list($db, trim($query), (int)$page));
    }
    $id = $_GET['id'] ?? null;
    if (!is_string($id) || !preg_match('/^[1-9][0-9]{0,17}$/D', $id)) store_fail('invalid_profile');
    $detail = profiles_detail($db, (int)$id); if ($detail === null) store_fail('not_found', 404); store_out($detail);
}

// --------------------------------------------------- customer support queue
if (in_array($r, ['support_list', 'support_detail', 'support_update', 'support_reply'], true)) {
    require_once __DIR__ . '/support.php';
    $write = in_array($r, ['support_update', 'support_reply'], true);
    if ($method !== ($write ? 'POST' : 'GET')) store_fail('method_not_allowed', 405);
    store_throttle($db, $write ? 'support_admin_write' : 'support_admin_read', $write ? 30 : 90, 60);
    if ($write && (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1' || strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json' || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site')) store_fail('bad_request', 403);
    if ($r === 'support_list') {
        $status = $_GET['status'] ?? 'all'; $query = $_GET['q'] ?? '';
        if (!is_string($status) || ($status !== 'all' && !in_array($status, SUPPORT_STATUSES, true)) || !is_string($query) || mb_strlen($query) > 80 || preg_match('/[\x00-\x1f\x7f]/u', $query)) store_fail('invalid_filter');
        store_out(support_admin_list($db, $status, trim($query)));
    }
    if ($r === 'support_detail') {
        $id = $_GET['id'] ?? null; if (!is_string($id) || !preg_match('/^[1-9][0-9]{0,17}$/D', $id)) store_fail('invalid_ticket');
        $detail = support_admin_detail($db, (int)$id); if ($detail === null) store_fail('not_found', 404); store_out($detail);
    }
    $body = support_body();
    try { store_out($r === 'support_update' ? support_admin_update($db, $body, (string)$admin['email']) : support_admin_reply($db, $body, (string)$admin['email'])); }
    catch (InvalidArgumentException $e) { store_fail($e->getMessage(), $e->getMessage() === 'not_found' ? 404 : 400); }
}

// ------------------------------------------------------- returns/exchanges
// Queue, item snapshots and private review history are visible only after the
// admin session gate above. Status changes are audited and never settle money
// or adjust stock; refund and replacement fulfilment remain separate actions.
if (in_array($r, ['return_requests', 'return_detail', 'return_status'], true)) {
    require_once __DIR__ . '/returns.php';
    $write = $r === 'return_status';
    if ($method !== ($write ? 'POST' : 'GET')) store_fail('method_not_allowed', 405);
    store_throttle($db, $write ? 'return_admin_write' : 'return_admin_read', $write ? 30 : 90, 60);
    if ($write && (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1'
        || strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json'
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site'
        || (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 8192)) store_fail('bad_request', 403);
    if ($r === 'return_requests') {
        $status = $_GET['status'] ?? 'all';
        $search = $_GET['search'] ?? '';
        $rawPage = $_GET['page'] ?? '1';
        if (!is_string($status) || ($status !== 'all' && !in_array($status, RETURNS_STATUSES, true))
            || !is_string($search) || mb_strlen($search) > 80
            || preg_match('/[\x00-\x1f\x7f]/u', $search)
            || !is_string($rawPage) || !preg_match('/^[1-9][0-9]{0,2}$/D', $rawPage)
            || (int)$rawPage > 500) store_fail('invalid_filter');
        store_out(returns_admin_list($db, $status, trim($search), (int)$rawPage));
    }
    if ($r === 'return_detail') {
        $rawId = $_GET['id'] ?? null;
        if (!is_string($rawId) || !preg_match('/^[1-9][0-9]{0,17}$/D', $rawId)
            || filter_var($rawId, FILTER_VALIDATE_INT) === false) store_fail('invalid_request');
        $detail = returns_admin_detail($db, (int)$rawId);
        if ($detail === null) store_fail('not_found', 404);
        store_out($detail);
    }
    $body = returns_request_body();
    if (!is_int($body['id'] ?? null) || !is_string($body['status'] ?? null)
        || !is_string($body['expected_status'] ?? null)
        || !is_string($body['note'] ?? '')) store_fail('invalid_request');
    try {
        store_out(returns_admin_status($db, $body['id'], $body['status'],
            $body['expected_status'], $body['note'] ?? '', (string)$admin['email']));
    } catch (InvalidArgumentException $e) {
        $token = $e->getMessage();
        store_fail($token, $token === 'not_found' ? 404 :
            ($token === 'status_changed' || $token === 'invalid_transition' ? 409 : 400));
    }
}

// --------------------------------------------------------- database center
// Read-only overview of the database for /backends -> Settings -> Database center (dbcenter.php says
// what it reads and what it never does). Both routes sit below the administrator gate above, so they
// need the session AND the X-Sporta-Admin header; GET only; throttled; counts, names and sizes only.
if ($r === 'db_center' || $r === 'db_integrity') {
    if ($method !== 'GET') store_fail('method_not_allowed', 405);
    store_throttle($db, 'db_center', 30, 60);
    require_once __DIR__ . '/dbcenter.php';
    try {
        // only the one setting the file reads is handed over, never the whole config
        $cfgBackup = store_config()['db_backup_status_file'] ?? '';
        store_out($r === 'db_center'
            ? dbcenter_overview($db, ['db_backup_status_file' => is_string($cfgBackup) ? $cfgBackup : ''])
            : dbcenter_integrity($db));
    } catch (PDOException $e) {
        store_fail('db_center_unavailable', 503);
    }
}

// Refresh PHP's compiled script cache after a deployment. This intentionally
// leaves payment-token and voice caches alone: those are valid, expensive to
// rebuild, and unrelated to stale application code. The browser cache is
// cleared by the signed-in admin UI in the same action.
if ($r === 'clear_cache' && $method === 'POST') {
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    $phpCleared = function_exists('opcache_reset') ? (bool) @opcache_reset() : false;
    clearstatcache(true);
    store_out(['ok' => true, 'php_cache_cleared' => $phpCleared]);
}

// ------------------------------------------------------------ payment setup
// Payment credentials can be replaced from the authenticated backend without
// ever being read back into the browser. Blank secret fields mean "keep the
// current value". The gateway hosts are allowlisted because these files hold
// credentials that the payment endpoints transmit server-to-server.
if ($r === 'payment_config') {
    $root = dirname(__DIR__);
    $paths = [
        'knet' => sporta_config_path('knet', $root . '/knet/config.php'),
        'tpay' => sporta_config_path('tpay', $root . '/pay/config.php'),
    ];
    $loadConfig = static function (string $path): ?array {
        if (!is_file($path)) return null;
        $value = require $path;
        return is_array($value) ? $value : null;
    };
    $isConfigured = static function ($value): bool {
        $value = (string)$value;
        return trim($value) !== '' && !str_starts_with(trim($value), 'YOUR_');
    };
    $publicShape = static function (?array $cfg, string $gateway) use ($isConfigured): array {
        if ($cfg === null) return ['installed' => false];
        if ($gateway === 'knet') {
            $active = in_array(($cfg['env'] ?? ''), ['test', 'production'], true) ? (string)$cfg['env'] : 'test';
            $credentialState = [];
            foreach (['test', 'production'] as $slot) {
                $fallback = $slot === $active;
                $credentialState[$slot] = [
                    'has_tranportal_id' => $isConfigured($cfg[$slot . '_tranportal_id'] ?? ($fallback ? ($cfg['tranportal_id'] ?? '') : '')),
                    'has_tranportal_password' => $isConfigured($cfg[$slot . '_tranportal_password'] ?? ($fallback ? ($cfg['tranportal_password'] ?? '') : '')),
                    'has_resource_key' => $isConfigured($cfg[$slot . '_resource_key'] ?? ($fallback ? ($cfg['resource_key'] ?? '') : '')),
                ];
            }
            return [
                'installed' => true,
                'env' => (string)($cfg['env'] ?? 'test'),
                'test_url' => (string)($cfg['test_url'] ?? ''),
                'production_url' => (string)($cfg['production_url'] ?? ''),
                'response_url' => (string)($cfg['response_url'] ?? ''),
                'error_url' => (string)($cfg['error_url'] ?? ''),
                'result_page_url' => (string)($cfg['result_page_url'] ?? ''),
                'has_tranportal_id' => $isConfigured($cfg['tranportal_id'] ?? ''),
                'has_tranportal_password' => $isConfigured($cfg['tranportal_password'] ?? ''),
                'has_resource_key' => $isConfigured($cfg['resource_key'] ?? ''),
                'credentials' => $credentialState,
            ];
        }
        $active = in_array(($cfg['env'] ?? ''), ['test', 'production'], true) ? (string)$cfg['env'] : 'test';
        $credentialState = [];
        foreach (['test', 'production'] as $slot) {
            $fallback = $slot === $active;
            $credentialState[$slot] = [
                'has_client_id' => $isConfigured($cfg[$slot . '_client_id'] ?? ($fallback ? ($cfg['client_id'] ?? '') : '')),
                'has_client_secret' => $isConfigured($cfg[$slot . '_client_secret'] ?? ($fallback ? ($cfg['client_secret'] ?? '') : '')),
                'has_encrp_key' => $isConfigured($cfg[$slot . '_encrp_key'] ?? ($fallback ? ($cfg['encrp_key'] ?? '') : '')),
            ];
        }
        return [
            'installed' => true,
            'credentials' => $credentialState,
            'env' => (string)($cfg['env'] ?? 'test'),
            'test_base' => (string)($cfg['test_base'] ?? ''),
            'production_base' => (string)($cfg['production_base'] ?? ''),
            'return_url' => (string)($cfg['return_url'] ?? ''),
            'result_page_url' => (string)($cfg['result_page_url'] ?? ''),
            'has_client_id' => $isConfigured($cfg['client_id'] ?? ''),
            'has_client_secret' => $isConfigured($cfg['client_secret'] ?? ''),
            'has_encrp_key' => $isConfigured($cfg['encrp_key'] ?? ''),
        ];
    };

    if ($method === 'GET') {
        store_out([
            'knet' => $publicShape($loadConfig($paths['knet']), 'knet'),
            'tpay' => $publicShape($loadConfig($paths['tpay']), 'tpay'),
        ]);
    }
    if ($method !== 'POST') store_fail('method_not_allowed', 405);
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 32768) store_fail('request_too_large', 413);

    $body = store_body(32768);
    $gateway = strtolower(trim((string)($body['gateway'] ?? '')));
    if (!array_key_exists($gateway, $paths)) store_fail('invalid_gateway');
    $current = $loadConfig($paths[$gateway]);
    if ($current === null) store_fail('config_missing', 409);
    $env = strtolower(trim((string)($body['env'] ?? '')));
    if (!in_array($env, ['test', 'production'], true)) store_fail('invalid_environment');

    $url = static function ($value, array $hosts, string $field): string {
        $value = trim((string)$value);
        $parts = parse_url($value);
        $host = strtolower((string)($parts['host'] ?? ''));
        if (($parts['scheme'] ?? '') !== 'https' || !in_array($host, $hosts, true)) {
            store_fail('invalid_' . $field);
        }
        return $value;
    };
    $sportaUrl = static fn($value, string $field): string => $url(
        $value, ['sporta.com.kw', 'www.sporta.com.kw'], $field
    );

    $next = $current;
    $next['env'] = $env;
    if ($gateway === 'knet') {
        // Bare or www. host, the one KPG path, nothing else (store_knet_gateway_url_ok;
        // knet.php KNET_GATEWAY_URLS is the same list).
        foreach (['test_url' => 'test', 'production_url' => 'production'] as $field => $slotEnv) {
            $next[$field] = trim((string)($body[$field] ?? ''));
            if (!store_knet_gateway_url_ok($next[$field], $slotEnv)) store_fail('invalid_' . $field);
        }
        $next['response_url'] = $sportaUrl($body['response_url'] ?? '', 'response_url');
        $next['error_url'] = $sportaUrl($body['error_url'] ?? '', 'error_url');
        // These two travel RAW inside the KNET trandata.
        foreach (['response_url', 'error_url'] as $field) {
            if (!store_knet_raw_value_ok($next[$field])) store_fail('invalid_' . $field);
        }
        $next['result_page_url'] = $sportaUrl($body['result_page_url'] ?? '', 'result_page_url');
        $previousEnv = in_array(($current['env'] ?? ''), ['test', 'production'], true) ? (string)$current['env'] : 'test';
        foreach (['test', 'production'] as $slot) {
            foreach (['tranportal_id', 'tranportal_password', 'resource_key'] as $name) {
                $slotKey = $slot . '_' . $name;
                $fallback = $slot === $previousEnv ? (string)($current[$name] ?? '') : '';
                $existing = array_key_exists($slotKey, $current) ? (string)$current[$slotKey] : $fallback;
                $incoming = (string)($body[$slotKey] ?? '');
                $next[$slotKey] = $incoming === '' ? $existing : ($name === 'resource_key' ? $incoming : trim($incoming));
            }
        }
        $next['tranportal_id'] = (string)$next[$env . '_tranportal_id'];
        $next['tranportal_password'] = (string)$next[$env . '_tranportal_password'];
        $next['resource_key'] = (string)$next[$env . '_resource_key'];
        // Merchant ID and Terminal ID are identifiers, not secrets, and the
        // classic KPG request does not carry them (only the Tranportal ID
        // does) — they are kept for the operator and the bank's paperwork.
        // They are edited through `payment_identifiers` below; here the
        // active pair simply follows the environment, the same way the
        // Tranportal credentials do, so switching Test/Production never
        // leaves the live pair pointing at the test values.
        foreach (['merchant_id', 'terminal_id'] as $idName) {
            foreach (['test', 'production'] as $slot) {
                $slotKey = $slot . '_' . $idName;
                if (!array_key_exists($slotKey, $next)) {
                    $next[$slotKey] = $slot === $previousEnv ? store_clean_identifier($current[$idName] ?? '') : '';
                }
            }
            $next[$idName] = (string)$next[$env . '_' . $idName];
        }
        $next['language'] = 'USA';
        // The Tranportal ID and password travel RAW inside the trandata, in
        // both slots (the other one becomes active on the next switch).
        foreach (['test', 'production'] as $slot) {
            foreach (['tranportal_id', 'tranportal_password'] as $name) {
                if (!store_knet_raw_value_ok((string)$next[$slot . '_' . $name])) store_fail($name . '_has_unsafe_character');
            }
        }
        if (!$isConfigured($next['tranportal_id']) || !$isConfigured($next['tranportal_password'])) store_fail('merchant_credentials_required');
        if (strlen($next['resource_key']) !== 16 || trim($next['resource_key']) !== $next['resource_key']) store_fail('resource_key_must_be_16_bytes');
    } else {
        $next['test_base'] = $url($body['test_base'] ?? '', ['pgtest.cbk.com'], 'test_base');
        $next['production_base'] = $url($body['production_base'] ?? '', ['pg.cbk.com'], 'production_base');
        $next['return_url'] = $sportaUrl($body['return_url'] ?? '', 'return_url');
        $next['result_page_url'] = $sportaUrl($body['result_page_url'] ?? '', 'result_page_url');
        // CBK issues TEST credentials and, after the test order, PRODUCTION
        // credentials (php-cbk/README.md, "Test -> Live"). They are two sets,
        // kept in their own slots exactly like KNET's Tranportal credentials,
        // and the active client_id/client_secret/encrp_key the gateway reads
        // always follow `env`. Before this the one set served both, so the
        // Test -> Production switch sent the test credentials to pg.cbk.com.
        // A slotted field (test_client_id ...) names its slot; the unslotted
        // one (client_id, what the CBK block in sporta-admin-brands.js sends)
        // fills the slot of the environment being saved. Blank keeps.
        $previousEnv = in_array(($current['env'] ?? ''), ['test', 'production'], true) ? (string)$current['env'] : 'test';
        foreach (['test', 'production'] as $slot) {
            foreach (['client_id', 'client_secret', 'encrp_key'] as $name) {
                $slotKey = $slot . '_' . $name;
                $fallback = $slot === $previousEnv ? (string)($current[$name] ?? '') : '';
                $existing = array_key_exists($slotKey, $current) ? (string)$current[$slotKey] : $fallback;
                $incoming = (string)($body[$slotKey] ?? ($slot === $env ? ($body[$name] ?? '') : ''));
                $next[$slotKey] = $incoming === '' ? $existing : ($name === 'encrp_key' ? $incoming : trim($incoming));
            }
        }
        $next['client_id'] = (string)$next[$env . '_client_id'];
        $next['client_secret'] = (string)$next[$env . '_client_secret'];
        $next['encrp_key'] = (string)$next[$env . '_encrp_key'];
        if (!$isConfigured($next['client_id']) || !$isConfigured($next['client_secret'])) store_fail('merchant_credentials_required');
        if (!$isConfigured($next['encrp_key'])) store_fail('encrypted_account_key_required');
        // CBK's Authorization entity: ClientId (Merchant API ID) max 50,
        // ClientSecret (Merchant API Password) max 100. Longer is a paste
        // error the bank would only report as a failed Authenticate.
        if (strlen($next['client_id']) > 50) store_fail('client_id_too_long');
        if (strlen($next['client_secret']) > 100) store_fail('client_secret_too_long');
    }

    // TEST AND PRODUCTION MUST NOT BE THE SAME VALUES. The bank issues two
    // sets; the same value in both slots is a paste into the wrong field, and
    // it is exactly how a rehearsal reaches the live gateway (or live traffic
    // the test one). The hosts are already pinned apart above (kpaytest vs
    // kpay, pgtest.cbk.com vs pg.cbk.com); this holds the credentials apart.
    $credentialNames = $gateway === 'knet'
        ? ['tranportal_id', 'tranportal_password', 'resource_key']
        : ['client_id', 'client_secret', 'encrp_key'];
    foreach ($credentialNames as $name) {
        $t = (string)($next['test_' . $name] ?? '');
        $p = (string)($next['production_' . $name] ?? '');
        if ($isConfigured($t) && $isConfigured($p) && hash_equals($t, $p)) store_fail('production_same_as_test');
    }

    // ONE Test/Production switch for KNET and the CBK connection (owner
    // decision 2026-11-03: one setup). Saving either moves the other to the
    // same environment, its active credentials following its own slots.
    $other = $gateway === 'knet' ? 'tpay' : 'knet';
    $otherCfg = $loadConfig($paths[$other]);
    $otherNext = null;
    if ($otherCfg !== null && (($otherCfg['env'] ?? 'test') !== $env)) {
        // PHP-19: the switch copies the CBK slot of $env into the ACTIVE keys with
        // no length rule, so a slot saved while the other environment was active
        // (where only the active value was checked) could go live over the bank's
        // limits and fail CBK's Authenticate at the next payment. The same two
        // limits as above are applied to the slot being activated, and the switch
        // is refused. Presence is deliberately NOT required here: a shop that never
        // set up T-Pay must still be able to move KNET to Production. The
        // (KNET through CBK was removed, so no rule ties KNET presence to the CBK credentials.)
        if ($other === 'tpay') {
            if (strlen((string)($otherCfg[$env . '_client_id'] ?? '')) > 50) store_fail('client_id_too_long');
            if (strlen((string)($otherCfg[$env . '_client_secret'] ?? '')) > 100) store_fail('client_secret_too_long');
        }
        $otherNext = store_payment_apply_env($otherCfg, $other, $env);
    }
    // KNET is taken on the Tranportal credentials: moving it to Production from the CBK block must not leave the card path blank.
    $knetAfter = $gateway === 'knet' ? $next : ($otherNext ?? $otherCfg);
    if ($env === 'production' && is_array($knetAfter)
        && (!$isConfigured($knetAfter['tranportal_id'] ?? '') || !$isConfigured($knetAfter['tranportal_password'] ?? '')
            || strlen((string)($knetAfter['resource_key'] ?? '')) !== 16)) {
        store_fail('knet_production_credentials_required');
    }

    store_payment_write_config($paths[$gateway], $next);
    if ($otherNext !== null) store_payment_write_config($paths[$other], $otherNext);
    store_out(['gateway' => $gateway, 'config' => $publicShape($next, $gateway)]);
}

// ----------------------------------------------- KNET merchant / terminal IDs
// Two plain identifiers per environment, edited on their own so the secret
// form (which re-sends everything it holds) is never involved. Unlike the
// Tranportal password and the resource key they are not secrets and ARE
// returned, so the operator can see which pair is on file. Blank clears one.
// The Tranportal ID stays with the credentials in `payment_config`.
if ($r === 'payment_identifiers') {
    $path = sporta_config_path('knet', dirname(__DIR__) . '/knet/config.php');
    $cfg = is_file($path) ? require $path : null;
    if (!is_array($cfg)) store_fail('config_missing', 409);

    $active = in_array(($cfg['env'] ?? ''), ['test', 'production'], true) ? (string)$cfg['env'] : 'test';
    $shape = static function (array $c) use ($active): array {
        $out = ['env' => $active];
        foreach (['test', 'production'] as $slot) {
            foreach (['merchant_id', 'terminal_id'] as $name) {
                $out[$slot][$name] = store_clean_identifier(
                    $c[$slot . '_' . $name] ?? ($slot === $active ? ($c[$name] ?? '') : '')
                );
            }
        }
        return $out;
    };

    if ($method === 'GET') store_out($shape($cfg));
    if ($method !== 'POST') store_fail('method_not_allowed', 405);
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) store_fail('request_too_large', 413);

    $body = store_body(4096);
    $next = $cfg;
    foreach (['test', 'production'] as $slot) {
        foreach (['merchant_id', 'terminal_id'] as $name) {
            $key = $slot . '_' . $name;
            // All four must be sent: a missing one is a client bug, and
            // treating it as "clear" would silently wipe a saved identifier.
            if (!array_key_exists($key, $body) || !is_string($body[$key])) store_fail('invalid_identifier');
            $value = trim($body[$key]);
            if (!preg_match('/^[A-Za-z0-9._-]{0,40}$/D', $value)) store_fail('invalid_identifier');
            $next[$key] = $value;
        }
    }
    foreach (['merchant_id', 'terminal_id'] as $name) $next[$name] = (string)$next[$active . '_' . $name];

    $tmp = $path . '.tmp.' . bin2hex(random_bytes(6));
    $php = "<?php\n// Managed by Sporta Backends. Secrets are never returned to the browser.\nreturn "
        . var_export($next, true) . ";\n";
    // PHP-16: the temp file holds the credentials, so it is created 0600 from the
    // start (umask 0177), not with the default mode and chmodded afterwards.
    $oldUmask = umask(0177);
    $written = file_put_contents($tmp, $php, LOCK_EX);
    umask($oldUmask);
    if ($written === false) store_fail('config_not_writable', 500);
    @chmod($tmp, 0600);
    if (!@rename($tmp, $path)) {
        @unlink($tmp);
        store_fail('config_not_writable', 500);
    }
    clearstatcache(true, $path);
    if (function_exists('opcache_invalidate')) @opcache_invalidate($path, true);
    store_admin_event($db, $admin, 'payment_identifiers_save');
    store_out($shape($next));
}

// ------------------------------------------------ T-Pay Merchant Server IPs
// CBK asks for two "Merchant Server IP" values during onboarding and checks
// the caller's address against them. They are allowlist values on CBK's side:
// no request carries them, so nothing in the payment path reads them. They are
// kept here so the operator can see what was registered. Not secrets, and
// returned. Blank clears one; anything else must be a valid IPv4/IPv6 address.
// The ClientId, ClientSecret, ENCRP_KEY and return URL stay in `payment_config`.
if ($r === 'payment_server_ips') {
    $path = sporta_config_path('tpay', dirname(__DIR__) . '/pay/config.php');
    $cfg = is_file($path) ? require $path : null;
    if (!is_array($cfg)) store_fail('config_missing', 409);
    $shape = static fn (array $c): array => [
        'server_ip_1' => store_clean_identifier($c['server_ip_1'] ?? ''),
        'server_ip_2' => store_clean_identifier($c['server_ip_2'] ?? ''),
    ];

    if ($method === 'GET') store_out($shape($cfg));
    if ($method !== 'POST') store_fail('method_not_allowed', 405);
    if (($_SERVER['HTTP_X_SPORTA_ADMIN'] ?? '') !== '1') store_fail('bad_request', 400);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 2048) store_fail('request_too_large', 413);

    $body = store_body(2048);
    $next = $cfg;
    foreach (['server_ip_1', 'server_ip_2'] as $key) {
        // Both must be sent; a missing one is a client bug, not "clear".
        if (!array_key_exists($key, $body) || !is_string($body[$key])) store_fail('invalid_server_ip');
        $value = trim($body[$key]);
        if ($value !== '' && filter_var($value, FILTER_VALIDATE_IP) === false) store_fail('invalid_server_ip');
        $next[$key] = $value;
    }

    $tmp = $path . '.tmp.' . bin2hex(random_bytes(6));
    $php = "<?php\n// Managed by Sporta Backends. Secrets are never returned to the browser.\nreturn "
        . var_export($next, true) . ";\n";
    // PHP-16: created 0600 from the start (umask 0177), not chmodded afterwards.
    $oldUmask = umask(0177);
    $written = file_put_contents($tmp, $php, LOCK_EX);
    umask($oldUmask);
    if ($written === false) store_fail('config_not_writable', 500);
    @chmod($tmp, 0600);
    if (!@rename($tmp, $path)) {
        @unlink($tmp);
        store_fail('config_not_writable', 500);
    }
    clearstatcache(true, $path);
    if (function_exists('opcache_invalidate')) @opcache_invalidate($path, true);
    store_admin_event($db, $admin, 'payment_server_ips_save');
    store_out($shape($next));
}

// KNET through the CBK setup (payment_knet_via_cbk) was removed (owner, 2026-12-12: remove T-Pay).

// A signed-in operator needs to know whether KNET and T-Pay are actually
// ready, but merchant credentials must never cross the server boundary. This
// route therefore returns checks and host names only: no IDs, passwords,
// resource keys, encrypted account keys, database names, or IP addresses.
if ($r === 'payment_status') {
    $shop = store_config();
    $root = dirname(__DIR__);

    // The same placeholder rule as the checkout's method list (store.php store_placeholder_secret).
    $configured = static function ($value): bool {
        return !store_placeholder_secret($value);
    };
    $httpsSporta = static function ($value): bool {
        $parts = parse_url((string)$value);
        $host = strtolower((string)($parts['host'] ?? ''));
        return strtolower((string)($parts['scheme'] ?? '')) === 'https'
            && in_array($host, ['sporta.com.kw', 'www.sporta.com.kw'], true);
    };
    $gatewayHost = static function ($value): string {
        return strtolower((string)(parse_url((string)$value, PHP_URL_HOST) ?: ''));
    };
    // The same database rule as the checkout's method list (store.php store_gateway_db_matches).
    $sameDb = static fn (array $pay, array $store): bool => store_gateway_db_matches($pay, $store);
    $load = static function (string $path): ?array {
        if (!is_file($path)) return null;
        $value = require $path;
        return is_array($value) ? $value : null;
    };
    $withStoreDb = static function (?array $pay, array $store): ?array {
        if ($pay === null) return null;
        foreach (['host' => 'mysql_host', 'name' => 'mysql_name', 'user' => 'mysql_user', 'pass' => 'mysql_pass'] as $from => $to) {
            if (($pay[$to] ?? '') === '' && array_key_exists('db_' . $from, $store)) {
                $pay[$to] = (string)$store['db_' . $from];
            }
        }
        return $pay;
    };

    $knet = $withStoreDb($load(sporta_config_path('knet', $root . '/knet/config.php')), $shop);
    if ($knet === null) {
        $knetStatus = ['installed' => false, 'ready' => false, 'mode' => 'unknown', 'gateway_host' => '', 'checks' => []];
    } else {
        $mode = (string)($knet['env'] ?? '');
        $key = (string)($knet['resource_key'] ?? '');
        $url = $mode === 'production' ? ($knet['production_url'] ?? '') : ($knet['test_url'] ?? '');
        $checks = [
            'merchant_credentials' => $configured($knet['tranportal_id'] ?? '') && $configured($knet['tranportal_password'] ?? ''),
            'resource_key' => $configured($key) && strlen($key) === 16 && trim($key) === $key,
            'return_urls' => $httpsSporta($knet['response_url'] ?? '') && $httpsSporta($knet['error_url'] ?? '') && $httpsSporta($knet['result_page_url'] ?? ''),
            'orders_database' => $sameDb($knet, $shop),
            'environment' => in_array($mode, ['test', 'production'], true),
        ];
        $knetStatus = ['installed' => true, 'ready' => !in_array(false, $checks, true), 'mode' => $mode, 'gateway_host' => $gatewayHost($url), 'checks' => $checks];
    }

    $tpay = $withStoreDb($load(sporta_config_path('tpay', $root . '/pay/config.php')), $shop);
    if ($tpay === null) {
        $tpayStatus = ['installed' => false, 'ready' => false, 'mode' => 'unknown', 'gateway_host' => '', 'checks' => []];
    } else {
        $mode = (string)($tpay['env'] ?? '');
        $base = $mode === 'production' ? ($tpay['production_base'] ?? '') : ($tpay['test_base'] ?? '');
        $checks = [
            'merchant_credentials' => $configured($tpay['client_id'] ?? '') && $configured($tpay['client_secret'] ?? ''),
            'encrypted_account_key' => $configured($tpay['encrp_key'] ?? ''),
            'return_urls' => $httpsSporta($tpay['return_url'] ?? '') && $httpsSporta($tpay['result_page_url'] ?? ''),
            'orders_database' => $sameDb($tpay, $shop),
            'environment' => in_array($mode, ['test', 'production'], true),
        ];
        $tpayStatus = ['installed' => true, 'ready' => !in_array(false, $checks, true), 'mode' => $mode, 'gateway_host' => $gatewayHost($base), 'checks' => $checks];
    }

    store_out(['knet' => $knetStatus, 'tpay' => $tpayStatus]);
}

// --------------------------------------------------------------------- stats
// Same columns as admin_order_stats — Overview reads these keys by name.
// ------------------------------------- KNET payment records (K-063 B1-B3, C2)
// Refunds and voids made in the KPay portal, second captures on one order, and
// the daily reconciliation export. Everything is in payment-records.php; this
// block only routes (and every route there answers and exits).
if (in_array($r, ['knet_payment_record', 'knet_refund_record', 'payment_alerts',
                  'payment_alert_dismiss', 'knet_reconcile_export'], true)) {
    require_once __DIR__ . '/payment-records.php';
    payrec_admin_route($db, $admin, $r, $method);
}

if ($r === 'stats') {
    // Revenue is net of the refunds recorded against a paid order
    // (payment-records.php: a partial refund leaves the order 'paid'). Before
    // refunds.mysql.sql there is no such column, and nothing was refunded.
    $net = store_column_exists($db, 'orders', 'refunded_amount') ? '(amount - refunded_amount)' : 'amount';
    // The day tiles are cut at the SHOP's midnight, not the database's. curdate() is the UTC day, so between midnight
    // and 03:00 in Kuwait "Today" showed yesterday's orders and an order paid at 01:00 counted against the day before.
    // "Last 7 days" is today and the six days before it: curdate() - interval 7 day reached back over eight calendar
    // days. See store_kuwait_day_start_utc().
    $dayStart  = store_kuwait_day_start_utc(0);
    $weekStart = store_kuwait_day_start_utc(6);
    $row = $db->prepare("
        select
          count(case when payment_status = 'paid' then 1 end)                          as paid_count,
          coalesce(sum(case when payment_status = 'paid' then {$net} end), 0)          as paid_revenue,
          count(case when payment_status = 'pending' then 1 end)                       as pending_count,
          count(case when payment_status = 'review' then 1 end)                        as review_count,
          count(case when payment_status = 'failed' then 1 end)                        as failed_count,
          count(case when payment_status = 'paid' and fulfilment_status = 'unfulfilled' then 1 end) as unfulfilled_count,
          count(case when payment_status = 'paid' and paid_at >= :day_start then 1 end) as paid_today,
          coalesce(sum(case when payment_status = 'paid' and paid_at >= :day_start2 then {$net} end), 0) as revenue_today,
          count(case when payment_status = 'paid' and paid_at >= :week_start then 1 end) as paid_7d,
          coalesce(sum(case when payment_status = 'paid' and paid_at >= :week_start2 then {$net} end), 0) as revenue_7d,
          count(case when payment_method = 'cod' and payment_status = 'pending' then 1 end) as cod_awaiting_count,
          coalesce(sum(case when payment_method = 'cod' and payment_status = 'pending' then amount end), 0) as cod_awaiting_amount
        from orders
    ");
    // Named placeholders cannot be reused in one statement under emulated prepares, so each reading binds its own.
    $row->execute([
        'day_start' => $dayStart, 'day_start2' => $dayStart,
        'week_start' => $weekStart, 'week_start2' => $weekStart,
    ]);
    store_out($row->fetch());
}

if ($r === 'revenue') {
    $days = max(1, min(60, (int)($_GET['days'] ?? 14)));
    $net = store_column_exists($db, 'orders', 'refunded_amount') ? '(amount - refunded_amount)' : 'amount';
    // Grouped by the SHOP's day, and starting at the shop's midnight: by the database's UTC day an order paid at
    // 01:00 Kuwait drew its bar on the day before, and the first bar covered only part of a day.
    $q = $db->prepare("
        select date(convert_tz(paid_at, '+00:00', '+03:00')) as day, sum({$net}) as revenue
          from orders
         where payment_status = 'paid' and paid_at >= ?
         group by day order by day
    ");
    $q->execute([store_kuwait_day_start_utc($days - 1)]);
    store_out($q->fetchAll());
}

// -------------------------------------------------------------------- orders
if ($r === 'orders') {
    $sql = 'select id, track_id, amount, subtotal, discount_amount, discount_code, delivery_fee,
                   payment_status, payment_method, fulfilment_status,
                   paid_at, created_at, customer_name, customer_phone, customer_area,
                   customer_note, customer_governorate, customer_block, customer_street,
                   customer_building, customer_floor, customer_flat,
                   cbk_paymentid, cbk_reference, cbk_status,
                   -- Which ad produced the order. The whole point of recording
                   -- it is that the owner can see it beside the money.
                   utm_source, utm_medium, utm_campaign, referrer_host
              from orders';
    $where = [];
    $args = [];
    $payment = $_GET['payment'] ?? 'all';
    $fulfilment = $_GET['fulfilment'] ?? 'all';
    // "unpaid" is a staff-facing group for work queues: it deliberately
    // includes pending, review and failed orders while preserving the precise
    // status returned in each row. This does not change any payment record.
    if ($payment === 'unpaid') {
        // Not "<> 'paid'": a refunded or voided order is closed, not a job.
        $where[] = "payment_status in ('pending','review','failed')";
    } elseif (in_array($payment, ['paid','pending','review','failed','refunded','voided'], true)) {
        $where[] = 'payment_status = ?'; $args[] = $payment;
    }
    if (in_array($fulfilment, ['unfulfilled','packed','shipped','delivered','cancelled'], true)) {
        $where[] = 'fulfilment_status = ?'; $args[] = $fulfilment;
    }
    $term = mb_substr(trim((string)($_GET['search'] ?? '')), 0, 80);
    if ($term !== '') {
        // Search the details an operator actually has when a customer calls.
        // Escape LIKE metacharacters so a typed % or _ is literal, while all
        // values remain bound parameters rather than SQL fragments.
        $like = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $term) . '%';
        $phoneLike = null;
        if (!function_exists('crm_phone_needle')) require_once __DIR__ . '/crm.php';
        if (($digits = crm_phone_needle($term)) !== null) $phoneLike = '%' . $digits . '%';   // a number typed any way ("9876 5432", "+965 9876-5432")
        $where[] = "(track_id like ? escape '!' or customer_name like ? escape '!' or customer_phone like ? escape '!'" . ($phoneLike !== null ? " or customer_phone like ? escape '!'" : '') . ')';
        array_push($args, $like, $like, $like);
        if ($phoneLike !== null) $args[] = $phoneLike;
    }
    if ($where) $sql .= ' where ' . implode(' and ', $where);
    $limit = max(1, min(500, (int)($_GET['limit'] ?? 100)));
    $offset = max(0, min(100000, (int)($_GET['offset'] ?? 0)));
    $sql .= ' order by created_at desc, id desc limit ' . $limit . ' offset ' . $offset;
    $q = $db->prepare($sql);
    $q->execute($args);
    $rows = $q->fetchAll();
    foreach ($rows as &$row) {
        foreach (['amount', 'subtotal', 'discount_amount', 'delivery_fee'] as $money) {
            $row[$money] = (float)$row[$money];
        }
        $row['id'] = (int)$row['id'];
    }
    store_out($rows);
}

if ($r === 'items') {
    // Nested `products` object, matching the join shape the Orders
    // screen already renders.
    $q = $db->prepare(
        // The name AS SOLD, falling back to the catalogue for lines placed
        // before order_items carried it. The owner reading an order in
        // /backends must see what the customer's invoice says, or a return
        // conversation has the two of them describing different items.
        'select oi.id, oi.qty, oi.unit_price, oi.size, oi.fit, p.slug,
                coalesce(oi.name_en, p.name_en) as name_en,
                coalesce(oi.name_ar, p.name_ar) as name_ar
           from order_items oi join products p on p.id = oi.product_id
          where oi.order_id = ?'
    );
    $q->execute([(int)($_GET['order'] ?? 0)]);
    $out = [];
    foreach ($q->fetchAll() as $row) {
        $out[] = [
            'id' => (int)$row['id'], 'qty' => (int)$row['qty'],
            'unit_price' => (float)$row['unit_price'],
            'size' => $row['size'], 'fit' => $row['fit'],
            'products' => ['slug' => $row['slug'], 'name_en' => $row['name_en'], 'name_ar' => $row['name_ar']],
        ];
    }
    store_out($out);
}

if ($r === 'fulfilment' && $method === 'POST') {
    $b = store_body();
    $status = (string)($b['status'] ?? '');
    if (!in_array($status, ['unfulfilled','packed','shipped','delivered','cancelled'], true)) {
        store_fail('invalid_status');
    }
    $orderId = (int)($b['order_id'] ?? 0);
    // ONE TRANSACTION for the status, its tracking event, the warehouse
    // message and the stock. Before this the status was written on its own,
    // so a cancel could land without its "do not ship", and a reinstate
    // could land without its stock.
    $db->beginTransaction();
    try {
        // FOR UPDATE: the sweeper and a payment callback take the same row
        // lock (store_stock_release), so a cancel and a release cannot both
        // act on one order.
        // cod_hold_expired: a cash order past its hold (cod_hold_hours, 0 = off),
        // still pending, is one the sweeper cancels. Computed here, from the same
        // setting and the same clock, so the refusal below matches the sweeper.
        $codHours = store_cod_hold_hours();
        $check = $db->prepare('select payment_status, payment_method, fulfilment_status,
                                      (created_at < (now() - interval ? hour)) as cod_hold_expired
                                 from orders where id = ? for update');
        $check->execute([max(1, $codHours), $orderId]);
        $order = $check->fetch();
        if (!$order) { $db->rollBack(); store_fail('order_not_found', 404); }
        // Prepaid orders must be confirmed by their gateway before they leave the
        // warehouse. COD is intentionally allowed while pending: collection is
        // part of delivery, not a prerequisite for dispatch.
        if (in_array($status, ['shipped', 'delivered'], true)
            && $order['payment_method'] !== 'cod'
            && $order['payment_status'] !== 'paid') {
            $db->rollBack();
            store_fail('payment_required_before_dispatch', 409);
        }
        // CANCELLING IS FOR AN ORDER THAT IS STILL HERE AND STILL UNPAID. A
        // delivered or shipped order is with the customer: a do-not-ship is a
        // lie, and the sweeper would put back a garment that is not on the
        // shelf. A paid order is money the shop holds: cancelling it would keep
        // its garment claimed for ever, because the sweeper never releases a
        // paid order. Both are refused, before anything is written. The returns
        // flow (returns.php) is where those are settled by a person.
        if ($status === 'cancelled' && $order['fulfilment_status'] !== 'cancelled') {
            if (in_array($order['fulfilment_status'], ['shipped', 'delivered'], true)) {
                $db->rollBack();
                store_fail('order_already_shipped', 409);
            }
            if ($order['payment_status'] === 'paid') {
                $db->rollBack();
                store_fail('order_paid', 409);
            }
        }
        // A cash order past its hold cannot be put back as UNFULFILLED: the
        // sweeper would cancel it again within fifteen minutes, and the owner
        // would see CANCEL, REINSTATE, CANCEL go out. Put back as packed (or
        // anything else), the sweeper never touches it, so that is allowed.
        if ($status === 'unfulfilled' && $order['fulfilment_status'] === 'cancelled'
            && $codHours > 0 && $order['payment_method'] === 'cod'
            && $order['payment_status'] === 'pending' && (int)$order['cod_hold_expired'] === 1) {
            $db->rollBack();
            store_fail('cod_hold_expired', 409);
        }
        // A payment refunded or voided in KPay (payment-records.php) cancelled
        // its order and gave its garments back. Putting it back on would ship
        // goods the customer has been paid back for: refused.
        if ($order['fulfilment_status'] === 'cancelled' && $status !== 'cancelled'
            && in_array($order['payment_status'], ['refunded', 'voided'], true)) {
            $db->rollBack();
            store_fail('order_refunded', 409);
        }
        $wasCancelled = $order['fulfilment_status'] === 'cancelled';
        // An order LEAVING 'cancelled' takes back what cancelling gave: its
        // garments are claimed again and its discount uses too
        // (store_order_reinstate), or the move is refused with the checkout's
        // own token. Without this, a re-marked order shipped from a shelf it
        // no longer held, and the warehouse that had been told "do not ship"
        // was never told otherwise.
        if ($wasCancelled && $status !== 'cancelled') {
            $refused = store_order_reinstate($db, $orderId);
            if ($refused !== null) {
                $db->rollBack();
                store_fail($refused[0], $refused[1]);
            }
        }
        $db->prepare('update orders set fulfilment_status = ?,
                        fulfilled_at = case when ? = \'delivered\' and fulfilled_at is null then now() else fulfilled_at end
                      where id = ?')
           ->execute([$status, $status, $orderId]);
        if ($order['fulfilment_status'] !== $status) store_tracking_event($db, $orderId, $status);
        // An order cancelled by hand gets the same "do not ship" as one the
        // sweeper cancels. Its picking list may already be with the warehouse
        // (a cash order's said COLLECT CASH), and the cancellation is only
        // real there if the warehouse hears it. Queued only on the change, so
        // re-saving a cancelled order does not mail it again.
        if ($status === 'cancelled' && !$wasCancelled) store_fulfilment_cancelled($db, $orderId);
        // Tell the customer it is on its way. Only on 'shipped': 'packed' is an
        // internal state that means nothing to a shopper, and 'delivered' arrives
        // after they are holding the bag. The unique index makes this safe to call
        // again when an order is re-marked, which the admin screen allows.
        if ($status === 'shipped') store_queue_whatsapp($db, $orderId, 'shipped');
        // And ask what they thought, once it is actually in their hands. 'delivered'
        // is the only honest moment for this: a review invitation that arrives
        // while the order is still with the courier is asking someone to rate a
        // parcel they have not opened. The unique index on (order_id, kind) makes
        // re-marking an order safe — the admin screen allows it, and it must not
        // send a second invitation.
        if ($status === 'delivered') store_queue_whatsapp($db, $orderId, 'review');
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
    store_out(['ok' => true]);
}

// Settle (or un-settle) a cash order. The one narrow path that may touch
// payment_status, same as admin_set_cod_paid: card payments are confirmed by
// the bank's callback, never by a person with an admin session.
if ($r === 'cod_paid' && $method === 'POST') {
    $b = store_body();
    $id = (int)($b['order_id'] ?? 0);
    // PHP-04: no default and no cast. A body without a real boolean `paid` used
    // to settle the order as collected ((bool) of a missing key is true, and the
    // string "false" cast to true), which queues the warehouse "ship it" with no
    // cash handed over. The admin UI always sends a boolean (Orders.jsx settleCash).
    if (!array_key_exists('paid', $b) || !is_bool($b['paid'])) store_fail('invalid_paid');
    $paid = $b['paid'];
    $db->beginTransaction();
    try {
        $q = $db->prepare('select payment_method, payment_status, fulfilment_status from orders where id = ? for update');
        $q->execute([$id]);
        $o = $q->fetch();
        if (!$o) { $db->rollBack(); store_fail('order_not_found'); }
        if ($o['payment_method'] !== 'cod') { $db->rollBack(); store_fail('not_a_cash_order'); }
        // A CANCELLED order cannot be settled. Cancelling put its garments back
        // on the shelf and told the warehouse "do not ship"; marking the cash
        // paid would count a unit that is no longer held, and the books would
        // say the shop was paid for an order it has given up. The owner puts
        // the order back first (cancelled -> any other status reinstates its
        // stock), then settles it. 409, not 400: the request is right, the
        // order's state is not.
        if ($paid && $o['fulfilment_status'] === 'cancelled') {
            $db->rollBack();
            store_fail('order_cancelled', 409);
        }
        if (($paid && $o['payment_status'] !== 'pending')
            || (!$paid && $o['payment_status'] !== 'paid')) {
            $db->rollBack();
            store_fail($paid ? 'order_not_pending' : 'order_not_paid');
        }
        $db->prepare('update orders set payment_status = ?, paid_at = ? where id = ?')
           ->execute([$paid ? 'paid' : 'pending', $paid ? date('Y-m-d H:i:s') : null, $id]);
        // The invoice number for a cash order collected now, in this transaction (invoice-number.php).
        if ($paid) store_invoice_number_try($db, $id);
        // Cash collected is a settled outcome: the warehouse follow-up fires
        // exactly as it does when the bank confirms a card — except that an
        // order already shipped or delivered gets no "ship it" (COD-04). The
        // paid MARK is kept in every case: the money was collected.
        if ($paid) store_payment_settled($db, $id, 'paid', (string)$o['fulfilment_status']);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        // PHP-20: class and SQLSTATE only in the server log; the token stays generic.
        error_log('Sporta cod_paid failed: ' . get_class($e) . ' ' . (string)$e->getCode());
        store_fail('failed', 500);
    }
    $q2 = $db->prepare('select id, track_id, payment_status, paid_at from orders where id = ?');
    $q2->execute([$id]);
    store_out($q2->fetch());
}

// A card payment the bank took but the callback never reported.
//
// This is the one real gap the KNET flow leaves, and it is not hypothetical:
// KPG hands the result back through the CUSTOMER's browser, so a shopper who
// pays and then closes the tab, loses signal in a lift, or is bounced by a
// flaky redirect leaves the money captured at the bank and the order sitting
// at 'pending' — or at 'review', where callback.php parks anything it could
// not verify. Until now the admin had a warning telling them to check the KNET
// portal and NO control that could act on what they found there; cod_paid
// refuses cards by design, because an admin session must not be able to
// declare a card paid on a hunch.
//
// So: settling a card requires the bank's own payment id, typed in. That is
// the forcing function — you cannot fill it in without having opened the KNET
// portal and found the transaction. It is stored, and the status is recorded
// as MANUAL_BANK_CONFIRMED so a manual settlement can never be mistaken for
// the bank's own callback when the books are read later.
if ($r === 'card_settled' && $method === 'POST') {
    $b = store_body();
    $id  = (int)($b['order_id'] ?? 0);
    $ref = trim((string)($b['bank_reference'] ?? ''));
    // Long enough that it cannot be a shrug. KNET payment ids are numeric and
    // ~12 digits; this stays permissive about format because acquirers differ,
    // but not about the field being filled in.
    if (strlen($ref) < 6 || strlen($ref) > 60) store_fail('bank_reference_required');

    $db->beginTransaction();
    try {
        $q = $db->prepare('select payment_method, payment_status, fulfilment_status from orders where id = ? for update');
        $q->execute([$id]);
        $o = $q->fetch();
        if (!$o || $o['payment_method'] === 'cod' || $o['payment_status'] === 'paid') {
            $db->rollBack();
            if (!$o) store_fail('order_not_found');
            if ($o['payment_method'] === 'cod') store_fail('not_a_card_order');
            store_fail('order_already_paid');
        }
        // A CANCELLED card order cannot be settled by hand, for the reason
        // cod_paid gives: cancelling put its garment back on the shelf, and a
        // paid mark would sell a garment the shop no longer holds. The bank's
        // money is not lost — the order stays pending and the owner puts it back
        // (which claims the stock again, or refuses with out_of_stock), then
        // settles it. 409, the request is right and the order's state is not.
        if ($o['fulfilment_status'] === 'cancelled') {
            $db->rollBack();
            store_fail('order_cancelled', 409);
        }
        // A payment the owner refunded or voided in KPay and recorded here
        // (payment-records.php) is closed: settling it by hand would put it
        // back in revenue and mail "ship it".
        if (in_array($o['payment_status'], ['refunded', 'voided'], true)) {
            $db->rollBack();
            store_fail('order_refunded', 409);
        }
        // ONE BANK CAPTURE, ONE ORDER (PHP-01). The id is typed in by hand, so an
        // admin can copy another order's KNET payment id. Marking this order paid
        // on that capture would release its goods with no money behind them, and
        // nothing else stops it: cbk_paymentid has no unique key. Checked here,
        // inside the transaction and after this order's row lock; the order's own
        // id is excluded so re-recording its own id is not a conflict. 409, and the
        // rollback also undoes anything written so far in this transaction.
        $seenRef = $db->prepare('select id from orders where cbk_paymentid = ? and id <> ? limit 1');
        $seenRef->execute([$ref, $id]);
        if ($seenRef->fetchColumn() !== false) {
            $db->rollBack();
            store_fail('bank_reference_in_use', 409);
        }
        // THE TWIN CASE: an order that was never cancelled but whose hold ran
        // out. A card order nobody paid for within stock_hold_minutes has its
        // garments (and its discount uses) put back by the sweeper while it
        // stays 'pending', and a capture that arrives later is parked for
        // review for exactly that reason. The owner settling it here would
        // otherwise mark it paid and mail "ship it" with those units back on
        // sale — a paid order the shelf cannot fill, and the same units
        // sellable to someone else. So it claims them AGAIN, with checkout's
        // own guarded UPDATE, or is refused with out_of_stock_<slug>_<size>_<left>
        // (409): the bank's money is then the owner's to return, and nothing
        // is marked paid against a shelf that is empty.
        $refused = store_order_reclaim($db, $id);
        if ($refused !== null) {
            $db->rollBack();
            store_fail($refused[0], $refused[1]);
        }
        $db->prepare(
            "update orders set payment_status = 'paid', paid_at = ?,
                    cbk_status = 'MANUAL_BANK_CONFIRMED',
                    cbk_paymentid = ?, cbk_message = ?
              where id = ? and payment_status <> 'paid'"
        )->execute([
            date('Y-m-d H:i:s'),
            $ref,
            'settled in admin by ' . (string)($_SESSION['admin_email'] ?? '?'),
            $id,
        ]);
        // Same rule as cod_paid: no "ship it" for an order already out of the
        // shop or cancelled. The bank's money is still recorded above.
        // The invoice number, in this transaction: a bank-confirmed payment settled by hand (invoice-number.php).
        store_invoice_number_try($db, $id);
        store_payment_settled($db, $id, 'paid', (string)$o['fulfilment_status']);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        // PHP-20: class and SQLSTATE only in the server log; the token stays generic.
        error_log('Sporta card_settled failed: ' . get_class($e) . ' ' . (string)$e->getCode());
        store_fail('failed', 500);
    }
    $q2 = $db->prepare('select id, track_id, payment_status, paid_at, cbk_status, cbk_paymentid from orders where id = ?');
    $q2->execute([$id]);
    store_out($q2->fetch());
}

// ---------------------------------------------------------------- products
// The product editor. `sync` pushes the whole shipped catalogue; this is the
// single-row companion — add a piece, change a price, take one off sale.
// A yes/no switch from an admin request (PHP-13). The old reads were !empty(), so
// the string "false" switched a product, brand or slide ON and a request that left
// the key out switched it OFF. Only a real true/false (or 0/1, the way product_save
// reads its `active`) is accepted. Anything else is refused with invalid_<key>.
// $absent is the value used when the key is missing; null means "refuse a missing
// key" (a switch the admin always sends), and a value means "keep the old default"
// (a settings object the screen may send without every key).
function store_admin_switch(array $b, string $key, ?bool $absent = null): bool {
    if (!array_key_exists($key, $b)) {
        if ($absent === null) store_fail("invalid_{$key}");
        return $absent;
    }
    $raw = $b[$key];
    if (!is_bool($raw) && $raw !== 0 && $raw !== 1) store_fail("invalid_{$key}");
    return (bool)$raw;
}

// The spelling of a category the catalogue already uses. `$typed` is matched the way
// the column is (utf8mb4_unicode_ci: case and trailing spaces do not count) and the
// stored spelling wins; the most used one when the rows disagree. With `$mustExist`
// (a discount rule: a category no product carries would never apply, and the admin
// would show the rule as live) an unknown category is refused. Without it (a product,
// which may open a new category) the typed text is kept, trimmed.
//
// CATEGORIES-1202: a value equal (trimmed, ignoring case) to a SET-UP category's slug, English name or Arabic name
// (categories.php; the four built-ins when the owner has saved nothing) is that category: a product stores its SLUG,
// the key the shop's filter chips and /shop?category= use. A discount rule is matched by exact string against the
// products' own spelling (store_discounts_for), so for a rule the slug is settled below to the spelling the products
// carry, the same way a typed spelling always was.
function store_admin_category(PDO $db, mixed $typed, bool $mustExist): ?string {
    $t = trim(store_input_string($typed, 'category', 400));
    if ($t === '') return null;
    $setUp = store_categories_match($db, $t);
    if ($setUp !== null && !$mustExist) return $setUp;
    if ($setUp !== null) $t = $setUp;
    $q =$db->prepare('select category from products where category = ? group by category order by count(*) desc limit 1');
    $q->execute([$t]);
    $found = $q->fetchColumn();
    if ($found !== false && $found !== null && $found !== '') return (string)$found;
    if ($mustExist) store_fail('unknown_category');
    if (mb_strlen($t) > 40) store_fail('too_long_category');
    return $t;
}

if ($r === 'products_all') {
    require_once __DIR__ . '/fabric.php';
    $rows = $db->query(
        'select id, slug, name_en, name_ar, desc_en, desc_ar, price, sale_price,
                sale_starts_at, sale_ends_at, featured, featured_sort, category, brand_slug,
                image, images, active
           from products order by id desc'
    )->fetchAll();
    // The composition as a list, the same shape the public products API sends (fabric.php). Read by its own query, and only
    // once the migration (fabric.mysql.sql) has run, so a database without the column never sees a query that names it.
    $fabricBySlug = store_column_exists($db, 'products', 'fabric')
        ? $db->query('select slug, fabric from products where fabric is not null')->fetchAll(PDO::FETCH_KEY_PAIR)
        : [];
    foreach ($rows as &$fr) $fr['fabric'] = store_fabric_decode($fabricBySlug[$fr['slug']] ?? null);
    unset($fr);
    // The cut a product is made in (fit.mysql.sql): null is automatic. Its own query, only once the column exists.
    require_once __DIR__ . '/fit-cut.php';
    $cutBySlug = store_column_exists($db, 'products', 'fit_cut')
        ? $db->query('select slug, fit_cut from products where fit_cut is not null')->fetchAll(PDO::FETCH_KEY_PAIR)
        : [];
    foreach ($rows as &$fc) $fc['fit_cut'] = store_fit_cut_decode($cutBySlug[$fc['slug']] ?? null);
    unset($fc);
    // Which products the shop LISTS, and what each hidden one lacks (product-listable.php: name, price, SKU, photo). Added to every row; the
    // admin's product editor ignores keys it does not know, and the Catalogue screen's "Hidden from the shop" list reads them.
    require_once __DIR__ . '/product-listable.php';
    $slugs = array_column($rows, 'slug');
    $photos = store_product_photo_slugs($slugs);
    $skus = store_product_sku_slugs($db, $slugs);
    foreach ($rows as &$row) {
        $row['hidden_reasons'] = store_product_hidden_reasons($row, $photos, $skus);
        $row['listed'] = (int)$row['active'] === 1 && $row['hidden_reasons'] === [];
        // Warnings only (product-listable.php): what is missing without hiding the product. Never changes `listed`.
        $row['missing_values'] = store_product_missing_values($row);
    }
    unset($row);
    store_out($rows);
}

// Lossless product-photo upload. The browser sends the original bytes as a
// data URL and this route writes those bytes unchanged: no canvas, resize or
// quality setting touches them. SVG is deliberately excluded because an SVG
// served from our own origin can contain active content.
if ($r === 'product_image_upload' && $method === 'POST') {
    // The read limit must match the checks below (review 2026-12-09, major): with the 16 MiB default a 13 to 25 MB original was refused
    // with request_too_large before the 25 MiB check could see it.
    // REVIEW 2026-12-09 (second review, major): a 25 MiB original is about 34 MiB of JSON text, and the text, its decoded copy and the bytes
    // together run past PHP's 128 MB memory_limit on the live server (a 24 MiB file died with "Allowed memory size exhausted", a fatal
    // 500 with no JSON). This one route needs room for those copies, so it raises its own limit (the rest of the site keeps the default),
    // and the body is released before the image is decoded.
    ini_set('memory_limit', '256M');
    $b = store_body(34 * 1024 * 1024);
    $data = (string)($b['data'] ?? '');
    $name = (string)($b['name'] ?? 'product-image');
    unset($b);
    // 25 MiB of file = about 34 MiB of base64 text (4/3), plus the "data:image/...;base64," prefix.
    if (strlen($data) > 34 * 1024 * 1024) store_fail('image_too_large', 413);
    if (!preg_match('#^data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$#', $data, $m)) {
        store_fail('image_bad_format');
    }
    unset($data);
    $bytes = base64_decode($m[2], true);
    if ($bytes === false || $bytes === '' || strlen($bytes) > 25 * 1024 * 1024) {
        store_fail('image_too_large', 413);
    }
    $info = @getimagesizefromstring($bytes);
    $mime = is_array($info) ? (string)($info['mime'] ?? '') : '';
    $ext = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp'][$mime] ?? null;
    if ($ext === null || $mime !== $m[1]) store_fail('image_not_an_image');
    unset($m); // after its last use (the MIME check above reads $m[1]); an earlier unset refused every valid upload (review 2026-12-09, F2)

    // Only a header with no usable size is refused (photo-limits.php). No pixel cap: uploads are written unchanged.
    require_once __DIR__ . '/photo-limits.php';
    if (!store_photo_size_ok((int)$info[0], (int)$info[1])) store_fail('image_bad_format');
    $width = (int)$info[0];
    $height = (int)$info[1];

    $stem = strtolower(pathinfo($name, PATHINFO_FILENAME));
    $stem = trim((string)preg_replace('/[^a-z0-9]+/', '-', $stem), '-');
    if ($stem === '') $stem = 'product-image';
    $stem = substr($stem, 0, 60);
    $relativeDir = '/images/products';
    $targetDir = dirname(__DIR__) . $relativeDir;
    if (!is_dir($targetDir) && !@mkdir($targetDir, 0755, true) && !is_dir($targetDir)) {
        store_fail('image_storage_unavailable', 500);
    }
    // Even though the MIME signature and fixed extension already exclude PHP,
    // make this directory non-executable at Apache too. A future upload change
    // must not accidentally turn product media into application code.
    $guard = "Options -Indexes\n<FilesMatch \"\\.(php|phtml|phar|cgi|pl|py|sh)$\">\n  Require all denied\n</FilesMatch>\n";
    if (!is_file($targetDir . '/.htaccess')) @file_put_contents($targetDir . '/.htaccess', $guard, LOCK_EX);
    $file = $stem . '-' . bin2hex(random_bytes(5)) . '.' . $ext;
    $target = $targetDir . '/' . $file;
    if (@file_put_contents($target, $bytes, LOCK_EX) !== strlen($bytes)) {
        @unlink($target);
        store_fail('image_write_failed', 500);
    }
    @chmod($target, 0644);
    store_out([
        'path' => $relativeDir . '/' . $file,
        'width' => (int)$info[0],
        'height' => (int)$info[1],
        'bytes' => strlen($bytes),
        'mime' => $mime,
    ]);
}

// THE PHOTO LIBRARY (photo-library.php): the photographs on disk, read; renamed with every product that
// shows them repointed; removed only when no product shows them. Uploads stay in product_image_upload.
if ($r === 'photo_list' && $method === 'GET') {
    require_once __DIR__ . '/photo-library.php';
    store_out(['photos' => photo_list($db, dirname(__DIR__) . '/images/products')]);
}
if (($r === 'photo_rename' || $r === 'photo_delete') && $method === 'POST') {
    require_once __DIR__ . '/photo-library.php';
    $b = store_body();
    $dir = dirname(__DIR__) . '/images/products';
    try {
        if ($r === 'photo_rename') {
            store_out(photo_rename($db, $dir, $b['from'] ?? null, $b['to'] ?? null));
        }
        photo_delete($db, $dir, $b['name'] ?? null);
        store_out(['deleted' => true, 'name' => (string)($b['name'] ?? '')]);
    } catch (PhotoInUse $e) {
        store_out(['error' => 'photo_in_use', 'products' => $e->slugs], 409);
    } catch (RuntimeException $e) {
        $code = $e->getMessage();
        store_fail($code, match ($code) {
            'photo_not_found' => 404,
            'photo_name_taken' => 409,
            'photo_rename_failed', 'photo_delete_failed' => 500,
            default => 400,
        });
    }
}

if ($r === 'product_save' && $method === 'POST') {
    $b = store_body();
    $rawId = $b['id'] ?? 0;
    if (!is_int($rawId) && !(is_string($rawId) && preg_match('/^[0-9]{1,10}$/D', $rawId))) {
        store_fail('invalid_product_id');
    }
    $id = (int)$rawId;
    if ($id < 0 || $id > 4294967295) store_fail('invalid_product_id');
    $slug = store_slug(store_input_string($b['slug'] ?? null, 'slug', 160));
    if ($slug === '' || strlen($slug) > 80) store_fail('invalid_slug');
    $nameEn = store_text($b['name_en'] ?? null, 'name_en', 1, 160);
    $nameAr = store_text($b['name_ar'] ?? null, 'name_ar', 1, 160);
    // THE PRICE IS MONEY. Same three-decimal discipline the order path uses:
    // KWD has exactly three, and a price that arrives as 10.5 must be stored
    // as 10.500 or the fils quietly disappear.
    $price = store_product_money($b['price'] ?? null, 'price');
    // The cut (fit.mysql.sql). Absent or null = automatic (the key is left as it is when the request does not name it).
    require_once __DIR__ . '/fit-cut.php';
    $fitSent = array_key_exists('fit_cut', $b);
    [$fitCut, $fitErr] = store_fit_cut_input($b['fit_cut'] ?? null);
    if ($fitErr !== null) store_fail($fitErr);
    $active = array_key_exists('active', $b) ? $b['active'] : true;
    if (!is_bool($active) && $active !== 0 && $active !== 1) store_fail('invalid_active');
    $active = (int)(bool)$active;

    // The sale price. Optional, and only meaningful BELOW the list price — a
    // "sale" above it would quietly overcharge, which is the kind of mistake
    // nobody reports because the customer just leaves. Refused here rather
    // than ignored at read time, so the admin says so instead of saving
    // something that does nothing.
    $salePrice = $b['sale_price'] ?? null;
    if ($salePrice === '' || $salePrice === null) {
        $salePrice = null;
        $saleFrom = $saleTo = null;
    } else {
        $salePrice = store_product_money($salePrice, 'sale_price');
        if ($salePrice >= (float)$price)  store_fail('sale_not_lower');
        $saleFrom = store_datetime($b['sale_starts_at'] ?? null);
        $saleTo   = store_datetime($b['sale_ends_at'] ?? null);
        if ($saleFrom !== null && $saleTo !== null && $saleFrom > $saleTo) store_fail('sale_dates_backwards');
    }
    $featured = array_key_exists('featured', $b) ? $b['featured'] : false;
    if (!is_bool($featured) && $featured !== 0 && $featured !== 1) store_fail('invalid_featured');
    $featured = (int)(bool)$featured;
    $rawFeaturedSort = $b['featured_sort'] ?? 0;
    if (!is_int($rawFeaturedSort)
        && !(is_string($rawFeaturedSort) && preg_match('/^[0-9]{1,6}$/D', $rawFeaturedSort))) {
        store_fail('invalid_featured_sort');
    }
    $featuredSort = (int)$rawFeaturedSort;
    if ($featuredSort > 100000) store_fail('invalid_featured_sort');

    // WHICH BRAND MADE IT. Checked against the brands table rather than stored
    // as typed: a slug with a typo would silently show no brand on the product
    // page, and "the logo did not appear" is a much harder thing to diagnose
    // than a save that refused. Empty clears it, which is how a product goes
    // back to having no brand.
    // EXTRA PHOTOGRAPHS, as a comma-separated list of same-origin paths.
    // store_internal_href is the same gate the hero buttons pass: a leading //
    // is a HOSTNAME, not a path, so an off-site URL cannot be spelled here.
    // Blank entries are dropped rather than becoming empty <img> tags.
    $extraImages = null;
    $rawImages = trim((string)($b['images'] ?? ''));
    if ($rawImages !== '') {
        $clean = [];
        foreach (explode(',', $rawImages) as $one) {
            $one = trim($one);
            if ($one === '') continue;
            $clean[] = store_internal_href($one);
        }
        $extraImages = $clean ? implode(',', $clean) : null;
    }

    $mainImage = trim((string)($b['image'] ?? ''));
    $mainImage = $mainImage === '' ? null : store_internal_href($mainImage);

    $brandSlug = trim((string)($b['brand_slug'] ?? ''));
    if ($brandSlug === '') {
        $brandSlug = null;
    } else {
        $q = $db->prepare('select 1 from brands where slug = ?');
        $q->execute([$brandSlug]);
        if (!$q->fetchColumn()) store_fail('unknown_brand');
        // PHP-17: brands.slug is varchar(80) but products.brand_slug is varchar(64).
        // A brand slug of 65-80 characters existed, passed the check above, and then
        // failed the UPDATE in strict mode as a generic 500. Same token and limit as
        // brand_assign, refused before any write.
        if (strlen($brandSlug) > 64) store_fail('brand_slug_too_long');
    }

    // THE CATEGORY IS THE STOREFRONT'S FILTER KEY AND THE DISCOUNT RULES' MATCH KEY,
    // compared as an exact string by both. "Men" typed over the shop's "men" saved
    // fine and then dropped the piece out of /shop?category=men and out of every
    // rule aimed at the category: store_admin_category() settles it to the spelling
    // the catalogue already uses. A category over the column's 40 characters is
    // refused, not cut.
    $category = store_admin_category($db, $b['category'] ?? null, false);

    // DESCRIPTIONS ARE NEVER CUT IN SILENCE. store_opt() keeps 280 characters, and a
    // longer text used to be saved "successfully" minus its tail (the editor's own
    // input allows 2000). A text that is longer AND different from what is stored
    // is refused with a token the admin shows; a long one already stored (a catalogue
    // sync wrote it) passes through untouched, so an unrelated price edit is never
    // blocked by it.
    $oldRow = null;
    if ($id > 0) {
        $o = $db->prepare('select slug, desc_en, desc_ar from products where id = ?');
        $o->execute([$id]);
        $oldRow = $o->fetch() ?: null;
    }
    $desc = [];
    foreach (['desc_en', 'desc_ar'] as $key) {
        $typed = trim(store_input_string($b[$key] ?? null, 'text'));
        if ($typed !== '' && mb_strlen($typed) > 280) {
            if ($oldRow !== null && $typed === trim((string)$oldRow[$key])) { $desc[$key] = $typed; continue; }
            store_fail("too_long_{$key}");
        }
        $desc[$key] = $typed === '' ? null : $typed;
    }

    // The cut needs the column (fit.mysql.sql). Asked for and missing: refused, never silently dropped.
    $fitColumn = store_column_exists($db, 'products', 'fit_cut');
    if ($fitSent && $fitCut !== null && !$fitColumn) store_fail('fit_not_migrated', 409);
    try {
        if ($id > 0) {
            $db->beginTransaction();
            $db->prepare(
                'update products set slug = ?, name_en = ?, name_ar = ?, desc_en = ?, desc_ar = ?,
                        price = ?, sale_price = ?, sale_starts_at = ?, sale_ends_at = ?,
                        featured = ?, featured_sort = ?, category = ?, brand_slug = ?, image = ?, images = ?, active = ?
                  where id = ?'
            )->execute([$slug, $nameEn, $nameAr, $desc['desc_en'],
                        $desc['desc_ar'], $price, $salePrice, $saleFrom, $saleTo,
                        $featured, $featuredSort, $category, $brandSlug,
                        $mainImage, $extraImages, $active, $id]);
            if ($fitSent && $fitColumn) $db->prepare('update products set fit_cut = ? where id = ?')->execute([$fitCut, $id]);
            // THE SIZES AND STOCK FOLLOW THE SLUG. product_variants is keyed on the
            // slug (no foreign key), so renaming a product left its sizes behind: the
            // public stock list lost them, the admin Stock screen lost them, and the
            // product could then be ordered with no size at all. Moved in the same
            // transaction as the rename.
            if ($oldRow !== null && (string)$oldRow['slug'] !== $slug) {
                $db->prepare('update product_variants set slug = ? where slug = ?')->execute([$slug, (string)$oldRow['slug']]);
            }
            $db->commit();
        } else {
            $db->prepare(
                'insert into products (slug, name_en, name_ar, desc_en, desc_ar, price, sale_price,
                        sale_starts_at, sale_ends_at, featured, featured_sort, category, brand_slug,
                        image, images, active)
                 values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([$slug, $nameEn, $nameAr, $desc['desc_en'],
                        $desc['desc_ar'], $price, $salePrice, $saleFrom, $saleTo,
                        $featured, $featuredSort, $category, $brandSlug,
                        $mainImage, $extraImages, $active]);
            $id = (int)$db->lastInsertId();
            if ($fitSent && $fitColumn) $db->prepare('update products set fit_cut = ? where id = ?')->execute([$fitCut, $id]);
        }
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        if (str_contains($e->getMessage(), 'Duplicate')) store_fail('slug_taken');
        throw $e;
    }
    $q = $db->prepare('select id, slug, name_en, name_ar, desc_en, desc_ar, price, sale_price,
                sale_starts_at, sale_ends_at, featured, featured_sort, category, brand_slug, image,
                images, active from products where id = ?');
    $q->execute([$id]);
    // PHP-10: an id that names no row (a stale editor tab after the product was
    // deleted) wrote nothing, and used to answer 200 with JSON false, which the
    // screen showed as saved. Say so instead.
    $row = $q->fetch();
    if (!$row) store_fail('product_not_found', 404);
    // The cut, read back the same way products_all reads it (null when the column is not there yet).
    $row['fit_cut'] = null;
    if ($fitColumn) {
        $fq = $db->prepare('select fit_cut from products where id = ?');
        $fq->execute([$id]);
        $row['fit_cut'] = store_fit_cut_decode($fq->fetchColumn() ?: null);
    }
    store_out($row);
}

// Take a product off sale. NOT a delete: order_items point at products by id,
// and a shop that deletes a sold product loses the line on every invoice that
// ever contained it. `active = 0` hides it from the storefront and keeps the
// history intact — the same reasoning as brands.
if ($r === 'product_active' && $method === 'POST') {
    $b = store_body();
    $id = (int)($b['id'] ?? 0);
    // PHP-13: a missing or non-boolean `active` is refused, not read as OFF.
    $db->prepare('update products set active = ? where id = ?')
       ->execute([store_admin_switch($b, 'active') ? 1 : 0, $id]);
    $q = $db->prepare('select id, slug, active from products where id = ?');
    $q->execute([$id]);
    $row = $q->fetch();
    if (!$row) store_fail('product_not_found');
    store_out($row);
}

// Remove a product for good, and only when nothing depends on it. The database
// already refuses the dangerous cases (order_items.product_id and the stock
// movements' sku are RESTRICT foreign keys). These checks run first so the admin
// is told WHICH rule applies, and the row lock on the sizes stops a stock change
// made meanwhile from being deleted unseen. A refusal is 409 and the screen offers
// "turn it off" (product_active), which hides the product and keeps its history.
// The sizes go in the same transaction. Photos are files and stay where they are.
if ($r === 'product_delete' && $method === 'POST') {
    $b = store_body();
    $rawId = $b['id'] ?? 0;
    if (!is_int($rawId) && !(is_string($rawId) && preg_match('/^[0-9]{1,10}$/D', $rawId))) {
        store_fail('invalid_product_id');
    }
    $id = (int)$rawId;
    if ($id < 1 || $id > 4294967295) store_fail('invalid_product_id');
    $refuse = static function (PDO $db, string $token): never {
        if ($db->inTransaction()) $db->rollBack();
        store_fail($token, 409);
    };
    try {
        $db->beginTransaction();
        $q = $db->prepare('select id, slug from products where id = ? for update');
        $q->execute([$id]);
        $row = $q->fetch();
        if (!$row) {
            $db->rollBack();
            store_fail('product_not_found', 404);
        }
        $slug = (string)$row['slug'];
        $sz = $db->prepare('select count(*) as n, coalesce(sum(stock), 0) as units from product_variants where slug = ? for update');
        $sz->execute([$slug]);
        $sizes = $sz->fetch();
        if ((int)$sizes['units'] > 0) $refuse($db, 'product_has_stock');
        $ord = $db->prepare('select count(*) from order_items where product_id = ?');
        $ord->execute([$id]);
        if ((int)$ord->fetchColumn() > 0) $refuse($db, 'product_in_orders');
        $hist = $db->prepare('select count(*) from inventory_movements m
                                join product_variants v on v.sku = m.sku where v.slug = ?');
        $hist->execute([$slug]);
        if ((int)$hist->fetchColumn() > 0) $refuse($db, 'product_has_stock_history');
        $db->prepare('delete from product_variants where slug = ?')->execute([$slug]);
        $db->prepare('delete from products where id = ?')->execute([$id]);
        $db->commit();
    } catch (PDOException $e) {
        if ($db->inTransaction()) $db->rollBack();
        if ((string)$e->getCode() === '23000') store_fail('product_in_use', 409);
        throw $e;
    }
    store_out(['id' => $id, 'slug' => $slug, 'deleted' => true, 'sizes_removed' => (int)$sizes['n']]);
}

// ------------------------------------------------------------------ brands
// The admin sees EVERY brand, disabled ones included — a switch you cannot
// see is a switch you cannot turn back on.
//
// Each row also says how many products carry it: `products` counts every one
// (shown or hidden — the number brand_delete's 409 brand_in_use is about) and
// `products_active` only the listed ones (the number a shopper will find at
// /shop?brand=<slug>, which is the same figure the public ?r=brands sends).
// Without them a brand with nothing behind it looks exactly like one with
// forty products, and the home strip was sending shoppers to six empty pages.
// One grouped pass over products, LEFT-joined so an unused brand reads 0.
if ($r === 'brands') {
    $rows = $db->query(
        'select b.id, b.slug, b.name_en, b.name_ar, b.logo, b.active, b.sort,
                coalesce(c.n, 0) as products, coalesce(c.n_active, 0) as products_active
           from brands b
           left join (select brand_slug, count(*) as n,
                             sum(case when active = 1 then 1 else 0 end) as n_active
                        from products
                       where brand_slug is not null
                       group by brand_slug) c on c.brand_slug = b.slug
          order by b.sort, b.name_en'
    )->fetchAll();
    // sum() comes back as a DECIMAL, i.e. a string through PDO; the admin
    // compares these to 0, and "0" is truthy in JavaScript.
    foreach ($rows as &$row) {
        $row['products'] = (int)$row['products'];
        $row['products_active'] = (int)$row['products_active'];
    }
    unset($row);
    store_out($rows);
}

// Every product, as the brand screen needs it to tag them: who makes it, and
// enough to recognise it by (names, category, shown or hidden). Not
// products_all — that carries both descriptions, every image path and the sale
// fields for all 46 rows, none of which a "which brand is this?" list uses —
// and not products_state, which has no names. No prices and no costs: this
// screen has no business with either.
if ($r === 'brand_products') {
    $rows = $db->query(
        'select slug, name_en, name_ar, brand_slug, active, category
           from products order by name_en, slug'
    )->fetchAll();
    foreach ($rows as &$row) $row['active'] = (int)$row['active'];
    unset($row);
    store_out($rows);
}

// Tag many products with one brand at once — or untag them (brand_slug null).
//
// This exists because the only other way is the product editor, one product
// at a time: the live catalogue had ONE of 46 products tagged, so every brand
// but one led to an empty shop page, and fixing that meant 45 trips through a
// form that also re-saves the price, the sale and the photos of each product.
// This route touches the brand column and nothing else.
//
// Body: {brand_slug: "<slug>" | null, products: ["<product slug>", …]}
//   - brand_slug must name a row in brands, shown or hidden (tagging ahead of
//     switching a brand on is a reasonable order of work) → else unknown_brand.
//     null clears. "" clears too, the same as product_save, because "" is what
//     a "No brand" option in a <select> sends. Whitespace only ("   ") is
//     NOT a clear: it names no brand → unknown_brand. The key itself must be
//     present: a client that forgot it must not untag 200 products by accident.
//   - products: a JSON array of 1–200 strings → else bad_request. Unknown
//     slugs are SKIPPED and counted, not refused: the list is typically built
//     from a screen that can be a few minutes stale, and one product deleted
//     meanwhile should not throw away the other 30 ticks.
//     "Unknown" is decided by the database's own comparison (the column's
//     collation), so a known product in another case is not counted skipped.
// Reply: {updated: <rows whose brand actually changed>, skipped: <unknown>}.
// `updated` is MySQL's affected-rows, so re-tagging a product with the brand
// it already has counts 0 — the honest number for "what did this change".
//
// Logged to admin_activity_log by the shutdown hook above ($activityActions).
if ($r === 'brand_assign' && $method === 'POST') {
    // 200 slugs of at most 80 characters is ~17 kB of JSON; 64 KiB is room
    // for that and nothing like the 16 MiB default meant for photo uploads.
    $b = store_body(64 * 1024);

    if (!array_key_exists('brand_slug', $b)) store_fail('bad_request');
    $want = $b['brand_slug'];
    if ($want !== null && !is_string($want)) store_fail('bad_request');
    $brandSlug = null;
    // Only null and exactly "" clear. "   " is not a "No brand" option, it is
    // a padded field, and it must not untag 200 products: it names no brand.
    if ($want !== null && $want !== '') {
        if (trim($want) === '') store_fail('unknown_brand');
        $q = $db->prepare('select slug from brands where slug = ?');
        $q->execute([trim($want)]);
        $found = $q->fetchColumn();
        if ($found === false) store_fail('unknown_brand');
        // The brand's own spelling, not the request's: the column is compared
        // case-insensitively, and the stored tag should match the brand row.
        $brandSlug = (string)$found;
        // brands.slug is varchar(80) but products.brand_slug is varchar(64).
        // A longer slug cannot be stored on a product at all (strict mode
        // refuses it, a lax server would truncate it into a tag that matches
        // no brand), so say so rather than 500.
        if (strlen($brandSlug) > 64) store_fail('brand_slug_too_long');
    }

    $list = $b['products'] ?? null;
    if (!is_array($list) || !array_is_list($list) || count($list) < 1 || count($list) > 200) {
        store_fail('bad_request');
    }
    foreach ($list as $s) {
        if (!is_string($s)) store_fail('bad_request');
    }
    // Exact duplicates would otherwise be counted twice.
    $slugs = array_values(array_unique($list));

    // Which product each requested slug names, as the DATABASE compares them.
    // products.slug is utf8mb4_unicode_ci: case, accents and trailing spaces
    // do not count, so "VANQUISH-TANK-NAVY" and "vanquish-tank-navy " both
    // name vanquish-tank-navy and the UPDATE below tags it. Comparing in PHP
    // would call them unknown and report them as skipped. One statement, one
    // unique-index lookup per slug: a row per request, the stored slug or NULL.
    $q = $db->prepare(implode(' union all ',
        array_fill(0, count($slugs), 'select (select slug from products where slug = ? limit 1) as m')));
    $q->execute($slugs);
    $matched = $q->fetchAll(PDO::FETCH_COLUMN);
    $known = array_values(array_unique(array_filter($matched, fn($m) => $m !== null)));
    $skipped = count(array_filter($matched, fn($m) => $m === null));

    $updated = 0;
    if ($known) {
        // ONE statement, every value bound: the slugs are the stored ones just
        // read back, so the update cannot reach a row the select did not see.
        $marks = implode(',', array_fill(0, count($known), '?'));
        $u = $db->prepare("update products set brand_slug = ? where slug in ($marks)");
        $u->execute(array_merge([$brandSlug], $known));
        $updated = $u->rowCount();
    }
    store_out(['updated' => $updated, 'skipped' => $skipped]);
}

// Sets, or clears, the fabric composition of ONE product (fabric.php has the rules).
// Body: {slug, fabric: [{material, percent?}, ...]}. An empty list clears it. Every rule is checked by
// store_fabric_parse() before a write, so a half-filled or wrong composition never reaches the row.
// Logged by the shutdown hook ($activityActions): the action name only.
if ($r === 'product_fabric_save' && $method === 'POST') {
    require_once __DIR__ . '/fabric.php';
    $b = store_body(8192);
    $slug = store_slug(store_input_string($b['slug'] ?? null, 'slug', 160));
    if ($slug === '' || strlen($slug) > 80) store_fail('invalid_slug');
    if (!array_key_exists('fabric', $b)) store_fail('bad_request');
    // Before the migration (fabric.mysql.sql) there is no column to write: say so, rather than fail with an SQL error.
    if (!store_column_exists($db, 'products', 'fabric')) store_fail('fabric_not_migrated', 409);
    $canon = store_fabric_parse($b['fabric']);
    $q = $db->prepare('select slug from products where slug = ? limit 1');
    $q->execute([$slug]);
    $found = $q->fetchColumn();
    if ($found === false) store_fail('product_not_found', 404);
    $u = $db->prepare('update products set fabric = ? where slug = ?');
    $u->execute([$canon, (string)$found]);
    store_out(['slug' => (string)$found, 'fabric' => store_fabric_decode($canon)]);
}

// Create or rename a brand. One route for both: the admin screen has one form
// and the difference is whether an id came with it.
if ($r === 'brand_save' && $method === 'POST') {
    $b = store_body();
    $id = (int)($b['id'] ?? 0);
    $nameEn = store_text($b['name_en'] ?? null, 'name_en', 1, 80);
    $nameAr = store_text($b['name_ar'] ?? null, 'name_ar', 1, 80);
    // A RENAME KEEPS THE WEB NAME. Products point at a brand by its slug, so a slug
    // derived afresh from a new English name (the old behaviour whenever the form sent
    // no slug) silently detached every product: no brand on the product page, and the
    // brand dropped out of the public list for having no products. An edit with no
    // slug keeps the stored one; an explicit new slug is carried to the products below.
    $oldSlug = null;
    if ($id > 0) {
        $o = $db->prepare('select slug from brands where id = ?');
        $o->execute([$id]);
        $f = $o->fetchColumn();
        $oldSlug = $f === false ? null : (string)$f;
    }
    $typedSlug = store_slug((string)($b['slug'] ?? ''));
    $slug = $typedSlug !== '' ? $typedSlug : ($oldSlug ?? store_slug($nameEn));
    if ($slug === '') store_fail('invalid_slug');
    $sort = (int)($b['sort'] ?? 0);
    // PHP-14: brands.sort is a signed 32-bit int. A bigger number reached the
    // column and failed as a generic 500, so it is refused by name instead.
    if ($sort < -2147483648 || $sort > 2147483647) store_fail('invalid_sort');
    // Absent means "leave the logo alone"; empty string means "remove it".
    $hasLogo = array_key_exists('logo', $b);
    $logo = $hasLogo ? store_data_image($b['logo']) : null;

    try {
        if ($id > 0) {
            $moved = $oldSlug !== null && strcasecmp($oldSlug, $slug) !== 0;
            // products.brand_slug is varchar(64), brands.slug varchar(80): a longer new
            // slug could not be stored on the products that carry the brand.
            if ($moved && strlen($slug) > 64) {
                $n = $db->prepare('select count(*) from products where brand_slug = ?');
                $n->execute([$oldSlug]);
                if ((int)$n->fetchColumn() > 0) store_fail('brand_slug_too_long');
            }
            $db->beginTransaction();
            $sql = 'update brands set slug = ?, name_en = ?, name_ar = ?, sort = ?'
                 . ($hasLogo ? ', logo = ?' : '') . ' where id = ?';
            $args = $hasLogo ? [$slug, $nameEn, $nameAr, $sort, $logo, $id]
                             : [$slug, $nameEn, $nameAr, $sort, $id];
            $db->prepare($sql)->execute($args);
            if ($moved) $db->prepare('update products set brand_slug = ? where brand_slug = ?')->execute([$slug, $oldSlug]);
            $db->commit();
        } else {
            $db->prepare('insert into brands (slug, name_en, name_ar, logo, sort) values (?, ?, ?, ?, ?)')
               ->execute([$slug, $nameEn, $nameAr, $logo, $sort]);
            $id = (int)$db->lastInsertId();
        }
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        // The slug is unique, and two brands with one slug is a storefront
        // filter that shows the wrong things — name the clash, do not 500.
        if (str_contains($e->getMessage(), 'Duplicate')) store_fail('slug_taken');
        throw $e;
    }
    $q = $db->prepare('select id, slug, name_en, name_ar, logo, active, sort from brands where id = ?');
    $q->execute([$id]);
    store_out($q->fetch());
}

// Remove a brand for good. This used to not exist: "a brand with orders behind
// it is history". The rule is kept, narrowed to what can actually be checked:
// a brand that any product still points at (shown or hidden) is refused with
// 409 brand_in_use, because deleting it would leave those products with a brand
// that no longer exists and a storefront filter that shows nothing. Orders keep
// their own copy of the item name, so an unused brand has nothing behind it.
// Hiding stays the reversible answer for a brand that is in use.
if ($r === 'brand_delete' && $method === 'POST') {
    $b = store_body();
    $id = (int)($b['id'] ?? 0);
    $q = $db->prepare('select id, slug from brands where id = ?');
    $q->execute([$id]);
    $row = $q->fetch();
    if (!$row) store_fail('brand_not_found', 404);
    // PHP-11: only a missing products.brand_slug column means nothing can point at
    // the brand. Any other failure of the count now propagates, instead of being
    // read as "not in use" and deleting a brand that products still carry.
    $inUse = 0;
    if (store_column_exists($db, 'products', 'brand_slug')) {
        $n = $db->prepare('select count(*) from products where brand_slug = ?');
        $n->execute([$row['slug']]);
        $inUse = (int)$n->fetchColumn();
    }
    if ($inUse > 0) store_fail('brand_in_use', 409);
    $db->prepare('delete from brands where id = ?')->execute([$id]);
    store_out(['id' => $id, 'deleted' => true]);
}

// Show it, or stop showing it: the reversible alternative to brand_delete, and
// the only option for a brand that products still use.
if ($r === 'brand_active' && $method === 'POST') {
    $b = store_body();
    $id = (int)($b['id'] ?? 0);
    // PHP-13: a missing or non-boolean `active` is refused, not read as hidden.
    $on = store_admin_switch($b, 'active');
    $db->prepare('update brands set active = ? where id = ?')->execute([$on ? 1 : 0, $id]);
    $q = $db->prepare('select id, slug, active from brands where id = ?');
    $q->execute([$id]);
    $row = $q->fetch();
    if (!$row) store_fail('brand_not_found');
    store_out($row);
}

if ($r === 'customer' && $method === 'POST') {
    $b = store_body();
    $id = (int)($b['order_id'] ?? 0);
    if ($id < 1) store_fail('invalid_order');
    // Column allowlist — an admin edits the delivery details, not the money.
    // Apply the same bounds as checkout. The database columns are the final
    // safety net, but relying on truncation there can silently turn an address
    // into a different address.
    $limits = [
        'customer_name'        => [2, 80],
        'customer_area'        => [2, 60],
        'customer_block'       => [1, 12],
        'customer_street'      => [1, 40],
        'customer_building'    => [1, 24],
        'customer_floor'       => [1, 16],
        'customer_flat'        => [1, 16],
        'customer_note'        => [1, 280],
    ];
    $allowed = array_merge(array_keys($limits), ['customer_phone', 'customer_governorate']);
    $sets = []; $args = [];
    foreach (($b['fields'] ?? []) as $k => $v) {
        if (!in_array($k, $allowed, true)) continue;
        $value = trim(preg_replace('/[\x00-\x1F\x7F]/u', '', (string)$v) ?? '');
        if ($k === 'customer_phone' && $value !== '') {
            $value = store_phone($value);
            if ($value === null) store_fail('invalid_phone');
        } elseif ($k === 'customer_governorate' && $value !== '') {
            if (!in_array($value, STORE_GOVERNORATES, true)) store_fail('invalid_governorate');
        } elseif (isset($limits[$k]) && $value !== '') {
            [$min, $max] = $limits[$k];
            $length = mb_strlen($value);
            if ($length < $min) store_fail('invalid_' . substr($k, 9));
            if ($length > $max) store_fail('too_long_' . substr($k, 9));
        }
        $sets[] = "`$k` = ?";
        $args[] = $value === '' ? null : $value;
    }
    if (!$sets) store_fail('nothing_to_update');
    $args[] = $id;
    // The order's row lock first, as every writer of what the warehouse is told does (see cron-fulfilment.php, LOCK ORDER), so
    // the "before" row, the edit and the rewrite of the unsent list are one consistent step.
    $db->beginTransaction();
    try {
        $lock = $db->prepare('select * from orders where id = ? for update');
        $lock->execute([$id]);
        $before = $lock->fetch(PDO::FETCH_ASSOC);
        if (!$before) { $db->rollBack(); store_fail('order_not_found', 404); }
        $q = $db->prepare('update orders set ' . implode(', ', $sets) . ' where id = ?');
        $q->execute($args);
        // G5: a NEW picking list not yet sent to the logistics company carries the address it was queued with. Rebuild it from the
        // order as it now stands (the same builder that queued it), so the courier gets the corrected address. Only kind 'new' is
        // rewritten: a payment or cancellation notice keeps the text it was queued with (its status is read at send time). Sent
        // rows are left alone. Runs after the order is confirmed to exist, so a missing id never reaches the builder (review 2026-12-03).
        $fresh = json_encode(store_fulfilment_payload($db, $id), JSON_UNESCAPED_UNICODE);
        if ($fresh !== false) {
            $db->prepare("update fulfilment_outbox set payload = ? where order_id = ? and kind = 'new' and sent_at is null")->execute([$fresh, $id]);
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
    // A list that has ALREADY gone to the warehouse still says the old details. Tell them what changed: one 'update' message
    // (store_fulfilment_details_changed). A second step on purpose: the edit above is saved whatever happens here, and the
    // helper never throws. The row is read again under the lock, so a cancel made in between is seen.
    $notice = 'none';
    try {
        $db->beginTransaction();
        $lock = $db->prepare('select * from orders where id = ? for update');
        $lock->execute([$id]);
        $after = $lock->fetch(PDO::FETCH_ASSOC);
        if ($after) $notice = store_fulfilment_details_changed($db, $id, $before, $after);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        error_log('Sporta order details: warehouse notice step failed: ' . get_class($e));
        $notice = 'unavailable';
    }
    store_out(['ok' => true, 'warehouse_notice' => $notice]);
}

// ----------------------------------------------------------------- catalogue
if ($r === 'products_state') {
    store_out($db->query('select slug, price, active from products')->fetchAll());
}

if ($r === 'sync' && $method === 'POST') {
    // Upsert on slug, exactly like syncCatalog expects. The rows come
    // from the shipped catalogue via the admin UI; prices here are what
    // checkout charges, which is the entire reason this screen exists.
    $rows = store_body()['rows'] ?? [];
    if (!is_array($rows) || !$rows) store_fail('empty');
    // PHP-02: THE PRICE IS MONEY, the same rule product_save applies. Every row is
    // checked BEFORE the transaction opens, so one bad row refuses the whole batch
    // and nothing is written. A missing, text, zero or negative price used to go
    // straight into products.price (number_format((float)...)), and a 0.000 line
    // lets checkout charge only the delivery fee for it.
    $priced = [];
    foreach ($rows as $p) {
        if (!is_array($p) || empty($p['slug'])) continue;
        $priced[] = [$p, store_product_money($p['price'] ?? null, 'price')];
    }
    // PHP-06: on an existing product a sync changes the names, the price and the
    // category, and fills in a description only where the row has one (COALESCE).
    // It never re-publishes a product: `active` is written on INSERT only, so a
    // product the owner hid with product_active stays hidden, and a description
    // the admin wrote is not blanked by a row that has none.
    $up = $db->prepare(
        'insert into products (slug, name_en, name_ar, desc_en, desc_ar, price, category, image, active)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)
         on duplicate key update name_en = values(name_en), name_ar = values(name_ar),
           desc_en = coalesce(values(desc_en), desc_en), desc_ar = coalesce(values(desc_ar), desc_ar),
           price = values(price), category = values(category)'
    );
    $n = 0;
    $db->beginTransaction();
    try {
        foreach ($priced as [$p, $price]) {
            $up->execute([
                (string)$p['slug'], (string)($p['name_en'] ?? ''), (string)($p['name_ar'] ?? ''),
                $p['desc_en'] ?? null, $p['desc_ar'] ?? null,
                $price,
                $p['category'] ?? null, $p['image'] ?? null,
                !empty($p['active']) ? 1 : 0,
            ]);
            $n++;
        }
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        // PHP-20: the admin still gets the generic token (the screen has no text for
        // a more specific one), but the server log now says what failed: the class
        // and the SQLSTATE only, never the statement or the values.
        error_log('Sporta sync failed: ' . get_class($e) . ' ' . (string)$e->getCode());
        store_fail('failed', 500);
    }
    store_out(['count' => $n]);
}

// -------------------------------------------------------------------- stock
if ($r === 'variants') {
    if ($method !== 'GET') store_fail('method_not_allowed', 405);
    // The dashboard needs operational totals, not the old static shipment file.
    // A line is sold only when its order still owns the claimed stock and is
    // either paid or an active COD order. Failed/released payment holds are not
    // sales. Receipt/return/damage totals come from the immutable movement log.
    // cost_aed remains temporarily for older dashboard bundles; new code uses
    // unit_cost_kwd and never needs to know the supplier's source currency.
    $rows = $db->query(
        "select v.sku, v.slug, p.name_en, p.name_ar, p.category, p.price,
                p.sale_price, p.sale_starts_at, p.sale_ends_at,
                v.size, v.stock, v.cost_aed, v.unit_cost_kwd,
                v.low_stock_threshold, v.inventory_version,
                coalesce(s.sold_qty, 0) as sold_qty,
                coalesce(m.received_qty, 0) as received_qty,
                coalesce(m.returned_qty, 0) as returned_qty,
                coalesce(m.damaged_qty, 0) as damaged_qty
           from product_variants v
           left join products p on p.slug = v.slug
           left join (
                select oi.product_id, oi.size, sum(oi.qty) as sold_qty
                  from order_items oi
                  join orders o on o.id = oi.order_id
                 where o.stock_claimed = 1 and o.stock_released = 0
                   and (o.payment_status = 'paid'
                        or (o.payment_method = 'cod'
                            and o.payment_status in ('pending', 'review')
                            and o.fulfilment_status <> 'cancelled'))
                 group by oi.product_id, oi.size
           ) s on s.product_id = p.id and s.size = v.size
           left join (
                select sku,
                       sum(case when type = 'receive' and delta > 0 then delta else 0 end) as received_qty,
                       sum(case when type = 'return' and delta > 0 then delta else 0 end) as returned_qty,
                       sum(case when type = 'damage' and delta < 0 then -delta else 0 end) as damaged_qty
                  from inventory_movements
                 group by sku
           ) m on m.sku = v.sku
          order by v.slug, v.size"
    )->fetchAll();
    foreach ($rows as &$row) {
        // THE PRICE THE SHOP CHARGES, the same number the product shows. store_effective_price is the one rule the
        // product feed and the checkout use: the sale price while a sale is running, the list price otherwise. Before
        // this, the screen showed the list price for a product on sale, so the stock list and the product disagreed.
        // The list price stays beside it (list_price), and on_sale says whether the sale is running now.
        $eff = $row['price'] === null ? null : store_effective_price([
            'price' => $row['price'],
            'sale_price' => $row['sale_price'],
            'sale_starts_at' => $row['sale_starts_at'],
            'sale_ends_at' => $row['sale_ends_at'],
        ]);
        $row['list_price'] = $row['price'] === null ? null : (float)$row['price'];
        $row['sale_price'] = $row['sale_price'] === null ? null : (float)$row['sale_price'];
        $row['on_sale'] = $eff !== null && $eff['on_sale'];
        $row['price'] = $eff === null ? null : (float)store_kwd($eff['fils']);
        unset($row['sale_starts_at'], $row['sale_ends_at']);
        // The size as the product page spells it (XXL shows as 2XL), so the two screens agree.
        $row['size'] = store_size_canonical((string)$row['size']);
        $row['stock'] = (int)$row['stock'];
        $row['cost_aed'] = $row['cost_aed'] === null ? null : (float)$row['cost_aed'];
        $row['unit_cost_kwd'] = $row['unit_cost_kwd'] === null ? null : (float)$row['unit_cost_kwd'];
        $row['low_stock_threshold'] = (int)$row['low_stock_threshold'];
        $row['inventory_version'] = (int)$row['inventory_version'];
        $row['sold_qty'] = (int)$row['sold_qty'];
        $row['received_qty'] = (int)$row['received_qty'];
        $row['returned_qty'] = (int)$row['returned_qty'];
        $row['damaged_qty'] = (int)$row['damaged_qty'];
    }
    unset($row);
    store_out($rows);
}

// Shared inventory validation. The database remains the concurrency boundary;
// these checks make malformed requests fail before acquiring a row lock.
$inventorySku = static function (mixed $value): string {
    if (!is_string($value)) store_fail('invalid_sku');
    $sku = trim($value);
    if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$/D', $sku)) store_fail('invalid_sku');
    return $sku;
};
$inventoryInteger = static function (mixed $value, string $field, int $min, int $max): int {
    if (!is_int($value)
        && !(is_string($value) && preg_match('/^(?:0|[1-9][0-9]{0,18})$/D', $value))) {
        store_fail('invalid_' . $field);
    }
    $n = (int)$value;
    if ($n < $min || $n > $max || (is_string($value) && (string)$n !== $value)) {
        store_fail($field === 'stock' || $field === 'target_stock'
            ? 'stock_out_of_range' : 'invalid_' . $field);
    }
    return $n;
};
$inventoryCost = static function (mixed $value): string {
    if (!is_int($value) && !is_float($value) && !is_string($value)) store_fail('invalid_unit_cost_kwd');
    $raw = (string)$value;
    if (!preg_match('/^(?:0|[1-9][0-9]{0,6})(?:\.[0-9]{1,3})?$/D', $raw)) {
        store_fail('invalid_unit_cost_kwd');
    }
    return number_format((float)$raw, 3, '.', '');
};
$inventoryVersion = static function (mixed $value) use ($inventoryInteger): int {
    return $inventoryInteger($value, 'expected_version', 0, PHP_INT_MAX - 1);
};
$inventoryWriteBody = static function (): array {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json'
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 8192) store_fail('request_too_large', 413);
    return store_body(8192);
};
$inventoryVariantShape = static function (array $row): array {
    return [
        'sku' => (string)$row['sku'],
        'slug' => (string)$row['slug'],
        'size' => (string)$row['size'],
        'stock' => (int)$row['stock'],
        'unit_cost_kwd' => $row['unit_cost_kwd'] === null ? null : (float)$row['unit_cost_kwd'],
        'low_stock_threshold' => (int)$row['low_stock_threshold'],
        'inventory_version' => (int)$row['inventory_version'],
    ];
};
$inventoryMovementShape = static function (array $row): array {
    return [
        'id' => (int)$row['id'],
        'sku' => (string)$row['sku'],
        'type' => (string)$row['type'],
        'before_stock' => (int)$row['before_stock'],
        'after_stock' => (int)$row['after_stock'],
        'delta' => (int)$row['delta'],
        'before_unit_cost_kwd' => $row['before_unit_cost_kwd'] === null ? null : (float)$row['before_unit_cost_kwd'],
        'after_unit_cost_kwd' => $row['after_unit_cost_kwd'] === null ? null : (float)$row['after_unit_cost_kwd'],
        'before_low_stock_threshold' => (int)$row['before_low_stock_threshold'],
        'after_low_stock_threshold' => (int)$row['after_low_stock_threshold'],
        'inventory_version' => (int)$row['inventory_version'],
        'note' => (string)$row['note'],
        'actor_admin_id' => $row['actor_admin_id'] === null ? null : (int)$row['actor_admin_id'],
        'actor_email' => (string)$row['actor_email'],
        'created_at' => (string)$row['created_at'],
    ];
};
$inventoryConflict = static function (PDO $db, array $row): never {
    if ($db->inTransaction()) $db->rollBack();
    store_out([
        'error' => 'stock_changed',
        'stock' => (int)$row['stock'],
        'unit_cost_kwd' => $row['unit_cost_kwd'] === null ? null : (float)$row['unit_cost_kwd'],
        'low_stock_threshold' => (int)$row['low_stock_threshold'],
        'inventory_version' => (int)$row['inventory_version'],
    ], 409);
};
$inventoryInsertMovement = static function (
    PDO $db,
    string $sku,
    string $type,
    int $beforeStock,
    int $afterStock,
    ?string $beforeCost,
    ?string $afterCost,
    int $beforeThreshold,
    int $afterThreshold,
    int $version,
    string $note,
    array $admin
): array {
    $q = $db->prepare(
        'insert into inventory_movements
            (sku, type, before_stock, after_stock, delta,
             before_unit_cost_kwd, after_unit_cost_kwd,
             before_low_stock_threshold, after_low_stock_threshold,
             inventory_version, note, actor_admin_id, actor_email)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $q->execute([
        $sku, $type, $beforeStock, $afterStock, $afterStock - $beforeStock,
        $beforeCost, $afterCost, $beforeThreshold, $afterThreshold,
        $version, $note, (int)$admin['id'], (string)$admin['email'],
    ]);
    $id = (int)$db->lastInsertId();
    $read = $db->prepare('select * from inventory_movements where id = ?');
    $read->execute([$id]);
    return $read->fetch();
};

// XBRL financial statements for a period (dropin/php-store/xbrl.php). Admin only; each export is logged.
// ?format=json returns the figures for checking; the default is the XBRL instance file.
if ($r === 'xbrl_export') {
    if ($method !== 'GET') store_fail('method_not_allowed', 405);
    require_once __DIR__ . '/xbrl.php';
    $from = is_string($_GET['from'] ?? null) ? $_GET['from'] : '';
    $to = is_string($_GET['to'] ?? null) ? $_GET['to'] : '';
    if (!xbrl_period_ok($from, $to)) store_fail('invalid_period', 400);
    try {
        $out = xbrl_build($db, $from, $to, store_setting($db, 'inventory_finance'), 'Sporta', 'SPORTA-PLACEHOLDER');
    } catch (RuntimeException $e) {
        // A stored amount the export will not carry (xbrl_fils): a clear answer, never a generic 500 (review 2026-12-09, minor).
        if ($e->getMessage() === 'amount_out_of_range') store_fail('amount_out_of_range', 422);
        throw $e;
    }
    store_admin_event($db, $admin, 'xbrl_export');
    if (($_GET['format'] ?? '') === 'json') store_out($out['values']);
    header('Content-Type: application/xml; charset=utf-8');
    header('Content-Disposition: attachment; filename="sporta-financials-' . $from . '-' . $to . '.xbrl"');
    header('Cache-Control: no-store');
    echo $out['xml'];
    exit;
}

// Monthly and yearly accounts (owner, 2026-11-25: "make account system for yearly and monthly reports"). The figures are
// BEFORE expenses: the shop records no expenses, so none are shown or invented. Each month and the year are one xbrl_build()
// call (the same figures as the XBRL export: sales, refunds, cost of goods, gross profit, delivery income, stock). Reads only.
if ($r === 'accounts_report') {
    if ($method !== 'GET') store_fail('method_not_allowed', 405);
    require_once __DIR__ . '/xbrl.php';
    $year = is_string($_GET['year'] ?? null) ? $_GET['year'] : '';
    if (!preg_match('/^(20\d\d)$/', $year)) store_fail('invalid_year', 400);
    $y = (int)$year;
    $settings = store_setting($db, 'inventory_finance');
    $months = [];
    for ($m = 1; $m <= 12; $m++) {
        $from = sprintf('%04d-%02d-01', $y, $m);
        $to = (new DateTimeImmutable($from))->modify('last day of this month')->format('Y-m-d');
        try {
            $out = xbrl_build($db, $from, $to, $settings, 'Sporta', 'SPORTA-PLACEHOLDER');
        } catch (RuntimeException $e) {
            if ($e->getMessage() === 'amount_out_of_range') store_fail('amount_out_of_range', 422);
            throw $e;
        }
        // REVIEW 2026-12-03 (major 4): Inventories is the stock on hand TODAY, not at the end of each month, so it is not a monthly
        // figure. It stays in the year total below, where InventoriesAsOf says when it was counted.
        $monthValues = $out['values'];
        unset($monthValues['Inventories'], $monthValues['InventoriesAsOf'], $monthValues['InventoriesAtPeriodEnd']);
        $months[] = ['month' => $m, 'from' => $from, 'to' => $to, 'values' => $monthValues];
    }
    try {
        $yearOut = xbrl_build($db, sprintf('%04d-01-01', $y), sprintf('%04d-12-31', $y), $settings, 'Sporta', 'SPORTA-PLACEHOLDER');
    } catch (RuntimeException $e) {
        // REVIEW 2026-12-09 (second review, minor): the year total is built outside the month loop's catch; the same clear answer as the months.
        if ($e->getMessage() === 'amount_out_of_range') store_fail('amount_out_of_range', 422);
        throw $e;
    }
    store_out(['year' => $y, 'basis' => 'before_expenses', 'months' => $months, 'year_total' => $yearOut['values']]);
}

if ($r === 'inventory_movements') {
    if ($method !== 'GET') store_fail('method_not_allowed', 405);
    $rawLimit = $_GET['limit'] ?? '50';
    $limit = $inventoryInteger($rawLimit, 'limit', 1, 200);
    $params = [];
    $where = '';
    if (array_key_exists('sku', $_GET) && $_GET['sku'] !== '') {
        $where = ' where sku = ?';
        $params[] = $inventorySku($_GET['sku']);
    }
    // $limit is validated above and is safe to place in the SQL literal. Native
    // PDO prepares do not portably accept a bound LIMIT value on every host.
    $q = $db->prepare('select * from inventory_movements' . $where . ' order by id desc limit ' . $limit);
    $q->execute($params);
    $rows = [];
    foreach ($q->fetchAll() as $row) $rows[] = $inventoryMovementShape($row);
    store_out($rows);
}

// AHED purchase cost, for the margin the inventory screen shows. The cost table is admin-only data: it is read from
// ahed-cost.php here, converted to KWD here (the same rounding the storefront module used to do), and never sent to the
// browser in a bundle. The file answers 403 to a direct request; the define below is what lets it return its table.
if ($r === 'ahed_cost') {
    if ($method !== 'GET') store_fail('method_not_allowed', 405);
    define('SPORTA_ADMIN_AHED_COST', true);
    $ahed = require __DIR__ . '/ahed-cost.php';
    $rate = (float)$ahed['fx']['aedPerKwd'];
    $costKwd = [];
    foreach ($ahed['aed'] as $sku => $aed) {
        // Math.round(x * 1000) / 1000 for the positive values held here: round half up at the third decimal.
        $costKwd[(string)$sku] = floor(((float)$aed / $rate) * 1000 + 0.5) / 1000;
    }
    store_out(['fx' => $ahed['fx'], 'cost_kwd' => (object)$costKwd]);
}

if ($r === 'inventory_adjust') {
    if ($method !== 'POST') store_fail('method_not_allowed', 405);
    $b = $inventoryWriteBody();
    $sku = $inventorySku($b['sku'] ?? null);
    $type = is_string($b['type'] ?? null) ? trim($b['type']) : '';
    if (!in_array($type, ['receive', 'return', 'damage', 'count'], true)) store_fail('invalid_adjustment_type');
    $expectedVersion = $inventoryVersion($b['expected_version'] ?? null);
    $note = store_text($b['note'] ?? null, 'note', 3, 500);
    $quantity = null;
    $targetStock = null;
    if ($type === 'count') {
        if (array_key_exists('quantity', $b)) store_fail('invalid_quantity');
        $targetStock = $inventoryInteger($b['target_stock'] ?? null, 'target_stock', 0, 999999);
    } else {
        if (array_key_exists('target_stock', $b)) store_fail('invalid_target_stock');
        $quantity = $inventoryInteger($b['quantity'] ?? null, 'quantity', 1, 999999);
    }
    $hasCost = array_key_exists('unit_cost_kwd', $b);
    $submittedCost = $hasCost ? $inventoryCost($b['unit_cost_kwd']) : null;

    $db->beginTransaction();
    try {
        $q = $db->prepare(
            'select sku, slug, size, stock, unit_cost_kwd, low_stock_threshold, inventory_version
               from product_variants where sku = ? for update'
        );
        $q->execute([$sku]);
        $row = $q->fetch();
        if (!$row) {
            $db->rollBack();
            store_fail('sku_not_found', 404);
        }
        if ((int)$row['inventory_version'] !== $expectedVersion) $inventoryConflict($db, $row);
        $beforeStock = (int)$row['stock'];
        $afterStock = $type === 'count' ? (int)$targetStock
            : ($type === 'damage' ? $beforeStock - (int)$quantity : $beforeStock + (int)$quantity);
        if ($afterStock < 0) {
            $db->rollBack();
            store_fail('insufficient_stock', 409);
        }
        if ($afterStock > 999999) {
            $db->rollBack();
            store_fail('stock_out_of_range');
        }
        $beforeCost = $row['unit_cost_kwd'] === null ? null
            : number_format((float)$row['unit_cost_kwd'], 3, '.', '');
        $afterCost = $hasCost ? $submittedCost : $beforeCost;
        $beforeThreshold = (int)$row['low_stock_threshold'];
        $version = (int)$row['inventory_version'] + 1;
        $u = $db->prepare(
            'update product_variants
                set stock = ?, unit_cost_kwd = ?, inventory_version = inventory_version + 1
              where sku = ? and inventory_version = ?'
        );
        $u->execute([$afterStock, $afterCost, $sku, $expectedVersion]);
        if ($u->rowCount() !== 1) $inventoryConflict($db, $row);
        $movement = $inventoryInsertMovement(
            $db, $sku, $type, $beforeStock, $afterStock, $beforeCost, $afterCost,
            $beforeThreshold, $beforeThreshold, $version, $note, $admin
        );
        $read = $db->prepare(
            'select sku, slug, size, stock, unit_cost_kwd, low_stock_threshold, inventory_version
               from product_variants where sku = ?'
        );
        $read->execute([$sku]);
        $variant = $read->fetch();
        $db->commit();
        store_out([
            'variant' => $inventoryVariantShape($variant),
            'movement' => $inventoryMovementShape($movement),
        ]);
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
}

if ($r === 'inventory_variant_save') {
    if ($method !== 'POST') store_fail('method_not_allowed', 405);
    $b = $inventoryWriteBody();
    $sku = $inventorySku($b['sku'] ?? null);
    $expectedVersion = $inventoryVersion($b['expected_version'] ?? null);
    $hasCost = array_key_exists('unit_cost_kwd', $b);
    $hasThreshold = array_key_exists('low_stock_threshold', $b);
    if (!$hasCost && !$hasThreshold) store_fail('empty_variant_update');
    $submittedCost = $hasCost ? $inventoryCost($b['unit_cost_kwd']) : null;
    $submittedThreshold = $hasThreshold
        ? $inventoryInteger($b['low_stock_threshold'], 'low_stock_threshold', 0, 999999) : null;
    $note = array_key_exists('note', $b)
        ? store_text($b['note'], 'note', 3, 500) : 'Inventory cost or threshold updated';

    $db->beginTransaction();
    try {
        $q = $db->prepare(
            'select sku, slug, size, stock, unit_cost_kwd, low_stock_threshold, inventory_version
               from product_variants where sku = ? for update'
        );
        $q->execute([$sku]);
        $row = $q->fetch();
        if (!$row) {
            $db->rollBack();
            store_fail('sku_not_found', 404);
        }
        if ((int)$row['inventory_version'] !== $expectedVersion) $inventoryConflict($db, $row);
        $beforeCost = $row['unit_cost_kwd'] === null ? null
            : number_format((float)$row['unit_cost_kwd'], 3, '.', '');
        $afterCost = $hasCost ? $submittedCost : $beforeCost;
        $beforeThreshold = (int)$row['low_stock_threshold'];
        $afterThreshold = $hasThreshold ? (int)$submittedThreshold : $beforeThreshold;
        if ($beforeCost === $afterCost && $beforeThreshold === $afterThreshold) {
            $db->commit();
            store_out(['variant' => $inventoryVariantShape($row), 'movement' => null]);
        }
        $u = $db->prepare(
            'update product_variants
                set unit_cost_kwd = ?, low_stock_threshold = ?, inventory_version = inventory_version + 1
              where sku = ? and inventory_version = ?'
        );
        $u->execute([$afterCost, $afterThreshold, $sku, $expectedVersion]);
        if ($u->rowCount() !== 1) $inventoryConflict($db, $row);
        $version = (int)$row['inventory_version'] + 1;
        $movement = $inventoryInsertMovement(
            $db, $sku, 'variant_update', (int)$row['stock'], (int)$row['stock'],
            $beforeCost, $afterCost, $beforeThreshold, $afterThreshold,
            $version, $note, $admin
        );
        $read = $db->prepare(
            'select sku, slug, size, stock, unit_cost_kwd, low_stock_threshold, inventory_version
               from product_variants where sku = ?'
        );
        $read->execute([$sku]);
        $variant = $read->fetch();
        $db->commit();
        store_out([
            'variant' => $inventoryVariantShape($variant),
            'movement' => $inventoryMovementShape($movement),
        ]);
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
}

if ($r === 'set_stock') {
    if ($method !== 'POST') store_fail('method_not_allowed', 405);
    $b = $inventoryWriteBody();
    $sku = $inventorySku($b['sku'] ?? null);
    $rawStock = $b['stock'] ?? null;
    if (!is_int($rawStock) && !(is_string($rawStock) && preg_match('/^\d{1,6}$/D', $rawStock))) {
        store_fail('stock_must_be_whole_number');
    }
    $stock = (int)$rawStock;
    if ($stock < 0 || $stock > 999999) store_fail('stock_out_of_range');
    $hasExpectedVersion = array_key_exists('expected_version', $b);
    $expectedVersion = $hasExpectedVersion ? $inventoryVersion($b['expected_version']) : null;

    // Compatibility route for the current dashboard. It now uses the same row
    // lock, version increment and audit trail as inventory_adjust. New clients
    // should send expected_version or use inventory_adjust(type=count).
    $db->beginTransaction();
    try {
        $q = $db->prepare(
            'select sku, slug, size, stock, unit_cost_kwd, low_stock_threshold, inventory_version
               from product_variants where sku = ? for update'
        );
        $q->execute([$sku]);
        $row = $q->fetch();
        if (!$row) {
            $db->rollBack();
            store_fail('sku_not_found', 404);
        }
        if ($hasExpectedVersion && (int)$row['inventory_version'] !== $expectedVersion) {
            $inventoryConflict($db, $row);
        }
        $beforeCost = $row['unit_cost_kwd'] === null ? null
            : number_format((float)$row['unit_cost_kwd'], 3, '.', '');
        $beforeVersion = (int)$row['inventory_version'];
        $u = $db->prepare(
            'update product_variants set stock = ?, inventory_version = inventory_version + 1
              where sku = ? and inventory_version = ?'
        );
        $u->execute([$stock, $sku, $beforeVersion]);
        if ($u->rowCount() !== 1) $inventoryConflict($db, $row);
        $version = $beforeVersion + 1;
        $inventoryInsertMovement(
            $db, $sku, 'legacy_set_stock', (int)$row['stock'], $stock,
            $beforeCost, $beforeCost, (int)$row['low_stock_threshold'],
            (int)$row['low_stock_threshold'], $version,
            'Legacy stock count set through the inventory dashboard', $admin
        );
        $read = $db->prepare(
            'select sku, slug, size, stock, unit_cost_kwd, low_stock_threshold, inventory_version
               from product_variants where sku = ?'
        );
        $read->execute([$sku]);
        $updated = $read->fetch();
        $db->commit();
        store_out($inventoryVariantShape($updated));
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
}

// ------------------------------------------------------------ new sizes
// variants_create: give a product its SIZES AND OPENING STOCK, all or nothing.
//
// WHY THIS ROUTE EXISTS. Nothing else creates a product_variants row: set_stock,
// inventory_adjust and inventory_variant_save all answer sku_not_found for a row
// that is not there, and product_save only moves existing rows when a slug is renamed.
// A product made in the Catalogue therefore had NO sizes, and a product with no
// size rows is "untracked" (store_stock_claim skips it, size is not required): it
// can be ordered without a size and its stock is unlimited. That is right for a cap or a phone
// strap and wrong for a t-shirt. The "New product" screen (public/sporta-admin-brands.js)
// calls this once, after the product row exists and while it is still hidden.
//
// Body: {slug, sizes: [{size: "M", stock: 5}, ...]}, 1 to 20 sizes. A size is one of the nine the order path
// takes (STORE_SIZES: S M L XL 2XL 3XL 4XL 5XL ONE; XXL and longer spellings are folded into them), kept
// upper-case, no duplicates (SIZES-1119); stock 0-999999. The product must exist
// (product_not_found, 404). A size the product already has is REFUSED (size_exists, 409),
// never overwritten: changing an existing count is set_stock / inventory_adjust, which keep
// the version check and the movement log. Nothing is written unless every size is.
// Each new row opens with an inventory movement (type "count", 0 -> stock) so the Stock
// screen's history explains where the pieces came from.
// SKU = the slug in capitals + "-" + the size (30 characters at most; a clash with another
// product's sku gets a -2, -3 ... suffix). Reply: {slug, variants: [...the rows as the Stock screen reads them]}.
if ($r === 'variants_create') {
    if ($method !== 'POST') store_fail('method_not_allowed', 405);
    $b = $inventoryWriteBody();
    $vSlug = is_string($b['slug'] ?? null) ? trim($b['slug']) : '';
    if ($vSlug === '' || strlen($vSlug) > 80) store_fail('invalid_slug');
    $list = $b['sizes'] ?? null;
    if (!is_array($list) || !array_is_list($list) || count($list) < 1 || count($list) > 20) store_fail('invalid_sizes');
    $wanted = [];
    foreach ($list as $one) {
        if (!is_array($one)) store_fail('invalid_sizes');
        $sz = is_string($one['size'] ?? null) ? store_size_canonical($one['size']) : '';
        if (!preg_match('/^[A-Z0-9][A-Z0-9.]{0,3}$/D', $sz)) store_fail('invalid_size');
        // SIZES-1119 (inventory scan 2026-11-19, INV-02). A size row the order path cannot take is a size the shop would offer and
        // then refuse at checkout: store_create_order() accepts only STORE_SIZES (invalid_size) and order_items.items_size_ck
        // holds the same nine labels. The shape check above admitted XS, 38, 4 and the like; they were created, listed in the
        // public stock and unorderable (proved on the rig: an XS row with 5 in stock ordered -> invalid_size). The aliases
        // (XXL -> 2XL ...) were already folded by store_size_canonical(), so "xxl" still works.
        if (!in_array($sz, STORE_SIZES, true)) store_fail('invalid_size');
        if (isset($wanted[$sz])) store_fail('duplicate_size');
        $wanted[$sz] = $inventoryInteger($one['stock'] ?? null, 'stock', 0, 999999);
        // SKU-INPUT-1122: the admin may type this size's item code. Empty / absent = generated below (the old behaviour).
        // A typed code is kept exactly as typed (trimmed, upper-cased), and must be the same shape a code is everywhere else
        // (the inventory editor's inventorySku(): letters, digits, dot, dash, underscore; 30 at most) and free.
        $typed = $one['sku'] ?? '';
        if ($typed !== null && $typed !== '' && !is_string($typed)) store_fail('invalid_sku');
        $typed = is_string($typed) ? strtoupper(trim($typed)) : '';
        if ($typed !== '' && !preg_match('/^[A-Z0-9][A-Z0-9._-]{0,29}$/D', $typed)) store_fail('invalid_sku');
        $typedSku[$sz] = $typed;
    }
    $typedSku = $typedSku ?? [];
    $db->beginTransaction();
    try {
        $p = $db->prepare('select slug from products where slug = ? for update');
        $p->execute([$vSlug]);
        $realSlug = $p->fetchColumn();
        if ($realSlug === false) {
            $db->rollBack();
            store_fail('product_not_found', 404);
        }
        $realSlug = (string)$realSlug;
        $has = $db->prepare('select 1 from product_variants where slug = ? and size = ?');
        $skuTaken = $db->prepare('select 1 from product_variants where sku = ?');
        $ins = $db->prepare('insert into product_variants (sku, slug, size, stock, inventory_version) values (?, ?, ?, ?, 1)');
        $thr = $db->prepare('select low_stock_threshold from product_variants where sku = ?');
        $out = [];
        foreach ($wanted as $sz => $qty) {
            $has->execute([$realSlug, (string)$sz]);
            if ($has->fetchColumn()) {
                $db->rollBack();
                store_fail('size_exists', 409);
            }
            $stem = strtoupper(trim((string)preg_replace('/[^A-Za-z0-9]+/', '-', $realSlug), '-'));
            $sku = '';
            if (($typedSku[$sz] ?? '') !== '') {
                // SKU-INPUT-1122: the code the admin typed is used as it is, or the whole request is refused (sku_taken).
                $skuTaken->execute([$typedSku[$sz]]);
                if ($skuTaken->fetchColumn()) {
                    $db->rollBack();
                    store_fail('sku_taken', 409);
                }
                $sku = $typedSku[$sz];
            }
            for ($n = 1; $sku === '' && $n <= 99; $n++) {
                $suffix = $n === 1 ? '' : '-' . $n;
                $room = 30 - 1 - strlen((string)$sz) - strlen($suffix);
                $try = rtrim(substr($stem, 0, $room), '-') . $suffix . '-' . $sz;
                $skuTaken->execute([$try]);
                if (!$skuTaken->fetchColumn()) { $sku = $try; break; }
            }
            if ($sku === '') {
                $db->rollBack();
                store_fail('sku_unavailable', 409);
            }
            $ins->execute([$sku, $realSlug, (string)$sz, $qty]);
            $thr->execute([$sku]);
            $threshold = (int)$thr->fetchColumn();
            $inventoryInsertMovement($db, $sku, 'count', 0, $qty, null, null, $threshold, $threshold, 1,
                'Opening stock for a new product', $admin);
            $read = $db->prepare(
                'select sku, slug, size, stock, unit_cost_kwd, low_stock_threshold, inventory_version
                   from product_variants where sku = ?'
            );
            $read->execute([$sku]);
            $out[] = $inventoryVariantShape($read->fetch());
        }
        $db->commit();
        store_out(['slug' => $realSlug, 'variants' => $out]);
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
}

// ------------------------------------------------------------------- slides
// The home hero. The photograph lives in the ROW, not on disk — the same rule
// the brand logos follow, and for the same reason: an endpoint that writes
// into the web root is a way in, and this server already hosted one.
//
// The admin sends the image already downscaled and re-encoded to WebP in the
// browser, so a 12-megapixel phone photo becomes ~200 kB before it is ever
// uploaded. store_data_image() is the floor under that, because a client-side
// limit is a suggestion.
if ($r === 'slides') {
    $rows = $db->query(
        'select id, sort, active, title_en, title_ar, subtitle_en, subtitle_ar,
                cta_label_en, cta_label_ar, cta_href, image_hash, image_w, image_h,
                focal_x, focal_y, updated_at
           from hero_slides order by sort, id'
    )->fetchAll();
    foreach ($rows as &$row) {
        $row['id'] = (int)$row['id'];
        $row['active'] = (bool)$row['active'];
        $row['sort'] = (int)$row['sort'];
        $row['focal_x'] = (int)$row['focal_x'];
        $row['focal_y'] = (int)$row['focal_y'];
        // The admin gets the same cacheable URL the storefront gets, rather
        // than a megabyte of base64 per slide in a list response.
        $row['image'] = $row['image_hash']
            ? 'api.php?r=slide_image&id=' . $row['id'] . '&v=' . substr((string)$row['image_hash'], 0, 16)
            : null;
        $row['width']  = $row['image_w'] === null ? null : (int)$row['image_w'];
        $row['height'] = $row['image_h'] === null ? null : (int)$row['image_h'];
        unset($row['image_hash'], $row['image_w'], $row['image_h']);
    }
    unset($row);
    store_out(['slides' => $rows, 'hero' => store_setting($db, 'hero')]);
}

if ($r === 'slide_save' && $method === 'POST') {
    // A hero photo is up to STORE_HERO_MAX base64 characters inside the JSON: the default 1 MiB would refuse a valid photo (review 2026-12-22).
    $b = store_body(STORE_HERO_MAX + 65536);
    $id = (int)($b['id'] ?? 0);

    // A slide with no photograph is a blank panel on the home page. The image
    // is required on CREATE; on edit, omitting it keeps the one already there
    // rather than wiping it, so changing a caption cannot lose the artwork.
    $image = null;
    if (($b['image'] ?? '') !== '') {
        $image = store_data_image((string)$b['image'], STORE_HERO_MAX);
    } elseif ($id === 0) {
        store_fail('image_required');
    }

    $focalX = max(0, min(100, (int)($b['focal_x'] ?? 50)));
    $focalY = max(0, min(100, (int)($b['focal_y'] ?? 50)));
    // PHP-14: hero_slides.sort is a signed 32-bit int; refuse by name, not a 500.
    $slideSort = (int)($b['sort'] ?? 0);
    if ($slideSort < -2147483648 || $slideSort > 2147483647) store_fail('invalid_sort');
    $fields = [
        'title_en'     => store_opt($b['title_en'] ?? null),
        'title_ar'     => store_opt($b['title_ar'] ?? null),
        'subtitle_en'  => store_opt($b['subtitle_en'] ?? null),
        'subtitle_ar'  => store_opt($b['subtitle_ar'] ?? null),
        'cta_label_en' => store_opt($b['cta_label_en'] ?? null),
        'cta_label_ar' => store_opt($b['cta_label_ar'] ?? null),
        // Same-origin paths only. A hero button is the most prominent link on
        // the site, so it may not be pointed at somebody else's domain from a
        // form — that is a redirect the shop's own design would be lending
        // credibility to.
        'cta_href'     => store_internal_href($b['cta_href'] ?? null),
        // PHP-13: a missing or non-boolean `active` is refused, not read as hidden.
        // A FORM SAVE sends the whole object, and the live compiled /backends was written when a missing `active` meant off (`!empty`): an absent key
        // stays OFF here (`false`), a wrong TYPE is still refused. The toggle routes (product_active, brand_active, discount_active, cod_paid) keep the
        // strict rule, and the live admin sends an explicit boolean to every one of them (read from its served script, 2026-11-18).
        'active'       => store_admin_switch($b, 'active', false) ? 1 : 0,
        'sort'         => $slideSort,
        'focal_x'      => $focalX,
        'focal_y'      => $focalY,
    ];
    if ($image !== null) {
        $fields['image'] = $image;
        // The hash is the cache key the storefront URL carries, so a replaced
        // photograph is a different URL and appears at once despite the
        // one-year immutable cache on the old one.
        $fields['image_hash'] = hash('sha256', $image);
        // PHP-14: the size is read from the photograph that was just stored, not
        // copied from the request, so the layout cannot be skewed by a wrong width
        // and height. Null when the bytes do not report a size.
        $slidePhoto = base64_decode(substr($image, (int)strpos($image, ',') + 1), true);
        $slideSize = $slidePhoto === false ? false : @getimagesizefromstring($slidePhoto);
        $fields['image_w'] = is_array($slideSize) && $slideSize[0] > 0 ? (int)$slideSize[0] : null;
        $fields['image_h'] = is_array($slideSize) && $slideSize[1] > 0 ? (int)$slideSize[1] : null;
    }

    $cols = array_keys($fields);
    if ($id > 0) {
        $set = implode(', ', array_map(fn ($c) => "$c = ?", $cols));
        $db->prepare("update hero_slides set $set where id = ?")
           ->execute([...array_values($fields), $id]);
    } else {
        $ph = implode(', ', array_fill(0, count($cols), '?'));
        $db->prepare('insert into hero_slides (' . implode(', ', $cols) . ") values ($ph)")
           ->execute(array_values($fields));
        $id = (int)$db->lastInsertId();
    }
    store_out(['id' => $id]);
}

if ($r === 'slide_delete' && $method === 'POST') {
    $b = store_body();
    // Slides are genuinely deletable, unlike products and brands: nothing
    // points at one. No order, no invoice and no history refers to a slide, so
    // removing it loses nothing but the picture.
    $db->prepare('delete from hero_slides where id = ?')->execute([(int)($b['id'] ?? 0)]);
    store_out(['ok' => true]);
}

// Reorder in one call. Sending the whole order at once means the list can
// never be left half-renumbered by a failed second request.
if ($r === 'slide_reorder' && $method === 'POST') {
    $ids = store_body()['ids'] ?? [];
    if (!is_array($ids)) store_fail('bad_request');
    $db->beginTransaction();
    $up = $db->prepare('update hero_slides set sort = ? where id = ?');
    foreach (array_values($ids) as $i => $id) $up->execute([$i, (int)$id]);
    $db->commit();
    store_out(['ok' => true]);
}

// ------------------------------------------------------------------ settings
// How the slider plays, and the promo bar. Whitelisted by name and rebuilt
// field by field: a settings endpoint that stores whatever JSON it is handed
// is a place to park arbitrary data inside the shop's own configuration.
if ($r === 'font_list' && $method === 'GET') {
    $present = array_filter(store_font_library($db), static fn (array $font): bool =>
        is_file(store_font_directory() . '/' . $font['id'] . '.' . $font['format']));
    store_out(array_values($present));
}

if ($r === 'font_upload' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json'
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') store_fail('bad_request', 403);
    store_throttle($db, 'font_upload', 12, 60);
    $b = store_body(3 * 1024 * 1024);
    $name = store_text($b['name'] ?? null, 'font_name', 1, 80);
    $name = trim((string)preg_replace('/[<>]/u', '', $name));
    if ($name === '') store_fail('invalid_font_name');
    $data = $b['data'] ?? null;
    if (!is_string($data) || !preg_match('#^data:([a-z0-9/+.-]+);base64,([A-Za-z0-9+/]+={0,2})$#D', $data, $m)) {
        store_fail('invalid_font_data');
    }
    $bytes = base64_decode($m[2], true);
    if ($bytes === false || strlen($bytes) > STORE_FONT_MAX_BYTES) store_fail('font_too_large', 413);
    $format = store_font_format($bytes);
    if ($format === null) store_fail('invalid_font_file');
    $mime = strtolower($m[1]);
    $mimeByFormat = [
        'woff2' => ['font/woff2', 'application/font-woff2', 'application/octet-stream'],
        'woff'  => ['font/woff', 'application/font-woff', 'application/octet-stream'],
        'ttf'   => ['font/ttf', 'application/x-font-ttf', 'application/octet-stream'],
        'otf'   => ['font/otf', 'application/x-font-opentype', 'application/vnd.ms-opentype', 'application/octet-stream'],
    ];
    if (!in_array($mime, $mimeByFormat[$format], true)) store_fail('invalid_font_format');
    $originalExt = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    if ($originalExt !== '' && $originalExt !== $format) store_fail('invalid_font_format');

    $dir = store_font_directory();
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
        store_fail('font_storage_unavailable', 500);
    }
    $guard = "Options -Indexes\n<FilesMatch \"(?i)\\.(php|phtml|phar|cgi|pl|py|sh|html?|svg|js|css)$\">\n  Require all denied\n</FilesMatch>\n";
    if (!is_file($dir . '/.htaccess') && @file_put_contents($dir . '/.htaccess', $guard, LOCK_EX) !== strlen($guard)) {
        store_fail('font_storage_unavailable', 500);
    }
    $id = bin2hex(random_bytes(10));
    $target = $dir . '/' . $id . '.' . $format;
    $tmp = @tempnam($dir, '.font-upload-');
    if ($tmp === false || @file_put_contents($tmp, $bytes, LOCK_EX) !== strlen($bytes)
        || !@chmod($tmp, 0644) || !@rename($tmp, $target)) {
        if (is_string($tmp)) @unlink($tmp);
        store_fail('font_write_failed', 500);
    }
    $entry = ['id' => $id, 'name' => $name, 'path' => '/fonts/custom/' . $id . '.' . $format,
              'format' => $format, 'bytes' => strlen($bytes)];
    try {
        $db->beginTransaction();
        $library = array_filter(store_font_library($db, true), static fn (array $font): bool =>
            is_file(store_font_directory() . '/' . $font['id'] . '.' . $font['format']));
        if (count($library) >= 24 || array_sum(array_column($library, 'bytes')) + strlen($bytes) > 32 * 1024 * 1024) {
            $db->rollBack();
            @unlink($target);
            store_fail('font_library_full', 409);
        }
        $library[$id] = $entry;
        store_font_library_save($db, $library);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        @unlink($target);
        throw $e;
    }
    store_out($entry, 201);
}

if ($r === 'font_delete' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json'
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') store_fail('bad_request', 403);
    $b = store_body(4096);
    $id = $b['id'] ?? null;
    if (!is_string($id) || !preg_match('/^[a-f0-9]{20}$/D', $id)) store_fail('invalid_font_id');
    $quarantine = null;
    $target = null;
    try {
        $db->beginTransaction();
        $library = store_font_library($db, true);
        if (!isset($library[$id])) {
            $db->rollBack();
            store_fail('font_not_found', 404);
        }
        $theme = store_setting($db, 'theme');
        if (is_array($theme['fonts'] ?? null) && store_font_in_use($theme['fonts'], $id)) {
            $db->rollBack();
            store_fail('font_in_use', 409);
        }
        $target = store_font_directory() . '/' . $id . '.' . $library[$id]['format'];
        if (is_file($target)) {
            $quarantine = store_font_directory() . '/.deleted-' . $id . '-' . bin2hex(random_bytes(4));
            if (!@rename($target, $quarantine)) throw new RuntimeException('font_delete_failed');
        }
        unset($library[$id]);
        store_font_library_save($db, $library);
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        if ($quarantine !== null && $target !== null) @rename($quarantine, $target);
        store_fail('font_delete_failed', 500);
    }
    if ($quarantine !== null) @unlink($quarantine);
    store_out(['ok' => true]);
}

if ($r === 'checkout_settings') {
    $c = store_checkout_setting($db);
    store_out([
        'delivery_fee' => (float)store_kwd($c['delivery_fee_fils']),
        'methods' => $c['methods'],
        'default_method' => $c['default_method'],
        'notice_en' => $c['notice_en'],
        'notice_ar' => $c['notice_ar'],
    ]);
}

if ($r === 'inventory_finance') {
    $f = store_setting($db, 'inventory_finance');
    store_out([
        'delivery_expense' => (float)($f['delivery_expense'] ?? 0),
        'ads_expense' => (float)($f['ads_expense'] ?? 0),
        'fixed_expense' => (float)($f['fixed_expense'] ?? 0),
        'variable_expense' => (float)($f['variable_expense'] ?? 0),
        'returns_expense' => (float)($f['returns_expense'] ?? 0),
        'damage_expense' => (float)($f['damage_expense'] ?? 0),
    ]);
}

if ($r === 'theme_settings') {
    store_out(store_theme_with_fonts($db));
}

// The text style editor's read: the saved sizes and heading weights, plus the lists it may offer (the same lists the save
// enforces), so the editor never carries its own copy of what is allowed.
if ($r === 'text_style_settings') {
    store_out(store_text_style($db) + ['sizes' => STORE_TEXT_SIZES, 'weights' => STORE_TEXT_WEIGHTS]);
}

// Unlike the public slides payload, the editor needs the complete schedule.
// This route is below the administrator authentication gate and returns only
// the normalised, whitelisted topbar contract.
if ($r === 'topbar_settings') {
    store_out(store_topbar_setting($db));
}

// Search metadata is limited to known page paths and existing product IDs.
// The public URL, language alternates and indexing policy come from the
// renderer, never from administrator-supplied text.
if ($r === 'seo_settings' && $method === 'GET') {
    store_out(store_seo_admin_settings($db));
}

// THE LIVE CATALOGUE's settings (catalogue.php, settings row `catalogue`): the read carries the settings, every product with its hidden / pinned state and
// the reason the shop's own rules hide it, the share links and the status; the save takes the whitelisted fields (a field the request leaves out keeps its
// value), refuses anything that does not match with a token and writes nothing then. Admin-only (session + X-Sporta-Admin, like every route here), JSON
// only, and logged by the shutdown hook ($activityActions: the action name only, never the text).
if ($r === 'catalogue_settings' && $method === 'GET') {
    store_out(store_catalogue_admin($db));
}
if ($r === 'catalogue_settings_save' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') store_fail('bad_request', 403);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 65536) store_fail('request_too_large', 413);
    store_out(store_catalogue_save($db, store_body(65536)));
}

// THE OWNER'S CATEGORIES (categories.php, settings row `categories`; CATEGORIES-1202.md). The read carries every set-up category in the owner's order
// with its product counts (total, switched on, listed by the shop's own rule) and the stored spellings that fold to it, then the categories products
// carry that are not set up. The save takes the whole list, all or nothing (400 with a token for the first bad entry, 409 category_builtin /
// category_in_use for a built-in or a category with products left out). The move gives every product of one category another, in one
// transaction. Admin-only (session + X-Sporta-Admin, like every route here), JSON only, and logged by the shutdown hook ($activityActions).
if ($r === 'categories' && $method === 'GET') {
    store_out(store_categories_admin($db));
}
if ($r === 'categories_save' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') store_fail('bad_request', 403);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 65536) store_fail('request_too_large', 413);
    store_out(store_categories_save($db, store_body(65536)));
}
if ($r === 'categories_move' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') store_fail('bad_request', 403);
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) store_fail('request_too_large', 413);
    store_out(store_categories_move($db, store_body(4096)));
}

// THE SITE ICON (favicon), attached to the SEO screen and kept in the database (site-icon.php). The read carries no picture data: the screen shows the
// current icon through the public ?r=site_icon URL. The save takes the three PNG sizes the browser made from the owner's picture, all or nothing;
// the reset puts the shop's own icons back. Both are admin-only like every route here (session + X-Sporta-Admin), JSON only, and logged.
if ($r === 'site_icon' && $method === 'GET') {
    store_out(store_site_icon_status($db));
}
if ($r === 'site_icon_save' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') store_fail('bad_request', 403);
    // 3 x 60,000 base64 characters at most, plus the wrapper
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 200000) store_fail('request_too_large', 413);
    $body = store_body(200000);
    $icons = store_site_icon_validate($body['icons'] ?? null);
    store_out(store_site_icon_save($db, $icons, (string)$admin['email']));
}
if ($r === 'site_icon_reset' && $method === 'POST') {
    store_out(store_site_icon_reset($db));
}

if ($r === 'seo_save' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 8192) store_fail('request_too_large', 413);
    $body = store_body(8192);
    $record = store_seo_validate_record($body);
    $scope = $body['scope'] ?? null;
    if ($scope === 'page') {
        $path = $body['path'] ?? null;
        if (!is_string($path)) store_fail('invalid_seo_path');
        store_out(store_seo_save_page($db, $path, $record));
    }
    if ($scope === 'product') {
        $rawId = $body['product_id'] ?? null;
        if (!is_int($rawId) && !(is_string($rawId) && preg_match('/^[1-9][0-9]{0,9}$/D', $rawId))) {
            store_fail('product_not_found', 404);
        }
        store_out(store_seo_save_product($db, (int)$rawId, $record));
    }
    store_fail('invalid_seo_scope');
}

if ($r === 'settings_save' && $method === 'POST') {
    $b = store_body();
    $name = (string)($b['name'] ?? '');
    $v = is_array($b['value'] ?? null) ? $b['value'] : [];

    if ($name === 'hero') {
        store_setting_save($db, 'hero', [
            // 2s floor: anything faster is unreadable, and WCAG 2.2.2 wants
            // moving content to be pausable, not merely slow. 30s ceiling
            // because past that the second slide is never seen.
            'speed_ms' => max(2000, min(30000, (int)($v['speed_ms'] ?? 6500))),
            // PHP-13: "false" as a string used to switch these ON; now only a real yes/no counts.
            'shuffle'  => store_admin_switch($v, 'shuffle', false),
            'autoplay' => store_admin_switch($v, 'autoplay', false),
            'size'     => in_array($v['size'] ?? '', ['short', 'tall', 'full'], true) ? $v['size'] : 'tall',
        ]);
    } elseif ($name === 'promo_bar') {
        $bool = static function (mixed $raw, string $field, bool $fallback): bool {
            if ($raw === null) return $fallback;
            if (is_bool($raw)) return $raw;
            if ($raw === 1 || $raw === '1') return true;
            if ($raw === 0 || $raw === '0') return false;
            store_fail("invalid_{$field}");
        };
        $enabled = $bool($v['enabled'] ?? null, 'topbar_enabled', false);
        $textEn = store_text($v['text_en'] ?? null, 'topbar_text_en', 0, 160);
        $textAr = store_text($v['text_ar'] ?? null, 'topbar_text_ar', 0, 160);
        if ($enabled && ($textEn === '' || $textAr === '')) store_fail('topbar_text_required');

        $startsAt = store_datetime($v['starts_at'] ?? null);
        $endsAt = store_datetime($v['ends_at'] ?? null);
        if ($startsAt !== null && $endsAt !== null && $startsAt >= $endsAt) {
            store_fail('invalid_topbar_schedule');
        }

        $tone = trim(store_input_string($v['tone'] ?? 'brand', 'topbar_tone', 16));
        if (!in_array($tone, ['brand', 'ink', 'silver'], true)) store_fail('invalid_topbar_tone');
        $alignment = trim(store_input_string($v['alignment'] ?? 'center', 'topbar_alignment', 16));
        if (!in_array($alignment, ['center', 'start'], true)) store_fail('invalid_topbar_alignment');

        $topbar = [
            'enabled'   => $enabled,
            'text_en'   => $textEn,
            'text_ar'   => $textAr,
            'href'      => store_internal_href($v['href'] ?? null) ?? '',
            'starts_at' => $startsAt,
            'ends_at'   => $endsAt,
            'tone'      => $tone,
            'show_dot'  => $bool($v['show_dot'] ?? null, 'topbar_show_dot', true),
            'alignment' => $alignment,
        ];
        store_setting_save($db, 'promo_bar', $topbar);
        // Return the value accepted by the server, not an earlier per-request
        // settings cache. This is what the editor uses as its clean baseline.
        store_out($topbar);
    } elseif ($name === 'checkout') {
        // T-Pay is not a customer method any more (STORE_CUSTOMER_PAY_METHODS): a saved 'tpay' switch is ignored and saved false.
        // PHP-13: a string "false" used to enable the method; only a real yes/no counts.
        $enabled = array_values(array_filter(STORE_CUSTOMER_PAY_METHODS, fn ($m) => store_admin_switch($v, $m, false)));
        if (!$enabled) store_fail('payment_method_required');
        $fee = $v['delivery_fee'] ?? null;
        if (!is_numeric($fee) || (float)$fee < 0 || (float)$fee > 100) store_fail('invalid_delivery_fee');
        $feeFils = (int)round((float)$fee * 1000);
        $default = in_array((string)($v['default_method'] ?? ''), $enabled, true)
            ? (string)$v['default_method'] : $enabled[0];
        store_setting_save($db, 'checkout', [
            'delivery_fee_fils' => $feeFils,
            'knet' => in_array('knet', $enabled, true),
            'tpay' => false,
            'cod' => in_array('cod', $enabled, true),
            'default_method' => $default,
            'notice_en' => mb_substr(trim((string)($v['notice_en'] ?? '')), 0, 240),
            'notice_ar' => mb_substr(trim((string)($v['notice_ar'] ?? '')), 0, 240),
        ]);
    } elseif ($name === 'inventory_finance') {
        $money = static function ($value): float {
            if (!is_numeric($value)) store_fail('invalid_expense');
            $n = (float)$value;
            if ($n < 0 || $n > 100000000) store_fail('invalid_expense');
            return round($n, 3);
        };
        store_setting_save($db, 'inventory_finance', [
            'delivery_expense' => $money($v['delivery_expense'] ?? 0),
            'ads_expense' => $money($v['ads_expense'] ?? 0),
            'fixed_expense' => $money($v['fixed_expense'] ?? 0),
            'variable_expense' => $money($v['variable_expense'] ?? 0),
            'returns_expense' => $money($v['returns_expense'] ?? 0),
            'damage_expense' => $money($v['damage_expense'] ?? 0),
        ]);
    } elseif ($name === 'theme') {
        $db->beginTransaction();
        try {
            $library = store_font_library($db, true);
            $current = store_setting($db, 'theme');
            $fontInput = array_key_exists('fonts', $v) ? ['fonts' => $v['fonts']] : $current;
            $fonts = store_font_choices($fontInput, $library, true);
            // The palette is fixed (store_theme_palette): a colour or the dark switch a save sends is not kept (colour-schema rule).
            $savedTheme = [
            ...store_theme_palette(),
            'radius' => in_array((string)($v['radius'] ?? ''), ['10','16','24'], true) ? (string)$v['radius'] : '16',
            'fonts' => $fonts,
            ];
            store_setting_save($db, 'theme', $savedTheme);
            $db->commit();
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
        $assets = [];
        foreach (array_unique(array_values($fonts)) as $choice) {
            if (str_starts_with($choice, 'custom:')) {
                $id = substr($choice, 7);
                $assets[$id] = ['path' => $library[$id]['path'], 'format' => $library[$id]['format']];
            }
        }
        store_out([...$savedTheme, 'font_assets' => (object)$assets]);
    } elseif ($name === 'text_style') {
        // Strict: an unknown size or weight is refused, never rounded to something else. The answer is what was saved,
        // not the per-request settings cache.
        $clean = store_text_style_clean($v, true);
        store_setting_save($db, 'text_style', $clean);
        store_out($clean);
    } else {
        store_fail('unknown_setting');
    }
    store_out(store_setting($db, $name));
}

// ---------------------------------------------------------------- site content
// The owner's wording for the storefront's fixed text, and the shop's contact
// details (store_site_content* in store.php, which holds every rule). Both
// routes are below the administrator gate, which also requires the
// X-Sporta-Admin header. The save is logged by the shutdown hook above
// ($activityActions): the action name only, never the text.
if ($r === 'content' && $method === 'GET') {
    // `returns` rides along (it has its own save route below) so the editor,
    // like the storefront, reads everything it shows in one request.
    store_out(store_site_content($db) + ['pages' => STORE_CONTENT_PAGES, 'limits' => [
        'overrides' => STORE_CONTENT_MAX_OVERRIDES, 'match' => 400, 'text' => 2000, 'bytes' => STORE_CONTENT_MAX_BYTES,
    ], 'returns' => store_returns_policy($db)]);
}

// Loyalty points (loyalty.php, phase 1): whether points are earned and how many per 1 KWD paid.
// Read here for the /backends screen; saved strictly (an invalid value is refused, never rounded).
if ($r === 'loyalty_settings' && $method === 'GET') {
    $cfg = store_loyalty_config($db);
    store_out(['enabled' => $cfg['enabled'], 'earn_per_kwd' => $cfg['earn_per_kwd'],
               'limits' => ['earn_per_kwd' => [0, STORE_LOYALTY_MAX_EARN]]]);
}

if ($r === 'loyalty_settings_save' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    $checked = store_loyalty_clean(store_body(4096));
    if (!$checked['ok']) store_fail($checked['error'], 422);
    $q = $db->prepare("insert into settings (name, value) values ('loyalty', ?)
                        on duplicate key update value = values(value)");
    $q->execute([json_encode($checked['value'], JSON_UNESCAPED_UNICODE)]);
    store_setting_row($db, 'loyalty', true);
    store_out(store_loyalty_config($db));
}

if ($r === 'content_save' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 2097152) store_fail('request_too_large', 413);
    store_out(store_site_content_save($db, store_body(2097152)));
}

// The returns and exchange rules (window, the two switches) and the wording of
// /returns and /exchange: settings.returns_policy, validated field by field in
// store_returns_policy_save(). The rules are enforced by returns.php.
// What shoppers thought of Sporta AI's answers: the counts and the unhelpful questions (assistant-feedback.php).
if ($r === 'assistant_feedback' && $method === 'GET') {
    require_once __DIR__ . '/assistant-feedback.php';
    store_out(assistant_feedback_read($db));
}
if ($r === 'returns_policy' && $method === 'GET') {
    store_out(store_returns_policy($db));
}

if ($r === 'returns_policy_save' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 65536) store_fail('request_too_large', 413);
    store_out(store_returns_policy_save($db, store_body(65536)));
}

// The storefront's language switcher and default language: settings.language,
// validated in store_language_save(). The answer is the saved value.
if ($r === 'language' && $method === 'GET') {
    store_out(store_language($db));
}

if ($r === 'language_save' && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 4096) store_fail('request_too_large', 413);
    store_out(store_language_save($db, store_body(4096)));
}

// ------------------------------------------------------------------ shipping
// The Shipping setup (store_shipping* in store.php, which holds every rule):
// the base fee (stored as checkout.delivery_fee_fils), each governorate's own
// fee, on/off and delivery time, and the free-delivery threshold. Below the
// administrator gate (session + X-Sporta-Admin). The save is version-guarded
// (409 shipping_changed) and logged by the shutdown hook ($activityActions).
// shipping_preview computes "what a customer pays" for a DRAFT with the
// checkout's own function and saves nothing.
if ($r === 'shipping' && $method === 'GET') {
    store_throttle($db, 'shipping_read', 90, 60);
    store_out(store_shipping_admin($db));
}

if (($r === 'shipping_save' || $r === 'shipping_preview') && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 32768) store_fail('request_too_large', 413);
    if ($r === 'shipping_save') {
        store_throttle($db, 'shipping_save', 20, 60);
        store_out(store_shipping_save($db, store_body(32768)));
    }
    store_throttle($db, 'shipping_preview', 90, 60);
    store_out(store_shipping_preview(store_body(32768)));
}

// ------------------------------------------------------------------ Sporta AI
// The assistant's settings (assistant.php, "the owner's settings"): on/off, the
// welcome in both languages, the model and its API key, the late-order hours and
// the hand-off contact. Saved in settings.assistant_config and, for the key,
// settings.assistant_secret, which NO route returns: the admin sees only
// ai_key_set. Below the administrator gate (session + X-Sporta-Admin); the writes
// also need a JSON body, like content_save. The save is logged by the shutdown
// hook above by action name only, never a value.
if ($r === 'assistant_settings' && $method === 'GET') {
    require_once __DIR__ . '/assistant.php';
    store_out(assistant_admin_view($db, store_config()));
}

if (($r === 'assistant_settings_save' || $r === 'assistant_test') && $method === 'POST') {
    if (strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0])) !== 'application/json'
        || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') {
        store_fail('bad_request', 403);
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 16384) store_fail('request_too_large', 413);
    require_once __DIR__ . '/assistant.php';
    $body = store_body(16384);
    if ($r === 'assistant_settings_save') store_out(assistant_settings_save($db, store_config(), $body));
    // Every press can be a paid model call: a few a minute is plenty for a person.
    store_throttle($db, 'assistant_test', 6, 60);
    store_out(assistant_admin_test($db, store_config(), ($body['lang'] ?? 'ar') === 'en' ? 'en' : 'ar'));
}

// ------------------------------------------------------------- blocked numbers
// The manual half of the cash-on-delivery defence — see antifraud.mysql.sql.
// The automatic cap stops one number flooding the courier; this is where the
// owner records the number that already cost them three wasted trips.
if ($r === 'blocked') {
    store_out($db->query(
        'select id, phone, scope, reason, blocked_by, created_at
           from blocked_customers order by created_at desc limit 500'
    )->fetchAll());
}

if ($r === 'block_customer' && $method === 'POST') {
    $b = store_body();
    // Canonicalised with the SAME function the checkout uses, or the block is
    // recorded against a spelling the order path will never produce and
    // silently protects nothing.
    $phone = store_phone((string)($b['phone'] ?? ''));
    if ($phone === null) store_fail('invalid_phone');
    $scope = ($b['scope'] ?? 'cod') === 'all' ? 'all' : 'cod';
    $reason = mb_substr(trim((string)($b['reason'] ?? '')), 0, 200);

    $db->prepare(
        'insert into blocked_customers (phone, scope, reason, blocked_by) values (?, ?, ?, ?)
         on duplicate key update scope = values(scope), reason = values(reason),
                                 blocked_by = values(blocked_by)'
    )->execute([$phone, $scope, $reason === '' ? null : $reason,
                (string)($_SESSION['admin_email'] ?? '')]);
    store_out(['ok' => true, 'phone' => $phone, 'scope' => $scope]);
}

// Unblocking must be as easy as blocking. A block placed by mistake that
// cannot be undone from the same screen becomes a customer nobody can help.
if ($r === 'unblock_customer' && $method === 'POST') {
    $b = store_body();
    $phone = store_phone((string)($b['phone'] ?? ''));
    if ($phone === null) store_fail('invalid_phone');
    $db->prepare('delete from blocked_customers where phone = ?')->execute([$phone]);
    store_out(['ok' => true]);
}

// ----------------------------------------------------------------- discounts
if ($r === 'discounts') {
    $rows = $db->query('select * from discounts order by kind, code, id')->fetchAll();
    foreach ($rows as &$row) {
        $row['id'] = (int)$row['id'];
        $row['active'] = (bool)$row['active'];
        $row['value'] = (float)$row['value'];
        $row['min_order'] = (float)$row['min_order'];
        $row['usage_limit'] = (int)$row['usage_limit'];
        $row['used_count'] = (int)$row['used_count'];
        $row['live'] = $row['active'] && store_window_open($row['starts_at'], $row['ends_at'])
            && ($row['usage_limit'] === 0 || $row['used_count'] < $row['usage_limit']);
    }
    unset($row);
    store_out($rows);
}

if ($r === 'discount_save' && $method === 'POST') {
    $b = store_body();
    $id = (int)($b['id'] ?? 0);
    $kind = ($b['kind'] ?? 'code') === 'auto' ? 'auto' : 'code';
    $type = ($b['type'] ?? 'percent') === 'fixed' ? 'fixed' : 'percent';

    // Uppercase and stripped to A-Z0-9, so SAVE10 and save10 cannot both
    // exist and a code cannot carry a space the customer will never reproduce.
    $code = null;
    if ($kind === 'code') {
        $code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($b['code'] ?? '')));
        if (strlen($code) < 3 || strlen($code) > 24) store_fail('invalid_code');
    }

    $value = (float)($b['value'] ?? 0);
    // 90% is the per-rule ceiling; store_discounts_for caps the STACK at 60%
    // of the order. Both exist: one stops a typo ("100" meaning 10), the other
    // stops two sane rules adding up to a free order.
    // PCS-26: a percentage is a whole number. The browser's step=1 was the only
    // other check, and the checkout rounds the charge with (int)round() while the
    // list shows the stored decimal, so 10.4 was listed as "10.4% off" and charged
    // 10%. Refused here, so what is saved is what is charged.
    if ($type === 'percent' && ($value < 1 || $value > 90 || floor($value) !== $value)) {
        store_fail('invalid_percent');
    }
    if ($type === 'fixed' && ($value <= 0 || $value > 9999)) store_fail('invalid_amount');

    // PHP-14: the column limits, checked by name. discounts.min_order is decimal(10,3)
    // and usage_limit is int unsigned; a bigger number used to reach the database and
    // fail as a generic 500.
    $minOrder = max(0, (float)($b['min_order'] ?? 0));
    if ($minOrder > 9999999.999) store_fail('invalid_min_order');
    $usageLimit = max(0, (int)($b['usage_limit'] ?? 0));
    if ($usageLimit > 4294967295) store_fail('invalid_usage_limit');

    $fields = [
        'kind'        => $kind,
        'code'        => $code,
        'label'       => store_text($b['label'] ?? null, 'label', 2, 80),
        'type'        => $type,
        'value'       => number_format($value, 3, '.', ''),
        'min_order'   => number_format($minOrder, 3, '.', ''),
        // The spelling the products carry: the match is an exact string, so "Men" over
        // "men" saved a rule that was shown as live and never applied to anything.
        'category'    => store_admin_category($db, $b['category'] ?? null, true),
        'starts_at'   => store_datetime($b['starts_at'] ?? null),
        'ends_at'     => store_datetime($b['ends_at'] ?? null),
        'usage_limit' => $usageLimit,
        // PHP-13: a missing or non-boolean `active` is refused, not read as off.
        // A FORM SAVE sends the whole object, and the live compiled /backends was written when a missing `active` meant off (`!empty`): an absent key
        // stays OFF here (`false`), a wrong TYPE is still refused. The toggle routes (product_active, brand_active, discount_active, cod_paid) keep the
        // strict rule, and the live admin sends an explicit boolean to every one of them (read from its served script, 2026-11-18).
        'active'      => store_admin_switch($b, 'active', false) ? 1 : 0,
    ];
    if ($fields['starts_at'] !== null && $fields['ends_at'] !== null
        && $fields['starts_at'] > $fields['ends_at']) store_fail('sale_dates_backwards');

    $cols = array_keys($fields);
    try {
        if ($id > 0) {
            $set = implode(', ', array_map(fn ($c) => "$c = ?", $cols));
            $db->prepare("update discounts set $set where id = ?")
               ->execute([...array_values($fields), $id]);
        } else {
            $ph = implode(', ', array_fill(0, count($cols), '?'));
            $db->prepare('insert into discounts (' . implode(', ', $cols) . ") values ($ph)")
               ->execute(array_values($fields));
            $id = (int)$db->lastInsertId();
        }
    } catch (Throwable $e) {
        if (str_contains($e->getMessage(), 'Duplicate')) store_fail('code_taken');
        throw $e;
    }
    $q = $db->prepare('select * from discounts where id = ?');
    $q->execute([$id]);
    store_out($q->fetch());
}

// Switched off, never deleted while it has been used: orders reference the
// code they were given, and a report that cannot explain why an order was
// 3 KWD cheaper is a report nobody trusts.
if ($r === 'discount_active' && $method === 'POST') {
    $b = store_body();
    // PHP-13: a missing or non-boolean `active` is refused, not read as off.
    $db->prepare('update discounts set active = ? where id = ?')
       ->execute([store_admin_switch($b, 'active') ? 1 : 0, (int)($b['id'] ?? 0)]);
    store_out(['ok' => true]);
}

if ($r === 'discount_delete' && $method === 'POST') {
    $b = store_body();
    $id = (int)($b['id'] ?? 0);
    $q = $db->prepare('select code from discounts where id = ?');
    $q->execute([$id]);
    $code = $q->fetchColumn();
    if ($code !== false && $code !== null) {
        $u = $db->prepare('select count(*) from orders where discount_code = ?');
        $u->execute([$code]);
        if ((int)$u->fetchColumn() > 0) store_fail('discount_in_use', 409);
    }
    // PHP-15: an AUTOMATIC rule has no code, so the check above never sees it. Its
    // uses are recorded in orders.discount_ids (every rule an order claimed, codes
    // and automatic alike: store_discount_release and store_order_reclaim read it).
    // Deleting a used rule would make a later reinstate drop that use without a
    // trace, so it is refused the same way. Skipped on a database that has not had
    // discount-release.mysql.sql imported, where nothing is recorded yet.
    if (store_column_exists($db, 'orders', 'discount_ids')) {
        $u = $db->prepare('select count(*) from orders
                            where discount_ids is not null and json_contains(discount_ids, ?)');
        $u->execute([json_encode($id)]);
        if ((int)$u->fetchColumn() > 0) store_fail('discount_in_use', 409);
    }
    $db->prepare('delete from discounts where id = ?')->execute([$id]);
    store_out(['ok' => true]);
}

store_fail('not_found', 404);
