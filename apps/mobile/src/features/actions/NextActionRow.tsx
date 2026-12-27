import { useState } from 'react';
import { useRouter } from 'expo-router';
import { TodoRow } from '@/ui/TodoRow';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { actionKinds, actionTitle } from './actionPresentation';
import { isOneOffTodo, type NextRow } from './homeRows';
import { TodoActionRow } from './TodoActionsSections';
import { nextActionSubtitle, UpcomingActionOverview } from './UpcomingActionOverview';

/** Planned for a later day. Only today's check-in can be logged, so this opens the plan and its next date. */
export function NextActionRow({ row }: { row: NextRow }) {
  const { action, when } = row;
  const router = useRouter();
  const [preview, setPreview] = useState(false);
  const { openTodoAction } = useMoodiPanel();
  // A one-off can be finished ahead of its deadline, and its own page says when it is due.
  if (isOneOffTodo(action)) return <TodoActionRow action={action} when={when} onOpen={openTodoAction} />;
  return <>
    <TodoRow kind={actionKinds[action.type]} title={actionTitle(action)} when={when}
      subtitle={nextActionSubtitle(row)} onPress={() => setPreview(true)} />
    {preview ? <UpcomingActionOverview row={row} onClose={() => setPreview(false)} onEdit={() => {
      setPreview(false);
      router.push({ pathname: '/actions/[actionId]/schedule', params: { actionId: action.id } });
    }} /> : null}
  </>;
}
