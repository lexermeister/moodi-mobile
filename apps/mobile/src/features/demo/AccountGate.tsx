import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { MoodiBrand, TESTING_NOTICE, WelcomeScreen } from './WelcomeScreen';
import { prepareWorkspaceEntry, WorkspaceGate } from './WorkspaceGate';
import { clearDemoCycle } from './demoCycle';
import { uncoverApp } from './demoPanel';
import { continuingDemo, getWorkspaceRestartVersion, privateEntryEnabled, subscribeGuestExited, subscribeWorkspaceClosing } from './workspaceSession.native';

export function AccountGate({ children }: { children: ReactNode }) {
  if (!privateEntryEnabled()) return <WorkspaceGate>{children}</WorkspaceGate>;
  return <NativeEntry>{children}</NativeEntry>;
}

function NativeEntry({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'entry' | 'guest' | 'private' | 'closing'>('entry');
  const [step, setStep] = useState<'choose' | 'email' | 'code'>('choose');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [prepared, setPrepared] = useState<Awaited<ReturnType<typeof prepareWorkspaceEntry>>>();
  const demoOpening = useRef(false);

  async function enterDemo() {
    if (busy || demoOpening.current) return;
    demoOpening.current = true;
    setError('');
    setBusy(true);
    try {
      const next = await prepareWorkspaceEntry();
      if (!continuingDemo() || next.version !== getWorkspaceRestartVersion()) return;
      setPrepared(next);
      setMode('guest');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not open the demo. Please try again.');
    } finally {
      demoOpening.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    const closing = subscribeWorkspaceClosing(() => { setMode('closing'); setEmail(''); setCode(''); });
    const exited = subscribeGuestExited(() => {
      clearDemoCycle();
      uncoverApp();
      setPrepared(undefined);
      setEmail(''); setCode(''); setError('');
      setBusy(false); setStep('choose'); setMode('entry');
    });
    return () => { closing(); exited(); };
  }, []);

  function go(next: typeof step) { setError(''); setCode(''); setStep(next); }
  async function submit() {
    if (busy) return;
    if (step === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); return; }
    if (step === 'code' && !/^\d{6,10}$/.test(code.trim())) { setError('Enter your email code.'); return; }
    setBusy(true); setError('');
    try {
      const auth = await import('./privateAuth.native');
      if (step === 'email') { await auth.sendCode(email.trim()); go('code'); }
      else { await auth.verifyCode(email.trim(), code.trim()); setEmail(''); setCode(''); setMode('private'); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Sign-in is unavailable. Please try again.'); }
    finally { setBusy(false); }
  }

  if (mode === 'closing') return <View style={styles.layout}><Text style={typography.body}>Closing this workspace…</Text></View>;
  if (mode === 'private') return children;
  if (mode === 'guest') return <WorkspaceGate prepared={prepared}>{children}</WorkspaceGate>;
  if (step === 'choose') return <WelcomeScreen onDemo={() => void enterDemo()} onSignIn={() => go('email')} busy={busy} error={error} />;
  return <ScrollView style={styles.page} contentContainerStyle={styles.layout} keyboardShouldPersistTaps="handled">
    <View style={styles.content}>
      <View style={styles.brand}><MoodiBrand /></View>
      <Text accessibilityRole="header" style={typography.title}>{step === 'email' ? 'Private sign-in' : 'Check your email'}</Text>
      <Text style={typography.body}>{step === 'email' ? 'Use the email address on your invitation. We’ll send a one-time code.' : 'If ' + email + ' has an invitation, a code will arrive shortly.'}</Text>
      <View style={styles.formField}>
        <Text style={fieldStyles.label}>{step === 'email' ? 'Email address' : 'Email code'}</Text>
        {step === 'email' ? <TextInput accessibilityLabel="Email address" value={email} onChangeText={setEmail}
          autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address"
          editable={!busy} style={fieldStyles.control} /> :
          <TextInput accessibilityLabel="Email code" value={code} onChangeText={setCode} autoComplete="one-time-code"
            keyboardType="number-pad" editable={!busy} style={fieldStyles.control} />}
      </View>
      {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
      <Button label={busy ? 'Please wait…' : step === 'email' ? 'Send code' : 'Verify code'} disabled={busy} onPress={() => void submit()} />
      {step === 'code' ? <Button secondary disabled={busy} label="Request a new code" onPress={() => go('email')} /> : null}
      <Button label="Back to welcome" variant="tertiary" disabled={busy} onPress={() => { setEmail(''); go('choose'); }} />
      <Text style={styles.warning}>{TESTING_NOTICE}</Text>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { backgroundColor: theme.colors.background },
  layout: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, paddingVertical: 36 },
  content: { width: '100%', maxWidth: 420, gap: theme.spacing.large },
  brand: { marginBottom: 6 },
  formField: { gap: theme.spacing.small },
  warning: { ...typography.caption, textAlign: 'center' },
});
