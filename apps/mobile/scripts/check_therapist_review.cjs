// Run through the loopback-only tests.web_review fixture in moodi-backend.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { theme } = require('../src/ui/theme.ts');

assert.match(process.argv[2] ?? '', /^[0-9]+$/, 'Launch via tests.web_review');
const origin = 'http://127.0.0.1:' + process.argv[2];
const screenshots = process.env.MOODI_REVIEW_SCREENSHOTS;
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const exact = (page, value) => page.getByText(value, { exact: true }).first();
const sessionHeader = page => page.getByRole('heading', { name: 'Session review', exact: true }).locator('../..');
const stage = (page, value) => exact(sessionHeader(page), value);
const errors = [];
let step = 'Open the patient entry';

async function openContext(browser, reviewer = false) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    ...(reviewer ? {} : { permissions: ['clipboard-read', 'clipboard-write'] }),
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (reviewer && url.pathname.startsWith('/therapist-review')) {
      const headers = await route.request().allHeaders();
      assert.equal(headers.cookie, undefined);
      assert.equal(url.search, '');
      assert.equal(url.hash, '');
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    // Expected fixture 404/503 responses are asserted directly below.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) errors.push(message.text());
  });
  return page;
}

async function snapshot(target, name, options = {}) {
  if (screenshots) await target.screenshot({
    path: path.join(screenshots, name), animations: 'disabled', ...options,
  });
}

async function snapshotWidths(page, name, area) {
  const original = page.viewportSize();
  for (const width of [320, 400, 768, 1120]) {
    await page.setViewportSize({ width, height: 900 });
    await assertNoOverflow(area);
    await area.evaluate(node => {
      // Return an in-app scrolling detail to its top before documenting the header.
      const scroller = node.parentElement.parentElement;
      if (node.querySelector('[role="heading"]')) scroller.scrollTop = 0;
    });
    await snapshot(page, `${name}-${width}.png`);
  }
  await page.setViewportSize(original);
}

async function readLink(page) {
  await button(page, 'Copy review link').click();
  await exact(page, 'Review link copied.').waitFor();
  const url = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, '/therapist-review');
  assert.ok(/^#[A-Za-z0-9_-]{43}$/.test(url.hash), 'review link has a valid fragment');
  return url.href;
}

async function confirmLinkChange(page, trigger, accept = true) {
  page.once('dialog', dialog => accept ? dialog.accept() : dialog.dismiss());
  await trigger.click();
}

const color = hex => 'rgb(' + hex.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ') + ')';

async function assertTypography(locator, role) {
  await locator.waitFor();
  const typography = await locator.evaluate(node => {
    const { fontSize, lineHeight, fontWeight } = getComputedStyle(node);
    return { fontSize: parseFloat(fontSize), lineHeight: parseFloat(lineHeight), fontWeight };
  });
  const expected = theme.type[role];
  assert.equal(typography.fontSize, expected.fontSize, role + ' size');
  assert.equal(typography.lineHeight, expected.lineHeight, role + ' line height');
  if (expected.fontWeight) assert.equal(typography.fontWeight, expected.fontWeight, role + ' weight');
}

async function assertControl(control, variant, reactNative = false) {
  await control.waitFor();
  await assertTypography(reactNative ? control.locator(':scope > div').first() : control, 'label');
  const actual = await control.evaluate((node, native) => ({
    height: node.getBoundingClientRect().height,
    radius: getComputedStyle(node).borderTopLeftRadius,
    fill: getComputedStyle(node).backgroundColor,
    ink: getComputedStyle(native ? node.firstElementChild : node).color,
  }), reactNative);
  const { colors } = theme;
  const [fill, ink] = {
    primary: [color(colors.lavender), color(colors.ink)],
    secondary: [color(colors.soft), color(colors.accent)],
    tertiary: ['rgba(0, 0, 0, 0)', color(colors.accent)],
    destructive: ['rgba(0, 0, 0, 0)', color(colors.error)],
  }[variant];
  assert.ok(actual.height >= (reactNative ? theme.control.target : theme.control.button), variant + ' hit area');
  assert.equal(actual.radius, theme.radius.button + 'px');
  assert.equal(actual.fill, fill, variant + ' fill');
  assert.equal(actual.ink, ink, variant + ' label color');
}

