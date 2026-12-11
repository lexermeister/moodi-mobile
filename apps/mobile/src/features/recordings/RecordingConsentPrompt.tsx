import { useEffect, useId, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { theme } from '@/ui/theme';
import { isSessionStarting } from '../journey/upcomingSessionDateTime';
import { loadUpcomingSession } from '../journey/upcomingSessionStorage';
import { useSharedRecordingLibrary } from './RecordingLibraryProvider';
import { DemoTranscriptPicker } from './DemoTranscriptPicker';
import { canUseDemoTranscripts } from './demoTranscripts';
import { useRecordingAnnouncement } from './useRecordingAnnouncement';

const consentLabel = 'Everyone agrees to be recorded';
const consentError = 'Confirm that everyone agrees to be recorded.';

export function RecordingConsentPrompt({ onDismiss }: { onDismiss: () => void }) {
  const library = useSharedRecordingLibrary();
  const [openedAt] = useState(() => new Date());
  const [appointmentStarting, setAppointmentStarting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [demoExpanded, setDemoExpanded] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [webFocused, setWebFocused] = useState(false);
  const webCheckbox = useRef<HTMLInputElement>(null);
  const nativeCheckbox = useRef<ComponentRef<typeof Pressable>>(null);
  const errorId = useId();
  const web = Platform.OS === 'web';
  const showDemo = canUseDemoTranscripts(Platform.OS, process.env.EXPO_PUBLIC_DEMO_TRANSCRIPTS,
    process.env.EXPO_PUBLIC_API_URL, typeof window === 'undefined' ? undefined : window.location.hostname);
  const micDenied = confirmed && attempted && library.microphoneDenied;
  const needsSettings = !web && !library.permission.canAskAgain;
  const denialGuidance = web ? 'Allow it in your browser settings, then try again.'
    : needsSettings ? 'Allow it in your device settings, then return to Moodi.'
      : 'Try again and allow access when your device asks.';
  const busyMessage = library.isStarting ? 'I’m getting your microphone ready…' : 'I’m saving your recording…';
  useRecordingAnnouncement(library.isBusy ? busyMessage : micDenied ? `Microphone access is off. ${denialGuidance}` : null);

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
      setAttempted(true);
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

  if (library.isPreparingDemo) {
    return <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
      Opening the demo session…
    </Text>;
  }

  if (library.isBusy) {
    return <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
      {busyMessage}
    </Text>;
  }

  if (micDenied) {
    const label = needsSettings ? 'Open Settings' : 'Try again';
    return <>
      <View style={styles.message} accessibilityRole={web ? 'alert' : undefined} aria-live={web ? undefined : 'polite'}>
        <Text accessibilityRole="header" style={styles.title}>Microphone access is off.</Text>
        <Text style={styles.copy}>{denialGuidance}</Text>
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={onDismiss}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
          <Text style={styles.secondaryText}>Not now</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={needsSettings ? () => void library.openSettings() : start}
          style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}>
          <Text style={styles.startText}>{label}</Text>
        </Pressable>
      </View>
    </>;
  }

  const demoPicker = showDemo ? <DemoTranscriptPicker expanded={demoExpanded} busy={library.isLoading}
    onToggle={() => setDemoExpanded(expanded => !expanded)}
    onSelect={testCase => void library.startDemoTranscript(testCase)} /> : null;
  if (showDemo && demoExpanded) return demoPicker;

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
        <Pressable accessibilityRole="button" accessibilityLabel="Start recording" onPress={start}
          style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}>
          <Text style={styles.startText}>Start recording</Text>
          <SymbolView name={{ ios: 'mic', android: 'mic', web: 'mic' }} size={18} tintColor="#282038" />
        </Pressable>
      </View>
    </View>
    {demoPicker}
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
  pressed: { opacity: 0.72 },
});
