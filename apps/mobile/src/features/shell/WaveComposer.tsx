import { SymbolView } from 'expo-symbols';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputKeyPressEvent } from 'react-native';
import { theme } from '@/ui/theme';
import type { useWaveConversation } from './useWaveConversation';

const web = Platform.OS === 'web';
const maxInputHeight = 132;
// Opening the chat with a mouse and keyboard is a request to type. On touch it would cover the suggestions with a keyboard.
const typesFirst = () => web && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export function WaveComposer({ conversation, toolsOpen, toolsButton, inPanel, onToggleTools, onSend }: {
  conversation: ReturnType<typeof useWaveConversation>;
  toolsOpen: boolean;
  toolsButton: Ref<ComponentRef<typeof Pressable>>;
  inPanel: boolean;
  onToggleTools: () => void;
  onSend: (message: string) => void;
}) {
  const { draft, setDraft, busy, status } = conversation;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const offline = status === 'offline';
  const canSend = !offline && !busy && Boolean(draft.trim());

  useEffect(() => {
    if (typesFirst()) input.current?.focus();
  }, []);
  useLayoutEffect(() => {
    // A native field grows by itself, unless `rows` fixes it. A browser textarea keeps its height until it is measured.
    if (!web || !input.current) return;
    const field = input.current as unknown as HTMLTextAreaElement;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, maxInputHeight)}px`;
  }, [draft]);

  function submit() {
    if (canSend) onSend(draft.trim());
  }
  function onKeyPress(event: TextInputKeyPressEvent) {
    const key = event.nativeEvent as unknown as KeyboardEvent;
    // Enter also confirms a word in Japanese, Chinese or Korean input. That must never send.
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing || key.keyCode === 229) return;
    event.preventDefault();
    submit();
  }

  // Always a real native view, so the text field never moves. See WaveChat.
  return <View collapsable={false} style={[styles.composer, inPanel ? styles.inPanel : styles.floating, focused && styles.focused]}>
    <Pressable ref={toolsButton} accessibilityRole="button" accessibilityLabel={toolsOpen ? 'Close tools' : 'Open tools'}
      aria-expanded={toolsOpen} onPress={onToggleTools}
      style={({ pressed }) => [styles.round, toolsOpen && styles.toolsOpen, pressed && styles.pressed]}>
      <View aria-hidden style={toolsOpen && styles.turned}>
        <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} size={22} tintColor={theme.colors.panelAccent} />
      </View>
    </Pressable>
    <TextInput ref={input} multiline rows={web ? 1 : undefined} style={[styles.input, web && styles.webInput]} accessibilityLabel="Message Moodi" editable={!offline}
      placeholder={offline ? 'Chat isn’t available right now' : 'Ask Moodi'} placeholderTextColor={theme.colors.panelMuted}
      value={draft} onChangeText={setDraft} maxLength={1500} returnKeyType="send" submitBehavior="submit"
      keyboardAppearance="dark" selectionColor={theme.colors.panelAccent}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onKeyPress={web ? onKeyPress : undefined} onSubmitEditing={web ? undefined : submit} />
    <Pressable accessibilityRole="button" accessibilityLabel="Send" accessibilityState={{ disabled: !canSend }}
      disabled={!canSend} onPress={submit}
      style={({ pressed }) => [styles.round, canSend ? styles.send : styles.sendDisabled, pressed && styles.pressed]}>
      <SymbolView name={{ ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' }} size={21}
        tintColor={canSend ? theme.colors.panelInk : theme.colors.panelMuted} />
    </Pressable>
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
  // 44 high with one line, so the text sits level with both buttons.
  input: { flex: 1, minWidth: 0, minHeight: theme.control.target, maxHeight: maxInputHeight, paddingHorizontal: theme.spacing.tiny,
    // iOS puts the spare line height above the letters.
    paddingTop: Platform.OS === 'ios' ? 8 : 10, paddingBottom: Platform.OS === 'ios' ? 12 : 10, textAlignVertical: 'center',
    color: theme.colors.panelText, ...theme.type.body },
  // The whole composer shows focus, so the browser's own ring inside it goes.
  webInput: { outlineStyle: 'none' as 'solid' },
  send: { backgroundColor: theme.colors.panelAccent },
  sendDisabled: { opacity: 0.5 },
  pressed: { opacity: 0.65 },
});