async function assertReviewerDesign(page, patientView, decision) {
  const cssRoles = {
    ...Object.fromEntries([
      'background', 'surface', 'ink', 'muted', 'line', 'accent', 'lavender', 'soft',
      'selected', 'success', 'successSurface', 'error', 'errorSurface', 'scrim',
    ].map(role => [role.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), theme.colors[role]])),
    ...Object.fromEntries(Object.entries(theme.spacing).map(([role, value]) => ['space-' + role, value + 'px'])),
    ...Object.fromEntries(['small', 'card', 'button', 'sheet'].map(role => ['radius-' + role, theme.radius[role] + 'px'])),
    'control-button': theme.control.button + 'px',
  };
  const actual = await page.evaluate(roles => {
    const css = getComputedStyle(document.documentElement);
    return Object.fromEntries(roles.map(role => [role, css.getPropertyValue('--' + role).trim()]));
  }, Object.keys(cssRoles));
  for (const [role, value] of Object.entries(cssRoles)) assert.equal(actual[role].toLowerCase(), value.toLowerCase(), role);
  await assertTypography(page.getByRole('heading', { name: 'Therapist review', level: 1 }), 'page');
  await assertTypography(patientView.getByRole('heading', { name: 'Patient’s confirmed view', level: 2 }), 'section');
  await assertTypography(patientView.getByRole('heading', { name: 'Session summary', level: 3 }), 'section');
  await assertTypography(patientView.locator('h4').first(), 'card');
  await assertTypography(patientView.locator('#summary li').first(), 'body');
  await assertTypography(patientView.locator('dt').first(), 'caption');
  await assertTypography(decision.locator('p'), 'secondary');
  await assertControl(button(decision, 'Approve'), 'primary');
  await assertControl(button(decision, 'Reject'), 'secondary');
  await button(decision, 'Approve').hover();
  await page.mouse.down();
  assert.equal(await button(decision, 'Approve').evaluate(node => getComputedStyle(node).backgroundColor),
    color(theme.colors.selected));
  await page.mouse.move(0, 0);
  await page.mouse.up();
}

async function assertNoOverflow(area) {
  await area.waitFor();
  const actual = await area.evaluate(node => ({
    root: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    area: node.scrollWidth - node.clientWidth,
  }));
  assert.ok(actual.root <= 1 && actual.area <= 1, 'horizontal overflow: ' + JSON.stringify(actual));
}

async function assertReachable(control) {
  await control.scrollIntoViewIfNeeded();
  assert.ok(await control.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return node.contains(hit);
  }), 'last control is in view and can be reached');
}

async function assertFocus(control) {
  assert.ok(await control.evaluate(node => {
    const css = getComputedStyle(node);
    return document.activeElement === node && node.matches(':focus-visible') &&
      css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) > 0;
  }), 'keyboard focus is visible');
}

async function decide(page, decision, { enlarged = false } = {}) {
  const trigger = button(page, decision);
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  const title = dialog.getByRole('heading', { name: decision + ' this summary and action plan?' });
  await title.waitFor();
  const cancel = button(dialog, 'Cancel');
  const confirm = button(dialog, 'Confirm ' + decision.toLowerCase());
  await assertTypography(title, 'detail');
  await assertControl(cancel, 'tertiary');
  await assertControl(confirm, 'primary');
  await assertFocus(cancel);
  if (enlarged) {
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await assertNoOverflow(dialog);
    await confirm.scrollIntoViewIfNeeded();
    assert.ok(await confirm.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth;
    }), 'enlarged confirmation stays reachable');
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  }
  await page.keyboard.press('Tab');
  await assertFocus(confirm);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await assertFocus(trigger);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const status = page.getByRole('status');
  await status.getByText(
    decision === 'Approve' ? 'Approved · Decision saved' : 'Rejected · Decision saved'
  ).waitFor();
  assert.equal(await status.evaluate(node => getComputedStyle(node).color),
    color(decision === 'Approve' ? theme.colors.success : theme.colors.error));
  assert.equal(await button(page, 'Approve').count(), 0);
}

