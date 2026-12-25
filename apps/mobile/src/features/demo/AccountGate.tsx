import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MoodiWave } from '@/ui/MoodiWave';
import { Button, typography } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { WorkspaceGate } from './WorkspaceGate';
import { privateEntryEnabled, subscribeWorkspaceClosing } from './workspaceSession.native';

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

  useEffect(() => subscribeWorkspaceClosing(() => { setMode('closing'); setEmail(''); setCode(''); }), []);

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
  if (mode === 'guest') return <WorkspaceGate>{children}</WorkspaceGate>;
  return <ScrollView style={styles.page} contentContainerStyle={styles.layout} keyboardShouldPersistTaps="handled">
    <View style={styles.content}>
      <View style={styles.brand}><View style={styles.mark}><MoodiWave color="#C9B7FF" width={32} /></View>
        <Text style={styles.wordmark}>moodi<Text style={styles.dot}>.</Text></Text></View>
      {step === 'choose' ? <>
        <Text accessibilityRole="header" style={typography.title}>Welcome to Moodi</Text>
        <View style={styles.demo}><Text style={typography.heading}>Explore a sample session</Text>
          <Text style={typography.body}>Try a fictional transcript in a temporary workspace. No email or microphone needed.</Text>
          <Button label="Try the demo" onPress={() => setMode('guest')} /></View>
        <View style={styles.private}><Text style={typography.heading}>Have an invitation?</Text>
          <Text style={typography.body}>Sign in with an email code to see your saved history on any device.</Text>
          <Button label="Sign in" secondary onPress={() => go('email')} /></View>
      </> : <>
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
      </>}
      <Text style={styles.warning}>For testing only. Please use fictional information in both workspaces.</Text>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { backgroundColor: theme.colors.background },
  layout: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, paddingVertical: 36 },
  content: { width: '100%', maxWidth: 420, gap: theme.spacing.large },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  mark: { width: 44, height: 44, borderRadius: 14, backgroundColor: theme.colors.panel, alignItems: 'center', justifyContent: 'center' },
  wordmark: { color: theme.colors.ink, ...theme.type.detail }, dot: { color: theme.colors.accent },
  demo: { backgroundColor: theme.colors.soft, padding: theme.spacing.medium, gap: theme.spacing.compact, borderRadius: theme.radius.card },
  private: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.line, padding: theme.spacing.medium, gap: theme.spacing.compact, borderRadius: theme.radius.card },
  formField: { gap: theme.spacing.small },
  warning: { ...typography.caption, textAlign: 'center' },
});
