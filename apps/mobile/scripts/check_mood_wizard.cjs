// Run against the loopback-only MOODI_REVIEW_MOOD_WIZARD fixture. Provider replies are scripted.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { dinner, ownWords, savedCheckIn } = require('./wave_review_page.cjs');

assert.match(process.argv[2] ?? '', /^\d+$/, 'Launch via tests.web_review');
const origin = `http://127.0.0.1:${process.argv[2]}`;
const evidence = process.env.MOODI_REVIEW_SCREENSHOTS;
const zone = 'America/New_York';
const question = 'Your ratings sound mixed. Is there anything about that you’d like to share?';

async function check(browser, width, height, follow = quick) {
  const mobile = width < 500;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
    locale: 'en-US', timezoneId: zone, deviceScaleFactor: evidence ? 2 : 1, serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      errors.push(`Unexpected external request to ${url.origin}`);
      return route.abort();
    });
    const button = name => page.getByRole('button', { name, exact: typeof name === 'string' });
    const heading = name => page.getByRole('heading', { name, exact: true });
    const slider = name => page.getByRole('slider', { name, exact: true });
    const shot = async name => {
      if (evidence) await page.screenshot({ path: `${evidence}/${width}-${name}.png` });
    };
    const firstRequest = page.waitForRequest(request => Boolean(request.headers()['x-moodi-workspace']));
    await page.goto(origin + '/moodi');
    const workspace = (await firstRequest).headers()['x-moodi-workspace'];
    // The server knows the workspace once the page has loaded with it.
    await button('Ask Moodi').waitFor();
    const seed = await context.request.post(origin + '/__fixture__/seed', { data: { workspace, zone, actions: ['mood_full'] } });
    assert.ok(seed.ok(), `Could not seed the mood plan (${seed.status()})`);
    const { mood_full: action } = await seed.json();
    const entries = async () => {
      const response = await context.request.get(`${origin}/api/actions/${action}/entries`, { headers: { 'X-Moodi-Workspace': workspace } });
      assert.ok(response.ok());
      return (await response.json()).entries;
    };
    await page.reload();
    // Home opens the focused check-in. The chat has its own, in check_wave_inline.cjs.
    await button('Record mood. Check in with your mood').click();
    await heading('How do you feel today?').waitFor();
    const mood = slider('Whole-day mood');
    await mood.waitFor();
    assert.equal(await mood.getAttribute('min'), '0');
    assert.equal(await mood.getAttribute('max'), '10');
    assert.equal(await mood.getAttribute('aria-description'), '0 is Worst. 10 is Best.');
    await page.getByText('0 · Worst', { exact: true }).waitFor();
    await page.getByText('10 · Best', { exact: true }).waitFor();
    await mood.press('Home');
    assert.equal(await mood.getAttribute('aria-valuetext'), '0 out of 10');
    await mood.press('End');
    assert.equal(await mood.getAttribute('aria-valuetext'), '10 out of 10');
    for (let i = 0; i < 3; i++) await mood.press('ArrowLeft');
    assert.equal(await mood.getAttribute('aria-valuetext'), '7 out of 10');
    await shot('mood');

    await button('Continue').click();
    await heading('A few more ratings').waitFor();
    const energy = slider('Energy');
    const sleep = slider('Sleep quality');
    const motivation = slider('Motivation');
    for (const field of [energy, sleep, motivation]) {
      assert.equal(await field.getAttribute('aria-valuetext'), 'Not rated');
      const hitArea = await field.locator('..').boundingBox();
      assert.ok(hitArea.height >= 44 && hitArea.x >= 0 && hitArea.x + hitArea.width <= width + 1);
    }
    assert.equal(await sleep.getAttribute('aria-description'), '0 is Poor. 10 is Good.');
    await energy.press('Home');
    await energy.press('ArrowRight');
    await energy.press('ArrowRight');
    await motivation.press('End');
    await motivation.press('ArrowLeft');
    await motivation.press('ArrowLeft');
    assert.equal(await energy.getAttribute('aria-valuetext'), '2 out of 10');
    assert.equal(await motivation.getAttribute('aria-valuetext'), '8 out of 10');
    assert.equal(await sleep.getAttribute('aria-valuetext'), 'Not rated');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await shot('optional-ratings');

    const firstReflection = page.waitForResponse(response => response.url().endsWith('/reflect') && response.ok());
    await button('Continue').click();
    await heading(question).waitFor();
    const reflected = await (await firstReflection).json();
    assert.equal(reflected.ai_reflection.reply.text, question);
    assert.deepEqual([reflected.values.mood_value, reflected.values.energy_value,
      reflected.values.sleep_quality_value, reflected.values.motivation_value], [7, 2, null, 8]);
    await shot('first-reflection-fixture');

    await follow({ page, button, heading, entries, shot });
    assert.deepEqual(errors, []);
    console.log(`PASS mood wizard at ${width}px: ${follow.name}`);
  } finally {
    await context.close();
  }
}

