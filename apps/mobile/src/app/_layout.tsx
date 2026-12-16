import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import { RecordingLibraryProvider } from '@/features/recordings/RecordingLibraryProvider';
import { MoodiPanelProvider } from '@/features/shell/MoodiPanel';
import { WorkspaceGate } from '@/features/demo/WorkspaceGate';
import { ReminderReplay } from '@/features/demo/ReminderReplay';
import { AppFrame } from '@/ui/AppFrame';

export default function RootLayout() {
  const pathname = usePathname();
  if (Platform.OS === 'web' && process.env.EXPO_PUBLIC_REMINDER_DEMO === '1') {
    return <AppFrame><StatusBar style="dark" /><ReminderReplay /></AppFrame>;
  }
  if (pathname === '/demo/reminders') {
    return <AppFrame><StatusBar style="dark" /><Stack screenOptions={{ headerShown: false }} /></AppFrame>;
  }
  return (
    <AppFrame><WorkspaceGate><RecordingLibraryProvider><MoodiPanelProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="actions/[actionId]" />
      </Stack>
    </MoodiPanelProvider></RecordingLibraryProvider></WorkspaceGate></AppFrame>
  );
}
