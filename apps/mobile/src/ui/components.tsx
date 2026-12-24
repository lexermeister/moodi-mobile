import { createContext, useContext } from 'react';
import type { ComponentRef, PropsWithChildren, ReactNode, Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from './theme';

const { colors, spacing, type, control, radius } = theme;

// Only tab screens have a floating dock. Stack routes and sheets keep ordinary padding.
export const DockClearance = createContext(0);

export function Page({ title, subtitle, back, children }: PropsWithChildren<{
  title?: string; subtitle?: string;
  back?: { label: string; accessibilityLabel?: string; icon?: ReactNode; onPress: () => void };
}>) {
  const clearance = useContext(DockClearance);
  return <SafeAreaView style={styles.page} edges={back ? ['top', 'bottom', 'left', 'right'] : ['left', 'right']}>
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance || spacing.large }]}
      scrollIndicatorInsets={{ bottom: clearance }} keyboardShouldPersistTaps="handled">
      {title || back ? <View style={styles.heading}>
        {back ? <View style={styles.back}><Button variant="tertiary" {...back} /></View> : null}
        {title ? <Text accessibilityRole="header" style={back ? typography.detail : typography.title}>{title}</Text> : null}
        {subtitle ? <Text style={typography.secondary}>{subtitle}</Text> : null}
      </View> : null}
      {children}
    </ScrollView>
  </SafeAreaView>;
}

export function Card({ children }: PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}

type ControlProps = { label: string; onPress: () => void; disabled?: boolean };

export function Button({ label, onPress, disabled = false, secondary, variant = secondary ? 'secondary' : 'primary',
  agent = false, icon, accessibilityLabel, compact }: ControlProps & {
  secondary?: boolean; variant?: 'primary' | 'secondary' | 'tertiary' | 'destructive';
  agent?: boolean; icon?: ReactNode; accessibilityLabel?: string; compact?: boolean;
}) {
  const quiet = variant === 'tertiary' || variant === 'destructive';
  const backgroundColor = quiet ? 'transparent' : variant === 'secondary'
    ? (agent ? colors.panelSurface : colors.soft) : (agent ? colors.panelAccent : colors.lavender);
  const color = variant === 'destructive' ? (agent ? colors.panelError : colors.error)
    : variant === 'primary' ? (agent ? colors.panelInk : colors.ink)
    : (agent ? colors.panelText : colors.accent);
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, (compact ?? quiet) && styles.compact, { backgroundColor }, (pressed || disabled) && styles.dim]}>
    {icon}<Text style={[styles.buttonText, { color }]}>{label}</Text>
  </Pressable>;
}

export function IconButton({ label, onPress, disabled, children, ref }: PropsWithChildren<ControlProps & {
  ref?: Ref<ComponentRef<typeof Pressable>>;
}>) {
  return <Pressable ref={ref} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.icon, (pressed || disabled) && styles.dim]}>
    {children}
  </Pressable>;
}

export const typography = StyleSheet.create({
  title: { ...type.page, color: colors.ink },
  detail: { ...type.detail, color: colors.ink },
  heading: { ...type.section, color: colors.ink },
  card: { ...type.card, color: colors.ink },
  body: { ...type.body, color: colors.ink },
  secondary: { ...type.secondary, color: colors.muted },
  caption: { ...type.caption, color: colors.muted },
  error: { ...type.secondary, color: colors.error },
});

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.medium, paddingTop: spacing.small, gap: spacing.large },
  heading: { gap: spacing.tiny },
  back: { alignSelf: 'flex-start' },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.card, padding: spacing.medium, gap: spacing.compact },
  button: { flexDirection: 'row', gap: spacing.small, minHeight: control.button, borderRadius: radius.button,
    paddingHorizontal: spacing.compact, paddingVertical: spacing.compact, alignItems: 'center', justifyContent: 'center' },
  compact: { minWidth: control.target, minHeight: control.target, paddingHorizontal: spacing.tiny, paddingVertical: spacing.small },
  buttonText: { ...type.label, flexShrink: 1, textAlign: 'center' },
  icon: { width: control.target, minHeight: control.target, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button },
  dim: { opacity: 0.55 },
});
