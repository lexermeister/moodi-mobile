// Start tests.web_review with MOODI_REVIEW_WAVE=1 and MOODI_REVIEW_SERVE=1, then pass its loopback port.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright');

assert.match(process.argv[2] ?? '', /^\d+$/, 'Launch via tests.web_review');
const origin = `http://127.0.0.1:${process.argv[2]}`;
const journalNote = 'Fictional journal detail for Maya only.';

async function guest(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true,
    hasTouch: true, timezoneId: 'UTC', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  const wavePosts = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.method() === 'POST' && /\/wave\/[0-9a-f-]+$/.test(request.url())) wavePosts.push(request.postDataJSON());
  });
  await context.route('**/*', route => {
    const target = new URL(route.request().url());
    if (target.origin === origin) return route.continue();
    errors.push(`External request to ${target.origin}`);
    return route.abort();
  });
  const workspaceRead = page.waitForResponse(response => response.ok() &&
    new URL(response.url()).pathname.startsWith('/api/') && Boolean(response.request().headers()['x-moodi-workspace']));
  await page.goto(`${origin}/moodi`);
  const ready = await workspaceRead;
  await ready.finished();
  const workspace = ready.request().headers()['x-moodi-workspace'];
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' });
  const suggestions = page.getByRole('group', { name: 'Suggestions' }).getByRole('button');
  async function request(path, data, method = 'PUT') {
    const response = await context.request.fetch(origin + path, {
      method: data ? method : 'GET', data, headers: { 'X-Moodi-Workspace': workspace, Origin: origin },
    });
    assert.ok(response.ok(), `${path}: ${response.status()} ${await response.text()}`);
    return response.json();
  }
  return { context, page, button, suggestions, errors, wavePosts, request,
    seed: payload => request('/__fixture__/seed', { workspace, ...payload }, 'POST') };
}

async function exercise(browser) {
  const app = await guest(browser);
  const { page, button, suggestions, wavePosts, request } = app;
  const { activity, practice } = await app.seed({ actions: ['activity', 'practice', 'todo'] });
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  const activityPath = `/api/actions/${activity}`;
  const practicePath = `/api/actions/${practice}/practice-attempts`;
  const current = await request(`${activityPath}/action-schedule`);
  const { action } = await request(`${activityPath}/action-schedule`, { expected_revision: current.revision,
    schedule: { date: yesterday, time: now.slice(11, 16), time_zone: 'UTC', repeat: 'daily', alert: 'at' } });
  await request(`${activityPath}/activity-attempts/${randomUUID()}`, { status: 'confirmed', relevant_date: yesterday,
    outcome: 'partly_completed', how_it_went: journalNote, expected_revision: 0, action_revision: action.revision,
    selection: { origin: 'agreed', label: action.settings.agreed_activity, source_ids: action.source_ids } });
  await request(`${practicePath}/${randomUUID()}`, { status: 'draft', relevant_date: today,
    current_step: 'outcome', expected_revision: 0, action_revision: 1 });
  const initialActivity = await request(`${activityPath}/activity-attempts`);
  const initialPractice = await request(practicePath);
  await app.seed({ remind: ['session'] }); // Trigger the fixture's real scheduler tick, with no session booked.

  await page.reload();
  await button('Ask Moodi').click();
  const draft = button('Finish my breathing check-in');
  await draft.waitFor();
  assert.deepEqual(await suggestions.evaluateAll(nodes => nodes.map(node => node.ariaLabel)),
    ['Finish my breathing check-in', 'Log my five-minute walk']);
  assert.equal(wavePosts.length, 0);
  await draft.click();
  // It opens where it was left, in the chat, and nothing is written or sent for that.
  await page.getByRole('radio', { name: 'Completed', exact: true }).waitFor();
  await page.getByRole('log', { name: 'Chat with Moodi' }).getByText('How did it go?').waitFor();
  assert.deepEqual(await request(practicePath), initialPractice);
  assert.equal(wavePosts.length, 0);
  await page.reload();
  await button('Ask Moodi').click();
  await draft.waitFor();
  const practiceSchedule = `/api/actions/${practice}/action-schedule`;
  const practiceRevision = (await request(practiceSchedule)).revision;
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  await request(practiceSchedule, { expected_revision: practiceRevision,
    schedule: { date: tomorrow, time_zone: 'UTC', alert: 'off' } });
  await draft.click();
  await page.getByText('That action has changed.').waitFor();
  await draft.waitFor({ state: 'detached' });
  assert.deepEqual(await request(practicePath), initialPractice);
  await button('Minimize Moodi').click();

  const reminder = button(/^Open Activity/);
  await reminder.dblclick();
  const chat = page.getByRole('log', { name: 'Chat with Moodi' });
  await chat.getByText(/Fresh air tends to clear your head\./).waitFor();
  await chat.getByText(/Last time, you logged doing part of it\. Want to log how it went today\?/).waitFor();
  assert.equal(await chat.getByText(journalNote).count(), 0);
  assert.equal(wavePosts.length, 1);
  await button('Finished').click();
  await button('Save').waitFor();
  assert.deepEqual(await request(`${activityPath}/activity-attempts`), initialActivity);
  await button('Don’t save').click();
  await button('Save').waitFor({ state: 'detached' });
  assert.deepEqual(await request(`${activityPath}/activity-attempts`), initialActivity);
  assert.deepEqual(app.errors, []);
  await app.context.close();

  const other = await guest(browser);
  await other.button('Ask Moodi').click();
  await other.button('Record a session').waitFor();
  assert.equal(await other.suggestions.count(), 1);
  assert.deepEqual(await other.request('/api/actions/confirmed'), { actions: [] });
  assert.deepEqual(other.errors, []);
  await other.context.close();
}

