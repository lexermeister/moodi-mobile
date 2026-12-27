import { theme } from '@/ui/theme';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { clearDemoCycle, loadDemoCycle } from './demoCycle';
import { workspacesEnabled, openWorkspaceSession, privateEntryEnabled, leaveWorkspace, getWorkspaceRestartVersion, subscribeWorkspaceRestart, consumeFreshGuest } from './workspaceSession';

type PreparedWorkspace = { changed: boolean; version: number };

/** Stay on the welcome screen until the verified guest is ready. A fresh native demo can
 * paint Home on real time while its optional controls load; a resumed browser must read its clock first. */
export async function prepareWorkspaceEntry(): Promise<PreparedWorkspace> {
  const version = getWorkspaceRestartVersion();
  clearDemoCycle();
  const changed = await openWorkspaceSession();
  const fresh = consumeFreshGuest();
  const clock = loadDemoCycle().catch(() => {});
  if (!fresh) await clock;
  return { changed, version };
}

export function WorkspaceGate({ children, prepared }: { children: ReactNode; prepared?: PreparedWorkspace }) {
  const restart = useSyncExternalStore(subscribeWorkspaceRestart, getWorkspaceRestartVersion, getWorkspaceRestartVersion);
  if (!workspacesEnabled()) return children;
  return <WorkspaceStartup key={restart} prepared={prepared?.version === restart ? prepared : undefined}>{children}</WorkspaceStartup>;
}

function WorkspaceStartup({ children, prepared }: { children: ReactNode; prepared?: PreparedWorkspace }) {
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(Boolean(prepared));
  const [changed, setChanged] = useState(prepared?.changed ?? false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (prepared) return;
    let active = true;
    prepareWorkspaceEntry().then(result => {
      if (!active) return;
      setChanged(result.changed);
      setReady(true);
    }).catch(failure => {
      if (active) setError(failure instanceof Error ? failure.message : 'Could not open the demo.');
    });
    return () => { active = false; };
  }, [attempt, prepared]);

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