async function assertUnavailable(page) {
  const status = page.getByRole('status');
  await status.getByText('This review link is no longer available.', { exact: false }).waitFor();
  assert.equal(await status.evaluate(node => getComputedStyle(node).color), color(theme.colors.error));
  assert.equal(await page.getByRole('region', { name: 'Patient’s confirmed view' }).count(), 0);
}

async function addPastSessions(page) {
  await page.evaluate(async () => {
    const { name } = (await indexedDB.databases()).find(database => database.name.startsWith('moodi-recordings.'));
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = database.transaction('recordings', 'readwrite');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        const store = tx.objectStore('recordings');
        const request = store.getAll();
        request.onsuccess = () => {
          const [{ metadata: source }] = request.result;
          const id = crypto.randomUUID();
          store.add({ metadata: {
            ...source, id, fileName: id + '.wav', sizeBytes: 1,
            demoCase: undefined, backendRecordingId: id, createdAt: '2025-10-15T12:00:00Z', sessionDate: '2025-10-15',
            sessionInsights: { ...source.sessionInsights, result: { ...source.sessionInsights.result, action_candidates: [] } },
            sessionInsightsReview: { ...source.sessionInsightsReview, recording_id: id },
          }, audio: new Blob([new Uint8Array([0])], { type: 'audio/wav' }) });
          const oldId = crypto.randomUUID();
          store.add({ metadata: {
            id: oldId, fileName: oldId + '.wav', createdAt: '2025-10-01T12:00:00Z',
            sizeBytes: 1, durationMs: 1000,
          }, audio: new Blob([new Uint8Array([0])], { type: 'audio/wav' }) });
        };
      });
    } finally {
      database.close();
    }
  });
}

async function checkSchedule(page) {
  const add = button(page, 'Add to my actions');
  const row = name => button(page, name);
  const day = name => page.getByRole('checkbox', { name, exact: true });
  assert.match(await row('Time').textContent(), /7:15\sPM/);
  assert.doesNotMatch(await row('Date').textContent(), /Required|Optional/);
  await snapshot(page, 'schedule-suggested.png');

  // The walk was agreed for an evening, so it cannot be added without its time.
  await row('Time').click();
  assert.equal(await button(page, 'Clear scheduled time').count(), 0);
  const time = page.getByLabel('Scheduled time', { exact: true });
  await time.fill('');
  assert.match(await row('Time').textContent(), /Required/);
  assert.equal(await add.isDisabled(), true);
  await snapshot(page, 'schedule-time-required.png');
  await time.fill('19:15');
  assert.equal(await add.isDisabled(), false);
  await row('Time').click();

  const repeat = page.getByRole('switch', { name: 'Repeat', exact: true });
  assert.equal(await page.getByRole('checkbox').count(), 0);
  assert.equal(await button(page, 'Every few days').count(), 0);
  await repeat.click();
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 7);
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const first = await row('Date').textContent();
  const start = names.findIndex(name => first.includes(name.slice(0, 3)));
  for (const offset of [1, 3, 5, 6]) await day(names[(start + offset) % 7]).click();
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 3);
  assert.equal(await row('Date').textContent(), first);
  await snapshotWidths(page, 'schedule-days', page.getByRole('group', { name: 'Repeat on' }).locator('../..'));
  await button(page, 'Every few days').click();
  assert.equal(await page.getByRole('checkbox').count(), 0);
  assert.equal(await button(page, 'Fewer days').isDisabled(), true);
  await button(page, 'More days').click();
  await exact(page, 'Every 3 days').waitFor();
  await snapshot(page, 'schedule-every-few-days.png');
  await repeat.click();
  assert.equal(await button(page, 'Every few days').count(), 0);
}

