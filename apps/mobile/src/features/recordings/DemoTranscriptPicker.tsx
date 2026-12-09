import { Pressable, StyleSheet, Text, View } from 'react-native';
import { demoTranscriptCases, type DemoTranscriptCase } from './demoTranscripts';

export function DemoTranscriptPicker({ expanded, busy, onToggle, onSelect }: {
  expanded: boolean;
  busy: boolean;
  onToggle: () => void;
  onSelect: (testCase: DemoTranscriptCase) => void;
}) {
  return <View style={styles.container}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded, disabled: busy }}
      disabled={busy} onPress={onToggle} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Text style={styles.buttonText}>{expanded ? 'Demo only · Close transcripts' : 'Demo only · Use a sample transcript'}</Text>
    </Pressable>
    {expanded ? <View style={styles.options}>
      <Text style={styles.copy}>Fictional sessions only. No microphone or audio upload. Moodi generates a new AI summary.</Text>
      {demoTranscriptCases.map(item => <Pressable key={item.id} accessibilityRole="button"
        disabled={busy} onPress={() => onSelect(item.id)} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
        <Text style={styles.buttonText}>{item.label}</Text>
      </Pressable>)}
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 8, marginTop: 6 },
  button: { minHeight: 46, justifyContent: 'center', backgroundColor: '#FFCA58', padding: 12, borderRadius: 12 },
  buttonText: { color: '#332309', fontWeight: '700', fontSize: 14 },
  options: { gap: 7 },
  copy: { color: '#FCF3DB', fontSize: 14, lineHeight: 19 },
  option: { minHeight: 44, justifyContent: 'center', backgroundColor: '#FFF1CB', borderRadius: 9, padding: 9 },
  pressed: { opacity: 0.76 },
});
