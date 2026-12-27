import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { theme } from '@/ui/theme';
import { MoodScaleInput } from './MoodScaleInput';
import { MoodScaleThumb } from './MoodScaleThumb';
import { SCORE_MAX, SCORE_MIN } from './ratingDomain';

const ticks = [0, 25, 50, 75, 100];
const middle = (SCORE_MIN + SCORE_MAX) / 2;
const controlHeight = theme.control.target;
const thumbWidth = 34;
const thumbHeight = 22;
const trackInset = thumbWidth / 2;
const railHeight = 8;

const palettes = {
  dark: {
    surface: theme.colors.panelSurface, highlight: theme.colors.panelSelected, border: theme.colors.panelLine,
    text: theme.colors.panelText, muted: theme.colors.panelMuted, rail: theme.colors.panelLine,
    accent: theme.colors.panelAccent, onAccent: theme.colors.panelInk, error: theme.colors.panelError,
  },
  light: {
    surface: theme.colors.surface, highlight: theme.colors.soft, border: theme.colors.line,
    text: theme.colors.ink, muted: theme.colors.muted, rail: theme.colors.lavender,
    accent: theme.colors.accent, onAccent: theme.colors.surface, error: theme.colors.error,
  },
};

type Props = {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
  disabled?: boolean;
  low?: string;
  high?: string;
  prominent?: boolean;
  allowDirectEntry?: boolean;
  compactAnchors?: boolean;
  presentation?: 'default' | 'endpoints' | 'compact';
  description?: string | null;
  appearance?: keyof typeof palettes;
};

