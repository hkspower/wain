-- Instagram auto-post (instagram.php): the posts prepared in /backends, and the pictures each one carries.
-- Two new tables; nothing that exists is touched. Re-running this file is safe. Times are UTC, like every time in this database.
--   status: waiting (for the owner's approval), approved (has a time), posting (a run is sending it), posted, held (what the
--           picture says is no longer true), failed (Instagram refused it)
--   checks: what the pictures say, as JSON [{slug, price_fils, sizes}]; compared with the shop again just before posting
--   container_id: Meta's id of the prepared post, saved before it is published, so a cut-off run can ask what became of it
create table if not exists instagram_posts (
  id            bigint unsigned auto_increment primary key,
  kind          varchar(8) not null default 'feed',
  title         varchar(80) not null default '',
  caption       text not null,
  checks        text null,
  status        varchar(10) not null default 'waiting',
  post_at       datetime null,
  approved_by   int unsigned null,
  approved_at   datetime null,
  started_at    datetime null,
  container_id  varchar(40) null,
  attempts      tinyint unsigned not null default 0,
  note          varchar(255) null,
  media_id      varchar(40) null,
  permalink     varchar(255) null,
  posted_at     datetime null,
  version       int unsigned not null default 1,
  created_at    timestamp not null default current_timestamp,
  updated_at    timestamp not null default current_timestamp on update current_timestamp,
  key idx_instagram_due (status, post_at),
  constraint instagram_kind_ck check (kind in ('feed', 'story')),
  constraint instagram_status_ck check (status in ('waiting', 'approved', 'posting', 'posted', 'held', 'failed'))
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists instagram_images (
  post_id   bigint unsigned not null,
  position  tinyint unsigned not null,
  alt       varchar(500) not null default '',
  width     smallint unsigned not null,
  height    smallint unsigned not null,
  hash      char(64) not null,
  image     mediumtext not null,
  primary key (post_id, position),
  constraint fk_instagram_images_post foreign key (post_id) references instagram_posts (id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;
