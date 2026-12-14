import assert from 'node:assert/strict';
import test from 'node:test';
import { briefSectionPoints, isPreSessionBrief } from '../src/features/journey/preSessionBrief.ts';

const original = {
  session_date: '2026-12-06', period_start: '2026-12-06', period_end: '2026-12-14', has_interval_records: true,
  brief_id: 'a'.repeat(64), revision: 2,
  sections: [
    { key: 'last_session', text: 'A walk helped.\nIt felt easier to talk.', bullets: ['A walk helped.', 'It felt easier to talk.'] },
    { key: 'since_last_session', text: 'You made time for a walk.' },
    { key: 'mood', text: 'Walking felt helpful.' },
    { key: 'carry_forward', text: 'What made it easier to start?' },
  ],
};

test('review edits replace only their section, and an empty review hides that section', () => {
  const reviewed = { ...original, reviewed_sections: { mood: [], carry_forward: ['Discuss sleep.', 'Mention the next walk.'] } };
  assert.equal(isPreSessionBrief(reviewed), true);
  assert.deepEqual(reviewed.sections.map(section => briefSectionPoints(reviewed, section)), [
    ['A walk helped.', 'It felt easier to talk.'], ['You made time for a walk.'], [], ['Discuss sleep.', 'Mention the next walk.'],
  ]);
  assert.equal(isPreSessionBrief({ ...original, reviewed_sections: { mood: [' '] } }), false);
});
