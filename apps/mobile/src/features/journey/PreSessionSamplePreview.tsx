import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { PreSessionInsightsEditor } from './PreSessionInsightsEditor';
import { PreSessionReport } from './PreSessionReport';
import { briefPeriodLabel } from './preSessionPeriod';
import { ReportShareSheet } from './ReportShareSheet';
import { editSample, loadSample, openSample, revokeSample, SampleRequestError, shareSample,
  type PatientSample } from './preSessionSampleApi';

function errorText(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Could not update the fictional report.';
}

export function PreSessionSamplePreview({ recordingId, open, onOpenChange }: {
  recordingId: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const [available, setAvailable] = useState(false);
  const [sample, setSample] = useState<PatientSample | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [noteDraft, setNoteDraft] = useState<string>();
  const [sharing, setSharing] = useState(false);
  const [link, setLink] = useState<{ id: string; url: string }>();
  const working = useRef(false);
  const previewStart = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (open && Platform.OS === 'web') previewStart.current?.focus();
  }, [open]);

  useEffect(() => {
    const controller = new AbortController();
    void loadSample(recordingId, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setSample(value);
      setAvailable(true);
    }).catch(cause => {
      if (controller.signal.aborted || (cause instanceof SampleRequestError && [404, 405].includes(cause.status))) return;
      setAvailable(true);
    });
    return () => controller.abort();
  }, [recordingId]);

  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (cause) {
      setError(errorText(cause));
      if (cause instanceof SampleRequestError && cause.status === 409) {
        const current = await loadSample(recordingId).catch(() => null);
        if (current) saved(current);
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function start() {
    void run(async () => {
      setSample(await openSample(recordingId));
      onOpenChange(true);
    });
  }

  function saved(updated: PatientSample) {
    setSample(updated);
    if (!updated.link?.active) setLink(undefined);
  }

  if (!available) return null;
  if (!open || !sample) return <Card>
    <Text accessibilityRole="header" style={typography.heading}>Try sharing a fictional report</Text>
    <Text style={typography.secondary}>Preview what a therapist would see using sample data. Your own brief stays in Moodi.</Text>
    {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
    <Button secondary label={busy ? 'Opening sample…' : 'View fictional report'} disabled={busy} onPress={start} />
  </Card>;

  const period = briefPeriodLabel(sample.brief.period_start, sample.brief.period_end);
  return <>
    <View ref={previewStart} tabIndex={-1} style={styles.previewNavigation}>
      <Button variant="tertiary" label="Back to your brief" onPress={() => onOpenChange(false)} />
      {sample.link?.active ? <Text style={typography.caption}>Report link active</Text> : null}
    </View>
    <PreSessionReport brief={sample.brief} title="Fictional report" editLabel="Edit sample summary"
      onEdit={() => setEditing(true)} />
    <Card>
      <Text accessibilityRole="header" style={typography.heading}>Personal note</Text>
      {noteDraft === undefined ? <>
        <Text selectable={!!sample.note} style={sample.note ? typography.body : typography.secondary}>
          {sample.note || 'You can include the supplied sample note when you share.'}
        </Text>
        <Button secondary label={sample.note ? 'Edit sample note' : 'Add sample note'}
          onPress={() => setNoteDraft(sample.note || sample.suggested_note)} />
      </> : <>
        <TextInput multiline maxLength={600} accessibilityLabel="Sample personal note" value={noteDraft}
          editable={!busy} onChangeText={setNoteDraft} style={styles.input} />
        {noteDraft !== sample.suggested_note ? <Button variant="tertiary" label="Use supplied sample note"
          onPress={() => setNoteDraft(sample.suggested_note)} disabled={busy} /> : null}
        <Button label="Save sample note" disabled={busy || noteDraft.trim() === sample.note}
          onPress={() => void run(async () => {
            saved(await editSample(recordingId, sample, sample.brief.reviewed_sections ?? {}, noteDraft.trim()));
            setNoteDraft(undefined);
          })} />
        <Button secondary label="Cancel" disabled={busy} onPress={() => setNoteDraft(undefined)} />
      </>}
    </Card>
    <View style={styles.share}>
      {error && !sharing ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
      <Button label="Share with therapist" disabled={noteDraft !== undefined} onPress={() => setSharing(true)} />
    </View>
    {editing ? <PreSessionInsightsEditor brief={sample.brief} periodLabel={period}
      suggestedDiscussion={sample.suggested_discussion} onCancel={() => setEditing(false)}
      onSave={async (edits, signal) => {
        try {
          const updated = await editSample(recordingId, sample, edits, sample.note, signal);
          if (!signal.aborted) {
            saved(updated);
            setEditing(false);
          }
        } catch (cause) {
          if (cause instanceof SampleRequestError && cause.status === 409 && !signal.aborted) {
            const current = await loadSample(recordingId, signal);
            if (current) saved(current);
            throw new Error('The report changed. Close and reopen the editor to review the current version.');
          }
          throw cause;
        }
      }} /> : null}
    {sharing ? <ReportShareSheet link={sample.link} note={sample.note === sample.suggested_note ? sample.note : undefined}
      intro="Review the sample before sharing. The link opens a read-only copy and expires within 24 hours."
      url={sample.link?.active && sample.link.link_id === link?.id ? link?.url : undefined}
      error={error} busy={busy} onClose={() => { setError(undefined); setSharing(false); }}
      onCreate={includeNote => void run(async () => {
        const result = await shareSample(recordingId, sample, includeNote);
        setSample(result.sample);
        if (result.sample.link) setLink({ id: result.sample.link.link_id, url: result.url });
      })}
      onRevoke={() => void run(async () => {
        if (sample.link) saved(await revokeSample(recordingId, sample.link.link_id));
      })} /> : null}
  </>;
}

const styles = StyleSheet.create({
  previewNavigation: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' },
  share: { gap: theme.spacing.small },
  input: { ...fieldStyles.control, minHeight: 100, textAlignVertical: 'top' },
});
