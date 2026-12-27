import { useMoodiPanel } from '../shell/MoodiPanel';
import { listActions } from './actionsApi';
import { homeRows, type HomeAction } from './homeRows';
import { NextActionRow } from './NextActionRow';
import { TodayActivityActions, useTodayActivityActions } from './TodayActivityActions';
import { TodayMoodActions, useTodayMoodActions } from './TodayMoodActions';
import { TodayPracticeActions, useTodayPracticeActions } from './TodayPracticeActions';
import { TodoActionRow } from './TodoActionsSections';
import { pendingTodos, todoStatus } from './todoDates';
import { isTodoAction } from './todoTypes';
import { useFocusedActionData } from './useFocusedActionData';
import { useLocalDay } from './useLocalDay';

/** Home's action rows: what the patient can check in on now, then what is planned next. */
export function usePendingCheckIns(refreshKey: number, limit: number) {
  // What is pending depends on the day, so an app left open overnight reads it again.
  const day = useLocalDay();
  const key = `${day}:${refreshKey}`;
  const actions = useFocusedActionData(listActions, key);
  const mood = useTodayMoodActions(key);
  const activities = useTodayActivityActions(key);
  const practices = useTodayPracticeActions(key);
  const results = [actions, mood, activities, practices];
  const todos = pendingTodos(actions.data?.filter(isTodoAction) ?? [])
    .map(action => ({ action, started: false, when: todoStatus(action, day) === 'overdue' ? 'Overdue' : undefined }))
    .sort((a, b) => Number(Boolean(a.when)) - Number(Boolean(b.when)));
  const open = [
    ...(mood.data?.items ?? []).map(({ action, draft }) => ({ action, started: Boolean(draft) })),
    ...[...activities.data?.items ?? [], ...practices.data?.items ?? []].map(({ action, latest }) => ({ action, started: Boolean(latest) })),
    ...todos,
  ];
  // What was finished on an earlier day is open again, so that read says nothing about today.
  const rest = [mood.data, activities.data, practices.data].flatMap((read): HomeAction[] => read?.day === day ? read.rest : []);
  const rows = homeRows(open, [...rest, ...actions.data?.filter(isTodoAction) ?? []], { limit, localDay: day });
  return {
    refreshKey, actions, mood, activities, practices, shown: rows.due, next: rows.next,
    todos: todos.filter(({ action }) => rows.due.has(action.id)),
    count: rows.due.size + rows.next.length,
    ready: results.every(result => result.settled && !result.error),
  };
}

export function PendingCheckIns({ pending }: { pending: ReturnType<typeof usePendingCheckIns> }) {
  const { openTodoAction } = useMoodiPanel();
  return <>
    <TodayMoodActions result={pending.mood} shown={pending.shown} refreshKey={pending.refreshKey} />
    <TodayActivityActions result={pending.activities} shown={pending.shown} />
    <TodayPracticeActions result={pending.practices} shown={pending.shown} />
    {pending.todos.map(({ action, when }) => <TodoActionRow key={action.id} action={action} when={when} onOpen={openTodoAction} />)}
    {pending.next.map(row => <NextActionRow key={row.action.id} row={row} />)}
  </>;
}
