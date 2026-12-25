import { TodoRow } from '@/ui/TodoRow';
import { ActionLoadState } from './ActionLoadState';
import { listPracticeActions, listPracticeAttempts } from './actionsApi';
import { agreedRhythm } from './actionPresentation';
import { scheduleSummary } from './actionSchedule';
import { dayInZone } from './moodSchedule';
import { isAttemptPending } from './pendingAttempts';
import { practiceDraftLabel, practiceTitle } from './practiceFlowDomain';
import type { PracticeAction, PracticeAttempt } from './practiceTypes';
import { useMoodiPanel } from '../shell/MoodiPanel';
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

export function TodayPracticeActions({ result, agent }: { result: ReturnType<typeof useTodayPracticeActions>; agent?: boolean }) {
  const { openPracticeCheckIn } = useMoodiPanel();
  const { data: items = [], loading, error, retry } = result;
  const message = error instanceof Error ? error.message : error ? 'Could not load your practices.' : null;

  function open(action: PracticeAction) {
    const zone = action.schedule?.time_zone;
    const day = zone ? { local_date: dayInZone(new Date(), zone).key, time_zone: zone } : undefined;
    openPracticeCheckIn(action.id, undefined, day);
  }

  return <>
    <ActionLoadState agent={agent} loading={loading} loadingLabel="Loading practice actions" message={message}
      retryLabel="Retry practices" onRetry={retry} />
    {items.map(({ action, latest }) => <TodoRow key={action.id} agent={agent} kind="practice"
      title={practiceTitle(action.settings)} subtitle={subtitle(action, latest)}
      onPress={() => open(action)} />)}
  </>;
}
