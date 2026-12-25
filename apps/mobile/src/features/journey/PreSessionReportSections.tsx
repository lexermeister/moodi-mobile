import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { briefHeadings, briefSectionPoints, type PreSessionBrief } from './preSessionBrief';
import { metricNames, outcomeNames, outcomeSummary, plotRatings, ratingDetails, reportDayLabel,
  type ActionFacts, type MetricSeries } from './preSessionFacts';

export function ReportDisclosure({ label, children }: PropsWithChildren<{ label: string }>) {
  const [expanded, setExpanded] = useState(false);
  return <View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded} style={styles.toggle}
      onPress={() => setExpanded(value => !value)}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Text aria-hidden style={styles.toggleLabel}>{expanded ? '−' : '+'}</Text>
    </Pressable>
    {expanded ? children : null}
  </View>;
}

export function PreSessionReportSections({ brief }: { brief: PreSessionBrief }) {
  const facts = brief.facts;
  const mood = facts?.metrics.filter(series => series.metric === 'mood') ?? [];
  const other = facts?.metrics.filter(series => series.metric !== 'mood') ?? [];
  return brief.sections.map(section => {
    const points = briefSectionPoints(brief, section);
    const showActions = !!facts && section.key === 'since_last_session';
    const showMood = !!facts && section.key === 'mood';
    if (!points.length && !showActions && !showMood) return null;
    const recap = section.key === 'last_session';
    return <Card key={section.key}>
      <Text accessibilityRole="header" style={typography.heading}>{briefHeadings[section.key]}</Text>
      {points.length > 1 || (recap && points.length) ?
        <View role="list" style={styles.list}>
          {points.map((point, index) => <View key={index} role="listitem" style={styles.bulletRow}>
            <Text aria-hidden style={styles.bullet}>•</Text>
            <Text style={[typography.body, styles.flex]}>{point}</Text>
          </View>)}
        </View> : points.length ? <Text style={typography.body}>{points[0]}</Text> : null}
      {showActions ? facts.actions.length ?
        facts.actions.map((action, index) => <ActionRow key={index} action={action} />) :
        <Text style={typography.secondary}>No agreed actions in this report.</Text> : null}
      {showMood ? <>
        {mood.length || other.length ?
          <Text style={typography.secondary}>Blank days have no saved rating.</Text> :
          <Text style={typography.secondary}>No numeric check-ins in this period.</Text>}
        {facts.partial_first_day ? <Text style={typography.caption}>
          Ratings on the first day were entered after the previous session began.
        </Text> : null}
        {mood.map(series => <MetricChart key={series.number} series={series} brief={brief}
          name={mood.length === 1 ? 'Whole-day mood' : `Whole-day mood · scale ${series.number}`} />)}
        {other.length ? <ReportDisclosure label="Other recorded ratings">
          {other.map(series => <MetricChart key={series.metric} series={series} brief={brief}
            name={metricNames[series.metric]} />)}
        </ReportDisclosure> : null}
      </> : null}
    </Card>;
  });
}

function ActionRow({ action }: { action: ActionFacts }) {
  return <View style={styles.factsRow}>
    <Text accessibilityRole="header" style={typography.card}>{action.title}</Text>
    <Text style={typography.body}>{outcomeSummary(action)}</Text>
    {action.schedule !== 'recorded' ? <Text style={typography.caption}>
      {action.schedule === 'unknown' ? 'Schedule unknown' : 'No set schedule'}
    </Text> : null}
    {action.records.length ? <ReportDisclosure label={`Recorded outcomes for ${action.title}`}>
      {action.records.map((record, index) => <DetailRow key={index}
        date={reportDayLabel(record.day) + (record.reported_date_only ? ' (report date)' : '')}
        value={outcomeNames[record.outcome]} note={record.note} />)}
    </ReportDisclosure> : null}
  </View>;
}

function DetailRow({ date, value, note }: { date: string; value: string; note?: string }) {
  return <View>
    <View style={styles.detail}>
      <Text style={[typography.secondary, styles.flex]}>{date}</Text>
      <Text style={typography.secondary}>{value}</Text>
    </View>
    {note ? <Text style={typography.body} selectable>{note}</Text> : null}
  </View>;
}

