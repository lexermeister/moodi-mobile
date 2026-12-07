import { useEffect, useId, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { theme } from '@/ui/theme';
import { isSessionStarting } from '../journey/upcomingSessionDateTime';
import { loadUpcomingSession } from '../journey/upcomingSessionStorage';
import { useSharedRecordingLibrary } from './RecordingLibraryProvider';

const consentLabel = 'Everyone agrees to be recorded';
const consentError = 'Confirm that everyone agrees to be recorded.';

export function RecordingConsentPrompt({ onDismiss }: { onDismiss: () => void }) {
  const library = useSharedRecordingLibrary();
  const [openedAt] = useState(() => new Date());
  const [appointmentStarting, setAppointmentStarting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [webFocused, setWebFocused] = useState(false);
  const webCheckbox = useRef<HTMLInputElement>(null);
  const nativeCheckbox = useRef<ComponentRef<typeof Pressable>>(null);
  const errorId = useId();

  useEffect(() => {
    let mounted = true;
    void loadUpcomingSession().then(schedule => {
      if (mounted) setAppointmentStarting(isSessionStarting(schedule, openedAt));
    }).catch(() => {});
    return () => { mounted = false; };
  }, [openedAt]);

  function confirm(value: boolean) {
    setConfirmed(value);
    setInvalid(false);
  }

  function start() {
    if (confirmed) {
      void library.startRecording(confirmed);
      return;
    }
    setInvalid(true);
    if (Platform.OS === 'web') {
      webCheckbox.current?.focus();
    } else {
      if (nativeCheckbox.current) AccessibilityInfo.sendAccessibilityEvent(nativeCheckbox.current, 'focus');
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(consentError);
    }
  }

  if (library.isBusy) {
    return <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
      {library.isStarting ? 'I’m getting your microphone ready…' : 'I’m saving your recording…'}
    </Text>;
  }

  const micDenied = library.microphoneDenied;
  const startLabel = micDenied ? 'Try again' : 'Start recording';
  const web = Platform.OS === 'web';
  const checkboxStyle = [
    styles.checkbox, (invalid || webFocused) && styles.checkboxFocused, invalid && styles.checkboxInvalid,
  ];
  const checkboxContent = <>
    <View style={[styles.mark, confirmed && styles.markChecked]}>
      {confirmed ? <Text style={styles.check}>✓</Text> : null}
    </View>
    <Text style={styles.consentText}>{consentLabel}</Text>
  </>;

  return <>
    <View style={styles.message}>
      <Text accessibilityRole="header" style={styles.title}>
        {appointmentStarting ? 'Your session is starting. Would you like me to help you record it?' : 'Ready to record?'}
      </Text>
      <Text style={styles.copy}>Please ask your therapist and anyone else taking part for permission before you record.</Text>
    </View>
    {micDenied ? <View style={styles.message}>
      <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.copy}>
        {web
          ? 'I couldn’t access your microphone. Allow it in your browser’s site settings, then try again.'
          : library.permission.canAskAgain
            ? 'I couldn’t access your microphone. Try again and allow access when your device asks.'
            : 'I couldn’t access your microphone. Allow it in your device settings, then try again.'}
      </Text>
      {!web && !library.permission.canAskAgain ? <Pressable accessibilityRole="button"
        onPress={() => void library.openSettings()} style={[styles.secondaryButton, styles.settings]}>
        <Text style={styles.secondaryText}>Open Settings</Text>
      </Pressable> : null}
    </View> : null}
    <View style={styles.response}>
      {web ? <View style={checkboxStyle}>
        {checkboxContent}
        <input type="checkbox" ref={webCheckbox} checked={confirmed} aria-label={consentLabel}
          aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined}
          onChange={event => confirm(event.currentTarget.checked)} onFocus={() => setWebFocused(true)}
          onBlur={() => setWebFocused(false)} style={webCheckboxStyle} />
      </View> : <Pressable ref={nativeCheckbox} accessibilityRole="checkbox" accessibilityLabel={consentLabel}
        accessibilityState={{ checked: confirmed }} accessibilityHint={invalid ? consentError : undefined}
        onPress={() => confirm(!confirmed)} style={checkboxStyle}>
        {checkboxContent}
      </Pressable>}
      {invalid ? <Text nativeID={errorId} accessibilityLiveRegion="assertive" style={styles.error}>{consentError}</Text> : null}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={onDismiss}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
          <Text style={styles.secondaryText}>Not now</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={startLabel} onPress={start}
          style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}>
          <Text style={styles.startText}>{startLabel}</Text>
          <SymbolView name={{ ios: 'mic', android: 'mic', web: 'mic' }} size={18} tintColor="#282038" />
        </Pressable>
      </View>
    </View>
  </>;
}

const webCheckboxStyle = {
  position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer',
} as const;

const styles = StyleSheet.create({
  message: { alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: '#2C2835', borderRadius: 13, padding: 12, gap: 4 },
  title: { color: theme.colors.panelText, fontSize: 23, fontWeight: '700', letterSpacing: -0.45 },
  copy: { color: theme.colors.panelMuted, fontSize: 15, lineHeight: 22 },
  response: { alignSelf: 'flex-end', maxWidth: '100%', gap: 6 },
  checkbox: {
    flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 48, paddingHorizontal: 11, paddingVertical: 8,
    backgroundColor: '#3A324E', borderRadius: 12, borderWidth: 1, borderColor: 'transparent',
  },
  checkboxFocused: { borderColor: '#C6B4FF' },
  checkboxInvalid: { borderColor: '#FFACBA' },
  mark: {
    width: 19, height: 19, borderWidth: 1, borderColor: '#A59DAE', borderRadius: 3,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#282432',
  },
  markChecked: { borderColor: '#C6B4FF', backgroundColor: '#C6B4FF' },
  check: { color: '#282038', fontSize: 14, fontWeight: '700', lineHeight: 16 },
  consentText: { color: theme.colors.panelText, flexShrink: 1, fontSize: 15 },
  error: { color: '#FFACBA', fontSize: 14 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  secondaryButton: {
    minHeight: 46, justifyContent: 'center', paddingHorizontal: 12,
    borderRadius: 12, borderWidth: 1, borderColor: '#51495E',
  },
  secondaryText: { color: theme.colors.panelText, fontSize: 15, fontWeight: '700' },
  startButton: {
    minHeight: 46, backgroundColor: '#C6B4FF', borderRadius: 12, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
  },
  startText: { color: '#282038', fontSize: 15, fontWeight: '700' },
  settings: { alignSelf: 'flex-start', marginTop: 4 },
  pressed: { opacity: 0.72 },
});
