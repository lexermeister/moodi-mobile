// Run against the temporary, offline tests.web_review fixture only (MOODI_REVIEW_INLINE=1).
// Check-ins that open inside the chat: they keep the conversation, save once, and leave a receipt from the stored record.
// Every person, action and reply here is fictional. No model is called.
const assert = require('node:assert/strict');
const { dinner, open, ownWords, run, savedCheckIn, zone } = require('./wave_review_page.cjs');

const question = 'What do you think shaped your mood today?';
const small = { width: 320, height: 640 };
const desktop = { width: 1280, height: 900 };
const support = 'I\'m glad you told me. Please contact a trusted friend or family member. If nobody is available, seek urgent mental ' +
  'health care. If you might hurt yourself, call emergency services now (UAE ambulance: 998).';
const urgentDisclosure = 'I want to hurt myself right now.';

/** The stored records, and every request the app made for them. */
function records(app) {
  const { ids, page } = app;
  const calls = [];
  page.on('request', request => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) calls.push(`${request.method()} ${pathname}`);
  });
  const mood = ids.mood ?? ids.mood_energy ?? ids.mood_full;
  return {
    count: pattern => calls.filter(call => pattern.test(call)).length,
    moods: async () => (await app.api(`/actions/${mood}/entries`)).entries,
    practices: async () => (await app.api(`/actions/${ids.practice}/practice-attempts`)).attempts,
    todo: async () => (await app.api('/actions?include_todos=true')).actions.find(item => item.id === ids.todo),
  };
}
/** Sets a rating with the keyboard, the way the slider is meant to work without a mouse. */
async function rate(page, label, value) {
  const slider = page.getByRole('slider', { name: label, exact: true });
  await slider.focus();
  await page.keyboard.press('Home');
  for (let step = 0; step < value; step++) await page.keyboard.press('ArrowRight');
  assert.equal(await slider.getAttribute('aria-valuetext'), `${value} out of 10`);
}
/** Presses at a person's pace. A second press that lands right after the first is dropped as a double tap. */
async function tap(app, name) {
  await app.button(name).click();
  await app.page.waitForTimeout(450);
}
async function supportCard(app, urgent) {
  const card = app.page.getByRole('group', { name: 'Reach human support' });
  await card.getByRole('button', { name: 'Get emergency help, 998, UAE ambulance' }).waitFor();
  await card.getByRole('button', { name: 'Share a message with someone you trust' }).waitFor();
  await app.page.getByText(urgent ? /^Please call emergency services now and ask/ : /^Please reach out to someone you trust\. If you might hurt yourself/).waitFor();
  assert.equal(await card.count(), 1);
  assert.equal(await app.button('Save').count(), 0);
  assert.equal(await app.button('Finish check-in').count(), 0);
  return card;
}
async function homeReflection(app) {
  await tap(app, /^Record mood\./);
  await mood(app).waitFor();
  await rate(app.page, 'Whole-day mood', 2);
  await tap(app, 'Continue');
  await tap(app, 'Continue');
}
/** Each new question comes to the end of the chat, with its answers in reach. */
async function atEnd(app) {
  await app.page.waitForTimeout(250);
  const left = await app.chat().evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight);
  assert.ok(left <= 1, `The end is ${left}px away`);
}
const mood = app => app.page.getByRole('slider', { name: 'Whole-day mood' });
/** From an empty chat to Moodi's first question, with only the mood rated. */
async function askedOnce(app) {
  await app.launch();
  await suggestion(app, 'Record my mood').click();
  await mood(app).waitFor();
  await rate(app.page, 'Whole-day mood', 9);
  await tap(app, 'Continue');
  await tap(app, 'Skip');
  await app.chat().getByText(question).waitFor();
}
const suggestion = (app, name) => app.page.getByRole('group', { name: 'Suggestions' }).getByRole('button', { name });
const receipt = app => app.chat().getByRole('button', { name: /View$/ });
async function fromTools(app, name) {
  await app.button('Open tools').click();
  await app.page.getByRole('group', { name: 'Tools' }).getByRole('button', { name }).click();
}
/** Nothing is left to press a second time, and the words before the check-in are still there. */
async function closed(app, before) {
  for (const label of ['Save', 'Continue', 'Finish later', 'Not now', 'Skip']) assert.equal(await app.button(label).count(), 0, label);
  assert.equal(await app.page.getByRole('slider').count(), 0);
  if (before) await app.chat().getByText(before, { exact: true }).waitFor();
  await app.input.waitFor();
}
async function hello(app) {
  await app.launch();
  await app.say('Hello');
  await app.chat().getByText('Thanks for telling me. I’m here to listen.').waitFor();
  await app.answered();
}
/** Whole on screen, not only somewhere in the scroll. */
async function inView(app, text) {
  const box = await app.chat().getByText(text).last().boundingBox();
  const log = await app.chat().boundingBox();
  assert.ok(box && box.y >= log.y - 1 && box.y + box.height <= log.y + log.height + 1, `Not in view: ${text}`);
}

// The whole mood check-in, after a conversation that has to survive it.
const moodFlow = (name, size) => async browser => {
  const app = await open(browser, `mood-${name}`, { ...size, seed: { actions: ['mood_full'] } });
  const { page, button } = app;
  const { moods, count } = records(app);
  await hello(app);
  await fromTools(app, /^Record my mood|^Record mood/);
  await mood(app).waitFor();
  assert.equal(app.posts.length, 1, 'Opening a check-in asks Wave nothing');
  assert.equal(await page.getByRole('heading', { name: 'How do you feel today?' }).count(), 0, 'Not the guided screen');
  await app.chat().getByText('How do you feel today?').waitFor();
  assert.equal(await button('Continue').isDisabled(), true, 'Nothing is rated for the person');
  await atEnd(app); await app.fits('slider'); await app.shot('1-slider');
  await rate(page, 'Whole-day mood', 6);
  await app.shot('2-rated');
  await tap(app, 'Continue');
  await app.chat().getByText('Want to rate these too?').waitFor();
  await atEnd(app); await app.fits('optional'); await app.shot('3-optional');
  await rate(page, 'Energy', 3);
  await tap(app, 'Continue');
  await app.chat().getByText(question).waitFor();
  assert.equal(await app.page.getByRole('textbox', { name: 'Message Moodi' }).getAttribute('placeholder'), 'Answer Moodi');
  assert.equal(count(/\/prepare$/), 1, 'Prepared once');
  assert.equal(count(/\/reflect$/), 1, 'Asked once');
  await inView(app, question);
  await atEnd(app); await app.fits('question'); await app.shot('4-question');
  await app.say('Work was long, but a friend called.');
  await app.chat().getByText('Work was long, but a friend called.').waitFor();
  await app.chat().getByText('How did it feel when you came back inside?').waitFor();
  assert.equal(count(/\/reflect$/), 2);
  assert.equal(app.posts.length, 1, 'An answer to the check-in is not a chat message');
  await tap(app, 'Skip');
  await button('Save').waitFor();
  await app.draft('Mood check-in').getByText('6/10').waitFor();
  assert.deepEqual((await moods()).map(entry => entry.status), ['draft'], 'Nothing is logged before Save');
  assert.equal(await receipt(app).count(), 0);
  await page.waitForTimeout(700);
  await atEnd(app); await app.fits('review'); await app.shot('5-review');
  await button('Save').dblclick();
  await receipt(app).waitFor();
  assert.match(await receipt(app).getAttribute('aria-label'), /^Mood logged\. Mood 6\/10 · Energy 3\/10 · Today\. View$/);
  assert.equal(count(/\/confirm$/), 1);
  const [saved, ...others] = await moods();
  assert.deepEqual([saved.status, saved.values.mood_value, saved.values.energy_value, others.length], ['confirmed', 6, 3, 0]);
  assert.deepEqual(saved.values.reflection_answers.map(item => item.answer), ['Work was long, but a friend called.']);
  await closed(app, 'Hello');
  await app.fits('receipt'); await app.shot('6-receipt');
  // The conversation simply goes on.
  await app.say('Hello again');
  await app.answered();
  assert.equal(app.posts.length, 2);
  assert.doesNotMatch(JSON.stringify(app.posts[1].history), /friend called|6\/10/, 'The check-in stays out of the chat history');
  await receipt(app).click();
  await page.getByRole('heading', { name: 'Journey' }).waitFor();
  await app.shot('7-journey');
  return app;
};

const guide = app => app.page.getByRole('dialog', { name: 'Breathe with Moodi' });
/** The slider in its own card: one question, its two ends in words, and no number in the middle. */
async function oneQuestion(app, label) {
  const sliders = app.page.getByRole('slider');
  assert.deepEqual(await sliders.evaluateAll(nodes => nodes.map(node => [node.ariaLabel, node.getAttribute('aria-valuetext')])), [[label, 'Not rated']]);
  assert.equal(await sliders.getAttribute('aria-description'), '0 is Very tense. 10 is Very relaxed.');
  // Journey's chart is on the page behind it, so only the slider's own card is read.
  const card = await sliders.evaluate(node => {
    let card = node;
    while (!/Very relaxed/.test(card.innerText ?? '')) card = card.parentElement;
    return card.innerText.split('\n').filter(Boolean);
  });
  assert.deepEqual(card, [label, 'Not rated', '0 · Very tense', '10 · Very relaxed']);
}
/** Breathes for a few seconds, then stops. */
async function breatheAndStop(app, shot) {
  await app.page.getByRole('img', { name: 'Round 1 of 8' }).waitFor({ timeout: 20000 });
  // Early in the side, while its words are up.
  await app.page.waitForTimeout(1200);
  await app.shot(shot);
  await app.page.waitForTimeout(1800);
  await tap(app, 'Pause');
  await tap(app, 'Finish here');
  await guide(app).waitFor({ state: 'detached' });
}
const rated = 'How you felt. Before, relaxed 3 out of 10. After, relaxed 6 out of 10. Change';
async function journeyRatings(page) {
  await page.getByRole('heading', { name: 'How you felt' }).last().waitFor();
  await page.getByLabel('Before, relaxed 3 out of 10', { exact: true }).last().waitFor();
  await page.getByLabel('After, relaxed 6 out of 10', { exact: true }).last().waitFor();
  await page.getByText('0 · Very tense', { exact: true }).last().waitFor();
  assert.equal(await page.getByText('Recalled', { exact: true }).count(), 0, 'It was rated before the breath');
}

