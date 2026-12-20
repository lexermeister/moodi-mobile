import { useEffect, useLayoutEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dockLayout, theme } from '@/ui/theme';

// One interruptible timeline drives the bar, launcher and sheet in both directions.
export function useMoodiDockMotion(open: boolean) {
  const insets = useSafeAreaInsets();
  const dock = dockLayout(useWindowDimensions().fontScale, insets.bottom);
  const [present, setPresent] = useState(open);
  const [darkWave, setDarkWave] = useState(open);
  const [reduceMotion, setReduceMotion] = useState(true);
  if (open !== present && (open || reduceMotion)) setPresent(open);
  const [progress] = useState(() => new Animated.Value(open ? 1 : 0));
  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (current) setReduceMotion(enabled);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
      current = false;
      setReduceMotion(enabled);
    });
    return () => { current = false; subscription?.remove(); };
  }, []);

  useEffect(() => {
    // Flip the single glyph only as the moving button crosses the midpoint in brightness.
    const listener = progress.addListener(({ value }) => setDarkWave(value >= 0.5));
    return () => progress.removeListener(listener);
  }, [progress]);

  useLayoutEffect(() => {
    const toValue = open ? 1 : 0;
    if (reduceMotion) {
      progress.setValue(toValue);
      return;
    }
    const transition = Animated.timing(progress, {
      toValue, duration: theme.motion.dockDuration, easing: Easing.inOut(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    transition.start(({ finished }) => {
      if (finished && !open) setPresent(false);
    });
    return () => transition.stop();
  }, [open, reduceMotion, progress]);

  // Clear the right edge of the bar before the launcher moves across its path.
  const glide = progress.interpolate({ inputRange: [0, 0.24, 1], outputRange: [0, 0, 1] });
  const barY = progress.interpolate({
    inputRange: [0, 0.48, 1], outputRange: [0, dock.hideDistance, dock.hideDistance],
  });
  const sheet = {
    opacity: progress.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0, 1] }),
    transform: [{ translateY: progress.interpolate({
      inputRange: [0, 1], outputRange: [theme.motion.panelTravel, 0],
    }) }],
  };
  return { dock, insets, progress, present, reduceMotion, darkWave, barY, glide, sheet };
}

export type MoodiDockMotion = ReturnType<typeof useMoodiDockMotion>;
