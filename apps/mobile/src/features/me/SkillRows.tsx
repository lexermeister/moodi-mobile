import { SymbolView } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, typography } from '@/ui/components';
import { MoodiWave } from '@/ui/MoodiWave';
import { PracticeIcon } from '@/ui/PracticeIcon';
import { theme } from '@/ui/theme';
import { isMoodActionEditable } from '../actions/moodSchedule';
import type { RecordedActions } from '../actions/loadRecordedActions';

const styles = StyleSheet.create({
  list: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.card, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.colors.line },
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small, padding: theme.spacing.compact },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.line },
  title: { flex: 1, color: theme.colors.ink, ...theme.type.label },
  pressed: { opacity: 0.7 },
  badge: { backgroundColor: theme.colors.successSurface, borderRadius: theme.radius.pill, paddingHorizontal: theme.spacing.small, paddingVertical: theme.spacing.tiny },
  badgeText: { ...theme.type.caption, color: theme.colors.success, fontWeight: '600' },
  icon: { width: 34, height: 34, borderRadius: theme.radius.small, alignItems: 'center', justifyContent: 'center' },
  mood: { backgroundColor: theme.colors.selected }, leaf: { backgroundColor: theme.colors.successSurface },
});

const skills = [
  { type: 'record_mood', title: 'Record mood',
    icon: <View style={[styles.icon, styles.mood]}><MoodiWave width={18} color={theme.colors.accent} /></View> },
  { type: 'do_enjoyable_or_meaningful_activity', title: 'Do an enjoyable or meaningful activity',
    icon: <View style={[styles.icon, styles.leaf]}><SymbolView name={{ ios: 'leaf', android: 'eco', web: 'eco' }}
      size={19} tintColor={theme.colors.success} /></View> },
  { type: 'practise_relaxation_breathing', title: 'Practice breathing', icon: <PracticeIcon /> },
] as const;

export function SkillRows({ actions }: { actions: RecordedActions['actions'] }) {
  const router = useRouter();
  const activeSkills = skills.flatMap(skill => {
    const action = actions.find(action => action.type === skill.type && action.state === 'active' &&
      (action.type !== 'record_mood' || isMoodActionEditable(action)));
    return action ? [{ ...skill, action }] : [];
  });
  if (!activeSkills.length) return <Card><Text style={typography.secondary}>No active skills yet.</Text></Card>;

  return <View accessibilityRole="list" style={styles.list}>
    {activeSkills.map((skill, index) => {
      const content = <>
        {skill.icon}
        <Text style={styles.title}>{skill.title}</Text>
        <View style={styles.badge}><Text style={styles.badgeText}>Active</Text></View>
      </>;
      return <View key={skill.type} accessibilityRole="listitem" style={index > 0 && styles.divider}>
        {skill.type === 'record_mood' ?
          <Pressable accessibilityRole="button" accessibilityLabel="Record mood, Active" accessibilityHint="Opens check-in schedule"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            onPress={() => router.push({ pathname: '/settings/reminders', params: { moodActionId: skill.action.id } })}>
            {content}
          </Pressable> : <View style={styles.row}>{content}</View>}
      </View>;
    })}
  </View>;
}
