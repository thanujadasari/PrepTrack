-- Attempt history for every question, a 1-3-7-14-30 default revision schedule, and an index for recent activity.
-- Safe to run more than once.

create table if not exists question_attempts (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  question_id uuid not null,
  attempted_on date not null,
  solved boolean not null,
  minutes int check (minutes between 1 and 10000),
  note text not null default '' check (length(note) <= 2000),
  source text not null default 'manual' check (source in ('manual','roadmap')),
  created_at timestamptz not null default now(),
  foreign key (question_id, user_id) references coding_questions(id, user_id) on delete cascade
);
create index if not exists question_attempts_question on question_attempts (question_id, created_at desc);
alter table question_attempts enable row level security;

-- New accounts only. Existing users keep the schedule they chose.
alter table user_profiles alter column revision_intervals set default '{1,3,7,14,30}';

create index if not exists coding_questions_updated on coding_questions (user_id, updated_at desc);
