import { useRef, useState } from 'react';
import { saveTodoOutcome } from './actionsApi';
import { canReportTodoDate, todoDone, todoReportDate } from './todoDates';
import { latestTodoOutcome, type TodoAction, type TodoOutcomeStatus } from './todoTypes';

/**
 * One to-do's outcome for one occurrence. The guided screen and the chat are two views of this, so the same dates
 * can be reported and an outcome is saved the same way in both.
 */
export function useTodoCheckIn({ action, occurrenceDate, onSaved }: {
  action: TodoAction;
  occurrenceDate?: string | null;
  /** Called with the action as the server stored it. */
  onSaved: (action: TodoAction) => void;
}) {
  const recurring = Boolean(action.schedule?.repeat);
  const { today, timeZone, date: initialDate } = todoReportDate(action, occurrenceDate);
  const [date, setDate] = useState(initialDate);
  const [outcome, setOutcome] = useState<TodoOutcomeStatus | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const occurrence = recurring ? date : null;
  const completed = todoDone(action, date);
  const validDate = canReportTodoDate(action, date, today, occurrenceDate);
  const canSave = validDate && !completed;

  async function save(status: TodoOutcomeStatus, text = '') {
    if (!canSave || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveTodoOutcome(action, { outcome: status, date, occurrence, note: text, timeZone }));
      setOutcome(null);
      setNote('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the outcome. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return {
    recurring, today, date, setDate, outcome, setOutcome, note, setNote, busy, error, clearError: () => setError(null),
    started: busy || Boolean(outcome || note.trim() || date !== initialDate),
    occurrence, recorded: latestTodoOutcome(action, occurrence), completed, validDate, canSave, save,
    reset() { setDate(initialDate); setOutcome(null); setNote(''); setError(null); },
  };
}
