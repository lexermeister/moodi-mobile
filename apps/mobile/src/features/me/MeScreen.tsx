import { Link } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { loadRecordedActions } from '../actions/loadRecordedActions';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { PlanSections } from './PlanSections';
import { completedActionCount } from './completedActionCount';

function PlanMetric({ label, value, loading }: { label: string; value?: number; loading: boolean }) {
  return <View accessible accessibilityLabel={`${label}, ${loading ? 'loading' : value ?? 'unavailable'}`} style={styles.metric}>
    {loading ? <ActivityIndicator style={styles.spinner} color={theme.colors.accent} /> :
      <Text style={styles.number}>{value ?? '—'}</Text>}
    <Text style={styles.label}>{label}</Text>
  </View>;
}

export function MeScreen() {
  const library = useSharedRecordingLibrary();
  const { entryVersion } = useMoodiPanel();
  const { data, error, loading, retry } = useFocusedActionData(loadRecordedActions, entryVersion);
  const actionsUnavailable = Boolean(error || data?.incomplete);
  return <Page>
    <Text accessibilityRole="header" style={typography.title}>Me</Text>
    <View style={styles.plan}>
      <Text accessibilityRole="header" style={styles.heading}>Your therapy plan</Text>
      <View style={styles.metrics}>
        <PlanMetric label="Sessions recorded" loading={library.isLoading}
          value={library.recordingsLoadFailed ? undefined : library.recordings.length} />
        <View style={styles.divider} />
        <PlanMetric label="Actions completed" loading={loading}
          value={data && !error ? completedActionCount(data) : undefined} />
      </View>
      {library.recordingsLoadFailed ? <Text style={typography.error}>Session count unavailable.</Text> : null}
      {actionsUnavailable ? <View>
        <Text accessibilityRole="alert" style={typography.error}>Action count unavailable.</Text>
        <Pressable accessibilityRole="button" onPress={retry} style={styles.link}>
          <Text style={styles.linkText}>Retry action count</Text>
        </Pressable>
      </View> : null}
      <Link href="/journey" asChild>
        <Pressable accessibilityRole="link" accessibilityLabel="View Journey"
          style={styles.link}>
          <Text style={styles.linkText}>View Journey</Text>
          <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
            size={16} tintColor={theme.colors.accent} />
        </Pressable>
      </Link>
    </View>
    <PlanSections history={error ? undefined : data} loading={loading} />
    <View style={styles.storage}>
      <SymbolView name={{ ios: 'lock', android: 'lock_outline', web: 'lock_outline' }}
        size={13} tintColor={theme.colors.muted} />
      <Text style={styles.storageText}>Recordings are saved {Platform.OS === 'web' ? 'in this browser' : 'on this device'}.</Text>
    </View>
  </Page>;
}

const styles = StyleSheet.create({
  plan: { gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6,
    backgroundColor: '#EFE9FC', borderWidth: 1, borderColor: '#DED4FA', borderRadius: 17 },
  heading: { color: theme.colors.ink, fontSize: 18, fontWeight: '700' },
  metrics: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  metric: { flex: 1, gap: 2 },
  divider: { width: 1, backgroundColor: '#DBD2EE' },
  number: { color: theme.colors.ink, fontSize: 31, fontWeight: '700' },
  spinner: { height: 37, alignSelf: 'flex-start' },
  label: { color: '#665C78', fontSize: 13 },
  link: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', gap: 6, alignItems: 'center' },
  linkText: { color: theme.colors.accent, fontSize: 14, fontWeight: '700' },
  storage: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  storageText: { flex: 1, fontSize: 12, color: theme.colors.muted },
});
