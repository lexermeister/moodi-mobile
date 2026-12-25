import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionIcon, type ActionKind } from '@/ui/ActionIcon';
import { Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { activityTitle } from '../actions/actionPresentation';
import { isRatingAction } from '../actions/actionTypes';
import { isActivityAction } from '../actions/activityTypes';
import type { RecordedActions } from '../actions/loadRecordedActions';
import { isMoodActionEditable } from '../actions/moodSchedule';
import { practiceTitle } from '../actions/practiceFlowDomain';
import { isPracticeAction } from '../actions/practiceTypes';
import { useMoodiPanel } from '../shell/MoodiPanel';

type Skill = { id: string; kind: ActionKind; title: string; hint: string; open: () => void };

/** Active skills, each shown once even when several sessions agreed the same one. Mood opens its schedule. An activity or practice opens its check-in, including after today's is done. */
export function SkillRows({ actions }: { actions: RecordedActions['actions'] }) {
  const router = useRouter();
  const { openActivityCheckIn, openPracticeCheckIn } = useMoodiPanel();
  const skills: Skill[] = [
    ...actions.filter(isRatingAction).filter(action => isMoodActionEditable(action)).map(({ id }): Skill => ({
      id, kind: 'mood', title: 'Record mood', hint: 'Opens check-in schedule',
      open: () => router.push({ pathname: '/settings/reminders', params: { moodActionId: id } }) })),
    ...actions.filter(isActivityAction).filter(action => action.state === 'active').map(({ id, settings }): Skill => ({
      id, kind: 'activity', title: activityTitle(settings), hint: 'Opens activity check-in', open: () => openActivityCheckIn(id) })),
    ...actions.filter(isPracticeAction).filter(action => action.state === 'active').map(({ id, settings }): Skill => ({
      id, kind: 'practice', title: practiceTitle(settings), hint: 'Opens practice check-in', open: () => openPracticeCheckIn(id) })),
  ].filter((skill, index, all) => all.findIndex(({ title }) => title === skill.title) === index);
  if (!skills.length) return <Card><Text style={typography.secondary}>No active skills yet.</Text></Card>;

  return <View accessibilityRole="list" style={styles.list}>
    {skills.map((skill, index) => <View key={skill.id} accessibilityRole="listitem" style={index > 0 && styles.divider}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${skill.title}, Active`} accessibilityHint={skill.hint}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={skill.open}>
        <ActionIcon kind={skill.kind} />
        <Text style={styles.title}>{skill.title}</Text>
        <Text aria-hidden style={styles.arrow}>›</Text>
      </Pressable>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  list: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.card, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.colors.line },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, padding: theme.spacing.compact },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.line },
  title: { ...typography.card, flex: 1 },
  arrow: { color: theme.colors.muted, fontSize: 24 },
  pressed: { opacity: 0.65 },
});
