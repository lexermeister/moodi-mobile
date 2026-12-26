import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { ActionIcon, type ActionKind } from '@/ui/ActionIcon';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { briefHeadings, briefSectionPoints, type PreSessionBrief } from './preSessionBrief';
import { briefPeriodLabel } from './preSessionPeriod';
import { metricNames, outcomeCounts, outcomeNames, plotRatings, ratingDetails, reportDayLabel,
  type ActionFacts, type MetricSeries } from './preSessionFacts';

const { colors, control, radius, spacing, type } = theme;
const reportOrder = ['mood', 'since_last_session', 'last_session', 'carry_forward'] as const;
const actionIcons: Record<ActionFacts['kind'], ActionKind> = {
  record_mood: 'mood',
  do_enjoyable_or_meaningful_activity: 'activity',
  practise_relaxation_breathing: 'practice',
  todo: 'todo',
};
const outcomeTone = {
  completed: { color: colors.success, background: colors.successSurface },
  partly_completed: { color: colors.accent, background: colors.soft },
  stopped_early: { color: colors.practice, background: colors.practiceSurface },
  skipped: { color: colors.muted, background: colors.background },
};

export function PreSessionReport({ brief, title, editLabel, onEdit }: {
  brief: PreSessionBrief; title: string; editLabel: string; onEdit?: () => void;
}) {
  const period = briefPeriodLabel(brief.period_start, brief.period_end);
  const facts = brief.facts;

  return <View style={styles.report}>
    <View style={styles.masthead}>
      <View style={styles.mastheadTitle}>
        <Text accessibilityRole="header" style={typography.heading}>{title}</Text>
        <Text style={typography.secondary}>{period}</Text>
      </View>
      {onEdit ? <Button variant="tertiary" label="Edit summary" accessibilityLabel={editLabel} onPress={onEdit} /> : null}
    </View>
    {reportOrder.map(key => {
      const section = brief.sections.find(section => section.key === key);
      if (!section) return null;
      const points = briefSectionPoints(brief, section);
      const hasEvidence = facts && (key === 'mood' || key === 'since_last_session');
      if (!points.length && !hasEvidence) return null;
      return <View key={key} style={[styles.section, key === 'carry_forward' && styles.discussion]}>
        <Text accessibilityRole="header" style={typography.heading}>{briefHeadings[key]}</Text>
        {key === 'mood' && facts ? <MoodEvidence brief={brief} facts={facts} /> : null}
        {key === 'since_last_session' && facts ? facts.actions.length
          ? <View>{facts.actions.map((action, index) => <ActionRow key={index} action={action} divided={index > 0} />)}</View>
          : <Text style={typography.secondary}>No agreed actions in this report.</Text> : null}
        {key === 'last_session' && brief.session_date
          ? <Text style={typography.secondary}>Previous session · {briefPeriodLabel(brief.session_date, brief.session_date)}</Text> : null}
        <ReportPoints points={points} bulleted={key === 'last_session' || points.length > 1} />
      </View>;
    })}
  </View>;
}

function ReportPoints({ points, bulleted }: { points: string[]; bulleted: boolean }) {
  if (!points.length) return null;
  if (!bulleted) return <Text selectable style={typography.body}>{points[0]}</Text>;
  return <View role="list" style={styles.list}>
    {points.map((point, index) => <View key={index} role="listitem" style={styles.bulletRow}>
      <Text aria-hidden style={styles.bullet}>•</Text>
      <Text selectable style={[typography.body, styles.copy]}>{point}</Text>
    </View>)}
  </View>;
}

function ReportDisclosure({ label, accessibilityLabel, children }: PropsWithChildren<{
  label: string; accessibilityLabel?: string;
}>) {
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ expanded }}
      aria-expanded={expanded} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => [styles.toggle, (pressed || focused) && styles.toggleActive]}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Text aria-hidden style={styles.toggleSymbol}>{expanded ? '−' : '+'}</Text>
    </Pressable>
    {expanded ? <View style={styles.details}>{children}</View> : null}
  </View>;
}

