import { useRef, useState } from 'react';
import { Linking, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { theme } from '@/ui/theme';
import { openUaeAmbulance, shareSupportMessage, SUPPORT_TEXT, type CrisisSupport } from './crisisActions';
import { Reply, turnStyles } from './WaveTurn';

const { colors, type, spacing, radius, control } = theme;

/** The emergency number is UAE-specific, never inferred from device timezone.
 * Only the person decides whether to open their dialer or share the generic note. */
export function WaveCrisisSupport({ support, actionsOnly = false, announce = true }: {
  support: CrisisSupport; actionsOnly?: boolean; announce?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(SUPPORT_TEXT);
  const [feedback, setFeedback] = useState('');
  const busy = useRef(false);

  async function call() {
    if (busy.current) return;
    busy.current = true;
    setFeedback('');
    try {
      if (!await openUaeAmbulance(uri => Linking.openURL(uri))) {
        setFeedback('Your device couldn’t open the dialer. If you’re in the UAE, dial 998 from a phone.');
      }
    } finally { busy.current = false; }
  }

  async function share() {
    if (busy.current) return;
    busy.current = true;
    setFeedback('');
    try {
      const open = Platform.OS === 'web'
        ? typeof navigator !== 'undefined' && typeof navigator.share === 'function'
          ? async (message: string) => { await navigator.share({ text: message }); return 'shared' as const; }
          : undefined
        : async (message: string) => {
          const result = await Share.share({ message });
          return result.action === Share.dismissedAction ? 'cancelled' as const : 'shared' as const;
        };
      if (await shareSupportMessage(text, open) === 'edit') setEditing(true);
    } finally { busy.current = false; }
  }

  async function copy() {
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard) throw Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setFeedback('Message copied. You can paste it into a message to someone you trust.');
    } catch {
      setFeedback('Select and copy the message, then send it to someone you trust.');
    }
  }

  return <>
    {!actionsOnly ? <>
      <Text accessibilityLiveRegion={announce ? 'polite' : 'none'} style={turnStyles.text}>{support.acknowledgment}</Text>
      <Text style={turnStyles.text}>{support.kind === 'urgent_self_harm'
        ? 'Please call emergency services now and ask someone you trust to stay with you.'
        : 'Please reach out to someone you trust. If you might hurt yourself, call emergency services now. If no one is available, seek urgent mental health care.'}</Text>
    </> : null}
    <View role="group" accessibilityLabel="Reach human support" style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel="Get emergency help, 998, UAE ambulance" onPress={() => void call()}
      style={({ pressed }) => [styles.call, pressed && turnStyles.pressed]}>
      <SymbolView name={{ ios: 'phone.fill', android: 'call', web: 'call' }} size={20} tintColor={colors.panelInk} />
      <Text style={styles.callText}>Get emergency help · 998</Text>
    </Pressable>
    <Text style={styles.caption}>UAE ambulance service. Outside the UAE? Call your local emergency number.</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Share a message with someone you trust" onPress={() => void share()}
      style={({ pressed }) => [styles.share, pressed && turnStyles.pressed]}>
      <SymbolView name={{ ios: 'square.and.arrow.up', android: 'share', web: 'share' }} size={18} tintColor={colors.panelAccent} />
      <Text style={styles.shareText}>Reach someone you trust</Text>
    </Pressable>
    {editing ? <View style={styles.editor}>
      <Text style={styles.caption}>Edit this message before you copy it.</Text>
      <TextInput accessibilityLabel="Message for someone you trust" value={text} onChangeText={setText}
        multiline selectTextOnFocus style={styles.input} />
      <View style={turnStyles.choices}>
        <Reply primary label="Copy message" disabled={!text.trim()} onPress={() => void copy()} />
        <Reply label="Cancel" onPress={() => { setEditing(false); setFeedback(''); setText(SUPPORT_TEXT); }} />
      </View>
    </View> : null}
    {feedback ? <Text accessibilityLiveRegion="polite" style={styles.caption}>{feedback}</Text> : null}
    </View>
    {!actionsOnly && support.question ? <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{support.question}</Text> : null}
  </>;
}

export function MoodCrisisPrompt({ support, onExit, onContinue, continueLabel, exitLabel = 'Back to Moodi chat' }: {
  support: CrisisSupport; onExit: () => void; onContinue: () => void; continueLabel: string; exitLabel?: string;
}) {
  return <View style={styles.prompt}>
    <WaveCrisisSupport support={{ kind: support.kind, acknowledgment: support.acknowledgment }} />
    <View style={turnStyles.choices}>
      <Reply label={exitLabel} onPress={onExit} />
      <Reply quiet label={continueLabel} onPress={onContinue} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  prompt: { gap: spacing.small },
  card: { backgroundColor: colors.panelSurface, borderRadius: radius.card, padding: spacing.compact, gap: spacing.small,
    borderWidth: 1, borderColor: colors.panelLine },
  call: { minHeight: control.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.small, backgroundColor: colors.panelError, padding: spacing.small, borderRadius: radius.button },
  callText: { ...type.label, color: colors.panelInk, flexShrink: 1 },
  caption: { ...type.caption, color: colors.panelMuted },
  share: { minHeight: control.target, flexDirection: 'row', alignItems: 'center', gap: spacing.small,
    borderRadius: radius.button, borderWidth: 1, borderColor: colors.panelLine, justifyContent: 'center', padding: spacing.small },
  shareText: { ...type.label, color: colors.panelAccent, flexShrink: 1 },
  editor: { gap: spacing.small },
  input: { ...type.body, color: colors.panelText, borderWidth: 1, borderColor: colors.panelLine,
    borderRadius: radius.small, padding: spacing.small, minHeight: 110, textAlignVertical: 'top' },
});
