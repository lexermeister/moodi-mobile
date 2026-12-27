// Run against the temporary, offline tests.web_review fixture only.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
assert.match(process.argv[2] ?? '', /^[0-9]+$/, 'Launch via tests.web_review');
const origin = 'http://127.0.0.1:' + process.argv[2];
const guestOnly = process.env.MOODI_REVIEW_DEMO_ONLY === '1';
const auth = 'https://auth.example.invalid';
const id = letter => '00000000-0000-0000-0000-00000000000' + (letter === 'A' ? 1 : 2);
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const invited = 'Sign in with an invitation';
const text = (page, value) => page.getByText(value, { exact: true }).first();
const errors = [];
let current;

async function start(browser, letter, mobile = false) {
  const context = await browser.newContext({
    locale: 'en-US', viewport: mobile ? { width: 375, height: 780 } : { width: 1120, height: 800 },
    serviceWorkers: 'block',
  });
  const page = current = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) {
      if (!letter && url.pathname.includes('privateAuth-')) errors.push('guest loaded Auth');
      if (url.pathname.startsWith('/private-api/') && request.headers().cookie) errors.push('private cookie');
      if (url.pathname.startsWith('/api/') && request.headers().authorization) errors.push('guest bearer');
      return route.continue();
    }
    if (!letter || url.origin !== auth) {
      errors.push('unexpected external call ' + url.origin);
      return route.abort();
    }
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST, OPTIONS' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const body = request.postDataJSON() ?? {};
    if (url.pathname === '/auth/v1/otp') {
      if (body.create_user !== false) errors.push('public signup requested');
      return route.fulfill({ json: {}, headers });
    }
    if (url.pathname === '/auth/v1/verify' && body.type === 'email' && body.token === '123456') {
      return route.fulfill({ headers, json: { access_token: letter, refresh_token: 'fictional',
        token_type: 'bearer', expires_in: 3600, user: { id: id(letter), email: body.email } } });
    }
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ json: {}, headers });
    errors.push('unexpected Auth request ' + url.pathname);
    return route.abort();
  });
  await page.goto(origin + '/moodi');
  if (guestOnly) await button(page, 'Restart demo').or(button(page, /^Demo controls/)).first().waitFor();
  else await button(page, 'Try the demo').waitFor();
  return page;
}

async function restartGuestDemo(page) {
  const menu = button(page, /^Demo controls/);
  const restart = button(page, 'Restart demo');
  await menu.or(restart).first().waitFor();
  if (await menu.isVisible()) {
    const controls = page.getByRole('complementary', { name: 'Demo controls' });
    if (!await controls.isVisible()) await menu.click();
    page.once('dialog', dialog => dialog.accept());
    await controls.getByRole('button', { name: 'Start over', exact: true }).click();
  } else {
    page.once('dialog', dialog => dialog.accept());
    await restart.click();
  }
}

async function signIn(browser, letter, previous) {
  const page = current = previous ?? await start(browser, letter);
  await button(page, invited).click();
  await page.getByLabel('Email address').fill(letter.toLowerCase() + '@example.invalid');
  await button(page, 'Send code').click();
  await page.getByLabel('Email code').fill('123456');
  await button(page, 'Verify code').click();
  if (letter === 'uninvited') {
    await page.getByRole('alert').filter({ hasText: 'invitation' }).waitFor();
    assert.equal(await button(page, 'Restart demo').count(), 0);
    return page;
  }
  await button(page, 'Sign out').waitFor();
  assert.equal(await button(page, 'Restart demo').count(), 0);
  return page;
}

