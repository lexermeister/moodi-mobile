import { useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { theme } from '@/ui/theme';
import { publishWaveTrace } from '../agent/inspectSession';
import { moodiFetch } from '../demo/workspaceSession';

export type WaveReply = {
  message: string;
  waiting: boolean;
  changed: boolean;
  destination: 'recording' | 'review' | 'brief' | 'reminders' | 'mood' | 'activity' | 'practice' | 'todo' | null;
  action_id: string | null;
};

export function WaveChat({ onReply }: { onReply: (reply: WaveReply) => void | Promise<void> }) {
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<{ user: boolean; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ id: string; text: string } | null>(null);
  const sending = useRef(false);
  const history = useRef<ComponentRef<typeof ScrollView>>(null);

  async function send() {
    const message = text.trim();
    if (!message || sending.current) return;
    sending.current = true;
    setBusy(true);
    setText('');
    setMessages(current => [...current.slice(-11), { user: true, text: message }]);
    const id = pending.current?.id ?? crypto.randomUUID();
    publishWaveTrace(id);
    try {
      const response = await moodiFetch('/api/demo/agent/wave/' + id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message, previous: pending.current?.text,
          time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        }),
      });
      if (!response.ok) throw new Error('Wave request failed');
      const reply: WaveReply = await response.json();
      publishWaveTrace(id);
      const previous = pending.current?.text;
      pending.current = reply.waiting ? {
        id, text: [previous, message].filter(Boolean).join('\n').slice(-3000),
      } : null;
      setMessages(current => [...current, { user: false, text: reply.message }]);
      await onReply(reply);
    } catch {
      pending.current = null;
      setMessages(current => [...current, { user: false, text: 'I couldn’t finish that. Try again.' }]);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <View style={styles.chat}>
    {messages.length > 0 && <ScrollView ref={history} style={styles.history}
      contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => history.current?.scrollToEnd({ animated: false })}>
      {messages.map((message, index) =>
        <Text key={index} accessibilityLiveRegion={message.user ? 'none' : 'polite'}
          style={[styles.message, message.user && styles.user]}>{message.text}</Text>)}
    </ScrollView>}
    <View style={styles.composer}>
      <TextInput style={styles.input} accessibilityLabel="Message Moodi" placeholder="Message Moodi"
        placeholderTextColor={theme.colors.panelMuted} value={text} onChangeText={setText} maxLength={1500}
        returnKeyType="send" onSubmitEditing={() => void send()} submitBehavior="submit" />
      {busy ? <ActivityIndicator color={theme.colors.panelAccent} accessibilityLabel="Moodi is working" /> :
        <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={!text.trim()}
          onPress={() => void send()} style={[styles.send, !text.trim() && styles.disabled]}>
          <Text style={styles.arrow}>↑</Text>
        </Pressable>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  chat: { flexShrink: 1, minHeight: 0, gap: 10 },
  history: { flexGrow: 0, flexShrink: 1, maxHeight: 340 },
  messages: { gap: 10, paddingBottom: 4 },
  message: { ...theme.type.detail, color: theme.colors.panelText, alignSelf: 'flex-start', maxWidth: '94%' },
  user: { alignSelf: 'flex-end', backgroundColor: '#454052', borderRadius: 15, paddingHorizontal: 12, paddingVertical: 8 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 12, borderRadius: 16,
    borderWidth: 1, borderColor: theme.colors.panelLine, color: theme.colors.panelText, fontSize: 16 },
  send: { minWidth: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.panelAccent },
  disabled: { opacity: 0.45 },
  arrow: { fontSize: 22, fontWeight: '600', color: theme.colors.panelInk },
});
