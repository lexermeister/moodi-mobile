import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { theme } from '@/ui/theme';

type TimelineMarkerProps = PropsWithChildren<{
  first?: boolean;
  last?: boolean;
  past?: boolean;
}>;

// Each row supplies its own two half-lines so the track follows wrapping text and expanded history.
export function TimelineMarker({ first, last, past, children }: TimelineMarkerProps) {
  return <View aria-hidden style={styles.track}>
    {!first ? <View style={[styles.line, styles.above, past && styles.past]} /> : null}
    {!last ? <View style={[styles.line, styles.below, past && styles.past]} /> : null}
    {children}
  </View>;
}

const styles = StyleSheet.create({
  track: { width: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  line: { position: 'absolute', width: 2, backgroundColor: theme.colors.lavender },
  above: { top: 0, bottom: '50%' },
  below: { top: '50%', bottom: 0 },
  past: { backgroundColor: theme.colors.line },
});
