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

/** Everything the patient could check in on now. Home, Moodi's suggestions and its tools read the same list. */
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
    settled: results.every(result => result.settled),
    ready: results.every(result => result.settled && !result.error),
    retry: () => results.forEach(result => result.retry()),
  };
}

export function PendingCheckIns({ pending }: { pending: ReturnType<typeof usePendingCheckIns> }) {
  const { openTodoAction } = useMoodiPanel();
  return <>
    <TodayMoodActions result={pending.mood} refreshKey={pending.refreshKey} />
    <TodayActivityActions result={pending.activities} />
    <TodayPracticeActions result={pending.practices} />
    {pending.todos.length ? <TodoActionsSections actions={pending.todos} onOpen={openTodoAction} embedded /> : null}
  </>;
}
