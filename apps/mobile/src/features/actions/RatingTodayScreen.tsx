import { theme } from '@/ui/theme';
import { typography } from '@/ui/components';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { moodDayKey } from './moodSchedule';
import { openDailyMoodEntry } from './actionsApi';
import { MoodEntryWizard } from './MoodEntryWizard';
import { MoodOpeningCard, MoodPreparationWait, useMoodPreparation } from './MoodOpeningCard';
import { MoodScale } from './MoodScale';
import type { RatingAction, RatingEntry, RatingEntryValues } from './actionTypes';
import { getActionProgress } from './actionStatus';
import {
  createUuid,
  dayKeyAtCapturedOffset,
  normalizeRatingContext,
  parseRatingScore,
} from './ratingDomain';
import { getRatingMetricPresentation } from './ratingMetrics';
import { scheduleSummary } from './actionSchedule';
import { formatActionCadence } from './scheduleFormatting';
import { useRatingActionDetail } from './useRatingActionDetail';
import { appNow } from '../demo/appClock';

type Props = {
  actionId: string;
  entryId?: string;
};

type ComposerProps = {
  action: RatingAction;
  busy: boolean;
  entry?: RatingEntry;
  error: string | null;
  notice: string | null;
  onCancel?: () => void;
  onSaveConfirmed: (
    entryId: string,
    values: RatingEntryValues,
    expectedRevision: number | null,
    editingConfirmed: boolean,
  ) => Promise<RatingEntry | null>;
  onSaveDraft: (
    entryId: string,
    values: RatingEntryValues,
    expectedRevision: number | null,
  ) => Promise<RatingEntry | null>;
  onSaved: () => void;
};

function formatEntryDate(entryTime: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(entryTime));
}

function entryValue(entry: RatingEntry, fallback: string) {
  return entry.values.mood_value !== null
    ? `${entry.values.mood_value}/10`
    : entry.values.mood_label ?? fallback;
}

