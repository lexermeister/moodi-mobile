import { SymbolView } from 'expo-symbols';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import { workspacesEnabled } from '../demo/workspaceSession';
import { theme } from '@/ui/theme';
import { useDemoReset } from './useDemoReset';

export function DemoResetButton() {
  const { confirmReset, resetting } = useDemoReset();
  if (!__DEV__ && Platform.OS !== 'web' && !workspacesEnabled()) return null;
  return <Pressable accessibilityRole="button" accessibilityLabel="Restart demo" disabled={resetting}
    onPress={confirmReset} style={[styles.button, resetting && styles.busy]}>
    <SymbolView name={{ ios: 'arrow.counterclockwise', android: 'refresh', web: 'refresh' }}
      size={15} tintColor={theme.colors.muted} />
    <Text style={styles.label}>{resetting ? 'Restarting…' : 'Restart demo'}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  button: { minHeight: theme.control.target, justifyContent: 'center', alignItems: 'center',
    flexDirection: 'row', gap: theme.spacing.tiny },
  label: { ...theme.type.secondary, color: theme.colors.muted },
  busy: { opacity: 0.5 },
});
