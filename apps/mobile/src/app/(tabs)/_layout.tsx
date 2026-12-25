import { SymbolView } from 'expo-symbols';
import { Tabs, usePathname } from 'expo-router';
import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { DockClearance } from '@/ui/components';
import { useMoodiDockMotion } from '@/features/shell/useMoodiDockMotion';
import { useMoodiPanel } from '@/features/shell/MoodiPanel';
import { MoodiSheet } from '@/features/shell/MoodiSheet';
import { MoodiHeader } from '@/features/shell/MoodiHeader';
import { InAppReminderProvider } from '@/features/reminders/InAppReminderProvider';
import { InAppReminderBanner } from '@/features/reminders/InAppReminderBanner';
import { theme } from '@/ui/theme';

export default function TabLayout() {
  const pathname = usePathname();
  const { open } = useMoodiPanel();
  const motion = useMoodiDockMotion(open);
  const { dock, insets, present } = motion;
  const content = useRef<ComponentRef<typeof View>>(null);
  const [headerHeight, setHeaderHeight] = useState<number>();
  useLayoutEffect(() => {
    // Prevent Tab and screen readers reaching controls behind the open sheet.
    if (Platform.OS === 'web' && content.current) (content.current as unknown as HTMLElement).inert = present;
  }, [present]);
  return <InAppReminderProvider><View style={styles.root}>
    <View ref={content} style={styles.content} pointerEvents={present ? 'none' : 'auto'}
      accessibilityElementsHidden={present} importantForAccessibility={present ? 'no-hide-descendants' : 'auto'}>
      <DockClearance.Provider value={dock.clearance}>
        <View onLayout={event => setHeaderHeight(event.nativeEvent.layout.height)}
          style={{ paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}><MoodiHeader /></View>
        <Tabs screenOptions={{ headerShown: false,
          tabBarActiveTintColor: theme.colors.accent, tabBarInactiveTintColor: theme.colors.muted,
          tabBarAllowFontScaling: true, tabBarLabelPosition: 'below-icon',
          tabBarActiveBackgroundColor: theme.colors.selected,
          tabBarStyle: [styles.dock, { height: dock.height, paddingHorizontal: dock.padding, paddingTop: dock.padding, paddingBottom: dock.padding,
            bottom: dock.bottom, transform: [{ translateY: motion.barY }], marginLeft: dock.inset + insets.left,
            marginRight: dock.trailing + insets.right }],
          tabBarItemStyle: styles.tab, tabBarLabelStyle: styles.label }}>
          <Tabs.Screen name="journey" options={{ title: 'Journey', tabBarIcon: ({ color }) => <Image source={require('../../../assets/images/tabIcons/journey.png')} style={[styles.icon, { tintColor: color }]} /> }} />
          <Tabs.Screen name="moodi" options={{ title: 'Moodi', tabBarIcon: ({ color }) => <Image source={require('../../../assets/images/tabIcons/moodi.png')} style={[styles.icon, { tintColor: color }]} /> }} />
          <Tabs.Screen name="me" options={{ title: 'Me', tabBarIcon: ({ color }) =>
            <SymbolView name={{ ios: 'person', android: 'person_outline', web: 'person_outline' }} size={23} tintColor={color} /> }} />
          <Tabs.Screen name="sessions" options={{ href: null }} />
          <Tabs.Screen name="actions" options={{ href: null }} />
        </Tabs>
      </DockClearance.Provider>
      {pathname !== '/me' && headerHeight !== undefined ? <InAppReminderBanner top={headerHeight + theme.spacing.small} /> : null}
    </View>
    <MoodiSheet motion={motion} />
  </View></InAppReminderProvider>;
}
const styles = StyleSheet.create({
  // The hidden dock waits below the frame. On web `hidden` content can still be scrolled into view by
  // assistive tech or find-in-page, which shifted the whole app and exposed the dock. `clip` cannot scroll.
  root: { flex: 1, overflow: Platform.select({ web: 'clip' as 'hidden', default: 'hidden' }), backgroundColor: theme.colors.background },
  content: { flex: 1 },
  dock: { position: 'absolute', backgroundColor: theme.colors.surface, borderWidth: 1, borderTopWidth: 1,
    borderColor: theme.colors.line, borderTopColor: theme.colors.line, borderRadius: theme.radius.pill,
    shadowColor: theme.colors.ink, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.09, shadowRadius: 10, elevation: 5 },
  tab: { borderRadius: theme.radius.pill, overflow: 'hidden' },
  label: { ...theme.type.caption, fontWeight: '600' },
  icon: { width: 21, height: 21 },
});
