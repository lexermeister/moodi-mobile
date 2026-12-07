import { useEffect, useLayoutEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';

export const maxMoodiPanelWidth = 400;
export const moodiLauncherWidth = 54;

export function useMoodiRecordingMotion(open: boolean) {
  const [layerWidth, setLayerWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [launcher] = useState(() => new Animated.Value(0));
  const [reveal] = useState(() => new Animated.Value(0));
  const [revealed, setRevealed] = useState(false);
  const canAnimate = !reduceMotion && layerWidth > moodiLauncherWidth;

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

  useLayoutEffect(() => {
    let complete = false;
    const listener = reveal.addListener(({ value }) => {
      const next = value >= 1;
      if (next !== complete) {
        complete = next;
        setRevealed(next);
      }
    });
    return () => reveal.removeListener(listener);
  }, [reveal]);

  useLayoutEffect(() => {
    if (!canAnimate) {
      launcher.setValue(open ? 1 : 0);
      reveal.setValue(open ? 1 : 0);
      return;
    }
    if (!open) reveal.setValue(0);
    const move = Animated.timing(launcher, {
      toValue: open ? 1 : 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
    });
    const transition = open ? Animated.sequence([move, Animated.timing(reveal, {
      toValue: 1, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    })]) : move;
    transition.start();
    return () => transition.stop();
  }, [canAnimate, launcher, open, reveal]);

  const leftDistance = Math.max(0, layerWidth - moodiLauncherWidth);
  const panelWidth = Math.min(layerWidth, maxMoodiPanelWidth);
  return {
    setLayerWidth,
    reduceMotion,
    panelWidth,
    revealing: canAnimate && !revealed,
    revealWidth: reveal.interpolate({ inputRange: [0, 1], outputRange: [0, panelWidth] }),
    tailOpacity: canAnimate ? reveal.interpolate({ inputRange: [0, 0.17, 1], outputRange: [0, 0, 1] }) : 1,
    launcherX: canAnimate
      ? launcher.interpolate({ inputRange: [0, 1], outputRange: [0, -leftDistance] })
      : open ? -leftDistance : 0,
  };
}
