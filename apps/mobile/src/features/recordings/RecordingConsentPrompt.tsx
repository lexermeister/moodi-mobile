import { useEffect, useId, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { isSessionStarting } from '../journey/upcomingSessionDateTime';
import { loadUpcomingSession } from '../journey/sharedUpcomingSessionStorage';
import { useSharedRecordingLibrary } from './RecordingLibraryProvider';
import { DemoTranscriptPicker } from './DemoTranscriptPicker';
import { useRecordingAnnouncement } from './useRecordingAnnouncement';
import { appNow } from '../demo/appClock';
import { useDemoCycle } from '../demo/demoCycle';
import { useDemoReset } from '../shell/useDemoReset';

const consentLabel = 'Everyone agrees to be recorded';
const consentError = 'Confirm that everyone agrees to be recorded.';

export function RecordingConsentPrompt({ onDismiss, startWithSample = false }: { onDismiss?: () => void; startWithSample?: boolean }) {
  const library = useSharedRecordingLibrary();
  const onDemoTime = Boolean(useDemoCycle()?.offset_seconds);
  const [openedAt] = useState(appNow);
  const [appointmentStarting, setAppointmentStarting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [demoExpanded, setDemoExpanded] = useState(startWithSample);
  const [invalid, setInvalid] = useState(false);
  const [webFocused, setWebFocused] = useState(false);
  const webCheckbox = useRef<HTMLInputElement>(null);
  const nativeCheckbox = useRef<ComponentRef<typeof Pressable>>(null);
  const errorId = useId();
  const web = Platform.OS === 'web';
  const showDemo = library.demoTranscriptsEnabled;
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
        {onDismiss ? <Button agent variant="tertiary" label="Not now" onPress={onDismiss} /> : null}
        <Button agent label={label} onPress={needsSettings ? () => void library.openSettings() : start} />
      </View>
    </>;
  }

  const demoPicker = showDemo ? <DemoTranscriptPicker expanded={demoExpanded} busy={library.isLoading}
    onToggle={() => { if (startWithSample && onDismiss) onDismiss(); else setDemoExpanded(expanded => !expanded); }}
    onSelect={testCase => void library.startDemoTranscript(testCase)} /> : null;
  if (showDemo && demoExpanded) return demoPicker;

  if (onDemoTime) return <>
    <DemoTimeNotice onDismiss={onDismiss} />
    {demoPicker}
  </>;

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
        {onDismiss ? <Button agent variant="tertiary" label="Not now" onPress={onDismiss} /> : null}
        <View style={styles.primary}>
          <Button agent label="Start recording" onPress={start}
            icon={<SymbolView name={{ ios: 'mic', android: 'mic', web: 'mic' }} size={18} tintColor={theme.colors.panelInk} />} />
        </View>
      </View>
    </View>
    {demoPicker}
  </>;
}

/** A real session needs its real date, so it can't be recorded in a workspace whose time was moved. */
function DemoTimeNotice({ onDismiss }: { onDismiss?: () => void }) {
  const { confirmReset, resetting } = useDemoReset();
  return <>
    <View style={styles.message}>
      <Text accessibilityRole="header" style={styles.title}>Start over to record your own session</Text>
      <Text style={styles.copy}>This workspace is on demo time, so a real session would get the wrong date. Starting over opens a new one on today’s date.</Text>
    </View>
    <View style={styles.actions}>
      {onDismiss ? <Button agent variant="tertiary" label="Not now" onPress={onDismiss} /> : null}
      <View style={styles.primary}>
        <Button agent label={resetting ? 'Starting over…' : 'Start over'} disabled={resetting} onPress={confirmReset} />
      </View>
    </View>
  </>;
}

const webCheckboxStyle = {
  position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer',
} as const;

const styles = StyleSheet.create({
  message: { gap: theme.spacing.tiny },
  title: { ...theme.type.detail, color: theme.colors.panelText },
  copy: { ...theme.type.body, color: theme.colors.panelMuted },
  response: { gap: theme.spacing.compact },
  checkbox: {
    flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 48, paddingHorizontal: 11, paddingVertical: 8,
    backgroundColor: theme.colors.panelSelected, borderRadius: 12, borderWidth: 1, borderColor: 'transparent',
  },
  checkboxFocused: { borderColor: theme.colors.panelAccent },
  checkboxInvalid: { borderColor: theme.colors.panelError },
  mark: {
    width: 19, height: 19, borderWidth: 1, borderColor: '#A59DAE', borderRadius: 3,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#282432',
  },
  markChecked: { borderColor: theme.colors.panelAccent, backgroundColor: theme.colors.panelAccent },
  check: { color: '#282038', fontSize: 14, fontWeight: '700', lineHeight: 16 },
  consentText: { color: theme.colors.panelText, flexShrink: 1, ...theme.type.label },
  error: { color: theme.colors.panelError, fontSize: 14 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap',
    gap: theme.spacing.small },
  primary: { flexGrow: 1, flexBasis: 164 },
});
