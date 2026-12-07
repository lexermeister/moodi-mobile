import type { ComponentRef, ReactNode, Ref } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';

export function SessionReviewLayout({ children, footer, scrollRef, avoidKeyboard = false }: {
  children: ReactNode; footer?: ReactNode; scrollRef?: Ref<ComponentRef<typeof ScrollView>>; avoidKeyboard?: boolean;
}) {
  const content = <>
    <ScrollView
      ref={scrollRef}
      style={styles.page}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
    {footer ? <View style={styles.footer}>{footer}</View> : null}
  </>;
  return avoidKeyboard && Platform.OS === 'ios'
    ? <KeyboardAvoidingView behavior="padding" style={styles.page}>{content}</KeyboardAvoidingView>
    : <View style={styles.page}>{content}</View>;
}

export function SessionBack({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.back}>
    <Text style={styles.backText}>‹  {label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { paddingHorizontal: theme.spacing.large, paddingTop: 4, paddingBottom: theme.spacing.large, gap: 20 },
  footer: {
    gap: 8, paddingHorizontal: theme.spacing.large, paddingTop: 12, paddingBottom: 8,
    borderTopWidth: 1, borderTopColor: theme.colors.line, backgroundColor: theme.colors.background,
  },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { fontSize: 14, fontWeight: '700', color: theme.colors.accent },
});
