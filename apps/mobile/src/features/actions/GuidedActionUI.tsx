import type { PropsWithChildren } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { fieldStyles } from '@/ui/fields';
import { IconButton } from '@/ui/components';
import { theme } from '@/ui/theme';
import type { AgreedDetail } from './actionPresentation';
import { AgreedDetails } from './AgreedDetails';

type NavigationAction = { label: string; accessibilityLabel?: string; onPress: () => void; disabled?: boolean };

/** One navigation row for the dark agent sheet, with independent back/save decisions. */
export function GuidedActionNavigation({ back, save, onReturnToChat }: {
  back?: NavigationAction; save?: NavigationAction; onReturnToChat?: () => void;
}) {
  if (!back && !save && !onReturnToChat) return null;
  function control(action: NavigationAction, trailing = false) {
    return <Pressable accessibilityRole="button" accessibilityLabel={action.accessibilityLabel ?? action.label}
      accessibilityState={{ disabled: Boolean(action.disabled) }} disabled={action.disabled} onPress={action.onPress}
      style={({ pressed }) => [guidedStyles.navigationControl, trailing && guidedStyles.trailing,
        (pressed || action.disabled) && guidedStyles.dim]}>
      <Text style={guidedStyles.navigationLabel}>{action.label}</Text>
    </Pressable>;
  }
  return <View style={guidedStyles.navigation}>
    {back ? control(back) : null}
    {save ? control(save, true) : null}
    {onReturnToChat ? <View style={save ? undefined : guidedStyles.trailing}><ReturnToChat onPress={onReturnToChat} /></View> : null}
  </View>;
}

export function ReturnToChat({ onPress }: { onPress: () => void }) {
  return <IconButton label="Return to chat" onPress={onPress}>
    <Text aria-hidden style={guidedStyles.closeIcon}>×</Text>
  </IconButton>;
}

export function GuidedActionFooter({ children, horizontal = false }: PropsWithChildren<{ horizontal?: boolean }>) {
  return <View style={[guidedStyles.footer, horizontal && guidedStyles.horizontalFooter]}>{children}</View>;
}

export function GuidedActionProgress({ step, total }: { step: number; total: number }) {
  return <View accessibilityRole="progressbar" accessibilityLabel="Check-in progress"
    accessibilityValue={{ min: 1, now: step, max: total, text: `Step ${step} of ${total}` }}
    style={guidedStyles.progress}>
    {Array.from({ length: total }, (_, index) => <View key={index}
      style={[guidedStyles.segment, index < step && guidedStyles.filled]} />)}
  </View>;
}

/** What was agreed, and the words it came from. Internal transcript ids stay out of the patient's view. */
export function GuidedAgreement({ task, details, excerpt, children }: PropsWithChildren<{
  task: string; details: readonly AgreedDetail[]; excerpt: string;
}>) {
  return <View style={guidedStyles.card}>
    <Text style={guidedStyles.task}>{task}</Text>
    <AgreedDetails dark details={details} />
    <View style={guidedStyles.excerpt}>
      <Text style={guidedStyles.caption}>From your session</Text>
      <Text style={guidedStyles.secondary}>“{excerpt}”</Text>
    </View>
    {children}
  </View>;
}

export function GuidedActionLoading({ label }: { label: string }) {
  return <View style={guidedStyles.loading}>
    <ActivityIndicator accessibilityLabel={label} color={theme.colors.panelAccent} />
  </View>;
}

export const guidedStyles = StyleSheet.create({
  // The sheet fits its step and scrolls only when the step is taller than the screen.
  sheet: { flexShrink: 1, minHeight: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  navigation: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.small,
    paddingHorizontal: theme.spacing.medium, paddingTop: theme.spacing.tiny },
  navigationControl: { minHeight: theme.control.target, minWidth: theme.control.target, justifyContent: 'center',
    paddingVertical: theme.spacing.small },
  navigationLabel: { ...theme.type.label, color: theme.colors.panelAccent },
  closeIcon: { fontSize: 23, color: theme.colors.panelAccent },
  trailing: { marginLeft: 'auto' },
  dim: { opacity: 0.5 },
  content: { paddingHorizontal: theme.spacing.medium, paddingVertical: theme.spacing.compact,
    gap: theme.spacing.compact, paddingBottom: theme.spacing.large },
  title: { ...theme.type.detail, color: theme.colors.panelText },
  body: { ...theme.type.body, color: theme.colors.panelMuted },
  secondary: { ...theme.type.secondary, color: theme.colors.panelMuted },
  caption: { ...theme.type.caption, color: theme.colors.panelMuted },
  error: { ...theme.type.secondary, color: theme.colors.panelError },
  task: { ...theme.type.body, color: theme.colors.panelText, fontWeight: '600' },
  excerpt: { gap: theme.spacing.tiny },
  input: { ...fieldStyles.control, ...fieldStyles.dark },
  choice: { minHeight: theme.control.target, justifyContent: 'center', borderWidth: 1,
    borderColor: theme.colors.panelLine, borderRadius: theme.radius.button,
    paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small },
  chosen: { backgroundColor: theme.colors.panelSelected, borderColor: theme.colors.panelAccent },
  choiceText: { ...theme.type.label, color: theme.colors.panelText },
  card: { padding: theme.spacing.compact, borderRadius: theme.radius.card, gap: theme.spacing.compact,
    backgroundColor: theme.colors.panelSurface, borderWidth: 1, borderColor: theme.colors.panelLine },
  progress: { flexDirection: 'row', gap: theme.spacing.tiny, marginHorizontal: theme.spacing.medium,
    marginBottom: theme.spacing.tiny },
  segment: { flex: 1, minHeight: 3, backgroundColor: theme.colors.panelLine, borderRadius: theme.radius.pill },
  filled: { backgroundColor: theme.colors.panelAccent },
  loading: { alignItems: 'center', paddingVertical: theme.spacing.large },
  footer: { padding: theme.spacing.compact, gap: theme.spacing.small, borderTopWidth: 1, borderTopColor: theme.colors.panelLine },
  horizontalFooter: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' },
});