export function MoodScale({
  label, value, onChange, disabled = false, low = 'Low', high = 'High',
  prominent = false, allowDirectEntry = false, compactAnchors = false, presentation = 'default',
  description, appearance = 'dark',
}: Props) {
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState('');
  const [inputError, setInputError] = useState(false);
  const palette = palettes[appearance];
  const compact = presentation === 'compact';
  const inlineAnchors = compactAnchors || presentation === 'endpoints';
  const progress = value === null ? 0 : (value - SCORE_MIN) / (SCORE_MAX - SCORE_MIN) * 100;
  const rangeHint = `${SCORE_MIN} is ${low}. ${SCORE_MAX} is ${high}.`;

  function submitTyped() {
    if (disabled) return;
    const score = Number(typed.trim());
    if (!/^\d{1,2}$/.test(typed.trim()) || score < SCORE_MIN || score > SCORE_MAX) {
      setInputError(true);
      return;
    }
    if (score !== value) onChange(score);
    setEditing(false);
  }

  return (
    <View style={[
      styles.card,
      prominent && styles.prominent,
      compact && styles.compactCard,
      { backgroundColor: prominent ? palette.highlight : palette.surface, borderColor: palette.border },
    ]}>
      <View style={[styles.heading, compactAnchors && styles.shortHeading, compact && styles.compactHeading]} aria-hidden>
        <View style={styles.headingCopy}>
          <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
        </View>
        {value === null ? <Text style={[styles.caption, { color: palette.muted }]}>Not rated</Text> : <View style={styles.readout}>
          <Text style={[styles.score, prominent && styles.prominentScore, compactAnchors && styles.shortScore,
            compact && styles.compactScore, { color: palette.accent }]}>{value}</Text>
          <Text style={[styles.outOf, { color: palette.muted }]}>/ {SCORE_MAX}</Text>
        </View>}
      </View>
      {description ? <Text style={[styles.description, { color: palette.muted }]}>{description}</Text> : null}

      <View style={[styles.control, compact && styles.compactControl, disabled && styles.disabled]}>
        <View pointerEvents="none" aria-hidden style={styles.trackLayout}>
          <View style={[styles.rail, { backgroundColor: palette.rail }]} />
          {progress > 0 ? <View style={[styles.fill, { width: `${progress}%`, backgroundColor: palette.accent }]} /> : null}
          {presentation === 'default' && ticks.map(tick => (
            <View key={tick} style={[
              styles.tick, { left: `${tick}%`, backgroundColor: progress > 0 && tick <= progress ? palette.onAccent : palette.muted },
            ]} />
          ))}
          {value !== null ? (
            <View style={[styles.thumb, { left: `${progress}%` }]}>
              <MoodScaleThumb appearance={appearance} disabled={disabled} />
            </View>
          ) : null}
        </View>
        <MoodScaleInput label={label} hint={rangeHint} disabled={disabled} value={value} onChange={onChange} trackInset={trackInset} />
      </View>

      {compact ? null : inlineAnchors ? <View style={styles.anchors} aria-hidden>
        <Text style={[styles.caption, styles.endpoint, { color: palette.muted }]}>{SCORE_MIN} · {low}</Text>
        <Text style={[styles.caption, styles.endpoint, styles.rightText, { color: palette.muted }]}>{SCORE_MAX} · {high}</Text>
      </View> : <View style={styles.anchors} aria-hidden>
        <View style={styles.endpoint}>
          <Text style={[styles.anchorNumber, { color: palette.text }]}>{SCORE_MIN}</Text>
          <Text style={[styles.caption, { color: palette.muted }]}>{low}</Text>
        </View>
        <Text style={[styles.anchorNumber, { color: palette.text }]}>{middle}</Text>
        <View style={[styles.endpoint, styles.rightEndpoint]}>
          <Text style={[styles.anchorNumber, { color: palette.text }]}>{SCORE_MAX}</Text>
          <Text style={[styles.caption, styles.rightText, { color: palette.muted }]}>{high}</Text>
        </View>
      </View>}

      {allowDirectEntry ? (
        <View style={styles.directEntry}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: editing, disabled }}
            disabled={disabled}
            onPress={() => {
              setEditing(!editing);
              setTyped(value?.toString() ?? '');
              setInputError(false);
            }}
            style={styles.entryToggle}>
            <Text style={[styles.entryAction, { color: palette.accent }]}>{editing ? 'Hide score entry' : 'Enter a score'}</Text>
          </Pressable>
          {editing ? <>
            <View style={styles.inputRow}>
              <TextInput
                accessibilityLabel={`Enter ${label.toLowerCase()} score`}
                editable={!disabled}
                keyboardType="number-pad"
                maxLength={2}
                onChangeText={text => { setTyped(text); setInputError(false); }}
                onSubmitEditing={submitTyped}
                placeholder="0 to 10"
                placeholderTextColor={palette.muted}
                returnKeyType="done"
                selectTextOnFocus
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
                value={typed}
              />
              <Pressable
                accessibilityRole="button"
                disabled={disabled || !typed.trim()}
                onPress={submitTyped}
                style={[styles.apply, { backgroundColor: palette.accent }, (disabled || !typed.trim()) && styles.disabled]}>
                <Text style={[styles.entryAction, { color: palette.onAccent }]}>Apply score</Text>
              </Pressable>
            </View>
            {inputError ? <Text accessibilityRole="alert" style={[styles.caption, { color: palette.error }]}>Choose a whole number from 0 to 10.</Text> : null}
          </> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 19, paddingHorizontal: 14, paddingVertical: 12 },
  prominent: { borderRadius: 22, paddingHorizontal: 16, paddingVertical: 16 },
  compactCard: { borderRadius: theme.radius.small, paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.tiny },
  // Tall enough for the score, so rating does not move the slider under the finger.
  heading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  shortHeading: { minHeight: 32 },
  compactHeading: { minHeight: 24 },
  headingCopy: { flex: 1, gap: 3 },
  label: { fontSize: 15, fontWeight: '700' },
  description: { fontSize: 14, lineHeight: 20, marginTop: 5 },
  caption: { ...theme.type.caption },
  readout: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  score: { fontSize: 30, letterSpacing: -1.3, fontWeight: '700', fontVariant: ['tabular-nums'] },
  prominentScore: { fontSize: 36, letterSpacing: -1 },
  shortScore: { fontSize: 24, letterSpacing: -0.6 },
  compactScore: { fontSize: 18, lineHeight: 24, letterSpacing: 0 },
  outOf: { ...theme.type.caption, fontWeight: '600' },
  control: { height: controlHeight, marginTop: 2, direction: 'ltr' },
  compactControl: { marginTop: 0 },
  trackLayout: { position: 'absolute', top: 0, bottom: 0, left: trackInset, right: trackInset, justifyContent: 'center' },
  rail: { position: 'absolute', left: -railHeight / 2, right: -railHeight / 2, height: railHeight, borderRadius: theme.radius.pill },
  fill: { height: railHeight, borderRadius: theme.radius.pill },
  tick: { position: 'absolute', top: (controlHeight - 3) / 2, width: 3, height: 3, borderRadius: 2, transform: [{ translateX: -1.5 }] },
  thumb: {
    position: 'absolute', top: (controlHeight - thumbHeight) / 2, width: thumbWidth, height: thumbHeight,
    transform: [{ translateX: -trackInset }],
  },
  anchors: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 2, direction: 'ltr' },
  endpoint: { flex: 1, gap: 2 },
  rightEndpoint: { alignItems: 'flex-end' },
  rightText: { textAlign: 'right' },
  anchorNumber: { ...theme.type.caption, fontWeight: '700', fontVariant: ['tabular-nums'] },
  directEntry: { marginTop: 3, gap: 3 },
  entryToggle: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  entryAction: { fontSize: 13, fontWeight: '700' },
  inputRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'stretch', marginBottom: 4 },
  input: { minHeight: 44, minWidth: 72, flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, fontSize: 16 },
  apply: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10 },
  disabled: { opacity: 0.5 },
});
