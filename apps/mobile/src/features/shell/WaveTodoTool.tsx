import { useEffect } from 'react';
import { Alert } from '@/ui/alert';
import { todoOutcomeLabels, todoTitle, type TodoAction, type TodoOutcomeStatus } from '../actions/todoTypes';
import { useTodoCheckIn } from '../actions/useTodoCheckIn';
import { useMoodiPanel } from './MoodiPanel';
import { useToolLife, useSingleTaps, type WaveToolProps } from './useToolTurn';
import { todoReceipt } from './waveReceipt';
import { answeredWith, leftLine, savedLine, todoQuestion } from './waveTool';
import { WaveOutcome } from './WaveOutcome';
import { Reply } from './WaveTurn';

const outcomes = Object.entries(todoOutcomeLabels) as [TodoOutcomeStatus, string][];

/** One to-do's outcome, asked in the chat. `useTodoCheckIn` holds the occurrence and saves it, as on the guided screen. */
export function WaveTodoTool({ id, action, occurrenceDate, onStep }: WaveToolProps & { action: TodoAction; occurrenceDate: string | null }) {
  const { finishTool, waveConversation: { describeTool } } = useMoodiPanel();
  const tap = useSingleTaps();
  const { date, occurrence, outcome, setOutcome, note, setNote, busy, error, recorded, canSave, save, started } = useTodoCheckIn({ action, occurrenceDate,
    onSaved: saved => {
      const entry = todoReceipt(saved, occurrence);
      finishTool([asked, answeredWith(todoOutcomeLabels[outcome!], note),
        savedLine(outcome === 'completed' ? `Marked “${title}” complete.` : `Logged the outcome for “${title}”.`, entry)]);
    } });
  const title = todoTitle(action.title, action.settings.exact_task);
  const question = todoQuestion(title, recorded?.outcome);
  const asked = { role: 'assistant' as const, text: question, seen: true };
  // A to-do has no draft on the server, so whatever was chosen here is lost unless the person agrees.
  useToolLife(started, async () => !started);
  useEffect(() => { describeTool(id, { text: question, title, day: occurrence }); }, [describeTool, id, occurrence, question, title]);

  function leave() {
    const discard = () => finishTool([asked, leftLine(false)]);
    if (!started) { discard(); return; }
    Alert.alert('Discard this to-do outcome?', 'Your selected outcome and note will be lost.', [
      { text: 'Keep working', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: discard },
    ]);
  }

  return <WaveOutcome question={question} options={outcomes} outcome={outcome} onOutcome={setOutcome} note={note} onNote={setNote}
    draft={{ kind: 'todo', title, day: date }} error={error} busy={busy} canSave={canSave} tap={tap} onStep={onStep}
    onSave={() => { if (outcome) void save(outcome, note); }}
    later={<Reply quiet label="Not now" disabled={busy} onPress={tap(leave)} />} />;
}
