-- ===========================================================================
-- Sporta — the cut a product is made in (normal, slim, loose, oversize, boxy, tank), set by the owner.
--
-- Additive. `if not exists`, so importing it twice changes nothing. NULL means "automatic": the shop keeps the cut it
-- already derives from the garment (scripts/options: FIT_BY_GARMENT). The value is checked by the server (admin.php
-- product_save and api.php), never by a database CHECK, so an unknown cut cannot reach a row.
-- ===========================================================================

-- No `after` clause, on purpose: the column is appended, so every database that runs this (or install.mysql.sql) ends up
-- with the same column order, and the schema records (ops/db/expected-schema.json) do not shift the columns after it.
alter table products add column if not exists fit_cut varchar(10) null;
