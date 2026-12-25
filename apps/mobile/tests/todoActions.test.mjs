import assert from 'node:assert/strict';
import test from 'node:test';
import { canReportTodoDate, suggestedTodoDueDate, todoStatus, todoOccurrenceDate, pendingTodos, nextTodoOccurrence, todoScheduleLabel } from '../src/features/actions/todoDates.ts';
import { isTodoAction, isTodoCandidate, todoTitle } from '../src/features/actions/todoTypes.ts';
import { calendarDateValue } from '../src/features/journey/upcomingSessionDateTime.ts';

const friday = '2026-12-11';
const candidate = {
  id: 'C1', type: 'todo', state: 'review_ready', actor: 'client',
  exact_task: 'Schedule a meeting with my manager', timing: 'by Friday',
  source_excerpt: "I'll schedule a meeting with my manager by Friday.", source_ids: ['S2'],
};
const action = {
  id: 'task-1', type: 'todo', state: 'active', recording_id: 'session-1',
  transcript_version: 'version-1', candidate_id: 'C1', agreed_timing: candidate.timing,
  source_excerpt: candidate.source_excerpt, source_ids: candidate.source_ids, revision: 1,
  settings: { exact_task: candidate.exact_task, due_date: friday },
  created_at: '2026-12-09T10:00:00Z', completed_at: null,
};

test('relative timing uses the session date and includes the session day', () => {
  const suggest = (timing, sessionDate) => suggestedTodoDueDate(timing, { sessionDate, localToday: '2027-01-02' });
  assert.equal(suggest('by Friday', '2026-12-09'), friday);
  assert.equal(suggest('by this Friday.', friday), friday);
  assert.equal(suggest('tomorrow', '2026-12-31'), '2027-01-01');
  assert.equal(suggest('by Friday', '2026-12-12'), '2026-12-18');
  assert.equal(suggest('by Friday', null), null);
});

test('explicit dates are accepted and unresolved timing leaves the due date unset', () => {
  assert.equal(suggestedTodoDueDate('by 2026-12-11'), friday);
  assert.equal(suggestedTodoDueDate('by December 11', { sessionDate: '2026-12-09', localToday: friday }), friday);
  assert.equal(suggestedTodoDueDate('February 30, 2026'), null);
  assert.equal(suggestedTodoDueDate('after work', { sessionDate: friday }), null);
  assert.equal(suggestedTodoDueDate('before our next session', { sessionDate: friday }), null);
  assert.equal(suggestedTodoDueDate(null, { sessionDate: friday }), null);
});

test('a fictional session date never creates a relative calendar deadline', () => {
  const demo = { sessionDate: '2027-05-10', fictional: true, localToday: '2027-05-10' };
  assert.equal(suggestedTodoDueDate('just Tuesday', demo), null);
  assert.equal(suggestedTodoDueDate('Tuesday', demo), null);
  assert.equal(suggestedTodoDueDate('May 11', demo), null);
  assert.equal(suggestedTodoDueDate('May 11, 2027', demo), '2027-05-11');
  assert.equal(suggestedTodoDueDate('Tuesday', { sessionDate: demo.sessionDate, localToday: friday }), null);
});

test('new titles stay separate from descriptions and older tasks use a compact title', () => {
  assert.equal(todoTitle('Schedule manager meeting', candidate.exact_task), 'Schedule manager meeting');
  assert.equal(todoTitle(null, candidate.exact_task), 'Schedule a meeting…');
  assert.equal(todoTitle(undefined, 'Send the form.'), 'Send the form');
});

