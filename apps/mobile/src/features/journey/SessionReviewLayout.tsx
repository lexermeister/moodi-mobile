import type { ComponentRef, ReactNode, Ref } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';

export function SessionReviewLayout({ children, navigation, footer, scrollRef, avoidKeyboard = false }: {
  children: ReactNode; navigation?: ReactNode; footer?: ReactNode; scrollRef?: Ref<ComponentRef<typeof ScrollView>>; avoidKeyboard?: boolean;
}) {
  const content = <>
    {navigation ? <View style={styles.navigation}>{navigation}</View> : null}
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
  navigation: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.medium, borderBottomWidth: 1, borderColor: theme.colors.line },
  content: { paddingHorizontal: theme.spacing.medium, paddingTop: theme.spacing.medium,
    paddingBottom: theme.spacing.large, gap: theme.spacing.medium },
  footer: {
    gap: theme.spacing.tiny, paddingHorizontal: theme.spacing.medium, paddingTop: 12, paddingBottom: 8,
    borderTopWidth: 1, borderTopColor: theme.colors.line, backgroundColor: theme.colors.background,
  },
  back: { minHeight: theme.control.target, maxWidth: '100%', justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { ...theme.type.label, color: theme.colors.accent },
});
