import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { StyleSheet, View } from 'react-native';

import { theme } from '@/ui/theme';

export type MoodScaleThumbProps = {
  appearance: 'light' | 'dark';
  disabled: boolean;
};

export function MoodScaleThumb({ appearance, disabled }: MoodScaleThumbProps) {
  // The adjustable input owns the gestures. The thumb only renders the material.
  if (!disabled && isGlassEffectAPIAvailable() && isLiquidGlassAvailable()) {
    return <GlassView glassEffectStyle="regular" colorScheme="light" style={styles.thumb} />;
  }

  return <View style={[styles.thumb, styles.solid, appearance === 'dark' && styles.dark]} />;
}

const styles = StyleSheet.create({
  thumb: { flex: 1, borderRadius: theme.radius.small },
  solid: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.lavender,
    borderWidth: 1,
    boxShadow: '0 2px 5px rgba(30, 24, 47, 0.22)',
  },
  dark: { backgroundColor: theme.colors.soft, borderColor: theme.colors.panelAccent },
});
