import assert from 'node:assert/strict';
import test from 'node:test';
import { openUaeAmbulance, shareSupportMessage, SUPPORT_TEXT } from '../src/features/shell/crisisActions.ts';

test('ambulance action only invokes the explicit dialer handler with the UAE number', async () => {
  const calls = [];
  const dial = async uri => { calls.push(uri); };
  assert.deepEqual(calls, []);
  assert.equal(await openUaeAmbulance(dial), true);
  assert.deepEqual(calls, ['tel:998']);
  assert.equal(await openUaeAmbulance(async () => { throw Error('no dialer'); }), false);
});

test('the prepared message is generic and sharing is explicit', async () => {
  const sent = [];
  assert.equal(await shareSupportMessage(SUPPORT_TEXT, async text => { sent.push(text); return 'shared'; }), 'shared');
  assert.deepEqual(sent, [SUPPORT_TEXT]);
  assert.match(SUPPORT_TEXT, /call me|stay with me/);
  assert.doesNotMatch(SUPPORT_TEXT, /session|transcript|Moodi/);
});

test('no native share and non-cancellation errors open the editable fallback; cancel does not', async () => {
  assert.equal(await shareSupportMessage(SUPPORT_TEXT), 'edit');
  assert.equal(await shareSupportMessage(SUPPORT_TEXT, async () => 'cancelled'), 'cancelled');
  assert.equal(await shareSupportMessage(SUPPORT_TEXT, async () => { throw { name: 'AbortError' }; }), 'cancelled');
  assert.equal(await shareSupportMessage(SUPPORT_TEXT, async () => { throw Error('not supported'); }), 'edit');
});
