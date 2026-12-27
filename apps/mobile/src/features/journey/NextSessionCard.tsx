import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { ActionsApiError } from '../actions/actionsApi';
import { answerNextSessionOffer, getNextSessionOffer } from './nextSessionApi';
import { appointmentLabel, nextSessionQuestion, type NextSessionOffer } from './nextSessionOffer';
import { AppointmentChangedError, loadUpcomingSession, replaceUpcomingSession } from './sharedUpcomingSessionStorage';
import { UpcomingSessionEditor } from './UpcomingSession';
import {
  isUpcomingSessionSchedule, sameAppointment, type UpcomingSessionDraft, type UpcomingSessionSchedule,
} from './upcomingSessionDateTime';
import { useUpcomingSessionSchedule } from './useUpcomingSessionSchedule';

const changed = 'This changed. Check it and try again.';
const calendar = { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' } as const;

/** Offers the next session that was agreed. Only a tap here saves it, in the same place Journey reads. */
export function NextSessionCard({ recordingId, draftId }: { recordingId: string; draftId: string }) {
  const { schedule: current, setSchedule: setCurrent, loadError } = useUpcomingSessionSchedule();
  const [offer, setOffer] = useState<NextSessionOffer | null>(null);
  // What the patient saw when the editor opened. The card can refresh behind it.
  const [editing, setEditing] = useState<{ from: UpcomingSessionDraft; replaces: UpcomingSessionDraft | null } | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const working = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    // An offer is extra. When it can't be read, the summary and Journey still work without it.
    void getNextSessionOffer(recordingId).catch(() => null).then(value => {
      if (active) setOffer(value?.draft_id === draftId ? value : null);
    });
    return () => { active = false; };
  }, [draftId, recordingId]));

  async function run(work: () => Promise<void>, failure: string) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    try { await work(); }
    catch { setError(failure); }
    finally {
      working.current = false;
      setBusy(false);
    }
  }

  /** Another tab may have changed the summary or the appointment since this card was drawn. Shows what is there now. */
  async function stillCurrent() {
    const [latest, nextCurrent] = await Promise.all([getNextSessionOffer(recordingId), loadUpcomingSession()]);
    const nextOffer = latest?.draft_id === draftId ? latest : null;
    // Once it is saved, only the appointment matters. The offer has been answered.
    if ((saved || (nextOffer && sameAppointment(nextOffer, offer))) && sameAppointment(nextCurrent, current)) return true;
    if (!saved && sameAppointment(nextCurrent, offer)) setSaved(true);
    else setError(saved || nextOffer ? changed : 'This summary changed. Reopen it to check the next session.');
    setOffer(nextOffer);
    setCurrent(nextCurrent);
    return false;
  }

  function finish(value: UpcomingSessionSchedule) {
    setCurrent(value);
    setEditing(null);
    setSaved(true);
    // The appointment is saved. If remembering the answer fails, the card can ask again but changes nothing by itself.
    if (offer) void answerNextSessionOffer(recordingId, offer.draft_id, 'confirmed').catch(() => undefined);
  }

  /** The only way this card saves. It never replaces an appointment the patient was not shown. */
  async function save(value: UpcomingSessionSchedule, shown: UpcomingSessionDraft | null) {
    try { await replaceUpcomingSession(value, shown); }
    catch (reason) {
      if (!(reason instanceof AppointmentChangedError)) throw reason;
      // The same value is already there when an earlier save worked and only its reply was lost.
      if (!sameAppointment(await loadUpcomingSession(), value)) {
        if (await stillCurrent()) setError(changed);
        setEditing(null);
        return;
      }
    }
    finish(value);
  }

  const confirm = () => run(async () => {
    if (!isUpcomingSessionSchedule(offer) || !await stillCurrent()) return;
    await save({ date: offer.date, time: offer.time }, current ?? null);
  }, 'Couldn’t save the next session. Try again.');

  const adjust = () => run(async () => {
    if (shown && await stillCurrent()) setEditing({ from: { date: shown.date, time: shown.time }, replaces: current ?? null });
  }, 'Couldn’t open the next session. Try again.');

  const dismiss = () => run(async () => {
    if (!offer) return;
    try { await answerNextSessionOffer(recordingId, offer.draft_id, 'dismissed'); }
    catch (reason) {
      if (!(reason instanceof ActionsApiError && reason.status === 409)) throw reason;
    }
    setOffer(null);
  }, 'Couldn’t dismiss this. Try again.');

  if (current === undefined || loadError) return null;
  const kept = saved && isUpcomingSessionSchedule(current) ? current : null;
  const question = kept ? null : nextSessionQuestion(offer, current);
  const shown = kept ?? (question ? offer : null);
  if (!shown) return error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null;
  const detail = kept ? 'Saved in Journey' : [
    question?.needsTime ? 'The time wasn’t clear.' : null,
    question?.replaces ? `Journey has ${appointmentLabel(question.replaces)}.` : null,
  ].filter(Boolean).join(' ') || 'Agreed in this session';

  return <View style={styles.group}>
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={[typography.heading, styles.copy]}>Next session</Text>
      {kept ? <Button variant="tertiary" label="Change" accessibilityLabel="Change next session" disabled={busy} onPress={() => void adjust()} /> :
        <Button variant="tertiary" label="Dismiss" accessibilityLabel="Dismiss next session" disabled={busy} onPress={() => void dismiss()} />}
    </View>
    <Card>
      <View style={styles.row}>
        <View aria-hidden style={[styles.icon, kept && styles.savedIcon]}>
          <SymbolView name={calendar} size={20} tintColor={kept ? theme.colors.success : theme.colors.accent} />
        </View>
        <View style={styles.copy} aria-live="polite">
          <Text style={typography.card}>{appointmentLabel(shown)}</Text>
          <Text style={typography.caption}>{detail}</Text>
        </View>
      </View>
      {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
      {kept ? null : question?.needsTime ? <Button label="Choose time" disabled={busy} onPress={() => void adjust()} /> :
        <View style={styles.buttons}>
          <View style={styles.button}><Button label={busy ? 'Saving…' : question?.replaces ? 'Replace' : 'Confirm'}
            accessibilityLabel={`${question?.replaces ? 'Replace with' : 'Confirm'} ${appointmentLabel(shown)}`}
            disabled={busy} onPress={() => void confirm()} /></View>
          <View style={styles.button}><Button secondary label="Adjust" accessibilityLabel="Adjust next session"
            disabled={busy} onPress={() => void adjust()} /></View>
        </View>}
    </Card>
    {editing ? <UpcomingSessionEditor schedule={editing.from} onClose={() => setEditing(null)}
      save={value => save(value, editing.replaces)} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: theme.spacing.compact },
  heading: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small },
  copy: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 36, height: 36, borderRadius: theme.radius.small, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.selected },
  savedIcon: { backgroundColor: theme.colors.successSurface },
  buttons: { flexDirection: 'row', gap: theme.spacing.small },
  button: { flex: 1 },
});
