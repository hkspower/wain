<?php
// READ-ONLY report of the live hero slides: id, active, stored width and height, and the size of the stored photo.
// Prints no photo data and no secret. Uses the shop's own database account (the same secret files the store reads).
//   php hero-slides-report.php <secrets dir>
declare(strict_types=1);

if ($argc !== 2 || !is_dir($argv[1])) {
    fwrite(STDERR, "SLIDES_FAIL usage: php hero-slides-report.php <secrets dir>\n");
    exit(1);
}
$dir = $argv[1];
$read = static function (string $name) use ($dir): string {
    $p = $dir . '/' . $name;
    if (!is_file($p)) { fwrite(STDERR, "SLIDES_FAIL secret file missing: $name\n"); exit(1); }
    return trim((string) file_get_contents($p));
};
try {
    $db = new PDO('mysql:host=mariadb;port=3306;dbname=' . $read('db_name') . ';charset=utf8mb4',
        $read('db_user'), $read('db_pass'), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
} catch (Throwable $e) {
    fwrite(STDERR, 'SLIDES_FAIL database connection refused (' . get_class($e) . ")\n");
    exit(1);
}
$rows = $db->query('select id, active, image_w, image_h, length(image) as image_chars, sort, title_en from hero_slides order by sort, id')->fetchAll();
echo 'slides: ' . count($rows) . "\n";
foreach ($rows as $r) {
    // image_chars is the length of the data URL text; the photo is about three quarters of that in bytes.
    $bytes = $r['image_chars'] === null ? null : (int) round(((int) $r['image_chars']) * 0.75);
    echo sprintf("id=%d active=%d size=%sx%s stored_bytes=%s sort=%d\n",
        $r['id'], $r['active'], $r['image_w'] ?? '?', $r['image_h'] ?? '?', $bytes ?? 'none', $r['sort']);
}
echo "SLIDES_REPORT_DONE\n";
