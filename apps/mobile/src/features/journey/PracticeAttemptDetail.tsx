import { EntrySheet } from '@/ui/EntrySheet';
import { Button } from '@/ui/components';
import { PracticeSummary } from '../actions/PracticeUI';
import type { PracticeAttempt } from '../actions/practiceTypes';
import { practiceLogTime } from '../actions/practiceFlowDomain';

export function PracticeAttemptDetail({ attempt, onClose, onEdit }: {
  attempt: PracticeAttempt; onClose: () => void; onEdit: () => void;
}) {
  return <EntrySheet title="Relaxation / breathing practice" doneLabel="Done viewing breathing practice"
    onClose={onClose} action={<Button variant="secondary" label="Edit outcome" onPress={onEdit} />}>
    <PracticeSummary data={{ ...attempt, notes: attempt.notes_summary?.trim() || attempt.notes }} loggedAt={practiceLogTime(attempt)} saved />
  </EntrySheet>;
}
