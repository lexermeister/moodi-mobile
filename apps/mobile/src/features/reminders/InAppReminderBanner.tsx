import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MoodiWave } from '@/ui/MoodiWave';
import { theme } from '@/ui/theme';
import { spokenReminder } from './inAppReminderDomain';
import { useInAppReminders } from './InAppReminderProvider';

function ReminderCard({ text, context, title, openLabel, top }: { text: string; context?: string; title: string; openLabel: string; top?: number }) {
  const { opening, error, dismiss, open } = useInAppReminders();
  const [arrival] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let active = true;
    const animation = Animated.timing(arrival, {
      toValue: 1, duration: 220, easing: Easing.out(Easing.ease),
      useNativeDriver: true, isInteraction: false,
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (!active) return;
      if (reduced) arrival.setValue(1);
      else animation.start();
    }).catch(() => { if (active) arrival.setValue(1); });
    return () => { active = false; animation.stop(); };
  }, [arrival]);

  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(spokenReminder(title, text, context));
  }, [context, text, title]);

  return <Animated.View style={[styles.banner, top === undefined && styles.inline, { top, opacity: arrival,
    transform: [{ translateY: arrival.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }]}>
    <View style={styles.icon}><MoodiWave width={24} color={theme.colors.accent} /></View>
    <View style={styles.copy}>
      <View accessibilityLiveRegion="polite">
        <Text style={styles.title}>{title}</Text>
        <Text style={[styles.message, context !== undefined && styles.subject]}>{text}</Text>
        {context !== undefined ? <Text style={styles.message}>{context}</Text> : null}
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={openLabel}
        accessibilityState={{ disabled: opening }} disabled={opening}
        onPress={() => void open()} style={[styles.open, opening && styles.dim]}>
        <Text style={styles.openText}>{opening ? 'Opening…' : `${openLabel} →`}</Text>
      </Pressable>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Dismiss reminder" accessibilityState={{ disabled: opening }}
      disabled={opening} onPress={dismiss} style={[styles.dismiss, opening && styles.dim]}>
      <Text style={styles.dismissText}>×</Text>
    </Pressable>
  </Animated.View>;
}

export function InAppReminderBanner({ top }: { top?: number }) {
  const { banner } = useInAppReminders();
  return banner ? <ReminderCard key={banner.key} text={banner.text} context={banner.context} title={banner.title} openLabel={banner.openLabel} top={top} /> : null;
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute', left: theme.spacing.compact, right: theme.spacing.compact, zIndex: 8, flexDirection: 'row', alignItems: 'flex-start',
    gap: theme.spacing.small, paddingTop: theme.spacing.compact, paddingBottom: theme.spacing.small,
    paddingLeft: theme.spacing.compact, paddingRight: theme.control.target,
    backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.line,
    borderLeftWidth: 4, borderLeftColor: theme.colors.accent, borderRadius: theme.radius.button,
    shadowColor: theme.colors.ink, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.14,
    shadowRadius: 12, elevation: 8,
  },
  inline: { position: 'relative', left: 0, right: 0 },
  icon: { width: 38, height: 38, borderRadius: theme.radius.small, backgroundColor: theme.colors.soft,
    alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0 },
  title: { ...theme.type.card, color: theme.colors.ink },
  message: { marginTop: theme.spacing.tiny, ...theme.type.secondary, color: theme.colors.muted },
  subject: { color: theme.colors.ink },
  error: { marginTop: theme.spacing.tiny, ...theme.type.caption, color: theme.colors.error },
  open: { minHeight: theme.control.target, alignSelf: 'flex-start', justifyContent: 'center' },
  openText: { ...theme.type.label, color: theme.colors.accent },
  dismiss: { position: 'absolute', right: 0, top: 0, width: theme.control.target, height: theme.control.target,
    alignItems: 'center', justifyContent: 'center' },
  dismissText: { fontSize: 23, color: theme.colors.muted },
  dim: { opacity: 0.5 },
});
