import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export function useRecordingAnnouncement(message: string | null) {
  const focused = useIsFocused();
  useEffect(() => {
    if (Platform.OS === 'ios' && focused && message) {
      AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: false });
    }
  }, [focused, message]);
}
