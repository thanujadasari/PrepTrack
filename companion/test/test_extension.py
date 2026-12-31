"""End-to-end test of the PrepTrack Companion extension (version 2: account sync and solve detection).

Loads the real unpacked extension into Chromium, connects it from PrepTrack's own Settings page, and opens
LeetCode, HackerRank and CodeChef pages. Those sites are NOT contacted: the test serves stand-in pages and data
shaped like each site's own (LeetCode's GraphQL as used by leetcode-query, alfa-leetcode-api and LeetHub 2.0;
HackerRank's profile data addresses; CodeChef's profile page as read by Codechef-API). So this is a mocked test
of the platforms, but a real test of the extension, the PrepTrack frontend, the API and the database.

Needs PrepTrack running (frontend on APP, default http://localhost:5173) and Playwright for Python.
Run: python3 companion/test/test_extension.py
"""
import json, os, re, sys, tempfile, time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect

APP = os.environ.get('APP', 'http://localhost:5173')
EXT = str(Path(__file__).resolve().parent.parent)
SHOTS = Path(os.environ.get('SHOTS', tempfile.gettempdir()))
expect.set_options(timeout=20000)
passed = 0
NOW = int(time.time())


def ok(name):
    global passed
    passed += 1
    print('ok', name, flush=True)


def page(title, body=''):
    return f'<!doctype html><html><head><title>{title}</title></head><body><h1>{title}</h1>{body}</body></html>'


def submission_page(title, label, delay_ms=0):
    show = f"setTimeout(() => {{ document.getElementById('r').textContent = {label!r} }}, {delay_ms})" if label else ''
    marker = '<span id="r" data-e2e-locator="submission-result">Pending</span>' if label else '<p>Accepted</p>'
    return page(f'{title} - LeetCode', f'<div>{marker}</div><script>{show}</script>')


# ---------- LeetCode stand-ins ----------
def day_ts(days_ago):
    d = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days_ago)
    return str(int(d.timestamp()))

CALENDAR = json.dumps({day_ts(0): 2, day_ts(1): 4, day_ts(2): 1, day_ts(9): 3})
# Solved list: 150 problems, some of them roadmap problems.
ROADMAP_SOLVED = ['contains-duplicate', 'valid-anagram', 'best-time-to-buy-and-sell-stock', 'majority-element', 'move-zeroes']
SOLVED = ROADMAP_SOLVED + [f'outside-roadmap-{i}' for i in range(145)]
SUBMISSIONS = {
    111: {'timestamp': str(NOW - 20), 'statusCode': 10, 'question': {'titleSlug': 'two-sum', 'title': 'Two Sum', 'difficulty': 'Easy'}},
    222: {'timestamp': str(NOW - 20), 'statusCode': 11, 'question': {'titleSlug': 'jewels-and-stones', 'title': 'Jewels and Stones', 'difficulty': 'Easy'}},
    333: {'timestamp': str(NOW - 10 * 86400), 'statusCode': 10, 'question': {'titleSlug': 'climbing-stairs', 'title': 'Climbing Stairs', 'difficulty': 'Easy'}},
    555: {'timestamp': str(NOW - 30), 'statusCode': 10, 'question': {'titleSlug': 'valid-parentheses', 'title': 'Valid Parentheses', 'difficulty': 'Easy'}},
}
gql_calls = []


def leetcode_graphql(body):
    q, v = body['query'], body.get('variables', {})
    gql_calls.append(q.split('(')[0].split('{')[0].strip())
    if 'preptrackMe' in q:
        return {'data': {'userStatus': {'isSignedIn': True, 'username': 'asha_r'}}}
    if 'preptrackAccount' in q:
        return {'data': {
            'matchedUser': {'username': 'asha_r', 'profile': {'ranking': 123456},
                            'submitStatsGlobal': {'acSubmissionNum': [{'difficulty': 'All', 'count': 150}, {'difficulty': 'Easy', 'count': 80}, {'difficulty': 'Medium', 'count': 60}, {'difficulty': 'Hard', 'count': 10}]},
                            'thisYear': {'streak': 12, 'totalActiveDays': 90, 'submissionCalendar': CALENDAR},
                            'lastYear': {'streak': 21, 'totalActiveDays': 120, 'submissionCalendar': '{}'}},
            'userContestRanking': {'attendedContestsCount': 7, 'rating': 1650.37, 'globalRanking': 88000, 'totalParticipants': 600000, 'topPercentage': 14.2},
            'recentAcSubmissionList': [{'title': 'Move Zeroes', 'titleSlug': 'move-zeroes', 'timestamp': str(NOW - 3 * 3600)}],
        }}
    if 'preptrackSolved' in q:
        skip, limit = v['skip'], v['limit']
        rows = [{'titleSlug': s, 'title': s.replace('-', ' ').title(), 'difficulty': 'Easy', 'status': 'ac'} for s in SOLVED[skip:skip + limit]]
        return {'data': {'questionList': {'totalNum': len(SOLVED), 'data': rows}}}
    if 'preptrackSubmission' in q:
        return {'data': {'submissionDetails': SUBMISSIONS.get(v['id'])}}
    return {'errors': [{'message': 'unknown query'}]}


