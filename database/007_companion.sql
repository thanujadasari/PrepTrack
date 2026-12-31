-- PrepTrack Companion: a browser extension that reports the "Accepted" result LeetCode shows the learner.
-- Safe to run more than once. Existing rows are kept.

-- One token per learner, stored only as a SHA-256 hash. Deleting the row revokes it.
create table if not exists companion_tokens (
  user_id text primary key references "user"(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table companion_tokens enable row level security;

-- How a solve was confirmed: by a platform's API (Codeforces) or seen by the companion (LeetCode).
alter table coding_questions add column if not exists verified_via text;
alter table coding_questions drop constraint if exists coding_questions_verified_via_check;
alter table coding_questions add constraint coding_questions_verified_via_check check (verified_via in ('api','companion'));
update coding_questions set verified_via = 'api' where verified_at is not null and verified_via is null;