const chartHeight = 88;

function MetricChart({ series, brief, name }: { series: MetricSeries; brief: PreSessionBrief; name: string }) {
  const [width, setWidth] = useState(0);
  const start = brief.period_start;
  const end = brief.period_end;
  const points = plotRatings(series.ratings, start, end);
  const range = series.low === series.high ? String(series.low) : `${series.low}–${series.high}`;
  return <View style={styles.factsRow}>
    <Text accessibilityRole="header" style={typography.card}>{name}</Text>
    <Text style={typography.secondary}>
      {series.rated_days} of {brief.facts?.eligible_days} days recorded · {range} out of 10
    </Text>
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={styles.chart}>
      <View style={styles.axis}>
        {[10, 5, 0].map(value => <Text key={value} style={[styles.axisText, { top: (1 - value / 10) * chartHeight - 7 }]}>
          {value}
        </Text>)}
      </View>
      <View style={styles.plot} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        {[0, 0.5, 1].map(value => <View key={value} style={[styles.grid, { top: value * chartHeight }]} />)}
        {width > 0 ? points.map((point, index) => {
          const x = point.x * width;
          const y = point.y * chartHeight;
          const previous = points[index - 1];
          return <View key={series.ratings[index].day} style={StyleSheet.absoluteFill} pointerEvents="none">
            {point.connected ? <Trace x={x} y={y} previousX={previous.x * width} previousY={previous.y * chartHeight} /> : null}
            <View style={[styles.dot, { left: x - 3.5, top: y - 3.5 }]} />
          </View>;
        }) : null}
      </View>
    </View>
    <View aria-hidden style={styles.dateAxis}>
      <Text style={typography.caption}>{reportDayLabel(start)}</Text>
      {end !== start ? <Text style={typography.caption}>{reportDayLabel(end)}</Text> : null}
    </View>
    <ReportDisclosure label={`${name} by day`}>
      {ratingDetails(series.ratings, start, end).map((row, index) => <DetailRow key={index}
        date={row.label} value={row.value === null ? 'Not recorded' : `${row.value} out of 10`} />)}
    </ReportDisclosure>
  </View>;
}

function Trace({ x, y, previousX, previousY }: { x: number; y: number; previousX: number; previousY: number }) {
  const length = Math.hypot(x - previousX, y - previousY);
  const rotate = `${Math.atan2(y - previousY, x - previousX)}rad`;
  return <View style={[styles.trace, {
    width: length, left: (previousX + x - length) / 2, top: (previousY + y) / 2 - 1, transform: [{ rotate }],
  }]} />;
}

const styles = StyleSheet.create({
  list: { gap: theme.spacing.tiny },
  bulletRow: { flexDirection: 'row', gap: theme.spacing.small },
  bullet: { ...typography.body, color: theme.colors.accent },
  flex: { flex: 1 },
  factsRow: { gap: theme.spacing.tiny, borderTopWidth: 1, borderColor: theme.colors.line, paddingTop: theme.spacing.compact },
  toggle: { flexDirection: 'row', gap: theme.spacing.medium, minHeight: theme.control.target, alignItems: 'center' },
  toggleLabel: { ...theme.type.label, color: theme.colors.accent, flexShrink: 1 },
  detail: { flexDirection: 'row', gap: theme.spacing.small, borderTopWidth: 1, borderColor: theme.colors.line,
    paddingVertical: theme.spacing.tiny },
  chart: { flexDirection: 'row', marginTop: theme.spacing.medium, height: chartHeight + 4, paddingRight: theme.spacing.tiny },
  axis: { width: 27 },
  axisText: { position: 'absolute', left: 0, fontSize: 12, lineHeight: 14, color: theme.colors.muted },
  plot: { flex: 1 },
  grid: { left: 0, right: 0, height: 1, position: 'absolute', backgroundColor: theme.colors.line },
  dot: { width: 7, height: 7, borderRadius: 4, position: 'absolute', backgroundColor: theme.colors.accent },
  trace: { height: 2, position: 'absolute', backgroundColor: theme.colors.accent },
  dateAxis: { flexDirection: 'row', justifyContent: 'space-between', paddingLeft: 27 },
});