/** The first screen: one clear action, a quiet way in for invited people, and a thread that never holds anyone up. */
async function welcome(browser) {
  const notice = 'For testing only. Please use fictional information.';
  const thread = page => page.locator('svg path').evaluateAll(paths => paths.map(path => {
    const style = getComputedStyle(path);
    return Math.abs(parseFloat(path.getAttribute('stroke-dashoffset') ?? style.strokeDashoffset));
  }));
  const done = offsets => offsets.length === 3 && offsets.every(offset => offset < 0.01);
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    const page = await start(browser);
    await page.setViewportSize({ width, height });
    await page.reload();
    await page.getByRole('heading', { name: 'Remember. Do. Reflect.' }).waitFor();
    assert.equal(await page.getByRole('button').count(), 2);
    assert.equal(await page.getByText(notice).count(), 1);
    for (const name of ['Try the demo', invited]) {
      const box = await button(page, name).boundingBox();
      assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height, name + ' at ' + width);
    }
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), invited);
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Private sign-in' }).waitFor();
    assert.equal(await page.getByLabel('Email address').evaluate(field => field === document.activeElement), true);
    assert.equal(await page.getByText(notice).count(), 1);
    await button(page, 'Back to welcome').click();
    await button(page, 'Try the demo').click();
    await text(page, 'Start with Moodi').waitFor();
    await page.reload();
    await text(page, 'Start with Moodi').waitFor();
    assert.equal(await button(page, 'Try the demo').count(), 0);
    await page.context().close();
  }
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
    const page = current = await context.newPage();
    await page.goto(origin + '/moodi');
    await page.waitForFunction(() => document.querySelectorAll('svg path').length === 3);
    if (reducedMotion === 'reduce') await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(done(await thread(page)), reducedMotion === 'reduce', 'first frames with ' + reducedMotion);
    await page.waitForTimeout(reducedMotion === 'reduce' ? 0 : 2300);
    assert.ok(done(await thread(page)), 'finished with ' + reducedMotion);
    await context.close();
  }
  console.log('PASS welcome at three sizes, keyboard, sign-in and back, guest continuation, reduced motion');
}

async function schedule(page, day, time) {
  await text(page, 'Journey').click();
  await button(page, 'Next session, Set date & time').click();
  await button(page, 'Date: Pick a date').click();
  await button(page, 'Next month').click();
  await page.getByRole('group', { name: 'Calendar' }).getByText(String(day), { exact: true }).click();
  await page.getByLabel('Time', { exact: true }).fill(time);
  await button(page, 'Save').click();
  await button(page, new RegExp('^Next session, .* ' + day + ', .*Prepare for session$')).click();
  await button(page, 'Add something of your own').click();
  await page.getByLabel('Anything you’d like to add?').fill('Fictional note ' + day);
  await button(page, 'Save note').click();
  await text(page, 'Fictional note ' + day).waitFor();
  await button(page, 'Back to Journey').click();
}

