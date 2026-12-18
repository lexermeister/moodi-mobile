import { isPrivateSession, leaveWorkspace, privateEntryEnabled } from '../demo/workspaceSession';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MoodiWave } from '@/ui/MoodiWave';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { DemoResetButton } from './DemoResetButton';

export function MoodiHeader({ showDemoReset = true }: { showDemoReset?: boolean }) {
  return <View style={styles.header}>
    <View style={styles.brand} accessibilityLabel="Moodi">
      <View style={styles.mark}><MoodiWave color="#C9B7FF" width={26} /></View>
      <Text style={styles.wordmark}>moodi<Text style={styles.dot}>.</Text></Text>
    </View>
    <View style={styles.actions}>
      {showDemoReset && !isPrivateSession() ? <DemoResetButton /> : null}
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
  dim: { opacity: 0.5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  exit: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  exitLabel: { color: '#6045B7', fontSize: 13, fontWeight: '700' },
  header: { height: 58, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#E9E6EF',
    backgroundColor: '#F8F7FB', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  mark: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#24222B',
    alignItems: 'center', justifyContent: 'center' },
  wordmark: { color: '#1F1E26', fontSize: 24, fontWeight: '800', letterSpacing: -1.2 },
  dot: { color: '#6045B7' },
});
