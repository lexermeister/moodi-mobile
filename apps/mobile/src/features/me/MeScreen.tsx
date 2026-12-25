import { Link, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { loadRecordedActions } from '../actions/loadRecordedActions';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { InAppReminderBanner } from '../reminders/InAppReminderBanner';
import { TestReminderButton } from '../reminders/TestReminderButton';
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
  const router = useRouter();
  const library = useSharedRecordingLibrary();
  const { entryVersion } = useMoodiPanel();
  const { data, error, loading, retry } = useFocusedActionData(loadRecordedActions, entryVersion);
  const actionsUnavailable = Boolean(error || data?.incomplete);
  const completed = data && !error ? completedActionCount(data) : undefined;
  return <Page>
    <View style={styles.titleRow}>
      <Text accessibilityRole="header" style={typography.title}>Me</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Settings"
        onPress={() => router.push('/settings/reminders')}
        style={({ pressed }) => [styles.settings, pressed && styles.settingsPressed]}>
        <SymbolView name={{ ios: 'gearshape', android: 'settings', web: 'settings' }}
          size={22} tintColor={theme.colors.accent} />
      </Pressable>
    </View>
    <InAppReminderBanner />
    <View style={styles.plan}>
      <Text accessibilityRole="header" style={styles.heading}>Your therapy plan</Text>
      <View style={styles.metrics}>
        <PlanMetric label={!library.recordingsLoadFailed && library.recordings.length === 1 ? 'Session recorded' : 'Sessions recorded'} loading={library.isLoading}
          value={library.recordingsLoadFailed ? undefined : library.recordings.length} />
        <View style={styles.divider} />
        <PlanMetric label={completed === 1 ? 'Action completed' : 'Actions completed'} loading={loading} value={completed} />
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
    <TestReminderButton />
  </Page>;
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settings: { width: theme.control.target, height: theme.control.target, borderRadius: theme.control.target / 2,
    alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.soft,
    borderWidth: 1, borderColor: theme.colors.lavender },
  settingsPressed: { backgroundColor: theme.colors.lavender },
  plan: { gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6,
    backgroundColor: theme.colors.soft, borderWidth: 1, borderColor: theme.colors.lavender, borderRadius: theme.radius.card },
  heading: typography.heading,
  metrics: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  metric: { flex: 1, gap: 2 },
  divider: { width: 1, backgroundColor: '#DBD2EE' },
  number: { color: theme.colors.ink, ...theme.type.page },
  spinner: { height: 37, alignSelf: 'flex-start' },
  label: typography.caption,
  link: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', gap: 6, alignItems: 'center' },
  linkText: { color: theme.colors.accent, fontSize: 14, fontWeight: '700' },
});
