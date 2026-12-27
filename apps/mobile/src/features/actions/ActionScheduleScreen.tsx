import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Page } from '@/ui/components';
import { actionTitle } from './actionPresentation';
import type { ActionScheduleSettings } from './actionSchedule';
import { SavedActionSchedule } from './SavedActionSchedule';

export function ActionScheduleScreen({ actionId }: { actionId: string }) {
  const router = useRouter();
  const [settings, setSettings] = useState<ActionScheduleSettings>();
  return <Page title={settings ? actionTitle(settings.action) : 'Schedule'}
    back={{ label: 'Back', onPress: () => router.back() }}>
    <SavedActionSchedule key={actionId} id={actionId} onSummaryChange={(_, saved) => setSettings(saved)} />
  </Page>;
}
