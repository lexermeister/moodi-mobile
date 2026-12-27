import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useEffectEvent, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { FadeIn } from '@/ui/FadeIn';
import { theme } from '@/ui/theme';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';
import type { useWaveConversation } from './useWaveConversation';
import type { WaveChoice, WaveDestination, WaveMessage, WaveOffer, WaveReminderRef, WaveTurn } from './waveConversation';
import { followsEnd } from './waveFollow';
import { WaveCrisisSupport } from './WaveCrisisSupport';
import type { WaveReceipt } from './waveReceipt';
import { FollowEnd, MoodiLine, PersonLine, Receipt, Draft, Reply, turnStyles, Typing } from './WaveTurn';

const { colors, spacing, type, radius } = theme;
const destinationLabels: Record<WaveDestination, string> = {
  recording: 'Record a session', review: 'Open my last session', brief: 'Open session prep', reminders: 'Open reminders',
  mood: 'Open mood check-in', activity: 'Open check-in', practice: 'Open practice', todo: 'Open to-do',
};

const SECOND_TAP_MS = 700;

type Handlers = {
  onTurn: (turn: WaveTurn) => void;
  onRetry: () => void;
  onOpen: (destination: WaveDestination, words: string, id?: string | null, reminder?: WaveReminderRef) => void;
  onReceipt: (receipt: WaveReceipt) => void;
};

export function WaveMessages({ conversation, reduceMotion, hidden, crisisNow, tool, ...handlers }: Handlers & {
  conversation: ReturnType<typeof useWaveConversation>; reduceMotion: boolean;
  /** Kept mounted while the tools are open, so the chat comes back where it was. */
  hidden: boolean;
  crisisNow: boolean;
  /** The check-in open in the chat, shown at the message that holds its place. */
  tool: ReactNode;
}) {
  const { messages, busy } = conversation;
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const following = useRef(true);
  const offset = useRef(0);
  const [behind, setBehind] = useState(false);
  const lastConversation = messages.findLast(item => !item.tool);
  const latestSupport = messages.findLast(item => item.support);
  const last = crisisNow ? lastConversation : messages.at(-1);
  // A reminder's opening arrives just before the chat appears, so it is still new to the person.
  const [shownAtOpen] = useState(() => new Set(messages.filter(item => item !== last || !item.reminder).map(item => item.id)));
  const newReply = last?.role === 'assistant' && !last.tool && !shownAtOpen.has(last.id) ? last.text : null;
  useRecordingAnnouncement(newReply);

  function moved(top: number, left: number) {
    following.current = followsEnd(following.current, { from: offset.current, top, left });
    offset.current = top;
  }
  /** The web can report a move after the new size that came with it, or skip it. The list itself always knows. */
  function look() {
    if (Platform.OS !== 'web') return;
    const node = list.current?.getScrollableNode() as unknown as HTMLElement | undefined;
    if (node?.clientHeight) moved(node.scrollTop, node.scrollHeight - node.scrollTop - node.clientHeight);
  }
  function toEnd() {
    list.current?.scrollToEnd({ animated: false });
    look();
  }
  function onScroll({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }: NativeSyntheticEvent<NativeScrollEvent>) {
    if (hidden || !layoutMeasurement.height) return;
    moved(contentOffset.y, contentSize.height - contentOffset.y - layoutMeasurement.height);
    if (following.current) setBehind(false);
  }
  function keepPlace() {
    look();
    if (following.current) toEnd();
  }

  const opened = messages.find(item => item.tool);
  // Something the person did last: words they sent, or a check-in they opened or picked up again.
  const lastSent = `${messages.findLast(item => item.role === 'user')?.id}:${opened?.id}:${opened?.tool?.opened}`;
  const onSent = useEffectEvent(() => {
    // Sending always returns to the end. A reply never pulls someone away from what they are reading.
    following.current = true;
    toEnd();
  });
  const onShown = useEffectEvent(() => {
    if (following.current) toEnd();
    else list.current?.scrollTo({ y: offset.current, animated: false });
  });
  /** Moving a check-in on is the same as sending: its next question belongs in view. */
  const followEnd = useCallback(() => {
    following.current = true;
    list.current?.scrollToEnd({ animated: false });
  }, []);
  useEffect(() => { onSent(); }, [lastSent]);
  useEffect(() => { if (!hidden) onShown(); }, [hidden]);
  useEffect(() => { if (crisisNow && !hidden) followEnd(); }, [crisisNow, followEnd, hidden]);

  // iOS sends a tap at the top of the screen to this list as "scroll to top". Here that tap closes the breathing guide or
  // minimizes the chat, and both have to come back to the same place.
  return <View style={[styles.area, hidden && styles.hidden]}>
    <ScrollView ref={list} role="log" accessibilityLabel="Chat with Moodi" scrollsToTop={false} style={styles.list} contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" scrollEventThrottle={32} onScroll={onScroll}
      onContentSizeChange={() => { keepPlace(); if (!following.current) setBehind(true); }} onLayout={keepPlace}>
      {messages.map(message => <FadeIn key={message.id} still={reduceMotion || message.seen || shownAtOpen.has(message.id)}>
        {message.tool ? <View style={crisisNow ? styles.hidden : undefined}><FollowEnd value={followEnd}>{tool}</FollowEnd></View>
          : message.role === 'user' ? <PersonLine>{message.text}</PersonLine>
          : <MoodiLine>
            {message === latestSupport && message.support && !message.receipt ? <>
              <Text accessibilityLiveRegion={message === last ? 'polite' : 'none'} style={turnStyles.text}>{message.support.acknowledgment}</Text>
              <Text style={turnStyles.text}>{message.support.kind === 'urgent_self_harm'
                ? 'Please call emergency services now and ask someone you trust to stay with you.'
                : 'Please reach out to someone you trust. If you might hurt yourself, call emergency services now. If no one is available, seek urgent mental health care.'}</Text>
            </> : <Text accessibilityLiveRegion={message === last ? 'polite' : 'none'} style={turnStyles.text}>{message.text}</Text>}
            {message.receipt ? <Receipt receipt={message.receipt} onOpen={handlers.onReceipt} /> : null}
            {/* Next to the buttons that save it, also when something else was just saved. */}
            {message === latestSupport ? <WaveCrisisSupport /> : null}
            {message === latestSupport && !message.receipt && message.support?.question
              ? <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{message.support.question}</Text> : null}
            {!message.support && message.draft ? <Draft draft={message.draft} open={message === last} /> : null}
            {message === last && !busy && !message.support ? <Replies message={message} {...handlers} /> : null}
          </MoodiLine>}
      </FadeIn>)}
      {busy ? <MoodiLine><Typing still={reduceMotion} /></MoodiLine> : null}
    </ScrollView>
    {behind ? <View pointerEvents="box-none" style={styles.latest}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go to the latest message" hitSlop={6} style={styles.latestButton}
        onPress={() => { following.current = true; setBehind(false); list.current?.scrollToEnd({ animated: !reduceMotion }); }}>
        <SymbolView name={{ ios: 'arrow.down', android: 'arrow_downward', web: 'arrow_downward' }} size={16} tintColor={colors.panelAccent} />
        <Text style={styles.latestText}>Latest</Text>
      </Pressable>
    </View> : null}
  </View>;
}

