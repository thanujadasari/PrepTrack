# PrepTrack
Your personal DSA learning and interview preparation coach.

Learn DSA topic by topic, always know the next problem to solve, get help when stuck, revise on schedule and see your progress.

**Stack:** React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Lucide, Hono on Cloudflare Workers, Better Auth, Supabase PostgreSQL, Google Analytics 4 (optional).

## Setup

You need Node.js 22 or newer and a free Supabase project. Windows PowerShell and Mac Terminal use the same commands, except for copying files and opening the editor.

### 1. Get your database address
In Supabase, open your project, click **Connect**, and copy the **Session pooler** string.
Replace `[YOUR-PASSWORD]` with your database password. If the password has symbols such as `@` or `#`, reset it to letters and numbers only.

### 2. Which file holds which setting
| File | Setting | What it is |
| --- | --- | --- |
| `backend/.env` | `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` | Your Session pooler string, ending in `?sslmode=require`. Wrangler reads this name for local development, and `npm run db:migrate` reads it too. You do not need `DATABASE_URL`. |
| `backend/.dev.vars` | `APP_URL` | Where the backend runs: `http://localhost:8787`. Better Auth uses it as its `baseURL`. |
| `backend/.dev.vars` | `BETTER_AUTH_SECRET` | Any random text of 32 characters or more. The backend refuses to work without it. |
| `backend/.dev.vars` | `RESEND_API_KEY` | Optional. Sends password reset and reminder emails through Resend. Without it, nothing is emailed and the app says so. |
| `backend/.dev.vars` | `EMAIL_FROM` | Optional sender address. Without your own domain, Resend only delivers to your own Resend account email. |
| `frontend/.env` | `VITE_GA_ID` | Optional Google Analytics 4 measurement ID. |

`FRONTEND_URL` (`http://localhost:5173`) is not a secret, so it is already set in `backend/wrangler.jsonc`. Only the frontend and backend addresses may send requests with a sign-in cookie.

The frontend runs on port 5173 and sends `/api` requests to the backend on port 8787 (`frontend/vite.config.ts`). Never commit `.env` or `.dev.vars`; both are in `.gitignore`.

### 3. Install and configure the backend
If you already have `backend/.env` and `backend/.dev.vars`, skip the two copy lines, so your own settings are not overwritten.

Windows (PowerShell, in the project folder):
```powershell
cd backend
npm install
Copy-Item .env.example .env
Copy-Item .dev.vars.example .dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
notepad .env
notepad .dev.vars
```
Mac (Terminal, in the project folder):
```bash
cd backend
npm install
cp .env.example .env
cp .dev.vars.example .dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
open -e .env
open -e .dev.vars
```
Paste your database string into `.env`. Put the random text after `BETTER_AUTH_SECRET=` in `.dev.vars`.

### 4. Create or repair the tables, then start the backend
```bash
npm run db:check
npm run db:migrate
npm run dev
```
- `db:check` only looks. It shows which migrations are applied, partly applied or missing, and the exact SQL that is still needed. It changes nothing.
- `db:migrate` shows the same preview and waits until you type `APPLY`. Then it saves a backup in `backend/backups` and adds only what is missing.

It works for an empty database and for one where some SQL was already run by hand, with or without a history table. It never drops a table, a column or a row. Everything runs in one transaction: if any step fails, or if a check afterwards finds something missing, all of it is undone. A migration is written in the history table (`schema_migrations`) only after every part of it was found in the database. Running it again does nothing.

If existing rows or types do not fit (for example, two rows with the same address where only one is allowed), it explains the problem and changes nothing.

`backend/backups` holds private data (emails, password hashes, sessions). It is in `.gitignore`; do not share it. To bring back deleted rows, run a backup file in Supabase > SQL Editor; rows that still exist are not changed.

To run the hourly job by hand (platform syncs and reminder emails), keep `npm run dev` running and, in another window in `backend`, run `npm run cron`.

**Error `column … does not exist` or `relation … does not exist`:** the database is behind the code. Stop the backend with Ctrl+C and run `npm run db:check`.

