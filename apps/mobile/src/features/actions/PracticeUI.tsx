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
      <Text style={styles.overviewDate}>{summary.date}</Text>
      {period ? <Text style={styles.periodBadge}>{period}</Text> : null}
    </View>
    <View style={styles.tensionPanel}>
      <Text accessibilityRole="header" style={styles.tensionTitle}>Tension before and after</Text>
      <View style={styles.tensionValues}>
        {[{ label: 'Before', value: data.tension_before }, { label: 'After', value: data.tension_after }].map(rating =>
          <View key={rating.label} accessible accessibilityLabel={`Tension ${rating.label.toLowerCase()}, ${rating.value === null ? 'not rated' : `${rating.value} out of 10`}`}
            style={styles.tensionValueCard}>
            <Text style={styles.hint}>{rating.label}</Text>
            {rating.value === null ? <Text style={styles.unrated}>Not rated</Text> :
              <Text style={styles.tensionScore}>{rating.value}<Text style={styles.tensionUnit}> /10</Text></Text>}
          </View>)}
      </View>
      <Text style={styles.scaleHint}>0 · Fully relaxed   /   10 · Extremely tense</Text>
      {data.before_rating_retrospective && data.tension_before !== null ? <Text style={styles.scaleHint}>Before rating recorded looking back.</Text> : null}
    </View>
    <View style={styles.overviewDetails}>
      <View style={styles.overviewRow}><Text style={styles.hint}>Outcome</Text><Text style={styles.detailValue}>{summary.outcome}</Text></View>
      <View style={styles.overviewRow}><Text style={styles.hint}>Duration</Text><Text style={styles.detailValue}>{summary.duration}</Text></View>
      {summary.timer ? <View style={styles.overviewRow}><Text style={styles.hint}>Timer elapsed</Text><Text style={styles.detailValue}>{summary.timer}</Text></View> : null}
    </View>
    {summary.notes ? <View style={styles.card}><Text style={styles.hint}>What you noticed</Text>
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
  overviewHeader: { gap: 8 },
  overviewDate: { color: theme.colors.panelText, fontSize: 16, lineHeight: 23, fontWeight: '600' },
  periodBadge: { alignSelf: 'flex-start', color: theme.colors.panelAccent, backgroundColor: theme.colors.panelSelected,
    borderRadius: 7, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4, ...theme.type.caption, fontWeight: '700' },
  tensionPanel: { backgroundColor: '#332D42', borderWidth: 1, borderColor: '#655780', borderRadius: 16, padding: 14, gap: 12 },
  tensionTitle: { color: theme.colors.panelText, fontSize: 15, fontWeight: '700' },
  tensionValues: { flexDirection: 'row', gap: 10 },
  tensionValueCard: { flex: 1, backgroundColor: theme.colors.panel, padding: 12, borderRadius: 12, gap: 5, justifyContent: 'center' },
  tensionScore: { color: theme.colors.panelAccent, fontSize: 36, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tensionUnit: { color: '#BEB5CF', fontSize: 14, fontWeight: '500' },
  unrated: { color: theme.colors.panelMuted, fontSize: 15, paddingVertical: 10 },
  scaleHint: { color: theme.colors.panelMuted, ...theme.type.caption },
  overviewDetails: { borderWidth: 1, borderColor: theme.colors.panelLine, borderRadius: 14, paddingHorizontal: 14 },
  overviewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 10 },
  detailValue: { flexShrink: 1, color: theme.colors.panelText, fontSize: 13, fontWeight: '600', textAlign: 'right' },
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

const reading = StyleSheet.create({
  ...practiceStyles,
  overviewDate: typography.secondary,
  periodBadge: { ...practiceStyles.periodBadge, color: theme.colors.accent, backgroundColor: theme.colors.soft },
  tensionPanel: { ...practiceStyles.tensionPanel, backgroundColor: theme.colors.soft, borderColor: theme.colors.lavender },
  tensionTitle: typography.card,
  tensionValueCard: { ...practiceStyles.tensionValueCard, backgroundColor: theme.colors.surface },
  tensionScore: { ...typography.detail, color: theme.colors.accent },
  tensionUnit: typography.secondary,
  hint: typography.secondary,
  unrated: typography.body,
  scaleHint: typography.caption,
  overviewDetails: { ...practiceStyles.overviewDetails, borderColor: theme.colors.line },
  detailValue: { ...typography.card, flexShrink: 1 },
  card: { ...practiceStyles.card, borderColor: theme.colors.line, backgroundColor: theme.colors.surface },
  notesText: typography.body,
});
