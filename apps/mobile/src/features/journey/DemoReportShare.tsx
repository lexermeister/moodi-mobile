import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { createDemoReportLink, loadDemoReportState, revokeDemoReportLink, type DemoReport, type DemoReportLink } from './demoReportApi';
import { ReportShareSheet } from './ReportShareSheet';

/**
 * Shares the report above with a fictional therapist, but only when Maya's script is all it was made from. The words of
 * a report come from the check-ins and notes behind it, so one with a visitor's own entry stays here. `onPrivate` then
 * offers the labelled sample in its place.
 */
export function DemoReportShare({ report, onPrivate }: { report: DemoReport; onPrivate: (value: boolean) => void }) {
  const { recording_id, session_started_at, brief_id, expected_revision } = report;
  const [access, setAccess] = useState<'checking' | 'scripted' | 'own' | 'unknown'>('checking');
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
      setAccess(state.shareable ? 'scripted' : 'own');
      onPrivate(!state.shareable);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setAccess('unknown');
      onPrivate(true);
    });
    return () => controller.abort();
  }, [recording_id, session_started_at, brief_id, expected_revision, checks, onPrivate]);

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

  if (access === 'own' || access === 'unknown') return <View style={styles.share}>
    <Text style={typography.secondary}>{access === 'own'
      ? 'This report uses something you entered or changed, so it stays in Moodi. Only Maya’s scripted week can be shared by link.'
      : 'Moodi couldn’t check this report for sharing, so it stays here for now.'}</Text>
    {link ? <Button variant="tertiary" label={busy ? 'Updating link…' : 'Revoke the earlier report link'} disabled={busy} onPress={() => void run(revoke)} /> : null}
    {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
  </View>;

  return <View style={styles.share}>
    <Text style={typography.caption}>Fictional demo. Entries marked “Simulated” in Journey were filled in by the demo controls.</Text>
    <Button label="Share with therapist" disabled={access === 'checking'} onPress={() => setOpen(true)} />
    {open ? <ReportShareSheet link={link && { ...link, active: true }} url={url} busy={busy} error={error}
      intro="The link opens a read-only copy of this report and expires within 24 hours. The report was made only from Maya’s fictional script and simulated entries. A personal note you add isn’t included."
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
