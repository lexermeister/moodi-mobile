import { useEffect } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/ui/theme';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { hasDemoControls, useDemoCycle } from './demoCycle';
import { showDemoPanel, uncoverApp, useDemoPanel } from './demoPanel';
import { demoPanelCopy, useDemoController, useDemoHeader, useDemoRefresh } from './useDemoController';

function watchNativeForeground(refresh: () => void) {
  const state = AppState.addEventListener('change', next => {
    if (next === 'active') refresh();
  });
  return () => state.remove();
}

/** Native rendering of exactly the web panel's narrow-screen overlay. */
export function DemoControls() {
  const cycle = useDemoCycle();
  const { visible } = useDemoPanel();
  const { open } = useMoodiPanel();
  const enabled = hasDemoControls();
  useDemoRefresh(watchNativeForeground);
  useEffect(() => { if (!enabled || open) uncoverApp(); }, [enabled, open]);
  return enabled && cycle && visible && !open ? <DemoPanel /> : null;
}

function DemoPanel() {
  const controller = useDemoController();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return <View pointerEvents="box-none" style={styles.layer}>
    <View accessibilityLabel={demoPanelCopy.title} style={[styles.panel, { top: insets.top + 56,
      maxHeight: Math.max(100, height - insets.top - insets.bottom - 72) }]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <View style={styles.row}>
          <Text accessibilityRole="header" style={styles.title}>{demoPanelCopy.title}</Text>
          <Pressable accessibilityRole="button" onPress={() => showDemoPanel(false)} style={styles.link}>
            <Text style={styles.linkText}>{demoPanelCopy.hide}</Text>
          </Pressable>
        </View>
        <View>
          <Text style={styles.caption}>{controller.timeLabel}</Text>
          <Text style={styles.title}>{controller.time}</Text>
        </View>
        <Text style={styles.body}>{controller.text}</Text>
        {controller.actions.map((action, index) => <Pressable key={action.id}
          accessibilityRole="button" accessibilityState={{ disabled: action.disabled }}
          disabled={action.disabled} onPress={() => void controller.run(action.id)}
          style={[styles.button, index === 0 && styles.primary, action.disabled && styles.dim]}>
          <Text style={styles.buttonText}>{action.label}</Text>
        </Pressable>)}
        {controller.result ? <Text accessibilityLiveRegion="polite"
          style={[styles.body, controller.result.failed ? styles.error : styles.muted]}>{controller.result.text}</Text> : null}
        <View style={[styles.row, styles.footer]}>
          <Text style={[styles.caption, styles.footerText]}>{demoPanelCopy.footer}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: controller.blocked }}
            disabled={controller.blocked} onPress={controller.confirmReset} style={[styles.link, controller.blocked && styles.dim]}>
            <Text style={styles.linkText}>{controller.resetting ? demoPanelCopy.resetting : demoPanelCopy.reset}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  </View>;
}

export function DemoControlsButton() {
  const header = useDemoHeader();
  const { visible } = useDemoPanel();
  if (!header.available) return null;
  return <Pressable accessibilityRole="button" accessibilityState={{ expanded: visible }}
    accessibilityLabel={header.accessibilityLabel} onPress={() => showDemoPanel(!visible)} style={styles.toggle}>
    <Text style={styles.label}>{header.label}</Text>
  </Pressable>;
}

// Match DemoControls.web.css rather than the main app's purple entry sheet.
// Amber belongs to the fictional demo alone, on both platforms.
const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 20, elevation: 20, alignItems: 'center' },
  panel: { position: 'absolute', width: '94%', maxWidth: 360, borderWidth: 1, borderColor: '#ecd9a8',
    borderTopWidth: 5, borderTopColor: theme.colors.demo, borderRadius: 18, backgroundColor: '#fffdf7',
    paddingHorizontal: 18, paddingTop: 14, paddingBottom: 8, shadowColor: theme.colors.ink,
    shadowOffset: { width: 0, height: 10 }, shadowRadius: 16, shadowOpacity: 0.2, elevation: 9 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: theme.colors.ink },
  body: { fontSize: 14, lineHeight: 20, color: theme.colors.ink },
  caption: { fontSize: 13, lineHeight: 18, color: theme.colors.muted },
  button: { minHeight: 44, borderWidth: 1, borderColor: '#d9bd77', borderRadius: 14,
    backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center', alignItems: 'center' },
  primary: { backgroundColor: theme.colors.demo, borderColor: theme.colors.demo },
  buttonText: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: theme.colors.ink, textAlign: 'center' },
  link: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: theme.colors.ink, textDecorationLine: 'underline' },
  footer: { borderTopWidth: 1, borderTopColor: '#f0e6cc', paddingTop: 4 },
  footerText: { flex: 1 },
  error: { color: theme.colors.error },
  muted: { color: theme.colors.muted },
  dim: { opacity: 0.5 },
  toggle: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  label: { paddingVertical: 3, paddingHorizontal: 10, borderRadius: 100, backgroundColor: theme.colors.demo,
    fontSize: 13, lineHeight: 18, fontWeight: '600', color: theme.colors.ink },
});
