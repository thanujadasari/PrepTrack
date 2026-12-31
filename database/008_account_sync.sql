-- Account sync through the PrepTrack Companion (LeetCode, HackerRank, CodeChef), history import,
-- and a corrected LeetCode address. Existing rows are kept.

-- Syncs reported by the extension are recorded next to server syncs.
alter table platform_sync_runs drop constraint if exists platform_sync_runs_trigger_check;
alter table platform_sync_runs add constraint platform_sync_runs_trigger_check check (trigger in ('manual','scheduled','companion'));
alter table platform_sync_runs add column if not exists imported int not null default 0;

-- Solves found in a learner's past history are labelled apart from live detections.
alter table coding_questions drop constraint if exists coding_questions_verified_via_check;
alter table coding_questions add constraint coding_questions_verified_via_check check (verified_via in ('api','companion','history'));

-- Each accepted record says whether it was seen live or imported from history.
alter table platform_submissions add column if not exists kind text not null default 'accepted';
alter table platform_submissions drop constraint if exists platform_submissions_kind_check;
alter table platform_submissions add constraint platform_submissions_kind_check check (kind in ('accepted','history'));

-- When the past solved list was last read in full, and how many problems it had.
alter table connected_platforms
  add column if not exists history_imported_at timestamptz,
  add column if not exists history_count int,
  add column if not exists sync_source text;

-- "Find Pivot Index" lives at /problems/find-pivot-index/ on LeetCode. Move any saved progress to the right address.
update roadmap_progress r set problem_key = 'find-pivot-index'
 where problem_key = 'pivot-index'
   and not exists (select 1 from roadmap_progress x where x.user_id = r.user_id and x.problem_key = 'find-pivot-index');
update coding_questions q set problem_url = 'https://leetcode.com/problems/find-pivot-index/', url_key = 'leetcode.com/problems/find-pivot-index'
 where url_key = 'leetcode.com/problems/pivot-index'
   and not exists (select 1 from coding_questions x where x.user_id = q.user_id and x.url_key = 'leetcode.com/problems/find-pivot-index');
