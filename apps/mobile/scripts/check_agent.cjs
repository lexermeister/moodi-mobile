// Use only with the loopback tests.web_review fixture and the competition web export.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
assert.match(process.argv[2] || '', /^\d+$/);
const origin = 'http://127.0.0.1:' + process.argv[2];

async function check(browser, interrupt = false) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 840 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ?
    route.continue() : route.abort());
  const inspector = page.getByRole('complementary', { name: 'Agent execution' });
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' });
  try {
    await page.goto(origin + '/moodi');
    await inspector.waitFor();
    await page.getByText('Start with Moodi', { exact: true }).click();
    await button(/Use a sample transcript/).click();
    await button(/Daily mood check-in/).click();
    await button('Review summary draft').click();
    if (interrupt) {
      await inspector.getByText('New action needed').waitFor();
      const observer = await context.newPage();
      observer.setDefaultTimeout(9000);
      const trace = observer.getByRole('complementary', { name: 'Agent execution' });
      await observer.goto(origin + '/moodi');
      await trace.getByText('New action needed').waitFor();
      await button('Mark summary reviewed').click();
      await button(/^Review Record mood/i).click();
      await button('Skip action').click();
      await trace.getByText('Review changed', { exact: true }).waitFor();
      await trace.getByText('Check saved decision').waitFor();
      await trace.getByText('Review saved').waitFor();
      assert.equal(await trace.locator('[data-state="abandoned"] details').count(), 0);
      assert.equal(await trace.locator('[data-state="waiting"]').count(), 0);
      assert.deepEqual(errors, []);
      if (process.env.MOODI_REVIEW_SCREENSHOTS) {
        await inspector.getByText('Review saved').waitFor();
        await page.screenshot({path: process.env.MOODI_REVIEW_SCREENSHOTS + '/agent-replan.png'});
      }
      console.log('PASS second-tab Skip invalidates the proposal and replans');
      return;
    }
    await inspector.getByText('Waiting for action review').waitFor();
    await inspector.getByText('Check for duplicates').click();
    await inspector.getByText(/resolve_actions\(\)/).waitFor();
    for (const width of [320, 390, 795, 1023, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 810 });
      const layout = await page.evaluate(() => {
        const phone = document.querySelector('.moodi-phone-app').getBoundingClientRect();
        const panel = document.querySelector('.moodi-inspector').getBoundingClientRect();
        return { width: phone.width, gap: panel.left - phone.right, right: panel.right, height: panel.height };
      });
      if (width >= 1024) {
        assert.equal(layout.width, 410);
        assert.ok(layout.gap >= 24 && layout.right <= width);
      } else assert.equal(layout.height, 0);
    }
    if (process.env.MOODI_REVIEW_SCREENSHOTS) {
      await page.screenshot({path: process.env.MOODI_REVIEW_SCREENSHOTS + '/agent-review.png'});
    }
    await button('Mark summary reviewed').click();
    await button(/^Review Record mood/i).click();
    await button('Skip action').click();
    await inspector.getByText('Review saved').waitFor();
    await inspector.getByText('Skipped', { exact: true }).waitFor();
    await page.reload();
    await inspector.getByText('Review saved').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS agent timeline, tool details, breakpoints, patient approval and reload');
  } catch (error) {
    console.error(errors, await page.locator('body').innerText());
    throw error;
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try { await check(browser); await check(browser, true); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
