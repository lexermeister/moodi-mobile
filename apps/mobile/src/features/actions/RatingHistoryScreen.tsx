import { theme } from '@/ui/theme';
import { typography } from '@/ui/components';
import { Alert } from '@/ui/alert';
import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { RatingAction, RatingEntry } from './actionTypes';
import { currentDayKey, getActionProgress } from './actionStatus';
import { getRatingMetricPresentation } from './ratingMetrics';
import { shareRatingExport } from './shareRatingExport';
import { useRatingActionDetail } from './useRatingActionDetail';

type Props = {
  actionId: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function dateKeyToTimestamp(dateKey: string) {
  return Date.parse(`${dateKey}T00:00:00.000Z`);
}

function elapsedDayCount(action: RatingAction) {
  const { endDate, startDate } = getActionProgress(action);
  const today = currentDayKey();
  if (today < startDate) return 0;
  const cutoff = endDate && endDate < today ? endDate : today;
  return Math.floor((dateKeyToTimestamp(cutoff) - dateKeyToTimestamp(startDate)) / DAY_MS) + 1;
}

function formatEntryDate(entry: RatingEntry) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(entry.values.entry_time));
}

function entryValue(entry: RatingEntry) {
  return entry.values.mood_value !== null
    ? `${entry.values.mood_value}/10`
    : entry.values.mood_label ?? 'Text-only entry';
}

