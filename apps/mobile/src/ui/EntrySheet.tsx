import type { PropsWithChildren, ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, typography } from './components';
import { theme } from './theme';

export function EntrySheet({ title, doneLabel, closeLabel = 'Done', onClose, action, children }: PropsWithChildren<{
  title: string; doneLabel: string; closeLabel?: string; onClose: () => void; action?: ReactNode;
}>) {
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <SafeAreaView style={styles.overlay}>
      <View accessibilityViewIsModal style={styles.sheet}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={typography.detail}>{title}</Text>
          {children}
          {action}
        </ScrollView>
        <Button label={closeLabel} secondary={closeLabel !== 'Done'} accessibilityLabel={doneLabel} onPress={onClose} />
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', padding: theme.spacing.medium, backgroundColor: '#16131B99' },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: 420, maxHeight: '92%', backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.sheet, padding: theme.spacing.medium, gap: theme.spacing.medium },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: theme.spacing.compact },
});
