import { useEffect, useEffectEvent } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { ActionIcon, type ActionKind } from '@/ui/ActionIcon';
import { useMoodiPanel } from './MoodiPanel';
import { useTurnFocus, type WaveToolProps } from './useToolTurn';
import type { WaveMessage } from './waveConversation';
import { WaveMoodTool } from './WaveMoodTool';
import { WavePracticeTool } from './WavePracticeTool';
import { WaveTodoTool } from './WaveTodoTool';
import { MoodiLine, Reply, turnStyles, Typing } from './WaveTurn';

const names = { mood: 'Mood check-in', practice: 'Practice', todo: 'To-do' };

/** One turn of the chat that holds a check-in: its question, its controls, and one row while the person talks to Moodi. */
export function WaveToolTurn({ message, visible, reduceMotion, onAnswer, onBreathe, onReturnToChat }: Pick<WaveToolProps, 'reduceMotion' | 'onAnswer' | 'onBreathe'> & {
  message: WaveMessage;
  visible: boolean;
  onReturnToChat: () => void;
}) {
  const { chatTool, moodSession, practiceSession, todoAction, todoOccurrenceDate, waveConversation } = useMoodiPanel();
  const { turn, onStep } = useTurnFocus();
  const { kind, folded = false, opened, title = names[kind] } = message.tool!;
  const onOpened = useEffectEvent(onStep);
  useEffect(() => { onOpened(); }, [opened]);

  const props: WaveToolProps = { id: message.id, active: visible && !folded, reduceMotion, onStep, onAnswer, onBreathe };
  // The check-in itself arrives a moment after its turn, once the server has said it can be opened.
  const live = chatTool === message.id;
  const tool = live && kind === 'mood' && moodSession?.draft ?
      <WaveMoodTool key={moodSession.draft.id} {...props} action={moodSession.action} draft={moodSession.draft} onReturnToChat={onReturnToChat} />
    : live && kind === 'practice' && practiceSession ?
      <WavePracticeTool key={`${practiceSession.actionId}:${practiceSession.reminderDay?.local_date ?? ''}`} {...props}
        actionId={practiceSession.actionId} reminderDay={practiceSession.reminderDay} />
    : live && kind === 'todo' && todoAction ?
      <WaveTodoTool key={todoAction.id + (todoOccurrenceDate ?? '')} {...props} action={todoAction} occurrenceDate={todoOccurrenceDate} />
    : <MoodiLine><Typing still={reduceMotion} label="Opening your check-in" /></MoodiLine>;

  return <View ref={turn} tabIndex={-1} role="group" accessibilityLabel={title} style={styles.turn}>
    {folded ? <MoodiLine>
      {message.text ? <Text style={turnStyles.text}>{message.text}</Text> : null}
      <WaveToolResume kind={kind} title={title} disabled={waveConversation.busy} onPress={() => waveConversation.resumeTool(message.id)} />
    </MoodiLine> : null}
    {/* Folding only hides the steps, so answers, timers and a question on its way are all still here afterwards. */}
    <View style={folded ? styles.hidden : null}>{tool}</View>
  </View>;
}

export function WaveToolResume({ kind, title, disabled, onPress }: {
  kind: ActionKind; title: string; disabled?: boolean; onPress: () => void;
}) {
  return <View style={[turnStyles.draft, styles.row]}>
    <ActionIcon kind={kind} agent />
    <View style={turnStyles.receiptWords}>
      <Text style={turnStyles.receiptTitle}>{title}</Text>
      <Text style={turnStyles.draftDay}>Still open</Text>
    </View>
    <Reply label="Continue" disabled={disabled} onPress={onPress} />
  </View>;
}

const styles = StyleSheet.create({
  // It takes focus only so the keyboard has somewhere to go on from. The next control shows the ring.
  turn: { ...Platform.select({ web: { outlineStyle: 'none' as 'solid' } }) },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  hidden: { display: 'none' },
});