function ActionRow({ action, divided }: { action: ActionFacts; divided: boolean }) {
  const single = action.records.length === 1 ? action.records[0] : undefined;
  const scheduleLabel = action.schedule === 'unknown' ? 'Schedule unknown'
    : action.schedule === 'unscheduled' ? 'No set schedule' : null;
  return <View style={[styles.action, divided && styles.divider]}>
    <View style={styles.actionHeading}>
      <ActionIcon kind={actionIcons[action.kind]} round />
      <View style={styles.copy}>
        <Text accessibilityRole="header" style={typography.card}>{action.title}</Text>
        {scheduleLabel ? <Text style={typography.caption}>{scheduleLabel}</Text> : null}
      </View>
    </View>
    {single ? <OutcomeDetail record={single} /> : null}
    {!single || action.in_progress ? <View style={styles.pills}>
      {single ? null : outcomeCounts(action).map(({ outcome, count }) =>
        <OutcomePill key={outcome} outcome={outcome} count={count} />)}
      {action.in_progress ? <Text style={styles.neutralPill}>In progress</Text> : null}
      {!action.records.length && !action.in_progress ? <Text style={typography.secondary}>No outcome recorded</Text> : null}
    </View> : null}
    {action.records.length > 1 ? <ReportDisclosure label="Recorded outcomes"
      accessibilityLabel={`Recorded outcomes for ${action.title}`}>
      {action.records.map((record, index) => <View key={index} style={styles.detailRow}>
        <OutcomeDetail record={record} />
      </View>)}
    </ReportDisclosure> : null}
  </View>;
}

function OutcomePill({ outcome, count }: { outcome: keyof typeof outcomeNames; count?: number }) {
  const tone = outcomeTone[outcome];
  return <Text style={[styles.pill, { backgroundColor: tone.background, color: tone.color }]}>
    {outcomeNames[outcome]}{count === undefined ? '' : ` · ${count}`}
  </Text>;
}

function OutcomeDetail({ record }: { record: ActionFacts['records'][number] }) {
  return <View style={styles.record}>
    <View style={styles.recordMeta}>
      <OutcomePill outcome={record.outcome} />
      <Text style={[typography.caption, styles.shrink]}>
        {reportDayLabel(record.day)}{record.reported_date_only ? ' (report date)' : ''}
      </Text>
    </View>
    {record.note ? <Text selectable style={typography.body}>{record.note}</Text> : null}
  </View>;
}

function MoodEvidence({ brief, facts }: { brief: PreSessionBrief; facts: NonNullable<PreSessionBrief['facts']> }) {
  const mood = facts.metrics.filter(series => series.metric === 'mood');
  const other = facts.metrics.filter(series => series.metric !== 'mood');
  const hasGaps = facts.metrics.some(series => series.rated_days < facts.eligible_days);
  const ratedFirstDay = facts.metrics.some(series => series.ratings.some(rating => rating.day === brief.period_start));
  return <View style={styles.moodEvidence}>
    {mood.length ? mood.map(series => <MetricChart key={series.number} series={series} brief={brief}
      eligibleDays={facts.eligible_days} name={mood.length === 1 ? metricNames.mood : `${metricNames.mood} · scale ${series.number}`} />)
      : <Text style={typography.secondary}>{other.length ? 'No whole-day mood ratings in this period.' : 'No numeric check-ins in this period.'}</Text>}
    {hasGaps ? <Text style={typography.caption}>Gaps show days without a saved rating.</Text> : null}
    {ratedFirstDay && facts.partial_first_day ? <Text style={typography.caption}>
      First-day ratings were entered after the previous session began.
    </Text> : null}
    {other.length ? <ReportDisclosure label="Other recorded ratings">
      {other.map(series => <MetricChart key={`${series.metric}-${series.number}`} series={series} brief={brief}
        eligibleDays={facts.eligible_days} name={metricNames[series.metric]} />)}
    </ReportDisclosure> : null}
  </View>;
}

// Leave space above and below the 0–10 scale for the end ticks and markers.
const chartHeight = 88;
const traceInset = 4;
const plotPercent = (value: number): `${number}%` => `${value * 100}%`;

