// Rehearses Maya's demo in Chrome, against the temporary offline tests.web_review fixture only (MOODI_REVIEW_MAYA=1).
// Maya is fictional. Every AI reply comes from tests/maya_demo_fixture.py, so this proves the flow and the numbers,
// not what a live model would write. MOODI_REVIEW_SCREENSHOTS keeps pictures, MOODI_REVIEW_ONLY picks flows.
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
assert.match(process.argv[2] ?? '', /^\d+$/, 'Launch via tests.web_review');
// WebKit needs HTTPS loopback for the fixture's Secure __Host- workspace cookie.
const tls = process.env.MOODI_REVIEW_HTTPS === '1';
const origin = (tls ? 'https' : 'http') + '://127.0.0.1:' + process.argv[2];
const zone = process.env.MOODI_REVIEW_ZONE || 'America/New_York';
const shots = process.env.MOODI_REVIEW_SCREENSHOTS;
const only = process.env.MOODI_REVIEW_ONLY;
const wideDemo = 1180;

/** A day of the demo, counted from the session. Calendar days at noon UTC, so no zone or clock change moves them. */
const today = new Date().toLocaleDateString('en-CA', { timeZone: zone });
const day = (offset, options) => new Date(Date.parse(today + 'T12:00:00Z') + offset * 86_400_000)
  .toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
const short = offset => day(offset, { weekday: 'short', month: 'short', day: 'numeric' });
const weekday = offset => day(offset, { weekday: 'short' });
const monthDay = offset => day(offset, { month: 'short', day: 'numeric' });
/** Three days after the session, or the Monday after that. Nobody emails a manager on a Saturday. */
const todoDay = [3, 4, 5].find(offset => !['Sat', 'Sun'].includes(day(offset, { weekday: 'short' })));
/** Both routines start today. Nine in the evening may have passed already, and then tomorrow's reminder comes first. */
const minutesNow = () => {
  const [hours, minutes] = new Date().toLocaleTimeString('en-GB', { timeZone: zone }).split(':').map(Number);
  return hours * 60 + minutes;
};
const first = minutesNow() < 21 * 60 ? 0 : 1;
/** Every reminder in the approved week that is still ahead, in order. Minutes are counted from the start of today. */
const comingUp = () => [0, 1, 2, 3, 4, 5, 6].flatMap(offset => [
  { kind: 'check_in', offset, at: 21 * 60, time: '9:00 PM' },
  ...offset % 2 ? [] : [{ kind: 'practice', offset, at: 21 * 60 + 30, time: '9:30 PM' }],
  ...offset === todoDay ? [{ kind: 'todo', offset, at: 10 * 60 + 30, time: '10:30 AM' }] : [],
]).filter(item => item.offset * 1440 + item.at > minutesNow()).sort((a, b) => a.offset - b.offset || a.at - b.at);

async function open(browser, name, { width = 1280, height = 900, ...options } = {}) {
  const phone = width < 500;
  const context = await browser.newContext({ ignoreHTTPSErrors: tls, viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: 'en-US',
    timezoneId: zone, serviceWorkers: 'block', deviceScaleFactor: shots ? 2 : 1, ...options });
  // Creating a review link also opens the computer's own share sheet, which nobody can close here. Copying is tested.
  await context.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  if (process.env.MOODI_REVIEW_ENGINE !== 'webkit') await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  const calls = [];
  let workspace;
  let picture = 0;
  page.on('pageerror', error => errors.push(error.message));
  // The report on screen is the last one the app was given.
  page.on('response', async response => {
    if (!/\/api\/pre-session-insights$/.test(new URL(response.url()).pathname) || !response.ok()) return;
    app.brief = await response.json().catch(() => null) ?? app.brief;
  });
  page.on('request', request => {
    workspace = request.headers()['x-moodi-workspace'] ?? workspace;
    if (request.method() !== 'GET') calls.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) { errors.push('external call ' + url.origin); return route.abort(); }
    return route.continue();
  });
  const button = label => page.getByRole('button', { name: label, exact: typeof label === 'string' });
  const text = value => page.getByText(value, { exact: typeof value === 'string' });
  const panel = page.getByRole('complementary', { name: 'Demo controls' });
  const toggle = button(/^Demo controls/);
  await page.goto(origin + '/moodi');
  // A build that also has private sign-in asks first.
  await toggle.or(button('Try the demo')).first().waitFor();
  if (await button('Try the demo').isVisible()) {
    // Simulate a slower link: stay on the welcome screen, no separate opening message.
    const slowSession = async route => { await page.waitForTimeout(350); await route.continue(); };
    await page.route('**/api/demo/session', slowSession);
    await button('Try the demo').click();
    await button('Try the demo').waitFor();
    assert.equal(await button('Try the demo').isDisabled(), true);
    assert.equal(await page.getByText('Opening your demo workspace…').count(), 0);
    await toggle.waitFor();
    await page.unroute('**/api/demo/session', slowSession);
  }
  await toggle.waitFor();
  assert.equal(await button('Restart demo').count(), 0, 'One entry point for reset when Demo controls are available');
  const app = {
    page, context, errors, calls, button, text, panel, toggle,
    banner: page.locator('.moodi-reminder-region .moodi-reminder-banner'),
    control: label => panel.getByRole('button', { name: label, exact: true }),
    workspace: () => workspace,
    async request(method, path, data) {
      return context.request.fetch(origin + path, { method, data,
        headers: { 'X-Moodi-Workspace': workspace, Origin: origin } });
    },
    async api(path) {
      const response = await app.request('GET', '/api' + path);
      assert.ok(response.ok(), `${path} ${response.status()}`);
      return response.json();
    },
    /** On a small screen the controls open from the header, and Moodi's sheet has to be closed to reach it. */
    async controls() {
      if (width >= wideDemo || await panel.isVisible()) return;
      if (await button('Minimize Moodi').isVisible()) await button('Minimize Moodi').click();
      await toggle.click();
      await panel.waitFor();
    },
    async shot(label) {
      if (!shots) return;
      await page.waitForTimeout(450);
      await page.screenshot({ path: `${shots}/${name}-${String(++picture).padStart(2, '0')}-${label}.png` });
    },
    async fits(label) {
      assert.deepEqual(await page.evaluate(() => {
        const found = [];
        if (document.documentElement.scrollWidth > innerWidth) found.push('page scrolls sideways');
        for (const node of document.querySelectorAll('.moodi-demo, .moodi-demo button, .moodi-demo-toggle, [aria-label="Restart demo"]')) {
          const box = node.getBoundingClientRect();
          const name = node.ariaLabel || node.textContent;
          if (!box.width) continue;
          if (box.left < -1 || box.right > innerWidth + 1) found.push('off screen: ' + name);
          if (node.tagName === 'BUTTON' && (box.height < 43.5 || box.width < 43.5)) found.push('small target: ' + name);
          if (node.scrollWidth > node.clientWidth + 1) found.push('cut off: ' + name);
        }
        return found;
      }), [], label);
    },
  };
  return app;
}

/** Remember: the session, its summary and three reviewed actions. */
async function loadSession(app) {
  await app.controls();
  await app.control('Load Maya’s session').click();
  await app.button('Review summary draft').waitFor();
  assert.equal(await app.button('New session').count(), 0, 'The finished summary has one main action');
}

const demoReminder = 'The demo turned this reminder on. You can change it.';

async function reviewPlan(app, { todoTime = '10:30', moodStart = null, practiceStart = null, testCustom = false } = {}) {
  const { page, button } = app;
  const row = name => (name === 'Date' || name === 'Time' ? page.getByTestId(`schedule-picker-Scheduled ${name.toLowerCase()}`) : button(name)).textContent();
  await button('Review summary draft').click();
  await button('Mark summary reviewed').click();
  await page.getByText('In Review', { exact: true }).waitFor();

  await button('Review Record mood').click();
  await button('Add to my actions').waitFor();
  assert.match(await row('Date'), new RegExp(short(0)));
  assert.match(await row('Time'), /9:00\sPM/);
  assert.match(await row('Remind me'), /At scheduled time/);
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 7);
  await app.shot('mood-prefilled');
  assert.equal(await page.getByText(demoReminder).count(), 0, "No redundant demo reminder copy");
  await button("Remind me").scrollIntoViewIfNeeded();
  await app.shot('mood-reminder-from-demo');
  if (moodStart) {
    await page.getByLabel('Scheduled date', { exact: true }).fill(moodStart);
  }
  await button('Add to my actions').click();

  await button('Review Practice breathing').click();
  await button('Add to my actions').waitFor();
  assert.match(await row('Date'), new RegExp(short(0)));
  assert.match(await row('Time'), /9:30\sPM/);
  assert.match(await row('Remind me'), /At scheduled time/);
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 4);
  assert.equal(await page.getByText(demoReminder).count(), 0, "No redundant demo reminder copy");
  await app.shot('breathing-prefilled');
  if (practiceStart) await page.getByLabel('Scheduled date', { exact: true }).fill(practiceStart);
  await button('Add to my actions').click();

  await button('Review Ask which deadline comes first').click();
  await button('Add to my actions').waitFor();
  assert.match(await row('Date'), new RegExp(short(todoDay)));
  assert.match(await row('Time'), /Optional/, 'Maya named a day and no time');
  assert.match(await row('Remind me'), /Off/);
  assert.equal(await page.getByText(demoReminder).count(), 0, 'The demo sets nothing here');
  await app.shot('todo-no-time');
  if (todoTime) {
    const time = page.getByLabel('Scheduled time', { exact: true });
    await time.fill(todoTime);
    await button('Clear scheduled time').click();
    assert.equal(await time.inputValue(), '');
    await time.fill(todoTime);
    await button('Remind me').click();
    if (testCustom) {
      await page.getByRole('radio', { name: 'Custom' }).or(button('Custom')).first().click();
      const customDate = page.getByLabel('Custom reminder date', { exact: true });
      const customTime = page.getByLabel('Custom reminder time', { exact: true });
      await customDate.fill(new Date(Date.parse(today + 'T12:00:00Z') + todoDay * 86_400_000).toISOString().slice(0, 10));
      await customTime.fill('10:00');
      assert.match(await button('Remind me').textContent(), /10:00\sAM/);
      await app.shot('custom-reminder-pickers');
    }
    await page.getByRole('radio', { name: 'At scheduled time' }).or(button('At scheduled time')).first().click();
    await app.shot('todo-time-chosen');
  }
  await button('Add to my actions').click();
  await button('Share with therapist').waitFor();
  await app.shot('plan-reviewed');
}

