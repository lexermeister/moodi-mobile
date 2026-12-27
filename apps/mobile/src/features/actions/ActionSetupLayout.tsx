import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';

/** A page around a review card. Its header links to the transcript, so the card doesn't repeat that link. */
export type ActionSetupLayout = (content: ReactNode, footer?: ReactNode) => ReactNode;

export function ActionReviewButtons({ busy, canAdd = true, onAdd, onSkip }: {
  busy: boolean;
  canAdd?: boolean;
  onAdd: () => void;
  onSkip: () => void;
}) {
  return <View style={styles.buttons}>
    <Button label={busy ? 'Saving…' : 'Add to my actions'} disabled={busy || !canAdd} onPress={onAdd} />
    <Button variant="tertiary" label="Skip action" disabled={busy} onPress={onSkip} />
  </View>;
}

export const actionSetupLight = StyleSheet.create({
  title: { color: theme.colors.ink, ...theme.type.detail },
  text: { color: theme.colors.ink },
  muted: { ...theme.type.secondary, color: theme.colors.muted },
  link: { ...theme.type.label, color: theme.colors.accent },
  sourceButton: { minHeight: theme.control.target, justifyContent: 'center' },
  error: { color: theme.colors.error },
  card: { backgroundColor: theme.colors.surface, borderColor: theme.colors.line, borderRadius: theme.radius.card },
  line: { borderTopColor: theme.colors.line },
  choice: { backgroundColor: theme.colors.soft },
  chosen: { backgroundColor: theme.colors.lavender },
});

const styles = StyleSheet.create({
  buttons: { gap: theme.spacing.small },
});

export const agreementStyles = StyleSheet.create({
  card: { gap: theme.spacing.compact },
  title: { ...theme.type.detail, color: theme.colors.panelText },
  body: { ...theme.type.secondary, color: theme.colors.panelMuted },
  agreement: { borderColor: theme.colors.panelLine, backgroundColor: theme.colors.panelSurface, borderWidth: 1,
    borderRadius: theme.radius.card, padding: theme.spacing.medium, gap: theme.spacing.compact },
  badge: { ...theme.type.label, color: theme.colors.panelSuccess },
  agreementText: { ...theme.type.body, color: theme.colors.panelText },
  source: { ...theme.type.label, color: theme.colors.panelAccent },
  buttons: { flexDirection: 'row', gap: theme.spacing.small, marginTop: theme.spacing.small },
  primary: { flex: 1, minHeight: theme.control.button, alignItems: 'center', justifyContent: 'center',
    borderRadius: theme.radius.button, backgroundColor: theme.colors.panelAccent },
  primaryText: { ...theme.type.label, color: theme.colors.panelInk },
  secondary: { minHeight: theme.control.button, paddingHorizontal: theme.spacing.medium, alignItems: 'center',
    justifyContent: 'center', borderRadius: theme.radius.button, borderColor: theme.colors.panelLine, borderWidth: 1 },
  secondaryText: { ...theme.type.label, color: theme.colors.panelText },
  error: { ...theme.type.secondary, color: theme.colors.panelError },
});
