// Run through the loopback-only tests.web_review fixture in moodi-backend.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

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

async function snapshot(page, name) {
  if (screenshots) await page.screenshot({ path: path.join(screenshots, name), fullPage: true, animations: 'disabled' });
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

async function decide(page, decision) {
  await button(page, decision).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('heading', { name: decision + ' this summary and action plan?' }).waitFor();
  await button(page, 'Cancel').click();
  await button(page, decision).click();
  await button(page, 'Confirm ' + decision.toLowerCase()).click();
  await page.getByRole('status').getByText(
    decision === 'Approve' ? 'Approved · fictional decision saved' : 'Rejected · fictional decision saved'
  ).waitFor();
  assert.equal(await button(page, 'Approve').count(), 0);
}

async function run(browser) {
  const patient = await openContext(browser);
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
  for (const name of [/^Review Start before you feel ready$/, /^Review Write a short note$/]) {
    await button(patient, name).click();
    await button(patient, 'Add to my actions').click();
  }

  step = 'Share the reviewed version';
  await button(patient, 'Share with therapist').click();
  await exact(patient, 'Pending').waitFor();
  assert.equal(await button(patient, /Download.*PDF/).count(), 0);
  const firstLink = await readLink(patient);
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
    'You noticed it was easier to start when your shoes were already on.',
    'You want to find out whether you can start before you feel ready.',
  ]);
  assert.deepEqual(await patientView.locator('#plan article > p').allTextContents(), [
    'Walk for five minutes on Tuesday. Reaching the lobby counts as a shorter attempt.',
    'Write one sentence about what you did and what got in the way, even if you skipped the walk.',
  ]);
  await reviewer.getByText('Tuesday at 7:15 p.m.', { exact: true }).waitFor();
  assert.equal(await reviewer.locator('input, textarea, [contenteditable=true]').count(), 0);
  assert.equal((await reviewer.context().cookies()).length, 0);
  assert.equal((await reviewer.request.get(origin + '/api/actions')).status(), 401);
  await snapshot(reviewer, 'therapist-review-mobile.png');
  await decide(reviewer, 'Reject');
  await patient.bringToFront();
  await button(patient, 'Refresh review status').click();
  await exact(patient, 'Therapist rejected').waitFor();
  await patient.reload();
  await exact(patient, 'Therapist rejected').waitFor();

  step = 'Revise on the patient side and invalidate the first link';
  await button(patient, 'Edit summary').click();
  await button(patient, /^Remove /).first().click();
  await button(patient, 'Save changes').click();
  await button(patient, 'Mark summary reviewed').click();
  await exact(patient, 'New review needed').waitFor();
  await reviewer.reload();
  await reviewer.getByText('This review link is no longer available.', { exact: false }).waitFor();
  await button(patient, 'Share with therapist').click();
  const revisedLink = await readLink(patient);
  assert.notEqual(revisedLink, firstLink);

  step = 'Replace a link, then approve the revised snapshot';
  await button(patient, 'Replace review link').click();
  const finalLink = await readLink(patient, revisedLink);
  assert.notEqual(finalLink, revisedLink);
  await reviewer.goto(revisedLink);
  await reviewer.getByText('This review link is no longer available.', { exact: false }).waitFor();
  await reviewer.goto(finalLink);
  await reviewer.getByText('You want to find out whether you can start before you feel ready.').waitFor();
  assert.equal(await reviewer.getByText('You noticed it was easier to start', { exact: false }).count(), 0);
  await decide(reviewer, 'Approve');
  await patient.goto(patientUrl);
  await exact(patient, 'Therapist approved').waitFor();
  await exact(patient, 'Therapist approved').scrollIntoViewIfNeeded();
  await snapshot(patient, 'patient-therapist-approved.png');

  step = 'Revoke a completed link and preserve the saved decision';
  await button(patient, 'Revoke link').click();
  await button(patient, 'Revoke link').waitFor({ state: 'hidden' });
  await reviewer.reload();
  await reviewer.getByText('This review link is no longer available.', { exact: false }).waitFor();
  await patient.reload();
  await exact(patient, 'Therapist approved').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS /moodi patient review, two actions, isolated reject/approve, persisted status, revision, replacement and revocation');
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
