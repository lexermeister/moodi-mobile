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
const errors = [];
let step = 'Open the patient entry';

async function openContext(browser, reviewer = false) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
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
  return page;
}

async function snapshot(target, name, options = {}) {
  if (screenshots) await target.screenshot({
    path: path.join(screenshots, name), animations: 'disabled', ...options,
  });
}

async function readLink(page, previous) {
  const field = page.getByLabel('Fictional review link', { exact: true });
  const link = previous ? field.filter({ hasNotText: previous }) : field;
  await link.waitFor();
  const url = new URL(await link.textContent());
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, '/therapist-review');
  assert.match(url.hash, /^#[A-Za-z0-9_-]{43}$/);
  return url.href;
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
  assert.ok(actual.height >= theme.control.button, variant + ' hit area');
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
    decision === 'Approve' ? 'Approved · fictional decision saved' : 'Rejected · fictional decision saved'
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

async function run(browser) {
  const patient = await openContext(browser);
  await patient.addInitScript(() => {
    const nativeShare = sessionStorage.getItem('test-native-share') === '1';
    window.reviewShares = [];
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
  await button(patient, /Low mood/).click();
  await button(patient, 'Review summary draft').click();

  step = 'Complete both patient reviews';
  await button(patient, 'Mark summary reviewed').click();
  await exact(patient, 'Summary reviewed').waitFor();
  assert.equal(await button(patient, 'Share with therapist').count(), 0);
  for (const name of ['Review Take a five-minute walk', 'Review Note one work request']) {
    await button(patient, name).click();
    await button(patient, 'Add to my actions').click();
  }
  await button(patient, 'Review Record mood').click();
  await button(patient, 'Skip action').click();

  step = 'Share the reviewed version';
  const patientPanel = patient.getByRole('region', { name: 'Therapist review' });
  const share = button(patientPanel, 'Share with therapist');
  await assertTypography(patientPanel.getByRole('heading', { name: 'Therapist review', level: 2 }), 'section');
  await assertTypography(exact(patientPanel, 'Fictional demo only · No verified therapist'), 'secondary');
  await assertControl(share, 'primary', true);
  await share.click();
  await exact(patient, 'Pending').waitFor();
  assert.equal(await button(patient, /Download.*PDF/).count(), 0);
  const firstLink = await readLink(patient);
  const copy = button(patientPanel, 'Copy review link');
  const revoke = button(patientPanel, 'Revoke link');
  assert.equal(await button(patientPanel, 'Share review link').count(), 0);
  await assertControl(copy, 'primary', true);
  await assertControl(button(patientPanel, 'Replace review link'), 'secondary', true);
  await assertControl(revoke, 'destructive', true);
  await assertControl(button(patientPanel, 'Refresh review status'), 'tertiary', true);
  await assertTypography(patientPanel.getByText(/^Link expires /), 'caption');
  await copy.focus();
  await patient.keyboard.press('Tab');
  await assertFocus(revoke);

  for (const width of [320, 400, 1120]) {
    await patient.setViewportSize({ width, height: 844 });
    await assertNoOverflow(patientPanel);
    await assertNoOverflow(patientPanel.getByLabel('Fictional review link'));
    if (width !== 320) await snapshot(patientPanel.locator('..'),
      width === 400 ? 'patient-share-mobile.png' : 'patient-share-desktop.png',
      { mask: [patientPanel.getByLabel('Fictional review link')], maskColor: theme.colors.soft }
    );
  }
  await patient.setViewportSize({ width: 640, height: 1000 });
  await patient.evaluate(() => { document.body.style.zoom = '2'; });
  await assertNoOverflow(patientPanel);
  const refresh = button(patientPanel, 'Refresh review status');
  assert.ok(await refresh.evaluate(node => node.getBoundingClientRect().height) >= 2 * theme.control.button);
  await assertReachable(refresh);
  await patient.evaluate(() => { document.body.style.zoom = ''; });
  await patient.setViewportSize({ width: 400, height: 844 });
  const patientUrl = patient.url();

  step = 'Open and reject in a separate browser context';
  const reviewer = await openContext(browser, true);
  await reviewer.emulateMedia({ reducedMotion: 'no-preference' });
  await reviewer.goto(firstLink);
  await reviewer.getByText('Pending review', { exact: true }).waitFor();
  await reviewer.getByText('Fictional demo review. No therapist identity is verified.', { exact: true }).waitFor();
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
  await reviewer.getByText('Second evening after the session, 7:15 p.m. Dubai time', { exact: true }).waitFor();
  assert.equal(await reviewer.locator('input, textarea, [contenteditable=true]').count(), 0);
  assert.equal((await reviewer.context().cookies()).length, 0);
  assert.equal((await reviewer.request.get(origin + '/api/actions')).status(), 401);
  step = 'Check therapist typography, controls, and responsive layout';
  await assertReviewerDesign(reviewer, patientView, decision);
  for (const width of [320, 400, 1120]) {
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
  await button(patient, 'Refresh review status').click();
  await exact(patient, 'Therapist rejected').waitFor();
  await patient.evaluate(() => sessionStorage.setItem('test-native-share', '1'));
  await patient.reload();
  await exact(patient, 'Therapist rejected').waitFor();

  step = 'Revise on the patient side and invalidate the first link';
  await button(patient, 'Edit summary').click();
  await button(patient, /^Remove /).first().click();
  await button(patient, 'Save changes').click();
  await button(patient, 'Mark summary reviewed').click();
  await exact(patient, 'New review needed').waitFor();
  await reviewer.reload();
  await assertUnavailable(reviewer);

  step = 'Open the device share sheet and retry when activation expires';
  await button(patient, 'Share with therapist').click();
  const revisedLink = await readLink(patient);
  assert.notEqual(revisedLink, firstLink);
  await exact(patient, 'Tap Share review link again or copy the link.').waitFor();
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
  await button(patient, 'Replace review link').click();
  const finalLink = await readLink(patient, revisedLink);
  assert.notEqual(finalLink, revisedLink);
  await patient.waitForFunction(url => window.reviewShares.length === 3 && window.reviewShares[2].url === url,
    finalLink);
  await button(patientPanel, 'Share review link').waitFor();
  assert.equal(await exact(patient, 'Tap Share review link again or copy the link.').count(), 0);
  await reviewer.goto(revisedLink);
  await assertUnavailable(reviewer);
  await reviewer.goto(finalLink);
  await reviewer.getByText('You want to find out whether you can start before you feel ready.').waitFor();
  assert.equal(await reviewer.getByText('Wearing shoes made it easier to go downstairs.').count(), 0);
  await decide(reviewer, 'Approve');
  await patient.goto(patientUrl);
  await exact(patient, 'Therapist approved').waitFor();
  await snapshot(patientPanel.locator('..'), 'patient-share-approved.png');

  step = 'Revoke a completed link and preserve the saved decision';
  await button(patient, 'Revoke link').click();
  await button(patient, 'Revoke link').waitFor({ state: 'hidden' });
  await reviewer.reload();
  await assertUnavailable(reviewer);
  await patient.reload();
  await exact(patient, 'Therapist approved').waitFor();

  step = 'Retry after a patient status request fails';
  await patient.route('**/api/recordings/*/therapist-review', route => route.fulfill({ status: 503 }), { times: 1 });
  await button(patientPanel, 'Refresh review status').click();
  await patient.getByRole('alert').filter({ hasText: 'Couldn’t check the fictional review.' }).waitFor();
  await assertTypography(patient.getByRole('heading', { name: 'Therapist review', level: 2 }), 'section');
  assert.equal(await exact(patient, 'Therapist approved').isVisible(), false);
  await button(patient, 'Refresh review status').click();
  await exact(patient, 'Therapist approved').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS /moodi review, exact snapshot, theme roles, 320/400/1120 layouts, zoom, reduced motion, keyboard decisions, revision, revocation and device-share fallback');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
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
