import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Alert } from '@/ui/alert';
import { Button, typography } from '@/ui/components';
import { EntrySheet } from '@/ui/EntrySheet';
import { theme } from '@/ui/theme';

/** Create, copy, replace and revoke the read-only link to a demo report. The URL is known only right after it was made. */
export function ReportShareSheet({ link, note, intro, url, busy, error, onClose, onCreate, onRevoke }: {
  /** `outdated` is a link that opens an earlier version of the report on screen. */
  link: { expires_at: number; active: boolean; includes_note?: boolean; outdated?: boolean } | null;
  /** The supplied note, when the person saved it and may include it. */
  note?: string; intro: string; url?: string; busy: boolean; error?: string;
  onClose: () => void; onCreate: (includeNote: boolean) => void; onRevoke: () => void;
}) {
  const [includeNote, setIncludeNote] = useState(false);
  const [options, setOptions] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [manual, setManual] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const expires = link?.expires_at;
  const active = !!link?.active && link.expires_at * 1000 > clock;
  const mayIncludeNote = note !== undefined;
  const managing = options || !!link?.outdated;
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
        <Text style={typography.body}>{link.outdated
          ? 'Your active link shows an earlier version of this report.' : 'The report link is active.'}</Text>
        <Text style={typography.secondary}>Expires {new Date(link.expires_at * 1000).toLocaleString(undefined, {
          dateStyle: 'medium', timeStyle: 'short',
        })}</Text>
        {link.includes_note ? <Text style={typography.caption}>Includes the saved sample note.</Text> : null}
        {url ? <>
          <View style={styles.actions}>
            {canShare ? <Button label="Share report link" disabled={busy} onPress={() => void share()} /> : null}
            {web ? <Button secondary={canShare} label="Copy report link" disabled={busy} onPress={() => void copy()} /> : null}
          </View>
          {manual || !web ? <Text selectable style={typography.secondary}>{url}</Text> : null}
          {feedback ? <Text aria-live="polite" accessibilityLiveRegion="polite" style={typography.secondary}>{feedback}</Text> : null}
        </> : <Text style={typography.secondary}>{link.outdated
          ? 'Replace it to share what you see now.' : 'Replace the active link if you need a new copy.'}</Text>}
        {link.outdated ? null : <Button variant="tertiary" label={options ? 'Hide link options' : 'Link options'} onPress={() => setOptions(!options)} />}
        {managing ? <Button variant="destructive" label="Revoke link" disabled={busy}
          onPress={() => Alert.alert('Revoke report link?', 'Anyone using this link will lose access.', [
            { text: 'Cancel', style: 'cancel' }, { text: 'Revoke link', style: 'destructive', onPress: onRevoke },
          ])} /> : null}
      </> : <>
        {expires && expires * 1000 <= clock ? <Text style={typography.secondary}>The previous link expired.</Text> : null}
        <Text style={typography.body}>{intro}</Text>
      </>}
      {!active || managing ? <>
        {mayIncludeNote ? <>
          <Pressable accessibilityRole="checkbox" aria-checked={includeNote} accessibilityState={{ checked: includeNote, disabled: busy }}
            disabled={busy} onPress={() => setIncludeNote(!includeNote)} style={styles.noteOption}>
            <View aria-hidden style={[styles.checkbox, includeNote && styles.checked]}>
              {includeNote ? <Text style={styles.checkmark}>✓</Text> : null}
            </View>
            <Text style={typography.body}>Include saved sample note</Text>
          </Pressable>
          {includeNote ? <Text style={typography.secondary}>{note}</Text> : null}
        </> : null}
        <Button label={busy ? 'Updating link…' : active ? 'Confirm and replace link' : 'Confirm and create link'}
          disabled={busy} onPress={() => { setFeedback(''); setOptions(false); onCreate(includeNote && mayIncludeNote); }} />
      </> : null}
      {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
    </View>
  </EntrySheet>;
}

const styles = StyleSheet.create({
  sheet: { gap: theme.spacing.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  noteOption: { flexDirection: 'row', alignItems: 'center', minHeight: theme.control.target, gap: theme.spacing.small },
  checkbox: { borderWidth: 1, borderColor: theme.colors.accent, borderRadius: 4, width: 20, height: 20,
    alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: theme.colors.accent },
  checkmark: { color: theme.colors.surface },
});
