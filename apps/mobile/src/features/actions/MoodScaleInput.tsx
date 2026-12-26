import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';

import { SCORE_MAX, SCORE_MIN } from './ratingDomain';

export type MoodScaleInputProps = {
  label: string;
  hint: string;
  disabled: boolean;
  value: number | null;
  onChange: (value: number) => void;
  trackInset: number;
};

export function MoodScaleInput({ label, hint, disabled, value, onChange, trackInset }: MoodScaleInputProps) {
  const width = useRef(0);
  const lastScore = useRef(value);
  useEffect(() => { lastScore.current = value; }, [value]);

  function select(score: number) {
    const next = Math.min(SCORE_MAX, Math.max(SCORE_MIN, score));
    if (disabled || next === lastScore.current) return;
    lastScore.current = next;
    onChange(next);
  }

  function selectPosition(x: number) {
    const trackWidth = width.current - 2 * trackInset;
    if (trackWidth <= 0) return;
    const fraction = (x - trackInset) / trackWidth;
    select(Math.round(SCORE_MIN + fraction * (SCORE_MAX - SCORE_MIN)));
  }

  const tap = useTapGesture({
    enabled: !disabled,
    runOnJS: true,
    maxDistance: 8,
    onActivate: event => selectPosition(event.x),
  });
  const pan = usePanGesture({
    enabled: !disabled,
    runOnJS: true,
    maxPointers: 1,
    activeOffsetX: [-8, 8],
    failOffsetY: [-8, 8],
    onActivate: event => selectPosition(event.x),
    onUpdate: event => selectPosition(event.x),
    onDeactivate: event => { if (!event.canceled) selectPosition(event.x); },
  });
  const gesture = useCompetingGestures(pan, tap);
  const accessibilityValue = value === null || Platform.OS === 'ios'
    ? { text: value === null ? 'Not rated' : `${value} out of ${SCORE_MAX}` }
    : { min: SCORE_MIN, max: SCORE_MAX, now: value };

  return (
    <View style={StyleSheet.absoluteFill}>
      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityHint={hint}
          accessibilityState={{ disabled }}
          accessibilityValue={accessibilityValue}
          accessibilityActions={disabled ? [] : [{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            const current = lastScore.current ?? (SCORE_MIN + SCORE_MAX) / 2;
            if (nativeEvent.actionName === 'increment') select(current + 1);
            if (nativeEvent.actionName === 'decrement') select(current - 1);
          }}
          onLayout={event => { width.current = event.nativeEvent.layout.width; }}
          style={styles.hitArea}
        />
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({ hitArea: { flex: 1 } });
