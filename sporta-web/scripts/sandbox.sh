#!/usr/bin/env bash
# The local test rig, in one command. Safe to re-run: anything already up is
# left alone, anything missing is started.
#
#   bash scripts/sandbox.sh          (from sporta-web/)
#
# What it brings up, and which suites need it:
#   MariaDB, database `sporta`      native, knet, tpay, assistant, install-sql
#     loaded from install.mysql.sql + every additive *.mysql.sql
#   :8095  php -S dropin/php-store  native, knet, tpay, assistant
#   :8096  router-native (dist+api) arabic, native-e2e
#   :8188  router-native (dist+api) seo, legal, mobile audits
#   :4173  vite preview (dist)      contrast
#   :8097  fake KNET bank           knet
#   :8098  php -S dropin/php-knet   knet
#   :8099  fake CBK gateway         tpay
#   :8100  php -S dropin/php-cbk    tpay
#
# The three config.php files it writes are TEST configs (fake gateways, a
# local DB user, throwaway keys the fakes expect). They are git-ignored, and
# they are never the server's: the real ones live only on Hostinger and are
# in publish's never-touch list. Nothing here can reach the live site.
set -u
cd "$(dirname "$0")/.."
ROOT=$PWD
LOGS=/tmp/sporta-sandbox
mkdir -p "$LOGS"

say() { printf '%s\n' "$*"; }
up() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
wait_port() { for _ in $(seq 1 50); do up "$1" && return 0; sleep 0.2; done; say "!! :$1 did not come up — see $LOGS"; return 1; }

# ------------------------------------------------------------------ MariaDB
if ! command -v mariadbd >/dev/null; then
  say '-- installing MariaDB'
  (apt-get install -y -q mariadb-server >/dev/null 2>&1 ||
   (apt-get update -q >/dev/null 2>&1 && apt-get install -y -q mariadb-server >/dev/null 2>&1)) ||
   { say '!! could not install MariaDB'; exit 1; }
fi
if ! mariadb -e 'select 1' >/dev/null 2>&1; then
  say '-- starting MariaDB'
  mkdir -p /run/mysqld && chown mysql:mysql /run/mysqld 2>/dev/null
  [ -d /var/lib/mysql/mysql ] || mariadb-install-db --user=mysql >/dev/null 2>&1
  # setsid + </dev/null: the server must outlive the shell that started it (a plain nohup & was killed when that shell exited)
  setsid nohup mariadbd --user=mysql >"$LOGS/mariadb.log" 2>&1 </dev/null &
  # 120 s, not 10: after an unclean shutdown InnoDB runs crash recovery first, and that took 12 s here
  # (started 04:18:15, ready 04:18:27). The loop exits as soon as the server answers, so a clean start is no slower.
  for _ in $(seq 1 600); do mariadb -e 'select 1' >/dev/null 2>&1 && break; sleep 0.2; done
  mariadb -e 'select 1' >/dev/null 2>&1 || { say "!! MariaDB did not start — $LOGS/mariadb.log"; tail -n 5 "$LOGS/mariadb.log" 2>/dev/null | sed 's/^/!!   /'; exit 1; }
