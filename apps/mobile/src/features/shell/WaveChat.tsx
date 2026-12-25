import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import type { useWaveConversation, WaveReply } from './useWaveConversation';

function MoodiMessage({ text, waiting = false }: { text: string; waiting?: boolean }) {
  return <View style={styles.moodiRow}>
    <View accessible={false} aria-hidden style={styles.avatar}>
      <MoodiWave width={15} color={theme.colors.panelAccent} />
    </View>
    <Text style={[styles.message, styles.moodi]} accessibilityLiveRegion="polite"
      accessibilityLabel={waiting ? 'Moodi is replying' : undefined}>{text}</Text>
  </View>;
}

export function WaveChat({ conversation, onReply }: {
  conversation: ReturnType<typeof useWaveConversation>;
  onReply: (reply: WaveReply) => void | Promise<void>;
}) {
  const [text, setText] = useState('');
  const { messages, busy, canSkip, archived, send } = conversation;
  const history = useRef<ComponentRef<typeof ScrollView>>(null);

  async function submit(cancel = false) {
    const message = cancel ? 'Don’t log it' : text.trim();
    if (!message || busy) return;
    setText('');
    const reply = await send(message, cancel);
    if (reply) await onReply(reply);
  }

  return <View style={styles.chat}>
    <ScrollView ref={history} style={styles.history}
      contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => history.current?.scrollToEnd({ animated: false })}>
      {messages.length === 0 && <MoodiMessage text={archived ? "I archived our last chat. What’s on your mind now?" : "Hey, how’s your day going?"} />}
      {messages.map(message => message.role === 'assistant'
        ? <MoodiMessage key={message.id} text={message.text} />
        : <Text key={message.id} style={[styles.message, styles.user]}>{message.text}</Text>)}
      {busy && <MoodiMessage text="•••" waiting />}
    </ScrollView>
    {canSkip && <Pressable accessibilityRole="button" disabled={busy}
      onPress={() => void submit(true)} style={styles.skip}>
      <Text style={styles.skipText}>Don’t log it</Text>
    </Pressable>}
    <View style={styles.composer}>
      <TextInput style={styles.input} accessibilityLabel="Message Moodi" placeholder={messages.length ? 'Reply to Moodi' : 'Tell me what you’ve been up to'}
        placeholderTextColor={theme.colors.panelMuted} value={text} onChangeText={setText} maxLength={1500}
        returnKeyType="send" onSubmitEditing={() => void submit()} submitBehavior="submit" />
      <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={!text.trim() || busy}
        onPress={() => void submit()} style={[styles.send, (!text.trim() || busy) && styles.disabled]}>
        <Text style={styles.arrow}>↑</Text>
      </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  chat: { flexShrink: 1, minHeight: 0, gap: 6, borderTopWidth: 1, borderColor: theme.colors.panelLine, paddingTop: 8 },
  history: { flexGrow: 0, flexShrink: 1, maxHeight: 320 },
  messages: { gap: 8, paddingBottom: 4 },
  moodiRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  avatar: { width: 24, height: 24, borderRadius: 12, marginTop: 5, backgroundColor: '#3B3549',
    alignItems: 'center', justifyContent: 'center' },
  moodi: { flexShrink: 1, backgroundColor: '#36313F', borderRadius: 13, paddingHorizontal: 10, paddingVertical: 7 },
  message: { fontSize: 14, lineHeight: 20, color: theme.colors.panelText, alignSelf: 'flex-start', maxWidth: '94%' },
  user: { alignSelf: 'flex-end', backgroundColor: '#454052', borderRadius: 15, paddingHorizontal: 12, paddingVertical: 8 },
  composer: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 12, borderRadius: 16,
    borderWidth: 1, borderColor: theme.colors.panelLine, color: theme.colors.panelText, fontSize: 14 },
  send: { minWidth: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.panelAccent },
  disabled: { opacity: 0.45 },
  skip: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  skipText: { fontSize: 13, color: theme.colors.panelAccent },
  arrow: { fontSize: 22, fontWeight: '600', color: theme.colors.panelInk },
});