function RatingEntryComposer({
  action,
  busy,
  entry,
  error,
  notice,
  onCancel,
  onSaveConfirmed,
  onSaveDraft,
  onSaved,
}: ComposerProps) {
  const { preparation, retryPreparation } = useMoodPreparation(action.id, entry);
  const [continueWithoutAI, setContinueWithoutAI] = useState(false);
  const now = appNow();
  const [entryId] = useState(entry?.id ?? createUuid);
  const [entryRevision, setEntryRevision] = useState<number | null>(entry?.revision ?? null);
  const [entryTime] = useState(entry?.values.entry_time ?? now.toISOString());
  const [timezoneOffsetMinutes] = useState(
    entry?.values.timezone_offset_minutes ?? -now.getTimezoneOffset(),
  );
  const [ratingValue, setRatingValue] = useState<number | null>(entry?.values.mood_value ?? null);
  const [ratingLabel, setRatingLabel] = useState(entry?.values.mood_label ?? '');
  const [context, setContext] = useState(entry?.values.context ?? '');
  const [noteExpanded, setNoteExpanded] = useState(Boolean(entry?.values.context));
  const configuration = action.settings.configuration;
  const presentation = getRatingMetricPresentation('mood');
  const scale = configuration.scale;
  const editingConfirmed = entry?.status === 'confirmed';

  const values = useMemo((): RatingEntryValues | null => {
    try {
      const dayKey = dayKeyAtCapturedOffset(entryTime, timezoneOffsetMinutes);
      const numericValue =
        configuration.input_kind === 'numeric_0_10' && ratingValue !== null
          ? parseRatingScore(ratingValue)
          : null;
      const label =
        configuration.input_kind === 'label' && ratingLabel.trim() ? ratingLabel.trim() : null;
      return {
        ...entry?.values,
        relevant_date: dayKey,
        entry_time: entryTime,
        timezone_offset_minutes: timezoneOffsetMinutes,
        day_key: dayKey,
        mood_value: numericValue,
        mood_label: label,
        context: normalizeRatingContext(context),
        scale_id: numericValue === null ? null : configuration.scale?.id ?? null,
      };
    } catch {
      return null;
    }
  }, [configuration, context, entry?.values, entryTime, ratingLabel, ratingValue, timezoneOffsetMinutes]);

  const hasRating = Boolean(values && (values.mood_value !== null || values.mood_label !== null));

  if (entry && !editingConfirmed && preparation?.status !== 'ready' && !continueWithoutAI) {
    return <View style={styles.composer}>
      {onCancel ? <Pressable accessibilityRole="button" onPress={onCancel} style={styles.textButton}><Text style={styles.historyLinkText}>Cancel</Text></Pressable> : null}
      <MoodPreparationWait preparation={preparation} onRetry={retryPreparation} onContinueWithoutAI={() => setContinueWithoutAI(true)} light />
    </View>;
  }

  return (
    <View style={styles.composer}>
      {entry && (!editingConfirmed || preparation?.status === 'ready') ? <MoodOpeningCard preparation={preparation} timeZone={entry.check_in_time_zone ?? action.settings.preferred_time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} light /> : null}
      <View style={styles.composerHeader}>
        <View style={styles.headerCopy}>
          <Text style={styles.composerTitle}>
            {editingConfirmed ? 'Edit rating entry' : entry ? 'Resume draft' : presentation.checkInTitle}
          </Text>
          <Text style={styles.dateText}>{formatEntryDate(entryTime)}</Text>
        </View>
        {onCancel ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={onCancel}
            style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}>
            <Text style={styles.textButtonText}>Cancel</Text>
          </Pressable>
        ) : null}
      </View>

      {configuration.input_kind === 'numeric_0_10' ? (
        <>
          <Text style={styles.prompt}>How was your mood today?</Text>
          <MoodScale
            appearance="light"
            prominent
            label="Whole-day mood"
            low={scale?.minimum_label ?? 'Lowest'}
            high={scale?.maximum_label ?? 'Highest'}
            disabled={busy}
            value={ratingValue}
            onChange={setRatingValue}
          />
        </>
      ) : (
        <TextInput
          accessibilityLabel={`${presentation.checkInTitle} label`}
          editable={!busy}
          maxLength={120}
          onChangeText={setRatingLabel}
          placeholder="How would you describe this rating?"
          style={styles.input}
          value={ratingLabel}
        />
      )}

      {configuration.context_enabled ? (
        noteExpanded ? (
          <TextInput
            accessibilityLabel="Optional note"
            editable={!busy}
            maxLength={2000}
            multiline
            onChangeText={setContext}
            placeholder="Optional note"
            style={[styles.input, styles.noteInput]}
            value={context}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => setNoteExpanded(true)}
            style={({ pressed }) => [styles.addNoteButton, pressed && styles.pressed]}>
            <Text style={styles.addNoteText}>+ Add a note</Text>
          </Pressable>
        )
      ) : null}

      {error ? (
        <Text accessibilityLiveRegion="assertive" style={styles.errorText}>
          {error}
        </Text>
      ) : null}
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.noticeText}>
          {notice}
        </Text>
      ) : null}

      <View style={styles.composerActions}>
        {!editingConfirmed ? (
          <Pressable
            accessibilityRole="button"
            disabled={busy || !values || !hasRating}
            onPress={() => {
              if (!values) return;
              void onSaveDraft(entryId, values, entryRevision).then((saved) => {
                if (saved) setEntryRevision(saved.revision);
              });
            }}
            style={({ pressed }) => [styles.finishLaterButton, pressed && styles.pressed]}>
            <Text style={styles.finishLaterText}>Finish later</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={busy || !values || !hasRating}
          onPress={() => {
            if (!values) return;
            void onSaveConfirmed(entryId, values, entryRevision, editingConfirmed).then((saved) => {
              if (saved) onSaved();
            });
          }}
          style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}>
          {busy ? (
            <ActivityIndicator color={colors.ink} size="small" />
          ) : (
            <Text style={styles.saveButtonText}>
              {editingConfirmed ? 'Save changes' : 'Save rating'}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function DailyMoodComposer(props: Omit<ComposerProps, 'entry'>) {
  const [entry, setEntry] = useState<RatingEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const actionId = props.action.id;
  useEffect(() => {
    let current = true;
    void openDailyMoodEntry(actionId).then(saved => { if (current) { setEntry(saved); setError(null); } })
      .catch(() => { if (current) setError('Could not open your check-in. Please try again.'); });
    return () => { current = false; };
  }, [actionId, retry]);
  if (error) return <View><Text style={styles.errorText}>{error}</Text>
    <Pressable onPress={() => setRetry(value => value + 1)} accessibilityRole="button" style={styles.textButton}><Text style={styles.historyLinkText}>Try again</Text></Pressable></View>;
  if (!entry) return <ActivityIndicator accessibilityLabel="Opening your check-in" />;
  if (entry.status === 'confirmed') return <Text style={styles.supportingText}>Your check-in is already saved.</Text>;
  if (entry.adaptive || props.action.settings.configuration.input_kind === 'numeric_0_10') return <View style={styles.wizardFrame}>
    <MoodEntryWizard action={props.action} draft={entry} onClose={props.onSaved} /></View>;
  return <RatingEntryComposer {...props} entry={entry} />;
}

export function RatingTodayScreen({ actionId, entryId }: Props) {
  const router = useRouter();
  const detail = useRatingActionDetail(actionId);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(entryId ?? null);

  if (detail.loading) {
    return <ActivityIndicator color={colors.accent} style={styles.loading} />;
  }
  if (!detail.action) {
    return (
      <View style={styles.messageCard}>
        <Text style={styles.errorText}>
          {detail.error ?? 'This rating check-in could not be opened.'}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void detail.reload()}
          style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
          <Text style={styles.outlineButtonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  const action = detail.action;
  const presentation = getRatingMetricPresentation('mood');
  const progress = getActionProgress(action);
  const todayEntry = detail.entries.filter(entry => entry.values.relevant_date === moodDayKey(action))
    .sort((left, right) => Number(right.status === 'confirmed') - Number(left.status === 'confirmed') || right.updated_at.localeCompare(left.updated_at))[0];
  const targetEntryId = entryId ?? editingEntryId;
  const selectedEntry = targetEntryId
    ? detail.entries.find((entry) => entry.id === targetEntryId)
    : undefined;
  const composerEntry = selectedEntry ?? (todayEntry?.status === 'draft' ? todayEntry : undefined);
  const editingHistoricalEntry = Boolean(entryId);

  const openHistory = () =>
    router.push({
      pathname: '/actions/[actionId]/history',
      params: { actionId },
    });

  if (entryId && !selectedEntry) {
    return (
      <View style={styles.messageCard}>
        <Text style={styles.errorText}>This rating entry could not be found.</Text>
        <Pressable
          accessibilityRole="button"
          onPress={openHistory}
          style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
          <Text style={styles.outlineButtonText}>Back to history</Text>
        </Pressable>
      </View>
    );
  }

  if (progress.completed && !selectedEntry) {
    return (
      <View style={styles.endedCard}>
        <Text style={styles.endedTitle}>This tracking period has ended</Text>
        <Text style={styles.supportingText}>
          Your saved entries are still available in {presentation.historyTitle.toLowerCase()}.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={openHistory}
          style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
          <Text style={styles.outlineButtonText}>View history</Text>
        </Pressable>
      </View>
    );
  }

  if (todayEntry?.status === 'confirmed' && !targetEntryId) {
    return (
      <View style={styles.savedCard}>
        <Text style={styles.savedMark}>✓</Text>
        <Text style={styles.savedTitle}>Saved for today</Text>
        <Text style={styles.savedValue}>{entryValue(todayEntry, presentation.entryFallback)}</Text>
        {todayEntry.values.context ? (
          <Text style={styles.supportingText}>{todayEntry.values.context}</Text>
        ) : null}
        <Text style={styles.dateText}>{formatEntryDate(todayEntry.values.entry_time)}</Text>
        {detail.notice ? (
          <Text accessibilityLiveRegion="polite" style={styles.noticeText}>
            {detail.notice}
          </Text>
        ) : null}
        <View style={styles.savedActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setEditingEntryId(todayEntry.id)}
            style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
            <Text style={styles.outlineButtonText}>Edit</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={openHistory}
            style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}>
            <Text style={styles.historyLinkText}>View history</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const DailyOrHistoricalComposer = selectedEntry ? RatingEntryComposer : DailyMoodComposer;
  const adaptiveDraft = selectedEntry?.adaptive && selectedEntry.status === 'draft' ? selectedEntry : null;

  return (
    <View style={styles.screen}>
      <View style={styles.actionMeta}>
        <Text accessibilityRole="header" style={styles.actionTitle}>{presentation.checkInTitle}</Text>
        <Text style={styles.supportingText}>
          {action.schedule ? scheduleSummary({ ...action.schedule, alert: 'off' }) : formatActionCadence(action.settings)}
          {action.settings.duration_kind === 'unscheduled' ? '' : action.settings.duration_kind === 'ongoing'
            ? ` · Day ${progress.dayNumber}`
            : ` · Day ${progress.dayNumber} of ${action.settings.duration_days}`}
        </Text>
      </View>

      {adaptiveDraft ? <View style={styles.wizardFrame}>
        <MoodEntryWizard key={adaptiveDraft.id} action={action} draft={adaptiveDraft} onClose={() => router.back()} />
      </View> : <DailyOrHistoricalComposer
        action={action}
        busy={detail.busy}
        entry={composerEntry}
        error={detail.error}
        key={composerEntry ? `${composerEntry.id}:${composerEntry.revision}` : 'new-entry'}
        notice={detail.notice}
        onCancel={
          selectedEntry
            ? () => {
                if (editingHistoricalEntry) router.back();
                else setEditingEntryId(null);
              }
            : undefined
        }
        onSaveConfirmed={detail.saveConfirmed}
        onSaveDraft={detail.saveDraft}
        onSaved={() => {
          if (editingHistoricalEntry || (!selectedEntry && action.settings.configuration.input_kind === 'numeric_0_10')) router.back();
          else { setEditingEntryId(null); void detail.reload(); }
        }}
      />}

      {!editingHistoricalEntry ? (
        <Pressable
          accessibilityRole="button"
          onPress={openHistory}
          style={({ pressed }) => [styles.historyLink, pressed && styles.pressed]}>
          <Text style={styles.historyLinkText}>View {presentation.historyTitle.toLowerCase()}</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const { colors, control, radius, spacing, type } = theme;

const styles = StyleSheet.create({
  wizardFrame: { height: 620, backgroundColor: colors.panel, borderRadius: radius.card, overflow: 'hidden' },
  screen: { gap: spacing.compact },
  loading: { marginTop: 60 },
  actionMeta: { gap: spacing.tiny },
  actionTitle: typography.heading,
  composer: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: spacing.compact,
    padding: spacing.medium,
  },
  composerHeader: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.small },
  headerCopy: { flex: 1, gap: spacing.tiny },
  composerTitle: typography.heading,
  prompt: { ...type.label, color: colors.ink },
  dateText: typography.caption,
  input: {
    backgroundColor: colors.background,
    borderColor: colors.line,
    borderRadius: radius.small,
    borderWidth: 1,
    color: colors.ink,
    ...type.body,
    minHeight: control.button,
    paddingHorizontal: spacing.compact,
    paddingVertical: spacing.small,
  },
  noteInput: { minHeight: 76, textAlignVertical: 'top' },
  addNoteButton: { minHeight: control.target, minWidth: control.target, justifyContent: 'center', alignSelf: 'flex-start', paddingVertical: spacing.tiny },
  addNoteText: { ...type.label, color: colors.accent },
  composerActions: {
    flexWrap: 'wrap',
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.small,
    justifyContent: 'flex-end',
  },
  finishLaterButton: { minHeight: control.target, minWidth: control.target, justifyContent: 'center', paddingHorizontal: spacing.small, paddingVertical: spacing.small },
  finishLaterText: { ...type.label, color: colors.muted },
  saveButton: {
    minHeight: control.button,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.lavender,
    borderRadius: radius.button,
    minWidth: 112,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.compact,
  },
  saveButtonText: { ...type.label, color: colors.ink },
  savedCard: {
    alignItems: 'flex-start',
    backgroundColor: colors.successSurface,
    borderRadius: radius.card,
    gap: spacing.small,
    padding: spacing.medium,
  },
  savedMark: { ...type.detail, color: colors.success },
  savedTitle: typography.heading,
  savedValue: { ...type.page, color: colors.ink },
  savedActions: { flexWrap: 'wrap', alignItems: 'center', flexDirection: 'row', gap: spacing.compact, marginTop: 4 },
  endedCard: { backgroundColor: colors.surface, borderRadius: radius.card, gap: spacing.small, padding: spacing.medium },
  endedTitle: typography.heading,
  messageCard: { alignItems: 'flex-start', backgroundColor: colors.surface, borderRadius: radius.card, gap: spacing.small, padding: spacing.medium },
  outlineButton: {
    minHeight: control.target,
    justifyContent: 'center',
    borderColor: colors.accent,
    borderRadius: radius.small,
    borderWidth: 1,
    paddingHorizontal: spacing.compact,
    paddingVertical: spacing.small,
  },
  outlineButtonText: { ...type.label, color: colors.accent },
  textButton: { minHeight: control.target, minWidth: control.target, justifyContent: 'center', paddingHorizontal: spacing.tiny, paddingVertical: spacing.small },
  textButtonText: { ...type.label, color: colors.muted },
  supportingText: typography.secondary,
  historyLink: {
    alignItems: 'center',
    borderTopColor: colors.line,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.compact,
  },
  historyLinkText: { ...type.label, color: colors.accent },
  chevron: { ...type.detail, color: colors.accent },
  errorText: typography.error,
  noticeText: { ...type.secondary, color: colors.success },
  pressed: { opacity: 0.65 },
});