**Adding a migration later:** add a new numbered file in `database/`; never edit an old one. A new file runs once as a whole. To have it checked part by part too, run `npm run db:manifest` with a PostgreSQL on your own computer (see `backend/scripts/db-manifest.mjs`).

### 5. Start the frontend (a second window)
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173 (use `localhost`, not `127.0.0.1`).

### 6. Tests and builds
```bash
cd backend
npm test                     # 205 API checks, then 43 email and password reset checks; starts its own test backends (ports 8788-8792)
npm run test:migrate         # 27 migration checks; needs LOCAL_POSTGRES_URL, a PostgreSQL on your own computer
npm run typecheck
python3 scripts/java/run.py  # optional: compiles the 165 Java solutions and runs 473 tests (needs a Java JDK)
cd ../companion
node test-detect.cjs         # 17 checks of how the extension reads each platform
python3 test/test_extension.py  # optional: 18 checks; loads the extension in Chromium against the running app (needs Playwright for Python)
cd ../frontend
npx tsc -b
npx oxlint
npm run build
```
On Windows use `python` instead of `python3`. `npm test` creates throwaway accounts and deletes them again, so it refuses to run when `backend/.env` points to a database that is not on this computer. If you have a second Supabase project just for testing, use `npm test -- --use-this-database`. What is real and what is a stand-in:
- **Real:** the Worker, the API, Better Auth, the database, the hourly job, the extension and Chromium.
- **Stand-ins:** the Codeforces API (`scripts/mock-codeforces.mjs`) and Resend (`scripts/mock-resend.mjs`), both shaped like the documented real APIs, and small copies of LeetCode, HackerRank and CodeChef pages served by the extension test. No real email is sent and no platform is contacted. Start the backend and frontend before the extension test.
- The email tests run the hourly job at chosen moments (`/cdn-cgi/local/scheduled?time=…`), so they check time zones, the Monday summary and retries without waiting.

### Password reset
Without a Resend key, the reset link is printed in the backend window.
With a key but no domain of your own, Resend delivers only to your own Resend account email.

## How the app fits together
- **Onboarding** asks your name, experience level, goal, language, daily target and the platforms you use (with usernames, optional). Your level sets where the roadmap starts. Platform advice follows your level and goal. You can skip platforms and change all of this later in Profile and Connected Platforms.
- **DSA Roadmap:** 22 topics in prerequisite order with 429 curated problems: 377 on LeetCode, 17 on HackerRank, 13 on GeeksforGeeks, 11 on CodeChef and 11 on Codeforces. 162 are core problems. Twelve problems also list the same task on another platform (14 versions); a version is the same task, so solving any version counts once, and the recommendation shows the version on a platform you use. Each topic has a lesson with a Java example, uses, patterns, complexity, common mistakes, interview questions with answers, core problems by difficulty, a practice list and a topic check.
- **Guided practice:** only the next problem in a topic is open. A topic opens when the one before it is 60% solved, or when it is at or before your starting point. Statuses: Solved, Attempted, In progress, Next problem, Locked, Revision due. You can add notes and revisit solved problems.
- **Completion:** opening a link never marks anything solved. Codeforces solves are verified from your accepted submissions after a sync. LeetCode, HackerRank and CodeChef solves come from the PrepTrack Companion extension: new accepted solves, and your past solves from the first sync (labelled "Found in your … history"). All are matched by the problem's address, never its title, and recorded once with the platform and time. GeeksforGeeks and anything else is marked by you and labelled self-reported. "Mark as solved" adds the problem to My Questions, records the attempt and schedules revisions. A roadmap problem counts as solved when its entry in My Questions is solved, so the two always agree.
- **Help when stuck:** all 162 core problems (and 3 more) have their own guide in 11 parts, opened one at a time: understand the problem, what to know first, three hints, brute force, the optimised approach, a dry run, complexity, mistakes and edge cases, and interview follow-ups. The full Java solution is a separate step and is only sent by the server when you ask for it. All 165 solutions compile and pass 473 tests in `scripts/java/run.py`. Other problems get six steps for their topic and pattern, and the app says so.
- **Topic check:** conceptual questions you mark yourself, plus multiple-choice questions marked by the server. 60% passes.
- **Weak topics** need real evidence: problems attempted twice or more and not solved, two or more marked "I found this hard", a topic check under 60%, or 14 days without practice in a started topic. Each weak topic shows its reasons and a recovery plan: revise the basics, learn the pattern, two easy problems, one medium problem, then the topic check. A button plans revision of what you already solved there.
- **Daily DSA Concept:** one concept per day from topics you have opened, weak topics and the current topic first, no repeats within 14 days. It follows your time zone and is saved in `daily_concepts`.
- **My Questions:** add, edit, delete, search, filter (topic, difficulty, platform, status), sort, notes, attempt history and revision scheduling. Solving a question schedules revisions at your intervals (default 1, 3, 7, 14 and 30 days; change them in Profile).
- **Revision Planner:** today, upcoming, overdue, completed and history; complete, reschedule or add custom dates.
- **Notifications** (the bell): revisions due, a gentle restart after missed days, today's goal and the week so far.
- **Email reminders** (Settings): revisions due today, overdue revisions, today's goal, a nudge after 3 days away and a Monday summary. Each is off until you turn it on. One email at your chosen hour in your time zone, with the reminders you turned on. Each reminder is recorded once, so it is never sent twice. If the email provider fails, it is tried again in the next two hours (three tries at most). Settings shows whether each one was sent, failed (with the reason) or skipped (no provider).

