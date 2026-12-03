import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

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
      subtitle={hasCheckIn ? 'Return to your open check-in' : 'Open recording controls'} onPress={() => panel.setOpen(true)} />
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
    {selected === 'Tools' && <Tools />}
    {selected === 'Skills' && (loading ?
      <ActivityIndicator accessibilityLabel="Loading skills" style={styles.message} /> : history ?
        <SkillRows actions={history.actions} /> : <Text style={styles.message}>Your skills could not be loaded.</Text>)}
  </View>;
}

const styles = StyleSheet.create({
  sections: { gap: 10 },
  tabs: { flexDirection: 'row', backgroundColor: '#EEEAF4', borderColor: '#E4DFEF',
    borderWidth: 1, borderRadius: 12, padding: 3 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: 9, borderWidth: 1, borderColor: 'transparent' },
  selectedTab: { backgroundColor: theme.colors.surface, borderColor: '#E6DFEF' },
  tabLabel: { fontSize: 14, fontWeight: '700', color: theme.colors.muted },
  selectedLabel: { color: theme.colors.accent },
  message: { padding: 14, color: theme.colors.muted, fontSize: 14, lineHeight: 21 },
  tools: { gap: 8 },
});
