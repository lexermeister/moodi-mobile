import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MoodiWave } from '@/ui/MoodiWave';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { WorkspaceGate } from './WorkspaceGate';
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
  if (mode === 'guest') return <WorkspaceGate>{children}</WorkspaceGate>;

  return <ScrollView style={styles.page} contentContainerStyle={styles.layout} keyboardShouldPersistTaps="handled">
    <View style={styles.content}>
      <View style={styles.brand}>
        <View style={styles.mark}><MoodiWave color="#C9B7FF" width={32} /></View>
        <Text style={styles.wordmark}>moodi<Text style={styles.dot}>.</Text></Text>
      </View>
      {step === 'choose' ? <>
        <Text accessibilityRole="header" style={typography.title}>Welcome to Moodi</Text>
        <View style={styles.demo}>
          <Text style={typography.heading}>Explore a sample session</Text>
          <Text style={styles.copy}>Try a fictional transcript in a temporary workspace. No email or microphone needed.</Text>
          <Pressable accessibilityRole="button" onPress={() => { rememberDemo(); setMode('guest'); }}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
            <Text style={styles.action}>Try the demo</Text>
          </Pressable>
        </View>
        <View style={styles.private}>
          <Text style={typography.heading}>Have an invitation?</Text>
          <Text style={styles.copy}>Sign in with an email code to see your saved history on any device.</Text>
          <Button label="Sign in" secondary onPress={() => go('email')} />
        </View>
      </> : <>
        <Text accessibilityRole="header" style={typography.title}>{step === 'email' ? 'Private sign-in' : 'Check your email'}</Text>
        <Text style={styles.copy}>{step === 'email' ? 'Use the email address on your invitation. We’ll send a one-time code.'
          : 'If ' + email + ' has an invitation, a code will arrive shortly.'}</Text>
        <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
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
        <Button label="Back to welcome" secondary disabled={busy} onPress={() => { setEmail(''); go('choose'); }} />
      </>}
      <Text style={styles.warning}>For testing only. Please use fictional information in both workspaces.</Text>
    </View>
  </ScrollView>;
}

const label = { display: 'grid', gap: 8, font: '600 15px system-ui', color: theme.colors.ink };
const field = { width: '100%', boxSizing: 'border-box' as const, minHeight: 50, borderRadius: 12,
  padding: '10px 14px', border: '1px solid #A49BB7', font: '16px system-ui', color: theme.colors.ink };
const submitButton = { border: 0, minHeight: 50, backgroundColor: theme.colors.accent,
  color: 'white', borderRadius: 14, font: '700 16px system-ui', cursor: 'pointer' };
const styles = StyleSheet.create({
  page: { backgroundColor: theme.colors.background },
  layout: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, paddingVertical: 36 },
  content: { width: '100%', maxWidth: 420, gap: 18 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  mark: { width: 44, height: 44, borderRadius: 14, backgroundColor: theme.colors.panel, alignItems: 'center', justifyContent: 'center' },
  wordmark: { color: theme.colors.ink, fontSize: 29, fontWeight: '800', letterSpacing: -1.3 },
  dot: { color: theme.colors.accent },
  demo: { backgroundColor: theme.colors.soft, padding: 20, gap: 12, borderRadius: 20 },
  private: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.line,
    padding: 20, gap: 12, borderRadius: 20 },
  copy: { fontSize: 16, lineHeight: 23, color: '#514D5E' },
  primary: { backgroundColor: theme.colors.accent, minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  action: { color: 'white', fontSize: 16, fontWeight: '700' },
  warning: { color: theme.colors.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
