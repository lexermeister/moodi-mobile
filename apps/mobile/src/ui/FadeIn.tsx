import { useEffect, useState, type PropsWithChildren } from 'react';
import { Animated, Easing, Platform } from 'react-native';

/** A short entrance for something new on screen. `still` shows it at once, for reduced motion or restored content. */
export function FadeIn({ still, children }: PropsWithChildren<{ still: boolean }>) {
  const [progress] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    const entrance = Animated.timing(progress, { toValue: 1, duration: still ? 0 : 180, easing: Easing.out(Easing.quad),
      isInteraction: false, useNativeDriver: Platform.OS !== 'web' });
    entrance.start();
    return () => entrance.stop();
  }, [progress, still]);
  return <Animated.View style={{ opacity: progress, transform: [{ translateY: progress.interpolate({
    inputRange: [0, 1], outputRange: [6, 0],
  }) }] }}>{children}</Animated.View>;
}