fi
mariadb -e "create database if not exists sporta character set utf8mb4 collate utf8mb4_unicode_ci;
  create user if not exists 'sporta'@'localhost' identified by 'test-pass';
  create user if not exists 'sporta'@'127.0.0.1' identified by 'test-pass';
  grant all on sporta.* to 'sporta'@'localhost'; grant all on sporta.* to 'sporta'@'127.0.0.1';
  grant all on \`sqlinst%\`.* to 'sporta'@'localhost';"
SQL=dropin/php-store
mariadb sporta < "$SQL/install.mysql.sql" || { say '!! install.mysql.sql failed'; exit 1; }
for f in "$SQL"/*.mysql.sql; do
  case "$(basename "$f")" in install.mysql.sql|schema.mysql.sql|seed.mysql.sql|brands.mysql.sql|promo.mysql.sql) continue;; esac
  mariadb sporta < "$f" || say "!! $(basename "$f") failed"
done
# The owner's additive migrations that live OUTSIDE dropin/ (sporta-live/*/*.mysql.sql: the birthday columns that customer
# code reads, the admin's Google sign-in column). A rig built without them fails every customer request (found 2026-12-18:
# the schema check of the rig read "customer_accounts.birthday" as missing). Same rule as above: additive, re-runnable.
for f in "$ROOT"/../sporta-live/*/*.mysql.sql; do
  [ -f "$f" ] || continue
  mariadb sporta < "$f" || say "!! $(basename "$f") failed"
done
# Test stock. The live store claims garments inside the order transaction and
# refuses a size that has none (out_of_stock_<slug>_<size>_<left>), and the
# seed carries the shop's real counts — the army-green jacket the suites order
# is genuinely sold out. Every variant gets a deep test shelf instead, reset on
# each run, so a suite never fails because an earlier one bought the last one.
# Test database only; production stock is never touched by this script.
mariadb sporta -e "update product_variants set stock = 1000" || say '!! could not set test stock'
# Test photos: the shop lists a product only with a photo file (product-listable.php). Placeholders, never overwrite a real one.
node scripts/make-test-photos.mjs || say '!! could not write the test photos'
# The admin the suites sign in as. Only inserted when missing, so a re-run
# does not reset anything a suite is in the middle of proving.
HASH=$(php -r 'echo password_hash("correct-horse-battery-kw", PASSWORD_DEFAULT);')
mariadb sporta -e "insert ignore into admin_users (email, password_hash) values ('qa-admin@sporta.test', '$HASH')"

# ---------------------------------------------------------------- test configs
if [ ! -f "$SQL/config.php" ]; then
  # Hand-written and minimal on purpose: test:assistant splices a fake voice
  # in before the closing `];` and refuses to run if tts_ keys are already
  # there, so this must NOT be a copy of config.example.php.
  cat > "$SQL/config.php" <<'PHP'
<?php
return [
    'db_host'  => 'localhost',
    'db_name'  => 'sporta',
    'db_user'  => 'sporta',
    'db_pass'  => 'test-pass',
    'cron_key' => 'sandbox-cron-key-0123456789',
    // The suites place orders back to back from one address; the one-order-
    // a-minute cooldown is proven on its own store by test:order-cooldown.
    'order_cooldown_seconds' => 0,
    // Admin, customer and Google-flow sessions in scratch directories, never inside the repo.
    'admin_session_dir' => '/tmp/sporta-sandbox-admin-sessions',
    'customer_session_dir' => '/tmp/sporta-sandbox-customer-sessions',
    'google_session_dir' => '/tmp/sporta-sandbox-google-sessions',
];
PHP
fi
# A sandbox whose config.php predates the order cooldown gets the key added,
# or every suite that places two orders in a minute would meet the 429.
if ! grep -q "order_cooldown_seconds" "$SQL/config.php"; then
  php -r '$f = $argv[1]; $s = file_get_contents($f);
    $s = preg_replace("/\];\s*$/", "    \x27order_cooldown_seconds\x27 => 0,\n];\n", $s, 1);
    file_put_contents($f, $s);' "$SQL/config.php" || say '!! could not add order_cooldown_seconds to the test config'
fi
if ! grep -q "admin_session_dir" "$SQL/config.php"; then
  php -r '$f = $argv[1]; $s = file_get_contents($f);
    $s = preg_replace("/\];\s*$/", "    \x27admin_session_dir\x27 => \x27/tmp/sporta-sandbox-admin-sessions\x27,\n];\n", $s, 1);
    file_put_contents($f, $s);' "$SQL/config.php" || say '!! could not add admin_session_dir to the test config'
fi
for K in customer google; do
  if ! grep -q "${K}_session_dir" "$SQL/config.php"; then
    php -r '$f = $argv[1]; $k = $argv[2]; $s = file_get_contents($f);
      $s = preg_replace("/\];\s*$/", "    \x27" . $k . "_session_dir\x27 => \x27/tmp/sporta-sandbox-" . $k . "-sessions\x27,\n];\n", $s, 1);
      file_put_contents($f, $s);' "$SQL/config.php" "$K" || say "!! could not add ${K}_session_dir to the test config"
  fi
done
# The listing rule (product-listable.php, owner 2026-11-18 "auto hide any products without price, SKU, name and image") has two switches that are ON
# unless the config says exactly false. The photo rule stays on in the rig (the suites that prove it hide a product with no photo need it). The SKU
# rule is OFF in the rig: the seed catalogue keeps its accessories (backpack, cap, phone strap) with NO size rows, the live shop gives them a size ONE,
# and every other suite lists and orders those products. test:native proves the SKU rule end to end in a PHP process with the switch on, and
# test:product-listing proves the rule itself.
if ! grep -q "hide_products_without_photo" "$SQL/config.php"; then
  php -r '$f = $argv[1]; $s = file_get_contents($f);
    $s = preg_replace("/\];\s*$/", "    \x27hide_products_without_photo\x27 => true,\n];\n", $s, 1);
    file_put_contents($f, $s);' "$SQL/config.php" || say '!! could not add hide_products_without_photo to the test config'
fi
if ! grep -q "hide_products_without_sku" "$SQL/config.php"; then
  php -r '$f = $argv[1]; $s = file_get_contents($f);
    $s = preg_replace("/\];\s*$/", "    \x27hide_products_without_sku\x27 => false,\n];\n", $s, 1);
    file_put_contents($f, $s);' "$SQL/config.php" || say '!! could not add hide_products_without_sku to the test config'
fi
if [ ! -f dropin/php-knet/config.php ]; then
  php -r '
    $c = require "dropin/php-knet/config.example.php";
    $c["env"] = "test";
    $c["test_url"] = "http://127.0.0.1:8097/fake-knet-bank.php";
    $c["tranportal_id"] = "TESTID001"; $c["tranportal_password"] = "testpass";
    $c["resource_key"] = "abcdef0123456789";
    $c["response_url"] = "http://127.0.0.1:8098/callback.php";
    $c["error_url"]    = "http://127.0.0.1:8098/callback.php";
    $c["result_page_url"] = "https://www.sporta.com.kw/payment/result";
    $c["log_file"] = "/tmp/knet-test.log";
    $c["mysql_host"] = "127.0.0.1"; $c["mysql_name"] = "sporta";
    $c["mysql_user"] = "sporta";    $c["mysql_pass"] = "test-pass";
    file_put_contents("dropin/php-knet/config.php", "<?php\nreturn " . var_export($c, true) . ";\n");'
fi
if [ ! -f dropin/php-cbk/config.php ]; then
  php -r '
    $c = require "dropin/php-cbk/config.example.php";
    $c["env"] = "test";
    $c["test_base"] = "http://127.0.0.1:8099";
    $c["client_id"] = "TESTCLIENT"; $c["client_secret"] = "testsecret"; $c["encrp_key"] = "TESTENCRP";
    $c["return_url"] = "http://127.0.0.1:8100/callback.php";
    $c["result_page_url"] = "https://www.sporta.com.kw/payment/result";
    $c["log_file"] = "/tmp/cbk-test.log";
    $c["token_cache_file"] = "/tmp/.cbk_token_test.json";
    $c["mysql_host"] = "127.0.0.1"; $c["mysql_name"] = "sporta";
    $c["mysql_user"] = "sporta";    $c["mysql_pass"] = "test-pass";
    file_put_contents("dropin/php-cbk/config.php", "<?php\nreturn " . var_export($c, true) . ";\n");'
fi

# ---------------------------------------------------------------------- build
# The browser suites test what ships, so they test dist/. Rebuilt when any
# source is newer than the last build.
if [ ! -f dist/index.html ] || [ -n "$(find src public index.html -newer dist/index.html -print -quit 2>/dev/null)" ]; then
  say '-- building dist/'
  VITE_PHP_API_URL= VITE_PAY_BASE_URL= VITE_CBK_BASE_URL= npx vite build >"$LOGS/build.log" 2>&1 ||
    { say "!! build failed — $LOGS/build.log"; exit 1; }
fi

# -------------------------------------------------------------------- servers
serve() { # port, log name, args...
  local port=$1 name=$2; shift 2
  up "$port" && return 0
  # setsid + </dev/null: detached from the calling shell, so the server outlives the command that started it
  setsid nohup "$@" >"$LOGS/$name.log" 2>&1 </dev/null &
  wait_port "$port"
}
serve 8095 store  php -S 127.0.0.1:8095 -t dropin/php-store
serve 8096 site   php -S 127.0.0.1:8096 scripts/router-native.php
serve 8188 seo    php -S 127.0.0.1:8188 scripts/router-native.php
serve 8097 bank   php -S 127.0.0.1:8097 -t scripts
serve 8098 knet   php -S 127.0.0.1:8098 -t dropin/php-knet
serve 8099 cbkgw  php -S 127.0.0.1:8099 -t scripts scripts/fake-cbk-gateway.php
serve 8100 cbk    php -S 127.0.0.1:8100 -t dropin/php-cbk
serve 4173 preview npx vite preview --host localhost --port 4173 --strictPort

say "sandbox up — logs in $LOGS"
