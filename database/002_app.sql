-- PrepTrack tables. Better Auth's own tables are in 001_better_auth.sql.

-- Extra profile data for each user.
create table user_profiles (
  user_id text primary key references "user"(id) on delete cascade,
  time_zone text not null default 'Asia/Kolkata',
  weekly_target int not null default 10 check (weekly_target between 1 and 200),
  theme text not null default 'dark' check (theme in ('dark','light')),
  onboarded_at timestamptz,
  created_at timestamptz not null default now()
);

-- One saved username per user and platform.
create table connected_platforms (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  platform text not null check (platform in ('leetcode','hackerrank','geeksforgeeks','codechef')),
  username text not null default '',
  status text not null default 'not_connected' check (status in ('not_connected','pending','connected','sync_failed')),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (user_id, platform)
);

-- Latest successful numbers from a platform. Empty until a real sync exists.
create table platform_stats (
  connected_platform_id uuid primary key references connected_platforms(id) on delete cascade,
  total int, easy int, medium int, hard int,
  fetched_at timestamptz not null default now()
);

-- History of synced numbers, one row per day.
create table progress_snapshots (
  connected_platform_id uuid not null references connected_platforms(id) on delete cascade,
  snapshot_date date not null,
  total int, easy int, medium int, hard int,
  primary key (connected_platform_id, snapshot_date)
);

create table coding_questions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  title text not null,
  platform text not null check (platform in ('leetcode','hackerrank','geeksforgeeks','codechef','other')),
  problem_url text,
  url_key text,
  difficulty text not null check (difficulty in ('Easy','Medium','Hard')),
  status text not null check (status in ('Not Started','Attempted','Solved','Needs Revision')),
  solved_on date,
  notes text not null default '',
  time_taken_minutes int check (time_taken_minutes between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index coding_questions_url on coding_questions (user_id, url_key) where url_key is not null;
create index coding_questions_solved on coding_questions (user_id, solved_on);
create index coding_questions_status on coding_questions (user_id, status);

-- Built-in topics have no user_id. Custom topics belong to one user.
create table topics (
  id serial primary key,
  user_id text references "user"(id) on delete cascade,
  name text not null
);
create unique index topics_name on topics (coalesce(user_id, ''), lower(name));
insert into topics (name) values ('Arrays'),('Strings'),('Hashing'),('Binary Search'),('Linked Lists'),('Stacks'),
  ('Queues'),('Trees'),('Graphs'),('Dynamic Programming'),('Greedy Algorithms'),('Recursion'),('Backtracking');

create table question_topics (
  question_id uuid not null references coding_questions(id) on delete cascade,
  topic_id int not null references topics(id) on delete cascade,
  primary key (question_id, topic_id)
);

-- A scheduled revision. The composite key stops links across users.
create table question_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  question_id uuid not null,
  due_date date not null,
  status text not null default 'pending' check (status in ('pending','completed')),
  notes text not null default '',
  completed_on date,
  created_at timestamptz not null default now(),
  foreign key (question_id, user_id) references coding_questions(id, user_id) on delete cascade
);
create index question_revisions_due on question_revisions (user_id, status, due_date);
create unique index question_revisions_once on question_revisions (question_id, due_date) where status = 'pending';

create table revision_history (
  id bigserial primary key,
  revision_id uuid not null references question_revisions(id) on delete cascade,
  action text not null check (action in ('scheduled','rescheduled','completed')),
  old_due_date date,
  new_due_date date,
  created_at timestamptz not null default now()
);

-- What was solved or revised on each day. Used for streaks and the heatmap.
create table daily_activity (
  user_id text not null references "user"(id) on delete cascade,
  question_id uuid not null,
  activity_date date not null,
  kind text not null check (kind in ('solved','revised')),
  primary key (user_id, question_id, activity_date, kind),
  foreign key (question_id, user_id) references coding_questions(id, user_id) on delete cascade
);

create table notification_preferences (
  user_id text primary key references "user"(id) on delete cascade,
  revision_reminders boolean not null default true
);

-- The app connects directly as the owner. RLS with no policies blocks Supabase's public Data API.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;
