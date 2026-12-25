import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { theme } from '@/ui/theme';
import type { RecordedActions } from '../actions/loadRecordedActions';
import { isUpcomingSessionSchedule } from '../journey/upcomingSessionDateTime';
import { useUpcomingSessionSchedule } from '../journey/useUpcomingSessionSchedule';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { SkillRows } from './SkillRows';

const sections = ['Goals', 'Skills', 'Tools'] as const;

function Tools() {
  const router = useRouter();
  const panel = useMoodiPanel();
  const { schedule } = useUpcomingSessionSchedule();
  const hasSchedule = isUpcomingSessionSchedule(schedule);
  const hasCheckIn = Boolean(panel.moodSession || panel.activityActionId || panel.practiceSession || panel.moodOpening);
  return <View style={styles.tools}>
    <TodoRow kind={hasCheckIn ? 'mood' : 'recording'} title={hasCheckIn ? 'Resume check-in' : 'Session recorder'}
      subtitle={hasCheckIn ? 'Return to your open check-in' : 'Open recording controls'} onPress={() => hasCheckIn ? panel.setOpen(true) : panel.openRecordingPrompt()} />
    <TodoRow kind="session" title="Prepare for your next session"
      subtitle={hasSchedule ? 'Open pre-session insights' : 'Set your session date in Journey'}
      onPress={() => router.navigate(hasSchedule ? '/journey/pre-session-insights' : '/journey')} />
  </View>;
}

export function PlanSections({ history, loading }: { history?: RecordedActions; loading: boolean }) {
  const [selected, setSelected] = useState<typeof sections[number]>('Skills');
  return <View style={styles.sections}>
    <View accessibilityRole="tablist" accessibilityLabel="Therapy plan sections" style={styles.tabs}>
      {sections.map(label => <Pressable key={label} accessibilityRole="tab"
        accessibilityState={{ selected: selected === label }} onPress={() => setSelected(label)}
        style={[styles.tab, selected === label && styles.selectedTab]}>
        <Text style={[styles.tabLabel, selected === label && styles.selectedLabel]}>{label}</Text>
      </Pressable>)}
    </View>
    {selected === 'Goals' && <Card><Text style={typography.secondary}>No goals added yet.</Text></Card>}
    {selected === 'Tools' && <Tools />}
    {selected === 'Skills' && (loading ?
      <ActivityIndicator accessibilityLabel="Loading skills" style={styles.message} /> : history ?
        <SkillRows actions={history.actions} /> : <Card><Text accessibilityRole="alert" style={typography.error}>Your skills could not be loaded.</Text></Card>)}
  </View>;
}

const styles = StyleSheet.create({
  sections: { gap: theme.spacing.compact },
  tabs: { flexDirection: 'row', backgroundColor: theme.colors.soft, borderColor: theme.colors.line,
    borderWidth: 1, borderRadius: theme.radius.button, padding: theme.spacing.tiny },
  tab: { flex: 1, minHeight: theme.control.target, alignItems: 'center', justifyContent: 'center',
    borderRadius: theme.radius.small, padding: theme.spacing.tiny },
  selectedTab: { backgroundColor: theme.colors.surface },
  tabLabel: { ...theme.type.label, color: theme.colors.muted, textAlign: 'center' },
  selectedLabel: { color: theme.colors.accent },
  message: { padding: theme.spacing.compact },
  tools: { gap: theme.spacing.small },
});