async function checkShortLink(browser, patient) {
  const reviewer = await openContext(browser, true);
  const share = button(patient, 'Share with therapist');
  const create = button(patient, 'Create review link');
  const close = button(patient, 'Close review link');
  await share.click();
  await create.click();
  await stage(patient, 'Awaiting review').waitFor();
  const expiring = await readLink(patient);
  await close.click();
  await reviewer.goto(expiring);
  await exact(reviewer, 'Pending review').waitFor();
  await stage(patient, 'Review link expired').waitFor({ timeout: 16_000 });
  await reviewer.reload();
  await assertUnavailable(reviewer);
  await snapshotWidths(patient, 'expired', sessionHeader(patient));

  await share.click();
  await create.click();
  await stage(patient, 'Awaiting review').waitFor();
  const revoked = await readLink(patient);
  await button(patient, 'Link options').click();
  await confirmLinkChange(patient, button(patient, 'Revoke link'));
  await stage(patient, 'Review link revoked').waitFor();
  await close.click();
  await reviewer.goto(revoked);
  await assertUnavailable(reviewer);
  await snapshotWidths(patient, 'revoked', sessionHeader(patient));
  await patient.goto(origin + '/journey');
  await button(patient, /^Last session, .*Review link revoked, 2 commitments$/).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS real short-lived link expiry and pending-link revocation');
}

async function checkHomeCount(browser) {
  step = 'Count only the actions still waiting for review on Home';
  const page = await openContext(browser);
  const home = left => button(page, 'Review session. ' + left);
  const decide = async (name, decision) => {
    await button(page, /^Review session\. /).click();
    await button(page, name).click();
    await button(page, decision).click();
    await button(page, name).waitFor({ state: 'detached' });
    await button(page, 'Back to Today').click();
  };
  await page.goto(origin + '/moodi');
  await button(page, 'Try the demo').click();
  await exact(page, 'Start with Moodi').click();
  await button(page, /Use a sample transcript/).click();
  await button(page, /Low mood/).click();
  await button(page, 'Review summary draft').waitFor();
  await page.goto(origin + '/moodi');
  await home('Summary and 3 actions to review').waitFor();
  await decide('Review Take a five-minute walk', 'Add to my actions');
  await home('Summary and 2 actions to review').waitFor();
  await snapshot(page, 'home-one-added.png');
  await decide('Review Note one work request', 'Skip action');
  await home('Summary and 1 action to review').waitFor();

  // When the decisions can't be loaded, Home gives no number rather than a wrong one.
  const decisions = '**/action-candidates/*/resolution';
  await page.route(decisions, route => route.fulfill({ status: 503, json: { detail: 'Temporary fixture failure.' } }));
  await page.reload();
  await home('Summary and actions to review').waitFor();
  await page.unroute(decisions);
  await page.reload();
  await home('Summary and 1 action to review').waitFor();

  await decide('Review Record mood', 'Skip action');
  await home('Summary to review').waitFor();
  await snapshot(page, 'home-all-decided.png');
  await page.context().close();
  assert.deepEqual(errors, []);
  console.log('PASS Home counts only the actions still waiting for review');
}