## Platform sync
Each platform's terms were checked before anything was built (links in the app, under each platform). PrepTrack's server only contacts Codeforces. For LeetCode, HackerRank and CodeChef, the PrepTrack Companion extension syncs your own account from your own browser while you are signed in, using the same requests those sites make for you. GeeksforGeeks forbids automated access, so it stays manual.

| What arrives automatically | LeetCode | HackerRank | CodeChef | Codeforces | GeeksforGeeks |
| --- | --- | --- | --- | --- | --- |
| Profile totals | Companion | Companion | Companion | Server | You mark it |
| Easy / Medium / Hard | Companion | Not offered | Not offered | Server (PrepTrack's grouping of ratings) | You mark it |
| Activity calendar and streaks | Companion | Companion | Companion | Server | You mark it |
| Contest rating and rank | Companion | Not offered | Companion | Server | You mark it |
| Recent accepted solves | Companion | Companion | Not offered | Server | You mark it |
| Past solves import | Companion | Companion | Companion | Server | You mark it |
| New solves marked automatically | Companion | Companion | Companion | Server | You mark it |

"Not offered" means the platform does not show that data. Why each platform is handled this way:
- **LeetCode:** its terms (last changed 5 April 2024) forbid scraping and "any process that operates while you are not logged into the platform". So the server never contacts LeetCode; the Companion asks LeetCode for your own data from your signed-in browser. The query and field names match maintained open-source tools (leetcode-query, alfa-leetcode-api, LeetHub 2.0).
- **HackerRank:** no public API for community profiles, and robots.txt closes `/rest/` to crawlers. The Companion reads your own submission history, badges and recent challenges in your signed-in browser.
- **CodeChef:** its official API needs access granted by CodeChef, and its terms forbid crawling and scraping. The Companion reads your own profile page in your browser.
- **Codeforces:** an official public API (codeforces.com/apiHelp). The server syncs every 6 hours and when you click Sync now.
- **GeeksforGeeks:** its terms forbid access "through a bot, script or otherwise" and data-gathering tools. You mark solves yourself, and the app says so.

Each platform has its own service in `backend/src/services/platforms.ts` with the same interface. New numbers replace old ones only after a fully successful sync. A failed sync keeps the earlier numbers, records the error and retries later (15 minutes, growing to a day). Manual server syncs are limited to one a minute; Companion syncs to 12 in 10 minutes. Codeforces allows one request every two seconds, and PrepTrack waits between calls. Every platform card shows the last successful sync, the status or error, and the platform's own total over time once there are two days of syncs.

Codeforces has no Easy, Medium or Hard. PrepTrack groups its problem ratings: under 1400, 1400 to 1999, and 2000 and up. One sync reads up to the latest 3,000 submissions.

### The PrepTrack Companion extension
The `companion` folder is a Chrome extension (Manifest V3; permissions `storage` and `alarms`; it runs only on leetcode.com, www.hackerrank.com and www.codechef.com). It never reads your passwords, cookies or code, and never runs when you are signed out of a platform.

What it does:
- **Account sync** when you visit a platform (at most every 30 minutes), when you click **Sync now** in PrepTrack, and every 6 hours in platform tabs that are already open. It never opens a platform on its own schedule; **Sync now** opens a background tab and closes it again.
- **Past solves** are imported on the first sync (LeetCode: 100 per page, a little over a second apart, up to 4,000). They mark matching roadmap problems solved but do not create revisions or count as today's activity.
- **New solves:** on LeetCode, a submission page counts only when LeetCode's own record says Accepted, for that problem, made in the last 30 minutes. Opening a problem page, a Wrong Answer, or an old submission never counts. The same submission is never counted twice. HackerRank and CodeChef solves arrive through the next sync.
- **Offline:** if PrepTrack cannot be reached, reports wait in a queue and are retried with growing gaps (up to an hour, kept for 7 days). PrepTrack ignores repeats, so retrying is safe.

To set it up:
1. Save your usernames on **Connected Platforms**.
2. In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `companion` folder.
3. In PrepTrack, open **Settings → PrepTrack Companion** and click **Connect the Companion**. A Companion tab opens and shows the PrepTrack address and your name; click **Connect** there. (Any site on a localhost or workers.dev address can talk to the extension, so it never connects without this confirmation, and only the connected PrepTrack can see its status or start syncs.)

The extension's token is stored in PrepTrack only as a SHA-256 hash. **Turn off the Companion** in Settings revokes it at once. Reports of new solves are limited to 30 in 10 minutes per user.

## API
All routes except `/api/health` and `/api/auth/*` need a signed-in user and only touch that user's rows.

| Route | Used by |
| --- | --- |
| `GET /api/dashboard` | The whole dashboard in one request |
| `GET /api/analytics` | The whole Analytics page in one request |
| `GET /api/roadmap`, `GET /api/roadmap/topics/:id` | Roadmap overview, one topic with its problems |
| `PUT /api/roadmap/problems/:key`, `PUT .../notes`, `GET .../help` | Progress, notes, help (`?reveal=solution` for the full solution) |
| `GET /api/roadmap/topics/:id/quiz`, `POST .../assessment`, `POST .../revise` | Topic check, marking, recovery revisions |
| `/api/questions`, `/api/questions/:id/attempts` | My Questions and attempt history |
| `/api/platforms`, `POST /api/platforms/:id/sync` | Platforms; a sync answers at once and runs in the background |
| `GET /api/companion`, `POST/DELETE /api/companion/token` | Companion status, create or revoke its token (signed-in user) |
| `GET /api/companion/ext/ping`, `POST /api/companion/ext/sync/:platform`, `POST .../history/:platform`, `POST .../failed/:platform`, `POST .../accepted` | Called by the extension with its token, not a cookie |
| `/api/revisions`, `/api/profile`, `/api/notifications`, `GET /api/notifications/history` | Planner, profile and reminder settings, bell, reminder email history |

## Loading and caching
Pages share one TanStack Query cache (`frontend/src/lib/query.ts`). Data you have seen shows at once and refreshes in the background after 30 seconds. Hovering a menu item loads that page's code and data early. After a change, only the affected data reloads: saving a platform does not reload My Questions, for example. Filters, page numbers and the topic tab live in the address bar, so they survive moving between sections.

## Database tables
`database/schema-manifest.json` lists every table, column, rule and index that each migration must produce. `db:check` and `db:migrate` compare your database with it.

| Table | Purpose |
| --- | --- |
| `user`, `session`, `account`, `verification`, `rateLimit` | Managed by Better Auth |
| `user_profiles`, `notification_preferences` | Time zone, targets, experience, goal, language, revision intervals, theme, reminders |
| `connected_platforms` | Saved username, sync status and source, last error, next sync, when past solves were imported |
| `platform_stats`, `progress_snapshots` | Latest synced numbers and one snapshot per day |
| `platform_sync_runs`, `platform_submissions` | Every sync attempt (server, scheduled or Companion); accepted submissions by the platform's own id, marked new or past (history) |
| `coding_questions`, `topics`, `question_topics` | Your questions and their topics |
| `question_attempts` | Every attempt, solved or not |
| `roadmap_progress` | Started, attempted and "found hard" per roadmap problem |
| `topic_assessments`, `daily_concepts` | Topic check scores, concept history |
| `question_revisions`, `revision_history` | Revision schedule and changes |
| `daily_activity` | Streaks and heatmap |
| `notification_deliveries` | Each reminder email per period, with what happened to it |
| `companion_tokens` | The extension's token per user, stored as a SHA-256 hash |

Roadmap content (topics, lessons, problems, Java solutions) is code in `backend/src/content`, not database rows, so it is reviewed and versioned with the app.

## How numbers are counted
- **Total solved** counts your questions with a solved date, including "Needs Revision". Roadmap completion counts roadmap problems solved the same way.
- Platform-reported numbers are shown separately and never added to your own counts.
- **Streak:** consecutive days with at least one solved question, in your time zone.

## Limitations
- **No sync was tested against a real platform account.** The build machine cannot reach leetcode.com, hackerrank.com, codechef.com or codeforces.com, and no signed-in account was available. The Companion was tested in Chromium against copies of those pages and answers. Its detection rule was also run on the real LeetCode problem page, where it correctly found nothing. Your first real sync is the first live test of each platform. If a platform changes its pages or data, that sync stops with a clear error (it never guesses), and the matching function in `companion/detect.js` needs updating.
- **HackerRank's data addresses come from its own profile page**, not from a maintained open-source project, because none was found. They are the most likely to change.
- **The Companion only works in a browser where it is installed and you are signed in.** It is not in the Chrome Web Store; you load it in Developer mode.
- **GeeksforGeeks stays manual**, because its terms forbid automated access.
- **Real email delivery is untested.** No Resend key exists here, so the tests used a stand-in that behaves like Resend. Without your own verified domain, Resend only delivers to your own Resend account email.
- **Links were checked by sample and by search results**, not by opening all 429 pages, because GeeksforGeeks and CodeChef block automated checks. 375 of the 377 LeetCode addresses and difficulties were checked against a maintained copy of LeetCode's problem list (doocs/leetcode), which led to two fixes.
- **Platform logos** come from Simple Icons. Check each platform's brand rules before a public launch.

## Google Analytics (optional)
Put your ID in `frontend/.env` as `VITE_GA_ID=G-XXXXXXX`. Nothing loads until the visitor agrees. Events are names only, never names, emails, usernames or question titles: `sign_up`, `login`, `onboarding_completed`, `platform_connected`, `roadmap_topic_opened`, `problem_opened`, `problem_completed`, `question_added`, `question_solved`, `revision_completed`.

## Deploy (only when you are ready)
One Cloudflare Worker serves both the app and the API.
1. `cd backend; npx wrangler login`
2. `npx wrangler hyperdrive create preptrack --connection-string="<Supabase DIRECT connection string>"`
3. Put the returned ID and your Worker address (`APP_URL`) into `wrangler.production.jsonc`. `FRONTEND_URL` is not needed there: one address serves both.
4. `npx wrangler secret put BETTER_AUTH_SECRET -c wrangler.production.jsonc`
5. Email (optional): `npx wrangler secret put RESEND_API_KEY -c wrangler.production.jsonc`, and add `"EMAIL_FROM": "PrepTrack <reminders@your-domain.com>"` under `vars`, using a domain you verified in Resend.
6. `npm --prefix ../frontend install` then `npm run deploy`
7. Open `/api/health`, then test sign-up and sign-in. The hourly job starts by itself from the `triggers` setting.
8. Connect the Companion again from Settings on your Worker address. workers.dev addresses work as they are. For your own domain, add it to `externally_connectable.matches` in `companion/manifest.json` (for example `"https://preptrack.example.com/*"`), then reload the extension, or use **Connect by hand** in the extension's options.

Password hashing may exceed the free plan's 10 ms CPU limit. If sign-in fails with error 1102, you need the paid Workers plan.
