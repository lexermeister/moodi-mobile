import { TodoRow } from '@/ui/TodoRow';
import { ActionLoadState } from './ActionLoadState';
import { listPracticeActions, listPracticeAttempts } from './actionsApi';
import { agreedRhythm } from './actionPresentation';
import { scheduleSummary } from './actionSchedule';
import { isAttemptPending } from './pendingAttempts';
import { practiceDraftLabel, practiceTitle } from './practiceFlowDomain';
import type { PracticeAction, PracticeAttempt } from './practiceTypes';
import { useScheduledCheckInOpeners } from './useCheckInOpeners';
import { useFocusedActionData } from './useFocusedActionData';

function subtitle(action: PracticeAction, latest?: PracticeAttempt): string {
  if (latest?.status === 'draft') return practiceDraftLabel(action.settings);
  const { duration_minutes: minutes } = action.settings;
  const schedule = action.schedule;
  const rhythm = schedule ? schedule.date && scheduleSummary({ ...schedule, alert: 'off' }) : agreedRhythm(action.settings);
  return [minutes === null ? null : `${minutes} min`, rhythm].filter(Boolean).join(' · ') || 'Log your practice';
}

async function loadActions() {
  const actions = await listPracticeActions();
  const rows = await Promise.all(actions.filter(action => action.state === 'active').map(async action => {
    const attempts: PracticeAttempt[] = await listPracticeAttempts(action.id, { reuseRecent: true }).catch(() => []);
    return { action, pending: isAttemptPending(action.settings, attempts, undefined, action.schedule), latest: attempts.find(item => item.status === 'draft') };
  }));
  return rows.filter(row => row.pending);
}

export function useTodayPracticeActions(refreshKey: number | string) {
  return useFocusedActionData(loadActions, refreshKey);
}

export function TodayPracticeActions({ result }: { result: ReturnType<typeof useTodayPracticeActions> }) {
  const { openPractice } = useScheduledCheckInOpeners();
  const { data: items = [], loading, error, retry } = result;
  const message = error instanceof Error ? error.message : error ? 'Could not load your practices.' : null;

  return <>
    <ActionLoadState loading={loading} loadingLabel="Loading practice actions" message={message}
      retryLabel="Retry practices" onRetry={retry} />
    {items.map(({ action, latest }) => <TodoRow key={action.id} kind="practice"
      title={practiceTitle(action.settings)} subtitle={subtitle(action, latest)}
      onPress={() => openPractice(action)} />)}
  </>;
}
