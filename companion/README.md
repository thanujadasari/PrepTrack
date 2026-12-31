# PrepTrack Companion (Chrome extension)

Syncs your own LeetCode, HackerRank and CodeChef progress into PrepTrack from your own browser, while you are signed in to those sites.

## Why an extension
LeetCode's terms forbid scraping and any process that runs while you are not signed in. CodeChef's terms forbid crawling and scraping, and HackerRank closes its data addresses to crawlers. So the PrepTrack server never contacts these sites.
This extension runs only in your browser, only on leetcode.com, www.hackerrank.com and www.codechef.com, and only while you are signed in. It asks those sites for your own data with the same requests they make when you look at your profile. It never reads your passwords, cookies or code.

## What it syncs
| | LeetCode | HackerRank | CodeChef |
| --- | --- | --- | --- |
| Totals | Yes, with Easy / Medium / Hard | Solved count | Solved count |
| Activity calendar and streaks | Yes | Yes | Yes |
| Contest rating and rank | Yes | Not shown by HackerRank | Rating, highest rating, global and country rank |
| Past solves | All solved problems, on the first sync | Solved challenges | Solved problems |
| New solves | A submission LeetCode confirms as Accepted, in the last 30 minutes | At the next sync | At the next sync |

Opening a problem page, a Wrong Answer, or an old submission page never marks anything solved.

## Install (Chrome, Edge or Brave)
1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this `companion` folder.
3. In PrepTrack, open **Connected Platforms** and save your usernames.
4. In PrepTrack, open **Settings → PrepTrack Companion** and click **Connect the Companion**.
5. A Companion tab opens and shows the PrepTrack address and your name. If they are right, click **Connect**.

Then it syncs when you visit those sites (at most every 30 minutes), when you click **Sync now** in PrepTrack, and every 6 hours in platform tabs that are already open. Click the extension's icon to see each platform's last sync, sync now, or turn a platform off.

## Your own PrepTrack address
PrepTrack pages on `localhost`, `127.0.0.1` and `*.workers.dev` can reach the extension. For your own domain, add it to `externally_connectable.matches` in `manifest.json` (for example `"https://preptrack.example.com/*"`), then click the reload button on `chrome://extensions`. You can also click the extension's icon and use **Connect by hand** with your address and a token from Settings.

## Safety
- Any site on those addresses can talk to the extension, not only PrepTrack. So a site can only ask to connect: nothing changes until you click **Connect** in the Companion's own tab. Only the PrepTrack you connected can see the Companion's status or start a sync.
- The token is stored in PrepTrack only as a hash. **Turn off the Companion** in Settings revokes it at once.
- If PrepTrack cannot be reached, updates wait in a queue (up to 7 days) and are retried. Switching to another PrepTrack empties the queue.

## Limits
- It only sees what happens in a browser where it is installed and you are signed in.
- If a platform changes its pages or data, that sync stops with a clear message (it never guesses). Update `detect.js` then; `node test-detect.cjs` checks it.
- It was tested in Chromium against copies of each platform's pages and answers, not against your real accounts.

## Tests
- `node test-detect.cjs`: 17 checks of how each platform's data is read.
- `python3 test/test_extension.py`: 18 checks with the extension loaded in Chromium against a running PrepTrack (start the backend and frontend first; needs Playwright for Python).