test('a Friday deadline is open through local Friday and overdue from local Saturday', () => {
  const previousZone = process.env.TZ;
  try {
    for (const [zone, fridayNight, saturdayMidnight] of [
      ['Europe/Belgrade', '2026-12-11T22:59:59Z', '2026-12-11T23:00:00Z'],
      ['America/Los_Angeles', '2026-12-12T07:59:59Z', '2026-12-12T08:00:00Z'],
    ]) {
      process.env.TZ = zone;
      assert.equal(todoStatus(action, calendarDateValue(new Date(fridayNight))), 'open');
      assert.equal(todoStatus(action, calendarDateValue(new Date(saturdayMidnight))), 'overdue');
    }
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
  assert.equal(todoStatus({ ...action, settings: { ...action.settings, due_date: null } }, '2026-12-12'), 'open');
  assert.equal(todoStatus({ ...action, completed_at: '2026-12-12T10:00:00Z' }, '2026-12-12'), 'completed');
});

test('candidate and action responses accept optional dates and require transcript evidence', () => {
  assert.equal(isTodoCandidate(candidate), true);
  assert.equal(isTodoCandidate({ ...candidate, source_ids: [] }), false);
  assert.equal(isTodoAction(action), true);
  assert.equal(isTodoAction({ ...action, settings: { ...action.settings, due_date: null } }), true);
  assert.equal(isTodoAction({ ...action, settings: { ...action.settings, due_date: '2026-02-30' } }), false);
});

test('Today keeps open and overdue to-dos while the original history stays intact', async () => {
  const done = { ...action, completed_at: '2026-12-12T10:00:00Z' };
  const later = { ...action, id: 'later', settings: { ...action.settings, due_date: '2027-01-01' } };
  const all = Object.freeze([done, action, later]);
  assert.deepEqual(pendingTodos(all), [action, later]);
  assert.deepEqual(pendingTodos([done]), []);
  assert.equal(all[0].completed_at, done.completed_at);
});


test('recurring To-dos appear for their own local days and completing one does not complete the series', () => {
  const schedule = { date: '2027-01-04', time: '20:00', time_zone: 'Asia/Dubai', repeat: 'weekdays',
    end_date: '2027-01-08', alert: 'at', date_only_time: '09:00', custom: null };
  const repeated = { ...action, schedule, settings: { ...action.settings, due_date: schedule.date } };
  const monday = new Date('2027-01-03T21:00:00Z'); // Monday in Dubai.
  assert.equal(todoOccurrenceDate(repeated, monday), '2027-01-04');
  assert.deepEqual(pendingTodos([repeated], monday), [repeated]);
  const completed = {...repeated, occurrence_completions: [{ local_date: '2027-01-04', completed_at: monday.toISOString() }]};
  assert.equal(isTodoAction(completed), true);
  assert.deepEqual(pendingTodos([completed], monday), []);
  assert.equal(todoStatus(completed, '2027-01-03', monday), 'completed');
  assert.equal(nextTodoOccurrence(completed, monday), '2027-01-05');
  assert.match(todoScheduleLabel(completed, null, monday), /Weekdays/);
  const tuesday = new Date('2027-01-04T21:00:00Z');
  assert.deepEqual(pendingTodos([completed], tuesday), [completed]);
  assert.deepEqual(pendingTodos([completed], new Date('2027-01-08T21:00:00Z')), []);
  assert.equal(nextTodoOccurrence(completed, new Date('2027-01-08T21:00:00Z')), null);
});


test('report dates include past scheduled days and only the explicitly opened future alert', () => {
  const repeated = { ...action, schedule: {
    date: '2026-12-09', time_zone: 'UTC', repeat: 'weekdays', end_date: '2026-12-15',
  } };
  assert.equal(canReportTodoDate(repeated, '2026-12-10', friday), true);
  assert.equal(canReportTodoDate(repeated, '2026-12-12', friday, '2026-12-12'), false);
  assert.equal(canReportTodoDate(repeated, '2026-12-14', friday), false);
  assert.equal(canReportTodoDate(repeated, '2026-12-14', friday, '2026-12-14'), true);
  assert.equal(canReportTodoDate(repeated, '2026-12-16', friday, '2026-12-16'), false);
  assert.equal(canReportTodoDate(action, '2026-12-12', friday, '2026-12-12'), false);
});