/** The answers for the question that is open now. Older questions keep their words and lose their buttons. */
function Replies({ message, onTurn, onRetry, onOpen }: Handlers & { message: WaveMessage }) {
  const { offer, failed, destination, canSkip, writing } = message;
  const leave = writing ? 'Don’t save' : 'Don’t log it';
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SECOND_TAP_MS);
    return () => clearTimeout(timer);
  }, []);
  function choose(from: WaveOffer, choice: WaveChoice) {
    // This draft's Save appears where the one just tapped was. A second tap was meant for that one.
    if (message.receipt && message.draft && !settled) return;
    if (choice.destination) onOpen(choice.destination, choice.label, choice.action_id, message.reminder);
    else onTurn({ message: choice.label, choice: { offer_id: from.id, choice_id: choice.id } });
  }
  const declines = offer?.choices.some(choice => choice.role === 'decline');
  if (!offer && !failed && !destination && !canSkip) return null;
  return <View role="group" accessibilityLabel="Replies" style={styles.replies}>
    {offer?.kind === 'mood_consent' && !failed ? <Text style={styles.hint}>Only saved if you log it.</Text> : null}
    <View style={turnStyles.choices}>
      {failed ? <Reply label="Try again" primary onPress={onRetry} /> : null}
      {offer?.choices.map(choice => <Reply key={choice.id} label={choice.label} primary={choice.role === 'accept' && !failed}
        onPress={() => choose(offer, choice)} />)}
      {!offer && !failed && destination ? <Reply label={destinationLabels[destination]}
        onPress={() => onOpen(destination, destinationLabels[destination], message.actionId)} /> : null}
      {canSkip && !declines ? <Reply quiet label={leave} onPress={() => onTurn({ message: leave, cancel: true })} /> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  area: { flexShrink: 1, minHeight: 0 },
  hidden: { display: 'none' },
  // The top corners follow the panel, which the list fills to its edge.
  list: { flexGrow: 0, flexShrink: 1, maxHeight: 460, borderTopLeftRadius: 33, borderTopRightRadius: 33 },
  content: { gap: spacing.medium, paddingHorizontal: spacing.small, paddingTop: spacing.medium, paddingBottom: spacing.medium },
  replies: { gap: spacing.small },
  hint: { ...type.secondary, color: colors.panelMuted },
  latest: { position: 'absolute', left: 0, right: 0, bottom: spacing.small, alignItems: 'center' },
  latestButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: spacing.compact,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.panelLine, backgroundColor: colors.panelSelected },
  latestText: { ...type.caption, fontWeight: '600', color: colors.panelText },
});
