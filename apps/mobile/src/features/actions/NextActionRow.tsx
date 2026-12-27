import { useRouter } from 'expo-router';
import { TodoRow } from '@/ui/TodoRow';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { actionKinds, actionTitle } from './actionPresentation';
import { scheduleSummary } from './actionSchedule';
import { isOneOffTodo, type NextRow } from './homeRows';
import { TodoActionRow } from './TodoActionsSections';

/** Planned for a later day. Only today's check-in can be logged, so this opens the plan and its next date. */
export function NextActionRow({ row: { action, day, when } }: { row: NextRow }) {
  const router = useRouter();
  const { openTodoAction } = useMoodiPanel();
  // A one-off can be finished ahead of its deadline, and its own page says when it is due.
  if (isOneOffTodo(action)) return <TodoActionRow action={action} when={when} onOpen={openTodoAction} />;
  return <TodoRow kind={actionKinds[action.type]} title={actionTitle(action)} when={when}
    subtitle={action.schedule && scheduleSummary({ ...action.schedule, date: day, repeat: null, alert: 'off' })}
    onPress={() => router.push({ pathname: '/actions/[actionId]/schedule', params: { actionId: action.id, next: day } })} />;
}
