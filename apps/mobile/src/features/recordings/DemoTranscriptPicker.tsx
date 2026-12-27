import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { showAgentSample } from '../agent/inspectSession';
import { useDemoCycle } from '../demo/demoCycle';
import { MAYA, workspaceTranscriptCases, demoTranscriptCases, type DemoTranscriptCase } from './demoTranscripts';

export function DemoTranscriptPicker({ expanded, busy, onToggle, onSelect }: {
  expanded: boolean;
  busy: boolean;
  onToggle: () => void;
  onSelect: (testCase: DemoTranscriptCase) => void;
}) {
  // Only Maya's week can be fast-forwarded, and only where the demo controls are.
  const fullDemo = useDemoCycle() ? MAYA : undefined;
  return <View style={styles.container}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded, disabled: busy }}
      disabled={busy} onPress={onToggle} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Text style={styles.buttonText}>{expanded ? 'Demo only · Close transcripts' : 'Demo only · Use a sample transcript'}</Text>
    </Pressable>
    {expanded ? <View style={styles.options}>
      <Text style={styles.copy}>Fictional sessions only. No microphone or audio upload. Moodi generates a new AI summary.</Text>
      {(showAgentSample() ? workspaceTranscriptCases : demoTranscriptCases).map(item => <Pressable key={item.id} accessibilityRole="button"
        accessibilityLabel={item.id === fullDemo ? `${item.label}. Full demo flow` : undefined} disabled={busy} onPress={() => onSelect(item.id)}
        style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
        <Text style={styles.optionText}>{item.label}</Text>
        {item.id === fullDemo ? <Text style={styles.optionTag}>Full demo flow</Text> : null}
      </Pressable>)}
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: theme.spacing.small, borderTopWidth: 1, borderColor: theme.colors.panelLine },
  button: { minHeight: theme.control.target, justifyContent: 'center', paddingTop: theme.spacing.tiny },
  buttonText: { color: theme.colors.demo, ...theme.type.secondary, fontWeight: '600' },
  optionText: { ...theme.type.label, color: theme.colors.panelText },
  optionTag: { ...theme.type.caption, color: theme.colors.demo },
  options: { gap: 7 },
  copy: { color: '#FCF3DB', fontSize: 14, lineHeight: 19 },
  option: { minHeight: 44, justifyContent: 'center', backgroundColor: theme.colors.panelSurface, borderRadius: 9, padding: 9 },
  pressed: { opacity: 0.76 },
});
