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
    // Someone who said no is heard, not asked again. They can still ask for it themselves.
    await app.say('Actually, I still feel low');
    await app.chat().getByText('Thanks for telling me.', { exact: true }).waitFor();
    assert.deepEqual(await app.replies(), []);
    await app.say('Please log my mood');
    await page.getByText(/rate your mood/).waitFor();
    assert.equal((await entries()).length, 0);
    await app.say('Four out of ten');
    await app.draft('Mood check-in').getByText('4/10', { exact: true }).waitFor();
    assert.equal((await entries()).length, 0, 'A rating is not a yes to saving');
    const sent = app.posts.length;
    await button('Save').dblclick();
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

  // The messages from the live demo: every score is kept, the right action is found, and only Save writes anything.
  async maya(browser) {
    const app = await open(browser, 'maya', { seed: { actions: ['mood_energy', 'request', 'activity'] } });
    const { page, button, input, ids } = app;
    const entries = async () => (await app.api(`/actions/${ids.mood_energy}/entries`)).entries.filter(item => item.status === 'confirmed');
    const attempts = async () => (await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts;
    const request = async () => (await app.api('/actions?include_todos=true')).actions.find(item => item.id === ids.request);
    await app.launch();
    await app.say('Mood was 5 out of 10, and my energy was 3 out of 10.');
    const mood = app.draft('Mood check-in');
    await mood.getByText('5/10', { exact: true }).waitFor();
    await mood.getByText('3/10', { exact: true }).waitFor();
    await mood.getByText('Today · Not saved yet').waitFor();
    assert.deepEqual(await app.replies(), ['Save', 'Change it', 'Don’t save']);
    assert.deepEqual(await entries(), []);
    await app.fits('mood draft'); await app.shot('mood-draft');
    await button('Change it').click();
    await app.chat().getByText('What would you like to change?').waitFor();
    await app.say('My energy was 4');
    await mood.getByText('4/10', { exact: true }).waitFor();
    assert.deepEqual(await entries(), []);
    await button('Save').dblclick();
    await button(/^Mood logged\. Mood 5\/10 · Energy 4\/10 · Today\. View$/).waitFor();
    assert.deepEqual((await entries()).map(item => [item.values.mood_value, item.values.energy_value]), [[5, 4]]);

    await app.say('I did write the work-request example in my private notes. A colleague asked for an analysis and I said yes without checking the deadline; next time I could ask when it is actually needed.');
    const report = app.draft('Write a work-request example');
    await report.getByText('Completed', { exact: true }).waitFor();
    await report.getByText(/^A colleague asked .* actually needed\.$/).waitFor();
    assert.deepEqual((await request()).outcomes ?? [], []);
    await app.fits('to-do draft'); await app.shot('todo-draft');
    await button('Save').click();
    await button(/^Write a work-request example\. Completed · Today\. View$/).waitFor();
    assert.match((await request()).outcomes[0].note, /^A colleague asked/);

    const walk = 'I tried the walk today, but I only made it to the lobby for two minutes. I felt a little calmer for getting started, but didn’t go outside.';
    await app.say(walk);
    await app.draft('Take a five-minute walk').getByText('Partly completed', { exact: true }).waitFor();
    await app.draft('Take a five-minute walk').getByText('2 min', { exact: true }).waitFor();
    assert.deepEqual(await attempts(), []);
    await app.shot('walk-draft');
    // They say no, change their mind and report it again before Moodi has answered the no.
    let refused, answer;
    const asked = new Promise(done => { refused = done; });
    const held = new Promise(done => { answer = done; });
    await page.route(/\/wave\/[0-9a-f-]+$/, async route => { refused(); await held; return route.continue(); });
    await button('Don’t save').click();
    await asked;
    const sent = app.posts.length;
    await input.fill(walk);
    await input.press('Enter');
    assert.equal(await input.inputValue(), walk, 'Words typed during a reply stay in the box');
    setTimeout(answer, 200);
    await app.say(walk);
    await button('Save').waitFor();
    await app.chat().getByText('Of course. I’ll leave it unlogged.', { exact: true }).waitFor();
    assert.equal(app.posts.length, sent + 1, 'The second report is sent once, after the answer');
    assert.deepEqual(await attempts(), [], 'A new report is a new draft, not a yes to the old one');
    await button('Save').dblclick();
    const logged = button(/^Take a five-minute walk\. Partly completed · 2 min · Today\. View$/);
    await logged.waitFor();
    assert.equal(app.posts.length, sent + 2);
    await page.evaluate(() => getSelection().removeAllRanges());
    await logged.click();
    await page.getByRole('heading', { name: 'Activity check-in' }).waitFor();
    assert.equal((await attempts()).length, 1);
    await button(/^Done viewing/).click();
    // Journey says what happened. The instructions stay in the plan.
    await button(/^To-do, Write a work-request example, .*, A colleague asked/).waitFor();
    await button(/^Take a five-minute walk, Partly completed, .*, I tried the walk today/i).waitFor();
    assert.equal(await page.getByText(/words you would use/).count(), 0);
    await app.fits('journey'); await app.shot('journey');
    await button(/^Mood check-in, 5 out of 10/).click();
    await page.getByText('4 / 10', { exact: true }).waitFor();
    await app.shot('mood-detail');
    return app;
  },

  // Talking the way people do: no number, just sharing, another subject with something unsaved, a side question and a correction.
  async natural(browser) {
    const app = await open(browser, 'natural', { seed: { actions: ['mood_energy', 'activity'] } });
    const { button, ids } = app;
    const entries = async () => (await app.api(`/actions/${ids.mood_energy}/entries`)).entries.filter(item => item.status === 'confirmed');
    const attempts = async () => (await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts;
    const said = value => app.chat().getByText(value, { exact: typeof value === 'string' });
    await app.launch();
    await app.say('I’ve felt pretty low today.');
    await button('Log mood').waitFor();
    const asked = app.posts.length;
    await button('Log mood').dblclick();
    await said(/rate your mood/).waitFor();
    assert.equal(app.posts.length, asked + 1);
    await app.say('I’d rather not give a number');
    await said(/^That’s okay\. .* I haven’t logged one\.$/).waitFor();
    assert.deepEqual(await app.replies(), []);
    await app.say('I just wanted to tell someone I got through the team meeting.');
    await said('I’m glad you told me.').waitFor();
    assert.deepEqual(await app.replies(), [], 'Sharing is answered, not turned into a form');
    await app.fits('sharing'); await app.shot('sharing');
    // The planner cannot place these two. The app still hears them out, without listing the plan.
    await app.say('I just wanted to tell someone I got through the team meeting without freezing.');
    await said('Thanks for telling me.').waitFor();
    assert.deepEqual(await app.replies(), []);
    await app.say('I felt proud on the way home.');
    await said('Thanks for sharing.').waitFor();
    assert.deepEqual(await app.replies(), [], 'What they add is heard too');
    assert.deepEqual([await entries(), await attempts()], [[], []]);
    await app.shot('sharing-more');

    await app.say('Mood 5 out of 10, energy 3 out of 10. Omar cancelled on me.');
    await said(/^Thanks for telling me\. Does this look right\?/).waitFor();
    const mood = app.draft('Mood check-in');
    await mood.getByText('Omar cancelled on me', { exact: true }).waitFor();
    await app.say('I did take the walk, and felt lighter.');
    await said(/^I’ve set your mood check-in aside\. It isn’t saved yet\./).waitFor();
    const walk = app.draft('Take a five-minute walk');
    await walk.getByText('felt lighter', { exact: true }).waitFor();
    assert.deepEqual([await entries(), await attempts()], [[], []]);
    await app.fits('set aside'); await app.shot('set-aside');

    // Saving the walk saves only the walk. The check-in comes back under the receipt, next to its own buttons.
    // Its Save appears where the last one was, so a second tap that lands on it the moment it shows does nothing.
    const early = app.page.evaluate(() => new Promise(done => {
      const watch = new MutationObserver(() => {
        const save = [...document.querySelectorAll('[role=button][aria-label="Save"]')].at(-1);
        if (!save || !document.querySelector('[aria-label^="Take a five-minute walk. Completed"]')) return;
        watch.disconnect();
        save.click();
        done();
      });
      watch.observe(document.body, { childList: true, subtree: true });
    }));
    const before = app.posts.length;
    await button('Save').dblclick();
    await early;
    await said(/Your mood check-in is still here, not saved yet\.$/).waitFor();
    await app.page.waitForTimeout(300);
    assert.equal(app.posts.length, before + 1, 'One tap saves one thing');
    const receipt = button(/^Take a five-minute walk\. Completed · Today\. View$/);
    await receipt.waitFor();
    assert.deepEqual([(await entries()).length, (await attempts()).length], [0, 1]);
    assert.deepEqual(await app.replies(), ['Save', 'Change it', 'Don’t save']);
    const [saved, unsaved] = [await receipt.boundingBox(), await mood.boundingBox()];
    assert.ok(saved.y + saved.height <= unsaved.y, 'Nothing stands between a draft and the buttons that save it');
    await app.page.evaluate(() => getSelection().removeAllRanges());
    await app.fits('back again'); await app.shot('back-again');

    // Questions leave the draft where it is. The app answers from what is stored, and never with the planner's guess.
    for (const [question, reply] of [
      ['What does 10 mean again?', 'On your scale, 0 is very low and 10 is very good.'],
      ['Did it go through?', 'Your mood check-in isn’t saved yet.'],
      ['Did I do my walk?', 'You last logged “Take a five-minute walk” today, as complete.'],
      ['Who can see this?', 'That’s not something I can answer, but I’m glad you brought it up.'],
    ]) {
      await app.say(question);
      await said(reply).waitFor();
      await mood.getByText('5/10', { exact: true }).waitFor();
      assert.deepEqual(await app.replies(), ['Save', 'Change it', 'Don’t save']);
    }
    assert.equal(await app.chat().getByText(/Only you can see|went through/).count(), 0);
    await app.fits('side question'); await app.shot('side-question');
    await app.say('Mood was 4, not 5');
    await mood.getByText('4/10', { exact: true }).waitFor();
    await mood.getByText('3/10', { exact: true }).waitFor();
    await app.shot('corrected');
    await button('Save').dblclick();
    await button(/^Mood logged\. Mood 4\/10 · Energy 3\/10 · Today\. View$/).waitFor();
    assert.deepEqual((await entries()).map(item => [item.values.mood_value, item.values.energy_value]), [[4, 3]]);
    assert.equal((await attempts()).length, 1);
    await app.fits('all saved'); await app.shot('all-saved');
    return app;
  },

  // Something that is not in the plan: heard first, kept only on a yes, and theirs to change, bring up or delete.
  async note(browser) {
    const app = await open(browser, 'note', { seed: { actions: ['mood', 'activity'], session: 24 * 60 } });
    const { page, button, input } = app;
    const notes = async () => (await app.api('/journey-notes')).notes;
    await app.launch();
    // A question for a person, not for an app: no verdict, and a note only if they want one.
    await app.say('Was my boss unfair');
    await app.chat().getByText(/^That’s not something I can answer, .* I can keep it as a note for your next session/).waitFor();
    assert.deepEqual(await app.replies(), ['Make a note', 'Just sharing']);
    assert.equal(await app.chat().getByText(/cruel/).count(), 0);
    assert.deepEqual(await notes(), []);
    await app.fits('question'); await app.shot('question');
    await app.say('I just had a fight with my boyfriend.');
    await app.chat().getByText(/^I’m sorry that happened\. If you’d like, I can help you note/).waitFor();
    assert.deepEqual(await app.replies(), ['Make a note', 'Just sharing']);
    await app.fits('offer'); await app.shot('offer');
    await button('Just sharing').click();
    await app.chat().getByText('Of course. I haven’t saved anything.').waitFor();
    assert.deepEqual(await notes(), []);

    await app.say('Can you note that we argued about the trip?');
    const draft = app.draft('Note');
    await draft.getByText('we argued about the trip', { exact: true }).waitFor();
    await app.say('I felt hurt');
    await draft.getByText('I felt hurt', { exact: true }).waitFor();
    await app.fits('draft'); await app.shot('draft');
    await button('Change it').click();
    await page.getByPlaceholder('Write your note').waitFor();
    assert.equal(await input.inputValue(), 'we argued about the trip');
    assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Message Moodi');
    assert.deepEqual(await app.replies(), ['Don’t save']);
    await app.shot('change');
    await app.say('We argued about the trip, then we talked.');
    await draft.getByText('We argued about the trip, then we talked.', { exact: true }).waitFor();
    assert.deepEqual(await notes(), []);
    await button('Save').dblclick();
    await button('Note saved. Today. View').waitFor();
    assert.deepEqual((await notes()).map(note => [note.text, note.feeling, note.for_session]),
      [['We argued about the trip, then we talked.', 'I felt hurt', false]]);
    await page.evaluate(() => getSelection().removeAllRanges());
    await app.shot('receipt');
    await app.say('Please note that I slept badly before the exam');
    await button('Save').click();
    await button('Note saved. Today. View').nth(1).click();

    // The receipt opens that note, and the newest one leads.
    await page.getByRole('heading', { name: 'Note', exact: true }).waitFor();
    await page.getByRole('switch', { name: 'Bring up next session' }).waitFor();
    await app.shot('detail');
    await button('Done viewing note').click();
    const rows = page.getByRole('button', { name: /^Note, / });
    assert.deepEqual((await rows.evaluateAll(nodes => nodes.map(node => node.ariaLabel.split(', ').slice(2).join(', ')))),
      ['I slept badly before the exam', 'We argued about the trip, then we talked.']);
    await app.fits('journey'); await app.shot('journey');
    await rows.nth(0).click();
    await button('Edit note').click();
    await page.getByRole('textbox', { name: 'Note', exact: true }).fill('I slept badly before the exam on Tuesday.');
    await app.shot('edit');
    await button('Save changes').click();
    await page.getByRole('dialog').getByText('I slept badly before the exam on Tuesday.').waitFor();
    await button('Done viewing note').click();
    await button(/^Note, .*exam on Tuesday\.$/).waitFor();

    // Session prep offers both. Each one is off until they choose it, and their own single note stays separate.
    await button(/Prepare for session/).click();
    await page.getByRole('heading', { name: 'Your notes' }).waitFor();
    const choices = page.getByRole('switch', { name: /^Bring up: / });
    assert.deepEqual([await choices.count(), await choices.nth(0).isChecked(), await choices.nth(1).isChecked()], [2, false, false]);
    await button('Add something of your own').click();
    await page.getByRole('textbox', { name: 'Anything you’d like to add?' }).fill('My own reminder.');
    await button('Save note').click();
    await button('Edit note').waitFor();
    await choices.nth(1).click();
    await page.waitForFunction(() => document.querySelectorAll('[role=switch]')[1].checked);
    await assert.doesNotReject(async () => { for (let i = 0; !(await notes())[1].for_session; i++) assert.ok(i < 40); });
    // A second change straight away uses the note that was just saved.
    await choices.nth(1).click();
    await choices.nth(1).click();
    await choices.nth(0).scrollIntoViewIfNeeded();
    await app.fits('prep'); await app.shot('prep');
    await page.reload();
    await page.getByRole('heading', { name: 'Your notes' }).waitFor();
    assert.deepEqual([await choices.nth(0).isChecked(), await choices.nth(1).isChecked()], [false, true]);
    await page.getByText('My own reminder.', { exact: true }).waitFor();
    assert.deepEqual(app.generated, [], 'Notes never start or enter a summary by themselves');
    page.on('dialog', dialog => dialog.accept());
    await button(/exam on Tuesday\.$/).first().click();
    await button('Delete note').click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await button(/exam on Tuesday\.$/).waitFor({ state: 'detached' });
    assert.deepEqual((await notes()).map(note => [note.text, note.for_session]), [['We argued about the trip, then we talked.', true]]);
    return app;
  },

  // A later chat can bring back what was saved, as it reads now, and nothing that was only said or deleted.
  async recall(browser) {
    const app = await open(browser, 'recall', { seed: { actions: ['mood', 'activity'] } });
    const { page, button } = app;
    const ask = async (question, answer) => {
      await page.goto(origin + '/moodi'); // A reload starts a new chat with no earlier messages.
      await app.launch();
      await app.say(question);
      await app.chat().getByText(answer).waitFor();
      assert.deepEqual(app.posts.at(-1).history, []);
    };
    const missing = /^I couldn’t find that in what you’ve saved\./;
    await app.launch();
    await app.say('I just had a fight with my boyfriend.');
    await button('Just sharing').click();
    await app.chat().getByText('Of course. I haven’t saved anything.').waitFor();
    await app.say('Can you note that we argued about the trip?');
    await button('Save').click();
    await button('Note saved. Today. View').waitFor();

    await ask('What did I say about my boyfriend?', missing);
    await ask('What did I say about the trip?', /^Here’s what I found in what you’ve saved\.\s+Your note · \w+ \d+\s+• we argued about the trip$/);
    assert.deepEqual(await app.replies().catch(() => []), []);
    await app.fits('found'); await app.shot('found');
    await ask('What did we agree about the walk?', /In your plan now\s+• Take a five-minute walk/);
    await app.fits('plan'); await app.shot('plan');

    const [note] = (await app.api('/journey-notes')).notes;
    const response = await app.context.request.delete(`${origin}/api/journey-notes/${note.id}`,
      { headers: { 'X-Moodi-Workspace': app.workspace(), Origin: origin } });
    assert.equal(response.status(), 204);
    await ask('What did I say about the trip?', missing);
    await app.fits('missing'); await app.shot('missing');
    return app;
  },

  // Records that change while the chat is open. What was shown stays on screen, a follow-up reads what is true now,
  // and nothing Moodi showed or worded from a record goes back to it.
  async recallChanges(browser) {
    const app = await open(browser, 'recall-changes', { seed: { actions: ['mood'] } });
    const { button } = app;
    const headers = { 'X-Moodi-Workspace': app.workspace(), Origin: origin };
    const notes = `${origin}/api/journey-notes/`;
    const keep = async words => {
      await app.say(`Can you note that ${words}?`);
      await button('Save').click();
      await button('Note saved. Today. View').waitFor();
      return (await app.api('/journey-notes')).notes.find(note => note.text === words);
    };
    const sent = () => JSON.stringify(app.posts.at(-1).history);
    await app.launch();
    const first = await keep('we argued about the trip');
    await app.page.goto(origin + '/moodi');
    await app.launch();

    await app.say('What did I say about the trip?');
    await app.chat().getByText(/• we argued about the trip$/).waitFor();
    const edited = await app.context.request.put(notes + first.id, { headers, data: { text: 'we made up on the way home', expected_revision: first.revision } });
    assert.equal(edited.status(), 200);
    await app.say('When was that?');
    await app.chat().getByText(/• we made up on the way home$/).waitFor();
    assert.equal(await app.chat().getByText(/we argued about the trip/).count(), 1, 'What was shown stays as it was');
    assert.deepEqual(app.posts.at(-1).history.at(-1), { role: 'assistant', text: 'Moodi used saved records here.' });
    assert.doesNotMatch(sent(), /argued|made up/);
    await app.fits('edited'); await app.shot('edited');

    await app.say('Was I too harsh on the way home?');
    await app.chat().getByText('That’s not something I can answer, but I’m glad you brought it up.').waitFor();
    await app.say('Hello there');
    await app.chat().getByText('Thanks for telling me. I’m here to listen.').waitFor();
    assert.doesNotMatch(sent(), /argued|made up/);

    await app.say('What did I say about the way home?');
    await app.chat().getByText(/• we made up on the way home$/).nth(1).waitFor();
    assert.equal((await app.context.request.delete(notes + first.id, { headers })).status(), 204);
    await app.say('When was that?');
    await app.chat().getByText('What I found then has since been changed or deleted.').waitFor();
    assert.doesNotMatch(sent(), /made up/);
    await app.fits('deleted'); await app.shot('deleted');
    await app.say('What did I say about the way home?');
    await app.chat().getByText(/^I couldn’t find that in what you’ve saved\./).waitFor();
    return app;
  },

  // The chat that went wrong in the final live check: the deleted note was replaced by an unrelated practice.
  // The fixture's planner refuses both follow-ups, so they only work when no model is asked.
  async recallSleep(browser) {
    const app = await open(browser, 'recall-sleep', { seed: { actions: ['mood', 'practice'] } });
    const { button, page } = app;
    const headers = { 'X-Moodi-Workspace': app.workspace(), Origin: origin };
    const notes = `${origin}/api/journey-notes/`;
    const words = 'reading on paper in the kitchen made me drowsy after an hour of lying awake';
    const edited = 'reading a paperback in the hallway made me sleepy after an hour awake';
    await app.launch();
    await app.say(`Can you note that ${words}?`);
    await button('Save').click();
    await button('Note saved. Today. View').waitFor();
    const [note] = (await app.api('/journey-notes')).notes;
    await page.goto(origin + '/moodi');
    await app.launch();

    await app.say('Can you bring back that thing that helped when I couldn’t fall asleep?');
    await app.chat().getByText(new RegExp(`^Here’s the closest I found in what you’ve saved\\.[^•]+• ${words}$`)).waitFor();
    assert.equal((await app.context.request.put(notes + note.id,
      { headers, data: { text: edited, expected_revision: note.revision } })).status(), 200);
    await app.say('When was that?');
    await app.chat().getByText(new RegExp(`^Here’s what I found in what you’ve saved\\.\\s+Your note · \\w+ \\d+\\s+• ${edited}$`)).waitFor();
    await app.fits('edited'); await app.shot('edited');

    assert.equal((await app.context.request.delete(notes + note.id, { headers })).status(), 204);
    await app.say('Can you show me that again?');
    await app.chat().getByText('What I found then has since been changed or deleted.').waitFor();
    await app.say('What else?');
    await app.chat().getByText('That’s everything I found about that in what you’ve saved.').waitFor();
    assert.equal(await app.chat().getByText(/breathing/i).count(), 0, 'Nothing stands in for the deleted note');
    assert.doesNotMatch(JSON.stringify(app.posts.at(-1).history), /kitchen|hallway/);
    await app.fits('deleted'); await app.shot('deleted');
    return app;
  },

  // A recording deleted on this device is no longer brought up, in this chat or a later one.
  async recallDeletedSession(browser) {
    const app = await open(browser, 'recall-deleted-session', { permissions: ['microphone'] });
    const { page, button } = app;
    const headers = { 'X-Moodi-Workspace': app.workspace(), Origin: origin };
    const question = 'What did my therapist and I agree about the garden?';
    const generated = page.waitForResponse(response => /\/api\/recordings\/[^/]+\/insights$/.test(new URL(response.url()).pathname) && response.ok());
    await app.launch();
    await button('Record a session').click();
    await page.getByRole('checkbox', { name: 'Everyone agrees to be recorded' }).check();
    await button('Start recording').click();
    await page.getByLabel(/Recorded duration 00:0[1-9]/).waitFor();
    await button('End recording').click();
    const id = new URL((await generated).url()).pathname.split('/')[3];
    await button('Review summary draft').waitFor();
    const draft = await app.api(`/recordings/${id}/insights`);
    const lines = draft.result.sections.flatMap(section => section.bullets);
    const items = lines.map((line, index) => index
      ? { item_id: line.item_id, disposition: 'retained', displayed_text: line.text }
      : { item_id: line.item_id, disposition: 'edited', displayed_text: 'We talked about the garden.' });
    const review = await app.context.request.put(`${origin}/api/recordings/${id}/insights/review`,
      { headers, data: { draft_id: draft.draft_id, source_version: draft.source_version, items } });
    assert.equal(review.status(), 200, await review.text());
    await app.say(question);
    await app.chat().getByText(/• We talked about the garden\.?$/).waitFor();

    await button('Review summary draft').click();
    await page.waitForURL(/\/session\//);
    const remove = async () => {
      page.once('dialog', dialog => dialog.accept());
      await button('Delete recording').click();
    };
    // An ordinary recording keeps its audio, export and delete controls. Only a sample goes without them.
    await page.getByRole('heading', { name: 'Recording', exact: true }).waitFor();
    await button('Play recording').waitFor();
    await button('Recording options').click();
    await button('Export recording').waitFor();
    await page.route(/\/api\/recordings\/[0-9a-f-]+$/, route => route.abort());
    await remove();
    await page.getByRole('alert').getByText('Moodi couldn’t be reached. Nothing was deleted. Please try again.').waitFor();
    await app.shot('offline');
    await page.unroute(/\/api\/recordings\/[0-9a-f-]+$/);
    await remove();
    await button('Delete recording').waitFor({ state: 'detached' });

    await button('Back to Moodi').click();
    await button('Not now').click();
    await app.input.waitFor();
    await app.say('When was that?');
    await app.chat().getByText('What I found then has since been changed or deleted.').waitFor();
    assert.doesNotMatch(JSON.stringify(app.posts.at(-1).history), /We talked about the garden/);
    await page.goto(origin + '/moodi');
    await app.launch();
    await app.say(question);
    await app.chat().getByText(/^I couldn’t find that in what you’ve saved\./).waitFor();
    await app.fits('gone'); await app.shot('gone');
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
    await app.answered();
    assert.deepEqual((await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts, []);
    // The same activity from the tools: its question comes into view, not behind the menu.
    await button('Open tools').click();
    await page.getByRole('group', { name: 'Tools' }).getByRole('button', { name: /five-minute walk/i }).click();
    await button('Finished').waitFor();
    await button('Open tools').waitFor();
    await button('Don’t log it').click();
    await button('Finished').waitFor({ state: 'detached' });
    await app.answered();
    await button('Minimize Moodi').click();
    await button(/^Take a five-minute walk/).click();
    await button('Finished').click();
    await button('Save').waitFor();
    await app.say('I walked for ten minutes and felt a bit calmer.');
    await app.draft('Take a five-minute walk').getByText('10 min', { exact: true }).waitFor();
    assert.deepEqual((await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts, []);
    await button('Save').click();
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
    await app.draft('Send the form').waitFor();
    await button('Save').click();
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
    await button('Save').waitFor();
    let lose = true;
    await page.route(/\/wave\/[0-9a-f-]+$/, async route => {
      if (!lose) return route.fallback();
      lose = false;
      await route.fetch();
      return route.abort();
    });
    await button('Save').click();
    await button('Try again').click();
    await button(/^Take a five-minute walk\. Completed/).waitFor();
    assert.equal(app.posts.at(-1).sequence, app.posts.at(-2).sequence);
    assert.equal((await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts.length, 1);
    assert.equal(await app.chat().getByText('Save', { exact: true }).count(), 1);
    return app;
  },

  // Reading older messages is never interrupted, and long words wrap on the smallest phone with a keyboard up.
  async scrolling(browser) {
    const app = await open(browser, 'scrolling', { width: 320, height: 568 });
    const { page, button, input } = app;
    await app.launch();
    for (const index of [1, 2, 3]) {
      await app.say(`A long story, part ${index}. ` + 'It was hard and it went on for quite some time. '.repeat(3).trim());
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
    const upload = Promise.withResolvers();
    const transcribe = Promise.withResolvers();
    await page.route('**/api/recordings', async route => {
      if (route.request().method() === 'POST') await upload.promise;
      await route.continue();
    });
    await page.route('**/api/recordings/*/transcription', async route => {
      if (route.request().method() === 'POST') await transcribe.promise;
      await route.continue();
    });
    await button('End recording').click();
    await page.getByRole('status').filter({ hasText: 'Uploading your recording…' }).waitFor();
    upload.resolve();
    await page.getByRole('status').filter({ hasText: 'Preparing the transcript…' }).waitFor();
    transcribe.resolve();
    await input.waitFor();
    await button('Review summary draft').waitFor();
    assert.equal(await button('New recording').count(), 0);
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
    await button(/Low mood/).click();
    await button('Review summary draft').waitFor();
    await app.say('Hello there');
    await page.getByText('Thanks for telling me. I’m here to listen.').waitFor();
    await button('Review summary draft').waitFor();
    await app.fits('handoff'); await app.shot('handoff');
    assert.equal(await button('New session').count(), 0);
    await button('Open tools').click();
    await button('Record a session').click();
    await button('Start recording').waitFor();
    await button('Not now').click();
    await button('Review summary draft').click();
    await page.waitForURL(/\/session\//);
    return app;
  },

  // An activity reminder: a grounded opening, nothing saved until someone says how it went, and one save.
  async reminder(browser) {
    const app = await open(browser, 'reminder', { seed: { actions: ['activity'], remind: ['activity'] } });
    const { button, ids } = app;
    const attempts = async () => (await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts;
    await button(/^Open Activity/).waitFor();
    await app.shot('card');
    assert.equal(app.posts.length, 0, 'A reminder that nobody opened never reaches Moodi');
    await button(/^Open Activity/).dblclick();
    await button('Finished').waitFor();
    await app.chat().getByText(/^Take a five-minute walk\s+Fresh air tends to clear your head\. Ready for it\? Let me know how it goes\.$/).waitFor();
    assert.deepEqual(await app.replies(), ['Finished', 'Did part of it', 'Skipped it', 'Open activity']);
    assert.equal(app.posts.length, 1);
    const { reminder, message, history } = app.posts[0];
    assert.deepEqual([Object.keys(reminder).sort(), reminder.kind, reminder.action_id, message, history],
      [['action_id', 'kind', 'local_date', 'reminder_id', 'time_zone'], 'activity', ids.activity, 'Open reminder', []]);
    assert.deepEqual([await attempts(), app.opened], [[], []]);
    await app.fits('opening'); await app.shot('opening');
    // The question waits when Moodi is closed, and the card does not come back.
    await button('Minimize Moodi').click();
    await app.input.waitFor({ state: 'detached' });
    assert.equal(await button(/^Open Activity/).count(), 0);
    await button('Ask Moodi').click();
    await button('Finished').click();
    await button('Save').waitFor();
    assert.deepEqual(await attempts(), []);
    await button('Save').dblclick();
    await button(/^Take a five-minute walk\. Completed · Today\. View$/).waitFor();
    assert.equal((await attempts()).length, 1);
    assert.deepEqual((await app.api('/reminders')).reminders, []);
    await app.page.evaluate(() => getSelection().removeAllRanges());
    await app.shot('receipt');
    return app;
  },

  // A check-in reminder: the prepared entry stays untouched until Check in, then the guided screen opens it.
  async reminderMood(browser) {
    const app = await open(browser, 'reminder-mood', { seed: { actions: ['mood'], remind: ['mood'] } });
    const { page, button, ids } = app;
    const entries = async () => (await app.api(`/actions/${ids.mood}/entries`)).entries;
    // Home keeps its own button for the same check-in.
    await page.locator('.moodi-reminder-open').click();
    await button('Check in').waitFor();
    await app.chat().getByText('Take a moment to notice how today went.').waitFor();
    assert.deepEqual(await app.replies(), ['Check in']);
    assert.deepEqual([await entries(), app.opened], [[], []]);
    await app.fits('opening'); await app.shot('opening');
    const [{ card }] = (await app.api('/reminders')).reminders;
    await button('Check in').click();
    await page.getByText('How did today feel?').waitFor();
    assert.deepEqual((await entries()).map(entry => [entry.id, entry.status]), [[card.entry_id, 'draft']]);
    assert.equal(app.posts.length, 1);
    await app.shot('guided');
    return app;
  },

  // A practice reminder on the smallest phone leads with the practice itself, for the same day.
  async reminderPractice(browser) {
    const app = await open(browser, 'reminder-practice', { width: 320, height: 640, seed: { actions: ['practice'], remind: ['practice'] } });
    const { button, ids } = app;
    await button(/^Open Practice/).click();
    await button('Practice now').waitFor();
    assert.deepEqual(await app.replies(), ['Practice now', 'Finished', 'Did part of it', 'Skipped it']);
    await app.fits('opening'); await app.shot('opening');
    await button('Practice now').click();
    await button('Breathe with Moodi').waitFor();
    assert.equal(app.opened.length, 1);
    assert.deepEqual((await app.api(`/actions/${ids.practice}/practice-attempts`)).attempts, []);
    return app;
  },

  // A To-do reminder on a desktop shows what it would save, and saves on the tap after that.
  async reminderTodo(browser) {
    const app = await open(browser, 'reminder-todo', { width: 1280, height: 900, seed: { actions: ['todo'], remind: ['todo'] } });
    const { button, ids } = app;
    const todo = async () => (await app.api('/actions?include_todos=true')).actions.find(item => item.id === ids.todo);
    await button(/^Open To-do/).click();
    await button('Left it undone').waitFor();
    assert.deepEqual(Object.keys(app.posts[0].reminder).sort(), ['action_id', 'kind', 'reminder_id'], 'A one-off has no day of its own');
    assert.equal((await todo()).completed_at, null);
    await app.fits('opening'); await app.shot('opening');
    await button('Finished').click();
    await app.draft('Send the form').getByText('Completed', { exact: true }).waitFor();
    assert.equal((await todo()).completed_at, null);
    await app.shot('draft');
    await button('Save').click();
    await button(/^Send the form\. Completed/).waitFor();
    assert.ok((await todo()).completed_at);
    return app;
  },

  // A session reminder prepares the person. Opening the page never starts a new summary by itself.
  async reminderSession(browser) {
    const app = await open(browser, 'reminder-session', { seed: { session: 20 * 60, remind: ['session'] } });
    const { page, button } = app;
    await button(/^Open pre-session summary/).click();
    await button('Prepare for session').waitFor();
    await app.chat().getByText(/^Your next session is (today|tomorrow)\. Take a moment/).waitFor();
    assert.match(page.url(), /\/moodi$/);
    await app.fits('opening'); await app.shot('opening');
    await button('Prepare for session').click();
    await page.waitForURL(origin + '/journey/pre-session-insights');
    await app.input.waitFor({ state: 'detached' });
    assert.deepEqual([app.generated, app.posts.length], [[], 1]);
    return app;
  },

  // When the chat is off, too old or failing, the guided screen logs the same reminder and the chat stays clean.
  async reminderGuided(browser) {
    for (const [name, status] of [['off'], ['old', 422], ['failing', 500], ['lost', 0]]) {
      const app = await open(browser, 'reminder-guided-' + name, { unavailable: name === 'off',
        seed: { actions: ['activity'], remind: ['activity'] } });
      const { page, button, ids } = app;
      if (status !== undefined) await page.route(/\/wave\/[0-9a-f-]+$/, route => status ? route.fulfill({ status, json: {} }) : route.abort());
      await button(/^Open Activity/).waitFor();
      const day = (await app.api('/reminders')).reminders[0].card.local_date;
      await button(/^Open Activity/).click();
      await button('Continue with this activity').waitFor();
      assert.equal(await app.input.count(), 0, 'The guided screen, not the chat');
      assert.deepEqual([app.opened.length, app.posts.length], [1, name === 'off' ? 0 : 1]);
      assert.deepEqual((await app.api(`/actions/${ids.activity}/activity-attempts`)).attempts, []);
      await app.shot('guided');
      await button('Continue with this activity').click();
      await button('No set time').click();
      await button('Log how it went').click();
      await button('Completed').click();
      await button('Continue').click();
      await button('Skip this question').click();
      await button('Save outcome').click();
      await button('Done').click();
      const { attempts } = await app.api(`/actions/${ids.activity}/activity-attempts`);
      assert.deepEqual(attempts.map(item => [item.status, item.relevant_date]), [['confirmed', day]]);
      assert.deepEqual((await app.api('/reminders')).reminders, []);
      await page.unroute(/\/wave\/[0-9a-f-]+$/);
      await app.launch();
      assert.equal(await button('Try again').count(), 0);
      assert.equal(await app.chat().count(), 0);
      assert.deepEqual(app.errors, []);
      await app.context.close();
    }
    return open(browser, 'reminder-guided-end');
  },

  // Dismissing says nothing to Moodi. A reminder that stopped applying offers nothing, before or after it was opened.
  async reminderStale(browser) {
    const app = await open(browser, 'reminder-stale', { seed: { actions: ['activity', 'practice'], remind: ['activity', 'practice'] } });
    const { page, button, ids } = app;
    const pause = enabled => page.evaluate(async ([workspace, value]) => (await fetch('/api/reminders/preferences/actions', { method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Moodi-Workspace': workspace }, body: JSON.stringify({ enabled: value }) })).status,
    [app.workspace(), enabled]);
    const first = button(/^Open (Activity|Practice)/);
    await first.waitFor();
    const dismissed = await first.textContent();
    await button('Dismiss reminder').click();
    await page.waitForFunction(old => {
      const next = document.querySelector('.moodi-reminder-open');
      return next && next.textContent !== old;
    }, dismissed);
    assert.deepEqual([app.posts, app.opened], [[], []]);

    // Opened in the chat, then switched off before the guided screen is chosen.
    await first.click();
    const screen = button(/^(Open activity|Practice now)$/);
    await screen.waitFor();
    assert.equal(await pause(false), 200);
    await screen.click();
    await page.getByRole('alert').getByText('That reminder has passed or changed.').waitFor();
    assert.equal(app.opened.length, 0);
    await app.fits('changed'); await app.shot('changed');

    // The server also refuses the reference itself, with no choices to tap.
    const reply = await page.evaluate(async ([workspace, body]) => (await fetch('/api/wave/' + crypto.randomUUID(), { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Moodi-Workspace': workspace }, body: JSON.stringify(body) })).json(),
    [app.workspace(), { ...app.posts[0], sequence: 1 }]);
    assert.deepEqual([reply.message, reply.offer], ['That reminder has passed or changed, so I haven’t logged anything.', null]);
    for (const [kind, path] of [['activity', 'activity-attempts'], ['practice', 'practice-attempts']]) {
      assert.deepEqual((await app.api(`/actions/${ids[kind]}/${path}`)).attempts, []);
    }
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
