import assert from 'node:assert/strict';
import test from 'node:test';
import { canUseFictionalTherapistReview, therapistReviewUrl } from '../src/features/journey/therapistReviewDomain.ts';

test('fictional review is available in a guest workspace on either client, never on private or standalone', () => {
  assert.equal(canUseFictionalTherapistReview(true, false, 'maya-week'), true);
  for (const [workspaces, privateSession, demoCase] of [[false, false, 'maya-week'], [true, true, 'maya-week'], [true, false, undefined]]) {
    assert.equal(canUseFictionalTherapistReview(workspaces, privateSession, demoCase), false);
  }
});
test('native and web review links must stay at the configured origin with a fragment-only review key', () => {
  const origin = 'https://moodi.example';
  const link = origin + '/therapist-review#' + 'a'.repeat(43);
  assert.equal(therapistReviewUrl(link, origin + '/api'), link);
  assert.equal(therapistReviewUrl(link, '/api', origin), link);
  for (const invalid of [link.replace('moodi.example', 'other.example'), link.replace('/therapist-review', '/private-api'),
    link.replace('#', '?token='), link.slice(0, -1)]) {
    assert.throws(() => therapistReviewUrl(invalid, origin + '/api'));
  }
});
