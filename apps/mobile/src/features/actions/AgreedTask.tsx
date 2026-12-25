import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { taskLines } from './actionPresentation';

/** The agreed step, then its points as bullets. Used by the to-do review card and its check-in. */
export function AgreedTask({ task, dark = false }: { task: string; dark?: boolean }) {
  const color = dark ? styles.dark : styles.light;
  return <View style={styles.task}>
    {taskLines(task).map(({ bullet, label, text }, index) => bullet ? <View key={index} style={styles.point}>
      <Text aria-hidden style={[styles.text, color]}>•</Text>
      <Text style={[styles.text, styles.pointText, color]}>
        {label ? <Text style={[styles.label, dark && styles.darkLabel]}>{label}: </Text> : null}{text}
      </Text>
    </View> : <Text key={index} style={[styles.text, color]}>{text}</Text>)}
  </View>;
}

const styles = StyleSheet.create({
  task: { gap: theme.spacing.small },
  point: { flexDirection: 'row', gap: theme.spacing.small },
  text: theme.type.body,
  pointText: { flex: 1 },
  label: { fontWeight: '600' },
  light: { color: theme.colors.ink },
  dark: { color: theme.colors.panelMuted },
  darkLabel: { color: theme.colors.panelText },
});
