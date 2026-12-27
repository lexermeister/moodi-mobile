import { isPrivateSession, leaveWorkspace, privateEntryEnabled } from '../demo/workspaceSession';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { DemoControlsButton } from '../demo/DemoControls';
import { useDemoHeader } from '../demo/useDemoController';
import { DemoResetButton } from './DemoResetButton';

export function MoodiHeader({ showDemoReset = true }: { showDemoReset?: boolean }) {
  const demo = useDemoHeader();
  return <View style={styles.header}>
    <MoodiWave color={theme.colors.accent} width={32} />
    <View style={styles.actions}>
      {showDemoReset && !isPrivateSession() ? (demo.available ? <DemoControlsButton /> : demo.pending ? null : <DemoResetButton />) : null}
      {privateEntryEnabled() ? <LeaveButton /> : null}
    </View>
  </View>;
}

function LeaveButton() {
  const library = useSharedRecordingLibrary();
  const disabled = library.hasActiveSession || library.isBusy;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    onPress={() => void leaveWorkspace()} style={styles.exit}>
    <Text style={[styles.exitLabel, disabled && styles.dim]}>{isPrivateSession() ? 'Sign out' : 'Exit demo'}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  header: { minHeight: 52, paddingHorizontal: theme.spacing.medium, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.small },
  actions: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end',
    columnGap: theme.spacing.medium },
  exit: { minHeight: theme.control.target, justifyContent: 'center' },
  exitLabel: { ...theme.type.secondary, fontWeight: '600', color: theme.colors.accent },
  dim: { opacity: 0.5 },
});
