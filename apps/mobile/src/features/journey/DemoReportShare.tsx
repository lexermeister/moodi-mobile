import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { createDemoReportLink, loadDemoReportLink, revokeDemoReportLink, type DemoReport, type DemoReportLink } from './demoReportApi';
import { ReportShareSheet } from './ReportShareSheet';

/** Shares the report above, made from Maya's simulated week, with a fictional therapist. */
export function DemoReportShare({ report }: { report: DemoReport }) {
  const [link, setLink] = useState<DemoReportLink | null>(null);
  const [url, setUrl] = useState<string>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const working = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void loadDemoReportLink(controller.signal).then(value => {
      if (!controller.signal.aborted) setLink(current => current ?? value);
    }).catch(() => { /* Creating a link still works, and replaces an earlier one. */ });
    return () => controller.abort();
  }, []);

  async function run(change: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await change();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update the report link.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return <View style={styles.share}>
    <Text style={typography.caption}>Fictional demo. Entries marked “Simulated” in Journey were filled in by the demo controls.</Text>
    <Button label="Share with therapist" onPress={() => setOpen(true)} />
    {open ? <ReportShareSheet link={link && { ...link, active: true }} url={url} busy={busy} error={error}
      intro="The link opens a read-only copy of this report and expires within 24 hours. It can reflect a check-in you logged yourself, so share fictional details only."
      onClose={() => { setError(undefined); setOpen(false); }}
      onCreate={() => void run(async () => {
        const created = await createDemoReportLink(report);
        setLink(created.link);
        setUrl(created.url);
      })}
      onRevoke={() => void run(async () => {
        if (link) await revokeDemoReportLink(link.link_id);
        setLink(null);
        setUrl(undefined);
      })} /> : null}
  </View>;
}

const styles = StyleSheet.create({ share: { gap: theme.spacing.small } });
