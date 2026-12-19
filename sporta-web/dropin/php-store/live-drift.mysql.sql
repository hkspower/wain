-- ===========================================================================
-- Sporta — columns that exist on the live database but were never written down in this repository.
--
-- Found by the read-only live schema diff (2026-12-19): the live database has these, the repository's SQL does not
-- define them, and no PHP file in this repository reads or writes them. Recording them here means a database built
-- from the repository (install.mysql.sql, or the migrations) matches the live one, and the schema records
-- (ops/db/expected-schema.json) stop reporting them as unexplained extras.
--
-- Additive and idempotent: `if not exists`, so importing it twice changes nothing. Every column is NULL-able or has a
-- default, so existing rows are not touched. No CHECK, no foreign key, no row is written.
--
-- Nothing reads these yet. If the owner wants them removed instead, that is a separate, backed-up change.
-- ===========================================================================

-- No `after` clause: the columns are appended, so every database that runs this ends with the same column order.
alter table orders add column if not exists courier varchar(24) null;
alter table orders add column if not exists courier_ref varchar(80) null;
alter table orders add column if not exists customer_id int unsigned null;
alter table orders add column if not exists packed_at timestamp null;
alter table orders add column if not exists shipped_at timestamp null;
create index if not exists orders_customer_idx on orders (customer_id);

alter table admin_users add column if not exists email_otp_enabled tinyint(1) not null default 0;
alter table admin_users add column if not exists email_otp_hash char(64) null;
alter table admin_users add column if not exists email_otp_expires timestamp null;
alter table admin_users add column if not exists email_otp_sent_at timestamp null;
alter table admin_users add column if not exists email_otp_attempts int not null default 0;
alter table admin_users add column if not exists phone varchar(20) null;

alter table hero_slides add column if not exists image_mobile longtext null;
alter table hero_slides add column if not exists image_mobile_hash char(64) null;
alter table hero_slides add column if not exists image_mobile_w int null;
alter table hero_slides add column if not exists image_mobile_h int null;
