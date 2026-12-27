import { SymbolView } from 'expo-symbols';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputKeyPressEvent } from 'react-native';
import { theme } from '@/ui/theme';
import { ReturnToChat } from '../actions/GuidedActionUI';
import type { useWaveConversation } from './useWaveConversation';

/** The open check-in asked something, so the message box answers that instead of talking to Moodi. */
export type WaveAnswer = {
  draft: string;
  placeholder: string;
  maxLength: number;
  /** The question is still on its way. Words can be written, and sent once it is there. */
  waiting: boolean;
  onText: (text: string) => void;
  onSend: (text: string) => void;
};

const web = Platform.OS === 'web';
const ios = Platform.OS === 'ios';
const maxInputHeight = 132;
// Opening the chat with a mouse and keyboard is a request to type. On touch it would cover the suggestions with a keyboard.
const typesFirst = () => web && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export function WaveComposer({ conversation, answer, toolsOpen, toolsButton, inPanel, onToggleTools, onSend, onReturnToChat }: {
  conversation: ReturnType<typeof useWaveConversation>;
  answer: WaveAnswer | null;
  toolsOpen: boolean;
  toolsButton: Ref<ComponentRef<typeof Pressable>>;
  inPanel: boolean;
  onToggleTools: () => void;
  onSend: (message: string) => void;
  onReturnToChat?: () => void;
}) {
  const { setDraft, busy, status, messages } = conversation;
  const draft = answer?.draft ?? conversation.draft;
  const writing = messages.at(-1)?.writing === true;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  // Answers go to the check-in itself, which works without the chat.
  const offline = !answer && status === 'offline';
  const ready = answer ? !answer.waiting : !offline && !busy;
  const asked = Boolean(answer && !answer.waiting);
  const canSend = ready && Boolean(draft.trim());

  useEffect(() => {
    if (typesFirst()) input.current?.focus();
  }, []);
  useEffect(() => {
    // They asked to write or change a note, so the box is where they go next.
    if (writing) input.current?.focus();
  }, [writing]);
  useEffect(() => {
    if (asked && typesFirst()) input.current?.focus();
  }, [asked]);
  useLayoutEffect(() => {
    // A native field grows by itself as you type, unless `rows` fixes it. A browser textarea keeps its height until it is measured.
    if (!web || !input.current) return;
    const field = input.current as unknown as HTMLTextAreaElement;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, maxInputHeight)}px`;
  }, [draft]);

  function submit(text = draft) {
    const words = text.trim();
    if (!ready || !words) return;
    if (answer) answer.onSend(words.slice(0, answer.maxLength));
    else onSend(words);
  }
  function write(text: string) {
    if (answer) answer.onText(text);
    else setDraft(text);
  }
  function onKeyPress(event: TextInputKeyPressEvent) {
    const key = event.nativeEvent as unknown as KeyboardEvent;
    // Enter also confirms a word in Japanese, Chinese or Korean input. That must never send.
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing || key.keyCode === 229) return;
    event.preventDefault();
    submit();
  }

  const field = <TextInput ref={input} multiline rows={web ? 1 : undefined} style={[styles.input, ios ? StyleSheet.absoluteFill : styles.fill, web && styles.webInput]} accessibilityLabel="Message Moodi" editable={!offline}
    placeholder={answer?.placeholder ?? (offline ? 'Chat isn’t available right now' : writing ? 'Write your note' : 'Ask Moodi')} placeholderTextColor={theme.colors.panelMuted}
    value={draft} onChangeText={write} maxLength={answer?.maxLength ?? 1500} returnKeyType="send" submitBehavior="submit"
    keyboardAppearance="dark" selectionColor={theme.colors.panelAccent}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onKeyPress={web ? onKeyPress : undefined}
    // Return can arrive before React has the last letters, so the field's own text is sent.
    onSubmitEditing={web ? undefined : event => submit(event.nativeEvent.text)} />;

  // Always a real native view, so the text field never moves. See WaveChat.
  return <View collapsable={false} style={[styles.composer, inPanel ? styles.inPanel : styles.floating, focused && styles.focused]}>
    <Pressable ref={toolsButton} accessibilityRole="button" accessibilityLabel={toolsOpen ? 'Close tools' : 'Open tools'}
      aria-expanded={toolsOpen} onPress={onToggleTools}
      style={({ pressed }) => [styles.round, toolsOpen && styles.toolsOpen, pressed && styles.pressed]}>
      <View aria-hidden style={toolsOpen && styles.turned}>
        <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} size={22} tintColor={theme.colors.panelAccent} />
      </View>
    </Pressable>
    {ios ? <View style={styles.fill}>
      <Text aria-hidden style={[styles.input, styles.sizer]}>{draft || ' '}</Text>
      {field}
    </View> : field}
    <Pressable accessibilityRole="button" accessibilityLabel="Send" accessibilityState={{ disabled: !canSend }}
      disabled={!canSend} onPress={() => submit()}
      style={({ pressed }) => [styles.round, canSend ? styles.send : styles.sendDisabled, pressed && styles.pressed]}>
      <SymbolView name={{ ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' }} size={21}
        tintColor={canSend ? theme.colors.panelInk : theme.colors.panelMuted} />
    </Pressable>
    {onReturnToChat ? <ReturnToChat onPress={onReturnToChat} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  composer: { flexShrink: 0, flexDirection: 'row', alignItems: 'flex-end', gap: theme.spacing.tiny, padding: 5,
    minHeight: theme.control.launcher, borderRadius: 28, borderWidth: 1, borderColor: theme.colors.panelLine },
  floating: { backgroundColor: theme.colors.panel, shadowColor: theme.colors.ink, shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22, shadowRadius: 16, elevation: 10 },
  inPanel: { backgroundColor: theme.colors.panelSurface },
  focused: { borderColor: theme.colors.panelAccent },
  round: { width: theme.control.target, height: theme.control.target, borderRadius: theme.radius.pill,
    alignItems: 'center', justifyContent: 'center' },
  toolsOpen: { backgroundColor: theme.colors.panelSelected },
  turned: { transform: [{ rotate: '45deg' }] },
  fill: { flex: 1, minWidth: 0 },
  // iOS sizes a field by its previous text when Moodi fills or clears it. This hidden copy keeps the height right.
  sizer: { opacity: 0 },
  // 44 high with one line, so the text sits level with both buttons.
  input: { minHeight: theme.control.target, maxHeight: maxInputHeight, paddingHorizontal: theme.spacing.tiny,
    // iOS puts the spare line height above the letters.
    paddingTop: Platform.OS === 'ios' ? 8 : 10, paddingBottom: Platform.OS === 'ios' ? 12 : 10, textAlignVertical: 'center',
    color: theme.colors.panelText, ...theme.type.body },
  // The whole composer shows focus, so the browser's own ring inside it goes.
  webInput: { outlineStyle: 'none' as 'solid' },
  send: { backgroundColor: theme.colors.panelAccent },
  sendDisabled: { opacity: 0.5 },
  pressed: { opacity: 0.65 },
});