async function editMoodSchedule(page) {
  const headers = { Authorization: 'Bearer A' };
  const library = await page.request.get(origin + '/private-api/library', { headers });
  assert.equal(library.status(), 200);
  const [recording] = await library.json();
  const draft = recording.sessionInsights;
  const candidate = draft.result.action_candidates.find(item => item.type === 'record_mood');
  const review = await page.request.put(origin + `/private-api/recordings/${recording.id}/action-candidates/${candidate.id}/review`, {
    headers, data: { draft_id: draft.draft_id, source_version: draft.source_version, disposition: 'activate',
      settings: { what_to_record: ['mood'], exact_task: candidate.exact_task, frequency: candidate.frequency,
        timing: candidate.timing, reference_period: candidate.reference_period, configuration: candidate.configuration,
        duration_kind: 'ongoing', duration_days: null, start_date: null, end_date: null, cadence: 'daily',
        preferred_check_in_time: '20:00', preferred_time_zone: 'Europe/Belgrade' } },
  });
  assert.equal(review.status(), 200, await review.text());
  const action = (await review.json()).action;
  const confirmation = await page.request.put(origin + `/private-api/recordings/${recording.id}/actions/confirmation?include_todos=true`, {
    headers, data: { draft_id: draft.draft_id, source_version: draft.source_version },
  });
  assert.equal(confirmation.status(), 200, await confirmation.text());
  // The action was seeded through the API, outside the client's action cache.
  // Reopen the account as a returning user before exercising the real editor.
  await button(page, 'Sign out').click();
  await button(page, invited).waitFor();
  await signIn(undefined, 'A', page);
  await text(page, 'Me').click();
  const skill = button(page, 'Record mood, Active');
  await skill.waitFor();
  await skill.click();
  await page.waitForURL('**/settings/reminders?*');
  await button(page, 'Record mood').click();
  const checkInTime = page.getByLabel('Scheduled time', { exact: true });
  await checkInTime.waitFor();
  assert.equal(await checkInTime.inputValue(), '20:00');
  await checkInTime.fill('21:30');
  const scheduledDate = page.getByLabel('Scheduled date', { exact: true });
  const monday = new Date((await scheduledDate.inputValue()) + 'T12:00:00Z');
  monday.setUTCDate(monday.getUTCDate() + (8 - monday.getUTCDay()) % 7);
  const startDate = monday.toISOString().slice(0, 10);
  // Leaving only Monday on moves the first date to the next Monday.
  for (const day of ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
    await page.getByRole('checkbox', { name: day, exact: true }).click();
  }
  assert.equal(await scheduledDate.inputValue(), startDate);
  const [updated] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith(`/actions/${action.id}/action-schedule`) &&
      response.request().method() === 'PUT' && response.request().postDataJSON().schedule.time === '21:30'),
    button(page, 'Save schedule').click(),
  ]);
  assert.equal(updated.status(), 200, await updated.text());
  const stored = (await updated.json()).action;
  assert.equal(stored.settings.cadence, 'weekly');
  assert.equal(stored.schedule.date, startDate);
  assert.equal(stored.schedule.repeat, 'weekly');
  assert.deepEqual(stored.schedule.days, ['monday']);
  assert.equal(stored.settings.weekly_weekday, 0);
  assert.equal(stored.settings.preferred_check_in_time, '21:30');
  assert.equal(stored.revision, action.revision + 1);
  await button(page, 'Back to Me').click();
  await skill.waitFor();
  await page.setViewportSize({ width: 375, height: 780 });
  await text(page, 'Moodi').click();
  await page.waitForURL('**/moodi');
  assert.equal(await button(page, 'Edit check-in schedule').count(), 0);
  assert.equal(await button(page, 'Edit schedule').count(), 0);
  await page.getByText('Me', { exact: true }).last().click();
  await page.waitForURL('**/me');
  await skill.click();
  await button(page, 'Record mood').click();
  await checkInTime.waitFor();
  assert.equal(await checkInTime.inputValue(), '21:30');
  await button(page, 'Back to Me').click();
  await page.setViewportSize({ width: 1120, height: 800 });
  console.log('PASS shared mood schedule editor saves and refreshes a private account with reminders unavailable');
}

async function syntheticRecording(page, privateMode) {
  await text(page, 'Start with Moodi').click();
  await button(page, 'Start recording').waitFor();
  assert.equal(await button(page, /Use a sample transcript/).count(), privateMode ? 0 : 1);
  await page.getByRole('checkbox').check();
  await button(page, 'Start recording').click();
  await button(page, 'End recording').waitFor();
  await button(page, 'Minimize Moodi').click();
  const controls = button(page, /Open recording controls, Recording in progress/);
  await controls.waitFor();
  if (!guestOnly) assert.equal(await button(page, privateMode ? 'Sign out' : 'Exit demo').isDisabled(), true);
  await controls.click();
  await button(page, 'Pause recording').click();
  await button(page, 'Resume recording').waitFor();
  await page.keyboard.press('Escape');
  await button(page, /Open recording controls, Recording paused/).click();
  await button(page, 'Resume recording').click();
  await page.getByLabel(/Recorded duration 00:0[1-9]/).waitFor();
  await button(page, 'End recording').click();
  await button(page, 'Review summary draft').waitFor({ timeout: 15000 });
  await button(page, 'Minimize Moodi').click();
  await button(page, 'Open recording update in Moodi').click();
  await button(page, 'Review summary draft').click();
  await page.getByRole('heading', { name: 'Session Summary', exact: true }).waitFor();
  await text(page, 'Drafted').waitFor();
  await button(page, 'Download summary PDF').waitFor();
  assert.equal(await page.getByRole('region', { name: 'Therapist sharing' }).count(), 0);
  await button(page, 'Back to Moodi').click();
  await button(page, 'Minimize Moodi').click();
}

