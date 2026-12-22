<?php
// Sends the approved Instagram post that is due, if there is one (instagram.php). Host cron, every five minutes:
//   docker exec -u www-data apache-sporta-1 php /var/www/html/api/cron-instagram.php --run
// At most one post per run, under a database lock, so two runs never overlap.
declare(strict_types=1);
require __DIR__ . '/store.php';
require_once __DIR__ . '/cron-auth.php';
require_once __DIR__ . '/instagram.php';

$cfg = store_config();
if (!sporta_cron_authorized($cfg, PHP_SAPI, $_GET, $GLOBALS['argv'] ?? [], ['--run'])) store_fail('forbidden', 403);
store_out(ig_run(store_db(), $cfg));
