import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';

export type ActionSetupLayout = (content: ReactNode, footer?: ReactNode) => ReactNode;

export function ActionReviewButtons({ busy, canAdd = true, onAdd, onSkip }: {
  busy: boolean;
  canAdd?: boolean;
  onAdd: () => void;
  onSkip: () => void;
}) {
  return <View style={styles.buttons}>
    <Button label={busy ? 'Saving…' : 'Add to my actions'} disabled={busy || !canAdd} onPress={onAdd} />
    <Button secondary label="Skip action" disabled={busy} onPress={onSkip} />
  </View>;
}

export const actionSetupLight = StyleSheet.create({
  title: { color: theme.colors.ink, fontSize: 32, letterSpacing: -1.1 },
  text: { color: theme.colors.ink },
  muted: { color: theme.colors.muted },
  link: { color: theme.colors.accent },
  error: { color: theme.colors.error },
  card: { backgroundColor: theme.colors.surface, borderColor: theme.colors.line, borderRadius: theme.radius.card },
  line: { borderTopColor: theme.colors.line },
  choice: { backgroundColor: theme.colors.soft },
  chosen: { backgroundColor: theme.colors.lavender },
});

const styles = StyleSheet.create({
  buttons: { gap: theme.spacing.small },
});
