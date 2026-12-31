-- Platform sync (Codeforces, through its official API), solve verification and email reminders.
-- Safe to run more than once. Existing rows are kept.

-- Codeforces joins as an optional platform. A sync can also be in progress.
alter table connected_platforms drop constraint if exists connected_platforms_platform_check;
alter table connected_platforms add constraint connected_platforms_platform_check
  check (platform in ('leetcode','hackerrank','geeksforgeeks','codechef','codeforces'));
alter table connected_platforms drop constraint if exists connected_platforms_status_check;
alter table connected_platforms add constraint connected_platforms_status_check
  check (status in ('not_connected','pending','connected','sync_failed','syncing'));
alter table connected_platforms
  add column if not exists failure_count int not null default 0,
  add column if not exists next_sync_at timestamptz;
create index if not exists connected_platforms_due on connected_platforms (next_sync_at) where next_sync_at is not null;

alter table coding_questions drop constraint if exists coding_questions_platform_check;
alter table coding_questions add constraint coding_questions_platform_check
  check (platform in ('leetcode','hackerrank','geeksforgeeks','codechef','codeforces','other'));

-- Fields some platforms report. null always means "not available", never zero.
alter table platform_stats
  add column if not exists rating int,
  add column if not exists max_rating int,
  add column if not exists rank text,
  add column if not exists current_streak int,
  add column if not exists longest_streak int,
  add column if not exists calendar jsonb,
  add column if not exists profile jsonb;

-- Every sync attempt, kept for the history shown on the Platforms page.
create table if not exists platform_sync_runs (
  id bigserial primary key,
  connected_platform_id uuid not null references connected_platforms(id) on delete cascade,
  trigger text not null check (trigger in ('manual','scheduled')),
  status text not null default 'running' check (status in ('running','ok','failed')),
  error text,
  verified int not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists platform_sync_runs_recent on platform_sync_runs (connected_platform_id, started_at desc);

-- Accepted submissions reported by a platform. The platform's own submission id prevents duplicates.
create table if not exists platform_submissions (
  connected_platform_id uuid not null references connected_platforms(id) on delete cascade,
  external_id text not null,
  title text not null,
  problem_url text not null,
  url_key text not null,
  accepted_at timestamptz not null,
  primary key (connected_platform_id, external_id)
);
create index if not exists platform_submissions_recent on platform_submissions (connected_platform_id, accepted_at desc);

-- A question solved and confirmed by a platform. Set once, so a solve is never verified twice.
alter table coding_questions
  add column if not exists verified_platform text,
  add column if not exists verified_at timestamptz,
  add column if not exists verified_submission text;

alter table question_attempts drop constraint if exists question_attempts_source_check;
alter table question_attempts add constraint question_attempts_source_check check (source in ('manual','roadmap','platform'));

-- Email reminders, each off until the learner turns it on, sent at their chosen local hour.
alter table notification_preferences
  add column if not exists email_upcoming boolean not null default false,
  add column if not exists email_overdue boolean not null default false,
  add column if not exists email_daily_goal boolean not null default false,
  add column if not exists email_inactivity boolean not null default false,
  add column if not exists email_weekly boolean not null default false,
  add column if not exists reminder_hour int not null default 8 check (reminder_hour between 0 and 23);

-- One row per reminder and period (a day, a week or a break in practice), so nothing is sent twice.
create table if not exists notification_deliveries (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  kind text not null check (kind in ('upcoming_revision','overdue_revision','daily_goal','inactivity','weekly_summary')),
  period text not null,
  status text not null check (status in ('sending','sent','failed','skipped')),
  detail text,
  attempts int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, kind, period)
);
create index if not exists notification_deliveries_recent on notification_deliveries (user_id, created_at desc);

alter table platform_sync_runs enable row level security;
alter table platform_submissions enable row level security;
alter table notification_deliveries enable row level security;
