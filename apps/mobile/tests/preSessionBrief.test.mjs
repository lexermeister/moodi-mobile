import assert from 'node:assert/strict';
import test from 'node:test';
import { briefSectionPoints, isPreSessionBrief, keyInsightPoints, priorityInsightPoints, NO_MOOD_INSIGHT } from '../src/features/journey/preSessionBrief.ts';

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

test('key insights retain legacy mood edits, omit the unused fallback, and deduplicate repeated prose', () => {
  assert.deepEqual(keyInsightPoints(original), ['You made time for a walk.', 'Walking felt helpful.']);
  const updated = { ...original, sections: original.sections.map(section => section.key === 'mood'
    ? { ...section, text: NO_MOOD_INSIGHT } : section) };
  assert.deepEqual(keyInsightPoints(updated), ['You made time for a walk.']);
  assert.deepEqual(keyInsightPoints({ ...updated, reviewed_sections: { mood: ['You made time for a walk.', 'Mention sleep.'] } }),
    ['You made time for a walk.', 'Mention sleep.']);
});

test('priority statements stay outside routine insights only when retained exactly', () => {
  const urgent = 'You reported a concern that needs attention.';
  const brief = { ...original, sections: original.sections.map(section => section.key === 'since_last_session'
    ? { ...section, text: urgent, bullets: [urgent, 'You tried the walk.'], priority_count: 1 } : section) };
  assert.equal(isPreSessionBrief(brief), true);
  assert.deepEqual(priorityInsightPoints(brief), [urgent]);
  assert.deepEqual(keyInsightPoints(brief), ['You tried the walk.', 'Walking felt helpful.']);
  const edited = { ...brief, reviewed_sections: { since_last_session: ['You tried the walk.'] } };
  assert.deepEqual(priorityInsightPoints(edited), []);
  assert.deepEqual(keyInsightPoints(edited), ['You tried the walk.', 'Walking felt helpful.']);
});