async function staleCompletion(browser, kind) {
  const app = await guest(browser);
  const { page, button, request, wavePosts } = app;
  const { [kind]: id } = await app.seed({ actions: [kind] });
  const today = new Date().toISOString().slice(0, 10);
  const path = `/api/actions/${id}`;
  const schedulePath = `${path}/action-schedule`;
  const attemptsPath = `${path}/${kind}-attempts`;
  const beforeSchedule = await request(schedulePath);
  const { action } = await request(schedulePath, { expected_revision: beforeSchedule.revision,
    schedule: { date: today, time_zone: 'UTC', repeat: 'daily', alert: 'off' } });
  const draft = { relevant_date: today, expected_revision: 0, action_revision: action.revision };
  if (kind === 'practice') {
    await request(`${attemptsPath}/${randomUUID()}`, { ...draft, status: 'draft', current_step: 'outcome' });
  }

  await page.reload();
  await button('Ask Moodi').click();
  const suggestion = button({ practice: 'Finish my breathing check-in', activity: 'Log my five-minute walk',
    todo: 'Log “Send the form”' }[kind]);
  await suggestion.waitFor();
  // A separate client write does not invalidate the open tab's local read cache.
  if (kind === 'todo') {
    await request(`${path}/outcome`, { outcome: 'completed', occurrence_date: today,
      relevant_date: today, time_zone: 'UTC', expected_revision: action.revision });
  } else {
    const selection = kind === 'activity' ? { origin: 'agreed', label: action.settings.agreed_activity,
      source_ids: action.source_ids } : undefined;
    await request(`${attemptsPath}/${randomUUID()}`, { ...draft, status: 'confirmed', outcome: 'completed', selection });
  }
  assert.equal((await request(path)).revision, action.revision, 'Completing this occurrence leaves the action revision unchanged');
  const dataPath = kind === 'todo' ? path : attemptsPath;
  const completed = await request(dataPath);
  const writes = [];
  page.on('request', sent => {
    if (sent.method() !== 'GET' && new URL(sent.url()).pathname.startsWith(path)) writes.push(sent.method());
  });

  await suggestion.click();
  const expired = page.getByText('That check-in is no longer available.', { exact: true });
  const wrongScreen = {
    practice: page.getByRole('radio', { name: 'Completed', exact: true }),
    activity: page.getByText('You’ve already logged this activity today.', { exact: true }),
    todo: page.getByRole('radio', { name: 'Completed', exact: true }),
  }[kind];
  const observed = await Promise.race([
    expired.waitFor().then(() => 'expired suggestion'),
    wrongScreen.waitFor().then(() => 'stale opener'),
  ]);
  assert.equal(observed, 'expired suggestion', `Stale ${kind} suggestion should stay in Wave`);
  await suggestion.waitFor({ state: 'detached' });
  assert.equal(wavePosts.length, 0, 'A stale suggestion should send no Wave turn');
  assert.deepEqual(writes, []);
  assert.deepEqual(await request(dataPath), completed);
  assert.deepEqual(app.errors, []);
  await app.context.close();
}

async function staleDay(browser) {
  const app = await guest(browser);
  const { activity } = await app.seed({ actions: ['activity'] });
  await app.page.reload();
  await app.button('Ask Moodi').click();
  const suggestion = app.button('Log my five-minute walk');
  await suggestion.waitFor();
  await app.page.clock.setFixedTime(new Date(Date.now() + 86_400_000));
  await suggestion.click();
  await app.page.getByText('That check-in is no longer available.').waitFor();
  await suggestion.waitFor();
  assert.equal(app.wavePosts.length, 0);
  assert.deepEqual(await app.request(`/api/actions/${activity}/activity-attempts`), { attempts: [] });
  assert.deepEqual(app.errors, []);
  await app.context.close();
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await exercise(browser);
    console.log('PASS Wave continuity: reminder, draft, refusal and workspace isolation');
    for (const kind of ['practice', 'activity', 'todo']) {
      await staleCompletion(browser, kind);
      console.log(`PASS Wave continuity: ${kind} completed while its suggestion was open`);
    }
    await staleDay(browser);
    console.log('PASS Wave continuity: an overnight suggestion cannot open the next occurrence');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
