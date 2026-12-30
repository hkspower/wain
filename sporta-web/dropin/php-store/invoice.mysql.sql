-- Invoice numbers (owner, 2026-12-30: "on payment, no gaps"). One counter row, and one row per paid order that
-- holds its number. Nothing is written here by reading an invoice: a number is issued only when a payment is
-- recorded, in that payment's own transaction (invoice-number.php). Re-running this file is safe.
create table if not exists invoice_counter (
  id      tinyint unsigned not null primary key,
  last_no int unsigned not null default 0
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists invoice_numbers (
  order_id  bigint unsigned not null primary key,
  number    int unsigned not null,
  issued_at datetime not null,
  unique key uq_invoice_number (number)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;