function MetricChart({ series, brief, name, eligibleDays }: {
  series: MetricSeries; brief: PreSessionBrief; name: string; eligibleDays: number;
}) {
  const start = brief.period_start;
  const end = brief.period_end;
  const points = plotRatings(series.ratings, start, end);
  const range = series.low === series.high ? String(series.low) : `${series.low}–${series.high}`;
  return <View style={styles.metric}>
    <Text accessibilityRole="header" style={typography.card}>{name}</Text>
    <View style={styles.metricMeta}>
      <Text style={typography.secondary}>
        <Text style={styles.coverage}>{series.rated_days} of {eligibleDays} days</Text> recorded
      </Text>
      <Text style={typography.caption}>{series.low === series.high ? 'Score' : 'Range'} {range} / 10</Text>
    </View>
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={styles.figure}>
      <View style={styles.chart}>
        <View style={styles.axis}>
          {[10, 5, 0].map(value => <Text key={value} allowFontScaling={false}
            style={[styles.axisText, { top: (1 - value / 10) * chartHeight - 9 }]}>{value}</Text>)}
        </View>
        <View style={styles.plot}>
          {[0, 0.5, 1].map(value => <View key={value} style={[styles.grid, { top: value * chartHeight }]} />)}
          <Svg height={chartHeight + 2 * traceInset} width="100%" style={styles.traces}>
            {points.map((point, index) => point.connected ? <Line key={series.ratings[index].day}
              x1={plotPercent(points[index - 1].x)} y1={points[index - 1].y * chartHeight + traceInset}
              x2={plotPercent(point.x)} y2={point.y * chartHeight + traceInset}
              stroke={colors.accent} strokeWidth={2} /> : null)}
          </Svg>
          {points.map((point, index) => <View key={series.ratings[index].day}
            style={[styles.dot, { left: plotPercent(point.x), top: point.y * chartHeight - 4 }]} />)}
        </View>
      </View>
      <View style={[styles.dateAxis, start === end && styles.singleDate]}>
        <Text style={typography.caption}>{reportDayLabel(start)}</Text>
        {end !== start ? <Text style={typography.caption}>{reportDayLabel(end)}</Text> : null}
      </View>
    </View>
    <ReportDisclosure label={`${name} by day`}>
      {ratingDetails(series.ratings, start, end).map((row, index) => <View key={index} style={[styles.detailRow, styles.detailRating]}>
        <Text style={[typography.secondary, styles.shrink]}>{row.label}</Text>
        <Text style={row.value === null ? typography.caption : styles.ratingValue}>
          {row.value === null ? 'Not recorded' : `${row.value} out of 10`}
        </Text>
      </View>)}
    </ReportDisclosure>
  </View>;
}

const styles = StyleSheet.create({
  report: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.card, overflow: 'hidden' },
  masthead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.tiny,
    paddingHorizontal: spacing.medium, paddingVertical: spacing.compact },
  mastheadTitle: { flexGrow: 1, flexShrink: 1, flexBasis: 142, gap: spacing.tiny },
  section: { padding: spacing.medium, gap: spacing.compact, borderTopWidth: 1, borderColor: colors.line },
  discussion: { backgroundColor: colors.soft },
  list: { gap: spacing.small },
  bulletRow: { flexDirection: 'row', gap: spacing.small },
  bullet: { ...typography.body, color: colors.accent },
  copy: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  action: { gap: spacing.small, paddingVertical: spacing.compact },
  actionHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.small },
  divider: { borderTopWidth: 1, borderColor: colors.line },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.tiny },
  pill: { ...type.caption, fontWeight: '600', paddingHorizontal: spacing.small, paddingVertical: spacing.tiny,
    borderRadius: radius.small, overflow: 'hidden', flexShrink: 1 },
  neutralPill: { ...type.caption, color: colors.muted, backgroundColor: colors.background,
    borderRadius: radius.small, overflow: 'hidden', paddingHorizontal: spacing.small, paddingVertical: spacing.tiny },
  record: { gap: spacing.small },
  recordMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.small },
  toggle: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.small,
    minHeight: control.target, alignItems: 'center' },
  toggleActive: { backgroundColor: colors.selected, borderRadius: radius.small },
  toggleLabel: { ...type.label, color: colors.accent, flexShrink: 1 },
  toggleSymbol: { ...type.section, color: colors.accent, minWidth: 28, textAlign: 'center' },
  details: { gap: spacing.tiny },
  detailRow: { borderTopWidth: 1, borderColor: colors.line, paddingVertical: spacing.small },
  detailRating: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.tiny },
  ratingValue: { ...type.caption, fontWeight: '600', color: colors.ink },
  moodEvidence: { gap: spacing.small },
  metric: { borderWidth: 1, borderColor: colors.lavender, borderRadius: radius.small, backgroundColor: colors.soft,
    paddingHorizontal: spacing.compact, paddingTop: spacing.compact, gap: spacing.tiny },
  metricMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.small },
  coverage: { fontWeight: '700', color: colors.accent },
  figure: { gap: spacing.tiny, marginTop: spacing.medium },
  chart: { flexDirection: 'row', height: chartHeight + 5, paddingRight: spacing.tiny },
  axis: { width: 25 },
  axisText: { ...type.caption, position: 'absolute', left: 0, color: colors.muted },
  plot: { flex: 1 },
  grid: { left: 0, right: 0, height: 1, position: 'absolute', backgroundColor: colors.lavender },
  dot: { width: 8, height: 8, borderRadius: 4, position: 'absolute', backgroundColor: colors.accent,
    transform: [{ translateX: -4 }] },
  traces: { position: 'absolute', top: -traceInset, left: 0 },
  dateAxis: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingLeft: 25, gap: spacing.tiny },
  singleDate: { justifyContent: 'center' },
});
