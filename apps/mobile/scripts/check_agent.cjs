// Use only with the loopback tests.web_review fixture and the competition web export.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
assert.match(process.argv[2] || '', /^\d+$/);
const origin = 'http://127.0.0.1:' + process.argv[2];

async function check(browser, scenario = 'ordinary') {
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
    if (scenario === 'wave') await page.clock.install({ time: new Date() });
    await page.goto(origin + '/moodi');
    await inspector.waitFor();
    if (scenario === 'wave') {
      await button('Ask Moodi').click();
      await page.getByPlaceholder('Ask Moodi').waitFor();
      await button('Open tools').click();
      await button(/Use a sample session/).click();
    } else {
      await page.getByText('Start with Moodi', { exact: true }).click();
    }
    if (scenario !== 'wave') await button(/Use a sample transcript/).click();
    await button(/Daily mood check-in/).click();
    await button('Review summary draft').click();
    if (scenario === 'interrupt') {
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
      const staleStep = trace.locator('[data-state="abandoned"]');
      await staleStep.getByText('Observe', { exact: true }).waitFor();
      assert.equal(await staleStep.getByText('Execute', { exact: true }).count(), 0);
      await trace.getByText('Replan', { exact: true }).waitFor();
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
    if (scenario === 'continuity' || scenario === 'wave') {
      await button('Mark summary reviewed').click();
      await button(/^Review Record mood/i).click();
      await button('Add to my actions').click();
      await inspector.getByText('Review saved').waitFor();
      await button('Done').click();
      await page.getByText('Moodi', {exact: true}).first().click();
      if (scenario === 'wave') {
        await button('Ask Moodi').click();
        const input = page.getByRole('textbox', { name: 'Message Moodi' });
        async function send(message) {
          await input.fill(message);
          await input.press('Enter');
        }
        await send('I finished it');
        await page.getByText('Which action did you finish?', { exact: true }).waitFor();
        await inspector.getByText('Waiting for clarification', { exact: true }).waitFor();
        await send('I felt relieved today');
        await page.getByText('Would you like to record that as today’s mood check-in?', { exact: true }).waitFor();
        await button('Log mood').waitFor();
        await button('Not now').waitFor();
        await send('Yes please');
        await page.getByText(/how would you rate your mood from 0/).waitFor();
        await send('Four out of ten');
        await inspector.getByText('Waiting for a yes to the draft', { exact: true }).first().waitFor();
        await button('Save').click();
        await page.getByText('I logged today’s mood as 4/10.', { exact: true }).waitFor();
        await button(/^Mood logged\. 4\/10 · Today\. View$/).waitFor();
        await inspector.getByText('Replan', { exact: true }).first().waitFor();
        await inspector.getByText(/save_wave_mood\(\)/).waitFor();
        await inspector.getByText(/log_wave_mood\(\)/).waitFor();
        await inspector.getByText(/resolve_wave_match\(\)/).waitFor();
        await inspector.getByText('Only one action matched.', { exact: true }).waitFor();
        await inspector.getByText('Verify', { exact: true }).waitFor();
        await send('What did I rate it?');
        await page.getByText('You said: “Four out of ten”', { exact: true }).waitFor();
        await inspector.getByText(/log_wave_mood\(\)/).waitFor();
        await inspector.getByText('Waiting for clarification', { exact: true }).first().waitFor();
        await send('I called my sister');
        await page.getByText(/^That isn’t one of your current actions, so I haven’t logged it\./).waitFor();
        await button('Make a note').waitFor();
        await inspector.getByText('No matching action', { exact: true }).waitFor();
        await send('I just wanted to tell you');
        await page.getByText('Thanks for telling me.', { exact: true }).waitFor();
        const originalRun = page.waitForRequest(request =>
          request.method() === 'POST' && request.url().includes('/agent/wave/') &&
          request.postDataJSON().message === 'History check 26?');
        for (let index = 1; index <= 26; index++) {
          const replied = page.waitForResponse(response =>
            response.request().method() === 'POST' && response.url().includes('/agent/wave/') &&
            response.request().postDataJSON().message === `History check ${index}?`);
          await send(`History check ${index}?`);
          assert.equal((await replied).status(), 200);
          await page.getByRole('status', { name: 'Moodi is replying' }).waitFor({ state: 'detached' });
        }
        assert.equal(await page.getByText('History check 1?', { exact: true }).count(), 0);
        assert.equal(await page.getByText('History check 2?', { exact: true }).count(), 1);
        assert.equal(await page.getByText('History check 26?', { exact: true }).count(), 1);
        await inspector.getByText(/log_wave_mood\(\)/).waitFor();
        await page.clock.fastForward('05:01');
        await page.getByRole('log', { name: 'Chat with Moodi' }).waitFor({ state: 'detached' });
        await page.getByRole('group', { name: 'Suggestions' }).waitFor();
        assert.equal(await page.getByText(/I archived our last chat/).count(), 0);
        await page.getByRole('textbox', { name: 'Message Moodi' }).waitFor();
        assert.equal(await page.getByText('History check 26?', { exact: true }).count(), 0);
        await page.clock.setSystemTime(new Date());
        const freshRun = page.waitForRequest(request =>
          request.method() === 'POST' && request.url().includes('/agent/wave/') &&
          request.postDataJSON().message === 'History check 27?');
        await send('History check 27?');
        await page.getByText('I hear you.', { exact: true }).waitFor();
        const fresh = await freshRun;
        assert.notEqual(fresh.url(), (await originalRun).url());
        assert.deepEqual(fresh.postDataJSON().history, []);
        assert.equal(fresh.postDataJSON().sequence, 1);
        await button('Minimize Moodi').click();
        await button('Ask Moodi').click();
        await send('Prepare my next session');
        await button(/Pick a date/).click();
        await page.locator('[aria-current=date]').press('ArrowRight');
        await page.keyboard.press('Enter');
        await page.locator('input[type=time]').fill('14:00');
        await button('Save').click();
        await button('Edit summary').waitFor();
        await inspector.getByText('Brief ready', { exact: true }).waitFor();
        assert.deepEqual(errors, []);
        console.log('PASS Wave mood save, idle archive, fresh chat and next-session prep');
        return;
      }
      await page.getByText('Record mood', {exact: true}).first().click();
      await inspector.getByText('Waiting for a rating').waitFor();
      await inspector.getByText(/prepare_check_in\(\)/).waitFor();
      await inspector.getByText('Step 1', { exact: true }).waitFor();
      await page.locator('input[type=range]').first().press('ArrowLeft');
      await button('Continue').click();
      await inspector.getByText('Waiting for a reply').waitFor();
      await button('Skip question and review').click();
      await button('Finish check-in').click();
      await inspector.getByText('Check-in saved').waitFor();
      await page.getByText('Journey', {exact: true}).first().click();
      await button(/Next session.*Set date/).click();
      await button(/Pick a date/).click();
      await page.locator('[aria-current=date]').press('ArrowRight');
      await page.keyboard.press('Enter');
      await page.locator('input[type=time]').fill('14:00');
      await button('Save').click();
      await button(/Next session.*Prepare for session/).click();
      await button('Generate insights').click();
      await button('Edit summary').waitFor();
      await inspector.getByText('Brief ready').waitFor();
      await inspector.getByText('Only one rated day').waitFor();
      const replan = inspector.getByRole('listitem').filter({ hasText: 'Focus on experiences' });
      await replan.getByText('Replan', { exact: true }).waitFor();
      await replan.getByText('Observe', { exact: true }).waitFor();
      await inspector.getByText('Goal completed').waitFor();
      await inspector.getByText(/generate_brief\(\)/).waitFor();
      assert.equal(await inspector.locator('.agent-turn').count(), 1);
      assert.deepEqual(errors, []);
      console.log('PASS live check-in, skip, confirmation and single-day brief replan');
      return;
    }
    const step = inspector.getByRole('listitem').filter({ hasText: 'Check for duplicates' });
    for (const label of ['Step 1', 'Decide', 'Execute', 'Observe']) {
      await step.getByText(label, { exact: true }).waitFor();
    }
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
        assert.ok(layout.gap >= 24 && layout.right <= width, JSON.stringify({ viewport: width, ...layout }));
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
  try { await check(browser); await check(browser, 'interrupt'); await check(browser, 'continuity'); await check(browser, 'wave'); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
