import { SymbolView } from 'expo-symbols';
import { createContext, useEffect, useState, type ReactNode } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionIcon } from '@/ui/ActionIcon';
import { MoodiWave } from '@/ui/MoodiWave';
import { theme } from '@/ui/theme';
import type { WaveDraft } from './waveConversation';
import { dayLabel, receiptSummary, type WaveReceipt } from './waveReceipt';

// What a turn in the chat is made of. Moodi's replies and the check-ins opened in the chat share all of it.
const { colors, spacing, type, control, radius } = theme;

/** Brings the end of the chat into view, for a check-in that just moved on. */
export const FollowEnd = createContext<() => void>(() => undefined);

export function MoodiLine({ children }: { children: ReactNode }) {
  return <View style={turnStyles.moodi}>
    <View aria-hidden style={turnStyles.avatar}><MoodiWave width={15} color={colors.panelAccent} /></View>
    <View style={turnStyles.words}>{children}</View>
  </View>;
}

export function PersonLine({ children }: { children: string }) {
  return <Text style={[turnStyles.text, turnStyles.user]}>{children}</Text>;
}

export function Typing({ still, label = 'Moodi is replying' }: { still: boolean; label?: string }) {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const animation = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1_200, isInteraction: false,
      useNativeDriver: Platform.OS !== 'web' }));
    animation.start();
    return () => { animation.stop(); pulse.setValue(0); };
  }, [pulse, still]);
  return <View accessible role="status" accessibilityLabel={label} style={turnStyles.typing}>
    {[0, 1, 2].map(index => <Animated.View key={index} style={[turnStyles.dot, { opacity: still ? 0.7 : pulse.interpolate({
      inputRange: [0, 0.15 + index * 0.2, 0.35 + index * 0.2, 1], outputRange: [0.35, 1, 0.35, 0.35],
    }) }]} />)}
  </View>;
}

/** What Save would keep, laid out so a wrong detail is easy to spot. A check-in puts its controls inside. */
export function Draft({ draft, open, children }: { draft: WaveDraft; open: boolean; children?: ReactNode }) {
  return <View role="group" accessibilityLabel={`Draft, ${draft.title}`} style={turnStyles.draft}>
    <View style={turnStyles.draftHead}>
      <ActionIcon kind={draft.kind} agent />
      <View style={turnStyles.receiptWords}>
        <Text style={turnStyles.receiptTitle}>{draft.title}</Text>
        <Text style={turnStyles.draftDay}>{dayLabel(draft.day)}{open ? ' · Not saved yet' : ''}</Text>
      </View>
    </View>
    {draft.lines.map(({ label, value }) => {
      // The text of a note needs no name beyond the title.
      const named = label !== draft.title;
      return <View key={label} style={[turnStyles.draftLine, named && value.length <= 24 && turnStyles.draftShort]}>
        {named ? <Text style={turnStyles.draftLabel}>{label}</Text> : null}
        <Text style={turnStyles.draftValue}>{value}</Text>
      </View>;
    })}
    {children}
  </View>;
}

/** Only for an entry the server has stored. The words come from that record. */
export function Receipt({ receipt, onOpen }: { receipt: WaveReceipt; onOpen: (receipt: WaveReceipt) => void }) {
  const { title, detail, entry } = receiptSummary(receipt);
  const content = <>
    <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} size={18} tintColor={colors.panelSuccess} />
    <View style={turnStyles.receiptWords}>
      <Text style={turnStyles.receiptTitle}>{title}</Text>
      {detail ? <Text style={turnStyles.receiptDetail}>{detail}</Text> : null}
    </View>
  </>;
  if (!entry && receipt.kind !== 'reminder') return <View style={turnStyles.receipt}>{content}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}. View`} onPress={() => onOpen(receipt)}
    style={({ pressed }) => [turnStyles.receipt, pressed && turnStyles.pressed]}>
    {content}<Text style={turnStyles.receiptLink}>View ›</Text>
  </Pressable>;
}

export function Reply({ label, name = label, onPress, primary, quiet, selected, disabled = false }: {
  label: string;
  /** What a screen reader says, when the label leans on the words above it. */
  name?: string;
  onPress: () => void; primary?: boolean; quiet?: boolean; disabled?: boolean;
  /** One of several answers that can still be changed. */
  selected?: boolean;
}) {
  return <Pressable role={selected === undefined ? 'button' : 'radio'} aria-checked={selected} accessibilityLabel={name}
    accessibilityState={{ disabled, checked: selected }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [turnStyles.reply, primary && turnStyles.primary, quiet && turnStyles.quiet, selected && turnStyles.selected, disabled && turnStyles.disabled,
      pressed && turnStyles.pressed]}>
    <Text style={[turnStyles.replyText, primary && turnStyles.primaryText, quiet && turnStyles.quietText]}>{label}</Text>
  </Pressable>;
}

export const turnStyles = StyleSheet.create({
  text: { ...type.body, color: colors.panelText },
  user: { alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: colors.panelSelected, borderRadius: 20, overflow: 'hidden',
    paddingHorizontal: 14, paddingVertical: 9 },
  moodi: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatar: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.panelSelected, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0, gap: spacing.compact },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 24, alignSelf: 'flex-start' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.panelAccent },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.small },
  reply: { minHeight: control.target, maxWidth: '100%', justifyContent: 'center', borderRadius: 22, borderWidth: 1,
    borderColor: colors.panelLine, backgroundColor: colors.panelSurface, paddingHorizontal: spacing.medium, paddingVertical: spacing.small },
  replyText: { ...type.label, color: colors.panelText },
  primary: { backgroundColor: colors.panelAccent, borderColor: colors.panelAccent },
  primaryText: { color: colors.panelInk },
  selected: { borderColor: colors.panelAccent, backgroundColor: colors.panelSelected },
  // Pulled back a little, so it still lines up with the words above when it wraps onto a row of its own.
  quiet: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: spacing.small, marginLeft: -6 },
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
  error: { ...type.secondary, color: colors.panelError },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.65 },
});
