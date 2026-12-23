import { SymbolView } from 'expo-symbols';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MoodiWave } from '@/ui/MoodiWave';
import { PracticeIcon } from '@/ui/PracticeIcon';
import { theme } from '@/ui/theme';
import { isMoodActionEditable } from '../actions/moodSchedule';
import { isRatingAction } from '../actions/actionTypes';
import type { RecordedActions } from '../actions/loadRecordedActions';

const styles = StyleSheet.create({
  list: { backgroundColor: theme.colors.surface, borderRadius: 14, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.colors.line },
  row: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.line },
  title: { flex: 1, color: theme.colors.ink, ...theme.type.label },
  pressed: { opacity: 0.7 },
  badge: { backgroundColor: theme.colors.successSurface, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 4 },
  badgeText: { ...theme.type.caption, color: theme.colors.success, fontWeight: '600' },
  icon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  mood: { backgroundColor: '#EEE8FF' }, leaf: { backgroundColor: theme.colors.successSurface },
});

const skills = [
  { type: 'record_mood', title: 'Record mood',
    icon: <View style={[styles.icon, styles.mood]}><MoodiWave width={18} color={theme.colors.accent} /></View> },
  { type: 'do_enjoyable_or_meaningful_activity', title: 'Do an enjoyable or meaningful activity',
    icon: <View style={[styles.icon, styles.leaf]}><SymbolView name={{ ios: 'leaf', android: 'eco', web: 'eco' }}
      size={19} tintColor="#256748" /></View> },
  { type: 'practise_relaxation_breathing', title: 'Practice breathing', icon: <PracticeIcon /> },
] as const;

export function SkillRows({ actions }: { actions: RecordedActions['actions'] }) {
  const router = useRouter();
  const activeTypes = new Set(actions.filter(action => action.state === 'active' &&
    (action.type !== 'record_mood' || isMoodActionEditable(action))).map(action => action.type));
  const activeSkills = skills.filter(skill => activeTypes.has(skill.type));
  if (!activeSkills.length) return null;

  return <View accessibilityRole="list" style={styles.list}>
    {activeSkills.map((skill, index) => skill.type === 'record_mood' ?
      actions.filter(isRatingAction).filter(action => isMoodActionEditable(action)).map((action, moodIndex) =>
        <View key={action.id} accessibilityRole="listitem" style={(index > 0 || moodIndex > 0) && styles.divider}>
          <Pressable accessibilityRole="button" accessibilityLabel="Record mood, Active" accessibilityHint="Opens check-in schedule"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            onPress={() => router.push({ pathname: '/actions/[actionId]/schedule', params: { actionId: action.id } })}>
            {skill.icon}
            <Text style={styles.title}>{skill.title}</Text>
            <View style={styles.badge}><Text style={styles.badgeText}>Active</Text></View>
          </Pressable>
        </View>) : <View key={skill.type} accessibilityRole="listitem"
      style={[styles.row, index > 0 && styles.divider]}>
      {skill.icon}
      <Text style={styles.title}>{skill.title}</Text>
      <View style={styles.badge}><Text style={styles.badgeText}>Active</Text></View>
    </View>)}
  </View>;
}