# ---------- HackerRank stand-ins ----------
HR_PAGE1 = {'models': [{'ch_slug': 'staircase', 'name': 'Staircase', 'created_at': (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()},
                       {'ch_slug': 'plus-minus', 'name': 'Plus Minus', 'created_at': (datetime.now(timezone.utc) - timedelta(days=40)).isoformat()}],
            'cursor': 'next-page', 'last_page': False}
HR_PAGE2 = {'models': [{'ch_slug': 'simple-array-sum', 'name': 'Simple Array Sum', 'created_at': (datetime.now(timezone.utc) - timedelta(days=90)).isoformat()}], 'cursor': None, 'last_page': True}
HR = {
    '/rest/hackers/asha_hr/submission_histories': {(datetime.now(timezone.utc) - timedelta(days=d)).strftime('%Y-%m-%d'): str(n) for d, n in [(0, 3), (1, 1), (5, 2)]},
    '/rest/hackers/asha_hr/badges': {'models': [{'badge_name': 'Problem Solving', 'stars': 3, 'solved': 41}, {'badge_name': 'Java', 'stars': 2, 'solved': 12}]},
}

# ---------- CodeChef stand-in profile page ----------
CC_PROFILE = page('asha_cc | CodeChef User Profile', '''
<div class="rating-header"><div class="rating-number">1724</div><div><span class="rating">3★</span></div><small>(Highest Rating 1801)</small></div>
<div class="rating-ranks"><ul><li><a href="/ratings/all"><strong>9876</strong></a> Global Rank</li><li><a href="/ratings/all?filterBy=Country"><strong>4321</strong></a> Country Rank</li></ul></div>
<section class="rating-data-section problems-solved"><h3>Total Problems Solved: 3</h3>
<a href="/problems/FLOW001">FLOW001</a> <a href="/START100/problems/ABCD">ABCD</a> <a href="/problems/TEST">TEST</a></section>
<script>var userDailySubmissionsStats = [{"date":"''' + datetime.now().strftime('%Y-%-m-%-d') + '''","value":2},{"date":"2026-1-5","value":1}];
var all_rating = [{"code":"START100","rating":"1650"},{"code":"START101","rating":"1724"}];</script>''')

with sync_playwright() as p, tempfile.TemporaryDirectory() as profile:
    ctx = p.chromium.launch_persistent_context(profile, channel='chromium', headless=True, viewport={'width': 1280, 'height': 900},
                                               args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
    unexpected = []

    def serve(route):
        req, url = route.request, urlparse(route.request.url)
        host, path = url.hostname, url.path
        if host == 'leetcode.com':
            if path == '/graphql/' and req.method == 'POST':
                return route.fulfill(status=200, content_type='application/json', body=json.dumps(leetcode_graphql(json.loads(req.post_data))))
            m = re.match(r'^/problems/([a-z0-9-]+)/submissions/(\d+)/$', path)
            if m:
                sid = int(m.group(2))
                label = {111: 'Accepted', 222: 'Wrong Answer', 333: 'Accepted', 555: 'Accepted'}.get(sid)
                return route.fulfill(status=200, content_type='text/html', body=submission_page(m.group(1).replace('-', ' ').title(), label, 1500 if sid == 111 else 300))
            if path in ('/problemset/', '/problems/jewels-and-stones/'):
                return route.fulfill(status=200, content_type='text/html', body=page('Problems - LeetCode', '<p>Accepted 1.2M Submissions 1.4M</p>'))
        if host == 'www.hackerrank.com':
            if path in HR:
                return route.fulfill(status=200, content_type='application/json', body=json.dumps(HR[path]))
            if path == '/rest/hackers/asha_hr/recent_challenges':
                body = HR_PAGE2 if parse_qs(url.query).get('cursor') == ['next-page'] else HR_PAGE1
                return route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
            if path == '/dashboard':
                return route.fulfill(status=200, content_type='text/html', body=page('Dashboard | HackerRank'))
        if host == 'www.codechef.com':
            if path == '/users/asha_cc':
                return route.fulfill(status=200, content_type='text/html', body=CC_PROFILE)
            if path == '/':
                return route.fulfill(status=200, content_type='text/html', body=page('CodeChef'))
        unexpected.append(req.url)
        route.fulfill(status=404, body='not part of the test')
    ctx.route(re.compile(r'^https://(leetcode\.com|www\.hackerrank\.com|www\.codechef\.com)/.*'), serve)

    worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
    ext_id = worker.url.split('/')[2]
    assert ext_id == 'lapadlnecaphclapfcijggafjkgjkdml', ext_id
    ok(f'extension loaded with its fixed id ({ext_id})')

    app = ctx.new_page()
    errors = []
    app.on('pageerror', lambda e: errors.append(str(e)))

    # 1. A PrepTrack user with LeetCode, HackerRank and CodeChef usernames.
    app.goto(APP + '/register')
    app.get_by_label('Full name').fill('Asha Rao')
    app.get_by_label('Email').fill(f'companion{int(time.time() * 1000)}@example.com')
    app.get_by_label('Password', exact=True).fill('Test-password-123')
    app.get_by_label('Confirm password').fill('Test-password-123')
    app.get_by_role('button', name='Sign up', exact=True).click()
    app.get_by_role('button', name='Get Started').click()
    app.get_by_label('What should we call you?').fill('Asha')
    app.get_by_label('Programming experience').select_option('intermediate')
    app.get_by_role('button', name='Continue').click()
    for name in ['LeetCode', 'HackerRank', 'CodeChef']:
        app.locator('label', has_text=name).get_by_role('checkbox').check()
    app.get_by_role('button', name='Continue').click()
    app.get_by_label('LeetCode username').fill('https://leetcode.com/u/asha_r/')
    app.get_by_label('HackerRank username').fill('asha_hr')
    app.get_by_label('CodeChef username').fill('asha_cc')
    app.get_by_role('button', name='Review').click()
    app.get_by_role('button', name='Finish Setup').click()
    expect(app.get_by_role('heading', name=re.compile('Welcome back'))).to_be_visible()
    ok('signed up with LeetCode, HackerRank and CodeChef usernames')

    # 2. Connect from Settings: no token to copy, but the learner confirms in the Companion's own tab.
    app.goto(APP + '/settings')
    card = app.locator('#companion')
    expect(card.get_by_text(re.compile(r'Installed \(version 2\.0\.0\)'))).to_be_visible()
    with ctx.expect_page() as opened:
        card.get_by_role('button', name='Connect the Companion').click()
    confirm = opened.value
    assert confirm.url.startswith(f'chrome-extension://{ext_id}/options.html'), confirm.url
    expect(confirm.locator('#confirmOrigin')).to_have_text('http://localhost:5173')
    expect(confirm.locator('#confirmName')).to_have_text('Asha')
    assert worker.evaluate("chrome.storage.local.get('appUrl').then(({appUrl}) => appUrl || '')") == '', 'nothing saved before confirming'
    confirm.get_by_role('button', name='Connect', exact=True).click()
    expect(confirm.get_by_role('status')).to_have_text(re.compile('^Connected to http://localhost:5173 as Asha'))
    confirm.close()
    expect(card.get_by_text('Connected. The Companion now syncs as Asha.')).to_be_visible()
    ok('connected from Settings after confirming in the Companion tab')

    # 2b. Another site on an allowed address cannot take the Companion over, see its data or start syncs.
    def stranger(route):
        if route.request.url.endswith('/api/companion/ext/ping'):
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'name': 'Mallory', 'platforms': {}}))
        route.fulfill(status=200, content_type='text/html', body='<html><body>not PrepTrack</body></html>')
    ctx.route('https://not-preptrack.example-sub.workers.dev/**', stranger)
    evil = ctx.new_page(); evil.goto('https://not-preptrack.example-sub.workers.dev/')
    ask = lambda msg: evil.evaluate(f"(m) => new Promise((res) => chrome.runtime.sendMessage('{ext_id}', m, res))", msg)
    seen = ask({'type': 'hello'})
    assert seen.get('installed') and not seen.get('sameApp') and 'appUrl' not in seen and 'lastSync' not in seen and 'name' not in seen, seen
    assert 'Only the PrepTrack' in ask({'type': 'syncNow', 'platform': 'leetcode'})['message']
    with ctx.expect_page() as opened:
        answer = ask({'type': 'configure', 'token': 'ptc_' + 'x' * 43})
    assert answer.get('pending') and not answer.get('ok'), answer
    confirm = opened.value
    expect(confirm.locator('#confirmOrigin')).to_have_text('https://not-preptrack.example-sub.workers.dev')
    assert worker.evaluate("chrome.storage.local.get('appUrl').then(({appUrl}) => appUrl)") == 'http://localhost:5173', 'unchanged until confirmed'
    confirm.get_by_role('button', name='Cancel').click()
    expect(confirm.get_by_role('status')).to_have_text('Cancelled. Nothing was changed.')
    assert worker.evaluate("chrome.storage.local.get('appUrl').then(({appUrl}) => appUrl)") == 'http://localhost:5173'
    confirm.close(); evil.close()
    ok('another site can only ask to connect: it sees nothing, cannot sync, and Cancel changes nothing')

    # 3. Opening any LeetCode page syncs the account and imports past solves.
    lc = ctx.new_page()
    toast = lc.get_by_role('status').filter(has_text='PrepTrack:')
    lc.goto('https://leetcode.com/problemset/')
    deadline = time.time() + 30
    while time.time() < deadline and gql_calls.count('query preptrackSolved') < 2:
        lc.wait_for_timeout(500)
    assert gql_calls.count('query preptrackSolved') == 2, gql_calls
    lc.wait_for_timeout(1500)
    app.goto(APP + '/platforms')
    lccard = app.locator('main section.glow', has=app.get_by_role('heading', name='LeetCode'))
    for value, label in [('150', 'Solved'), ('80', 'Easy'), ('60', 'Medium'), ('10', 'Hard'), ('1650', 'Rating'), ('21', 'Longest')]:
        expect(lccard.locator('div', has=app.get_by_text(label, exact=True)).filter(has_text=value).first).to_be_visible()
    expect(lccard.get_by_text(re.compile('Reported by LeetCode through the PrepTrack Companion'))).to_be_visible()
    expect(lccard.get_by_text(re.compile(r'Past solves imported: 150\.'))).to_be_visible()
    expect(lccard.get_by_text('Contest global rank', exact=True)).to_be_visible()
    expect(lccard.get_by_text('Outside Roadmap 1', exact=True)).to_have_count(0)
    expect(lccard.get_by_text(re.compile(r'Activity calendar from LeetCode: 4 active days'))).to_be_visible()
    app.screenshot(path=str(SHOTS / 'companion-platforms.png'), full_page=True)
    ok('account sync: totals, Easy/Medium/Hard, contest rating, longest streak, calendar and 150 past solves')

    app.goto(APP + '/roadmap/complexity?tab=practice')
    item = lambda t: app.locator('main li', has=app.get_by_text(t, exact=True))
    expect(item('Contains Duplicate').get_by_text(re.compile('^Found in your LeetCode history'))).to_be_visible()
    ok('past solves mark roadmap problems, labelled as history')

    # 4. Submission pages. Only a fresh Accepted, confirmed by LeetCode's own record, counts.
    for url, why in [('https://leetcode.com/problems/jewels-and-stones/', 'a problem page with the word Accepted'),
                     ('https://leetcode.com/problems/jewels-and-stones/submissions/222/', 'a Wrong Answer submission'),
                     ('https://leetcode.com/problems/climbing-stairs/submissions/333/', 'an old Accepted submission page that was only opened')]:
        lc.goto(url)
        lc.wait_for_timeout(3500)
        expect(toast).to_have_count(0)
        ok(f'ignored: {why}')
    lc.goto('https://leetcode.com/problems/two-sum/submissions/111/')
    expect(toast.filter(has_text='Two Sum')).to_have_text(re.compile(r'^PrepTrack: Marked "Two Sum" solved in PrepTrack\. Next: '))
    lc.screenshot(path=str(SHOTS / 'companion-toast.png'))
    ok('fresh Accepted submission confirmed with LeetCode and marked solved')
    lc.reload()
    expect(toast.filter(has_text='already solved')).to_have_text('PrepTrack: "Two Sum" was already solved in PrepTrack.')
    ok('the same submission again is not counted twice')

    # 5. PrepTrack is unreachable for a while: the report waits in the queue and is delivered later.
    worker.evaluate("chrome.storage.local.get('appUrl').then(({appUrl}) => chrome.storage.local.set({ realUrl: appUrl, appUrl: 'http://localhost:5999' }))")
    lc.goto('https://leetcode.com/problems/valid-parentheses/submissions/555/')
    expect(toast.filter(has_text='Saved; it will be sent')).to_be_visible()
    assert worker.evaluate("chrome.storage.local.get('queue').then(({queue}) => queue.length)") == 1
    worker.evaluate("""(async () => { const { realUrl, queue } = await chrome.storage.local.get(['realUrl', 'queue'])
      await chrome.storage.local.set({ appUrl: realUrl, queue: queue.map((q) => ({ ...q, nextAt: 0 })) }); await retryQueue() })()""")
    assert worker.evaluate("chrome.storage.local.get('queue').then(({queue}) => queue.length)") == 0
    app.goto(APP + '/questions')
    expect(app.get_by_role('row').filter(has_text='Valid Parentheses').get_by_text('Detected', exact=True)).to_be_visible()
    ok('a report made while PrepTrack was down was retried and delivered')

    # 6. Sync now from PrepTrack uses the open LeetCode tab.
    before = gql_calls.count('query preptrackAccount')
    app.goto(APP + '/platforms')
    lccard = app.locator('main section.glow', has=app.get_by_role('heading', name='LeetCode'))
    lccard.get_by_role('button', name='Sync now').click()
    expect(lccard.get_by_role('status')).to_have_text(re.compile('LeetCode synced'))
    assert gql_calls.count('query preptrackAccount') == before + 1
    ok('Sync now in PrepTrack runs the account sync through the extension')

    # 7. HackerRank and CodeChef sync when their sites are open.
    hr = ctx.new_page(); hr.goto('https://www.hackerrank.com/dashboard'); hr.wait_for_timeout(6000)
    cc = ctx.new_page(); cc.goto('https://www.codechef.com/'); cc.wait_for_timeout(5000)
    app.goto(APP + '/platforms')
    hrcard = app.locator('main section.glow', has=app.get_by_role('heading', name='HackerRank'))
    expect(hrcard.locator('div', has=app.get_by_text('Solved', exact=True)).filter(has_text='53').first).to_be_visible()
    expect(hrcard.get_by_text(re.compile(r'Past solves imported: 3\.'))).to_be_visible()
    cccard = app.locator('main section.glow', has=app.get_by_role('heading', name='CodeChef'))
    expect(cccard.locator('div', has=app.get_by_text('Rating', exact=True)).filter(has_text='1724').first).to_be_visible()
    expect(cccard.locator('div', has=app.get_by_text('Max rating', exact=True)).filter(has_text='1801').first).to_be_visible()
    expect(cccard.get_by_text('Global rank', exact=True)).to_be_visible()
    ok('HackerRank (solved count, calendar, 3 past solves) and CodeChef (rating, highest, ranks) synced')
    app.goto(APP + '/roadmap/fundamentals?tab=practice')
    expect(item('Staircase').get_by_text(re.compile('^(Detected on HackerRank|Found in your HackerRank history)'))).to_be_visible()
    ok('HackerRank solves mark the roadmap problems')
    app.goto(APP + '/platforms')
    app.locator('summary', has_text='What is automatic for GeeksforGeeks').click()
    expect(app.get_by_text('You mark it').first).to_be_visible()
    ok('GeeksforGeeks is shown as manual')

    # 8. Turning the Companion off stops it.
    app.goto(APP + '/settings')
    app.locator('#companion').get_by_role('button', name='Turn off the Companion').click()
    expect(app.locator('#companion').get_by_text('No token yet.')).to_be_visible()
    assert worker.evaluate("(async () => { const { appUrl, token } = await chrome.storage.local.get(['appUrl', 'token']); return (await fetch(appUrl + '/api/companion/ext/ping', { headers: { Authorization: 'Bearer ' + token } })).status })()") == 401
    ok('turned off: the extension is refused')

    assert not unexpected, f'requests outside the stand-in pages: {unexpected}'
    ok('no requests to any platform beyond the stand-ins')
    assert not errors, errors
    ctx.close()

print(f'All {passed} extension checks passed.')
