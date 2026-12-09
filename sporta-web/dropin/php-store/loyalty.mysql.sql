-- Loyalty points, phase 1: points EARNED on a paid order, one row per order.
-- The customer's balance is the sum of their rows; nothing is redeemed yet.
-- One row per order (unique on order_id): a paid order is credited once, however
-- many times the payment callback or the admin settle path runs for it.
-- Re-running this file is safe.
create table if not exists loyalty_points (
  id                  bigint unsigned auto_increment primary key,
  order_id            bigint unsigned not null,
  customer_account_id bigint unsigned not null,
  points              int unsigned not null,
  created_at          timestamp not null default current_timestamp,
  unique key uq_loyalty_order (order_id),
  key idx_loyalty_customer (customer_account_id, created_at)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;