export function RatingHistoryScreen({ actionId }: Props) {
  const router = useRouter();
  const detail = useRatingActionDetail(actionId);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const sortedEntries = useMemo(
    () =>
      [...detail.entries].sort((left, right) =>
        right.values.entry_time.localeCompare(left.values.entry_time),
      ),
    [detail.entries],
  );
  const confirmedEntries = sortedEntries.filter((entry) => entry.status === 'confirmed');
  const draftCount = sortedEntries.length - confirmedEntries.length;
  const confirmedDayCount = new Set(
    confirmedEntries.map((entry) => entry.values.relevant_date),
  ).size;

  if (detail.loading) {
    return <ActivityIndicator color={colors.accent} style={styles.loading} />;
  }
  if (!detail.action) {
    return (
      <View style={styles.messageCard}>
        <Text style={styles.errorText}>{detail.error ?? 'Rating history could not be loaded.'}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void detail.reload()}
          style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
          <Text style={styles.outlineButtonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  const presentation = getRatingMetricPresentation('mood');
  const elapsedDays = elapsedDayCount(detail.action);

  const startSelecting = () => {
    setSelectedIds(new Set(confirmedEntries.map((entry) => entry.id)));
    setSelecting(true);
    setShareError(null);
    setShareNotice(null);
  };

  const toggleSelected = (entryId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  };

  const exportSelected = async () => {
    if (!selectedIds.size) return;
    const payload = await detail.prepareExport([...selectedIds]);
    if (!payload) return;
    try {
      await shareRatingExport(payload);
      setSelecting(false);
      setShareNotice(`Selected ${presentation.checkInTitle.toLowerCase()} entries exported.`);
    } catch (shareFailure) {
      setShareError(
        shareFailure instanceof Error && shareFailure.message
          ? shareFailure.message
          : 'The selected entries could not be shared.',
      );
    }
  };

  const confirmDelete = (entry: RatingEntry) => {
    Alert.alert('Delete rating entry?', 'This removes the selected entry.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void detail.removeEntry(entry.id),
      },
    ]);
  };

  const confirmDeleteAction = () => {
    Alert.alert(
      'Permanently delete this Action?',
      `This deletes the Action and all of its saved ${presentation.checkInTitle.toLowerCase()} entries and drafts. Your original session insights will remain. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Action',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (await detail.removeAction()) router.replace('/actions');
            })();
          },
        },
      ],
    );
  };

  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.historyTitle}>{presentation.historyTitle}</Text>
      <View style={styles.coverageCard}>
        <Text style={styles.coverageValue}>
          {confirmedDayCount} of {elapsedDays} elapsed days recorded
        </Text>
        <Text style={styles.coverageNote}>
          No entry is treated as no record, not as a missed task.
        </Text>
        {draftCount ? (
          <Text style={styles.draftText}>
            {draftCount} saved {draftCount === 1 ? 'draft' : 'drafts'}
          </Text>
        ) : null}
      </View>

      {detail.error || shareError ? (
        <Text accessibilityLiveRegion="assertive" style={styles.errorText}>
          {shareError ?? detail.error}
        </Text>
      ) : null}
      {detail.notice || shareNotice ? (
        <Text accessibilityLiveRegion="polite" style={styles.noticeText}>
          {shareNotice ?? detail.notice}
        </Text>
      ) : null}

      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>Entries</Text>
        {confirmedEntries.length ? (
          selecting ? (
            <View style={styles.selectionActions}>
              <Pressable
                accessibilityRole="button"
                disabled={detail.busy}
                onPress={() => {
                  setSelecting(false);
                  setSelectedIds(new Set());
                }}
                style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}>
                <Text style={styles.textButtonText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={detail.busy || !selectedIds.size}
                onPress={() => void exportSelected()}
                style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
                <Text style={styles.outlineButtonText}>Export ({selectedIds.size})</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={startSelecting}
              style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
              <Text style={styles.outlineButtonText}>Share history</Text>
            </Pressable>
          )
        ) : null}
      </View>

      {sortedEntries.length ? (
        <View style={styles.entries}>
          {sortedEntries.map((entry) => (
            <View key={entry.id} style={styles.entryRow}>
              {selecting && entry.status === 'confirmed' ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Select entry from ${formatEntryDate(entry)}`}
                  accessibilityState={{ checked: selectedIds.has(entry.id) }}
                  onPress={() => toggleSelected(entry.id)}
                  style={({ pressed }) => [
                    styles.checkbox,
                    selectedIds.has(entry.id) && styles.checkboxSelected,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.checkboxText}>{selectedIds.has(entry.id) ? '✓' : ''}</Text>
                </Pressable>
              ) : null}
              <View style={styles.entryCopy}>
                <Text style={styles.entryValue}>{entryValue(entry)}</Text>
                <Text style={styles.entryMeta}>
                  {formatEntryDate(entry)} · {entry.status === 'draft' ? 'Draft' : 'Saved'}
                </Text>
                {entry.values.context ? (
                  <Text numberOfLines={2} style={styles.entryContext}>
                    {entry.values.context}
                  </Text>
                ) : null}
              </View>
              {!selecting ? (
                <View style={styles.rowActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      router.push({
                        pathname: '/actions/[actionId]',
                        params: { actionId, entryId: entry.id },
                      })
                    }
                    style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}>
                    <Text style={styles.rowButtonText}>
                      {entry.status === 'draft' ? 'Resume' : 'Edit'}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={detail.busy}
                    onPress={() => confirmDelete(entry)}
                    style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}>
                    <Text style={styles.deleteText}>Delete</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>
            No {presentation.checkInTitle.toLowerCase()} entries yet
          </Text>
          <Text style={styles.coverageNote}>Your saved check-ins will appear here.</Text>
        </View>
      )}

      {!selecting ? (
        <View style={styles.dangerCard}>
          <View style={styles.dangerCopy}>
            <Text style={styles.dangerTitle}>Delete Action</Text>
            <Text style={styles.coverageNote}>
              Permanently remove this Action and all of its rating entries and drafts.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: detail.busy }}
            disabled={detail.busy}
            onPress={confirmDeleteAction}
            style={({ pressed }) => [
              styles.dangerButton,
              detail.busy && styles.disabled,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.dangerButtonText}>
              {detail.busy ? 'Deleting…' : 'Delete Action'}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const { colors, control, radius, spacing, type } = theme;

const styles = StyleSheet.create({
  screen: { gap: spacing.medium },
  historyTitle: typography.detail,
  loading: { marginTop: 60 },
  coverageCard: { backgroundColor: colors.successSurface, borderRadius: radius.card, gap: spacing.tiny, padding: spacing.medium },
  coverageValue: typography.card,
  coverageNote: typography.secondary,
  draftText: { ...type.secondary, color: colors.success },
  listHeader: { flexWrap: 'wrap', alignItems: 'center', flexDirection: 'row', gap: spacing.small },
  sectionTitle: { ...typography.heading, flexGrow: 1 },
  selectionActions: { flexWrap: 'wrap', alignItems: 'center', flexDirection: 'row', gap: spacing.tiny },
  entries: { gap: spacing.small },
  entryRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.small,
    padding: spacing.compact,
  },
  entryCopy: { flex: 1, gap: spacing.tiny },
  entryValue: typography.card,
  entryMeta: typography.caption,
  entryContext: typography.secondary,
  rowActions: { alignItems: 'flex-end', gap: spacing.tiny },
  rowButton: { minHeight: control.target, minWidth: control.target, justifyContent: 'center', paddingHorizontal: spacing.tiny, paddingVertical: spacing.tiny },
  rowButtonText: { ...type.label, color: colors.accent },
  deleteText: { ...type.label, color: colors.error },
  checkbox: {
    alignItems: 'center',
    borderColor: colors.line,
    borderRadius: 6,
    borderWidth: 1,
    height: control.target,
    justifyContent: 'center',
    width: control.target,
  },
  checkboxSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkboxText: { ...type.label, color: colors.surface },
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
  messageCard: { alignItems: 'flex-start', backgroundColor: colors.surface, borderRadius: radius.card, gap: spacing.small, padding: spacing.medium },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.card, gap: spacing.tiny, padding: spacing.medium },
  emptyTitle: typography.heading,
  dangerCard: {
    alignItems: 'flex-start',
    backgroundColor: colors.errorSurface,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: spacing.compact,
    padding: spacing.medium,
  },
  dangerCopy: { gap: spacing.tiny },
  dangerTitle: { ...type.card, color: colors.error },
  dangerButton: {
    minHeight: control.target,
    justifyContent: 'center',
    borderColor: colors.error,
    borderRadius: radius.small,
    borderWidth: 1,
    paddingHorizontal: spacing.compact,
    paddingVertical: spacing.small,
  },
  dangerButtonText: { ...type.label, color: colors.error },
  disabled: { opacity: 0.45 },
  errorText: typography.error,
  noticeText: { ...type.secondary, color: colors.success },
  pressed: { opacity: 0.65 },
});
