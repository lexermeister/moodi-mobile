import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { webFieldControl, webFieldLabel } from '@/ui/webFields';
import { theme } from '@/ui/theme';
import { MoodiBrand, TESTING_NOTICE, WelcomeScreen } from './WelcomeScreen';
import { prepareWorkspaceEntry, WorkspaceGate } from './WorkspaceGate';
import { continuingDemo, privateEntryEnabled, rememberDemo } from './workspaceSession';

export function AccountGate({ children }: { children: ReactNode }) {
  if (!privateEntryEnabled()) return <WorkspaceGate>{children}</WorkspaceGate>;
  return <Entry>{children}</Entry>;
}

function Entry({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'entry' | 'guest' | 'private'>(() => continuingDemo() ? 'guest' : 'entry');
  const [step, setStep] = useState<'choose' | 'email' | 'code'>('choose');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [prepared, setPrepared] = useState<Awaited<ReturnType<typeof prepareWorkspaceEntry>>>();
  const demoOpening = useRef(false);

  async function enterDemo() {
    if (busy || demoOpening.current) return;
    demoOpening.current = true;
    setError('');
    setBusy(true);
    try {
      const next = await prepareWorkspaceEntry();
      rememberDemo();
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
    if (mode !== 'private') return;
    // A back/forward cache restore must never bring a signed-in screen back.
    function hide() { document.body.style.visibility = 'hidden'; }
    function restore(event: PageTransitionEvent) { if (event.persisted) window.location.reload(); }
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, [mode]);

  function go(next: typeof step) {
    setError('');
    setCode('');
    setStep(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      // Guests never load the Auth client or wait on its network.
      const auth = await import('./privateAuth.web');
      if (step === 'email') {
        await auth.sendCode(email.trim());
        go('code');
      } else {
        await auth.verifyCode(email.trim(), code.trim());
        setEmail('');
        setCode('');
        setMode('private');
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Sign-in is unavailable. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (mode === 'private') return children;
  if (mode === 'guest') return <WorkspaceGate prepared={prepared}>{children}</WorkspaceGate>;

  if (step === 'choose') return <WelcomeScreen onDemo={() => void enterDemo()} onSignIn={() => go('email')} busy={busy} error={error} />;

  return <ScrollView style={styles.page} contentContainerStyle={styles.layout} keyboardShouldPersistTaps="handled">
    <View style={styles.content}>
      <View style={styles.brand}><MoodiBrand /></View>
      <Text accessibilityRole="header" style={typography.title}>{step === 'email' ? 'Private sign-in' : 'Check your email'}</Text>
      <Text style={styles.copy}>{step === 'email' ? 'Use the email address on your invitation. We’ll send a one-time code.'
        : 'If ' + email + ' has an invitation, a code will arrive shortly.'}</Text>
      <form onSubmit={submit} style={{ display: 'grid', gap: theme.spacing.compact }}>
        {step === 'email' ? <label style={label}>Email address
          <input autoFocus type="email" autoComplete="email" required value={email}
            onChange={event => setEmail(event.target.value)} disabled={busy} style={field} />
        </label> : <label style={label}>Email code
          <input autoFocus inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}"
            value={code} onChange={event => setCode(event.target.value.trim())} disabled={busy} style={field} />
        </label>}
        {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
        <button type="submit" disabled={busy} style={submitButton}>
          {busy ? 'Please wait…' : step === 'email' ? 'Send code' : 'Verify code'}
        </button>
      </form>
      {step === 'code' ? <Button secondary disabled={busy} label="Request a new code" onPress={() => go('email')} /> : null}
      <Button label="Back to welcome" variant="tertiary" disabled={busy} onPress={() => { setEmail(''); go('choose'); }} />
      <Text style={styles.warning}>{TESTING_NOTICE}</Text>
    </View>
  </ScrollView>;
}

const label = { ...webFieldLabel, display: 'grid', gap: theme.spacing.small };
const field = { ...webFieldControl, width: '100%' };
const submitButton = {
  ...webFieldLabel, minHeight: theme.control.button, backgroundColor: theme.colors.lavender,
  border: 0, borderRadius: theme.radius.button, padding: theme.spacing.compact, cursor: 'pointer',
};
const styles = StyleSheet.create({
  page: { backgroundColor: theme.colors.background },
  layout: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, paddingVertical: 36 },
  content: { width: '100%', maxWidth: 420, gap: theme.spacing.large },
  brand: { marginBottom: 6 },
  copy: typography.body,
  warning: { ...typography.caption, textAlign: 'center' },
});
