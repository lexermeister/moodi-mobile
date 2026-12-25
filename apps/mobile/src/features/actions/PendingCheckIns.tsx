import { useMoodiPanel } from '../shell/MoodiPanel';
import { listActions } from './actionsApi';
import { TodayActivityActions, useTodayActivityActions } from './TodayActivityActions';
import { TodayMoodActions, useTodayMoodActions } from './TodayMoodActions';
import { TodayPracticeActions, useTodayPracticeActions } from './TodayPracticeActions';
import { TodoActionsSections } from './TodoActionsSections';
import { pendingTodos } from './todoDates';
import { isTodoAction } from './todoTypes';
import { useFocusedActionData } from './useFocusedActionData';
import { useLocalDay } from './useLocalDay';

/** Everything the patient could check in on now. Home and the agent's sheet read the same list. */
export function usePendingCheckIns(refreshKey: number) {
  // What is pending depends on the day, so an app left open overnight reads it again.
  const key = `${useLocalDay()}:${refreshKey}`;
  const actions = useFocusedActionData(listActions, key);
  const mood = useTodayMoodActions(key);
  const activities = useTodayActivityActions(key);
  const practices = useTodayPracticeActions(key);
  const todos = pendingTodos(actions.data?.filter(isTodoAction) ?? []);
  const results = [actions, mood, activities, practices];
  return {
    refreshKey, actions, mood, activities, practices, todos,
    count: (mood.data?.items.length ?? 0) + (activities.data?.length ?? 0) + (practices.data?.length ?? 0) + todos.length,
    loading: results.some(result => result.loading),
    ready: results.every(result => result.settled && !result.error),
  };
}

export function PendingCheckIns({ pending, agent }: { pending: ReturnType<typeof usePendingCheckIns>; agent?: boolean }) {
  const { openTodoAction } = useMoodiPanel();
  return <>
    <TodayMoodActions agent={agent} result={pending.mood} refreshKey={pending.refreshKey} />
    <TodayActivityActions agent={agent} result={pending.activities} />
    <TodayPracticeActions agent={agent} result={pending.practices} />
    {pending.todos.length ? <TodoActionsSections agent={agent} actions={pending.todos} onOpen={openTodoAction} embedded /> : null}
  </>;
}
