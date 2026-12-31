-- Roadmap progress, assessments, daily concepts and learning preferences.
-- Safe to run more than once.

alter table user_profiles
  add column if not exists experience text not null default 'beginner' check (experience in ('absolute_beginner','beginner','intermediate','advanced')),
  add column if not exists language text not null default 'Java' check (language in ('Java','Python','C++','JavaScript','Other')),
  add column if not exists goal text not null default 'interviews' check (goal in ('fundamentals','interviews','product_companies','competitive')),
  add column if not exists daily_target int not null default 1 check (daily_target between 1 and 20),
  add column if not exists revision_intervals int[] not null default '{1,3,7,21}'
    check (cardinality(revision_intervals) between 1 and 8);

-- One row per user and roadmap problem. Completion is self-reported until a platform sync exists.
create table if not exists roadmap_progress (
  user_id text not null references "user"(id) on delete cascade,
  problem_key text not null,
  status text not null check (status in ('in_progress','attempted','solved')),
  attempts int not null default 0 check (attempts >= 0),
  found_hard boolean not null default false,
  self_reported boolean not null default true,
  solved_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, problem_key)
);
create index if not exists roadmap_progress_status on roadmap_progress (user_id, status);

create table if not exists topic_assessments (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  topic_id text not null,
  correct int not null check (correct >= 0),
  total int not null check (total > 0),
  taken_at timestamptz not null default now(),
  check (correct <= total)
);
create index if not exists topic_assessments_user on topic_assessments (user_id, topic_id, taken_at desc);

-- The concept shown on each day, so it is stable all day and not repeated soon.
create table if not exists daily_concepts (
  user_id text not null references "user"(id) on delete cascade,
  concept_date date not null,
  topic_id text not null,
  concept_index int not null check (concept_index >= 0),
  primary key (user_id, concept_date)
);

alter table roadmap_progress enable row level security;
alter table topic_assessments enable row level security;
alter table daily_concepts enable row level security;