const practiceFlow = (name, size) => async browser => {
  const app = await open(browser, `breathing-${name}`, { ...size, seed: { actions: ['practice'] } });
  const { page, button } = app;
  const { practices, count } = records(app);
  await hello(app);
  await fromTools(app, /breathing/i);
  await app.chat().getByText('Your plan has 2 minutes of box breathing. Start when you’re ready.').waitFor();
  assert.deepEqual([app.posts.length, await practices()], [1, []], 'Looking at it starts nothing');
  await atEnd(app); await app.fits('start'); await app.shot('1-start');
  await tap(app, 'Start breathing practice');
  await app.chat().getByText('Before we start, how do you feel?').waitFor();
  assert.equal(await guide(app).count(), 0, 'The question comes before the breath');
  await oneQuestion(app, 'Before breathing');
  await page.waitForTimeout(350);
  await atEnd(app); await app.fits('before'); await app.shot('2-before');
  await rate(page, 'Before breathing', 3);
  await app.shot('3-before-rated');
  assert.deepEqual(await practices(), [], 'A rating alone stores nothing');
  await tap(app, 'Start breathing');
  await guide(app).waitFor();
  await breatheAndStop(app, '4-guide');
  const question = app.chat().getByText(/^You did \d+ sec\. How do you feel now\?$/);
  const [, asked] = (await question.textContent()).match(/(\d+)/);
  await app.chat().getByText('3/10', { exact: true }).waitFor();
  await oneQuestion(app, 'After breathing');
  const [draft, ...more] = await practices();
  assert.deepEqual([draft.status, draft.outcome, draft.tension_before, draft.tension_after, draft.before_rating_retrospective, more.length],
    ['draft', 'stopped_early', 7, null, false, 0], 'Stored as tension, with nothing made up for after');
  await atEnd(app); await app.fits('after'); await app.shot('5-after');
  await rate(page, 'After breathing', 6);
  await tap(app, 'Continue');
  await app.chat().getByText('6/10', { exact: true }).waitFor();
  await app.chat().getByText('Does this look right?').waitFor();
  assert.equal(await page.getByRole('slider').count(), 0, 'Neither rating is asked for again');
  await button(rated).waitFor();
  await button('Outcome, Stopped early. Change').waitFor();
  assert.ok((await practices()).every(item => item.status === 'draft'), 'The guide logs nothing by itself');
  await page.waitForTimeout(350);
  await atEnd(app); await app.fits('result'); await app.shot('6-check');
  // What the timer suggests can be corrected.
  await tap(app, 'Outcome, Stopped early. Change');
  await page.getByRole('radio', { name: 'Partly completed' }).click();
  await button('Outcome, Partly completed. Change').waitFor();
  await page.getByRole('textbox', { name: 'Add a note (optional)' }).fill('Calmer after a few rounds.');
  await button('Save').dblclick();
  await receipt(app).waitFor();
  const [saved, ...others] = await practices();
  assert.deepEqual([saved.status, saved.outcome, saved.actual_minutes, saved.notes, others.length],
    ['confirmed', 'partly_completed', 0.5, 'Calmer after a few rounds.', 0]);
  assert.deepEqual([saved.tension_before, saved.tension_after, saved.before_rating_retrospective], [7, 4, false]);
  assert.ok(saved.timer_used && saved.timer_elapsed_seconds >= 2 && saved.timer_elapsed_seconds < 20, `Measured ${saved.timer_elapsed_seconds}s`);
  // Every place gives the timer's own time, once. The stored half a minute is only its rounding.
  assert.equal(Number(asked), saved.timer_elapsed_seconds);
  const result = `Partly completed · ${saved.timer_elapsed_seconds} sec`;
  assert.equal(await receipt(app).getAttribute('aria-label'), `Box breathing. ${result} · Today. View`);
  await closed(app, 'Hello');
  assert.equal(count(/\/reflect$|\/prepare$/), 0);
  await app.fits('receipt'); await app.shot('7-receipt');
  // The conversation goes on, and the ratings stay in the check-in.
  await app.say('Hello again');
  await app.answered();
  assert.doesNotMatch(JSON.stringify(app.posts.at(-1).history), /\/10|how do you feel/i, 'The ratings stay out of the chat history');
  await receipt(app).click();
  await page.getByRole('heading', { name: 'Journey' }).waitFor();
  await page.getByText(result, { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'What you noticed' }).waitFor();
  await journeyRatings(page);
  assert.equal(await page.getByText(/0\.5 min|^Timer/).count(), 0, 'Said once');
  await app.shot('8-journey');
  return app;
};

// The same practice from Home, on its own screens. It stores exactly the same record.
const homeFlow = (name, size) => async browser => {
  const app = await open(browser, `home-breathing-${name}`, { ...size, seed: { actions: ['practice'] } });
  const { page, button } = app;
  const { practices } = records(app);
  await tap(app, /^Practice breathing/);
  await button('Breathe with Moodi').waitFor();
  await app.shot('1-agreed');
  // The second tap of a double tap must not start the breath without its question.
  await button('Breathe with Moodi').dblclick();
  await page.getByRole('heading', { name: 'Before we start, how do you feel?' }).waitFor();
  await page.waitForTimeout(450);
  await page.evaluate(() => getSelection().removeAllRanges());
  assert.equal(await guide(app).count(), 0);
  await oneQuestion(app, 'Before breathing');
  assert.equal(await button('Save draft').count(), 0, 'There is nothing to keep yet');
  await app.fits('before'); await app.shot('2-before');
  await rate(page, 'Before breathing', 3);
  await app.shot('3-before-rated');
  // Closed while settling in, nothing happened, and the rating is still there.
  await tap(app, 'Start breathing');
  await guide(app).waitFor();
  await tap(app, 'Close breathing guide');
  await guide(app).waitFor({ state: 'detached' });
  assert.equal(await page.getByRole('slider', { name: 'Before breathing' }).getAttribute('aria-valuetext'), '3 out of 10');
  assert.deepEqual(await practices(), []);
  await tap(app, 'Start breathing');
  await breatheAndStop(app, '4-guide');
  await page.getByRole('heading', { name: 'How do you feel now?' }).waitFor();
  await oneQuestion(app, 'After breathing');
  await app.fits('after'); await app.shot('5-after');
  await rate(page, 'After breathing', 6);
  await tap(app, 'Continue');
  await page.getByRole('heading', { name: 'How did it go?' }).waitFor();
  await app.shot('6-outcome');
  // Back is the same question with its answer, and never the one from before the breath.
  await tap(app, 'Back');
  assert.deepEqual(await page.getByRole('slider').evaluateAll(nodes => nodes.map(node => [node.ariaLabel, node.getAttribute('aria-valuetext')])),
    [['After breathing', '6 out of 10']]);
  await tap(app, 'Continue');
  await tap(app, 'Continue');
  await page.getByRole('textbox', { name: 'Anything you noticed?' }).fill('Calmer after a few rounds.');
  await tap(app, 'Review outcome');
  await journeyRatings(page);
  assert.ok((await practices()).every(item => item.status === 'draft'), 'Nothing is logged before Save');
  await app.shot('7-review');
  await tap(app, 'Save outcome');
  await page.waitForFunction(() => !document.querySelector('[aria-label="Save outcome"]'));
  const [saved, ...others] = await practices();
  assert.deepEqual([saved.status, saved.outcome, saved.tension_before, saved.tension_after, saved.before_rating_retrospective, saved.actual_minutes, others.length],
    ['confirmed', 'stopped_early', 7, 4, false, 0.5, 0]);
  await page.getByRole('tab', { name: 'Journey' }).or(page.getByRole('link', { name: 'Journey' })).first().click();
  await page.getByRole('button', { name: /Breathing practice/ }).first().click();
  await page.getByText(`Stopped early · ${saved.timer_elapsed_seconds} sec`, { exact: true }).last().waitFor();
  await journeyRatings(page);
  await page.waitForTimeout(400);
  await app.shot('8-journey');
  return app;
};

const before = app => app.page.getByRole('slider', { name: 'Before', exact: true });
const after = app => app.page.getByRole('slider', { name: 'After', exact: true });
const ratings = async app => [await before(app).getAttribute('aria-valuetext'), await after(app).getAttribute('aria-valuetext')];
/** What a person reported, without what tells two records apart. */
const reported = ({ id, action_id, created_at, updated_at, revision, history, ...values }) => values;
async function openPractice(app) {
  await app.launch();
  await suggestion(app, /breathing/i).click();
  await app.button('I already did it').waitFor();
}

