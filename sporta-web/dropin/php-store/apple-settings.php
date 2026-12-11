<?php
// Sign in with Apple: the owner's settings, kept in the database (owner decision 2026-12-11: editable in /backends).
//
// One row, settings.apple_signin, JSON: {"enabled": bool, "services_id": string, "state_secret": string}. When that row EXISTS it is
// the answer for all three values; when it does not, the server configuration (api/config.php: apple_signin_enabled,
// apple_services_id, apple_state_secret) stands, so a shop that never saves here behaves exactly as before. The checks are in
// apple-lib.php (apple_settings_check); this file is the database side.
//
// The state secret is WRITTEN here and never READ BACK to a browser: apple_settings_view() says only whether one is set. The
// database holds it, as the server configuration does; the database account and its backups are the place to protect it.
//
// Include-only (no output, no route): the callers are apple-auth.php and admin.php, which load store.php first.
// Denied by name in dropin/php-store/.htaccess.

const APPLE_SETTINGS_NAME = 'apple_signin';

// The shop's Apple configuration: the stored row over the server configuration, field by field only when the row exists.
function apple_effective_config(PDO $db, array $cfg): array {
    $row = store_setting_row($db, APPLE_SETTINGS_NAME);
    if ($row === []) return $cfg;
    $cfg['apple_signin_enabled'] = ($row['enabled'] ?? false) === true;
    $cfg['apple_services_id'] = is_string($row['services_id'] ?? null) ? $row['services_id'] : '';
    $cfg['apple_state_secret'] = is_string($row['state_secret'] ?? null) ? $row['state_secret'] : '';
    return $cfg;
}

// Where the values come from right now: 'admin' (the stored row) or 'server' (the configuration file).
function apple_settings_source(PDO $db): string {
    return store_setting_row($db, APPLE_SETTINGS_NAME) === [] ? 'server' : 'admin';
}

// What the Apple form reads: never the secret, only whether one is set. The Services ID is shown: it is an identifier that
// Apple sends back to the browser on every sign-in, not a secret.
function apple_settings_view(PDO $db, array $cfg): array {
    $eff = apple_effective_config($db, $cfg);
    return [
        'enabled' => ($eff['apple_signin_enabled'] ?? false) === true,
        'services_id' => is_string($eff['apple_services_id'] ?? null) ? $eff['apple_services_id'] : '',
        'secret_set' => is_string($eff['apple_state_secret'] ?? null) && strlen($eff['apple_state_secret']) >= 32,
        'source' => apple_settings_source($db),
        'return_url' => APPLE_CALLBACK,
    ];
}

// Writes the checked values (apple_settings_check's 'clean'). store_setting_save() clears the per-request cache, so the next read
// in the same request sees the new row.
function apple_settings_save(PDO $db, array $clean): void {
    store_setting_save($db, APPLE_SETTINGS_NAME, [
        'enabled' => $clean['enabled'] === true,
        'services_id' => (string)$clean['services_id'],
        'state_secret' => (string)$clean['state_secret'],
    ]);
}
