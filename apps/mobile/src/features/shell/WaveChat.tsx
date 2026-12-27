import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Keyboard, StyleSheet, Text, View, type Pressable } from 'react-native';
import { theme } from '@/ui/theme';
import { UpcomingActionOverview } from '../actions/UpcomingActionOverview';
import type { BreathingGuide } from '../actions/BreatheWithMoodi';
import type { useWaveConversation } from './useWaveConversation';
import type { WaveTools } from './useWaveTools';
import type { WaveReply, WaveTurn } from './waveConversation';
import { WaveComposer, type WaveAnswer } from './WaveComposer';
import { WaveSuggestions, WaveToolsMenu } from './WaveMenu';
import { WaveMessages } from './WaveMessages';
import { WaveToolResume, WaveToolTurn } from './WaveToolTurn';

/**
 * One surface with the composer at its foot. At rest the suggestions float above it. A conversation, a recording
 * update or the tools turn the same surface into a panel, and the composer never remounts in between.
 */
export function WaveChat({ conversation, tools, toolsOpen, setToolsOpen, toolsButton, update, notice, canRecord, reduceMotion,
  hidden, visible, onRecord, onReply, onBreathe, onReturnToChat, resume }: {
  conversation: ReturnType<typeof useWaveConversation>;
  tools: WaveTools;
  toolsOpen: boolean;
  setToolsOpen: (open: boolean) => void;
  toolsButton: Ref<ComponentRef<typeof Pressable>>;
  /** The latest recording's progress, above the conversation. */
  update: ReactNode;
  notice: string | null;
  canRecord: boolean;
  reduceMotion: boolean;
  /** Something else has the panel. An open check-in stays mounted here with its answers. */
  hidden: boolean;
  visible: boolean;
  onRecord: () => void;
  onReply: (reply: WaveReply | undefined) => void;
  onBreathe: (guide: BreathingGuide | null) => void;
  onReturnToChat: () => void;
  resume: Omit<Parameters<typeof WaveToolResume>[0], 'disabled'> | null;
}) {
  const [answer, setAnswer] = useState<WaveAnswer | null>(null);
  const toolMessage = conversation.messages.find(message => message.tool);
  const talking = conversation.messages.length > 0 || conversation.busy;
  const crisisNow = Boolean(conversation.messages.findLast(item => !item.tool)?.support);
  const toolVisible = visible && !toolsOpen && !crisisNow;
  const toolOpen = toolMessage && !toolMessage.tool?.folded && toolVisible;
  const showResume = toolsOpen || crisisNow ? null : resume;
  const inPanel = talking || toolsOpen || Boolean(update) || Boolean(notice) || Boolean(showResume);

  async function send(turn: WaveTurn) {
    if (conversation.busy) return;
    setToolsOpen(false);
    tools.clearError();
    onReply(await conversation.send(turn));
  }
  function sendDraft(message: string) {
    conversation.setDraft('');
    void send({ message });
  }
  async function retry() { onReply(await conversation.retry()); }

  // A shadow decides whether a native view is a real parent. This one and the composer change theirs when the panel appears,
  // so both stay real with `collapsable`. Otherwise the text field moves, and the keyboard closes on the first message.
  return <View collapsable={false} pointerEvents={inPanel ? 'auto' : 'box-none'}
    style={[styles.surface, inPanel && styles.panel, talking && !toolsOpen && !update && !notice && styles.panelToEdge, hidden && styles.hidden]}>
    {update && !toolsOpen ? <View style={[styles.update, talking && styles.updateAbove]}>{update}</View> : null}
    {notice && !toolsOpen ? <Text accessibilityRole="alert" aria-live="assertive" style={styles.notice}>{notice}</Text> : null}
    {talking ? <WaveMessages conversation={conversation} reduceMotion={reduceMotion} hidden={toolsOpen || hidden} crisisNow={crisisNow}
      tool={toolMessage ? <WaveToolTurn key={toolMessage.id} message={toolMessage} reduceMotion={reduceMotion} onAnswer={setAnswer}
        visible={toolVisible} onBreathe={onBreathe} onReturnToChat={onReturnToChat} /> : null}
      onTurn={turn => void send(turn)} onRetry={() => void retry()}
      onOpen={(destination, words, id, reminder) => void tools.openDestination(destination, id, reminder, words)} onReceipt={tools.openReceipt} /> : null}
    {toolsOpen ? <WaveToolsMenu tools={tools} canRecord={canRecord} onRecord={onRecord} /> : null}
    {!talking && !toolsOpen && !update && !showResume ? <WaveSuggestions tools={tools} inPanel={inPanel} reduceMotion={reduceMotion} /> : null}
    {showResume ? <WaveToolResume {...showResume} disabled={conversation.busy} /> : null}
    {tools.upcoming ? <UpcomingActionOverview row={tools.upcoming} onClose={tools.closeUpcoming} onEdit={tools.editUpcoming} /> : null}
    <WaveComposer key="composer" conversation={conversation} answer={toolOpen ? answer : null}
      toolsOpen={toolsOpen} toolsButton={toolsButton} inPanel={inPanel}
      onToggleTools={() => { Keyboard.dismiss(); setToolsOpen(!toolsOpen); }} onSend={sendDraft}
      onReturnToChat={toolOpen ? onReturnToChat : undefined} />
  </View>;
}

const styles = StyleSheet.create({
  surface: { flexShrink: 1, minHeight: 0, width: '100%', gap: theme.spacing.small, justifyContent: 'flex-end' },
  panel: { backgroundColor: theme.colors.panel, borderRadius: 34, padding: 7, borderWidth: 1, borderColor: theme.colors.panelLine,
    shadowColor: theme.colors.ink, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.22, shadowRadius: 16, elevation: 10 },
  hidden: { display: 'none' },
  // Older messages scroll out under the panel's own edge.
  panelToEdge: { paddingTop: 0 },
  update: { gap: theme.spacing.compact, paddingHorizontal: theme.spacing.compact, paddingTop: theme.spacing.compact },
  updateAbove: { borderBottomWidth: 1, borderColor: theme.colors.panelLine, paddingBottom: theme.spacing.compact },
  notice: { ...theme.type.secondary, color: theme.colors.panelError, paddingHorizontal: theme.spacing.compact, paddingTop: theme.spacing.small },
});