/** The names of Home's rows, in order. Each is "title. label. detail". */
async function homeRows(app) {
  await app.page.getByText('To do', { exact: true }).waitFor();
  return app.page.getByRole('button').evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).map(node => node.ariaLabel ?? '')
    .filter(name => /^(Record mood|Resume today|Practice|Ask which|Review session|You)/.test(name)));
}

/** Home and Moodi right after the last action is approved. Nothing has been reloaded in between. */
async function planOnHome(app) {
  const { page, button } = app;
  // Home reads each kind of action by itself. None of them may show today's check-in as a later one meanwhile.
  await page.evaluate(() => {
    window.laterRows = new Set();
    new MutationObserver(() => document.querySelectorAll('[aria-label*=". Tomorrow. "], [aria-label*=". Later. "]')
      .forEach(node => window.laterRows.add(node.ariaLabel))).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  const slow = async route => { await page.waitForTimeout(400); await route.continue(); };
  await page.route(/\/entries$|\/practice-attempts$/, slow);
  await button('Done').click();
  await button(/^Ask which deadline comes first/).waitFor();
  await button('Record mood. Check in with your mood').waitFor();
  await button(/^Practice breathing/).waitFor();
  await page.unroute(/\/entries$|\/practice-attempts$/, slow);
  const later = await page.evaluate(() => [...window.laterRows]);
  assert.deepEqual(later.filter(name => !name.startsWith('Ask which deadline')), []);
  const rows = await homeRows(app);
  assert.equal(rows.length, 3, rows.join('\n'));
  assert.equal(rows[0], 'Record mood. Check in with your mood');
  assert.match(rows[1], /^Practice breathing\. 9:30\sPM · 5\smin$/);
  assert.match(rows[2], new RegExp(`^Ask which deadline comes first\\. Later\\. .*${monthDay(todoDay)}`));
  assert.equal(await page.getByText('You’re all caught up.').count(), 0);
  await app.shot('home-after-review');

  await button('Ask Moodi').click();
  const suggestions = page.getByRole('group', { name: 'Suggestions' });
  await suggestions.getByRole('button', { name: /^Record my mood/ }).waitFor();
  const suggested = await suggestions.getByRole('button').evaluateAll(nodes => nodes.map(node => node.ariaLabel));
  const time = minutesNow();
  assert.match(suggested[0], time < 21 * 60 ? /^Record my mood, 9\sPM$/ : /^Record my mood$/);
  assert.match(suggested[1], time < 21 * 60 + 30 ? /^Do my breathing practice, 9:30\sPM$/ : /^Do my breathing practice$/);
  assert.equal(suggested.some(label => /deadline/.test(label)), false, suggested.join());
  await app.shot('moodi-after-review');
  await button('Open tools').click();
  await page.getByText('To dos', { exact: true }).waitFor();
  const menu = page.getByRole('group', { name: 'Tools' });
  await menu.getByRole('heading', { name: 'Tools' }).waitFor();
  await menu.getByRole('button', { name: /^Record my mood/ }).waitFor();
  await menu.getByRole('button', { name: /^Practice breathing/ }).waitFor();
  await menu.getByRole('button', { name: /^Ask which deadline comes first, Later/ }).waitFor();
  assert.equal(await menu.getByRole('button', { name: /Use a sample session/ }).count(), 0);
  const taskLabels = await menu.getByRole('button').evaluateAll(nodes => nodes.map(node => node.ariaLabel)
    .filter(name => /^(Record my mood|Practice breathing|Ask which deadline)/.test(name)));
  assert.equal(taskLabels.length, rows.length);
  await app.shot('moodi-tools-after-review');
  await button('Minimize Moodi').click();
}

/** A row for a later day opens the plan, and leaves nothing behind. */
async function openLaterMood(app) {
  const { page, button } = app;
  const next = short(first + 1);
  const row = button(new RegExp(`^Record mood\\. Tomorrow\\. .*${next}`));
  await row.waitFor();
  const rows = await homeRows(app);
  assert.equal(rows.filter(name => name.startsWith('Record mood')).length, 1, rows.join('\n'));
  assert.ok(rows.length >= 3 && rows.length <= 5, rows.join('\n'));
  await app.shot('home-after-check-in');
  const [before, calls] = [(await records(app)).ids, app.calls.length];
  await row.click();
  await page.getByText('Next occurrence', { exact: true }).waitFor();
  await page.getByText(`${next} · 9 PM`, { exact: true }).last().waitFor();
  await page.getByRole('heading', { name: 'Record mood', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Scheduled date', { exact: true }).count(), 0, 'Future action opens an overview, not the editor');
  assert.equal(await button('Edit schedule').count(), 1);
  await app.fits('future action overview');
  await app.shot('later-mood-plan');
  await button('Done viewing action').click();
  await row.click();
  await button('Edit schedule').click();
  await page.getByLabel('Scheduled date', { exact: true }).waitFor();
  // The wide demo panel intentionally has its own live “Next: Mood check-in” reminder.
  assert.equal(await page.getByText(/^Next: (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),/).count(), 0, 'A schedule editor does not display a stale next occurrence');
  await button('Back').click();
  await row.waitFor();
  assert.deepEqual(app.calls.slice(calls), [], 'Looking at the plan saves nothing');
  assert.deepEqual((await records(app)).ids, before);
  await button('Ask Moodi').click();
  const suggestions = page.getByRole('group', { name: 'Suggestions' });
  assert.equal(await suggestions.getByRole('button', { name: /Record my mood/ }).count(), 0, 'Tomorrow is not an immediate suggestion');
  await button('Open tools').click();
  const tools = page.getByRole('group', { name: 'Tools' });
  const future = tools.getByRole('button', { name: new RegExp(`^Record mood, Tomorrow · .*${next}`) });
  await future.waitFor();
  await app.shot('tools-later-mood');
  const prior = app.calls.length;
  await future.click();
  await page.getByText('Next occurrence', { exact: true }).waitFor();
  assert.equal(await button('Edit schedule').count(), 1);
  await button('Done viewing action').click();
  assert.deepEqual(app.calls.slice(prior), [], 'Toolbox previews write nothing');
  assert.deepEqual((await records(app)).ids, before);
  await button('Minimize Moodi').click();
}

/** Everything the demo saved, read back through the app's ordinary API. */
async function records(app) {
  const { actions } = await app.api('/actions?include_todos=true');
  const found = { moods: [], practices: [], todos: [] };
  for (const action of actions) {
    if (action.type === 'record_mood') found.moods.push(...(await app.api(`/actions/${action.id}/entries`)).entries);
    else if (action.type === 'todo') found.todos.push(...action.outcomes ?? []);
    else found.practices.push(...(await app.api(`/actions/${action.id}/practice-attempts`)).attempts);
  }
  found.ids = [...found.moods, ...found.practices, ...found.todos].map(item => item.id).sort();
  return found;
}

/** The presenter's own check-in, by replying to the reminder. */
async function logMood(app, { said = 'Please log my mood: five out of ten', score = 5, note = 'Lunch outside helped' } = {}) {
  const { page, button } = app;
  await app.banner.locator('.moodi-reminder-open').click();
  await button('Check in').waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Your session summary is ready' }).count(), 0, 'The reviewed summary is old news');
  await app.shot('wave-from-reminder');
  const input = page.getByRole('textbox', { name: 'Message Moodi' });
  await input.fill(`${said}. ${note}.`);
  await input.press('Enter');
  await page.getByText('Today · Not saved yet').waitFor();
  await app.shot('wave-draft');
  await button('Save').click();
  await button(`Mood logged. ${score}/10 · Today. View`).waitFor();
  await app.shot('wave-saved');
}

const shareLine = 'Anyone with the link can view this demo report for up to 24 hours.';

/** Confirms a link to the report on screen and copies it, as the presenter does. */
async function shareReport(app, confirm = 'Confirm and create link') {
  const { page, button } = app;
  await button('Share with therapist').click();
  const sheet = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Share with therapist' }) }).last();
  assert.doesNotMatch(await sheet.innerText(), /fictional|simulated|script/i, 'One plain line is enough');
  if (confirm === 'Confirm and create link') await page.getByText(shareLine, { exact: true }).waitFor();
  await app.shot('share-report');
  await button(confirm).click();
  await button('Copy report link').click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(link, /\/pre-session-report#[\w-]{43}$/);
  await app.shot('report-link');
  await button('Close report sharing').click();
  return link;
}

/** Opens a report link in a browser of its own, and checks that it holds what the app shows and nothing more. */
async function readReport(app, link) {
  const width = Math.min(900, app.page.viewportSize().width);
  const context = await app.context.browser().newContext({ viewport: { width, height: 1100 }, locale: 'en-US',
    timezoneId: zone, serviceWorkers: 'block' });
  const report = await context.newPage();
  report.setDefaultTimeout(9000);
  const [answer] = await Promise.all([report.waitForResponse(/\/pre-session-report\/snapshot$/), report.goto(link)]);
  if (!answer.ok()) {
    await report.getByText(/This report link is unavailable/).waitFor();
    return { context, report, unavailable: true };
  }
  const { period_start, period_end, facts, sections, ...rest } = await answer.json();
  assert.deepEqual(rest, { note: null, simulated: true });
  await report.getByText('“You” refers to the patient.', { exact: true }).waitFor();
  assert.equal(await report.getByText(/Demo report from a fictional session/).count(), 0);
  for (const shown of [app.page, report]) {
    assert.equal(await shown.getByText(/is the day of this report|First-day ratings were entered after|Gaps show days without a saved rating/).count(), 0);
    const row = shown.getByLabel('Recorded outcomes for Practice breathing', { exact: true });
    const heading = row.getByText('Practice breathing', { exact: true });
    const completed = row.getByText('Completed · 2', { exact: true });
    if (await heading.count() && await completed.count()) {
      const nameBox = await heading.boundingBox();
      const pillBox = await completed.boundingBox();
      assert.ok(nameBox && pillBox && pillBox.x >= nameBox.x + nameBox.width - 2, 'Action status is on the right: ' + JSON.stringify({ nameBox, pillBox, url: shown.url() }));
    }
    assert.ok(await shown.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Report fits viewport');
  }
  const { brief } = app;
  assert.deepEqual([period_start, period_end, { ...facts, time_zone: zone }], [brief.period_start, brief.period_end, brief.facts]);
  assert.doesNotMatch(JSON.stringify(facts), new RegExp(zone), 'The presenter’s own time zone is not shown, so it is not sent');
  // Both pages show the same points, word for word.
  for (const point of sections.flatMap(section => section.points).filter(text => text !== 'There isn’t enough information to summarize mood for this period.')) {
    for (const shown of [app.page, report]) assert.ok(await shown.getByText(point, { exact: true }).count(), point);
  }
  const labels = ['Where we left off', 'What has been done', 'Key insights', 'Further discussion needed'];
  for (const shown of [app.page, report]) {
    const order = await shown.getByRole('heading').evaluateAll((nodes, expected) => nodes.map(node => node.textContent)
      .filter(text => expected.includes(text)), labels);
    assert.deepEqual(order, labels);
  }
  const details = report.getByLabel('Recorded outcomes for Ask which deadline comes first');
  if (await details.count()) {
    assert.equal(await details.locator('..').getAttribute('open'), null, 'Shared action detail starts folded');
  }
  assert.equal(await report.getByRole('textbox').count(), 0);
  return { context, report, sections, words: await answer.text() + await report.locator('body').innerText() };
}

async function next(app, title) {
  await app.controls();
  await app.control('Next reminder').click();
  await app.banner.getByText(title, { exact: true }).waitFor();
  assert.equal(await app.banner.count(), 1, 'One card, announced once');
  if (title === 'Time for your check-in') {
    // The notification has its own presentation; Home never replaces the normal To-do row.
    const row = app.button(/^Record mood\. Check in with your mood$|^Resume today’s check-in\./);
    await row.waitFor();
    assert.equal(await row.count(), 1);
    assert.equal(await app.page.getByRole('heading', { name: 'Record mood', exact: true }).count(), 0,
      'A published reminder must not turn Record mood into a highlighted card');
  }
}

async function simulate(app) {
  await app.controls();
  await app.control('Simulate the week').click();
  await app.page.getByRole('heading', { name: 'Journey' }).waitFor();
  await app.controls();
  await app.control('Prepare for the session').waitFor();
}

const scheduleFlow = (name, size) => async browser => {
    const app = await open(browser, name, size);
    const { page, button } = app;
    const tomorrow = new Date(Date.parse(today + 'T12:00:00Z') + 86_400_000).toISOString().slice(0, 10);
    await loadSession(app);
    await reviewPlan(app, { moodStart: tomorrow, testCustom: true });
    await button('Done').click();
    const future = button(/^Record mood\. Tomorrow\./);
    await future.waitFor();
    assert.equal((await records(app)).moods.length, 0);
    await future.click();
    await page.getByText(`${short(1)} · 9 PM`, { exact: true }).last().waitFor();
    await button('Edit schedule').click();
    assert.equal(await button('Advanced').count(), 0, 'Technical timezone configuration is not exposed');
    assert.equal(await page.getByLabel('Timezone', { exact: true }).count(), 0);
    const dateInput = page.getByLabel('Scheduled date', { exact: true });
    const timeInput = page.getByLabel('Scheduled time', { exact: true });
    await dateInput.waitFor();
    await timeInput.waitFor();
    for (const input of [dateInput, timeInput]) {
      // Tapping either visible field hits the actual browser date/time input, not a separate reveal button.
      await input.scrollIntoViewIfNeeded();
      const hits = await input.evaluate(node => {
        const box = node.getBoundingClientRect();
        return [0.25, 0.75].every(fraction => document.elementFromPoint(box.left + box.width * fraction, box.top + box.height / 2) === node);
      });
      assert.equal(hits, true, 'The entire visible row is the native control');
      await input.focus();
      assert.equal(await input.evaluate(node => node === document.activeElement), true);
    }
    await dateInput.click();
    await dateInput.fill(today);
    await timeInput.click();
    await timeInput.fill('20:00');
    const end = page.getByLabel('End date', { exact: true });
    await end.fill(tomorrow);
    assert.equal(await end.inputValue(), tomorrow);
    await button('Clear end date').click();
    assert.equal(await end.inputValue(), '');
    await app.fits('direct date/time controls');
    await app.shot('direct-schedule-inputs');
    await button('Save schedule').click();
    await page.getByText('Schedule saved.', { exact: true }).waitFor();
    assert.equal(await page.getByText(/^Next: (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),/).count(), 0);
    assert.equal(await button('Save schedule').isDisabled(), true);
    const stored = (await app.api('/actions?include_todos=true')).actions.find(action => action.type === 'record_mood');
    assert.equal(stored.schedule.date, today);
    assert.equal(stored.schedule.time, '20:00');
    assert.equal(stored.schedule.time_zone, zone, 'Device zone remains the persisted schedule zone');
    await app.shot('saved-start-date');
    await button('Back').click();
    await button(/^Record mood\. Check in with your mood$/).waitFor();
    assert.equal(await future.count(), 0);
    assert.equal((await records(app)).moods.length, 0);
    await app.shot('now-due-today');
    return app;
};

const flows = {
  schedule: scheduleFlow('schedule', { width: 390, height: 844 }),
  pickerSmall: scheduleFlow('picker-small', { width: 320, height: 640 }),
  pickerDesktop: scheduleFlow('picker-desktop', { width: 1280, height: 900 }),

  async toolbox(browser) {
    const app = await open(browser, 'toolbox', { width: 390, height: 844 });
    const { page, button } = app;
    const later = new Date(Date.parse(today + 'T12:00:00Z') + 2 * 86_400_000).toISOString().slice(0, 10);
    await loadSession(app);
    await reviewPlan(app, { practiceStart: later });
    await button('Done').click();
    await button(/^Practice breathing\. Later\./).waitFor();
    await button('Ask Moodi').click();
    await button('Open tools').click();
    const menu = page.getByRole('group', { name: 'Tools' });
    const nextPractice = menu.getByRole('button', { name: /^Practice breathing, Later/ });
    await nextPractice.click();
    await page.getByText('Next occurrence', { exact: true }).waitFor();
    assert.equal(await button('Start breathing practice').count(), 0);
    await app.shot('future-practice');
    await button('Done viewing action').click();
    await page.getByText('Next occurrence', { exact: true }).waitFor({ state: 'detached' });
    await menu.getByRole('button', { name: /^Ask which deadline comes first, Later/ }).click();
    await app.shot('one-off-early');
    const outcome = page.getByRole('radio', { name: 'Completed' });
    await outcome.or(button('Log outcome')).or(button('Mark as done')).first().waitFor();
    assert.equal((await records(app)).todos.length, 0, 'Merely opening the to-do logs nothing');
    await button('Minimize Moodi').click();

    // A fictional overdue due date is test setup only; check that Home and tools both call it overdue.
    const { actions } = await app.api('/actions?include_todos=true');
    const todo = actions.find(action => action.type === 'todo');
    const settings = await app.api(`/actions/${todo.id}/action-schedule`);
    const yesterday = new Date(Date.parse(today + 'T12:00:00Z') - 86_400_000).toISOString().slice(0, 10);
    const update = await app.request('PUT', `/api/actions/${todo.id}/action-schedule`, {
      schedule: { ...settings.action.schedule, date: yesterday, alert: 'off' }, expected_revision: settings.revision,
    });
    assert.ok(update.ok(), await update.text());
    await page.reload();
    await button(/^Ask which deadline comes first\. Overdue\./).waitFor();
    await button('Ask Moodi').click();
    await button('Open tools').click();
    await menu.getByRole('button', { name: /^Ask which deadline comes first, Overdue/ }).waitFor();
    await app.shot('overdue');
    return app;
  },

  // The two-minute story, in the presenter's order.
  async story(browser) {
    const app = await open(browser, 'story');
    const { page, context, button, control } = app;
    const place = selector => page.locator(selector).boundingBox();
    const centered = async () => { const box = await place('.moodi-phone-app'); return Math.abs(box.x + box.width / 2 - 640) <= 1; };
    assert.ok(await centered(), 'Dialogs center on the window, so the phone has to stay there beside the panel');
    const [side, phone] = [await place('.moodi-demo'), await place('.moodi-phone-stage')];
    assert.ok(side.x >= 24 && side.x + side.width <= phone.x - 20, 'The panel covers nothing');
    await app.shot('start');

    // Remember
    await loadSession(app);
    assert.equal(await control('Next reminder').isDisabled(), true, 'Nothing moves before the plan is reviewed');
    assert.equal(await control('Simulate the week').isDisabled(), true);
    await app.shot('summary-ready');
    await reviewPlan(app);
    await button('Share with therapist').click();
    await button('Create review link').click();
    await button('Copy review link').click();
    const review = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(review, /\/therapist-review#[\w-]{43}$/);
    const therapist = await context.newPage();
    const shared = [];
    therapist.on('response', async response => { if (response.url().endsWith('/therapist-review/snapshot')) shared.push(await response.text()); });
    await therapist.goto(review);
    await therapist.getByRole('button', { name: 'Approve', exact: true }).waitFor();
    // The approved words may name the day. The patient's own question about it stays with the patient.
    await therapist.getByText(/^Meet \w+, \w+ \d+, \d{4}, at 4 p\.m\.$/).waitFor();
    assert.equal(await therapist.getByText(/^(Next session|Confirm|Adjust|Dismiss|Agreed in this session|Saved in Journey)$/).count(), 0);
    assert.ok(shared.length && !/next_session|source_excerpt/.test(shared.join()), 'The link carries no appointment data');
    await therapist.getByRole('button', { name: 'Approve', exact: true }).click();
    if (shots) await therapist.screenshot({ path: `${shots}/story-therapist-approves.png` });
    await therapist.getByRole('button', { name: 'Confirm approve' }).click();
    await therapist.getByText('Approved · Decision saved').waitFor();
    await therapist.close();
    await button('Close review link').click();
    await page.getByText('Approved', { exact: true }).first().waitFor();
    await app.shot('therapist-approved');
    await planOnHome(app);

    // Do
    await app.panel.getByText(`Next: Mood check-in, ${short(first)}, 9:00 PM`).waitFor();
    await next(app, 'Time for your check-in');
    await app.banner.getByText(`Demo notification · ${weekday(first)} 9:00 PM`).waitFor();
    await app.toggle.getByText(`Demo · ${monthDay(first)}`).waitFor();
    await page.getByText(day(first, { weekday: 'long', month: 'long', day: 'numeric' }), { exact: true }).waitFor();
    await app.shot('reminder');
    await logMood(app);
    const [own] = (await records(app)).moods;
    assert.equal(own.values.relevant_date, new Date(Date.parse(today) + first * 86_400_000).toISOString().slice(0, 10));
    await button('Minimize Moodi').click();
    await openLaterMood(app);

    // Reflect
    await simulate(app);
    await app.shot('journey');
    const saved = await records(app);
    const cycle = await app.api('/demo/cycle');
    assert.equal(cycle.simulated_ids.includes(own.id), false, 'The presenter’s check-in stays theirs');
    assert.deepEqual([...cycle.simulated_ids, own.id].sort(), saved.ids, 'Every other record is marked as simulated');
    assert.deepEqual([saved.moods.length, saved.practices.length, saved.todos.length], [7 - first, 3, 1]);
    const rows = await page.getByRole('button').evaluateAll(nodes => nodes.map(node => node.ariaLabel ?? '').filter(name => /mood|breathing|deadline/i.test(name)));
    assert.equal(rows.filter(name => name.includes('simulated')).length, 10 - first, rows.join('\n'));
    assert.equal(rows.filter(name => name.startsWith('Mood check-in, 5 out of 10') && name.includes('Lunch outside helped') && !name.includes('simulated')).length, 1, rows.join('\n'));
    await app.toggle.getByText(`Demo · ${monthDay(7)}`).waitFor();

    await control('Prepare for the session').click();
    const share = button('Share with therapist');
    await share.waitFor();
    const scores = saved.moods.map(entry => entry.values.mood_value);
    await page.getByText(`${7 - first} of 8 days recorded`).waitFor();
    assert.equal(await page.getByText(/is the day of this report/).count(), 0);
    await page.getByText('Practice breathing', { exact: true }).last().waitFor();
    const points = app.brief.sections.find(section => section.key === 'carry_forward').bullets;
    assert.equal(points.length, 2, 'Distinct meaningful topics, not overlapping questions');
    await app.panel.getByText(/The rest of this week is simulated\./).waitFor();
    await page.getByText(`Range ${Math.min(...scores)}–${Math.max(...scores)} / 10`).waitFor();
    await page.getByText('Completed · 2', { exact: true }).waitFor();
    await page.getByText('Stopped early · 1', { exact: true }).waitFor();
    const rawOutcome = 'Sent one question, no apology. The report comes first and the slides can wait.';
    assert.equal(await page.getByText(rawOutcome, { exact: true }).count(), 0, 'Completed action details start folded');
    await page.getByText('You asked your manager which deadline comes first. You reported that the report comes first and the slides can wait.', { exact: true }).waitFor();
    const detail = button('Recorded outcomes for Ask which deadline comes first');
    await detail.click();
    await page.getByText(rawOutcome, { exact: true }).waitFor();
    await app.shot('brief-action-expanded');
    await detail.click();
    assert.equal(await page.getByText(rawOutcome, { exact: true }).count(), 0);
    // True of the presenter's own check-in, which came after the session began.
    assert.equal(await page.getByText(/First-day ratings were entered after/).count(), 0);
    await app.shot('brief');
    await share.scrollIntoViewIfNeeded();
    await app.shot('brief-end');
    assert.equal(await page.getByText('Try sharing a fictional report').count(), 0, 'One report to share, and it is this one');
    const link = await shareReport(app);
    // The therapist's own browser: the same report, read only.
    const { context: reader, report, words } = await readReport(app, link);
    assert.match(words, new RegExp(`${7 - first} of 8 days`));
    assert.doesNotMatch(words, /is the day of this report\. It has no rating\./);
    assert.match(words, /Practice breathing/);
    assert.match(words, /What helped you switch off/);
    assert.doesNotMatch(words, /What was different about the easier days\?/);
    assert.doesNotMatch(words, /You wrote “Lunch outside helped”/);
    if (shots) await report.screenshot({ path: `${shots}/story-therapist-report.png`, fullPage: true });
    await share.click();
    await button('Link options').click();
    page.once('dialog', dialog => dialog.accept());
    await button('Revoke link').click();
    await button('Confirm and create link').waitFor();
    await report.goto('about:blank');
    await report.goto(link);
    await report.getByText(/no longer available|isn’t available|unavailable/i).first().waitFor();
    await reader.close();
    return app;
  },

  // Questions about the plan are answered in the chat, whatever words they use. Only asking for the report opens it.
  async today(browser) {
    const app = await open(browser, 'today', { width: 390, height: 844 });
    const { page, button } = app;
    await loadSession(app);
    await reviewPlan(app);
    await button('Done').click();
    await button('Ask Moodi').click();
    const input = page.getByRole('textbox', { name: 'Message Moodi' });
    const ask = async message => {
      // The inspector reads the same address while the reply is being written.
      const answered = page.waitForResponse(response => response.request().method() === 'POST' && /\/api\/wave\/[^/]+$/.test(new URL(response.url()).pathname));
      await input.fill(message);
      await input.press('Enter');
      return (await answered).json();
    };
    const [before, path] = [(await records(app)).ids, new URL(page.url()).pathname];
    for (const question of ['What should I focus on today, based on my therapy session?',
      'Can you remind me what I agreed to work on today, and when?']) {
      const reply = await ask(question);
      assert.equal(reply.destination, null, question);
      for (const said of [/mood check-in at 9:00 PM/, /breathing practice at 9:30 PM/, /Later: .*deadline/]) assert.match(reply.message, said);
      await page.getByText(reply.message, { exact: true }).last().waitFor();
      await input.waitFor();
      assert.equal(new URL(page.url()).pathname, path, 'A question never leaves the chat');
      assert.equal(await page.getByRole('heading', { name: 'Next session', exact: true }).count(), 0, 'No date is asked for');
      await app.shot('question');
    }
    assert.deepEqual((await records(app)).ids, before, 'Asking saves nothing');
    const opened = await ask('Get me ready for my next session');
    assert.equal(opened.destination, 'brief');
    await page.waitForURL(/\/journey\/pre-session-insights/);
    await app.shot('request');

    // The check-in opens with the reason Maya approved. The notification says nothing about it.
    const reason = 'You wanted a record of the ordinary days as well as the hard ones.';
    await page.goto(origin + '/moodi');
    await next(app, 'Time for your check-in');
    assert.doesNotMatch(await app.banner.innerText(), /ordinary|hard/);
    await app.banner.locator('.moodi-reminder-open').click();
    await button('Check in').click();
    await page.getByText(reason).first().waitFor();
    await app.shot('check-in-reason');
    return app;
  },

  // Another presenter picks their own score and words, moves the plan and edits the report. The therapist gets that report,
  // and nothing it doesn't show. Then time goes back to real before anyone can record.
  async own(browser) {
    const app = await open(browser, 'own');
    const { page, button, control } = app;
    const own = 'Rode my bike along the canal and called Aunt Iris';
    const question = 'How do I keep a quiet evening free?';
    const kept = 'Ask about the summer trip';
    const sample = page.getByText(/fictional report/i);
    await loadSession(app);
    await reviewPlan(app);
    await button('Review Record mood').click();
    await button('Edit schedule').click();
    await page.getByLabel('Scheduled time', { exact: true }).fill('21:10');
    await button('Save schedule').click();
    await page.getByText('Schedule saved.', { exact: true }).waitFor();
    // The controls read the plan again after each change, a moment later.
    await app.panel.getByText(/Next: Mood check-in, .*9:10\sPM/).waitFor();
    await button('Back').click();
    await button('Session Summary').click();
    await button('Back to Moodi').click();
    await button('Minimize Moodi').click();
    await next(app, 'Time for your check-in');
    await app.banner.getByText(`Demo notification · ${weekday(first)} 9:10 PM`).waitFor();
    await logMood(app, { said: 'My mood is 7 out of 10 today', score: 7, note: own });
    await simulate(app);
    await control('Prepare for the session').click();
    const paraphrased = "You went cycling along the canal and called a relative.";
    await page.getByText(new RegExp(paraphrased)).waitFor();
    await button('Share with therapist').waitFor();
    assert.equal(await sample.count(), 0, 'Their own report is the one to share');
    const mood = app.brief.facts.metrics.find(metric => metric.metric === 'mood');
    assert.equal(mood.ratings.find(rating => rating.day.endsWith(day(first, { day: '2-digit' }))).value, 7);

    // A personal note is saved beside the report. It isn't part of it.
    await button('Add something of your own').click();
    await page.getByLabel('Anything you’d like to add?').fill(kept);
    await button('Save note').click();
    await button('Edit note').waitFor();
    await button('Share with therapist').scrollIntoViewIfNeeded();
    await app.shot('own-report');
    const link = await shareReport(app);
    const sent = await readReport(app, link);
    assert.ok(sent.words.includes(paraphrased) && !sent.words.includes(own) && !sent.words.includes(kept));
    if (shots) await sent.report.screenshot({ path: `${shots}/own-therapist-report.png`, fullPage: true });
    await sent.context.close();

    // Editing the report leaves the link on the earlier version, so the app says so and replaces it.
    await button('Edit summary').click();
    await page.getByLabel('Further discussion needed, point 2', { exact: true }).fill(question);
    await button('Save changes').click();
    await page.getByLabel('Further discussion needed, point 2', { exact: true }).waitFor({ state: 'detached' });
    await page.getByText(question, { exact: true }).waitFor();
    await button('Share with therapist').click();
    await page.getByText('Your active link shows an earlier version of this report.', { exact: true }).waitFor();
    await app.shot('earlier-version');
    await button('Close report sharing').click();
    const replaced = await shareReport(app, 'Confirm and replace link');
    const old = await readReport(app, link);
    assert.equal(old.unavailable, true, 'Only the latest link opens');
    await old.context.close();
    const now = await readReport(app, replaced);
    assert.ok(now.words.includes(question) && now.words.includes(paraphrased) && !now.words.includes(own));
    await now.context.close();

    // The canned sample never stands in for this report: not before the demo's stage is known, and not when a check fails.
    const stage = /\/api\/demo\/cycle$/;
    await page.route(stage, route => route.abort());
    await page.route(/\/report-link/, route => route.abort());
    await page.reload();
    await page.getByText(question, { exact: true }).waitFor();
    await page.waitForTimeout(600);
    assert.equal(await sample.count() + await button('Share with therapist').count(), 0);
    // A server without the controls has no such week, so there the sample is offered as before.
    await page.unroute(stage);
    await page.route(stage, route => route.fulfill({ status: 404, json: { detail: 'Not Found' } }));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await sample.first().waitFor();
    await page.unroute(stage);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.getByText('Moodi couldn’t check whether this report can be shared.', { exact: true }).waitFor();
    assert.equal(await sample.count(), 0);
    await app.shot('cannot-check');
    await page.unroute(/\/report-link/);
    await button('Try again').click();
    await button('Share with therapist').waitFor();
    assert.equal(await sample.count(), 0);

    // Demo time can't touch a real session: recording asks for a new workspace, which is on today's date.
    const record = async () => {
      await button('Ask Moodi').click();
      await button('Open tools').click();
      await button('Record a session').last().click();
    };
    await record();
    await page.getByRole('heading', { name: 'Start over to record your own session' }).waitFor();
    assert.equal(await button('Start recording').count(), 0);
    assert.equal(await page.getByRole('checkbox', { name: 'Everyone agrees to be recorded' }).count(), 0);
    await app.shot('no-recording-on-demo-time');
    const before = app.workspace();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('.moodi-phone-app').getByRole('button', { name: 'Start over', exact: true }).click();
    await app.panel.getByText('Real time').waitFor();
    assert.notEqual(app.workspace(), before);
    await page.waitForURL(origin + '/moodi');
    const gone = await readReport(app, replaced);
    assert.equal(gone.unavailable, true, 'Starting over ends the link');
    await gone.context.close();
    await record();
    await button('Start recording').waitFor();
    assert.equal(await page.getByText('Start over to record your own session').count(), 0);
    await app.shot('recording-on-real-time');
    return app;
  },

  // Each reminder opens its own kind of check-in, and the newest one shows when earlier ones were left.
  async reminders(browser) {
    const app = await open(browser, 'reminders');
    const { page, button, control } = app;
    await loadSession(app);
    await reviewPlan(app);
    const opens = { check_in: 'Check in', practice: 'Practice now', todo: 'Finished' };
    const plan = comingUp().slice(0, 3);
    for (const [index, step] of plan.entries()) {
      await control('Next reminder').click();
      await app.banner.getByText(`Demo notification · ${weekday(step.offset)} ${step.time}`).waitFor();
      await app.banner.getByText(step.kind === 'check_in' ? 'Time for your check-in' : /breathing/i).first().waitFor();
      assert.equal(await app.banner.count(), 1);
      await app.shot('card-' + (index + 1));
    }
    // Opening one is enough to see it lead to the right place. The breathing that follows the email stays open.
    await app.banner.locator('.moodi-reminder-open').click();
    await button(opens[plan.at(-1).kind]).first().waitFor();
    await button('Minimize Moodi').click();
    const kinds = [];
    const started = () => kinds.includes('todo') && kinds.at(-1) === 'practice';
    for (let i = 0; i < 10 && !started(); i++) {
      const { next_reminder: upcoming } = await app.api('/demo/cycle');
      await control('Next reminder').click();
      await app.banner.waitFor();
      kinds.push(upcoming.kind);
      await page.waitForTimeout(300);
      await app.banner.locator('.moodi-reminder-open').click();
      await button(opens[upcoming.kind]).first().waitFor();
      await app.shot('opens-' + upcoming.kind);
      if (started()) {
        await button('Practice now').click();
        await app.panel.getByText('Finish or close the open check-in first.').waitFor();
        assert.equal(await control('Next reminder').isDisabled(), true, 'Time never moves under an open check-in');
        await app.shot('practice-open');
      } else await button('Minimize Moodi').click();
    }
    assert.ok(started(), kinds.join());
    return app;
  },

  // A phone-sized window: the controls open from the header and get out of the way.
  async phone(browser) {
    const app = await open(browser, 'phone', { width: 390, height: 844 });
    const { page, control, button } = app;
    assert.equal(await app.panel.count(), 0, 'Nothing covers the app until it is asked for');
    await app.fits('closed');
    await app.controls();
    await control('Start over').waitFor();
    await app.fits('open'); await app.shot('controls');
    await page.keyboard.press('Escape');
    await app.panel.waitFor({ state: 'detached' });
    await loadSession(app);
    assert.equal(await app.panel.count(), 0, 'Moodi has the screen while it writes');
    await reviewPlan(app);
    await planOnHome(app);
    await next(app, 'Time for your check-in');
    assert.equal(await app.panel.count(), 0, 'The card is not covered');
    await app.fits('shifted'); await app.shot('reminder');
    await logMood(app);
    await button('Minimize Moodi').click();
    await openLaterMood(app);
    await app.controls();
    await control('Simulate the week').click();
    await page.getByRole('heading', { name: 'Journey' }).waitFor();
    await app.panel.waitFor({ state: 'detached' });
    await app.shot('journey');
    await app.controls();
    await control('Prepare for the session').click();
    await button('Share with therapist').waitFor();
    await app.shot('brief');
    await page.getByText('Agreed actions', { exact: true }).scrollIntoViewIfNeeded();
    await app.shot('brief-actions');
    await button('Share with therapist').scrollIntoViewIfNeeded();
    await app.shot('brief-end');
    const { context: reader, report } = await readReport(app, await shareReport(app));
    if (shots) await report.screenshot({ path: `${shots}/shared-${page.viewportSize().width}.png`, fullPage: true });
    await reader.close();
    return app;
  },

  // The smallest supported width.
  async small(browser) {
    const app = await open(browser, 'small', { width: 320, height: 640 });
    await app.fits('closed');
    await loadSession(app);
    await reviewPlan(app, { todoTime: '' });
    await planOnHome(app);
    await app.fits('home');
    await next(app, 'Time for your check-in');
    await app.fits('header with a date'); await app.shot('reminder');
    await logMood(app);
    await app.button('Minimize Moodi').click();
    await openLaterMood(app);
    await app.controls();
    await app.fits('controls'); await app.shot('controls');
    await app.control('Simulate the week').click();
    await app.page.getByRole('heading', { name: 'Journey' }).waitFor();
    await app.controls();
    await app.control('Prepare for the session').click();
    await app.button('Share with therapist').scrollIntoViewIfNeeded();
    await app.fits('report');
    await app.shot('brief-end');
    await app.page.getByText('Agreed actions', { exact: true }).scrollIntoViewIfNeeded();
    await app.shot('brief-actions');
    const { context: reader, report } = await readReport(app, await shareReport(app));
    if (shots) await report.screenshot({ path: `${shots}/shared-320.png`, fullPage: true });
    await reader.close();
    return app;
  },

  async early(browser) {
    const app = await open(browser, 'early', { width: 390, height: 844 });
    const { page, button } = app;
    await loadSession(app);
    await reviewPlan(app);
    const atHour = hour => page.evaluate(hour => new Date(new Date().setHours(hour, 0, 0, 0)).toISOString(), hour);
    const evening = await atHour(22);
    await page.clock.setFixedTime(new Date(await atHour(9)));
    await button('Done').click();
    await button('Ask Moodi').click();
    await button(/^Record my mood, 9\sPM$/).waitFor();
    const earlyPractice = button(/^Do my breathing practice, 9:30\sPM$/);
    await earlyPractice.waitFor();
    assert.equal(await button(/^Log.*deadline/i).count(), 0);
    await app.shot('before-scheduled-time');

    // Change what the tap's fresh read sees. The earlier card must not open a check-in for the old revision.
    await page.route('**/api/actions/confirmed', async route => {
      const response = await route.fetch();
      const { actions } = await response.json();
      const practice = actions.find(item => item.type === 'practise_relaxation_breathing');
      practice.revision += 1;
      await route.fulfill({ response, json: { actions } });
    }, { times: 1 });
    const before = (await records(app)).ids;
    await earlyPractice.click();
    await page.getByText('That action has changed.', { exact: true }).waitFor();
    assert.deepEqual((await records(app)).ids, before);

    await earlyPractice.click();
    await button('Start breathing practice').waitFor();
    assert.deepEqual((await records(app)).ids, before, 'Opening an early practice saves nothing');
    await app.shot('practice-today');
    await button('I already did it').click();
    await page.getByRole('radio', { name: 'Completed', exact: true }).click();
    // The page's clock stands still here, and only the clock tells a new press from a double tap.
    await page.clock.setFixedTime(new Date(await atHour(10)));
    await button('Save').click();
    await button(/^.+\. Completed · Today\. View$/).waitFor();
    await app.shot('practice-logged');
    await button('Minimize Moodi').click();
    const { practices } = await records(app);
    assert.deepEqual(practices.map(item => [item.status, item.outcome, item.relevant_date]), [['confirmed', 'completed', today]]);

    await page.clock.setFixedTime(new Date(evening));
    // The evening is another visit, with the morning's chat gone.
    await page.reload();
    await button('Ask Moodi').click();
    const suggestions = page.getByRole('group', { name: 'Suggestions' });
    await suggestions.getByRole('button', { name: 'Record my mood', exact: true }).waitFor();
    assert.equal(await suggestions.getByRole('button', { name: /breathing|deadline/ }).count(), 0);
    await app.shot('due-mood-completed-practice');
    await button('Minimize Moodi').click();
    await page.reload();
    const plannedPractice = button(/^Practice breathing\. Later\./);
    await plannedPractice.waitFor();
    const [saved, writes] = [(await records(app)).ids, app.calls.length];
    await plannedPractice.click();
    await page.getByText('Next occurrence', { exact: true }).waitFor();
    assert.equal(await button('Start breathing practice').count(), 0, 'Later practice cannot run today');
    await app.shot('later-practice-plan');
    await button('Done viewing action').click();
    assert.deepEqual(app.calls.slice(writes), [], 'Looking at the later practice saves nothing');
    assert.deepEqual((await records(app)).ids, saved);
    await button(/^Ask which deadline comes first\. Later\./).click();
    await button('Log outcome').or(button('Mark as done')).first().waitFor();
    await app.shot('early-one-off');
    return app;
  },

  // The person goes back to Home while the last action is still being saved. It appears there by itself.
  async late(browser) {
    const app = await open(browser, 'late', { width: 390, height: 844 });
    const { page, button } = app;
    await loadSession(app);
    await button('Review summary draft').click();
    await button('Mark summary reviewed').click();
    for (const name of ['Record mood', 'Practice breathing']) {
      await button('Review ' + name).click();
      await button('Add to my actions').click();
      await button('Review ' + name).waitFor({ state: 'detached' });
    }
    await button('Review Ask which deadline comes first').click();
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route(/action-candidates\/[^/]+\/review$/, async route => {
      if (route.request().method() === 'PUT') await held;
      await route.continue();
    });
    const saving = page.waitForRequest(request => request.method() === 'PUT' && /\/review$/.test(request.url()));
    await button('Add to my actions').click();
    await saving;
    await page.evaluate(() => history.back());
    await button(/^Record mood/).waitFor();
    await button(/^Practice breathing/).waitFor();
    assert.equal(await button(/^Ask which deadline/).count(), 0);
    release();
    await button(/^Ask which deadline comes first\. Later/).waitFor();
    await app.shot('home-after-late-save');
    return app;
  },

  // The review pages: one transcript link at the top, an approved check-in that can still be moved, and no demo leftovers.
  async review(browser) {
    const app = await open(browser, 'review', { width: 390, height: 844 });
    const { page, button, text } = app;
    const link = button('View transcript');
    const heading = name => page.getByRole('heading', { name, exact: true });
    const noDemoSection = async () => {
      for (const name of ['Session options', 'Delete demo session']) assert.equal(await button(name).count(), 0, name);
      assert.equal(await heading('Demo session').count(), 0);
    };
    await loadSession(app);
    await button('Review summary draft').click();
    const summary = heading('Session Summary');
    await summary.waitFor();
    assert.equal(await page.getByRole('heading', { name: /^session summary$/i }).count(), 1);
    assert.equal(await text(/^(Reviewed · )?Revision \d+$/).count(), 0);
    assert.equal(await button('Review actions').or(button('View actions')).count(), 0);
    await link.waitFor();
    await button('Edit summary').waitFor();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.equal(await summary.locator('../..').evaluate(node => node.scrollWidth > node.clientWidth + 1), false);
      await app.shot(`session-header-${width}`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    // A draft can still be written again. Restart demo covers the rest.
    await button('Refresh insights').waitFor();
    await noDemoSection();
    await button('Refresh insights').scrollIntoViewIfNeeded();
    await app.shot('draft-end');

    for (const name of ['Record mood', 'Practice breathing', 'Ask which deadline comes first']) {
      await button('Review ' + name).click();
      await button('Add to my actions').waitFor();
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(await link.count(), 1, `${name} links to the transcript once`);
        const [open, back, title] = await Promise.all([link, button('Session Summary'), heading(name)].map(item => item.boundingBox()));
        assert.ok(Math.abs(open.y + open.height / 2 - back.y - back.height / 2) < 2, `${name} ${width}: beside the way back`);
        assert.ok(open.x > back.x + back.width && open.y + open.height <= title.y, `${name} ${width}: at the top right`);
        assert.ok(open.height >= 43.5 && back.height >= 43.5);
        await app.fits(`${name} ${width}`);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await app.shot('action-header');
      // What was changed on the page is still there after reading the transcript.
      const time = page.getByLabel('Scheduled time', { exact: true });
      await time.fill('22:10');
      await link.click();
      await heading('Transcript').waitFor();
      assert.equal(await link.count(), 0);
      await button(name).click();
      await heading(name).waitFor();
      assert.equal(await time.inputValue(), '22:10');
      await button('Session Summary').click();
      await heading('Session Summary').waitFor();
      await page.waitForFunction(() => document.activeElement?.textContent?.startsWith('Action plan'));
      await button('Review ' + name).waitFor();
    }
    await button('Back to Moodi').click();

    await reviewPlan(app);
    await noDemoSection();
    assert.equal(await button('Refresh insights').count(), 0);
    assert.equal(await text('Added · Edit').count(), 3);
    await text('Added · Edit').last().scrollIntoViewIfNeeded();
    await app.shot('plan-end');

    const moods = async () => (await app.api('/actions?include_todos=true')).actions.filter(action => action.type === 'record_mood');
    const [before, ...others] = await moods();
    assert.equal(others.length, 0);
    await button('Review Record mood').click();
    await text('Action activated').waitFor();
    assert.equal(await button('Add to my actions').count(), 0, 'It can’t be added twice');
    assert.equal(await link.count(), 1);
    await app.shot('saved-mood');
    const calls = app.calls.length;
    await button('Edit schedule').click();
    await page.getByLabel('Scheduled time', { exact: true }).fill('20:30');
    await button('Save schedule').click();
    await text('Schedule saved.').waitFor();
    await button('Back').click();
    await page.getByText(/8:30\sPM/).waitFor();
    await app.shot('saved-mood-moved');
    await button('Session Summary').click();
    const row = button('Review Record mood');
    await row.getByText(/^Daily · 8:30\sPM$/).waitFor();
    await row.getByText('Added · Edit').waitFor();
    await app.shot('plan-after-edit');
    const [after, ...more] = await moods();
    assert.equal(more.length, 0, 'Moving it adds nothing');
    assert.deepEqual([after.id, after.revision, after.schedule], [before.id, before.revision + 1, { ...before.schedule, time: '20:30' }]);
    assert.deepEqual(app.calls.slice(calls), [`PUT /api/actions/${before.id}/action-schedule`]);
    assert.deepEqual((await records(app)).ids, [], 'Nothing was logged');

    // Only a check-in that can still change says Edit.
    const resolution = /\/action-candidates\/[^/]+\/resolution$/;
    for (const [change, label] of [[{ state: 'superseded' }, 'Added'], [{ state: 'paused' }, 'Added'], [null, 'Already in Actions']]) {
      const answer = async route => {
        const response = await route.fetch();
        const body = await response.json();
        if (body.action?.type !== 'record_mood') return route.fulfill({ response });
        return route.fulfill({ response, json: change ? { ...body, action: { ...body.action, ...change } } : { ...body, status: 'linked_existing' } });
      };
      await page.route(resolution, answer);
      await page.reload();
      await text(label).waitFor();
      assert.equal(await text('Added · Edit').count(), 2);
      assert.equal(await row.count(), 0, label);
      await page.unroute(resolution, answer);
    }
    await page.reload();
    await row.getByText(/^Daily · 8:30\sPM$/).waitFor();
    await noDemoSection();
    // The real scheduler follows the new time.
    await button('Back to Moodi').click();
    await button('Minimize Moodi').click();
    await app.controls();
    await app.panel.getByText(first || minutesNow() < 20 * 60 + 30
      ? `Next: Mood check-in, ${short(first)}, 8:30 PM` : `Next: Breathing, ${short(0)}, 9:30 PM`).waitFor();
    return app;
  },

  // The next session they agreed waits at the end of the summary. Only a tap saves it, in the place Journey reads.
  async appointment(browser) {
    const agreed = { date: new Date(Date.parse(today + 'T12:00:00Z') + 7 * 86_400_000).toISOString().slice(0, 10), time: '16:00' };
    const when = offset => day(offset, { weekday: 'short', month: 'short', day: 'numeric',
      ...day(offset, { year: 'numeric' }) === day(0, { year: 'numeric' }) ? {} : { year: 'numeric' } });
    const label = `${when(7)} · 4:00 PM`;
    async function summary(width, height) {
      const app = await open(browser, `appointment-${width}`, { width, height });
      await loadSession(app);
      await app.button('Review summary draft').click();
      await app.page.getByRole('heading', { name: 'Session Summary' }).waitFor();
      const title = app.page.getByRole('heading', { name: 'Next session', exact: true });
      return Object.assign(app, { title, saved: async () => (await app.api('/reminders/session/settings')).appointment,
        put: data => app.request('PUT', '/api/reminders/session/appointment', { ...data, time_zone: zone }),
        shows: value => app.page.waitForFunction(text => document.body.innerText.replace(/\s/g, ' ').includes(text), value) });
    }
    async function journey(app, value) {
      await app.page.goto(origin + '/journey');
      await app.button(/^Next session, .*Prepare for session$/).waitFor();
      await app.shows(value);
      await app.shot('journey');
    }

    // Confirm on the smallest screen. Looking at the card saves nothing.
    const app = await summary(320, 640);
    const { page, button, title, saved, shows } = app;
    await title.waitFor();
    await shows(label);
    await app.fits('next session'); await title.scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 2000);
    await app.shot('offer');
    assert.equal((await saved()) ?? null, null, 'Nothing is saved by itself');
    const place = await page.evaluate(() => [...document.querySelectorAll('[role=heading]')].map(node => node.textContent));
    assert.ok(place.indexOf('Next session') > place.findIndex(name => name.startsWith('Action plan')), place.join());
    const calls = app.calls.length;
    await button(/^Confirm .*4:00\sPM$/).click();
    await shows('Saved in Journey');
    await app.shot('saved');
    const { date, time, time_zone } = await saved();
    assert.deepEqual({ date, time, time_zone }, { ...agreed, time_zone: zone });
    assert.deepEqual(app.calls.slice(calls).map(call => call.replace(/recordings\/[^/]+/, 'recordings/id')),
      ['PUT /api/reminders/session/appointment', 'PUT /api/recordings/id/next-session']);
    const summaryUrl = page.url();
    await journey(app, label);
    await page.goto(summaryUrl);
    await page.getByRole('heading', { name: 'Session Summary' }).waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(await title.count(), 0, 'It asks once');

    // An appointment made elsewhere is named and stays until Replace. One made meanwhile is caught.
    const other = await summary(390, 844);
    await other.title.waitFor();
    assert.ok((await other.put({ date: agreed.date, time: '10:00' })).ok());
    const before = other.calls.length;
    await other.button(/^Confirm .*4:00\sPM$/).click();
    await other.shows('This changed. Check it and try again.');
    await other.shows(`Journey has ${when(7)} · 10:00 AM.`);
    assert.equal((await other.saved()).time, '10:00', 'The other appointment is still there');
    assert.deepEqual(other.calls.slice(before), []);
    await other.page.mouse.wheel(0, 2000);
    await other.shot('replace');
    await other.button(/^Replace with .*4:00\sPM$/).click();
    await other.shows('Saved in Journey');
    assert.equal((await other.saved()).time, '16:00');
    // Change it right there, in the editor Journey uses.
    await other.button('Change next session').click();
    await other.page.locator('input[type=time]').last().waitFor();
    await other.shot('change');
    await other.page.locator('input[type=time]').last().fill('16:30');
    await other.button('Save').click();
    await other.shows(`${when(7)} · 4:30 PM`);
    await journey(other, `${when(7)} · 4:30 PM`);
    await other.context.close();

    // Another tab changes the appointment at the worst moments. It is never overwritten, and the card shows it.
    const race = await summary(390, 844);
    const clock = race.page.locator('input[type=time]').last();
    const elsewhere = async (hour, act) => {
      assert.ok((await race.put({ date: agreed.date, time: `${hour}:00` })).ok());
      const from = race.calls.length;
      await act();
      await race.shows('This changed. Check it and try again.');
      await race.shows(`${when(7)} · ${Number(hour)}:00 AM`);
      await clock.waitFor({ state: 'detached' });
      assert.equal((await race.saved()).time, `${hour}:00`, 'The other tab’s appointment is still there');
      return race.calls.slice(from);
    };
    await race.title.waitFor();
    // While the editor is open, before anything was saved here.
    await race.button('Adjust next session').click();
    await clock.fill('17:00');
    assert.deepEqual(await elsewhere('09', () => race.button('Save').click()), []);
    await race.button(/^Replace with .*4:00\sPM$/).waitFor();
    await race.page.mouse.wheel(0, 2000);
    await race.shot('changed-while-editing');
    // Between the last look and the save itself, only the server can tell.
    const save = /\/api\/reminders\/session\/appointment$/;
    await race.page.route(save, async route => {
      assert.ok((await race.put({ date: agreed.date, time: '10:00' })).ok());
      await route.continue();
    }, { times: 1 });
    await race.button(/^Replace with .*4:00\sPM$/).click();
    await race.shows(`Journey has ${when(7)} · 10:00 AM.`);
    await race.shows('This changed. Check it and try again.');
    assert.equal((await race.saved()).time, '10:00', 'The server refused the late save');
    await race.button(/^Replace with .*4:00\sPM$/).click();
    await race.shows('Saved in Journey');
    // After it was saved here, both before the editor opens and while it is open.
    assert.deepEqual(await elsewhere('08', () => race.button('Change next session').click()), []);
    await race.button('Change next session').click();
    await clock.fill('17:00');
    assert.deepEqual(await elsewhere('11', () => race.button('Save').click()), []);
    await race.button('Change next session').click();
    await clock.fill('17:00');
    await race.button('Save').click();
    await race.shows(`${when(7)} · 5:00 PM`);
    assert.equal((await race.saved()).time, '17:00', 'Once the newer value was seen, it can be changed');
    await race.context.close();

    // Dismiss saves no appointment and is remembered.
    const no = await summary(390, 844);
    await no.title.waitFor();
    await no.page.mouse.wheel(0, 2000);
    await no.shot('offer');
    const path = /\/recordings\/[^/]+\/next-session$/;
    // The summary was rewritten in another tab, so this card no longer speaks for it.
    await no.page.route(path, async route => {
      const response = await route.fetch();
      return route.fulfill({ response, json: { ...await response.json(), draft_id: 'sha256:newer' } });
    });
    await no.button(/^Confirm /).click();
    await no.shows('This summary changed. Reopen it to check the next session.');
    assert.equal(await no.title.count(), 0);
    assert.equal((await no.saved()) ?? null, null, 'An old draft saves nothing');
    await no.page.unroute(path);
    await no.page.reload();
    await no.title.waitFor();
    await no.button('Dismiss next session').click();
    await no.title.waitFor({ state: 'detached' });
    assert.equal((await no.saved()) ?? null, null);
    await no.page.reload();
    await no.page.getByRole('heading', { name: 'Session Summary' }).waitFor();
    await no.page.waitForLoadState('networkidle');
    assert.equal(await no.title.count(), 0);
    await no.context.close();

    // A time that wasn't clear is asked for. A server without this feature shows no card.
    const open_ = await summary(320, 640);
    await open_.title.waitFor();
    await open_.page.route(path, route => route.fulfill({ status: 404, json: { detail: 'Not Found' } }));
    await open_.page.reload();
    await open_.page.getByRole('heading', { name: 'Session Summary' }).waitFor();
    await open_.page.waitForLoadState('networkidle');
    assert.equal(await open_.title.count(), 0);
    await open_.page.unroute(path);
    await open_.page.route(path, async route => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      return route.fulfill({ response, json: { ...await response.json(), time: null } });
    });
    await open_.page.reload();
    await open_.shows('The time wasn’t clear.');
    assert.equal(await open_.button(/^Confirm /).count(), 0);
    await open_.page.mouse.wheel(0, 2000);
    await open_.shot('choose-time');
    await open_.button('Choose time').click();
    await open_.button('Save').click();
    await open_.shows('Choose a time for your next session.');
    assert.equal((await open_.saved()) ?? null, null);
    await open_.shot('choose-time-editor');
    await open_.page.locator('input[type=time]').last().fill('17:15');
    await open_.button('Save').click();
    await open_.shows('Saved in Journey');
    assert.deepEqual([(await open_.saved()).date, (await open_.saved()).time], [agreed.date, '17:15']);
    await journey(open_, `${when(7)} · 5:15 PM`);
    assert.deepEqual([...other.errors, ...no.errors, ...open_.errors], []);
    await open_.context.close();
    return app;
  },

  // Only Maya's sample carries the demo label, it fits a small screen, and it opens what the top button opens.
  async samples(browser) {
    const app = await open(browser, 'samples', { width: 320, height: 640 });
    const { page, button } = app;
    const loaded = [];
    page.on('request', request => { if (request.url().endsWith('/api/demo/transcripts')) loaded.push(request.postDataJSON()); });
    await button(/^Start with Moodi/).click();
    await button(/Use a sample transcript/).click();
    const maya = button('Low mood and three small steps. Full demo flow');
    await maya.waitFor();
    await button('Social anxiety and a behavioral experiment').waitFor();
    await button('Perfectionism and repeated checking').waitFor();
    assert.equal(await page.getByText('Full demo flow', { exact: true }).count(), 1);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(200);
      const cut = await maya.evaluate(node => [node, ...node.children].some(item => item.scrollWidth > item.clientWidth + 1 ||
        item.getBoundingClientRect().right > node.getBoundingClientRect().right + 1));
      assert.equal(cut, false, `The label fits at ${width}`);
      assert.ok((await maya.boundingBox()).height >= 44);
      await app.shot('picker-' + width);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await maya.click();
    await button('Review summary draft').waitFor();
    assert.equal((await app.api('/demo/cycle')).stage, 'review_plan', 'The demo controls follow it');

    const other = await open(browser, 'samples-top');
    other.page.on('request', request => { if (request.url().endsWith('/api/demo/transcripts')) loaded.push(request.postDataJSON()); });
    await loadSession(other);
    assert.equal(loaded.length, 2);
    assert.equal(loaded[0].case, 'low-mood');
    assert.deepEqual(loaded[0], loaded[1], 'Both ask for the same session');
    assert.deepEqual(other.errors, []);
    await other.context.close();
    return app;
  },

  // Hidden stays hidden, through a reload and a fresh start, and one tap brings it back.
  async hiding(browser) {
    const app = await open(browser, 'hiding');
    const { page, control, panel, toggle } = app;
    await panel.waitFor();
    await control('Hide').click();
    await panel.waitFor({ state: 'detached' });
    await app.shot('hidden');
    await page.reload();
    await toggle.waitFor();
    assert.equal(await panel.count(), 0);
    await toggle.click();
    await loadSession(app);
    await app.button('Minimize Moodi').click();
    page.once('dialog', dialog => { assert.match(dialog.message(), /in this workspace/); dialog.dismiss(); });
    await control('Start over').click();
    assert.equal((await app.api('/demo/cycle')).stage, 'review_plan', 'Cancel keeps everything');
    await control('Hide').click();
    await panel.waitFor({ state: 'detached' });
    await toggle.click();
    page.once('dialog', dialog => dialog.accept());
    await control('Start over').click();
    await control('Load Maya’s session').waitFor();
    assert.equal((await app.api('/demo/cycle')).stage, 'no_session');
    assert.equal((await app.api('/demo/cycle')).offset_seconds, 0);
    return app;
  },

  // Two guests at once. One's week, repeats and reset never touch the other's.
  async isolation(browser) {
    const [first, second] = await Promise.all([open(browser, 'first'), open(browser, 'second')]);
    await Promise.all([first, second].map(async app => { await loadSession(app); await reviewPlan(app, { todoTime: '' }); }));
    assert.notEqual(first.workspace(), second.workspace());
    await simulate(first);
    const week = await records(first);
    assert.deepEqual([week.moods.length, week.practices.length, week.todos.length], [6, 3, 1], 'A to-do without a time is still followed up');
    const again = await first.request('POST', '/api/demo/cycle/simulate', {});
    assert.equal(again.status(), 200);
    assert.deepEqual((await records(first)).ids, week.ids, 'Repeating the week adds nothing');
    assert.deepEqual((await records(second)).ids, []);
    const other = await second.api('/demo/cycle');
    assert.deepEqual([other.stage, other.offset_seconds, other.simulated_ids], ['ready', 0, []]);

    // Naming someone else's workspace does not open it.
    const borrowed = await second.context.request.get(origin + '/api/demo/cycle', { headers: { 'X-Moodi-Workspace': first.workspace() } });
    assert.ok([401, 403, 404, 409].includes(borrowed.status()), String(borrowed.status()));

    first.page.once('dialog', dialog => dialog.accept());
    await first.control('Start over').click();
    await first.control('Load Maya’s session').waitFor();
    assert.equal((await second.api('/demo/cycle')).stage, 'ready');
    // The same story again, straight after a reset.
    await loadSession(first);
    await reviewPlan(first, { todoTime: '' });
    await simulate(first);
    const repeat = await records(first);
    const outline = found => found.moods.map(({ values }) => `${values.relevant_date} ${values.mood_value} ${values.context}`).sort();
    assert.deepEqual(outline(repeat), outline(week), 'The same plan gives the same week');
    assert.equal(repeat.ids.some(id => week.ids.includes(id)), false, 'Nothing is left from before the reset');
    assert.deepEqual(second.errors, []);
    await second.context.close();
    return first;
  },
};

(async () => {
  // Every date is counted from today, so a run never crosses midnight.
  const [hours, minutes, seconds] = new Date().toLocaleTimeString('en-GB', { timeZone: zone }).split(':').map(Number);
  const dayLeft = 86_400 - hours * 3600 - minutes * 60 - seconds;
  if (dayLeft <= 90) throw new Error('Too close to midnight in ' + zone + '. Run this again in two minutes.');
  // Tonight's reminders arrive by themselves then. tests/test_maya_demo.py covers those minutes.
  if (only !== 'schedule' && minutesNow() >= 20 * 60 + 55 && minutesNow() <= 21 * 60 + 31) {
    throw new Error('Too close to the 9 PM reminders in ' + zone + '. Choose another MOODI_REVIEW_ZONE.');
  }
  const browser = process.env.MOODI_REVIEW_ENGINE === 'webkit' ? await webkit.launch({ headless: true }) :
    await chromium.launch({ channel: 'chrome', headless: true });
  const names = Object.keys(flows).filter(name => !only || only.split(',').includes(name));
  // Each flow has a guest workspace of its own, so a few can run at once.
  async function worker() {
    for (let name = names.shift(); name; name = names.shift()) {
      try {
        const app = await flows[name](browser);
        assert.deepEqual(app.errors, []);
        await app.context.close();
        console.log('PASS Maya demo: ' + name);
      } catch (error) {
        process.exitCode = 1;
        console.error(`FAIL Maya demo: ${name}\n${error.stack}`);
        for (const [index, context] of browser.contexts().entries()) {
          if (shots) for (const page of context.pages()) await page.screenshot({ path: `${shots}/fail-${name}-${index}.png` }).catch(() => {});
        }
      }
    }
  }
  try { await Promise.all([worker(), worker(), worker(), worker()]); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
