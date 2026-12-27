import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { Alert } from '@/ui/alert';
import { finishWorkspaceReset, setStartingOver, workspacesEnabled } from '../demo/workspaceSession';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel } from './MoodiPanel';
import { uncoverApp } from '../demo/demoPanel';

/** Where the header offers Restart demo: everywhere but a released app without a demo workspace. */
export function canRestartDemo() {
  return __DEV__ || Platform.OS === 'web' || workspacesEnabled();
}

/** Asks first, then clears this demo workspace and nothing else. */
export function useDemoReset() {
  const library = useSharedRecordingLibrary();
  const router = useRouter();
  const { moodSession, checkInOpen, resetPanel } = useMoodiPanel();
  const [busy, setBusy] = useState(false);

  async function restart() {
    setBusy(true);
    setStartingOver(true);
    try {
      await library.restartDemo();
      if (workspacesEnabled()) {
        if (Platform.OS !== 'web') {
          resetPanel();
          uncoverApp();
          if (router.canDismiss()) router.dismissAll();
          router.navigate('/moodi');
        }
        finishWorkspaceReset();
        return;
      }
      resetPanel();
      router.navigate('/moodi');
      Alert.alert('Demo restarted', 'Sessions, actions, mood entries, and recordings have been cleared.');
    } catch (error) {
      setStartingOver(false);
      Alert.alert('Could not restart demo', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function confirmReset() {
    if (moodSession && checkInOpen) {
      Alert.alert('Finish your mood check-in first', 'Save and close it before restarting the demo.');
      return;
    }
    Alert.alert(
      'Restart demo?',
      workspacesEnabled() ? 'Start fresh and clear the sessions, actions, and mood entries in this workspace?'
        : 'Permanently delete all sessions, actions, mood entries, and recordings from the demo backend and this device?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Restart demo', style: 'destructive', onPress: () => void restart() },
      ],
    );
  }

  return { confirmReset, resetting: busy || library.isRestartingDemo };
}
