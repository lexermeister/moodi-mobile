import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { MoodScale } from './MoodScale';
import { flipTension } from './practiceFlowDomain';
import type { PracticeAttemptData } from './practiceTypes';

type Ratings = Partial<Pick<PracticeAttemptData, 'tension_before' | 'tension_after'>>;
const anchors = { low: 'Very tense', high: 'Very relaxed' } as const;

/** The mood check-in's scale for a practice. Only here does the stored tension become the score people see, and back. */
function FeelingScale({ label, tension, disabled, compact = false, onChange }: {
  label: string; tension: number | null; disabled: boolean; compact?: boolean; onChange: (tension: number | null) => void;
}) {
  return <MoodScale label={label} {...anchors} presentation={compact ? 'compact' : 'endpoints'} prominent={!compact} disabled={disabled}
    value={flipTension(tension)} onChange={score => onChange(flipTension(score))} />;
}

/** As tall as Clear, with words short enough to stay beside it: a first rating must not move the slider under the finger. */
function ClearRow({ children, rated, disabled, onClear }: { children: ReactNode; rated: boolean; disabled: boolean; onClear: () => void }) {
  return <View style={styles.row}>
    <View style={styles.words}>{children}</View>
    {rated ? <Pressable accessibilityRole="button" accessibilityLabel="Clear rating" disabled={disabled} onPress={onClear}
      style={({ pressed }) => [styles.clear, pressed && styles.pressed]}>
      <Text style={styles.clearText}>Clear</Text>
    </Pressable> : null}
  </View>;
}

/** How someone feels right now, before or after Moodi guides a breath. It can stay empty. */
export function FeelingNow({ label, hint = 'Optional', tension, disabled, onChange }: {
  label: string; hint?: string; tension: number | null; disabled: boolean; onChange: (tension: number | null) => void;
}) {
  return <View>
    <FeelingScale label={label} tension={tension} disabled={disabled} onChange={onChange} />
    <ClearRow rated={tension !== null} disabled={disabled} onClear={() => onChange(null)}>
      <Text style={styles.hint}>{hint}</Text>
    </ClearRow>
  </View>;
}

/** Both ratings of a practice that is already over, and plainly remembered. Either can stay empty. */
export function FeelingRecall({ data, disabled, onChange }: {
  data: PracticeAttemptData; disabled: boolean; onChange: (ratings: Ratings) => void;
}) {
  const rated = data.tension_before !== null || data.tension_after !== null;
  return <View role="group" accessibilityLabel="How you felt before and after, optional" style={styles.recall}>
    <ClearRow rated={rated} disabled={disabled} onClear={() => onChange({ tension_before: null, tension_after: null })}>
      <Text style={styles.recallLabel}>Looking back (optional)</Text>
      <Text style={styles.hint}>0 tense, 10 relaxed</Text>
    </ClearRow>
    <FeelingScale compact label="Before" tension={data.tension_before} disabled={disabled} onChange={value => onChange({ tension_before: value })} />
    <FeelingScale compact label="After" tension={data.tension_after} disabled={disabled} onChange={value => onChange({ tension_after: value })} />
  </View>;
}

const styles = StyleSheet.create({
  row: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
  words: { flex: 1, minWidth: 0 },
  hint: { ...theme.type.caption, color: theme.colors.panelMuted },
  recall: { gap: theme.spacing.small },
  recallLabel: { ...theme.type.secondary, color: theme.colors.panelMuted },
  clear: { minHeight: theme.control.target, justifyContent: 'center' },
  clearText: { ...theme.type.label, color: theme.colors.panelAccent },
  pressed: { opacity: 0.65 },
});
