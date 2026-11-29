import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';

function useMoodPulse() {
  const [float] = useState(() => new Animated.Value(0));
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (current) setReduceMotion(enabled);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { current = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (reduceMotion) { float.setValue(0); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(float, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [float, reduceMotion]);

  return float;
}

export function MoodResponseDots() {
  const pulse = useMoodPulse();
  return <View style={styles.responseDots} accessible accessibilityRole="progressbar"
    accessibilityLabel="Moodi is preparing a response" accessibilityState={{ busy: true }}>
    {[0, 1, 2].map(index => <Animated.View key={index} style={[styles.dot, {
      opacity: pulse.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: index === 1 ? [0.9, 0.35, 0.9] : [0.4, 0.9, 0.4],
      }),
    }]} />)}
  </View>;
}

export function MoodPreparationCloud() {
  const float = useMoodPulse();
  return <View style={styles.scene} accessible accessibilityRole="progressbar"
    accessibilityLabel="Moodi is getting your check-in ready" accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
    <View style={styles.halo} pointerEvents="none" />
    <Animated.View style={[styles.thought, { transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -7] }) }] }]}>
      <View style={styles.cloud}>
        <View style={styles.eyebrow}><View style={styles.statusDot} /><Text style={styles.eyebrowText}>A MOMENT FOR YOU</Text></View>
        <Text style={styles.title}>Let’s make space{ '\n' }for your day.</Text>
        <Text style={styles.copy}>I’m getting your check-in ready.</Text>
        <View style={styles.typing} accessible={false}>
          {[0, 1, 2].map(index => <Animated.View key={index} style={[styles.dot, {
            opacity: float.interpolate({ inputRange: [0, 0.5, 1], outputRange: index === 1 ? [0.8, 0.35, 0.8] : [0.35, 0.8, 0.35] }),
          }]} />)}
        </View>
      </View>
      <View style={styles.tailLarge} /><View style={styles.tailSmall} />
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  responseDots: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 5,
    minHeight: 36, paddingHorizontal: 13, backgroundColor: '#3B324C', borderRadius: 14 },
  scene: { alignSelf: 'stretch', alignItems: 'center', paddingTop: 18, paddingBottom: 28 },
  halo: { position: 'absolute', width: 210, height: 210, borderRadius: 105, top: 24, backgroundColor: '#C6B4FF12' },
  thought: { alignSelf: 'stretch', paddingBottom: 27, marginRight: 8 },
  cloud: { backgroundColor: '#E7DFFF', borderWidth: 1, borderColor: '#F4F0FF', borderRadius: 30, borderBottomRightRadius: 12,
    paddingHorizontal: 23, paddingTop: 23, paddingBottom: 20, gap: 14,
    shadowColor: '#110A24', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.12, shadowRadius: 24, elevation: 3 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statusDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#756092' },
  eyebrowText: { color: '#746287', fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  title: { color: '#30243F', fontSize: 27, lineHeight: 33, fontWeight: '700', letterSpacing: -0.8 },
  copy: { color: '#675777', fontSize: 14, lineHeight: 21 },
  typing: { flexDirection: 'row', gap: 5, paddingTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#8B70AB' },
  tailLarge: { position: 'absolute', bottom: 10, right: 28, width: 17, height: 17, borderRadius: 9, backgroundColor: '#E7DFFF' },
  tailSmall: { position: 'absolute', bottom: 0, right: 17, width: 8, height: 8, borderRadius: 4, backgroundColor: '#D1C2F2' },
});
