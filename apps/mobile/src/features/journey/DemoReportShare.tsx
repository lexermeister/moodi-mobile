import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { createDemoReportLink, loadDemoReportState, revokeDemoReportLink, type DemoReport, type DemoReportLink } from './demoReportApi';
import { ReportShareSheet } from './ReportShareSheet';

/** Shares the report above, as it is shown there. The server checks that all of it comes from the demo's own sessions. */
export function DemoReportShare({ report }: { report: DemoReport }) {
  const { recording_id, session_started_at, brief_id, expected_revision } = report;
  const [access, setAccess] = useState<'checking' | 'ready' | 'blocked' | 'unknown'>('checking');
  const [checks, setChecks] = useState(0);
  const [link, setLink] = useState<DemoReportLink | null>(null);
  const [url, setUrl] = useState<string>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const working = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void loadDemoReportState({ recording_id, session_started_at, brief_id, expected_revision }, controller.signal).then(state => {
      if (controller.signal.aborted) return;
      setLink(state.link);
      setAccess(state.shareable ? 'ready' : 'blocked');
    }).catch(() => {
      // Once it was allowed, the open sheet stays and shows what went wrong there.
      if (!controller.signal.aborted) setAccess(current => current === 'ready' ? current : 'unknown');
    });
    return () => controller.abort();
  }, [recording_id, session_started_at, brief_id, expected_revision, checks]);

  async function run(change: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await change();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the report link.');
      setChecks(count => count + 1);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function revoke() {
    if (link) await revokeDemoReportLink(link.link_id);
    setLink(null);
    setUrl(undefined);
  }

  if (access === 'blocked' || access === 'unknown') return <View style={styles.share}>
    <Text style={typography.secondary}>{access === 'blocked'
      ? 'Moodi can only share a report made entirely from the demo session.'
      : 'Moodi couldn’t check whether this report can be shared.'}</Text>
    {access === 'unknown' ? <Button secondary label="Try again" onPress={() => setChecks(count => count + 1)} /> : null}
    {link ? <Button variant="tertiary" label={busy ? 'Updating link…' : 'Revoke the earlier report link'} disabled={busy} onPress={() => void run(revoke)} /> : null}
    {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
  </View>;

  return <View style={styles.share}>
    <Button label="Share with therapist" disabled={access === 'checking'} onPress={() => setOpen(true)} />
    {open ? <ReportShareSheet link={link && { ...link, active: true, outdated: !link.current }} url={url} busy={busy} error={error}
      intro="Anyone with the link can view this demo report for up to 24 hours."
      onClose={() => { setError(undefined); setOpen(false); }}
      onCreate={() => void run(async () => {
        const created = await createDemoReportLink(report);
        setLink(created.link);
        setUrl(created.url);
      })}
      onRevoke={() => void run(revoke)} /> : null}
  </View>;
}

const styles = StyleSheet.create({ share: { gap: theme.spacing.small } });