async function run(browser) {
  const demo = await start(browser, null, true);
  assert.equal((await demo.request.get(origin + '/private-api/library')).status(), 401);
  if (!guestOnly) await button(demo, 'Try the demo').click();
  await text(demo, 'Start with Moodi').click();
  await button(demo, 'Start recording').waitFor();
  await button(demo, /Use a sample transcript/).click();
  await button(demo, /Low mood/).click();
  await button(demo, 'Review summary draft').waitFor({ timeout: 15000 });
  await demo.reload();
  await text(demo, 'Review session').waitFor();
  assert.equal((await demo.request.get(origin + '/private-api/library')).status(), 401);
  const otherGuest = await start(browser);
  if (!guestOnly) await button(otherGuest, 'Try the demo').click();
  await text(otherGuest, 'Start with Moodi').waitFor();
  console.log('PASS anonymous denial, no-login demo, sample summary, reload, second guest isolation');

  if (guestOnly) {
    await syntheticRecording(otherGuest, false);
    await restartGuestDemo(demo);
    await text(demo, 'Start with Moodi').waitFor();
    await otherGuest.reload();
    await text(otherGuest, 'Review session').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS original workspace-only export, recording, reset isolation and resume without Auth');
    return;
  }
  await welcome(browser);
  const uninvited = await signIn(browser, 'uninvited');
  await uninvited.context().close();
  const first = await start(browser, 'A');
  await button(first, 'Try the demo').click();
  await text(first, 'Start with Moodi').waitFor();
  await button(first, 'Exit demo').click();
  await signIn(browser, 'A', first);
  // Someone's own account never has a demo clock, however the page got here.
  await text(first, 'Start with Moodi').waitFor();
  assert.equal(await button(first, /^Demo controls/).count(), 0);
  assert.equal(await first.locator('.moodi-demo').count(), 0);
  for (const [method, path] of [['GET', ''], ['POST', '/advance'], ['POST', '/simulate'], ['POST', '/report-link']]) {
    const denied = await first.request.fetch(origin + '/private-api/demo/cycle' + path,
      { method, headers: { Authorization: 'Bearer A', Origin: origin }, ...(method === 'POST' && { data: {} }) });
    assert.equal(denied.status(), 404, method + path);
  }
  console.log('PASS a private account has no demo controls');
  await syntheticRecording(first, true);
  await editMoodSchedule(first);
  await schedule(first, 12, '13:30');
  await button(first, 'Sign out').click();
  await button(first, 'Try the demo').waitFor();
  await button(first, 'Try the demo').click();
  await text(first, 'Start with Moodi').waitFor();
  const second = await signIn(browser, 'B');
  await text(second, 'Start with Moodi').waitFor();
  await schedule(second, 18, '16:00');
  await second.context().close();
  console.log('PASS uninvited denied, A and B save separate dates and notes, guest and account switching');

  current = demo;
  await restartGuestDemo(demo);
  await text(demo, 'Start with Moodi').waitFor();
  for (const [letter, day] of [['A', 12], ['B', 18]]) {
    const returning = await signIn(browser, letter);
    await text(returning, letter === 'A' ? 'Review session' : 'Start with Moodi').waitFor();
    await text(returning, 'Journey').click();
    await button(returning, new RegExp('^Next session, .* ' + day + ', .*Prepare for session$')).click();
    await text(returning, 'Fictional note ' + day).waitFor();
  }
  current = otherGuest;
  await syntheticRecording(otherGuest, false);
  console.log('PASS simulated microphone and summary for guest and private A, A alone sees private session on return');
  assert.deepEqual(errors, []);
  console.log('PASS both users return in fresh browser contexts after guest reset');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try { await run(browser); }
  catch (error) {
    console.error(errors, await current?.locator('body').innerText().catch(() => ''));
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
