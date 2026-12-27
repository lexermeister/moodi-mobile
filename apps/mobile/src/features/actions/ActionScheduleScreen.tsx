import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Page } from '@/ui/components';
import { actionTitle } from './actionPresentation';
import { savedSchedule, scheduleSummary, type ActionScheduleSettings } from './actionSchedule';
import { dayInZone, occursOn } from './moodSchedule';
import { SavedActionSchedule } from './SavedActionSchedule';

/** The day Home pointed at, while the saved schedule still includes it. */
function nextLabel(settings: ActionScheduleSettings, day?: string) {
  const schedule = savedSchedule(settings);
  if (!day || !schedule.date) return undefined;
  const instant = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(instant.getTime()) && occursOn(schedule, dayInZone(instant, 'UTC'))
    ? `Next: ${scheduleSummary({ ...schedule, date: day, repeat: null, alert: 'off' })}` : undefined;
}

export function ActionScheduleScreen({ actionId, next }: { actionId: string; next?: string }) {
  const router = useRouter();
  const [settings, setSettings] = useState<ActionScheduleSettings>();
  return <Page title={settings ? actionTitle(settings.action) : 'Schedule'} subtitle={settings && nextLabel(settings, next)}
    back={{ label: 'Back', onPress: () => router.back() }}>
    <SavedActionSchedule key={actionId} id={actionId} onSummaryChange={(_, saved) => setSettings(saved)} />
  </Page>;
}
