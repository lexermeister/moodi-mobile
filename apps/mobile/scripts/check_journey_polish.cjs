// Run against the loopback-only Maya web_review fixture. The before mode captures comparison images.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const [port, mode] = process.argv.slice(2);
assert.match(port ?? '', /^\d+$/);
const origin = `http://127.0.0.1:${port}`;
const before = mode === 'before';
const evidence = process.env.MOODI_REVIEW_SCREENSHOTS;
const timeZone = 'America/New_York';

async function check(browser, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true,
    locale: 'en-US', timezoneId: timeZone, deviceScaleFactor: 2, serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    let workspace;
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      workspace = request.headers()['x-moodi-workspace'] ?? workspace;
      requests.push({ path: new URL(request.url()).pathname, method: request.method() });
    });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      errors.push(`Unexpected external request to ${url.origin}`);
      return route.abort();
    });
    page.setDefaultTimeout(10000);
    const button = (name, root = page) => root.getByRole('button', { name, exact: typeof name === 'string' });
    const tab = name => page.getByRole('tab', { name });
    const heading = name => page.getByRole('heading', { name, exact: true });
    const text = (value, root = page) => root.getByText(value, { exact: typeof value === 'string' });
    const demo = button(/^Demo controls/);
    const panel = page.getByRole('complementary', { name: 'Demo controls' });
    const shot = async name => {
      if (evidence) await page.screenshot({ path: `${evidence}/${mode ?? 'after'}-${width}-${name}.png` });
    };
    const center = row => row.evaluate(node => node.scrollIntoView({ block: 'center' }));
    const get = async path => {
      const response = await context.request.get(origin + path, { headers: { 'X-Moodi-Workspace': workspace } });
      assert.ok(response.ok(), `${path} returned ${response.status()}`);
      return response.json();
    };

    await page.goto(origin + '/moodi');
    await demo.waitFor();
    await tab('Me').click();
    if (!before) {
      await heading('Me').waitFor();
      await heading('Your therapy plan').waitFor();
      await page.getByLabel('Sessions recorded, 0', { exact: true }).waitFor();
      await page.getByLabel('Actions completed, 0', { exact: true }).waitFor();
      const sections = page.getByRole('tablist', { name: 'Therapy plan sections' });
      const skills = sections.getByRole('tab', { name: 'Skills', selected: true });
      const tools = sections.getByRole('tab', { name: 'Tools' });
      await skills.waitFor();
      assert.deepEqual(await sections.getByRole('tab').allTextContents(), ['Skills', 'Tools']);
      await text('No active skills yet.').waitFor();
      assert.equal(await text('No goals added yet.').count(), 0);
      assert.equal(await button('Test reminder').count(), 0);
      await shot('me-skills');
      await tools.press('Enter');
      await sections.getByRole('tab', { name: 'Tools', selected: true }).waitFor();
      await button(/^Session recorder\./).waitFor();
      await button(/^Prepare for your next session\./).waitFor();
      assert.equal(await text('No active skills yet.').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await shot('me-tools');
      await sections.getByRole('tab', { name: 'Skills' }).tap();
      await skills.waitFor();
      await page.getByRole('link', { name: 'View Journey' }).click();
      await heading('Journey').waitFor();
      await tab('Me').click();
    }
    await button('Settings').click();
    await heading('Reminders').waitFor();
    if (!before) {
      await heading('Notification privacy').waitFor();
      await text('Show reminder details').waitFor();
      await text('Off by default').waitFor();
      await text(/Change lock-screen details in the iOS app/).waitFor();
      assert.equal(await page.getByRole('switch', { name: 'Show reminder details' }).count(), 0);
    }
    await text('Record mood').waitFor();
    await shot('notification-privacy');
    await button('Back to Me').click();
    await tab('Moodi').click();

    await demo.click();
    await button('Load Maya’s session', panel).click();
    await button('Review summary draft').click();
    await button('Mark summary reviewed').click();
    const session = button(/^Last session,/);
    for (const label of ['Record mood', 'Practice breathing', 'Ask which deadline comes first']) {
      await button(`Review ${label}`).click();
      await button('Add to my actions').click();
      if (!before && label === 'Record mood') {
        await button('Review Practice breathing').waitFor();
        await page.goto(origin + '/journey');
        await text('1 commitment', session).waitFor();
        await session.click();
      }
    }
    await button('Share with therapist').waitFor();
    await button('Done').click();
    if (!before) {
      await tab('Journey').click();
      await text('3 commitments', session).waitFor();
    }
    await demo.click();
    await button('Simulate the week', panel).click();
    await heading('Journey').waitFor();
    const moodRows = button(/^Mood check-in,/);
    const breathingRows = button(/^Breathing practice,/);
    const todoRow = button(/^To-do, Ask which deadline comes first,/);
    await todoRow.waitFor();

    const cycle = await get('/api/demo/cycle');
    const { actions } = await get('/api/actions?include_todos=true');
    const todo = actions.find(action => action.type === 'todo').outcomes.at(-1);
    const moodAction = actions.find(action => action.type === 'record_mood');
    const { entries } = await get(`/api/actions/${moodAction.id}/entries`);
    const mood = entries.filter(entry => entry.status === 'confirmed' && cycle.simulated_ids.includes(entry.id))
      .sort((a, b) => Date.parse(b.values.entry_time) - Date.parse(a.values.entry_time))[0];
    assert.ok(mood.values.context && mood.ai_summary?.status !== 'ready');
    assert.ok(cycle.simulated_ids.includes(todo.id));

    if (!before) {
      const demoYear = new Date(Date.now() + cycle.offset_seconds * 1000).toLocaleDateString('en-US', { year: 'numeric', timeZone });
      const expectedTodoDate = await page.evaluate(({ instant, year }) => {
        const date = new Date(instant);
        const day = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric',
          ...(String(date.getFullYear()) !== year ? { year: 'numeric' } : {}) });
        return `${day} · ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
      }, { instant: todo.recorded_at, year: demoYear });
      await text(expectedTodoDate, todoRow).waitFor();
      await text('3 commitments', session).waitFor();
      assert.doesNotMatch(await todoRow.innerText(), /Completed/);
      for (const row of [...await moodRows.all(), ...await breathingRows.all(), todoRow]) {
        const date = text(/^[A-Z][a-z]{2} \d{1,2}(?:, \d{4})? · \d{1,2}:\d{2}\s[AP]M$/, row);
        await date.waitFor();
        const title = text(/^(Mood check-in|Breathing practice|Ask which deadline comes first)$/, row);
        const [titleBox, dateBox] = await Promise.all([title.boundingBox(), date.boundingBox()]);
        assert.ok(dateBox.y >= titleBox.y + titleBox.height - 1, 'The date sits below the title');
        assert.ok(dateBox.x >= 0 && dateBox.x + dateBox.width <= width + 1, 'The date fits the viewport');
        assert.doesNotMatch(await row.innerText(), /Simulated/);
      }
      await text('Stopped early', breathingRows.filter({ hasText: 'Stopped early' })).waitFor();
      await text(/^Demo · /, demo).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }
    await shot('journey');
    await center(todoRow);
    await shot('journey-todo');
    await center(session);
    await shot('session-commitments');

    const firstMood = moodRows.first();
    await center(firstMood);
    const historyStart = requests.length;
    await firstMood.click();
    const done = button('Done viewing mood entry');
    await done.waitFor();
    await page.waitForFunction(element => {
      // The web modal is in the layout before its surrounding fade reaches full opacity.
      for (let node = element; node; node = node.parentElement) {
        if (Number(getComputedStyle(node).opacity) < 1) return false;
      }
      return true;
    }, await done.elementHandle());
    if (!before) {
      // Without a recap from Moodi the person's own words are the summary, and there is nothing more to open.
      await heading('Check-in summary').waitFor();
      await text(mood.values.context).waitFor();
      assert.equal(await button('View conversation').count(), 0);
      assert.equal(await button('Summarize check-in').count(), 0);
    }
    await shot('mood-detail');
    await done.click();
    if (!before) {
      assert.deepEqual(requests.slice(historyStart).filter(request =>
        request.path.endsWith('/summary') || request.method !== 'GET'), [], 'History only reads the saved check-in');
      await tab('Me').click();
      await page.getByLabel('Session recorded, 1', { exact: true }).waitFor();
      await page.getByLabel(/^Actions completed, [1-9]\d*$/).waitFor();
      await button('Record mood, Active').waitFor();
      await shot('me-populated');
    }
    assert.deepEqual(errors, []);
    console.log(`PASS Journey polish ${mode ?? 'after'} at ${width}px`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await Promise.all([check(browser, 320, 640), check(browser, 390, 844)]);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
