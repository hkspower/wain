<?php
// Puts prepared Instagram posts (ops/instagram-posts/<set>/posts.json and its pictures) into the shop's list, WAITING FOR THE
// OWNER'S APPROVAL: nothing is approved here and nothing goes out. Each post passes the same rules as one added in /backends
// (instagram.php ig_save), and what its pictures say is compared with the shop.
//   php scripts/instagram-load-posts.php --api <the api folder> --set <folder>            the plan; writes nothing
//   php scripts/instagram-load-posts.php --api <the api folder> --set <folder> --apply
// A post whose title is in the list already is left alone, so running it twice adds nothing.
declare(strict_types=1);
$opt = getopt('', ['api:', 'set:', 'apply']);
if (PHP_SAPI !== 'cli' || !isset($opt['api'], $opt['set'])) { fwrite(STDERR, "usage: --api DIR --set DIR [--apply]\n"); exit(2); }
require $opt['api'] . '/store.php';
require_once $opt['api'] . '/instagram.php';

$db = store_db();
$products = ig_products($db);
$have = $db->query('select title from instagram_posts')->fetchAll(PDO::FETCH_COLUMN);
$posts = json_decode((string) file_get_contents($opt['set'] . '/posts.json'), true, 16, JSON_THROW_ON_ERROR);
$added = $wrong = 0;
foreach ($posts as $p) {
    $problems = ig_problems($products, $p['checks']);
    $wrong += count($problems);
    $note = $problems === [] ? 'true today' : 'NOT TRUE TODAY: ' . json_encode($problems, JSON_UNESCAPED_UNICODE);
    if (in_array($p['title'], $have, true)) { echo "there  {$p['title']}  $note\n"; continue; }
    foreach ($p['images'] as &$i) {
        if (preg_match('/^[a-z0-9-]+\.jpg$/D', $i['file']) !== 1) { fwrite(STDERR, "bad file name\n"); exit(2); }
        $i = ['image' => 'data:image/jpeg;base64,' . base64_encode((string) file_get_contents($opt['set'] . '/' . $i['file'])), 'alt' => $i['alt']];
    }
    unset($i);
    if (isset($opt['apply'])) { $id = ig_save($db, $p); $added++; echo "added  #$id  {$p['title']}  $note\n"; }
    else echo 'TODO   ' . $p['title'] . '  ' . count($p['images']) . " picture(s)  $note\n";
}
echo isset($opt['apply']) ? "LOAD_OK added=$added wrong=$wrong\n" : "PLAN_OK wrong=$wrong\n";