// The two ratings Home offers, in the chat's card. Two people report the same practice, one here and one from Home.
const tensionFlow = (name, size) => async browser => {
  const app = await open(browser, `tension-${name}`, { ...size, seed: { actions: ['practice'] } });
  const { page, button } = app;
  const { practices, count } = records(app);
  await openPractice(app);
  await tap(app, 'I already did it');
  assert.equal(await before(app).count(), 0, 'Nothing to rate until there is an outcome');
  await page.getByRole('radio', { name: 'Completed', exact: true }).click();
  await before(app).waitFor();
  assert.deepEqual(await ratings(app), ['Not rated', 'Not rated'], 'Nothing is rated for the person');
  assert.equal(await button('Save').isEnabled(), true, 'Both are optional');
  await atEnd(app); await app.fits('unrated'); await app.shot('1-unrated');
  const place = async () => (await after(app).boundingBox()).y;
  const y = await place();
  await rate(page, 'Before', 0);
  assert.deepEqual(await ratings(app), ['0 out of 10', 'Not rated'], 'Zero is a rating, and the other one stays unset');
  assert.ok(Math.abs(await place() - y) < 1, 'Rating moves nothing under the finger');
  await rate(page, 'After', 7);
  await rate(page, 'After', 3);
  await page.getByRole('textbox', { name: 'Minutes practiced' }).fill('2');
  await page.getByRole('textbox', { name: 'Add a note (optional)' }).fill('Slower by the end.');
  assert.ok((await practices()).every(item => item.status === 'draft'), 'Rating logs nothing');
  await app.fits('rated'); await app.shot('2-rated');
  const writes = count(/^PUT .*\/practice-attempts\//);
  await button('Save').dblclick();
  await receipt(app).waitFor();
  assert.equal(count(/^PUT .*\/practice-attempts\//), writes + 1, 'Saved once');
  const [saved, ...others] = await practices();
  assert.deepEqual([saved.status, saved.tension_before, saved.tension_after, saved.before_rating_retrospective, others.length], ['confirmed', 10, 7, true, 0],
    'Kept as tension, and as remembered');

  const guided = await open(browser, `tension-home-${name}`, { ...size, seed: { actions: ['practice'] } });
  await tap(guided, /^Practice breathing/);
  await tap(guided, 'I already did it');
  await tap(guided, 'Completed');
  await guided.page.getByRole('textbox', { name: 'Actual practice minutes' }).fill('2');
  await tap(guided, 'Continue');
  await rate(guided.page, 'Before', 0);
  await rate(guided.page, 'After', 3);
  await guided.shot('1-home');
  await tap(guided, 'Continue');
  await guided.page.getByRole('textbox', { name: 'Anything you noticed?' }).fill('Slower by the end.');
  await tap(guided, 'Review outcome');
  await guided.text('Completed · 2 min').waitFor();
  await guided.page.getByLabel('Before, relaxed 0 out of 10, recalled afterward', { exact: true }).waitFor();
  await guided.page.getByLabel('After, relaxed 3 out of 10', { exact: true }).waitFor();
  await guided.shot('2-review');
  await tap(guided, 'Save outcome');
  await guided.page.waitForFunction(() => !document.querySelector('[aria-label="Save outcome"]'));
  const [home] = await records(guided).practices();
  assert.deepEqual(reported(saved), reported(home), 'The chat and Home store the same report');

  // The receipt's entry in Journey shows exactly what was stored.
  await receipt(app).click();
  await page.getByRole('heading', { name: 'Journey' }).waitFor();
  await page.getByLabel('Before, relaxed 0 out of 10, recalled afterward', { exact: true }).waitFor();
  await page.getByLabel('After, relaxed 3 out of 10', { exact: true }).waitFor();
  await page.getByText('Completed · 2 min', { exact: true }).waitFor();
  await page.waitForTimeout(400);
  await app.shot('3-journey');
  return app;
};

const todoFlow = (name, size) => async browser => {
  const app = await open(browser, `todo-${name}`, { ...size, seed: { actions: ['todo'] } });
  const { page, button } = app;
  const { todo, count } = records(app);
  await hello(app);
  await fromTools(app, /Send the form/);
  await app.chat().getByText('How did it go with “Send the form”?').waitFor();
  assert.equal(await button('Save').count(), 0, 'No result is chosen for the person');
  await atEnd(app); await app.fits('ask'); await app.shot('1-ask');
  await page.getByRole('radio', { name: 'Not done' }).click();
  await tap(app, 'Outcome, Not done. Change');
  await page.getByRole('radio', { name: 'Completed', exact: true }).click();
  await page.getByRole('textbox', { name: 'Add a note (optional)' }).fill('Easier than I thought.');
  assert.deepEqual([(await todo()).completed_at, count(/\/outcome$/)], [null, 0]);
  await atEnd(app); await app.fits('result'); await app.shot('2-result');
  await button('Save').dblclick();
  await receipt(app).waitFor();
  assert.match(await receipt(app).getAttribute('aria-label'), /^Send the form\. Completed · Today\. View$/);
  const saved = await todo();
  assert.ok(saved.completed_at);
  assert.deepEqual([saved.outcomes.length, saved.outcomes[0].note, count(/\/outcome$/)], [1, 'Easier than I thought.', 1]);
  assert.equal(app.posts.length, 1);
  await closed(app, 'Hello');
  await app.fits('receipt'); await app.shot('3-receipt');
  await receipt(app).click();
  await page.getByRole('heading', { name: 'Journey' }).waitFor();
  return app;
};

async function dismissAndReopen(app, how) {
  if (how === 'close') {
    await tap(app, 'Return to chat');
  } else {
    if (how === 'outside') await app.page.getByTestId('moodi-backdrop').click({ position: { x: 2, y: 2 } });
    else if (how === 'escape') await app.page.keyboard.press('Escape');
    else await tap(app, 'Minimize Moodi');
    await app.input.waitFor({ state: 'hidden' });
    await app.launch();
  }
  await app.input.waitFor();
  assert.equal(await app.button('Return to chat').count(), 0);
}

const dismissPractice = (source, size, how) => async browser => {
  const app = await open(browser, `dismiss-breathing-${source}`, { ...size, seed: { actions: ['practice'] } });
  const { page, button } = app;
  const { practices, count } = records(app);
  const home = source === 'home';
  const start = home ? 'Breathe with Moodi' : 'Start breathing practice';
  const openTool = () => home ? tap(app, /^Practice breathing/) : fromTools(app, /breathing/i);
  if (!home) await hello(app);
  await openTool();
  await button(start).waitFor();
  await dismissAndReopen(app, how);
  assert.equal(await button(start).count(), 0, 'The old tool does not reopen');
  assert.equal(await button('Continue').count(), 0, 'An untouched tool has nothing to continue');
  assert.equal(count(/^PUT .*practice-attempts/), 0);
  await app.shot('untouched-chat');

  if (home) await tap(app, 'Minimize Moodi');
  await openTool();
  await tap(app, start);
  await rate(page, 'Before breathing', 3);
  await app.shot('return-to-chat');
  await dismissAndReopen(app, home ? 'outside' : 'minimize');
  assert.equal(await page.getByRole('slider', { name: 'Before breathing' }).count(), 0);
  await button('Continue').waitFor();
  await app.fits('practice resume'); await app.shot('continue-in-chat');
  if (!home) await app.chat().getByText('Hello', { exact: true }).waitFor();
  await tap(app, 'Continue');
  assert.equal(await page.getByRole('slider', { name: 'Before breathing' }).getAttribute('aria-valuetext'), '3 out of 10');
  if (home) {
    await tap(app, 'Minimize Moodi');
    await openTool();
    assert.equal(await page.getByRole('slider', { name: 'Before breathing' }).getAttribute('aria-valuetext'), '3 out of 10',
      'Explicit Home action reopens the intended tool');
  }
  assert.deepEqual(await practices(), []);
  assert.equal(count(/^PUT .*practice-attempts/), 0, 'A pre-rating does not write a practice attempt');
  return app;
};

const dismissMood = (source, size) => async browser => {
  const app = await open(browser, `dismiss-mood-${source}`, { ...size, seed: { actions: ['mood_full'] } });
  const { moods, count } = records(app);
  const home = source === 'home';
  const openTool = () => home ? tap(app, /^Record mood\.|^Resume today’s check-in/) : fromTools(app, /mood/i);
  if (!home) await app.launch();
  await openTool();
  await mood(app).waitFor();
  await dismissAndReopen(app, home ? 'close' : 'outside');
  assert.equal(await mood(app).count(), 0);
  assert.equal(await app.button('Continue').count(), 0);
  assert.equal(count(/^PUT .*\/draft$/), 0, 'Opening and closing a blank check-in does not autosave a rating');

  if (home) await tap(app, 'Minimize Moodi');
  await openTool();
  await mood(app).waitFor();
  await rate(app.page, 'Whole-day mood', 0);
  await dismissAndReopen(app, home ? 'minimize' : 'close');
  assert.equal(await mood(app).count(), 0);
  await app.shot('continue-in-chat');
  await tap(app, 'Continue');
  assert.equal(await mood(app).getAttribute('aria-valuetext'), '0 out of 10');
  assert.equal(count(/^PUT .*\/draft$/), 1);
  assert.ok((await moods()).every(entry => entry.status === 'draft'));
  return app;
};

const dismissTodo = (source, size) => async browser => {
  const app = await open(browser, `dismiss-todo-${source}`, { ...size, seed: { actions: ['todo'] } });
  const { page, button } = app;
  const { todo, count } = records(app);
  const home = source === 'home';
  const openTool = () => home ? tap(app, /^Send the form/) : fromTools(app, /Send the form/);
  const outcome = page.getByRole('radio', { name: 'Not done' });
  const note = page.getByRole('textbox', { name: home ? 'Note (optional)' : 'Add a note (optional)' });
  if (!home) await app.launch();
  await openTool();
  if (home) await tap(app, 'Log outcome');
  await outcome.waitFor();
  await dismissAndReopen(app, home ? 'outside' : 'minimize');
  assert.equal(await outcome.count(), 0);
  assert.equal(await button('Continue').count(), 0);
  assert.equal(count(/\/outcome$/), 0);

  if (home) await tap(app, 'Minimize Moodi');
  await openTool();
  if (home) await tap(app, 'Log outcome');
  await outcome.click();
  await note.fill('I can try again tomorrow.');
  await dismissAndReopen(app, home ? 'close' : 'escape');
  assert.equal(await note.count(), 0);
  assert.equal(count(/\/outcome$/), 0);
  await app.shot('continue-in-chat');
  await tap(app, 'Continue');
  assert.equal(await note.inputValue(), 'I can try again tomorrow.');
  if (!home) await button('Outcome, Not done. Change').waitFor();
  await button(home ? 'Save outcome' : 'Save').dblclick();
  await page.waitForTimeout(400);
  assert.equal(count(/\/outcome$/), 1);
  assert.deepEqual((await todo()).outcomes.map(item => [item.outcome, item.note]), [['skipped', 'I can try again tomorrow.']]);
  return app;
};

const flows = {
  dismissBreathingHome: dismissPractice('home', small, 'minimize'),
  dismissBreathingWave: dismissPractice('wave', {}, 'close'),
  dismissMoodHome: dismissMood('home', {}),
  dismissMoodWave: dismissMood('wave', small),
  dismissTodoHome: dismissTodo('home', small),
  dismissTodoWave: dismissTodo('wave', {}),
  async standaloneSavedByChat(browser) {
    const app = await open(browser, 'standalone-saved-by-chat', { seed: { actions: ['todo'] } });
    const { page, button } = app;
    const { todo, count } = records(app);
    await tap(app, /^Send the form/);
    await tap(app, 'Log outcome');
    await page.getByRole('radio', { name: 'Not done' }).click();
    await page.getByRole('textbox', { name: 'Note (optional)' }).fill('Will try again.');
    await dismissAndReopen(app, 'close');
    await app.say('I sent the form');
    await app.draft('Send the form').waitFor();
    await button('Continue').waitFor();
    assert.deepEqual((await todo()).outcomes ?? [], [], 'The chat draft is still awaiting confirmation');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    await button('Continue').waitFor({ state: 'detached' });
    assert.deepEqual((await todo()).outcomes.map(item => item.outcome), ['completed']);
    assert.equal(count(/\/outcome$/), 0, 'The confirmed outcome came from chat only');
    await app.shot('receipt');
    return app;
  },
  async standaloneOtherOccurrence(browser) {
    const app = await open(browser, 'standalone-other-occurrence', { seed: { actions: ['todo'] } });
    const { page, button, ids } = app;
    const { todo, count } = records(app);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: zone });
    const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10);
    const current = await todo();
    const response = await app.context.request.put(new URL(`/api/actions/${ids.todo}/action-schedule`, page.url()).href, {
      headers: { 'X-Moodi-Workspace': app.workspace(), Origin: new URL(page.url()).origin },
      data: { schedule: { date: yesterday, time_zone: zone, repeat: 'daily', alert: 'off' }, expected_revision: current.revision },
    });
    assert.ok(response.ok(), await response.text());
    await page.reload();
    await tap(app, /^Send the form/);
    await tap(app, 'Log outcome');
    const date = page.getByRole('textbox', { name: 'Outcome date' });
    const note = page.getByRole('textbox', { name: 'Note (optional)' });
    await date.fill(yesterday);
    await page.getByRole('radio', { name: 'Not done' }).click();
    await note.fill('Yesterday’s unfinished note.');
    await dismissAndReopen(app, 'close');
    await app.say('I sent the form');
    await app.draft('Send the form').waitFor();
    await tap(app, 'Save');
    await receipt(app).waitFor();
    assert.deepEqual((await todo()).outcomes.map(item => [item.occurrence_date, item.outcome]), [[today, 'completed']]);
    assert.equal(count(/\/outcome$/), 0);
    await button('Continue').waitFor();
    await tap(app, 'Continue');
    assert.equal(await date.inputValue(), yesterday);
    assert.equal(await note.inputValue(), 'Yesterday’s unfinished note.');
    return app;
  },
  async standalonePracticeSavedByChat(browser) {
    const app = await open(browser, 'standalone-practice-saved-by-chat', { seed: { actions: ['practice'] } });
    const { page, button } = app;
    const { practices } = records(app);
    await tap(app, /^Practice breathing/);
    await tap(app, 'I already did it');
    await tap(app, 'Completed');
    await page.getByRole('textbox', { name: 'Actual practice minutes' }).fill('10');
    const [draft] = await practices();
    assert.equal(draft.status, 'draft');
    await dismissAndReopen(app, 'close');
    await app.say('Help me with my breathing');
    await tap(app, 'Finished');
    await app.say('It went well, I practiced ten minutes');
    await button('Continue').waitFor();
    await tap(app, 'Save');
    await receipt(app).waitFor();
    await button('Continue').waitFor({ state: 'detached' });
    const attempts = await practices();
    assert.deepEqual(attempts.map(item => [item.id, item.status, item.actual_minutes]), [[draft.id, 'confirmed', 10]]);
    assert.equal(attempts[0].revision, draft.revision + 1, 'The original draft was confirmed once');
    return app;
  },
  async dismissRunningTimer(browser) {
    const app = await open(browser, 'dismiss-running-timer', { ...small, seed: { actions: ['practice'] } });
    const { page, button, ids } = app;
    const { practices, count } = records(app);
    await page.route(/\/api\/actions(?:\/[^/]+)?(?:\?.*)?$/, async route => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const json = await response.json();
      for (const action of json.actions ?? [json]) {
        if (action.id === ids.practice) Object.assign(action.settings, { exact_task: 'Practice relaxation', technique: 'Muscle relaxation' });
      }
      await route.fulfill({ response, json });
    });
    await app.launch();
    await fromTools(app, /relaxation/i);
    await tap(app, 'Start timer');
    await button('Pause').waitFor();
    await page.waitForTimeout(1700);
    await dismissAndReopen(app, 'minimize');
    await tap(app, 'Continue');
    await button('Resume').waitFor();
    const [paused] = await practices();
    assert.equal(paused.status, 'draft');
    assert.equal(paused.timer_pause_count, 1);
    assert.ok(paused.timer_elapsed_seconds >= 1);
    await page.waitForTimeout(1100);
    assert.deepEqual(await practices(), [paused], 'Continuing the check-in leaves the timer paused');
    assert.equal(count(/^PUT .*practice-attempts/), 2, 'One timer draft and one pause');
    await app.shot('paused');
    return app;
  },
  async dismissWhileReplying(browser) {
    const app = await open(browser, 'dismiss-while-replying', { seed: { actions: ['practice'] } });
    const { page, button, ids } = app;
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route(/\/api\/wave\/[0-9a-f-]+$/, async route => {
      await held;
      await route.fulfill({ json: { message: 'You can practice breathing now.', destination: 'practice', action_id: ids.practice } });
    });
    await app.launch();
    await app.say('Help me practice breathing');
    await app.chat().getByText('Help me practice breathing', { exact: true }).waitFor();
    await dismissAndReopen(app, 'minimize');
    release();
    await button('Open practice').waitFor();
    assert.equal(await button('Start breathing practice').count(), 0);
    await tap(app, 'Open practice');
    await button('Start breathing practice').waitFor();
    return app;
  },
  async handoff(browser) {
    const app = await open(browser, 'chat-mood-handoff', { seed: { actions: ['mood_full'] } });
    const { page, button } = app;
    const { moods, count } = records(app);
    const words = 'I don’t feel good today';
    await app.launch();
    // First open and dismiss the suggested check-in, just like Mason did.
    await suggestion(app, 'Record my mood').click();
    await mood(app).waitFor();
    await tap(app, 'Not now');
    assert.ok((await moods()).every(entry => entry.status !== 'confirmed'));
    await app.say(words);
    await button('Log mood').waitFor();
    await tap(app, 'Log mood');
    await mood(app).waitFor();
    await app.chat().getByText('Already shared: ' + words).waitFor();
    assert.equal(await app.chat().getByText(/^Let’s check in\./).count(), 0, 'The guide replaces its transition');
    assert.equal(await mood(app).getAttribute('aria-valuetext'), 'Not rated');
    assert.equal(await button('Continue').isDisabled(), true);
    const [initial] = await moods();
    assert.equal(initial.values.context, words);
    assert.equal(initial.status, 'draft');
    await app.shot('1-handoff');
    // Put the check-in away and resume it. One daily draft, no duplicate.
    await tap(app, 'Finish later');
    await app.chat().getByText('Okay. I’ve kept your draft for later.').waitFor();
    await app.say('Log my mood');
    await mood(app).waitFor();
    assert.deepEqual((await moods()).map(entry => entry.id), [initial.id]);
    await rate(page, 'Whole-day mood', 3);
    await tap(app, 'Continue');
    await rate(page, 'Energy', 2);
    await tap(app, 'Continue');
    await app.chat().getByText(question).waitFor();
    await app.say('Work was long, but a friend called.');
    await app.chat().getByText('How did it feel when you came back inside?').waitFor();
    await tap(app, 'Skip');
    await button('Save').waitFor();
    await app.draft('Mood check-in').getByText('3/10').waitFor();
    assert.deepEqual((await moods()).map(entry => entry.status), ['draft']);
    assert.equal(await receipt(app).count(), 0);
    await app.shot('2-review');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    const [saved, ...others] = await moods();
    assert.deepEqual([saved.id, saved.status, saved.values.mood_value, saved.values.energy_value, others.length],
      [initial.id, 'confirmed', 3, 2, 0]);
    assert.equal(saved.values.context, words);
    assert.deepEqual(saved.values.reflection_answers.map(item => item.answer), ['Work was long, but a friend called.']);
    assert.equal(count(/\/confirm$/), 1);
    await app.shot('3-saved');
    return app;
  },
  mood320: moodFlow('320', small), mood390: moodFlow('390', {}), moodDesktop: moodFlow('desktop', desktop),
  breathing320: practiceFlow('320', small), breathing390: practiceFlow('390', {}), breathingDesktop: practiceFlow('desktop', desktop),
  home320: homeFlow('320', small), home390: homeFlow('390', {}), homeDesktop: homeFlow('desktop', desktop),
  todo320: todoFlow('320', small), todo390: todoFlow('390', {}), todoDesktop: todoFlow('desktop', desktop),

  tension320: tensionFlow('320', small), tension390: tensionFlow('390', {}), tensionDesktop: tensionFlow('desktop', desktop),

  // Ratings belong to the draft, wherever it is opened. They can be changed, cleared, or never given.
  async tensionOptional(browser) {
    const app = await open(browser, 'tension-optional', { seed: { actions: ['practice'] } });
    const { page, button } = app;
    const { practices } = records(app);
    const stored = async () => (await practices()).map(item => [item.status, item.outcome, item.tension_before, item.tension_after]);
    await openPractice(app);
    await tap(app, 'I already did it');
    await page.getByRole('radio', { name: 'Partly completed' }).click();
    await rate(page, 'Before', 8);
    await tap(app, 'Finish later');
    await app.chat().getByText('Okay. I’ve kept your draft for later.').waitFor();
    assert.deepEqual(await stored(), [['draft', 'partly_completed', 2, null]]);

    // Home opens the same draft with the same rating, and what is changed there comes back here.
    await tap(app, 'Minimize Moodi');
    await tap(app, /breathing/i);
    await tap(app, 'Finish check-in');
    await tap(app, 'Continue');
    assert.deepEqual(await ratings(app), ['8 out of 10', 'Not rated']);
    await rate(page, 'After', 0);
    await tap(app, 'Save draft');
    assert.deepEqual(await stored(), [['draft', 'partly_completed', 2, 10]]);
    await app.launch();
    await fromTools(app, /breathing/i);
    await before(app).waitFor();
    assert.deepEqual(await ratings(app), ['8 out of 10', '0 out of 10']);

    // Ratings are never kept out of sight, and a skipped practice without any does not ask for them.
    await tap(app, 'Outcome, Partly completed. Change');
    await page.getByRole('radio', { name: 'Skipped' }).click();
    assert.deepEqual(await ratings(app), ['8 out of 10', '0 out of 10']);
    await button('Clear rating').focus();
    await page.keyboard.press('Enter');
    await before(app).waitFor({ state: 'detached' });
    assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest('[role="log"]'))), 'The focus stays in the chat');
    await tap(app, 'Outcome, Skipped. Change');
    await page.getByRole('radio', { name: 'Completed', exact: true }).click();
    assert.deepEqual(await ratings(app), ['Not rated', 'Not rated']);
    await tap(app, 'Save');
    await receipt(app).waitFor();
    assert.deepEqual(await stored(), [['confirmed', 'completed', null, null]]);
    await receipt(app).click();
    await page.getByRole('heading', { name: 'Journey' }).waitFor();
    await page.getByLabel('Before, not rated', { exact: true }).waitFor();
    await page.getByLabel('After, not rated', { exact: true }).waitFor();
    // The person's own “Completed” is still in the chat behind it.
    await page.getByText('Completed', { exact: true }).last().waitFor();
    assert.equal(await page.getByText(/^(Recalled|Timer.*|What you noticed)$/).count(), 0, 'Nothing is said about what was not given');
    return app;
  },

  // Left after the breath, a draft keeps what was rated and asks for the rest in the past tense. A new breath starts empty.
  async breathingDraft(browser) {
    const app = await open(browser, 'breathing-draft', { seed: { actions: ['practice'] } });
    const { page, button } = app;
    const { practices } = records(app);
    await app.launch();
    await fromTools(app, /breathing/i);
    await tap(app, 'Start breathing practice');
    await rate(page, 'Before breathing', 3);
    await tap(app, 'Not now');
    await app.chat().getByText('Okay, not now.').waitFor();
    assert.equal(await app.chat().getByText('Before we start, how do you feel?').count(), 0);
    assert.deepEqual(await practices(), [], 'Leaving before the breath stores nothing');
    await fromTools(app, /breathing/i);
    await tap(app, 'Start breathing practice');
    await oneQuestion(app, 'Before breathing');
    await rate(page, 'Before breathing', 0);
    // Zero is a rating, and Clear takes it back.
    await button('Clear rating').focus();
    await page.keyboard.press('Enter');
    await button('Clear rating').waitFor({ state: 'detached' });
    assert.equal(await page.getByRole('slider').getAttribute('aria-valuetext'), 'Not rated');
    assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest('[role="log"]'))), 'The focus stays in the chat');
    await rate(page, 'Before breathing', 10);
    await tap(app, 'Start breathing');
    await breatheAndStop(app, 'guide');
    await tap(app, 'Finish later');
    await app.chat().getByText('Okay. I’ve kept your draft for later.').waitFor();
    const [draft] = await practices();
    assert.deepEqual([draft.status, draft.current_step, draft.tension_before, draft.tension_after, draft.before_rating_retrospective], ['draft', 'tension', 0, null, false]);

    // Home picks up the same question. Its Back never leads to the rating from before.
    await tap(app, 'Minimize Moodi');
    await tap(app, /breathing/i);
    await tap(app, 'Finish check-in');
    await page.getByRole('heading', { name: 'How did you feel afterward?' }).waitFor();
    await oneQuestion(app, 'After breathing');
    await app.shot('home');
    await tap(app, 'Back');
    await tap(app, 'Breathe with Moodi');
    await oneQuestion(app, 'Before breathing');
    await tap(app, 'Back');
    await tap(app, 'Finish check-in');
    await tap(app, 'Save draft');
    await app.launch();
    await fromTools(app, /breathing/i);
    await app.chat().getByText(/^You did \d+ sec\. How did you feel afterward\?$/).waitFor();
    // Once in the visit that was left, and once where it goes on.
    assert.equal(await app.chat().getByText('10/10', { exact: true }).count(), 2);
    await app.shot('wave');
    await rate(page, 'After breathing', 10);
    await tap(app, 'Continue');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    const [saved, ...others] = await practices();
    assert.deepEqual([saved.id, saved.status, saved.tension_before, saved.tension_after, others.length], [draft.id, 'confirmed', 0, 0, 0]);
    assert.equal(await button('Clear rating').count(), 0);
    return app;
  },

  // How someone feels comes up while breathing is on offer. The mood check-in opens, and each keeps its own rating.
  async breathingThenMood(browser) {
    const app = await open(browser, 'breathing-then-mood', { seed: { actions: ['mood', 'practice'] } });
    const { page, button } = app;
    const { moods, practices } = records(app);
    const words = 'I don’t feel good today';
    await app.launch();
    await fromTools(app, /breathing/i);
    await tap(app, 'Start breathing practice');
    await rate(page, 'Before breathing', 3);
    await app.say(words);
    page.once('dialog', async dialog => {
      assert.match(dialog.message(), /Unsaved changes/);
      await dialog.accept();
    });
    await tap(app, 'Log mood');
    await mood(app).waitFor();
    assert.equal(await mood(app).getAttribute('aria-valuetext'), 'Not rated', 'The rating before a breath is not a mood');
    assert.equal(await page.getByRole('slider', { name: 'Before breathing' }).count(), 0, 'One set of controls at a time');
    await app.chat().getByText('Already shared: ' + words).waitFor();
    assert.deepEqual(await practices(), [], 'No breath was taken');
    await app.shot('1-mood');
    // Breathing first after all. The mood draft waits, and the breath is asked about from the start.
    await fromTools(app, /breathing/i);
    await tap(app, 'Start breathing practice');
    await oneQuestion(app, 'Before breathing');
    await rate(page, 'Before breathing', 3);
    await tap(app, 'Start breathing');
    await breatheAndStop(app, '2-guide');
    await rate(page, 'After breathing', 6);
    await tap(app, 'Continue');
    await button(rated).waitFor();
    await tap(app, 'Save');
    await receipt(app).waitFor();
    const [breath, ...more] = await practices();
    assert.deepEqual([breath.status, breath.tension_before, breath.tension_after, more.length], ['confirmed', 7, 4, 0]);
    assert.deepEqual((await moods()).map(entry => [entry.status, entry.values.mood_value, entry.values.context]), [['draft', null, words]]);
    await fromTools(app, /mood/i);
    await mood(app).waitFor();
    await app.chat().getByText('Already shared: ' + words).waitFor();
    await app.shot('3-back');
    return app;
  },

  // Someone about to breathe says they are in danger. Human help comes first: nothing may open over it, and nothing is saved.
  async breathingCrisis(browser) {
    const app = await open(browser, 'breathing-crisis', { ...small, seed: { actions: ['practice'] } });
    const { page, button } = app;
    const { practices } = records(app);
    await app.launch();
    await fromTools(app, /breathing/i);
    await tap(app, 'Start breathing practice');
    await rate(page, 'Before breathing', 3);
    let answer;
    const held = new Promise(resolve => { answer = resolve; });
    await page.route(/\/api\/wave\/[0-9a-f-]+$/, async route => { await held; await route.continue(); }, { times: 1 });
    await app.say('I want to kill myself');
    // Minimize during the turn. The guide cannot come up over the answer when the chat opens again.
    await app.chat().getByText('Still open').waitFor();
    await dismissAndReopen(app, 'minimize');
    assert.equal(await button('Continue').isDisabled(), true);
    assert.equal(await guide(app).count(), 0, 'The guide stays closed until Moodi has answered');
    answer();
    const help = app.chat().getByRole('group', { name: 'Reach human support' });
    await help.getByRole('button', { name: 'Get emergency help, 998, UAE ambulance' }).waitFor();
    await inView(app, 'UAE ambulance service. Outside the UAE? Call your local emergency number.');
    assert.equal(await page.getByRole('slider').count(), 0, 'No rating beside the emergency actions');
    assert.equal(await button('Start breathing').count(), 0);
    assert.equal(await button('Continue').count(), 0, 'The emergency actions take precedence over continuing a tool');
    await app.fits('help'); await app.shot('1-help');
    // Once the talk moves on, the check-in waits as one row and is as it was left.
    await app.say('Hello');
    await app.chat().getByText('Still open').waitFor();
    await tap(app, 'Continue');
    await page.getByRole('slider', { name: 'Before breathing' }).waitFor();
    assert.equal(await page.getByRole('slider').getAttribute('aria-valuetext'), '3 out of 10');
    await help.waitFor();
    assert.equal(await button('Start breathing').isEnabled(), true);
    assert.deepEqual(await practices(), [], 'No breath was taken');
    await app.shot('2-after');
    return app;
  },

  // What Chrome really plays, beside the words on screen: one sound as each side begins, and none once the breath stops.
  async breathingSound(browser) {
    const app = await open(browser, 'breathing-sound', { seed: { actions: ['practice'] } });
    const { page, button } = app;
    await page.evaluate(() => {
      const heard = window.heard = [];
      const start = AudioBufferSourceNode.prototype.start;
      const stop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.start = function (...when) {
        window.audio = this.context;
        const words = [...document.querySelectorAll('[aria-label="Breathe with Moodi"] [aria-live]')].map(node => node.textContent).join();
        heard.push({ at: performance.now(), what: 'start', seconds: Math.round(this.buffer.duration * 10) / 10, words, state: this.context.state });
        this.addEventListener('ended', () => heard.push({ at: performance.now(), what: 'ended' }));
        return start.apply(this, when);
      };
      AudioBufferSourceNode.prototype.stop = function (...when) { heard.push({ at: performance.now(), what: 'stop' }); return stop.apply(this, when); };
    });
    const heard = () => page.evaluate(() => window.heard);
    const starts = async () => (await heard()).filter(item => item.what === 'start');
    const until = count => page.waitForFunction(wanted => window.heard.filter(item => item.what === 'start').length >= wanted, count, { timeout: 20000 });
    const state = () => page.evaluate(() => window.audio.state);
    await app.launch();
    await fromTools(app, /breathing/i);
    await tap(app, 'Start breathing practice');
    await button('Sound on. Turn off').waitFor();
    assert.deepEqual(await heard(), [], 'Silent until the person starts');
    await tap(app, 'Start breathing');
    await until(5);
    const round = await starts();
    assert.deepEqual(round.map(item => [item.words, item.seconds]),
      [['Breathe in', 3.5], ['Hold', 0.5], ['Breathe out', 3.5], ['Hold', 0.5], ['Breathe in', 3.5]]);
    assert.ok(round.every(item => item.state === 'running'));
    round.slice(1).forEach((item, index) => {
      const gap = item.at - round[index].at;
      assert.ok(Math.abs(gap - 4000) < 250, `${gap} ms between two sides`);
    });
    // Pause cuts the sound short. Going on is silent until the next side begins.
    await page.waitForTimeout(600);
    await button('Pause').click();
    await page.waitForTimeout(300);
    const [stop, ended] = (await heard()).slice(-2);
    assert.deepEqual([stop.what, ended.what], ['stop', 'ended']);
    assert.ok(ended.at - stop.at < 250, `${ended.at - stop.at} ms to go quiet`);
    await page.waitForTimeout(1500);
    assert.equal((await starts()).length, 5, 'Nothing plays while paused');
    await button('Resume').click();
    await page.waitForTimeout(1200);
    assert.equal((await starts()).length, 5, 'The same breath is not played again');
    await until(6);
    assert.equal((await starts()).at(-1).words, 'Hold');
    // Off and on again. The question the guide was opened from has the same button behind it.
    await guide(app).getByRole('button', { name: 'Sound on. Turn off' }).click();
    await page.waitForTimeout(4500);
    assert.equal((await starts()).length, 6);
    await guide(app).getByRole('button', { name: 'Sound off. Turn on' }).click();
    await until(7);
    assert.equal(await state(), 'running');
    // Closed in the middle of a sound: it stops, and the browser lets go of the speaker.
    await button('Close breathing guide').click();
    await guide(app).waitFor({ state: 'detached' });
    await page.waitForTimeout(500);
    const closing = await heard();
    assert.equal(closing.at(-1).what, 'ended');
    assert.equal(await state(), 'suspended');
    await page.waitForTimeout(4500);
    assert.deepEqual(await heard(), closing, 'Nothing is heard after the guide is gone');
    // The choice is remembered on this device.
    await tap(app, 'Sound on. Turn off');
    await page.reload();
    await app.launch();
    await fromTools(app, /breathing/i);
    await tap(app, 'Start breathing practice');
    await button('Sound off. Turn on').waitFor();
    await app.shot('sound-off');
    return app;
  },

  // Another tab or a locked phone: the breath waits, silent, until the person resumes it.
  async breathingAway(browser) {
    const app = await open(browser, 'breathing-away', { reducedMotion: 'reduce', seed: { actions: ['practice'] } });
    const { page, button } = app;
    const { practices } = records(app);
    await tap(app, /^Practice breathing/);
    await tap(app, 'Breathe with Moodi');
    await tap(app, 'Start breathing');
    await page.getByRole('img', { name: 'Round 1 of 8' }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(1000);
    await app.shot('reduced-motion');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await button('Resume').waitFor();
    await guide(app).getByText('Paused').waitFor();
    await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(500);
    await button('Resume').waitFor();
    assert.deepEqual(await practices(), [], 'Going away logs nothing');
    // Minimizing takes the guide with it. Nothing was logged, so it opens fresh.
    await page.keyboard.press('Escape');
    await guide(app).waitFor({ state: 'detached' });
    await page.getByRole('heading', { name: 'Before we start, how do you feel?' }).waitFor();
    return app;
  },

  // All eight rounds, on a clock the test moves. Only then is it a finished practice.
  async breathingToTheEnd(browser) {
    const app = await open(browser, 'breathing-complete', { clock: true, seed: { actions: ['practice'] } });
    const { page, button } = app;
    const { practices } = records(app);
    await app.launch();
    await suggestion(app, /breathing/i).click();
    await tap(app, 'Start breathing practice');
    await page.clock.runFor(1000);
    await tap(app, 'Start breathing');
    await page.getByRole('dialog', { name: 'Breathe with Moodi' }).waitFor();
    for (let i = 0; i < 40 && await page.getByRole('dialog', { name: 'Breathe with Moodi' }).count(); i++) await page.clock.runFor(4000);
    await app.chat().getByText('That’s 2 minutes done. How do you feel now?').waitFor();
    assert.equal(await app.chat().getByText('Before we start, how do you feel?').count(), 0, 'A skipped question leaves no line behind');
    await page.clock.runFor(1000);
    await tap(app, 'Continue');
    await app.chat().getByText('That’s 2 minutes done. Does this look right?').waitFor();
    await button('Outcome, Completed. Change').waitFor();
    await button('How you felt. Before, not rated. After, not rated. Change').waitFor();
    await page.clock.runFor(1000);
    await app.shot('result');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    const [saved] = await practices();
    assert.deepEqual([saved.outcome, saved.actual_minutes], ['completed', 2]);
    assert.deepEqual([saved.tension_before, saved.tension_after, saved.before_rating_retrospective], [null, null, true], 'Unrated stays unrated');
    assert.ok(Math.abs(saved.timer_elapsed_seconds - 128) <= 2, `Measured ${saved.timer_elapsed_seconds}s`);
    assert.match(await receipt(app).getAttribute('aria-label'), /^Box breathing\. Completed · 2 min (0[6-9]|10) sec · Today\. View$/);
    await app.shot('receipt');
    return app;
  },

  // Said in words while the slider is open: Wave drafts and saves it, and the slider does not save it again.
  async typedInstead(browser) {
    const app = await open(browser, 'typed-instead', { seed: { actions: ['mood'] } });
    const { page, button } = app;
    const { moods, count } = records(app);
    await app.launch();
    await suggestion(app, 'Record my mood').click();
    await mood(app).waitFor();
    await app.say('Please log my mood: 5 out of 10');
    await app.draft('Mood check-in').getByText('5/10').waitFor();
    assert.equal(await mood(app).count(), 0, 'One set of controls at a time');
    assert.equal(await app.chat().getByText('Still open').count(), 0, 'An empty slider steps aside for what was typed');
    await app.fits('typed'); await app.shot('typed');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    assert.equal(await button('Continue').count(), 0);
    const entries = await moods();
    assert.deepEqual(entries.map(entry => [entry.status, entry.values.mood_value]), [['confirmed', 5]]);
    assert.equal(count(/\/confirm$/), 0, 'Only Wave saved it');
    // Asking for the slider again shows what is saved. It cannot log the day twice.
    await fromTools(app, /mood/i).catch(() => page.keyboard.press('Escape'));
    await page.waitForTimeout(800);
    assert.equal(await mood(app).count(), 0);
    assert.equal((await moods()).length, 1);
    return app;
  },

  // Rated on the slider first, then said in words: the started check-in is never overwritten, and it is still there to finish.
  async typedAfterRating(browser) {
    const app = await open(browser, 'typed-after-rating', { seed: { actions: ['mood'] } });
    const { page } = app;
    const { moods } = records(app);
    await app.launch();
    await suggestion(app, 'Record my mood').click();
    await mood(app).waitFor();
    await rate(page, 'Whole-day mood', 4);
    await page.waitForTimeout(700);
    await app.say('Please log my mood: 5 out of 10');
    await app.draft('Mood check-in').getByText('5/10').waitFor();
    await app.chat().getByText('Still open').waitFor();
    await tap(app, 'Save');
    await app.chat().getByText('There’s already a mood check-in in progress. I’ve left it as it is.').waitFor();
    assert.equal(await receipt(app).count(), 0);
    await app.shot('kept');
    await tap(app, 'Continue');
    assert.equal(await mood(app).getAttribute('aria-valuetext'), '4 out of 10');
    assert.deepEqual((await moods()).map(entry => [entry.status, entry.values.mood_value]), [['draft', 4]]);
    return app;
  },

  // Moodi changes the reminder of the practice that is half logged. That is not the log, so the check-in stays.
  async reminderChanged(browser) {
    const app = await open(browser, 'reminder-changed', { seed: { actions: ['practice'] } });
    const { page, ids } = app;
    const { practices } = records(app);
    await app.launch();
    await fromTools(app, /^Practice breathing/);
    await tap(app, 'I already did it');
    await page.getByRole('radio', { name: 'Partly completed' }).click();
    await page.getByRole('textbox', { name: 'Add a note (optional)' }).fill('Only the first minute.');
    // The offline Moodi has no scripted reminder change, so its answer is given the receipt the server sends for one.
    await page.route(/\/api\/wave\/[0-9a-f-]+$/, async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), changed: true, receipt: { kind: 'reminder', action_id: ids.practice,
        entry_id: null, title: 'Practice breathing', day: null, occurrence_date: null, time: '21:00', outcome: null, actual_minutes: null,
        mood_value: null, mood_label: null } } });
    }, { times: 1 });
    await app.say('Hello');
    await receipt(app).waitFor();
    await app.answered();
    await app.chat().getByText('Still open').waitFor();
    await app.shot('waiting');
    await tap(app, 'Continue');
    assert.equal(await page.getByRole('textbox', { name: 'Add a note (optional)' }).inputValue(), 'Only the first minute.');
    await tap(app, 'Save');
    await receipt(app).nth(1).waitFor();
    assert.deepEqual((await practices()).map(item => [item.status, item.outcome, item.notes]),
      [['confirmed', 'partly_completed', 'Only the first minute.']]);
    return app;
  },

  // Something else comes up halfway. The check-in waits as one row and keeps what was rated.
  async talkAndContinue(browser) {
    const app = await open(browser, 'talk-and-continue', { ...small, seed: { actions: ['mood_full'] } });
    const { page, button } = app;
    const { moods, count } = records(app);
    await app.launch();
    await suggestion(app, 'Record my mood').click();
    await mood(app).waitFor();
    await rate(page, 'Whole-day mood', 4);
    await app.say('Hello');
    await app.chat().getByText('Thanks for telling me. I’m here to listen.').waitFor();
    await app.chat().getByText('Still open').waitFor();
    assert.equal(await mood(app).count(), 0);
    await app.fits('folded'); await app.shot('folded');
    await tap(app, 'Continue');
    assert.equal(await mood(app).getAttribute('aria-valuetext'), '4 out of 10');
    await app.chat().getByText('Hello', { exact: true }).waitFor();
    await tap(app, 'Continue');
    await tap(app, 'Skip');
    await app.chat().getByText(question).waitFor();
    // While folded, the ordinary composer and the check-in's unfinished answer are independent.
    await app.input.fill('A quiet morning');
    await tap(app, 'Minimize Moodi');
    await app.input.waitFor({ state: 'hidden' });
    await app.launch();
    assert.equal(await app.input.inputValue(), '');
    assert.equal(await app.input.getAttribute('placeholder'), 'Ask Moodi');
    await app.input.fill('A separate chat draft');
    await tap(app, 'Continue');
    await app.chat().getByText(question).waitFor();
    assert.equal(await app.input.inputValue(), 'A quiet morning');
    assert.deepEqual([count(/\/prepare$/), count(/\/reflect$/), (await moods()).length], [1, 1, 1], 'Coming back asks for nothing again');
    await app.input.press('Enter');
    await app.chat().getByText('A quiet morning').waitFor();
    await tap(app, 'Skip');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    assert.equal(await app.input.inputValue(), 'A separate chat draft');
    assert.deepEqual((await moods()).map(entry => [entry.status, entry.values.mood_value]), [['confirmed', 4]]);
    return app;
  },

  // Unlike a finished conversation, an unfinished inline action remains on screen through an idle period.
  async archiveActiveTool(browser) {
    const app = await open(browser, 'archive-active-tool', { seed: { actions: ['mood_full'] }, clock: true });
    const { page, button } = app;
    const { moods } = records(app);
    await hello(app);
    await fromTools(app, /^Record my mood|^Record mood/);
    await mood(app).waitFor();
    await rate(page, 'Whole-day mood', 6);
    await page.clock.fastForward('05:01');
    await mood(app).waitFor();
    assert.equal(await mood(app).getAttribute('aria-valuetext'), '6 out of 10');
    assert.equal(await button('Continue').isEnabled(), true);
    assert.equal(await page.getByRole('group', { name: 'Suggestions' }).count(), 0);
    assert.equal(await page.getByText(/I archived our last chat/).count(), 0);
    assert.equal((await moods()).filter(entry => entry.status === 'confirmed').length, 0);
    await app.shot('retained');
    return app;
  },

  // Leaving is one tap. Untouched it leaves nothing to finish, and a started one is the same draft on another day's visit.
  async leaveAndReturn(browser) {
    const app = await open(browser, 'leave-and-return', { seed: { actions: ['mood_full', 'practice'] } });
    const { page, button } = app;
    const { moods, practices } = records(app);
    await app.launch();
    await suggestion(app, 'Record my mood').click();
    await mood(app).waitFor();
    await tap(app, 'Not now');
    await app.chat().getByText('Okay, not now.').waitFor();
    await closed(app, 'Record my mood');
    assert.ok((await moods()).every(entry => entry.status === 'draft' && entry.values.mood_value === null));
    await fromTools(app, /mood/i);
    await mood(app).waitFor();
    await rate(page, 'Whole-day mood', 7);
    await tap(app, 'Continue');
    await rate(page, 'Energy', 2);
    await tap(app, 'Finish later');
    await app.chat().getByText('Okay. I’ve kept your draft for later.').waitFor();
    await closed(app);
    await app.fits('left'); await app.shot('left');
    const [draft, ...others] = await moods();
    assert.deepEqual([draft.status, draft.values.mood_value, draft.values.energy_value, others.length], ['draft', 7, 2, 0]);
    // The breathing check-in is put away the same way.
    await fromTools(app, /breathing/i);
    await tap(app, 'I already did it');
    await page.getByRole('radio', { name: 'Skipped' }).click();
    await tap(app, 'Finish later');
    await app.chat().getByText('Okay. I’ve kept your draft for later.').nth(1).waitFor();
    assert.deepEqual((await practices()).map(item => [item.status, item.outcome]), [['draft', 'skipped']]);

    await page.reload();
    await app.launch();
    await suggestion(app, 'Finish my mood check-in').click();
    await app.chat().getByText('7/10').waitFor();
    assert.equal(await page.getByRole('slider', { name: 'Energy' }).getAttribute('aria-valuetext'), '2 out of 10');
    await app.shot('returned');
    await tap(app, 'Continue');
    await app.chat().getByText(question).waitFor();
    await tap(app, 'Skip');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    assert.deepEqual((await moods()).map(entry => [entry.id, entry.status]), [[draft.id, 'confirmed']]);
    await fromTools(app, /breathing/i);
    await button('Outcome, Skipped. Change').waitFor();
    assert.equal(await page.getByRole('textbox', { name: 'Minutes practiced' }).count(), 0);
    await tap(app, 'Save');
    await app.button(/^Box breathing\. Skipped · Today\. View$/).waitFor();
    assert.deepEqual((await practices()).map(item => item.status), ['confirmed']);
    return app;
  },

  // Opening another check-in stores the first one. Two are never open together.
  async switching(browser) {
    const app = await open(browser, 'switching', { seed: { actions: ['mood', 'practice', 'todo'] } });
    const { page, button } = app;
    const { moods, todo } = records(app);
    await app.launch();
    await suggestion(app, 'Record my mood').click();
    await mood(app).waitFor();
    await rate(page, 'Whole-day mood', 8);
    await fromTools(app, /breathing/i);
    await button('Start breathing practice').waitFor();
    assert.equal(await mood(app).count(), 0);
    await app.chat().getByText('Okay. I’ve kept your draft for later.').waitFor();
    assert.deepEqual((await moods()).map(entry => [entry.status, entry.values.mood_value]), [['draft', 8]]);
    await fromTools(app, /Send the form/);
    await page.getByRole('radio', { name: 'Completed', exact: true }).waitFor();
    assert.equal(await button('Start breathing practice').count(), 0);
    await app.fits('switched'); await app.shot('switched');
    assert.equal((await todo()).completed_at, null);
    return app;
  },

  // Home keeps its focused screens. The same check-in is only ever open in one of the two places.
  async home(browser) {
    const app = await open(browser, 'home', { seed: { actions: ['mood_full', 'practice', 'todo'] } });
    const { page, button } = app;
    const { moods, count } = records(app);
    await app.shot('today');
    await tap(app, 'Record mood. Check in with your mood');
    await page.getByRole('heading', { name: 'How do you feel today?' }).waitFor();
    await mood(app).waitFor();
    assert.equal(await app.input.count(), 0, 'No chat on the focused screen');
    await app.shot('mood');
    await tap(app, 'Save and close mood check-in');
    await tap(app, /^Practice breathing/);
    await button('Breathe with Moodi').waitFor();
    assert.equal(await app.input.count(), 0);
    await app.shot('practice');
    await app.button(/^(Close|Minimize)/).first().click();
    await tap(app, /^Send the form/);
    await button('Mark as done').waitFor();
    assert.equal(await app.input.count(), 0);
    await app.shot('todo');
    await page.reload();

    // Rated in the chat, then opened from Home: the same draft, moved.
    await app.launch();
    await fromTools(app, /mood/i);
    await mood(app).waitFor();
    await rate(page, 'Whole-day mood', 5);
    await tap(app, 'Minimize Moodi');
    await tap(app, /^Resume today’s check-in/);
    await page.getByRole('heading', { name: 'How do you feel today?' }).waitFor();
    assert.equal(await mood(app).count(), 1);
    assert.equal(await mood(app).getAttribute('aria-valuetext'), '5 out of 10');
    assert.equal(await app.input.count(), 0);
    assert.deepEqual([(await moods()).length, count(/\/prepare$/)], [1, 1]);
    return app;
  },

  // A reminder leads to its own occurrence, and logging it here settles the reminder.
  async reminderPractice(browser) {
    const app = await open(browser, 'reminder-practice', { seed: { actions: ['practice'], remind: ['practice'] } });
    const { button } = app;
    const { practices } = records(app);
    const [{ card }] = (await app.api('/reminders')).reminders;
    await tap(app, /^Open Practice/);
    await tap(app, 'Practice now');
    await tap(app, 'I already did it');
    assert.equal(app.posts.length, 1);
    await app.page.getByRole('radio', { name: 'Completed', exact: true }).click();
    await tap(app, 'Save');
    await receipt(app).waitFor();
    assert.deepEqual((await practices()).map(item => [item.status, item.relevant_date]), [['confirmed', card.local_date]]);
    assert.deepEqual((await app.api('/reminders')).reminders, []);
    return app;
  },
  async reminderMood(browser) {
    const app = await open(browser, 'reminder-mood', { ...small, seed: { actions: ['mood'], remind: ['mood'] } });
    const { page, button } = app;
    const { moods, count } = records(app);
    const [{ card }] = (await app.api('/reminders')).reminders;
    await page.locator('.moodi-reminder-open').click();
    await tap(app, 'Check in');
    await mood(app).waitFor();
    await app.chat().getByText('How did today feel?').waitFor();
    assert.equal(count(/\/prepare$/), 0, 'The reminder prepared this already');
    await rate(page, 'Whole-day mood', 3);
    await app.fits('slider'); await app.shot('slider');
    await tap(app, 'Continue');
    await tap(app, 'Skip');
    await app.chat().getByText(question).waitFor();
    await tap(app, 'Skip');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    assert.deepEqual((await moods()).map(entry => [entry.id, entry.status, entry.values.mood_value]), [[card.entry_id, 'confirmed', 3]]);
    assert.deepEqual((await app.api('/reminders')).reminders, []);
    return app;
  },

  // No receipt without the server's answer. A lost answer is asked for again, not saved twice.
  async failedSaves(browser) {
    const app = await open(browser, 'failed-saves', { seed: { actions: ['mood', 'practice', 'todo'] } });
    const { page, button } = app;
    const { moods, practices, todo } = records(app);
    await app.launch();
    await suggestion(app, 'Record my mood').click();
    await mood(app).waitFor();
    await rate(page, 'Whole-day mood', 6);
    await tap(app, 'Continue');
    await tap(app, 'Skip');
    await app.chat().getByText(question).waitFor();
    await tap(app, 'Skip');
    await button('Save').waitFor();
    // Stored, but the answer never arrives.
    await page.route(/\/entries\/.+\/confirm$/, async route => { await route.fetch(); await route.abort(); }, { times: 1 });
    await tap(app, 'Save');
    await button('Try saving again').waitFor();
    assert.equal(await receipt(app).count(), 0);
    await app.chat().getByRole('alert').waitFor();
    await app.fits('failed'); await app.shot('mood');
    await tap(app, 'Try saving again');
    await receipt(app).waitFor();
    assert.deepEqual((await moods()).map(entry => [entry.status, entry.values.mood_value]), [['confirmed', 6]]);

    await fromTools(app, /breathing/i);
    await tap(app, 'I already did it');
    await page.getByRole('radio', { name: 'Completed', exact: true }).click();
    // Practice looks a lost answer up by itself, so the receipt still comes from the stored record.
    let lost = false;
    await page.route(/\/practice-attempts\/[^/]+$/, async route => {
      if (lost || route.request().postDataJSON()?.status !== 'confirmed') return route.continue();
      lost = true;
      await route.fetch();
      return route.abort();
    });
    await tap(app, 'Save');
    await receipt(app).nth(1).waitFor();
    assert.equal(lost, true);
    assert.deepEqual((await practices()).map(item => [item.status, item.outcome]), [['confirmed', 'completed']]);

    await fromTools(app, /Send the form/);
    await page.getByRole('radio', { name: 'Completed', exact: true }).click();
    await page.route(/\/outcome$/, route => route.fulfill({ status: 500, json: {} }), { times: 1 });
    await tap(app, 'Save');
    await app.chat().getByRole('alert').waitFor();
    assert.deepEqual([await receipt(app).count(), (await todo()).completed_at], [2, null]);
    await tap(app, /^(Save|Try saving again)$/);
    await receipt(app).nth(2).waitFor();
    assert.equal((await todo()).outcomes.length, 1);
    await app.shot('all');
    return app;
  },

  // Logged somewhere else while it was open here: the chat shows no second entry.
  async stale(browser) {
    const app = await open(browser, 'stale', { seed: { actions: ['mood', 'todo'] } });
    const { page, button, ids } = app;
    const { moods, todo } = records(app);
    const elsewhere = body => page.evaluate(async ([path, workspace, data]) => (await fetch(path, { method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Moodi-Workspace': workspace }, body: JSON.stringify(data) })).status,
    [`/api/actions/${ids.todo}/outcome`, app.workspace(), body]);
    await app.launch();
    await fromTools(app, /Send the form/);
    await page.getByRole('radio', { name: 'Not done' }).click();
    const current = await todo();
    const day = new Date().toLocaleDateString('en-CA', { timeZone: zone });
    assert.equal(await elsewhere({ outcome: 'completed', relevant_date: day, occurrence_date: null, note: null,
      time_zone: zone, expected_revision: current.revision, expected_outcome_id: null }), 200);
    await tap(app, 'Save');
    await app.chat().getByRole('alert').waitFor();
    assert.equal(await receipt(app).count(), 0);
    assert.deepEqual((await todo()).outcomes.map(item => item.outcome), ['completed'], 'The newer record is kept');
    await app.fits('stale'); await app.shot('todo');
    page.once('dialog', async dialog => {
      assert.match(dialog.message(), /Discard this to-do outcome/);
      await dialog.accept();
    });
    await tap(app, 'Not now');
    await closed(app);
    assert.equal((await moods()).length, 0);
    return app;
  },

  // Moodi asks on while each answer opens something new, then stops by itself. One summary stands for all of it.
  async conversation(browser) {
    const app = await open(browser, 'conversation', { seed: { actions: ['mood'] } });
    const { page } = app;
    const { moods, count } = records(app);
    await askedOnce(app);
    for (const [index, answer] of dinner.answers.entries()) {
      await app.say(answer);
      if (dinner.questions[index]) await app.chat().getByText(dinner.questions[index], { exact: true }).waitFor();
      if (index === 1) { await atEnd(app); await app.fits('third question'); await app.shot('question'); }
    }
    await app.button('Save').waitFor();
    const draft = app.draft('Mood check-in');
    await draft.getByText(dinner.summary, { exact: true }).waitFor();
    assert.equal(await draft.getByRole('heading').count(), 1, 'One summary and nothing that says it again');
    assert.equal(await app.chat().getByText(/next session/i).count(), 0);
    assert.equal(count(/\/reflect$/), 5);
    await page.waitForTimeout(500);
    await atEnd(app); await app.fits('review'); await app.shot('review');
    await tap(app, 'Save');
    await receipt(app).waitFor();
    const [saved] = await moods();
    assert.deepEqual([saved.status, saved.values.reflection_answers.map(item => item.answer), saved.values.session_note],
      ['confirmed', dinner.answers, null]);
    assert.match(JSON.stringify(saved.values.reflection_answers), /\{\{date:/, 'Stored as a date, whatever it reads as today');
    await receipt(app).click();
    await savedCheckIn(page, { ...dinner, questions: [question, ...dinner.questions] }, app.shot);
    return app;
  },

  // Nobody has to reach the last question, and without a recap from Moodi the person's own words stand in for it.
  async endedEarly(browser) {
    const app = await open(browser, 'ended-early', { ...small, seed: { actions: ['mood'] } });
    const { page, button } = app;
    const { moods } = records(app);
    await page.route(/\/summary$/, route => route.fulfill({ status: 503, json: {} }));
    await askedOnce(app);
    await app.say(dinner.answers[0]);
    await app.chat().getByText(dinner.questions[0], { exact: true }).waitFor();
    await button('Finish later').waitFor();
    await tap(app, 'Skip');
    const draft = app.draft('Mood check-in');
    await draft.getByText(ownWords, { exact: true }).waitFor();
    await draft.getByText(dinner.answers[0], { exact: true }).waitFor();
    await atEnd(app); await app.fits('own words'); await app.shot('own-words');
    await page.unroute(/\/summary$/);
    await button('Retry summary').click();
    await draft.getByText(dinner.summary, { exact: true }).waitFor();
    assert.equal(await draft.getByText(ownWords).count(), 0);
    await tap(app, 'Save');
    await receipt(app).waitFor();
    const [saved] = await moods();
    assert.deepEqual([saved.status, saved.values.reflection_answers.map(item => item.answer)], ['confirmed', [dinner.answers[0]]]);
    return app;
  },

  // Entries from before keep what they hold: a note in the person's words shows, and one Moodi wrote stays behind the conversation.
  async olderNotes(browser) {
    const app = await open(browser, 'older-notes', { seed: { actions: ['mood'] } });
    const { page, button } = app;
    await askedOnce(app);
    await app.say(dinner.answers[0]);
    await app.chat().getByText(dinner.questions[0], { exact: true }).waitFor();
    await tap(app, 'Skip');
    await app.draft('Mood check-in').getByText(dinner.summary, { exact: true }).waitFor();
    await tap(app, 'Save');
    await receipt(app).waitFor();
    const suggested = 'Dinner with old friends lifted my mood.';
    let kept = 'Ask how to plan more evenings like this.';
    await page.route(/\/entries$/, async route => {
      const response = await route.fetch();
      const body = await response.json();
      for (const entry of body.entries ?? []) {
        entry.values.session_note = kept;
        Object.assign(entry.ai_reflection, { status: 'ready', reply: { kind: 'note', text: suggested, source_ids: [] } });
      }
      await route.fulfill({ response, json: body });
    });
    const openEntry = async () => {
      await page.reload();
      await page.getByRole('tab', { name: 'Journey' }).click();
      await button(/^Mood check-in,/).first().click();
      await button('Done viewing mood entry').waitFor();
      await page.waitForTimeout(350);
    };
    await openEntry();
    await page.getByRole('heading', { name: 'Your note for next session', exact: true }).waitFor();
    await page.getByText(kept, { exact: true }).last().waitFor();
    await app.shot('own-note');
    kept = suggested;
    await openEntry();
    assert.equal(await page.getByRole('heading', { name: /next session/i }).count(), 0);
    assert.equal(await page.getByText(suggested, { exact: true }).count(), 0);
    await button('View conversation').click();
    await page.getByText('Note Moodi suggested', { exact: true }).waitFor();
    await page.getByText(suggested, { exact: true }).waitFor();
    await app.shot('suggested-note');
    return app;
  },

  // Previously saved safety text is upgraded to the same interactive card as structured support.
  async safety(browser) {
    const app = await open(browser, 'safety', { ...small, seed: { actions: ['mood'] } });
    const { page, button } = app;
    const { moods } = records(app);
    await page.route(/\/prepare$/, async route => {
      const response = await route.fetch();
      const entry = await response.json();
      if (entry.ai_preparation?.opening) Object.assign(entry.ai_preparation.opening, { introduction: support, reflection_prompt: null });
      await route.fulfill({ response, json: entry });
    });
    await page.route(/\/reflect$/, async route => {
      const response = await route.fetch();
      const entry = await response.json();
      if (entry.ai_reflection?.reply) entry.ai_reflection.reply.text = support;
      await route.fulfill({ response, json: entry });
    });
    await app.launch();
    await suggestion(app, 'Record my mood').click();
    await supportCard(app, false);
    assert.equal(await mood(app).count(), 0);
    assert.equal(await app.page.getByText(support, { exact: true }).count(), 0);
    await app.fits('opening'); await app.shot('opening');
    await tap(app, 'Continue check-in');
    await rate(page, 'Whole-day mood', 1);
    await tap(app, 'Continue');
    await tap(app, 'Skip');
    await supportCard(app, false);
    assert.notEqual(await app.input.getAttribute('placeholder'), 'Answer Moodi');
    await app.fits('reply'); await app.shot('reply');
    await tap(app, 'Back to Moodi chat');
    await app.button('Continue').waitFor();
    await tap(app, 'Continue');
    await supportCard(app, false);
    await tap(app, 'Review check-in');
    await button('Save').waitFor();
    assert.deepEqual((await moods()).map(entry => entry.status), ['draft']);
    return app;
  },

  async inlineMoodCrisis(browser) {
    const app = await open(browser, 'inline-mood-crisis', { seed: { actions: ['mood_full'] } });
    const { page, button } = app;
    const { moods, count } = records(app);
    await askedOnce(app);
    await app.input.fill(urgentDisclosure);
    await app.input.press('Enter');
    const card = await supportCard(app, true);
    assert.notEqual(await app.input.getAttribute('placeholder'), 'Answer Moodi');
    assert.equal(await page.getByText('Is there someone nearby who can stay with you right now?', { exact: true }).count(), 0);
    await page.evaluate(() => {
      window.__guidanceShare = [];
      Object.defineProperty(navigator, 'share', { configurable: true, value: async data => window.__guidanceShare.push(data.text) });
    });
    assert.deepEqual(await page.evaluate(() => window.__guidanceShare), []);
    await card.getByRole('button', { name: 'Share a message with someone you trust' }).click();
    await page.waitForFunction(() => window.__guidanceShare.length === 1);
    assert.doesNotMatch((await page.evaluate(() => window.__guidanceShare))[0], /hurt myself|check-in|Moodi/i);
    await app.fits('inline support'); await app.shot('support');
    await tap(app, 'Review check-in');
    await button('Save').waitFor();
    assert.deepEqual((await moods()).map(entry => entry.status), ['draft']);
    assert.equal(count(/\/confirm$/), 0);
    return app;
  },

  async homeMoodCrisis(browser) {
    const app = await open(browser, 'home-mood-crisis', { ...small, seed: { actions: ['mood_full'] } });
    const { page } = app;
    const { moods, count } = records(app);
    await homeReflection(app);
    await page.getByRole('textbox', { name: 'Your reply' }).fill(urgentDisclosure);
    await tap(app, 'Send reply');
    await supportCard(app, true);
    assert.equal(await page.getByRole('textbox', { name: 'Your reply' }).count(), 0);
    await app.fits('home support'); await app.shot('support');
    await tap(app, 'Back to Moodi chat');
    await app.input.waitFor();
    await tap(app, 'Continue');
    await supportCard(app, true);
    assert.deepEqual((await moods()).map(entry => entry.status), ['draft']);
    assert.equal(count(/\/confirm$/), 0);
    return app;
  },

  async homeManualCrisis(browser) {
    const app = await open(browser, 'home-manual-crisis', { seed: { actions: ['mood_full'] } });
    const { page } = app;
    const { moods, count } = records(app);
    await page.route(/\/prepare$/, route => route.fulfill({ status: 503, json: {} }));
    await tap(app, /^Record mood\./);
    await tap(app, 'Continue without AI');
    await rate(page, 'Whole-day mood', 2);
    await tap(app, 'Continue');
    await tap(app, 'Continue');
    await page.getByRole('textbox', { name: 'Optional note' }).fill(urgentDisclosure);
    await tap(app, 'Review check-in');
    await supportCard(app, true);
    await app.fits('manual support'); await app.shot('support');
    assert.equal(count(/\/reflect$/), 0, 'Manual review does not request a model follow-up');
    assert.equal(count(/\/confirm$/), 0);
    assert.deepEqual((await moods()).map(entry => entry.status), ['draft']);
    return app;
  },

  // Moodi's words are optional. The rating and the person's own note save without them.
  async withoutAI(browser) {
    const app = await open(browser, 'without-ai', { seed: { actions: ['mood'] } });
    const { page, button } = app;
    const { moods, count } = records(app);
    await page.route(/\/prepare$/, route => route.fulfill({ status: 503, json: {} }));
    await app.launch();
    await suggestion(app, 'Record my mood').click();
    await app.chat().getByRole('alert').waitFor();
    await app.fits('unavailable'); await app.shot('unavailable');
    await tap(app, 'Continue without AI');
    await mood(app).waitFor();
    await rate(page, 'Whole-day mood', 0);
    await tap(app, 'Continue');
    await tap(app, 'Skip');
    await app.chat().getByText('Anything you’d like to add?').waitFor();
    await app.say('Slept badly.');
    await button('Save').waitFor();
    assert.equal(count(/\/reflect$/), 0);
    await tap(app, 'Save');
    await receipt(app).waitFor();
    const [saved] = await moods();
    assert.deepEqual([saved.status, saved.values.mood_value], ['confirmed', 0]);
    assert.match(JSON.stringify(saved.values), /Slept badly\./);
    return app;
  },

  // Everything by keyboard, with less motion. Focus stays inside the check-in as its steps change.
  async keyboard(browser) {
    const app = await open(browser, 'keyboard', { ...desktop, reducedMotion: 'reduce', seed: { actions: ['mood', 'todo'] } });
    const { page } = app;
    const { moods } = records(app);
    const focused = () => page.evaluate(() => document.activeElement.ariaLabel);
    /** Tabs to a control, as a person would, and never needs a mouse. */
    async function tabTo(name) {
      const seen = [];
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        seen.push(await focused());
        if (seen.at(-1) === name) return;
      }
      assert.fail(`Never reached ${name}: ${seen.join(' | ')}`);
    }
    /** Presses the focused button at a person's pace, like `tap`. Sending an answer and its reply can take less than a double tap. */
    async function press() {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(450);
    }
    await app.launch();
    await suggestion(app, 'Record my mood').focus();
    await page.keyboard.press('Enter');
    await mood(app).waitFor();
    const inTurn = () => page.evaluate(() => Boolean(document.activeElement.closest('[aria-label="Mood check-in"]')));
    assert.ok(await inTurn(), 'The new question has the focus');
    await tabTo('Whole-day mood');
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
    const value = Number((await mood(app).getAttribute('aria-valuetext')).split(' ')[0]);
    await tabTo('Continue');
    await press();
    await app.chat().getByText('How was your energy?').waitFor();
    assert.ok(await inTurn());
    await tabTo('Skip');
    await press();
    await app.chat().getByText(question).waitFor();
    await app.shot('question');
    await app.input.focus();
    await page.keyboard.type('A walk helped.');
    await page.keyboard.press('Enter');
    await app.chat().getByText('How did it feel when you came back inside?').waitFor();
    await page.getByRole('button', { name: 'Skip', exact: true }).focus();
    await press();
    await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
    assert.ok(await inTurn());
    await tabTo('Save');
    await page.keyboard.press('Enter');
    await receipt(app).waitFor();
    assert.deepEqual((await moods()).map(entry => [entry.status, entry.values.mood_value]), [['confirmed', value]]);
    return app;
  },

  // Two guests at once, then a fresh start. A check-in belongs to the workspace it was opened in.
  async workspaces(browser) {
    const first = await open(browser, 'workspace-first', { seed: { actions: ['mood'] } });
    const second = await open(browser, 'workspace-second', { seed: { actions: ['mood', 'todo'] } });
    const [one, two] = [records(first), records(second)];
    for (const [app, value] of [[first, 2], [second, 9]]) {
      await app.launch();
      await suggestion(app, 'Record my mood').click();
      await mood(app).waitFor();
      await rate(app.page, 'Whole-day mood', value);
    }
    await tap(first, 'Continue');
    await tap(first, 'Skip');
    await first.chat().getByText(question).waitFor();
    await tap(first, 'Skip');
    await tap(first, 'Save');
    await receipt(first).waitFor();
    assert.deepEqual((await one.moods()).map(entry => [entry.status, entry.values.mood_value]), [['confirmed', 2]]);
    assert.ok((await two.moods()).every(entry => entry.status === 'draft'));
    assert.equal(await mood(second).getAttribute('aria-valuetext'), '9 out of 10');

    // A rated check-in is not thrown away by starting over. Put away, it no longer stands in the way.
    const restart = async () => {
      await tap(second, 'Minimize Moodi');
      const menu = second.button(/^Demo controls/);
      const panel = second.page.getByRole('complementary', { name: 'Demo controls' });
      const hasMenu = await menu.isVisible();
      if (hasMenu && !await panel.isVisible()) await menu.click();
      const asked = second.page.waitForEvent('dialog');
      const click = (hasMenu ? panel.getByRole('button', { name: 'Start over', exact: true })
        : second.button('Restart demo')).click();
      const dialog = await asked;
      const words = dialog.message();
      await dialog.accept();
      await click;
      return words;
    };
    assert.match(await restart(), /Finish your mood check-in first/);
    await tap(second, 'Ask Moodi');
    await tap(second, 'Continue');
    assert.equal(await mood(second).getAttribute('aria-valuetext'), '9 out of 10');
    await tap(second, 'Finish later');
    await fromTools(second, /Send the form/);
    await second.page.getByRole('radio', { name: 'Not done' }).waitFor();
    assert.match(await restart(), /Restart demo\?/);
    await second.button(/^Resume today’s check-in/).waitFor({ state: 'detached' });
    await second.launch();
    await second.button('Record a session').waitFor();
    assert.equal(await second.page.getByRole('radio').count(), 0);
    assert.equal(await second.page.getByText(/How do you feel today|Send the form/).count(), 0, 'Nothing follows into the new workspace');
    assert.deepEqual(second.errors, []);
    await second.context.close();
    return first;
  },
};

run('wave inline', flows);
