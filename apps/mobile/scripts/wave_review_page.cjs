// What check_wave_chat.cjs and check_wave_inline.cjs share: one guest on the offline tests.web_review fixture, and the runner.
// Every person, action and reply here is fictional. No model is called.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
assert.match(process.argv[2] ?? '', /^\d+$/, 'Launch via tests.web_review');
const origin = 'http://127.0.0.1:' + process.argv[2];
const zone = 'America/New_York';
const shots = process.env.MOODI_REVIEW_SCREENSHOTS;
const only = process.env.MOODI_REVIEW_ONLY;

async function open(browser, name, { seed, width = 390, height = 844, unavailable = false, slowStart = false, clock = false, ...options } = {}) {
  const phone = width < 500;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: 'en-US',
    timezoneId: zone, serviceWorkers: 'block', deviceScaleFactor: shots ? 2 : 1, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  const posts = [];
  const opened = [];
  const generated = [];
  let workspace;
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    workspace ??= request.headers()['x-moodi-workspace'];
    if (request.method() === 'POST' && /\/wave\/[0-9a-f-]+$/.test(request.url())) posts.push(request.postDataJSON());
    if (request.method() === 'POST' && /\/reminders\/.+\/open$/.test(request.url())) opened.push(new URL(request.url()).pathname);
    if (request.method() === 'POST' && request.url().endsWith('/pre-session-insights')) generated.push(request.url());
  });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) { errors.push('external call ' + url.origin); return route.abort(); }
    if (unavailable && url.pathname.endsWith('/wave/availability')) return route.fulfill({ json: { available: false } });
    if (slowStart && url.pathname.endsWith('/wave/availability')) return setTimeout(() => route.continue().catch(() => {}), 2500);
    return route.continue();
  });
  if (clock) await page.clock.install({ time: new Date() });
  const button = label => page.getByRole('button', { name: label, exact: typeof label === 'string' });
  const text = value => page.getByText(value, { exact: typeof value === 'string' });
  const input = page.getByRole('textbox', { name: 'Message Moodi' });
  await page.goto(origin + '/moodi');
  await button('Ask Moodi').waitFor();
  await assert.doesNotReject(async () => { for (let i = 0; !workspace; i++) { assert.ok(i < 100); await new Promise(done => setTimeout(done, 50)); } });
  let ids = {};
  if (seed) {
    const response = await context.request.post(origin + '/__fixture__/seed', { data: { workspace, zone, ...seed } });
    assert.ok(response.ok(), await response.text());
    ids = await response.json();
    await page.reload();
    await button('Ask Moodi').waitFor();
  }
  return {
    page, context, errors, posts, opened, generated, ids, button, text, input,
    // The draft that is open now. Its words are what Save would keep.
    draft: name => page.getByRole('log', { name: 'Chat with Moodi' }).getByRole('group', { name: 'Draft, ' + name }).last(),
    replies: () => page.getByRole('log', { name: 'Chat with Moodi' }).getByRole('group', { name: 'Replies' }).getByRole('button').allTextContents(),
    // The accessible name, so an icon glyph never counts as a word.
    suggestions: () => page.getByRole('group', { name: 'Suggestions' }).getByRole('button')
      .evaluateAll(nodes => nodes.map(node => node.ariaLabel)),
    chat: () => page.getByRole('log', { name: 'Chat with Moodi' }),
    workspace: () => workspace,
    async launch() { await button('Ask Moodi').click(); await input.waitFor(); },
    // The buttons go as soon as one is tapped. Moodi has answered only when this is gone too.
    answered: () => page.getByRole('status', { name: 'Moodi is replying' }).waitFor({ state: 'detached' }),
    // Enter does nothing while Moodi replies, and the words stay in the box. A person sees that Send is off and waits.
    async say(message) {
      await input.fill(message);
      await page.getByRole('button', { name: 'Send', exact: true, disabled: false }).waitFor();
      await input.press('Enter');
    },
    api: async path => {
      const response = await context.request.get(`${origin}/api${path}`, { headers: { 'X-Moodi-Workspace': workspace } });
      assert.ok(response.ok(), `${path} ${response.status()}`);
      return response.json();
    },
    async shot(label) {
      if (!shots) return;
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${shots}/${name}-${label}.png` });
    },
    async fits(label) {
      const problems = await page.evaluate(() => {
        const phoneFrame = document.querySelector('.moodi-phone-app').getBoundingClientRect();
        const found = [];
        if (document.documentElement.scrollWidth > window.innerWidth) found.push('page scrolls sideways');
        const field = document.querySelector('textarea[aria-label="Message Moodi"]');
        for (const node of [...(field ? [field] : []), ...document.querySelectorAll('[role=group] [role=button], [role=log]')]) {
          const box = node.getBoundingClientRect();
          if (!box.width) continue;
          if (box.left < phoneFrame.left - 1 || box.right > phoneFrame.right + 1) found.push('too wide: ' + (node.ariaLabel || node.textContent));
          if (node.role === 'button' && box.height < 43.5) found.push('small target: ' + node.textContent);
        }
        if (field) {
          const box = field.getBoundingClientRect();
          if (box.bottom > phoneFrame.bottom || box.top < phoneFrame.top) found.push('composer is off screen');
        }
        return found;
      });
      assert.deepEqual(problems, [], label);
    },
  };
}

/** Runs each flow with its own guest, prints a line for each, and fails when one does. */
async function run(label, flows) {
  // "Tomorrow" has to mean the same day from the first step to the last, so a run never crosses midnight.
  const [hours, minutes, seconds] = new Date().toLocaleTimeString('en-GB', { timeZone: zone }).split(':').map(Number);
  const dayLeft = 86_400 - hours * 3600 - minutes * 60 - seconds;
  if (dayLeft <= 60) await new Promise(done => setTimeout(done, (dayLeft + 1) * 1000));
  const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const names = Object.keys(flows).filter(name => !only || only.split(',').includes(name));
  // Each flow has its own guest workspace, so a few can run at once.
  async function worker() {
    for (let name = names.shift(); name; name = names.shift()) {
      try {
        const app = await flows[name](browser);
        assert.deepEqual(app.errors, []);
        await app.context.close();
        console.log(`PASS ${label}: ${name}`);
      } catch (error) {
        process.exitCode = 1;
        console.error(`FAIL ${label}: ${name}\n${error.stack}`);
        for (const [index, context] of browser.contexts().entries()) {
          if (shots) for (const page of context.pages()) await page.screenshot({ path: `${shots}/fail-${name}-${index}.png` }).catch(() => {});
        }
      }
    }
  }
  try { await Promise.all([worker(), worker(), worker(), worker()]); } finally { await browser.close(); }
}

module.exports = { open, run: (label, flows) => run(label, flows).catch(error => { console.error(error); process.exitCode = 1; }), origin, zone };
