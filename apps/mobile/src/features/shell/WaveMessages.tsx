import { SymbolView } from 'expo-symbols';
import { useEffect, useEffectEvent, useRef, useState, type ComponentRef } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { ActionIcon } from '@/ui/ActionIcon';
import { FadeIn } from '@/ui/FadeIn';
import { MoodiWave } from '@/ui/MoodiWave';
import { theme } from '@/ui/theme';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';
import type { useWaveConversation } from './useWaveConversation';
import type { WaveChoice, WaveDestination, WaveDraft, WaveMessage, WaveOffer, WaveReminderRef, WaveTurn } from './waveConversation';
import { followsEnd } from './waveFollow';
import { dayLabel, receiptSummary, type WaveReceipt } from './waveReceipt';

const { colors, spacing, type, control, radius } = theme;
const destinationLabels: Record<WaveDestination, string> = {
  recording: 'Record a session', review: 'Open my last session', brief: 'Open session prep', reminders: 'Open reminders',
  mood: 'Open mood check-in', activity: 'Open check-in', practice: 'Open practice', todo: 'Open to-do',
};

const SECOND_TAP_MS = 700;

type Handlers = {
  onTurn: (turn: WaveTurn) => void;
  onRetry: () => void;
  onOpen: (destination: WaveDestination, id?: string | null, reminder?: WaveReminderRef) => void;
  onReceipt: (receipt: WaveReceipt) => void;
};

export function WaveMessages({ conversation, reduceMotion, hidden, ...handlers }: Handlers & {
  conversation: ReturnType<typeof useWaveConversation>; reduceMotion: boolean;
  /** Kept mounted while the tools are open, so the chat comes back where it was. */
  hidden: boolean;
}) {
  const { messages, busy, archived } = conversation;
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const following = useRef(true);
  const offset = useRef(0);
  const [behind, setBehind] = useState(false);
  const last = messages.at(-1);
  // A reminder's opening arrives just before the chat appears, so it is still new to the person.
  const [shownAtOpen] = useState(() => new Set(messages.filter(item => item !== last || !item.reminder).map(item => item.id)));
  const newReply = last?.role === 'assistant' && !shownAtOpen.has(last.id) ? last.text : null;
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

  const lastSent = messages.findLast(item => item.role === 'user')?.id;
  const onSent = useEffectEvent(() => {
    // Sending always returns to the end. A reply never pulls someone away from what they are reading.
    following.current = true;
    toEnd();
  });
  const onShown = useEffectEvent(() => {
    if (following.current) toEnd();
    else list.current?.scrollTo({ y: offset.current, animated: false });
  });
  useEffect(() => { onSent(); }, [lastSent]);
  useEffect(() => { if (!hidden) onShown(); }, [hidden]);

  return <View style={[styles.area, hidden && styles.hidden]}>
    <ScrollView ref={list} role="log" accessibilityLabel="Chat with Moodi" style={styles.list} contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" scrollEventThrottle={32} onScroll={onScroll}
      onContentSizeChange={() => { keepPlace(); if (!following.current) setBehind(true); }} onLayout={keepPlace}>
      {messages.length === 0 && archived ? <MoodiLine>
        <Text style={styles.text}>I archived our last chat. What’s on your mind now?</Text>
      </MoodiLine> : null}
      {messages.map(message => <FadeIn key={message.id} still={reduceMotion || shownAtOpen.has(message.id)}>
        {message.role === 'user' ? <Text style={[styles.text, styles.user]}>{message.text}</Text>
          : <MoodiLine>
            <Text accessibilityLiveRegion={message === last ? 'polite' : 'none'} style={styles.text}>{message.text}</Text>
            {message.receipt ? <Receipt receipt={message.receipt} onOpen={handlers.onReceipt} /> : null}
            {/* Next to the buttons that save it, also when something else was just saved. */}
            {message.draft ? <Draft draft={message.draft} open={message === last} /> : null}
            {message === last && !busy ? <Replies message={message} {...handlers} /> : null}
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

function MoodiLine({ children }: { children: React.ReactNode }) {
  return <View style={styles.moodi}>
    <View aria-hidden style={styles.avatar}><MoodiWave width={15} color={colors.panelAccent} /></View>
    <View style={styles.words}>{children}</View>
  </View>;
}

function Typing({ still }: { still: boolean }) {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const animation = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1_200, isInteraction: false,
      useNativeDriver: Platform.OS !== 'web' }));
    animation.start();
    return () => { animation.stop(); pulse.setValue(0); };
  }, [pulse, still]);
  return <View accessible role="status" accessibilityLabel="Moodi is replying" style={styles.typing}>
    {[0, 1, 2].map(index => <Animated.View key={index} style={[styles.dot, { opacity: still ? 0.7 : pulse.interpolate({
      inputRange: [0, 0.15 + index * 0.2, 0.35 + index * 0.2, 1], outputRange: [0.35, 1, 0.35, 0.35],
    }) }]} />)}
  </View>;
}

/** What Save would keep, laid out so a wrong detail is easy to spot. */
function Draft({ draft, open }: { draft: WaveDraft; open: boolean }) {
  return <View role="group" accessibilityLabel={`Draft, ${draft.title}`} style={styles.draft}>
    <View style={styles.draftHead}>
      <ActionIcon kind={draft.kind} agent />
      <View style={styles.receiptWords}>
        <Text style={styles.receiptTitle}>{draft.title}</Text>
        <Text style={styles.draftDay}>{dayLabel(draft.day)}{open ? ' · Not saved yet' : ''}</Text>
      </View>
    </View>
    {draft.lines.map(({ label, value }) => {
      // The text of a note needs no name beyond the title.
      const named = label !== draft.title;
      return <View key={label} style={[styles.draftLine, named && value.length <= 24 && styles.draftShort]}>
        {named ? <Text style={styles.draftLabel}>{label}</Text> : null}
        <Text style={styles.draftValue}>{value}</Text>
      </View>;
    })}
  </View>;
}

