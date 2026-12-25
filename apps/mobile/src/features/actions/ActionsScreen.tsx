import { theme } from '@/ui/theme';
import { DockClearance, typography } from '@/ui/components';
import { useCallback, useContext, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { listActions, listRatingEntries } from './actionsApi';
import {
  formatActionDate,
  getActionProgress,
  getTodayEntry,
} from './actionStatus';
import { isRatingAction, type RatingAction, type RatingEntry } from './actionTypes';
import { getRatingMetricPresentation } from './ratingMetrics';
import { scheduleSummary } from './actionSchedule';
import { formatActionCadence } from './scheduleFormatting';
import { TodoActionsSections } from './TodoActionsSections';
import { isTodoAction, type TodoAction } from './todoTypes';
import { useMoodiPanel } from '../shell/MoodiPanel';

type ActionOverview = {
  action: RatingAction;
  entries: RatingEntry[];
};

function messageFrom(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : 'Actions could not be loaded.';
}

function entryValue(entry: RatingEntry) {
  return entry.values.mood_value !== null
    ? `${entry.values.mood_value}/10`
    : entry.values.mood_label ?? 'Saved';
}

function TodayActionCard({ overview }: { overview: ActionOverview }) {
  const router = useRouter();
  const presentation = getRatingMetricPresentation('mood');
  const progress = getActionProgress(overview.action);
  const todayEntry = getTodayEntry(overview.entries);
  const callToAction = todayEntry?.status === 'confirmed'
    ? 'View or edit'
    : todayEntry?.status === 'draft'
      ? 'Resume'
      : 'Check in';
  const todayStatus = todayEntry?.status === 'confirmed'
    ? `${presentation.entryFallback} · ${entryValue(todayEntry)}`
    : todayEntry?.status === 'draft'
      ? null
      : 'Ready when you are';

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{presentation.checkInTitle}</Text>
      <Text style={styles.schedule}>{overview.action.schedule ? scheduleSummary({ ...overview.action.schedule, alert: 'off' }) : formatActionCadence(overview.action.settings)}</Text>
      {todayStatus ? <Text style={styles.todayStatus}>{todayStatus}</Text> : null}
      {overview.action.settings.duration_kind !== 'unscheduled' ? <Text style={styles.progressText}>
        {overview.action.settings.duration_kind === 'ongoing'
          ? `Day ${progress.dayNumber}`
          : `Day ${progress.dayNumber} of ${overview.action.settings.duration_days}`}
      </Text> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: '/actions/[actionId]',
            params: { actionId: overview.action.id },
          })
        }
        style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
        <Text style={styles.primaryButtonText}>{callToAction}</Text>
      </Pressable>
    </View>
  );
}

function PastActionCard({ overview }: { overview: ActionOverview }) {
  const router = useRouter();
  const presentation = getRatingMetricPresentation('mood');
  const progress = getActionProgress(overview.action);
  const confirmedCount = overview.entries.filter((entry) => entry.status === 'confirmed').length;

  return (
    <View style={styles.pastCard}>
      <View style={styles.pastCopy}>
        <Text style={styles.pastTitle}>{presentation.checkInTitle}</Text>
        <Text style={styles.pastMeta}>
          {confirmedCount} {confirmedCount === 1 ? 'entry' : 'entries'}
          {progress.endDate ? ` · Ended ${formatActionDate(progress.endDate)}` : ' · Ended'}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: '/actions/[actionId]/history',
            params: { actionId: overview.action.id },
          })
        }
        style={({ pressed }) => [styles.historyButton, pressed && styles.pressed]}>
        <Text style={styles.historyButtonText}>View history</Text>
      </Pressable>
    </View>
  );
}

