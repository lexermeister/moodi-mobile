import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';

// Keep short summaries entirely visible. Longer summaries retain every heading and original point.
export function SummaryPoints({ heading, bullets, first, collapsible }: {
  heading: string; bullets: string[]; first: boolean; collapsible: boolean;
}) {
  const [open, setOpen] = useState(first);
  const title = <Text accessibilityRole="header" style={styles.title}>{heading}</Text>;
  return <View style={!first && styles.divider}>
    {collapsible ? <Pressable accessibilityRole="button" accessibilityLabel={heading}
      accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)} style={styles.toggle}>
      {title}
      <SymbolView name={open ? { ios: 'chevron.up', android: 'expand_less', web: 'expand_less' }
        : { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={20} tintColor={theme.colors.muted} />
    </Pressable> : title}
    {!collapsible || open ? <View style={styles.points}>
      {bullets.map((text, index) => <View key={index} style={styles.point}>
        {bullets.length > 1 ? <Text aria-hidden style={styles.dot}>•</Text> : null}
        <Text selectable style={styles.body}>{text}</Text>
      </View>)}
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: theme.spacing.tiny },
  toggle: { flexDirection: 'row', minHeight: theme.control.target, alignItems: 'center', gap: theme.spacing.small },
  title: { ...typography.card, flexGrow: 1, flexShrink: 1, paddingVertical: theme.spacing.tiny },
  points: { gap: theme.spacing.small, paddingBottom: theme.spacing.compact },
  point: { flexDirection: 'row', gap: theme.spacing.small },
  dot: { ...theme.type.body, color: theme.colors.accent },
  body: { ...typography.body, flex: 1 },
});