/** Put away, picked up again and saved without answering anything. */
async function quick({ page, button, heading, entries }) {
  await button('Save and close mood check-in').click();
  await button('Ask Moodi').waitFor();
  assert.deepEqual((await entries()).map(entry => entry.status), ['draft']);
  await button(/^Resume today’s check-in/).click();
  await heading(question).waitFor();
  await button('Skip question and review').click();
  await heading('Review your entry').waitFor();
  assert.equal(await page.getByText('Sleep quality', { exact: true }).count(), 0);
  await button('Finish check-in').click();
  await button('Ask Moodi').waitFor();
  const [saved] = await entries();
  assert.equal(saved.status, 'confirmed');
  assert.equal(saved.values.sleep_quality_value, null);
  assert.deepEqual(saved.values.reflection_answers, []);
}

/** One answer in the guided screen, sent the way someone would. */
async function reply({ page, button }, answer) {
  await page.getByRole('textbox', { name: 'Your reply' }).fill(answer);
  await button('Send reply').click();
}

/** Moodi asks on while each answer opens something new, then stops by itself. */
async function conversation({ page, button, heading, entries, shot }) {
  for (const [index, answer] of dinner.answers.entries()) {
    await reply({ page, button }, answer);
    if (dinner.questions[index]) await heading(dinner.questions[index]).waitFor();
    if (index === 1) await shot('third-question');
  }
  await page.getByText('Thanks for sharing. We can leave it there.', { exact: true }).waitFor();
  assert.equal(await page.getByRole('checkbox').count(), 0, 'Nothing is put forward for the next session');
  await button('Review check-in').click();
  await heading('Check-in summary').waitFor();
  await page.getByText(dinner.summary, { exact: true }).waitFor();
  assert.equal(await page.getByText(/next session/i).count(), 0);
  await shot('conversation-review');
  await button('Finish check-in').click();
  await button('Ask Moodi').waitFor();
  const [saved] = await entries();
  assert.deepEqual([saved.status, saved.values.reflection_answers.map(item => item.answer), saved.values.session_note],
    ['confirmed', dinner.answers, null]);
  await page.getByRole('tab', { name: 'Journey' }).click();
  await button(/^Mood check-in,/).first().click();
  await savedCheckIn(page, { ...dinner, questions: [question, ...dinner.questions] }, name => shot(`conversation-${name}`));
}

/** Enough after one answer, on a day Moodi cannot write the recap. */
async function endedEarly({ page, button, heading, entries, shot }) {
  await page.route(/\/summary$/, route => route.fulfill({ status: 503, json: {} }));
  await reply({ page, button }, dinner.answers[0]);
  await heading(dinner.questions[0]).waitFor();
  await button('Skip question and review').click();
  await page.getByText(ownWords, { exact: true }).waitFor();
  await page.getByText(dinner.answers[0], { exact: true }).waitFor();
  await button('Retry summary').waitFor();
  await shot('own-words-review');
  await button('Finish check-in').click();
  await button('Ask Moodi').waitFor();
  const [saved] = await entries();
  assert.deepEqual([saved.status, saved.values.reflection_answers.map(item => item.answer)], ['confirmed', [dinner.answers[0]]]);
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await Promise.all([check(browser, 320, 640), check(browser, 390, 844), check(browser, 1280, 900),
      check(browser, 390, 844, conversation), check(browser, 320, 640, endedEarly)]);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
