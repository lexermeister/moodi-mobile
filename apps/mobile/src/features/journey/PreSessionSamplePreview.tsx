import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/ui/alert';
import { Button, Card, typography } from '@/ui/components';
import { fieldStyles } from '@/ui/fields';
import { EntrySheet } from '@/ui/EntrySheet';
import { theme } from '@/ui/theme';
import { PreSessionInsightsEditor } from './PreSessionInsightsEditor';
import { PreSessionReport } from './PreSessionReport';
import { briefPeriodLabel } from './preSessionPeriod';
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
    {sharing ? <SampleShareSheet sample={sample}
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

function SampleShareSheet({ sample, url, busy, error, onClose, onCreate, onRevoke }: {
  sample: PatientSample; url?: string; busy: boolean; error?: string;
  onClose: () => void; onCreate: (includeNote: boolean) => void; onRevoke: () => void;
}) {
  const [includeNote, setIncludeNote] = useState(false);
  const [options, setOptions] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [manual, setManual] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const expires = sample.link?.expires_at;
  const active = !!sample.link?.active && expires !== undefined && expires * 1000 > clock;
  const mayIncludeNote = sample.note === sample.suggested_note;
  const web = Platform.OS === 'web';
  const canShare = !web || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

  useEffect(() => {
    if (!expires) return;
    const delay = Math.max(0, expires * 1000 - Date.now());
    const timer = setTimeout(() => setClock(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [expires]);

  async function share() {
    if (!url || !active) return;
    try {
      if (web) await navigator.share({ title: 'Moodi pre-session report', url });
      else await Share.share({ title: 'Moodi pre-session report', message: url });
    } catch (cause) {
      if (!(cause instanceof Error && cause.name === 'AbortError')) setManual(true);
    }
  }

  async function copy() {
    if (!url || !active) return;
    try {
      await navigator.clipboard.writeText(url);
      setFeedback('Report link copied.');
    } catch {
      setManual(true);
      setFeedback('Select the link below to copy it.');
    }
  }

  return <EntrySheet title="Share with therapist" doneLabel="Close report sharing" closeLabel="Close" onClose={onClose}>
    <View style={styles.sheet}>
      {active ? <>
        <Text style={typography.body}>The fictional report link is active.</Text>
        <Text style={typography.secondary}>Expires {new Date(expires! * 1000).toLocaleString(undefined, {
          dateStyle: 'medium', timeStyle: 'short',
        })}</Text>
        {sample.link?.includes_note ? <Text style={typography.caption}>Includes the saved sample note.</Text> : null}
        {url ? <>
          <View style={styles.actions}>
            {canShare ? <Button label="Share report link" disabled={busy} onPress={() => void share()} /> : null}
            {web ? <Button secondary={canShare} label="Copy report link" disabled={busy} onPress={() => void copy()} /> : null}
          </View>
          {manual || !web ? <Text selectable style={typography.secondary}>{url}</Text> : null}
          {feedback ? <Text aria-live="polite" accessibilityLiveRegion="polite" style={typography.secondary}>{feedback}</Text> : null}
        </> : <Text style={typography.secondary}>Replace the active link if you need a new copy.</Text>}
        <Button variant="tertiary" label={options ? 'Hide link options' : 'Link options'} onPress={() => setOptions(!options)} />
        {options ? <Button variant="destructive" label="Revoke link" disabled={busy}
          onPress={() => Alert.alert('Revoke report link?', 'Anyone using this link will lose access.', [
            { text: 'Cancel', style: 'cancel' }, { text: 'Revoke link', style: 'destructive', onPress: onRevoke },
          ])} /> : null}
      </> : <>
        {expires && expires * 1000 <= clock ? <Text style={typography.secondary}>The previous link expired.</Text> : null}
        <Text style={typography.body}>
          Review the sample before sharing. The link opens a read-only copy and expires within 24 hours.
        </Text>
      </>}
      {!active || options ? <>
        {mayIncludeNote ? <>
          <Pressable accessibilityRole="checkbox" aria-checked={includeNote} accessibilityState={{ checked: includeNote, disabled: busy }}
            disabled={busy} onPress={() => setIncludeNote(!includeNote)} style={styles.noteOption}>
            <View aria-hidden style={[styles.checkbox, includeNote && styles.checked]}>
              {includeNote ? <Text style={styles.checkmark}>✓</Text> : null}
            </View>
            <Text style={typography.body}>Include saved sample note</Text>
          </Pressable>
          {includeNote ? <Text style={typography.secondary}>{sample.note}</Text> : null}
        </> : null}
        <Button label={busy ? 'Updating link…' : active ? 'Confirm and replace link' : 'Confirm and create link'}
          disabled={busy} onPress={() => { setFeedback(''); setOptions(false); onCreate(includeNote && mayIncludeNote); }} />
      </> : null}
      {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
    </View>
  </EntrySheet>;
}

const styles = StyleSheet.create({
  previewNavigation: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' },
  share: { gap: theme.spacing.small },
  sheet: { gap: theme.spacing.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  noteOption: { flexDirection: 'row', alignItems: 'center', minHeight: theme.control.target, gap: theme.spacing.small },
  checkbox: { borderWidth: 1, borderColor: theme.colors.accent, borderRadius: 4, width: 20, height: 20,
    alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: theme.colors.accent },
  checkmark: { color: theme.colors.surface },
  input: { ...fieldStyles.control, minHeight: 100, textAlignVertical: 'top' },
});
