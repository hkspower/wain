-- Sporta native backend — MySQL schema.
--
-- Import once in hPanel -> Databases -> phpMyAdmin -> Import (or paste into the
-- SQL tab). Safe to re-run: everything is IF NOT EXISTS and the seed matches on
-- slug, so prices update in place and nothing duplicates.
--
-- This carries every rule the Postgres schema this shop started on carried,
-- the same decisions: DECIMAL(10,3) because KWD has three decimal places and
-- floats lose fils; sizes and fits as CHECK lists because a text column fed
-- from a JSON body must not be free storage; utf8mb4 because the catalogue is
-- Arabic and utf8mb3 silently truncates at the first 4-byte glyph.

set names utf8mb4;

create table if not exists products (
  id        int unsigned auto_increment primary key,
  slug      varchar(80)  not null unique,
  name_en   varchar(160) not null,
  name_ar   varchar(160) not null,
  desc_en   text         null,
  desc_ar   text         null,
  price     decimal(10,3) not null,
  category  varchar(40)  null,
  image     varchar(500) null,
  active    tinyint(1)   not null default 1,
  created_at timestamp   not null default current_timestamp
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- products.updated_at: the sitemap's <lastmod> (sitemap-products.php) reads it, and
-- until now the column did not exist, so every product went out with no date.
-- Additive. On the first import every existing product takes today's date once;
-- after that a change to the row moves it.
alter table products
  add column if not exists updated_at timestamp not null default current_timestamp
    on update current_timestamp;

create table if not exists orders (
  id             int unsigned auto_increment primary key,
  track_id       varchar(30) not null unique,
  amount         decimal(10,3) not null default 0,
  payment_status varchar(10) not null default 'pending',
  payment_method varchar(10) not null default 'knet',
  fulfilment_status varchar(12) not null default 'unfulfilled',
  -- The bank's answer, written by callback.php. Same cbk_* names as the
  -- Postgres schema so the callback code differs only in its storage driver.
  cbk_status      varchar(30)  null,
  cbk_message     varchar(200) null,
  cbk_paymentid   varchar(60)  null,
  cbk_transaction varchar(60)  null,
  cbk_authcode    varchar(30)  null,
  cbk_reference   varchar(60)  null,
  cbk_receipt     varchar(60)  null,
  cbk_paytype     varchar(20)  null,
  customer_name        varchar(80) null,
  customer_phone       varchar(15) null,
  customer_governorate varchar(20) null,
  customer_area        varchar(60) null,
  customer_block       varchar(12) null,
  customer_street      varchar(40) null,
  customer_building    varchar(24) null,
  customer_floor       varchar(16) null,
  customer_flat        varchar(16) null,
  customer_note        varchar(280) null,
  paid_at    timestamp null,
  fulfilled_at timestamp null,
  created_at timestamp not null default current_timestamp,
  constraint orders_payment_status_ck  check (payment_status  in ('pending','paid','failed','review','refunded','voided')),
  constraint orders_payment_method_ck  check (payment_method  in ('knet','tpay','cod')),
  constraint orders_fulfilment_ck      check (fulfilment_status in ('unfulfilled','packed','shipped','delivered','cancelled'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_orders_created on orders (created_at);

create table if not exists order_items (
  id         int unsigned auto_increment primary key,
  order_id   int unsigned not null,
  product_id int unsigned not null,
  qty        int not null,
  unit_price decimal(10,3) not null default 0,
  size       varchar(4) null,
  fit        varchar(10) null,
  constraint fk_items_order   foreign key (order_id)   references orders (id) on delete cascade,
  constraint fk_items_product foreign key (product_id) references products (id),
  constraint items_qty_ck  check (qty between 1 and 99),
  constraint items_size_ck check (size is null or size in ('S','M','L','XL','2XL','3XL','4XL','5XL','ONE')),
  constraint items_fit_ck  check (fit  is null or fit  in ('normal','slim','loose','oversize','boxy','tank'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_items_order on order_items (order_id);

create table if not exists product_variants (
  sku    varchar(30) not null primary key,
  slug   varchar(80) not null,
  size   varchar(4)  not null,
  stock  int not null default 0,
  -- Wholesale cost. The public stock endpoint NEVER selects this column — it
  -- is the one commercially sensitive number in the schema.
  cost_aed decimal(10,2) null,
  constraint variants_stock_ck check (stock >= 0)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_variants_slug on product_variants (slug);

-- Inventory accounting is additive so an existing catalogue keeps every SKU
-- and count. `inventory_version` is the optimistic-lock token returned to the
-- admin; every audited write increments it while holding the variant row lock.
alter table product_variants
  add column if not exists low_stock_threshold int unsigned not null default 2 after stock,
  add column if not exists unit_cost_kwd decimal(10,3) null after cost_aed,
  add column if not exists inventory_version bigint unsigned not null default 0 after unit_cost_kwd,
  add column if not exists updated_at timestamp not null default current_timestamp
    on update current_timestamp after inventory_version;

-- The original AHED costs were stored in AED. Preserve any KWD cost already
-- entered and initialise only missing values using the shipment's recorded FX.
update product_variants
   set unit_cost_kwd = round(cost_aed / 11.95, 3)
 where unit_cost_kwd is null and cost_aed is not null;

create table if not exists admin_users (
  id            int unsigned auto_increment primary key,
  email         varchar(120) not null unique,
  google_sub    varchar(255) null unique,
  password_hash varchar(255) not null,
  must_change_password tinyint(1) not null default 0,
  temporary_password_expires_at timestamp null,
  temporary_password_used_at timestamp null,
  failed_attempts int not null default 0,
  locked_until  timestamp null,
  last_login_at timestamp null,
  totp_secret  varchar(64) null,
  totp_enabled tinyint(1) not null default 0,
  totp_last_step bigint null,
  created_at    timestamp not null default current_timestamp
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists admin_activity_log (
  id bigint unsigned auto_increment primary key,
  actor_admin_id int unsigned null,
  actor_email varchar(120) not null,
  action_key varchar(80) not null,
  created_at timestamp not null default current_timestamp,
  index idx_admin_activity_created (created_at, id),
  index idx_admin_activity_actor (actor_admin_id, created_at),
  constraint fk_admin_activity_actor foreign key (actor_admin_id)
    references admin_users(id) on delete set null
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- One-time backup codes for the administrator's authenticator passcode.
-- Only SHA-256 hashes are stored; each code is shown once at enrollment.
create table if not exists admin_recovery_codes (
  admin_id   int unsigned not null,
  code_hash  char(64) not null,
  used_at    timestamp null,
  created_at timestamp not null default current_timestamp,
  primary key (admin_id, code_hash),
  constraint admin_recovery_owner_fk foreign key (admin_id) references admin_users(id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- One-time password-reset links for admin accounts.  Only the SHA-256 token
-- is stored; the value sent by email cannot be recovered from this table.
create table if not exists admin_password_resets (
  id          bigint unsigned auto_increment primary key,
  admin_id    int unsigned not null,
  token_hash  char(64) not null unique,
  expires_at  datetime not null,
  used_at     datetime null,
  request_ip  char(64) null,
  created_at  timestamp not null default current_timestamp,
  constraint fk_admin_reset_user foreign key (admin_id) references admin_users(id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_admin_reset_account on admin_password_resets (admin_id, used_at, expires_at);

-- Immutable inventory audit history. Stock counts, cost and low-stock settings
-- are snapshotted before and after each change so the current balance can be
-- explained without trusting a mutable product row or a browser calculation.
create table if not exists inventory_movements (
  id bigint unsigned auto_increment primary key,
  sku varchar(30) not null,
  type varchar(20) not null,
  before_stock int unsigned not null,
  after_stock int unsigned not null,
  delta int not null,
  before_unit_cost_kwd decimal(10,3) null,
  after_unit_cost_kwd decimal(10,3) null,
  before_low_stock_threshold int unsigned not null,
  after_low_stock_threshold int unsigned not null,
  inventory_version bigint unsigned not null,
  note varchar(500) not null,
  actor_admin_id int unsigned null,
  actor_email varchar(120) not null,
  created_at timestamp not null default current_timestamp,
  constraint inventory_movement_variant_fk
    foreign key (sku) references product_variants(sku),
  constraint inventory_movement_admin_fk
    foreign key (actor_admin_id) references admin_users(id) on delete set null,
  constraint inventory_movement_type_ck check (type in
    ('receive','return','damage','count','variant_update','legacy_set_stock')),
  constraint inventory_movement_stock_ck check
    (before_stock <= 999999 and after_stock <= 999999
     and cast(after_stock as signed) = cast(before_stock as signed) + delta)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_inventory_movements_sku_id
  on inventory_movements (sku, id);
create index if not exists idx_inventory_movements_created_id
  on inventory_movements (created_at, id);

-- The transactional outbox — see FULFILMENT.md for the design,
-- same reasoning: the message row is written in the order's own transaction so
-- an order cannot exist without its warehouse message, and sending is a
-- separate job (cron-fulfilment.php) that drains and marks.
create table if not exists fulfilment_outbox (
  id         int unsigned auto_increment primary key,
  order_id   int unsigned not null,
  kind       varchar(10) not null,
  payload    json not null,
  created_at timestamp not null default current_timestamp,
  sent_at    timestamp null,
  attempts   int not null default 0,
  last_error varchar(500) null,
  -- MySQL has no partial indexes, and a plain UNIQUE(order_id, kind) would be
  -- wrong: an order can FAIL and then be PAID on a retry of the same track id,
  -- which is legitimately two 'payment' messages. Only 'new' must be unique —
  -- one picking list per order — so a generated column carries the order_id
  -- only for 'new' rows, and the unique index ignores the NULLs on the rest.
  new_once   int unsigned generated always as (case when kind = 'new' then order_id else null end) stored,
  constraint fk_outbox_order foreign key (order_id) references orders (id) on delete cascade,
  -- The five kinds the warehouse hears about: the picking list ('new'), the
  -- payment outcome ('payment'), the "do not ship" for an order cancelled
  -- after the picking list went out ('cancel'), the order put back on
  -- ('reinstate'), and "the delivery details changed after the list went
  -- out" ('update'). An existing database gets the wider list from
  -- outbox-kinds.mysql.sql — this line only shapes a fresh install. Until
  -- that is imported, every 'cancel' is refused by this CHECK and the cash
  -- sweeper cancels nothing (native-backend-test: "the sweeper cancels ..."),
  -- and an edit of a sent order's address saves but queues no notice.
  constraint outbox_kind_ck check (kind in ('new','payment','cancel','reinstate','update'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- One picking list per order, guaranteed by the index rather than by memory.
-- Only kind 'new' has a non-null new_once, so a 'cancel' or 'reinstate' row
-- for the same order never collides with the picking list.
create unique index if not exists uq_outbox_new on fulfilment_outbox (new_once);

-- ---------------------------------------------------------------- brands
-- The brands the shop carries, managed from the admin: name, logo, and
-- whether the storefront shows them.
--
-- THE LOGO LIVES IN THIS TABLE, as a `data:image/...;base64,…` URL, and that
-- is deliberate. Uploading a file would mean a PHP endpoint that WRITES to the
-- web root, and this project has a standing rule against exactly that — the
-- live server once carried a sporta-deploy.php that answered to anyone on the
-- internet. A row in a table cannot be executed, cannot be fetched directly,
-- and is backed up with everything else. store_data_image() caps the size and
-- allows only png/jpeg/webp — never SVG, which can carry script.
--
-- Brands are admin-managed; the logo is a capped data: URI in the row,
-- so the admin screen cannot tell the two backends apart.
create table if not exists brands (
  id        int unsigned auto_increment primary key,
  slug      varchar(80)  not null unique,
  name_en   varchar(80)  not null,
  name_ar   varchar(80)  not null,
  -- mediumtext, not text: a 64 KB text column silently TRUNCATES a base64
  -- logo, and a truncated data URL renders as a broken image with no error
  -- anywhere. mediumtext holds 16 MB; store_data_image() caps it long before.
  logo      mediumtext   null,
  active    tinyint(1)   not null default 1,
  sort      int          not null default 0,
  created_at timestamp   not null default current_timestamp,
  updated_at timestamp   not null default current_timestamp on update current_timestamp
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- ===========================================================================
-- Hero slides, settings, promotions and discounts.
--
-- Byte-for-byte the same statements as promo.mysql.sql, which exists so a shop
-- set up BEFORE this feature can add it without re-importing the whole schema.
-- Both are `if not exists` / `add column if not exists`, so importing either or
-- both, in any order, any number of times, converges on the same database.
-- Keep them in step: a divergence here means a fresh install and an upgraded
-- one disagree about the shape of the shop, and only one of them is tested.
-- ===========================================================================

-- ---------------------------------------------------------------- hero slides
--
-- The image lives IN THE ROW, not as a file. That is the same rule the brand
-- logos follow and it exists because an upload endpoint has to write into the
-- web root, which this project forbids outright — the live server already had
-- one such endpoint answering to the whole internet.
--
-- But a hero photograph is two orders of magnitude bigger than a brand logo,
-- so it is NOT inlined into the storefront's JSON the way a logo is. The
-- catalogue response carries a URL; api.php?r=slide_image serves the bytes
-- with a content hash in the query string and a one-year immutable cache. The
-- home page therefore pays one cacheable image request per slide, which is
-- what it would have paid for a file, and nothing writes to disk.
create table if not exists hero_slides (
  id         int unsigned auto_increment primary key,
  sort       int          not null default 0,
  active     tinyint(1)   not null default 1,

  title_en   varchar(120) null,
  title_ar   varchar(120) null,
  subtitle_en varchar(200) null,
  subtitle_ar varchar(200) null,
  cta_label_en varchar(40) null,
  cta_label_ar varchar(40) null,
  cta_href   varchar(200) null,

  -- The bytes, base64 in a data: URI exactly as store_data_image() validates
  -- it. longtext because mediumtext (16 MB) is ample but the base64 of a large
  -- photograph plus the prefix should never be the thing that truncates.
  image      longtext     null,
  -- sha256 of the image, used as the cache-busting ?v= so a replaced photo is
  -- picked up immediately despite the immutable cache on the old URL.
  image_hash char(64)     null,
  image_w    int          null,
  image_h    int          null,

  -- Where the subject sits, as percentages. This is the "area" control: the
  -- slide crops to fill, so a subject near an edge gets cut without it.
  focal_x    tinyint unsigned not null default 50,
  focal_y    tinyint unsigned not null default 50,

  created_at timestamp    not null default current_timestamp,
  updated_at timestamp    not null default current_timestamp on update current_timestamp,
  constraint hero_focal_x_ck check (focal_x between 0 and 100),
  constraint hero_focal_y_ck check (focal_y between 0 and 100)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_hero_sort on hero_slides (active, sort);

-- ------------------------------------------------------------------- settings
--
-- Small, named pieces of site configuration the owner changes without a
-- deploy: the slider's speed, whether it shuffles, how tall it is, and the
-- promo bar's text. A key/value table rather than a column per setting, so
-- adding one is an INSERT and not a migration on a live shop.
--
-- The value is JSON so a setting can be a record (the promo bar is bilingual
-- and scheduled) without inventing a table for each.
create table if not exists settings (
  name       varchar(40) primary key,
  value      text        not null,
  updated_at timestamp   not null default current_timestamp on update current_timestamp
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- Defaults that match what the site does today, so importing this changes
-- nothing until the owner edits it. 6500 ms is the interval HeroSlider shipped
-- with; 'tall' is its current height.
insert into settings (name, value) values
  ('hero', '{"speed_ms":6500,"shuffle":false,"size":"tall","autoplay":true}'),
  ('promo_bar', '{"enabled": true, "text_en": "Delivery within 24 hours in Kuwait · KNET, cards & cash on delivery", "text_ar": "التوصيل خلال ٢٤ ساعة داخل الكويت · كي نت والبطاقات والدفع عند الاستلام", "href": "", "starts_at": null, "ends_at": null, "tone": "brand", "show_dot": true, "alignment": "center"}')
on duplicate key update name = name;   -- never clobber a value already set

-- ------------------------------------------------- promotions on the products
--
-- A sale price alongside the real one, so the shop can show "was 12.000, now
-- 9.000" and go back afterwards without anybody retyping the original. The
-- window may be open-ended at either end: no start = live now, no end = until
-- switched off.
--
-- `if not exists` on add column is MariaDB 10.2+ and MySQL 8.0.29+; Hostinger
-- runs MariaDB, and re-running this file is therefore safe.
alter table products add column if not exists sale_price     decimal(10,3) null after price;
alter table products add column if not exists sale_starts_at datetime      null after sale_price;
alter table products add column if not exists sale_ends_at   datetime      null after sale_starts_at;
alter table products add column if not exists featured       tinyint(1)    not null default 0;
alter table products add column if not exists featured_sort  int           not null default 0;

create index if not exists idx_products_featured on products (featured, featured_sort);

-- --------------------------------------------------------------- rate limiting
--
-- A fixed-window counter keyed by a keyed HASH of bucket + abuse identity.
-- Public routes normally use the client IP. Admin authentication also uses a
-- separate normalised-email identity so rotating IPs cannot bypass account
-- limits, while the database never stores raw email or IP values here. It was
-- originally added for `?r=discount`, an oracle that must not be unlimited.
--
-- In MySQL rather than a cache server or a file, because this runs on shared
-- hosting where neither exists and the request is already holding a database
-- connection. The IP is hashed: this is abuse control, not a visitor log, and
-- a table of who-asked-what is a liability with no use.
--
-- Swept opportunistically by store_throttle(), so it needs no cron.
create table if not exists rate_limit (
  bucket_key   char(32)     not null,
  window_start int unsigned not null,
  hits         int unsigned not null default 0,
  primary key (bucket_key, window_start)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_rate_limit_sweep on rate_limit (window_start);

-- ------------------------------------------------------------------ discounts
--
-- Two kinds in one table, because they are the same arithmetic and splitting
-- them would mean writing the validity window, the minimum, the limits and the
-- money maths twice — and one copy would drift. `kind` says whether a customer
-- has to type it:
--
--   'code'  the customer enters it at checkout
--   'auto'  it applies itself when the order qualifies
--
-- There is no free-delivery type because delivery is already free; adding one
-- would be a discount off nothing.
create table if not exists discounts (
  id          int unsigned auto_increment primary key,
  kind        varchar(6)   not null default 'code',
  -- Stored uppercase and unique, so SAVE10 and save10 cannot both exist.
  -- NULL for automatic rules, and MySQL lets NULLs repeat in a unique index.
  code        varchar(24)  null unique,
  label       varchar(80)  not null,
  type        varchar(8)   not null default 'percent',
  -- percent: 1-90. fixed: an amount in KWD.
  value       decimal(10,3) not null,
  -- Only orders at or above this subtotal qualify. 0 = no minimum.
  min_order   decimal(10,3) not null default 0,
  -- Restrict to one category, or NULL for the whole shop. When set, the
  -- discount is computed on the qualifying lines only.
  category    varchar(40)  null,
  starts_at   datetime     null,
  ends_at     datetime     null,
  -- 0 = unlimited. used_count is incremented in the SAME transaction as the
  -- order, so two simultaneous checkouts cannot both take the last one.
  usage_limit int unsigned not null default 0,
  used_count  int unsigned not null default 0,
  active      tinyint(1)   not null default 1,
  created_at  timestamp    not null default current_timestamp,
  updated_at  timestamp    not null default current_timestamp on update current_timestamp,
  constraint discounts_kind_ck  check (kind in ('code','auto')),
  constraint discounts_type_ck  check (type in ('percent','fixed')),
  constraint discounts_value_ck check (value > 0),
  -- An automatic rule has no code; a code rule must have one. Enforced here so
  -- a bad row cannot be created by any path, admin or otherwise.
  constraint discounts_code_ck  check ((kind = 'auto' and code is null)
                                    or (kind = 'code' and code is not null))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_discounts_live on discounts (active, kind);

-- ------------------------------------------------------- what the order kept
--
-- The order records what was actually charged and why. subtotal is the price
-- of the goods before any discount; amount stays what the customer pays and
-- what the bank is asked for, so nothing in the payment path has to know that
-- discounts exist. discount_label is a snapshot: renaming or deleting a
-- discount later must not rewrite the history of an order.
alter table orders add column if not exists subtotal        decimal(10,3) not null default 0 after amount;
alter table orders add column if not exists discount_amount decimal(10,3) not null default 0 after subtotal;
alter table orders add column if not exists discount_code   varchar(24)   null after discount_amount;

-- Delivery is 1.000 KWD flat, every governorate, every payment method. Stored
-- per order rather than assumed from a constant, because an order is a record
-- of what was actually charged: if the fee changes next year, every invoice
-- and every warehouse message already written must keep saying what that
-- customer really paid. Added AFTER the discount — see STORE_DELIVERY_FEE_FILS.
alter table orders add column if not exists delivery_fee decimal(10,3) not null default 0 after discount_amount;

-- Some products cannot be exchanged at all — women's clothing, by the shop's
-- policy. A flag on the row, not a category rule: the women's Sculpt, Cloudsoft
-- and Define JACKETS live under category 'outerwear', so `category = 'women'`
-- would have left ten of them exchangeable while the matching tops were not.
-- The owner can also change one product's mind in /backends without moving it
-- between categories, which would reshuffle the shop.
alter table products add column if not exists no_exchange tinyint(1) not null default 0 after active;
alter table orders add column if not exists discount_label  varchar(200)  null after discount_code;

-- Existing orders predate discounts: their subtotal is simply their amount.
update orders set subtotal = amount where subtotal = 0 and amount > 0;

-- ------------------------------------------------------------------- indexes
--
-- Added when the shop was small and every plan looked fine. They are here for
-- the shape the tables grow into, not the shape they have:
--
--   orders          the admin's Orders screen filters by payment or fulfilment
--                   status and always sorts newest-first. Without a composite
--                   index each filtered view is a full scan plus a filesort,
--                   and it gets slower with every order ever taken.
--   fulfilment_outbox  the cron claims work every five minutes, forever, from a
--                   table that only grows — sent rows are KEPT, deliberately,
--                   because they are the record that the warehouse was told.
--                   Measured before this index: type ALL, Using filesort.
--   orders.discount_code  the guard that refuses to delete a discount an order
--                   was placed with. A scan per delete.
create index if not exists idx_orders_payment    on orders (payment_status, created_at);
create index if not exists idx_orders_fulfilment on orders (fulfilment_status, created_at);
create index if not exists idx_orders_discount   on orders (discount_code);
create index if not exists idx_outbox_pending    on fulfilment_outbox (sent_at, attempts, created_at);

-- ===========================================================================
-- WhatsApp order updates to the customer.
--
-- Byte-for-byte the same statements as whatsapp.mysql.sql, which exists so a
-- shop set up BEFORE this feature can add it without re-importing. Keep them
-- in step: a divergence means a fresh install and an upgraded one disagree
-- about the shape of the shop, and only one of them is tested.
-- ===========================================================================
alter table orders add column if not exists customer_lang varchar(2) null after customer_note;

-- ------------------------------------------------------------ whatsapp_outbox
create table if not exists whatsapp_outbox (
  id         int unsigned auto_increment primary key,
  order_id   int unsigned not null,
  -- 'confirmed' the bank settled and the order is real
  -- 'shipped'   it left the warehouse
  kind       varchar(12) not null,
  -- E.164 WITHOUT the plus, which is what the Cloud API wants: 96599887766.
  -- Snapshotted at queue time rather than joined at send time, so correcting a
  -- customer's number in the admin cannot silently redirect a message that was
  -- already queued for the old one.
  to_e164    varchar(20) not null,
  -- The approved template name and the language it was queued for, both
  -- snapshotted for the same reason: renaming a template in Meta's console
  -- must not rewrite what an already-queued message claims to be.
  template   varchar(80) not null,
  lang       varchar(5)  not null default 'ar',
  payload    json not null,
  created_at timestamp not null default current_timestamp,
  sent_at    timestamp null,
  attempts   int not null default 0,
  last_error varchar(500) null,
  -- The message id Meta hands back, so a delivery question has an answer that
  -- does not depend on anyone's memory.
  wa_message_id varchar(120) null,
  -- ONE message per order per kind, enforced by the index and not by care.
  -- A callback that fires twice — which KNET's does, through the customer's
  -- browser — must not send the customer two confirmations. Unlike the
  -- warehouse's 'payment' rows there is no legitimate repeat here: an order
  -- is confirmed once and shipped once.
  constraint uq_wa_once unique (order_id, kind),
  constraint fk_wa_order foreign key (order_id) references orders (id) on delete cascade,
  constraint wa_kind_ck check (kind in ('confirmed','shipped','review'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- The cron claims pending work every few minutes from a table that only grows
-- — sent rows are KEPT, because they are the record that the customer was
-- told. Same index shape, and same reason, as idx_outbox_pending.
create index if not exists idx_wa_pending on whatsapp_outbox (sent_at, attempts, created_at);

-- ===========================================================================
-- Where the order came from — ad attribution.
--
-- Byte-for-byte the same statements as attribution.mysql.sql, which exists so
-- a shop set up BEFORE this feature can add it without re-importing. Keep them
-- in step.
-- ===========================================================================
alter table orders add column if not exists utm_source   varchar(60)  null after customer_lang;
alter table orders add column if not exists utm_medium   varchar(60)  null after utm_source;
alter table orders add column if not exists utm_campaign varchar(80)  null after utm_medium;

-- The site the visitor arrived FROM, host only — never the full URL, which can
-- carry a search query or a private page path. It answers the organic half of
-- the question: an order tagged instagram.com with no campaign came from a
-- post, not from a paid ad, and those are two different budgets.
alter table orders add column if not exists referrer_host varchar(120) null after utm_campaign;

-- The owner's real question is "how did LAST MONTH's campaigns do", which is a
-- scan over dates filtered by source. Indexed accordingly.
create index if not exists idx_orders_source on orders (utm_source, created_at);

-- ===========================================================================
-- Cash-on-delivery abuse control.
--
-- Byte-for-byte the same statements as antifraud.mysql.sql, which exists so a
-- shop set up BEFORE this feature can add it without re-importing. Keep them
-- in step.
-- ===========================================================================
create table if not exists blocked_customers (
  id          int unsigned auto_increment primary key,
  -- The CANONICAL phone, exactly as store_phone() returns it: 965 followed by
  -- eight digits. Storing what the customer typed would let 99887766,
  -- +965 99887766 and 00965-99887766 be three different people to this table
  -- and one person to the courier.
  phone       varchar(15)  not null unique,
  -- 'cod' refuses cash on delivery only; 'all' refuses every order.
  --
  -- 'cod' is the default and the proportionate answer. A prepaid KNET order
  -- from a blocked number costs the shop nothing — the money is in before
  -- anything ships — so refusing it turns a serial no-show into a lost
  -- customer for no gain. 'all' is there for the case where the person is the
  -- problem rather than the payment method.
  scope       varchar(3)   not null default 'cod',
  -- Why, in the owner's words. Not decoration: in six months this is the only
  -- thing that says whether a block was a fraud pattern or a bad afternoon.
  reason      varchar(200) null,
  -- Which admin did it, for the same reason.
  blocked_by  varchar(120) null,
  created_at  timestamp    not null default current_timestamp,
  constraint blocked_scope_ck check (scope in ('cod', 'all'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- The open-order cap counts a phone's unsettled COD orders on every checkout,
-- so it must not be a table scan on a table that only grows.
create index if not exists idx_orders_phone_open
  on orders (customer_phone, payment_method, payment_status);

-- ===========================================================================
-- A unique reference per PAYMENT ATTEMPT, so a declined card can be retried.
--
-- Byte-for-byte the same statement as payattempt.mysql.sql, which exists so a
-- shop set up BEFORE this fix can add it without re-importing.
-- ===========================================================================
alter table orders add column if not exists pay_attempt int unsigned not null default 0
  after cbk_status;

-- ===========================================================================
-- CBK's own Track ID (the gateway's reference, not ours), which the manual
-- says the merchant must save. Byte-for-byte the same statement as
-- cbktrack.mysql.sql, for a shop set up before this column existed.
-- ===========================================================================
alter table orders add column if not exists cbk_trackid varchar(40) null
  after cbk_paytype;

-- ===========================================================================
-- Customer reviews, and the thank-you discount.
--
-- Byte-for-byte the same statement as reviews.mysql.sql, which exists so a
-- shop set up before this feature can add it without re-importing.
--
-- The reward is for reviewing SPORTA, not for reviewing on Google: Google's
-- policy forbids paying for reviews and the penalty is removal of the reviews
-- and possible suspension of the Business Profile. Google is invited AFTER the
-- review, with nothing attached. Any rating earns the discount — paying only
-- for good ones is review gating, which is against policy in its own right and
-- makes the shop's own average meaningless.
-- ===========================================================================
create table if not exists reviews (
  id          int unsigned auto_increment primary key,
  order_id    int unsigned not null,
  rating      tinyint unsigned not null,
  comment     varchar(1000) null,
  lang        varchar(2)   not null default 'ar',
  reward_code varchar(24)  null,
  published   tinyint(1)   not null default 0,
  created_at  timestamp    not null default current_timestamp,
  -- One row per order, in the database: the only thing standing between this
  -- and a discount-code printer, and the one place a race cannot get around.
  unique key uq_reviews_order (order_id),
  key idx_reviews_created (created_at),
  constraint reviews_rating_ck check (rating between 1 and 5),
  constraint reviews_lang_ck   check (lang in ('ar','en'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- ===========================================================================
-- Which BRAND a product belongs to.
--
-- Byte-for-byte the same statements as productbrand.mysql.sql, which exists so
-- a shop set up before this feature can add it without re-importing.
--
-- A slug rather than an id, because the catalogue is re-imported from the
-- supplier's export and an auto-increment id is not stable across that.
-- Deliberately not a foreign key: deleting a brand must not delete products or
-- fail because a garment still points at it. An unmatched slug shows no brand,
-- which is what every product shows today.
-- ===========================================================================
alter table products add column if not exists brand_slug varchar(64) null after category;
create index if not exists idx_products_brand on products (brand_slug);

-- Extra photographs, comma-separated, in display order. The main `image` stays
-- first. Paths to files the owner puts on the server by hand — this shop has no
-- image upload by design.
alter table products add column if not exists images text null after image;

-- ===========================================================================
-- Stock reservation.
--
-- Byte-for-byte the same statements as stock.mysql.sql, which exists so a shop
-- set up before this fix can add them without re-importing.
--
-- Two flags, not one: every order placed before this existed took no stock, so
-- a sweeper looking only at `released = 0` would restock garments that were
-- never claimed. `stock_claimed` keeps those rows out of the release path
-- permanently; `stock_released` is the idempotence guard against a retried
-- callback and the sweeper both putting the same order back.
-- ===========================================================================
alter table orders
  add column if not exists stock_claimed  tinyint(1) not null default 0,
  add column if not exists stock_released tinyint(1) not null default 0;

create index if not exists idx_orders_stock_sweep
  on orders (payment_status, stock_claimed, stock_released, created_at);

-- ===========================================================================
-- The product's name AS IT WAS SOLD, on the order line.
--
-- Byte-for-byte the same statement as itemname.mysql.sql, which exists so a
-- shop set up before this fix can add it without re-importing.
--
-- order_items already snapshots the unit price, the size and the fit, and
-- orders snapshots discount_label for exactly this reason. The product name was
-- the last field still read live through a join, so renaming a product rewrote
-- the wording on invoices for orders already placed. NULL on older rows; the
-- readers fall back to the join rather than back-filling today's names into
-- history and calling them the originals.
-- ===========================================================================
alter table order_items
  add column if not exists name_en varchar(120) null after product_id,
  add column if not exists name_ar varchar(120) null after name_en;

-- ===========================================================================
-- A cancelled order gives its discount uses back.
--
-- Byte-for-byte the same statement as discount-release.mysql.sql, which exists
-- so a shop set up before this fix can add it without re-importing. See that
-- file for what the two columns mean; store_discount_release() is the reader.
-- ===========================================================================
alter table orders
  add column if not exists discount_ids      json       null after discount_label,
  add column if not exists discount_released tinyint(1) not null default 0 after discount_ids;

-- ===========================================================================
-- Abandoned orders: the owner's follow-up on a customer who started an order
-- and never finished it.
--
-- Byte-for-byte the same statement as abandoned.mysql.sql, which exists so a
-- shop set up before this feature can add it without re-importing. One row per
-- order (order_id is the primary key); the note is the owner's own words, so
-- it goes with the order (ON DELETE CASCADE). See that file and abandoned.php.
-- ===========================================================================
create table if not exists abandoned_followup (
  order_id   int unsigned  not null primary key,
  state      varchar(20)   not null,
  note       varchar(280)  null,
  updated_by varchar(120)  not null,
  updated_at timestamp     not null default current_timestamp,
  constraint fk_abandoned_followup_order foreign key (order_id) references orders (id) on delete cascade,
  constraint abandoned_followup_state_ck check (state in ('contacted','not_interested','wrong_number','recovered_manually'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- Refunds and voids made in the KPay portal, and second captures.
--
-- Byte-for-byte the same statements as refunds.mysql.sql, which exists so a
-- shop set up before this feature can add them without re-importing; see that
-- file for what each table and value means. The CHECK above already carries
-- 'refunded' and 'voided' for a fresh install; the drop-and-add below widens
-- it on a database created from the older list.
-- ===========================================================================
alter table orders drop constraint if exists orders_payment_status_ck;
alter table orders
  add constraint orders_payment_status_ck
  check (payment_status in ('pending','paid','failed','review','refunded','voided'));

alter table orders add column if not exists refunded_amount decimal(10,3) not null default 0
  after amount;

-- The Merchant Track ID the recorded bank answer came back under: the order's
-- track id for a first attempt, <track>A<n> for a retry (php-knet/knet.php
-- knet_attempt_ref_for). KPay lists a payment under THIS reference, and the
-- customer's receipt shows it as the Track ID (K-063 C4, D1). Written by the
-- KNET settlement in a savepoint of its own, so a database without this column
-- loses the reference, never the payment.
alter table orders add column if not exists gateway_attempt_ref varchar(30) null
  after pay_attempt;

create table if not exists order_refunds (
  id             int unsigned auto_increment primary key,
  order_id       int unsigned not null,
  -- 'refund': KPay Credit (all of the payment, or part of it). 'void': the
  -- whole transaction voided before settlement; never partial.
  kind           varchar(8)    not null,
  amount         decimal(10,3) not null,
  -- 'order': the order's own payment (orders.cbk_paymentid).
  -- 'duplicate': a second capture the order never recorded (payment_alerts).
  scope          varchar(10)   not null default 'order',
  alert_id       int unsigned  null,
  -- The KNET Payment ID the refund or void was made against, as the portal
  -- shows it. For scope 'order' it must equal the order's own Payment ID.
  payment_id     varchar(60)   not null,
  -- The reference KPay gives the Credit or Void, when the portal shows one.
  kpay_reference varchar(60)   null,
  note           varchar(280)  null,
  -- The browser's key for THIS submission: a second POST with the same key
  -- (a double click, a retry after a lost answer) is answered with the first
  -- row and records nothing.
  request_key    char(32)      not null,
  actor_admin_id int unsigned  null,
  actor_email    varchar(120)  not null,
  created_at     timestamp     not null default current_timestamp,
  unique key uq_order_refunds_request (request_key),
  key idx_order_refunds_order (order_id, id),
  key idx_order_refunds_created (created_at, id),
  constraint fk_order_refunds_order foreign key (order_id) references orders (id) on delete cascade,
  constraint fk_order_refunds_admin foreign key (actor_admin_id) references admin_users (id) on delete set null,
  constraint order_refunds_kind_ck   check (kind in ('refund','void')),
  constraint order_refunds_scope_ck  check (scope in ('order','duplicate')),
  constraint order_refunds_amount_ck check (amount > 0)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists payment_alerts (
  id               int unsigned auto_increment primary key,
  order_id         int unsigned  not null,
  kind             varchar(24)   not null,
  gateway          varchar(10)   not null,
  -- The captured payment the order does NOT record: the one to refund.
  payment_id       varchar(60)   not null,
  -- The payment the order DOES record (null when it had none).
  order_payment_id varchar(60)   null,
  -- What the bank said it captured under payment_id (null when unknown).
  amount           decimal(10,3) null,
  transaction_id   varchar(60)   null,
  reference        varchar(60)   null,
  -- The reference the bank echoed (the order's track id, or <track>A<n>).
  attempt_ref      varchar(40)   null,
  -- Which reader saw it: the bank's notification or the stock sweeper's inquiry.
  source           varchar(10)   not null,
  resolution       varchar(10)   null,
  resolved_by      varchar(120)  null,
  resolved_at      timestamp     null,
  created_at       timestamp     not null default current_timestamp,
  unique key uq_payment_alerts (order_id, kind, payment_id),
  key idx_payment_alerts_open (resolved_at, id),
  constraint fk_payment_alerts_order foreign key (order_id) references orders (id) on delete cascade,
  constraint payment_alerts_kind_ck       check (kind in ('duplicate_capture')),
  constraint payment_alerts_gateway_ck    check (gateway in ('knet','cbk')),
  constraint payment_alerts_source_ck     check (source in ('callback','inquiry')),
  constraint payment_alerts_resolution_ck check (resolution is null or resolution in ('refunded','voided','dismissed'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- The e-mail a guest order was placed with. Orders imported from OpenCart carry it, and the CRM uses it to
-- find a contact when an order has no usable phone (crm_guest_key). Added with no AFTER clause, like every column here.
alter table orders add column if not exists customer_email varchar(120) null;
