import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { theme } from '@/ui/theme';
import type { useSingleTaps } from './useToolTurn';
import type { WaveDraft } from './waveConversation';
import { Draft, MoodiLine, Reply, turnStyles } from './WaveTurn';

const { colors, spacing, type, radius, control } = theme;

/**
 * How something went: a few outcomes, then one small card to check, add to and save. A practice and a to-do share it.
 * Nothing is saved by choosing. Only Save does that.
 */
export function WaveOutcome<T extends string>({ question, draft, options, outcome, onOutcome, note, onNote, minutes, children, error, busy, canSave,
  tap, onStep, onSave, later }: {
  question: string;
  draft: Pick<WaveDraft, 'kind' | 'title' | 'day'>;
  options: readonly (readonly [T, string])[];
  outcome: T | null;
  onOutcome: (outcome: T) => void;
  note: string;
  onNote: (note: string) => void;
  /** Only a practice has a length. */
  minutes?: { text: string; onText: (text: string) => void; valid: boolean };
  /** What only this kind of check-in asks, above the note. */
  children?: ReactNode;
  error: string | null;
  busy: boolean;
  canSave: boolean;
  tap: ReturnType<typeof useSingleTaps>;
  onStep: () => void;
  onSave: () => void;
  later: ReactNode;
}) {
  const [changing, setChanging] = useState(false);
  const choosing = !outcome || changing;
  const onChoosing = useEffectEvent(onStep);
  useEffect(() => { onChoosing(); }, [choosing]);
  const choices = <View role="radiogroup" accessibilityLabel="How it went" style={turnStyles.choices}>
    {options.map(([value, label]) => <Reply key={value} label={label} selected={outcome === value} disabled={busy}
      onPress={() => { setChanging(false); onOutcome(value); }} />)}
  </View>;
  const chosen = options.find(([value]) => value === outcome)?.[1];
  return <MoodiLine>
    <Text accessibilityLiveRegion="polite" style={turnStyles.text}>{question}</Text>
    {outcome ? <Draft open draft={{ ...draft, lines: [] }}>
      {choosing ? choices : <Pressable accessibilityRole="button" accessibilityLabel={`Outcome, ${chosen}. Change`} disabled={busy}
        onPress={() => setChanging(true)} style={({ pressed }) => [turnStyles.draftLine, styles.row, pressed && turnStyles.pressed]}>
        <Text style={turnStyles.draftValue}>{chosen}</Text>
        <Text style={styles.change}>Change</Text>
      </Pressable>}
      {minutes ? <View style={[turnStyles.draftLine, styles.row]}>
        <Text style={turnStyles.draftLabel}>Minutes</Text>
        <TextInput accessibilityLabel="Minutes practiced" keyboardType="decimal-pad" editable={!busy} value={minutes.text} onChangeText={minutes.onText}
          maxLength={6} placeholder="–" placeholderTextColor={colors.panelMuted} keyboardAppearance="dark" style={[styles.input, styles.number]} />
      </View> : null}
      {minutes && !minutes.valid ? <Text accessibilityRole="alert" style={turnStyles.error}>Enter minutes or leave this blank.</Text> : null}
      {children}
      <TextInput accessibilityLabel="Add a note (optional)" placeholder="Add a note (optional)" placeholderTextColor={colors.panelMuted} multiline
        rows={1} editable={!busy} value={note} onChangeText={onNote} maxLength={2000} keyboardAppearance="dark" style={[styles.input, styles.note]} />
    </Draft> : choices}
    {error ? <Text accessibilityRole="alert" style={turnStyles.error}>{error}</Text> : null}
    <View style={turnStyles.choices}>
      {outcome ? <Reply primary label={busy ? 'Saving…' : error ? 'Try saving again' : 'Save'} disabled={busy || !canSave} onPress={tap(onSave)} /> : null}
      {later}
    </View>
  </MoodiLine>;
}

const styles = StyleSheet.create({
  row: { minHeight: control.target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.compact },
  change: { ...type.label, color: colors.panelAccent },
  input: { fontSize: type.body.fontSize, color: colors.panelText, minHeight: control.target, borderWidth: 1, borderColor: colors.panelLine,
    borderRadius: radius.small, backgroundColor: colors.panel, paddingHorizontal: spacing.compact, paddingVertical: 9 },
  note: { lineHeight: type.body.lineHeight, textAlignVertical: 'top' },
  // No line height: iOS would push a single line below the middle of its box.
  number: { width: 76, textAlign: 'center' },
});
