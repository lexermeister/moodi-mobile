// Run against the temporary, offline tests.web_review fixture only (MOODI_REVIEW_WAVE=1).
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
  let workspace;
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    workspace ??= request.headers()['x-moodi-workspace'];
    if (request.method() === 'POST' && /\/wave\/[0-9a-f-]+$/.test(request.url())) posts.push(request.postDataJSON());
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
    page, context, errors, posts, ids, button, text, input,
    // The accessible name, so an icon glyph never counts as a word.
    suggestions: () => page.getByRole('group', { name: 'Suggestions' }).getByRole('button')
      .evaluateAll(nodes => nodes.map(node => node.ariaLabel)),
    chat: () => page.getByRole('log', { name: 'Chat with Moodi' }),
    async launch() { await button('Ask Moodi').click(); await input.waitFor(); },
    async say(message) { await input.fill(message); await input.press('Enter'); },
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

const flows = {
  // Nothing waiting: one suggestion, stable tools, consent before recording, and a dismissal order that never skips a layer.
  async empty(browser) {
    const app = await open(browser, 'empty', { width: 320, height: 640 });
    const { page, button, input } = app;
    await button('Ask Moodi').focus();
    await page.keyboard.press('Enter');
    await button('Record a session').waitFor();
    assert.deepEqual(await app.suggestions(), ['Record a session']);
    assert.equal(await app.posts.length, 0, 'Opening Moodi never asks the model anything');
    await app.fits('rest'); await app.shot('open');
    await button('Record a session').click();
    await button('Start recording').click();
    await page.getByText('Confirm that everyone agrees to be recorded.').waitFor();
    assert.equal(await input.count(), 0, 'Consent stands alone');
    await app.shot('consent');
    await button('Not now').click();
    await button('Open tools').click();
    await button('Close tools').waitFor();
    for (const name of ['Record a session', 'Prepare for my next session', 'Reminders', 'All my actions', 'Use a sample session, Demo only']) {
      await button(name).waitFor();
    }
    assert.equal(await button('Review my last session').count(), 0);
    await app.fits('tools'); await app.shot('tools');
    await page.keyboard.press('Escape');
    await button('Open tools').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Open tools');
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: /Moodi/ }).waitFor();
    await input.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Ask Moodi');
    // A tap on the page behind closes it too.
    await app.launch();
    await page.mouse.click(160, 60);
    await input.waitFor({ state: 'detached' });
    return app;
  },

  // Mood: nothing is saved before explicit consent, a double tap saves once, and the receipt opens that entry.
  async mood(browser) {
    const app = await open(browser, 'mood', { seed: { actions: ['mood', 'activity', 'practice', 'todo'], session: 24 * 60 } });
    const { page, button, ids } = app;
    const entries = async () => (await app.api(`/actions/${ids.mood}/entries`)).entries.filter(item => item.status === 'confirmed');
    await app.launch();
    await button('Record my mood').waitFor();
    assert.deepEqual(await app.suggestions(), ['Record my mood', 'Log my five-minute walk', 'Prepare for my next session, Tomorrow']);
    await app.fits('rest'); await app.shot('open');
    await button('Open tools').click();
    await page.getByText('Waiting today').waitFor();
    await app.fits('tools'); await app.shot('tools');
    await button('Close tools').click();
    await app.say('I’ve felt pretty low today.');
    await button('Log mood').waitFor();
    assert.equal(await page.getByRole('group', { name: 'Suggestions' }).count(), 0);
    await page.getByText('Only saved if you log it.').waitFor();
    await app.fits('consent'); await app.shot('consent');
    await button('Not now').click();
    await page.getByText(/leave it unlogged/).waitFor();
    assert.equal((await entries()).length, 0);
    assert.equal(await button('Log mood').count(), 0, 'An answered question loses its buttons');
    await app.say('Actually, I still feel low');
    await button('Log mood').dblclick();
    await page.getByText(/rate your mood/).waitFor();
    assert.equal((await entries()).length, 0);
    await app.say('Four out of ten');
    const sent = app.posts.length;
    await button('Skip and save').dblclick();
    await button(/^Mood logged\. 4\/10 · Today\. View$/).waitFor();
    assert.equal(app.posts.length, sent + 1);
    assert.equal((await entries()).length, 1);
    // The second click of that double click landed on the reply and selected its words.
    await page.evaluate(() => getSelection().removeAllRanges());
    await app.fits('receipt'); await app.shot('receipt');
    // Home behind the chat has the saved mood already.
    await page.getByLabel(/: 4 out of 10$/).waitFor();
    await button(/^Mood logged/).click();
    await page.getByRole('heading', { name: 'Mood check-in' }).waitFor();
    assert.match(page.url(), /\/journey\?entry=mood/);
    await app.shot('journey');
    await button('Done viewing mood entry').click();
    await page.waitForURL(origin + '/journey');
    // The conversation is still there.
    await button('Ask Moodi').click();
    await button(/^Mood logged/).waitFor();
    return app;
  },

  // Activity, To-do and practice reports, with candidates only from real actions.
  async actions(browser) {
    const app = await open(browser, 'actions', { width: 430, height: 932, seed: { actions: ['activity', 'practice', 'todo'] } });
    const { page, button, ids } = app;
    await app.launch();
    await button('Log my five-minute walk').click();
    await button('Finished').waitFor();
    await app.chat().getByText('Log my five-minute walk').waitFor();
    await app.shot('outcome');
    await button('Don’t log it').click();
    await button('Finished').waitFor({ state: 'detached' });
    assert.deepEqual((await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts, []);
    // The same activity from the tools: its question comes into view, not behind the menu.
    await button('Open tools').click();
    await page.getByRole('group', { name: 'Tools' }).getByRole('button', { name: /five-minute walk/i }).click();
    await button('Finished').waitFor();
    await button('Open tools').waitFor();
    await button('Don’t log it').click();
    await button('Finished').waitFor({ state: 'detached' });
    await button('Minimize Moodi').click();
    await button(/^Take a five-minute walk/).click();
    await button('Finished').click();
    await button('Just log it').waitFor();
    await app.say('I walked for ten minutes and felt a bit calmer.');
    await button(/^Take a five-minute walk\. Completed · 10 min · Today\. View$/).waitFor();
    await app.fits('receipt'); await app.shot('receipt');
    assert.equal((await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts.length, 1);
    await app.say('I did one, guess which');
    const choices = app.chat().getByRole('group', { name: 'Replies' }).getByRole('button');
    await choices.first().waitFor();
    assert.equal(await choices.count(), 3, 'Two real candidates and a way out');
    for (const label of await choices.allTextContents()) assert.match(label, /^[A-Z]/);
    await app.shot('candidates');
    await app.say('I sent the form');
    await button(/^Send the form\. Completed/).waitFor();
    await app.say('Help me with my breathing');
    await button('Practice now').click();
    await button('Breathe with Moodi').waitFor();
    assert.deepEqual((await app.api(`/actions/${ids.practice}/practice-attempts`)).attempts, []);
    await app.shot('practice');
    return app;
  },

  // A failure or a lost answer never repeats words on screen or saves twice. Words typed before the first check still go.
  async retry(browser) {
    const app = await open(browser, 'retry', { slowStart: true, seed: { actions: ['activity'] } });
    const { page, button, ids } = app;
    // The fixture fails the first time it reads these exact words.
    const words = 'Please break once ' + Date.now();
    const online = page.waitForResponse(response => response.url().endsWith('/wave/availability'));
    await app.launch();
    await app.say(words);
    await button('Try again').waitFor();
    await app.shot('failed');
    await button('Try again').click();
    await button('Try again').waitFor({ state: 'detached' });
    assert.equal(await app.chat().getByText(words).count(), 1);
    assert.equal(app.posts.filter(post => post.message === words).length, 2, 'Sent once, then once more by hand');
    // Until the chat is known to work, an activity on Home opens its guided check-in instead.
    await online;
    await button('Minimize Moodi').click();
    await button(/^Take a five-minute walk/).click();
    await button('Finished').click();
    await button('Just log it').waitFor();
    let lose = true;
    await page.route(/\/wave\/[0-9a-f-]+$/, async route => {
      if (!lose) return route.fallback();
      lose = false;
      await route.fetch();
      return route.abort();
    });
    await button('Just log it').click();
    await button('Try again').click();
    await button(/^Take a five-minute walk\. Completed/).waitFor();
    assert.equal(app.posts.at(-1).sequence, app.posts.at(-2).sequence);
    assert.equal((await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts.length, 1);
    assert.equal(await app.chat().getByText('Just log it', { exact: true }).count(), 1);
    return app;
  },

  // Reading older messages is never interrupted, and long words wrap on the smallest phone with a keyboard up.
  async scrolling(browser) {
    const app = await open(browser, 'scrolling', { width: 320, height: 568 });
    const { page, button, input } = app;
    await app.launch();
    for (const index of [1, 2, 3]) {
      await app.say(`A long story, part ${index}`);
      await app.chat().getByText(/That sounds like a lot/).nth(index - 1).waitFor();
    }
    // The list measures a new message a moment after its words appear.
    const atEnd = () => page.waitForFunction(() => { const node = document.querySelector('[role=log]'); return node.scrollHeight - node.scrollTop - node.clientHeight < 4; });
    await atEnd();
    // Someone scrolls up just after the list moved by itself, and the list changes size again right behind them.
    const reading = 40;
    await app.chat().evaluate((node, top) => {
      node.addEventListener('scroll', function moved() {
        // A scroll from the message before can still be on its way.
        if (!node.querySelector('[role=status]')) return;
        node.removeEventListener('scroll', moved);
        setTimeout(() => {
          node.scrollTop = top;
          node.firstElementChild.style.paddingBottom = '40px';
        });
      });
    }, reading);
    const place = async () => Math.round(await app.chat().evaluate(node => node.scrollTop));
    await app.say('Tell you slowly');
    await page.getByRole('status', { name: 'Moodi is replying' }).waitFor();
    await app.shot('typing');
    await app.chat().getByText('Thanks for telling me. I’m here to listen.').waitFor();
    await button('Go to the latest message').waitFor();
    assert.equal(await place(), reading, 'A reply does not move the page someone is reading');
    await app.shot('behind');
    // The tools leave the reading position alone.
    await button('Open tools').click();
    await button('Close tools').click();
    assert.equal(await place(), reading);
    await button('Go to the latest message').click();
    await atEnd();
    // The keyboard takes about half of a small phone.
    await page.setViewportSize({ width: 320, height: 330 });
    await input.fill('This is a longer thought that needs several lines. '.repeat(5) + 'Averyveryverylongwordwithoutanyspacestobreakiton');
    await app.fits('keyboard'); await app.shot('keyboard');
    const grown = await input.evaluate(node => node.clientHeight);
    assert.ok(grown > 80 && grown <= 132, `composer height ${grown}`);
    await input.press('Shift+Enter');
    assert.match(await input.inputValue(), /\n$/);
    // Unsent words survive closing Moodi.
    await button('Minimize Moodi').click();
    await input.waitFor({ state: 'detached' });
    await app.launch();
    assert.match(await input.inputValue(), /longer thought/);
    return app;
  },

  // Without the chat every guided tool still works, and an activity opens its guided check-in.
  async offline(browser) {
    const app = await open(browser, 'offline', { unavailable: true, reducedMotion: 'reduce', seed: { actions: ['mood', 'activity'] } });
    const { page, button, input } = app;
    await app.launch();
    await page.getByPlaceholder('Chat isn’t available right now').waitFor();
    assert.equal(await input.isEditable(), false);
    await app.fits('offline'); await app.shot('open');
    await button('Open tools').click();
    await button('Record a session').waitFor();
    await button('Close tools').click();
    await button('Log my five-minute walk').click();
    await input.waitFor({ state: 'detached' });
    await page.getByText(/five-minute walk/i).last().waitFor();
    assert.equal(app.posts.length, 0);
    await app.shot('guided');
    return app;
  },

  // Live recording keeps its own controls, then hands over inside the chat.
  async recording(browser) {
    const app = await open(browser, 'recording', { seed: { session: -2 }, permissions: ['microphone'] });
    const { page, button, input } = app;
    await app.launch();
    await button('Record my session, Now').click();
    await page.getByText(/Your session is starting/).waitFor();
    await page.getByRole('checkbox', { name: 'Everyone agrees to be recorded' }).check();
    await button('Start recording').click();
    await button('End recording').waitFor();
    await button('Pause recording').click();
    await button('Resume recording').waitFor();
    assert.equal(await input.count(), 0);
    await app.shot('controls');
    await button('Minimize Moodi').click();
    await button(/^Open recording controls, Recording paused/).click();
    await button('End recording').click();
    await input.waitFor();
    await app.shot('handoff');
    await button('Open tools').click();
    await button('Record a session').waitFor();
    return app;
  },

  // The demo upload is separate from recording. Its summary arrives above a chat that keeps working.
  async sample(browser) {
    const app = await open(browser, 'sample', {});
    const { page, button, input } = app;
    await app.launch();
    await button('Open tools').click();
    await button('Use a sample session, Demo only').click();
    await page.getByText(/No microphone or audio upload/).waitFor();
    await app.shot('picker');
    await button('Demo only · Close transcripts').click();
    await input.waitFor();
    await button('Open tools').click();
    await button('Use a sample session, Demo only').click();
    await page.getByText('Fictional sessions only.', { exact: false }).waitFor();
    await button(/Low mood and behavioral activation/).click();
    await button('Review summary draft').waitFor();
    await app.say('Hello there');
    await page.getByText('Thanks for telling me. I’m here to listen.').waitFor();
    await button('Review summary draft').waitFor();
    await app.fits('handoff'); await app.shot('handoff');
    await button('New session').click();
    await button('Start recording').waitFor();
    await button('Not now').click();
    await button('Review summary draft').click();
    await page.waitForURL(/\/session\//);
    return app;
  },

  // The chat archives when idle, keeps unsent words, and a reply never opens a screen after Moodi was closed.
  async archive(browser) {
    const app = await open(browser, 'archive', { seed: { actions: ['mood'] }, clock: true });
    const { page, button, input } = app;
    await app.launch();
    await app.say('I would like to record a session, slowly');
    await page.getByRole('status', { name: 'Moodi is replying' }).waitFor();
    await button('Minimize Moodi').click();
    await page.waitForResponse(response => /\/wave\/[0-9a-f-]+$/.test(response.url()));
    await page.clock.runFor(1000);
    assert.equal(await button('Start recording').count(), 0);
    await button('Ask Moodi').click();
    await app.chat().getByRole('button', { name: 'Record a session' }).waitFor();
    await app.shot('destination');
    await input.fill('Not sent yet');
    await page.clock.fastForward('05:01');
    await page.getByText(/I archived our last chat/).waitFor();
    await button('Record my mood').waitFor();
    assert.equal(await input.inputValue(), 'Not sent yet');
    await app.fits('archived'); await app.shot('archived');
    return app;
  },

  // Two guests never share a chat, an action or a suggestion. Desktop puts the cursor in the composer.
  async isolation(browser) {
    const first = await open(browser, 'desktop', { width: 1280, height: 900, seed: { actions: ['mood', 'activity', 'todo'] } });
    const second = await open(browser, 'second', { width: 1280, height: 900 });
    await first.launch();
    await first.button('Record my mood').waitFor();
    assert.equal(await first.page.evaluate(() => document.activeElement.ariaLabel), 'Message Moodi');
    await first.shot('open');
    await first.page.keyboard.type('Hello, this is private');
    await first.page.keyboard.press('Enter');
    await first.page.getByText('Thanks for telling me. I’m here to listen.').waitFor();
    await first.fits('desktop'); await first.shot('chat');
    await second.launch();
    await second.button('Record a session').waitFor();
    assert.deepEqual(await second.suggestions(), ['Record a session']);
    assert.equal(await second.page.getByText('Hello, this is private').count(), 0);
    assert.deepEqual(second.errors, []);
    await second.context.close();
    return first;
  },
};

(async () => {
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
        console.log('PASS wave chat: ' + name);
      } catch (error) {
        process.exitCode = 1;
        console.error(`FAIL wave chat: ${name}\n${error.stack}`);
        for (const [index, context] of browser.contexts().entries()) {
          if (shots) for (const page of context.pages()) await page.screenshot({ path: `${shots}/fail-${name}-${index}.png` }).catch(() => {});
        }
      }
    }
  }
  try { await Promise.all([worker(), worker(), worker(), worker()]); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
