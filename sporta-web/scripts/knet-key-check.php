<?php
// READ-ONLY check of the live KNET resource key. Prints its LENGTH, its character type and whether it is a
// known placeholder. It never prints the key or any part of it.
//   php knet-key-check.php <path to knet-config.php>
declare(strict_types=1);

if ($argc !== 2 || !is_file($argv[1])) {
    fwrite(STDERR, "KEY_CHECK_FAIL config file not found\n");
    exit(1);
}
$cfg = require $argv[1];
if (!is_array($cfg) || !array_key_exists('resource_key', $cfg)) {
    fwrite(STDERR, "KEY_CHECK_FAIL no resource_key in the config\n");
    exit(1);
}
$key = (string) $cfg['resource_key'];
$bytes = strlen($key);
$placeholders = ['abcdef0123456789', 'YOUR_TERMINAL_RESOURCE_KEY', ''];
echo 'key_bytes: ' . $bytes . "\n";
echo 'is_placeholder: ' . (in_array($key, $placeholders, true) ? 'yes' : 'no') . "\n";
echo 'only_printable_ascii: ' . (preg_match('/^[\x21-\x7E]+$/', $key) === 1 ? 'yes' : 'no') . "\n";
echo 'only_hex: ' . (preg_match('/^[0-9a-fA-F]+$/', $key) === 1 ? 'yes' : 'no') . "\n";
echo 'usable_for_aes128: ' . ($bytes === 16 ? 'yes' : 'no') . "\n";
echo "KEY_CHECK_DONE\n";