async function run(browser) {
  const patient = await openContext(browser);
  await patient.addInitScript(() => {
    const nativeShare = sessionStorage.getItem('test-native-share') === '1';
    window.reviewShares = [];
    const copy = navigator.clipboard.writeText.bind(navigator.clipboard);
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: value => window.denyCopy ? Promise.reject(new Error('Clipboard unavailable')) : copy(value),
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: nativeShare ? async data => {
        window.reviewShares.push(data);
        if (window.reviewShares.length === 1) throw new DOMException('Gesture expired', 'NotAllowedError');
        if (window.reviewShares.length === 3) throw new DOMException('Share canceled', 'AbortError');
      } : undefined,
    });
  });
  await patient.goto(origin + '/moodi');
  await button(patient, 'Try the demo').click();
  await exact(patient, 'Start with Moodi').click();
  await button(patient, /Use a sample transcript/).click();
  step = 'Check actual generation, reduced motion and retry';
  let releaseGeneration;
  const pausedGeneration = new Promise(resolve => { releaseGeneration = resolve; });
  const failFirstGeneration = async route => {
    if (route.request().method() !== 'POST') return route.continue();
    await pausedGeneration;
    return route.fulfill({ status: 503, json: { detail: 'Temporary fixture failure.' } });
  };
  const insightsUrl = '**/api/recordings/*/insights?*';
  await patient.route(insightsUrl, failFirstGeneration);
  await button(patient, /Low mood/).click();
  const progress = patient.getByTestId('summary-activity');
  await exact(patient, 'Reading the conversation…').waitFor();
  assert.equal(await exact(patient, 'Preparing the transcript…').count(), 0, 'Sample transcript is already available');
  assert.equal(await patient.getByRole('status').filter({ hasText: 'Preparing your session summary…' }).count(), 1);
  const wave = patient.getByTestId('summary-wave');
  const waveMoved = () => [...document.querySelectorAll('[data-testid="summary-wave"] > div')].some(dot =>
    new DOMMatrixReadOnly(getComputedStyle(dot).transform).m42 !== 0);
  await patient.waitForFunction(waveMoved);
  await exact(patient, 'Finding the key moments…').waitFor();
  assert.equal(await button(patient, 'New session').count(), 0);
  await snapshot(patient, 'generating-390.png');
  await patient.emulateMedia({ reducedMotion: 'reduce' });
  await patient.waitForFunction(() => [...document.querySelectorAll('[data-testid="summary-wave"] > div')].every(dot =>
    new DOMMatrixReadOnly(getComputedStyle(dot).transform).m42 === 0));
  await exact(patient, 'Drafting the summary…').waitFor();
  await exact(patient, 'Identifying agreed actions…').waitFor();
  await snapshotWidths(patient, 'generating', progress.locator('..'));
  assert.equal(await wave.count(), 1);
  releaseGeneration();
  await button(patient, 'Retry processing').waitFor();
  await progress.waitFor({ state: 'detached' });
  await wave.waitFor({ state: 'detached' });
  await patient.unroute(insightsUrl, failFirstGeneration);
  await button(patient, 'Retry processing').click();
  await button(patient, 'Review summary draft').waitFor();
  assert.equal(await progress.count(), 0);
  await button(patient, 'Review summary draft').click();

  step = 'Complete both patient reviews';
  await stage(patient, 'Summary draft').waitFor();
  assert.equal(await exact(patient, 'Fictional demo · no audio').count(), 0);
  await button(patient, 'Mark summary reviewed').click();
  await stage(patient, 'Actions pending').waitFor();
  await exact(patient, 'Reviewed · Revision 1').waitFor();
  assert.equal(await button(patient, 'Share with therapist').count(), 0);
  for (const [index, name] of ['Review Take a five-minute walk', 'Review Note one work request'].entries()) {
    await button(patient, name).click();
    await button(patient, 'Add to my actions').waitFor();
    assert.equal(await patient.getByText(/second evening after|agreed (timing|frequency)/i).count(), index ? 0 : 1);
    if (!index) await checkSchedule(patient);
    else {
      // The note was agreed for a day only, so its time is optional.
      assert.match(await button(patient, 'Time').textContent(), /Optional/);
      await button(patient, 'Time').click();
      await patient.getByLabel('Scheduled time', { exact: true }).fill('18:00');
    }
    await button(patient, 'Add to my actions').click();
    await exact(patient, `${2 - index} pending`).waitFor();
    await stage(patient, 'Actions pending').waitFor();
    assert.equal(await button(patient, 'Share with therapist').count(), 0);
    // The list shows the approved schedule, not the suggestion.
    await patient.getByText(index ? /^\w{3}, \w{3} \d+ · 6:00\sPM$/ : /^\w{3}, \w{3} \d+ · 7:15\sPM$/).waitFor();
  }
  await button(patient, 'Review Record mood').click();
  await button(patient, 'Skip action').click();

  if (process.env.MOODI_REVIEW_SHORT_LINK === '1') {
    step = 'Check actual expiry and pending-link revocation';
    await checkShortLink(browser, patient);
    return;
  }

  step = 'Share the reviewed version';
  const patientPanel = patient.getByRole('region', { name: 'Therapist sharing' });
  const share = button(patient, 'Share with therapist');
  const done = button(patient, 'Done');
  const options = button(patientPanel, 'Link options');
  const refresh = button(patient, 'Refresh review status');
  const copy = button(patientPanel, 'Copy review link');
  const revoke = button(patientPanel, 'Revoke link');
  const replace = button(patientPanel, 'Replace review link');
  const close = button(patient, 'Close review link');
  await stage(patient, 'Actions ready').waitFor();
  await assertControl(share, 'secondary', true);
  await assertControl(done, 'primary', true);
  assert.ok(await share.evaluate(node =>
    node.parentElement.parentElement.contains(document.querySelector('[aria-label="Done"]'))), 'sharing sits beside Done');
  assert.equal(await refresh.count(), 0);
  await snapshotWidths(patient, 'ready', sessionHeader(patient));
  await share.focus();
  await patient.keyboard.press('Enter');
  await button(patientPanel, 'Create review link').click();
  await stage(patient, 'Awaiting review').waitFor();
  const firstLink = await readLink(patient);
  assert.equal(await patient.getByLabel('Fictional review link').count(), 0);
  assert.equal(await button(patientPanel, 'Share review link').count(), 0);
  await assertControl(copy, 'primary', true);
  await assertTypography(patientPanel.getByText(/^Expires /), 'caption');
  assert.equal(await options.getAttribute('aria-expanded'), 'false');
  await copy.focus();
  await patient.keyboard.press('Tab');
  await assertFocus(options);
  await patient.keyboard.press('Enter');
  await assertControl(replace, 'tertiary', true);
  await assertControl(revoke, 'destructive', true);
  await snapshotWidths(patient, 'link-options', patientPanel);
  await confirmLinkChange(patient, replace, false);
  assert.ok(await readLink(patient) === firstLink, 'cancel preserves the existing link');
  await options.click();
  await patient.evaluate(() => { window.denyCopy = true; });
  await copy.click();
  const fallback = patient.getByLabel('Fictional review link', { exact: true });
  await fallback.waitFor();
  assert.ok(await fallback.textContent() === firstLink, 'manual copy reveals only the current link');
  await assertNoOverflow(patientPanel);
  await patient.evaluate(() => { window.denyCopy = false; });
  await patient.keyboard.press('Escape');
  await patientPanel.waitFor({ state: 'hidden' });
  await button(patient, 'Review link').click();
  assert.equal(await fallback.count(), 0);
  await snapshotWidths(patient, 'pending', patientPanel);
  await patient.setViewportSize({ width: 640, height: 1000 });
  await patient.evaluate(() => { document.body.style.zoom = '2'; });
  await assertNoOverflow(patientPanel);
  await assertReachable(close);
  await patient.evaluate(() => { document.body.style.zoom = ''; });
  await patient.setViewportSize({ width: 400, height: 844 });
  await close.click();
  const patientUrl = patient.url();
  await patient.reload();
  await stage(patient, 'Awaiting review').waitFor();
  await button(patient, 'Review link').click();
  await patientPanel.getByText(/The existing link still works/).waitFor();
  assert.equal(await copy.count(), 0);
  await close.click();

  step = 'Open and reject in a separate browser context';
  const reviewer = await openContext(browser, true);
  await reviewer.emulateMedia({ reducedMotion: 'no-preference' });
  await reviewer.goto(firstLink);
  await reviewer.getByText('Pending review', { exact: true }).waitFor();
  const notice = exact(reviewer, 'Fictional demo · Patient’s view · Reviewer unverified');
  await assertTypography(notice, 'secondary');
  assert.equal(await reviewer.getByText(/fictional demo|reviewer unverified/i).count(), 1);
  const patientView = reviewer.getByRole('region', { name: 'Patient’s confirmed view' });
  await patientView.getByRole('heading', { name: 'Session summary', exact: true }).waitFor();
  await patientView.getByRole('heading', { name: 'Action plan', exact: true }).waitFor();
  const decision = reviewer.getByRole('region', { name: 'Therapist decision' });
  await decision.getByText('Does this match the session and agreed next steps?', { exact: true }).waitFor();
  assert.equal(await button(patientView, 'Approve').count(), 0);
  assert.equal(await button(patientView, 'Reject').count(), 0);
  const animationName = () => patientView.evaluate(panel => getComputedStyle(panel).animationName);
  assert.equal(await animationName(), 'reveal-patient-view');
  await reviewer.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await animationName(), 'none');
  assert.deepEqual(await patientView.locator('#summary li').allTextContents(), [
    'Wearing shoes made it easier to go downstairs.',
    'You want to find out whether you can start before you feel ready.',
  ]);
  assert.deepEqual(await patientView.locator('#plan article > p').allTextContents(), [
    'Walk for five minutes on the second evening after the session. Count the lobby as a shorter attempt.',
    'Privately note one work request you agreed to before checking whether it was urgent.',
  ]);
  await reviewer.getByText('19:15 (Asia/Dubai)', { exact: true }).waitFor();
  assert.equal(await reviewer.getByText(/7:15 p\.m\. Dubai time|agreed (timing|frequency)/i).count(), 0);
  assert.equal(await reviewer.locator('input, textarea, [contenteditable=true]').count(), 0);
  assert.equal((await reviewer.context().cookies()).length, 0);
  assert.equal((await reviewer.request.get(origin + '/api/actions')).status(), 401);
  step = 'Check therapist typography, controls, and responsive layout';
  await assertReviewerDesign(reviewer, patientView, decision);
  for (const width of [320, 400, 768, 1120]) {
    await reviewer.setViewportSize({ width, height: 900 });
    await assertNoOverflow(patientView);
    await assertNoOverflow(decision);
    await assertReachable(button(decision, 'Reject'));
    if (width === 400) {
      await reviewer.setViewportSize({ width, height: 1080 });
      await reviewer.evaluate(() => window.scrollTo(0, 0));
      await snapshot(reviewer.locator('main'), 'therapist-review-mobile.png');
    }
    if (width === 1120) await snapshot(reviewer, 'therapist-review-desktop.png');
  }
  await reviewer.setViewportSize({ width: 320, height: 844 });
  await reviewer.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  assert.equal(await patientView.locator('li').first().evaluate(node => getComputedStyle(node).fontSize), '32px');
  await assertNoOverflow(patientView);
  await assertNoOverflow(decision);
  await reviewer.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await decide(reviewer, 'Reject', { enlarged: true });
  await patient.bringToFront();
  await stage(patient, 'Therapist rejected').waitFor();
  assert.equal(await share.count(), 0);
  await snapshotWidths(patient, 'rejected', sessionHeader(patient));
  await patient.goto(origin + '/journey');
  await button(patient, /^Last session, .*Therapist rejected, 2 commitments$/).waitFor();
  await patient.goto(patientUrl);
  await patient.evaluate(() => sessionStorage.setItem('test-native-share', '1'));
  await patient.reload();
  await stage(patient, 'Therapist rejected').waitFor();

  step = 'Revise on the patient side and invalidate the first link';
  await button(patient, 'Edit summary').click();
  await button(patient, /^Remove /).first().click();
  await button(patient, 'Save changes').click();
  await stage(patient, 'Summary draft').waitFor();
  assert.equal(await stage(patient, 'Therapist rejected').count(), 0);
  await button(patient, 'Mark summary reviewed').click();
  await stage(patient, 'New review needed').waitFor();
  await snapshotWidths(patient, 'revised', sessionHeader(patient));
  await patient.goto(origin + '/journey');
  await button(patient, /^Last session, .*New review needed, 2 commitments$/).waitFor();
  await patient.goto(patientUrl);
  await reviewer.reload();
  await assertUnavailable(reviewer);

  step = 'Open the device share sheet and retry when activation expires';
  await share.click();
  await button(patientPanel, 'Create review link').click();
  await exact(patient, 'Tap Share review link again or copy the link.').waitFor();
  const revisedLink = await readLink(patient);
  assert.ok(revisedLink !== firstLink, 'revision uses a fresh link');
  assert.ok(await patient.evaluate(url => {
    const [share] = window.reviewShares;
    return window.reviewShares.length === 1 && share.url === url &&
      share.title === 'Moodi' && share.text === 'Review the fictional session summary and action plan in Moodi.';
  }, revisedLink));
  await assertControl(button(patientPanel, 'Share review link'), 'primary', true);
  await assertControl(copy, 'secondary', true);
  await button(patientPanel, 'Share review link').click();
  await patient.waitForFunction(url => window.reviewShares.length === 2 && window.reviewShares[1].url === url,
    revisedLink);

  step = 'Replace a link, cancel sharing, then approve the revised snapshot';
  await options.click();
  await confirmLinkChange(patient, replace);
  await patient.waitForFunction(() => window.reviewShares.length === 3);
  assert.equal(await exact(patient, 'Tap Share review link again or copy the link.').count(), 0);
  const finalLink = await readLink(patient);
  assert.ok(finalLink !== revisedLink, 'replacement uses a fresh link');
  assert.ok(await patient.evaluate(url => window.reviewShares[2].url === url, finalLink));
  await close.click();
  await reviewer.goto(revisedLink);
  await assertUnavailable(reviewer);
  await reviewer.goto(finalLink);
  await reviewer.getByText('You want to find out whether you can start before you feel ready.').waitFor();
  assert.equal(await reviewer.getByText('Wearing shoes made it easier to go downstairs.').count(), 0);
  await decide(reviewer, 'Approve');
  // Polling should find the cross-context decision without a refresh button or navigation.
  await stage(patient, 'Therapist approved').waitFor();
  assert.equal(await share.count(), 0);
  assert.equal(await button(patient, 'Review link').count(), 0);
  assert.equal(await stage(patient, 'Therapist approved').evaluate(node => getComputedStyle(node).color),
    color(theme.colors.success));
  await snapshotWidths(patient, 'approved', sessionHeader(patient));
  await patient.goto(patientUrl);
  await stage(patient, 'Therapist approved').waitFor();

  step = 'Revoke a completed link and preserve the saved decision';
  assert.equal(await button(patient, 'Session options').count(), 0);
  await button(patient, 'Manage review link').click();
  await options.click();
  await confirmLinkChange(patient, revoke);
  await revoke.waitFor({ state: 'hidden' });
  await close.click();
  await reviewer.reload();
  await assertUnavailable(reviewer);
  await patient.reload();
  await stage(patient, 'Therapist approved').waitFor();

  step = 'Retry after a patient status request fails';
  await patient.route('**/api/recordings/*/therapist-review', route => route.fulfill({ status: 503 }), { times: 1 });
  await patient.evaluate(() => window.dispatchEvent(new Event('focus')));
  await patient.getByRole('alert').filter({ hasText: 'Couldn’t check the fictional review.' }).waitFor();
  assert.equal(await stage(patient, 'Therapist approved').isVisible(), false);
  await refresh.click();
  await stage(patient, 'Therapist approved').waitFor();

  step = 'Show Journey statuses and active counts with a bounded review request';
  await addPastSessions(patient);
  const reviewPaths = new Set();
  patient.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (/^\/api\/recordings\/.*\/therapist-review$/.test(pathname)) reviewPaths.add(pathname);
    if (pathname === '/api/actions') assert.equal(new URL(request.url()).searchParams.has('recording_id'), false);
  });
  await patient.goto(origin + '/journey');
  const last = button(patient, /^Last session, .*Therapist approved, 2 commitments$/);
  await last.waitFor();
  await button(patient, /^Past session, .*Actions ready$/).waitFor();
  await button(patient, /^Past session, .*Saved$/).waitFor();
  assert.equal(reviewPaths.size, 1);
  for (const width of [320, 400, 768, 1120]) {
    await patient.setViewportSize({ width, height: 960 });
    await assertNoOverflow(last);
    await snapshot(patient, `journey-${width}.png`);
  }
  assert.equal(await last.getByText('Therapist approved', { exact: true }).evaluate(node => getComputedStyle(node).color),
    color(theme.colors.success));
  await last.click();
  await stage(patient, 'Therapist approved').waitFor();
  await button(patient, 'Timeline').click();
  await last.waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS /moodi and Journey statuses, compact sharing, exact snapshot, 320/400/768/1120 layouts, zoom, reduced motion, keyboard decisions, revision, revocation and device-share fallback');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    if (process.env.MOODI_REVIEW_SHORT_LINK !== '1') await checkHomeCount(browser);
    await run(browser);
  } catch (error) {
    console.error('Failed while attempting to: ' + step);
    throw error;
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