/** Only for an entry the server has stored. The words come from that record. */
function Receipt({ receipt, onOpen }: { receipt: WaveReceipt; onOpen: Handlers['onReceipt'] }) {
  const { title, detail, entry } = receiptSummary(receipt);
  const content = <>
    <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} size={18} tintColor={colors.panelSuccess} />
    <View style={styles.receiptWords}>
      <Text style={styles.receiptTitle}>{title}</Text>
      {detail ? <Text style={styles.receiptDetail}>{detail}</Text> : null}
    </View>
  </>;
  if (!entry && receipt.kind !== 'reminder') return <View style={styles.receipt}>{content}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}. View`} onPress={() => onOpen(receipt)}
    style={({ pressed }) => [styles.receipt, pressed && styles.pressed]}>
    {content}<Text style={styles.receiptLink}>View ›</Text>
  </Pressable>;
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
    if (choice.destination) onOpen(choice.destination, choice.action_id, message.reminder);
    else onTurn({ message: choice.label, choice: { offer_id: from.id, choice_id: choice.id } });
  }
  const declines = offer?.choices.some(choice => choice.role === 'decline');
  if (!offer && !failed && !destination && !canSkip) return null;
  return <View role="group" accessibilityLabel="Replies" style={styles.replies}>
    {offer?.kind === 'mood_consent' && !failed ? <Text style={styles.hint}>Only saved if you log it.</Text> : null}
    <View style={styles.choices}>
      {failed ? <Reply label="Try again" primary onPress={onRetry} /> : null}
      {offer?.choices.map(choice => <Reply key={choice.id} label={choice.label} primary={choice.role === 'accept' && !failed}
        onPress={() => choose(offer, choice)} />)}
      {!offer && !failed && destination ? <Reply label={destinationLabels[destination]}
        onPress={() => onOpen(destination, message.actionId)} /> : null}
      {canSkip && !declines ? <Reply quiet label={leave} onPress={() => onTurn({ message: leave, cancel: true })} /> : null}
    </View>
  </View>;
}

function Reply({ label, onPress, primary, quiet }: { label: string; onPress: () => void; primary?: boolean; quiet?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.reply, primary && styles.primary, quiet && styles.quiet, pressed && styles.pressed]}>
    <Text style={[styles.replyText, primary && styles.primaryText, quiet && styles.quietText]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  area: { flexShrink: 1, minHeight: 0 },
  hidden: { display: 'none' },
  // The top corners follow the panel, which the list fills to its edge.
  list: { flexGrow: 0, flexShrink: 1, maxHeight: 460, borderTopLeftRadius: 33, borderTopRightRadius: 33 },
  content: { gap: spacing.medium, paddingHorizontal: spacing.small, paddingTop: spacing.medium, paddingBottom: spacing.medium },
  text: { ...type.body, color: colors.panelText },
  user: { alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: colors.panelSelected, borderRadius: 20, overflow: 'hidden',
    paddingHorizontal: 14, paddingVertical: 9 },
  moodi: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatar: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.panelSelected, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0, gap: spacing.compact },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 24, alignSelf: 'flex-start' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.panelAccent },
  replies: { gap: spacing.small },
  hint: { ...type.secondary, color: colors.panelMuted },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.small },
  reply: { minHeight: control.target, maxWidth: '100%', justifyContent: 'center', borderRadius: 22, borderWidth: 1,
    borderColor: colors.panelLine, backgroundColor: colors.panelSurface, paddingHorizontal: spacing.medium, paddingVertical: spacing.small },
  replyText: { ...type.label, color: colors.panelText },
  primary: { backgroundColor: colors.panelAccent, borderColor: colors.panelAccent },
  primaryText: { color: colors.panelInk },
  quiet: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: spacing.small },
  quietText: { color: colors.panelAccent },
  draft: { gap: spacing.small, borderWidth: 1, borderColor: colors.panelLine, borderRadius: radius.button,
    backgroundColor: colors.panelSurface, padding: spacing.compact },
  draftHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.small },
  draftDay: { ...type.caption, color: colors.panelMuted },
  draftLine: { borderTopWidth: 1, borderColor: colors.panelLine, paddingTop: spacing.small, gap: 2 },
  draftShort: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.compact },
  draftLabel: { ...type.secondary, color: colors.panelMuted },
  draftValue: { ...type.label, fontWeight: '500', color: colors.panelText },
  receipt: { minHeight: control.target, flexDirection: 'row', alignItems: 'center', gap: spacing.small,
    backgroundColor: colors.panelSuccessSurface, borderRadius: radius.button, paddingHorizontal: spacing.compact, paddingVertical: spacing.small },
  receiptWords: { flex: 1, minWidth: 0 },
  receiptTitle: { ...type.label, color: colors.panelText },
  receiptDetail: { ...type.caption, color: colors.panelSuccess },
  receiptLink: { ...type.label, color: colors.panelSuccess },
  latest: { position: 'absolute', left: 0, right: 0, bottom: spacing.small, alignItems: 'center' },
  latestButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: spacing.compact,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.panelLine, backgroundColor: colors.panelSelected },
  latestText: { ...type.caption, fontWeight: '600', color: colors.panelText },
  pressed: { opacity: 0.65 },
});
