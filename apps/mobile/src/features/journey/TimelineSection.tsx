import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';

type TimelineSectionProps = PropsWithChildren<{
  title: string;
  period: string;
  count: number;
  initiallyOpen?: boolean;
}>;

export function TimelineSection({ title, period, count, initiallyOpen = false, children }: TimelineSectionProps) {
  const [open, setOpen] = useState(initiallyOpen);
  return <View style={styles.section}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      onPress={() => setOpen(value => !value)} style={styles.header}>
      <Text style={styles.disclosure}>{open ? '⌄' : '›'}</Text>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.period}>{period}</Text>
      </View>
      <Text style={styles.count}>{count}</Text>
    </Pressable>
    {open ? children : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { paddingLeft: 16, paddingVertical: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  copy: { flex: 1, gap: 3 },
  title: { color: theme.colors.ink, fontSize: 13, fontWeight: '700' },
  period: { color: theme.colors.muted, fontSize: 12 },
  disclosure: { color: theme.colors.muted, fontSize: 22, width: 14 },
  count: { minWidth: 24, textAlign: 'center', color: theme.colors.muted, backgroundColor: '#F0EFF4',
    borderRadius: 12, overflow: 'hidden', fontSize: 12, fontWeight: '700', padding: 3 },
});
