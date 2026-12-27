import { guidedStyles } from './GuidedActionUI';
import { theme } from '@/ui/theme';
import { typography } from '@/ui/components';
import { StyleSheet, Text, View } from 'react-native';
import type { PracticeAttemptData } from './practiceTypes';
import { practiceSummary, practiceTimeLabel } from './practiceFlowDomain';

export function PracticeSummary({ data, loggedAt, saved }: { data: PracticeAttemptData; loggedAt?: string; saved?: boolean }) {
  const styles = saved ? reading : practiceStyles;
  const summary = practiceSummary(data);
  const period = loggedAt ? practiceTimeLabel(loggedAt) : null;
  return <View style={styles.overview}>
    <View style={styles.overviewHeader}>
      <View style={styles.overviewWhen}>
        <Text style={styles.overviewDate}>{summary.date}</Text>
        {period ? <Text style={styles.periodBadge}>{period}</Text> : null}
      </View>
      <Text style={styles.overviewResult}>{summary.result}</Text>
      {summary.timer ? <Text style={styles.caption}>{summary.timer}</Text> : null}
    </View>
    <View style={styles.tensionPanel}>
      <Text accessibilityRole="header" style={styles.cardTitle}>Tension before and after</Text>
      <View style={styles.tensionValues}>
        {summary.tension.map(({ label, value, caption, spoken }) =>
          <View key={label} accessible accessibilityLabel={spoken} style={styles.tensionValueCard}>
            <Text style={styles.overviewDate}>{label}</Text>
            {value === null ? <Text style={styles.unrated}>Not rated</Text> :
              <Text style={styles.tensionScore}>{value}<Text style={styles.tensionUnit}> /10</Text></Text>}
            {caption ? <Text style={styles.caption}>{caption}</Text> : null}
          </View>)}
      </View>
      <View style={styles.scale}>
        <Text style={styles.caption}>0 · Fully relaxed</Text>
        <Text style={styles.caption}>10 · Extremely tense</Text>
      </View>
    </View>
    {summary.notes ? <View style={styles.card}><Text accessibilityRole="header" style={styles.cardTitle}>What you noticed</Text>
      <Text selectable style={styles.notesText}>{summary.notes}</Text></View> : null}
  </View>;
}
export const practiceStyles = StyleSheet.create({
  content: guidedStyles.content,
  title: guidedStyles.title,
  body: guidedStyles.body,
  card: guidedStyles.card,
  highlight: { gap: theme.spacing.compact, paddingBottom: theme.spacing.small },
  highlightText: { ...theme.type.section, fontWeight: '500', color: theme.colors.panelText },
  overview: { gap: theme.spacing.compact },
  overviewHeader: { gap: theme.spacing.small },
  overviewWhen: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: theme.spacing.small, rowGap: theme.spacing.tiny },
  overviewDate: { ...theme.type.secondary, color: theme.colors.panelMuted },
  overviewResult: { ...theme.type.card, color: theme.colors.panelText },
  periodBadge: { alignSelf: 'flex-start', color: theme.colors.panelAccent, backgroundColor: theme.colors.panelSelected,
    borderRadius: 7, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4, ...theme.type.caption, fontWeight: '700' },
  cardTitle: { ...theme.type.card, color: theme.colors.panelText },
  caption: { ...theme.type.caption, color: theme.colors.panelMuted },
  tensionPanel: { backgroundColor: '#332D42', borderWidth: 1, borderColor: '#655780', borderRadius: 16, padding: 14, gap: 12 },
  tensionValues: { flexDirection: 'row', gap: 10 },
  tensionValueCard: { flex: 1, backgroundColor: theme.colors.panel, padding: 12, borderRadius: 12, gap: theme.spacing.tiny },
  scale: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: theme.spacing.small },
  tensionScore: { ...theme.type.detail, color: theme.colors.panelAccent, fontVariant: ['tabular-nums'] },
  tensionUnit: { ...theme.type.secondary, color: theme.colors.panelMuted },
  unrated: { ...theme.type.body, color: theme.colors.panelMuted },
  notesText: { color: theme.colors.panelText, ...theme.type.body },
  historySection: { gap: 6 },
  historyTitle: { color: theme.colors.panelText, ...theme.type.secondary, fontWeight: '600' },
  history: { borderRadius: 12, backgroundColor: theme.colors.panelSurface, borderWidth: 1, borderColor: theme.colors.panelLine, overflow: 'hidden' },
  historyRow: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8,
    flexDirection: 'row', alignItems: 'center', gap: 10 },
  historyDivider: { borderTopWidth: 1, borderTopColor: theme.colors.panelLine },
  historyText: { flex: 1, color: theme.colors.panelMuted, ...theme.type.caption },
  hint: { color: theme.colors.panelMuted, ...theme.type.caption },
  label: { ...theme.type.label, color: theme.colors.panelText },
  link: { color: theme.colors.panelAccent, fontSize: 14, fontWeight: '700' },
  input: guidedStyles.input,
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: guidedStyles.choice,
  chosen: guidedStyles.chosen,
  choiceText: guidedStyles.choiceText,
  timer: { color: theme.colors.panelAccent, fontSize: 52, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  error: guidedStyles.error,
});

// The saved entry has the same roles on a light sheet.
const reading = StyleSheet.create({
  ...practiceStyles,
  overviewDate: typography.secondary,
  overviewResult: typography.card,
  periodBadge: { ...practiceStyles.periodBadge, color: theme.colors.accent, backgroundColor: theme.colors.soft },
  cardTitle: typography.card,
  caption: typography.caption,
  tensionPanel: { ...practiceStyles.tensionPanel, backgroundColor: theme.colors.soft, borderColor: theme.colors.lavender },
  tensionValueCard: { ...practiceStyles.tensionValueCard, backgroundColor: theme.colors.surface },
  tensionScore: { ...practiceStyles.tensionScore, color: theme.colors.accent },
  tensionUnit: typography.secondary,
  unrated: { ...typography.body, color: theme.colors.muted },
  card: { ...practiceStyles.card, borderColor: theme.colors.line, backgroundColor: theme.colors.surface },
  notesText: typography.body,
});
