import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ActionKind } from '@/ui/ActionIcon';
import { FadeIn } from '@/ui/FadeIn';
import { MoodiWave } from '@/ui/MoodiWave';
import { theme } from '@/ui/theme';
import type { WaveTools } from './useWaveTools';
import type { WaveSuggestion } from './waveSuggestions';

const { colors, spacing, type, control, radius } = theme;
type IconName = WaveSuggestion['icon'] | 'reminders' | 'actions' | 'sample';

const symbols: Record<Exclude<IconName, 'mood'>, SymbolViewProps['name']> = {
  recording: { ios: 'mic', android: 'mic', web: 'mic' },
  session: { ios: 'doc.text', android: 'description', web: 'description' },
  prepare: { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' },
  activity: { ios: 'heart', android: 'favorite', web: 'favorite' },
  practice: { ios: 'wind', android: 'air', web: 'air' },
  todo: { ios: 'checklist', android: 'checklist', web: 'checklist' },
  reminders: { ios: 'bell', android: 'notifications', web: 'notifications' },
  actions: { ios: 'square.grid.2x2', android: 'grid_view', web: 'grid_view' },
  sample: { ios: 'play.circle', android: 'play_circle', web: 'play_circle' },
};

function Icon({ name, color = colors.panelAccent }: { name: IconName; color?: string }) {
  return <View aria-hidden style={styles.icon}>
    {name === 'mood' ? <MoodiWave width={20} color={color} /> : <SymbolView name={symbols[name]} size={20} tintColor={color} />}
  </View>;
}

/** Two or three next steps from saved actions and dates. They leave once the conversation starts. */
export function WaveSuggestions({ tools, inPanel, reduceMotion }: { tools: WaveTools; inPanel: boolean; reduceMotion: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (tools.ready) return;
    const timer = setTimeout(() => setSlow(true), 700);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [tools.ready]);
  if (!tools.ready) {
    return slow ? <Text accessibilityLiveRegion="polite" style={[styles.chip, styles.checking]}>Checking what’s waiting…</Text> : null;
  }
  return <ScrollView role="group" accessibilityLabel="Suggestions" keyboardShouldPersistTaps="handled" style={styles.suggestions}>
    <FadeIn still={reduceMotion}><View style={styles.chips}>
      {tools.suggestions.map(item => <Pressable key={item.id} accessibilityRole="button"
        accessibilityLabel={item.detail ? `${item.label}, ${item.detail}` : item.label} onPress={() => tools.openSuggestion(item)}
        style={({ pressed }) => [styles.chip, inPanel && styles.chipInPanel, pressed && styles.pressed]}>
        <Icon name={item.icon} />
        <Text style={styles.chipText}>{item.label}
          {item.detail ? <Text style={styles.chipDetail}>{`  ${item.detail}`}</Text> : null}</Text>
      </Pressable>)}
    </View></FadeIn>
  </ScrollView>;
}

/** Every guided tool, in one stable place. It works without the chat. */
export function WaveToolsMenu({ tools, canRecord, onRecord, onSample }: {
  tools: WaveTools; canRecord: boolean; onRecord: () => void;
  /** Demo workspaces only. */
  onSample?: () => void;
}) {
  const first = useRef<ComponentRef<typeof Pressable>>(null);
  useEffect(() => {
    // The menu sits before its button in reading order, so keyboard focus moves into it.
    if (Platform.OS === 'web') first.current?.focus();
  }, []);
  return <ScrollView role="group" accessibilityLabel="Tools" keyboardShouldPersistTaps="handled" style={styles.menu} contentContainerStyle={styles.menuContent}>
    <Row ref={first} icon="recording" label="Record a session" detail={canRecord ? undefined : 'When this summary is ready'}
      disabled={!canRecord} onPress={onRecord} />
    {tools.hasSession ? <Row icon="session" label="Review my last session" detail={tools.needsReview ? 'To review' : undefined}
      onPress={tools.openReview} /> : null}
    <Row icon="prepare" label="Prepare for my next session" detail={tools.sessionLabel} onPress={tools.prepare} />
    <Row icon="reminders" label="Reminders" onPress={tools.openReminders} />
    <Row icon="actions" label="All my actions" onPress={tools.openActions} />
    {tools.waiting.length || tools.incomplete ? <Text accessibilityRole="header" style={styles.section}>Waiting today</Text> : null}
    {tools.waiting.map(item => <Row key={item.key} icon={item.kind as ActionKind} label={item.title} detail={item.detail} onPress={item.open} />)}
    {tools.incomplete ? <View style={styles.incomplete}>
      <Text accessibilityRole="alert" style={styles.error}>Some check-ins couldn’t load.</Text>
      <Pressable accessibilityRole="button" onPress={tools.retry} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable>
    </View> : null}
    {onSample ? <Row icon="sample" demo label="Use a sample session" detail="Demo only" disabled={!canRecord} onPress={onSample} /> : null}
  </ScrollView>;
}

function Row({ ref, icon, label, detail, disabled = false, demo, onPress }: {
  ref?: React.Ref<ComponentRef<typeof Pressable>>;
  icon: IconName; label: string; detail?: string; disabled?: boolean; demo?: boolean; onPress: () => void;
}) {
  return <Pressable ref={ref} accessibilityRole="button" accessibilityLabel={detail ? `${label}, ${detail}` : label}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.rowPressed, disabled && styles.dim]}>
    <Icon name={icon} color={demo ? colors.demo : undefined} />
    <View style={styles.rowWords}>
      <Text style={[styles.rowLabel, demo && styles.demo]}>{label}</Text>
      {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  // As wide as its widest suggestion, so a tap beside them still reaches the page behind and closes Moodi.
  suggestions: { flexGrow: 0, flexShrink: 1, alignSelf: 'flex-start', maxWidth: '100%' },
  chips: { gap: spacing.small, alignItems: 'flex-start' },
  chip: { minHeight: control.target, flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: '100%',
    borderRadius: 22, borderWidth: 1, borderColor: colors.panelLine, backgroundColor: colors.panel,
    paddingLeft: 14, paddingRight: spacing.medium, paddingVertical: 11 },
  chipInPanel: { backgroundColor: colors.panelSurface },
  chipText: { ...type.label, color: colors.panelText, flexShrink: 1 },
  chipDetail: { ...type.secondary, fontWeight: '400', color: colors.panelMuted },
  checking: { ...type.secondary, color: colors.panelMuted, alignSelf: 'flex-start', overflow: 'hidden' },
  menu: { flexGrow: 0, flexShrink: 1 },
  menuContent: { paddingBottom: spacing.small },
  section: { ...type.caption, fontWeight: '600', color: colors.panelMuted, paddingHorizontal: spacing.compact,
    paddingTop: spacing.compact, paddingBottom: spacing.tiny },
  row: { minHeight: control.button, flexDirection: 'row', alignItems: 'center', gap: spacing.compact, borderRadius: radius.button,
    paddingHorizontal: spacing.compact, paddingVertical: spacing.small },
  rowPressed: { backgroundColor: colors.panelSelected },
  // With large text the detail moves below its label.
  rowWords: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.compact },
  rowLabel: { ...type.label, color: colors.panelText, maxWidth: '100%' },
  rowDetail: { ...type.caption, color: colors.panelMuted, maxWidth: '100%' },
  demo: { color: colors.demo },
  incomplete: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.compact, paddingHorizontal: spacing.compact },
  error: { ...type.secondary, color: colors.panelError, flexShrink: 1 },
  retry: { minHeight: control.target, justifyContent: 'center' },
  retryText: { ...type.label, color: colors.panelAccent },
  dim: { opacity: 0.55 },
  pressed: { opacity: 0.65 },
});