export function ActionsScreen() {
  const clearance = useContext(DockClearance);
  const router = useRouter();
  const { entryVersion, openTodoAction } = useMoodiPanel();
  const lastLoadedVersion = useRef(entryVersion);
  const [overviews, setOverviews] = useState<ActionOverview[]>([]);
  const [todos, setTodos] = useState<TodoAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const actions = await listActions(undefined, { reuseRecent: false });
      const loaded = await Promise.all(
        actions.filter(isRatingAction).map(async (action) => ({
          action,
          entries: await listRatingEntries(action.id),
        })),
      );
      setOverviews(loaded);
      setTodos(actions.filter(isTodoAction));
    } catch (loadError) {
      setError(messageFrom(loadError));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    const actionsChanged = lastLoadedVersion.current !== entryVersion;
    lastLoadedVersion.current = entryVersion;
    void load(actionsChanged);
  }, [entryVersion, load]));

  const active = overviews.filter(({ action }) => !getActionProgress(action).completed);
  const completed = overviews.filter(({ action }) => getActionProgress(action).completed);

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: clearance }]}
        scrollIndicatorInsets={{ bottom: clearance }}
        refreshControl={
          <RefreshControl
            onRefresh={() => void load(true)}
            refreshing={refreshing}
            tintColor={colors.accent}
          />
        }>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>ACTIONS</Text>
          <Text style={styles.title}>Today</Text>
          <Text style={styles.subtitle}>
            Things you agreed to, ready when you are.
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.accent} style={styles.loading} />
        ) : error ? (
          <View style={styles.messageCard}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void load()}
              style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : overviews.length === 0 && todos.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No Actions yet</Text>
            <Text style={styles.emptyBody}>
              When you and your therapist agree on a task, review it in Session insights. Once
              activated, it will appear here.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.navigate('/sessions')}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>Go to Sessions</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {overviews.length ? <View style={styles.section}>
              <Text style={styles.sectionTitle}>For today</Text>
              {active.length ? (
                active.map((overview) => (
                  <TodayActionCard key={overview.action.id} overview={overview} />
                ))
              ) : (
                <View style={styles.todayEmptyCard}>
                  <Text style={styles.todayEmptyTitle}>Nothing waiting today</Text>
                  <Text style={styles.todayEmptyText}>Your past Actions are available below.</Text>
                </View>
              )}
            </View> : null}
            {completed.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Past</Text>
                {completed.map((overview) => (
                  <PastActionCard key={overview.action.id} overview={overview} />
                ))}
              </View>
            ) : null}
            {todos.length ? <TodoActionsSections actions={todos} onOpen={openTodoAction} /> : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const { colors, control, radius, spacing, type } = theme;

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.background, flex: 1 },
  content: { gap: spacing.large, paddingBottom: spacing.section, paddingHorizontal: spacing.medium, paddingTop: spacing.medium },
  header: { gap: spacing.tiny },
  eyebrow: { ...type.caption, color: colors.accent },
  title: typography.title,
  subtitle: typography.secondary,
  loading: { marginTop: 60 },
  section: { gap: spacing.compact },
  sectionTitle: typography.heading,
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: spacing.small,
    padding: spacing.medium,
  },
  cardTitle: typography.card,
  schedule: typography.caption,
  progressText: typography.caption,
  todayStatus: { ...type.label, color: colors.ink },
  primaryButton: {
    minHeight: control.button,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.lavender,
    borderRadius: radius.button,
    marginTop: 4,
    paddingHorizontal: spacing.compact,
    paddingVertical: spacing.compact,
  },
  primaryButtonText: { ...type.label, color: colors.ink },
  pastCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.small,
    padding: spacing.compact,
  },
  pastCopy: { flex: 1, gap: spacing.tiny },
  pastTitle: typography.card,
  pastMeta: typography.caption,
  historyButton: { minHeight: control.target, minWidth: control.target, justifyContent: 'center', paddingHorizontal: spacing.tiny, paddingVertical: spacing.small },
  historyButtonText: { ...type.label, color: colors.accent },
  todayEmptyCard: { backgroundColor: colors.surface, borderRadius: radius.card, gap: spacing.tiny, padding: spacing.medium },
  todayEmptyTitle: typography.card,
  todayEmptyText: typography.secondary,
  emptyCard: { backgroundColor: colors.soft, borderRadius: radius.card, gap: spacing.small, padding: spacing.medium },
  emptyTitle: typography.heading,
  emptyBody: typography.secondary,
  secondaryButton: {
    minHeight: control.target,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    borderColor: colors.accent,
    borderRadius: radius.small,
    borderWidth: 1,
    paddingHorizontal: spacing.compact,
    paddingVertical: spacing.small,
  },
  secondaryButtonText: { ...type.label, color: colors.accent },
  messageCard: { backgroundColor: colors.surface, borderRadius: radius.card, gap: spacing.small, padding: spacing.medium },
  errorText: typography.error,
  retryButton: { minHeight: control.target, minWidth: control.target, justifyContent: 'center', alignSelf: 'flex-start', paddingVertical: spacing.tiny },
  retryText: { ...type.label, color: colors.accent },
  pressed: { opacity: 0.68 },
});
