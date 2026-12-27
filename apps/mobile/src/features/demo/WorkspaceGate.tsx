import { theme } from '@/ui/theme';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { clearDemoCycle, loadDemoCycle } from './demoCycle';
import { workspacesEnabled, openWorkspaceSession, privateEntryEnabled, leaveWorkspace, getWorkspaceRestartVersion, subscribeWorkspaceRestart } from './workspaceSession';

export function WorkspaceGate({ children }: { children: ReactNode }) {
  const restart = useSyncExternalStore(subscribeWorkspaceRestart, getWorkspaceRestartVersion, getWorkspaceRestartVersion);
  if (!workspacesEnabled()) return children;
  return <WorkspaceStartup key={restart}>{children}</WorkspaceStartup>;
}

function WorkspaceStartup({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    clearDemoCycle();
    openWorkspaceSession().then(async expired => {
      // Know this workspace's date before anything asks what is due today.
      await loadDemoCycle().catch(() => {});
      if (!active) return;
      setChanged(expired);
      setReady(true);
    }).catch(failure => {
      if (active) setError(failure instanceof Error ? failure.message : 'Could not open the demo.');
    });
    return () => { active = false; };
  }, [attempt]);

  if (ready) {
    return <>
      {changed ? <View style={styles.notice}>
        <Text accessibilityRole="alert">Your previous workspace is unavailable. A fresh workspace is ready.</Text>
        <Pressable accessibilityRole="button" onPress={() => setChanged(false)}>
          <Text style={styles.button}>Dismiss</Text>
        </Pressable>
      </View> : null}
      {children}
    </>;
  }
  return <View style={styles.loading}>
    {error ? <>
      <Text accessibilityRole="alert">{error}</Text>
      <Pressable accessibilityRole="button" onPress={() => { setError(''); setAttempt(value => value + 1); }}>
        <Text style={styles.button}>Try again</Text>
      </Pressable>
      {privateEntryEnabled() ? <Pressable accessibilityRole="button" onPress={() => void leaveWorkspace()}>
        <Text style={styles.button}>Back to welcome</Text>
      </Pressable> : null}
    </> : <>
      <ActivityIndicator />
      <Text accessibilityLiveRegion="polite">Opening your demo workspace…</Text>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  notice: { padding: 12, gap: 4, backgroundColor: theme.colors.soft },
  button: { ...theme.type.label, color: theme.colors.accent, paddingVertical: theme.spacing.compact },
});
