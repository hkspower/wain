-- Call log for the shop's phone line (the back office, /backends -> Calls).
-- One row per call a member of staff takes or makes: who rang, why, the order
-- it concerns, what came of it, and a callback with a due time when one is needed.
-- Nothing here dials or records audio: a telephone provider is a separate decision.
create table if not exists call_logs (
  id bigint unsigned auto_increment primary key,
  caller_name varchar(80) null,
  caller_phone varchar(20) not null,
  reason varchar(24) not null,
  order_ref varchar(40) null,
  outcome varchar(16) not null default 'answered',
  notes text null,
  callback_due datetime null,
  callback_done tinyint(1) not null default 0,
  created_by varchar(120) not null,
  created_at timestamp not null default current_timestamp,
  updated_at timestamp not null default current_timestamp on update current_timestamp,
  constraint call_logs_reason_ck check (reason in ('order','delivery','return','product','payment','other')),
  constraint call_logs_outcome_ck check (outcome in ('answered','callback','missed','closed'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create index if not exists idx_call_logs_due on call_logs (callback_done, callback_due);
create index if not exists idx_call_logs_created on call_logs (created_at);
