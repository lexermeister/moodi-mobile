/** What the demo controls say and offer at each point of Maya's week. Plain data, so tests can read it. */
export type DemoStage = 'no_session' | 'own_recording' | 'review_plan' | 'ready' | 'week_done';
export type DemoReminderKind = 'check_in' | 'practice' | 'activity' | 'todo' | 'session';
export type DemoReminder = { kind: DemoReminderKind; action_id: string | null; at: string };
export type DemoCycle = {
  stage: DemoStage;
  /** How far the server has moved this workspace ahead of real time. */
  offset_seconds: number;
  recording_id: string | null;
  reminders_available: boolean;
  next_reminder: DemoReminder | null;
  /** Check-ins, practices and to-do outcomes that the demo filled in. */
  simulated_ids: string[];
};
export type DemoAction = 'load' | 'advance' | 'simulate' | 'prepare';
export type DemoStep = { text: string; actions: { id: DemoAction; label: string; ready: boolean }[] };

const stages: string[] = ['no_session', 'own_recording', 'review_plan', 'ready', 'week_done'] satisfies DemoStage[];
const reminderNames: Record<DemoReminderKind, string> = {
  check_in: 'Mood check-in', practice: 'Breathing', activity: 'Activity', todo: 'To-do', session: 'Session reminder',
};

export function isDemoCycle(value: unknown): value is DemoCycle {
  const cycle = value as DemoCycle | null;
  return Boolean(cycle) && typeof cycle === 'object' && stages.includes(cycle!.stage) &&
    Number.isFinite(cycle!.offset_seconds) && typeof cycle!.reminders_available === 'boolean' &&
    Array.isArray(cycle!.simulated_ids) && (cycle!.next_reminder === null ||
      (typeof cycle!.next_reminder?.at === 'string' && cycle!.next_reminder.kind in reminderNames));
}

export function demoMoment(date: Date) {
  return date.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Short enough for one line on a notification. The header already shows the date. */
export function demoTime(date: Date) {
  return date.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/**
 * The next thing to do, in the order the story runs. A control is offered only when the server would accept it:
 * nothing moves before the person has reviewed Maya's actions, and nothing moves under an open check-in.
 */
export function demoStep(cycle: DemoCycle, { summarizing = false, checkInOpen = false, ownRecording = false } = {}): DemoStep {
  const upcoming = cycle.next_reminder;
  const move = (ready: boolean): DemoStep['actions'] => [
    { id: 'advance', label: 'Next reminder', ready: ready && Boolean(upcoming) },
    { id: 'simulate', label: 'Simulate the week', ready },
  ];
  // A recording can be on this device before the server has it.
  switch (ownRecording ? 'own_recording' : cycle.stage) {
    case 'own_recording':
      return { text: 'This workspace has a session of your own, so its time stays real. Start over to use these controls.', actions: [] };
    case 'no_session':
      return { text: 'Load Maya’s fictional session. Moodi writes the summary from its transcript.',
        actions: [{ id: 'load', label: 'Load Maya’s session', ready: true }] };
    case 'review_plan':
      return { text: summarizing ? 'Moodi is writing the summary. This can take a minute.'
        : 'Review the summary and confirm Maya’s actions. Time moves only after that.', actions: move(false) };
    case 'ready':
      if (checkInOpen) return { text: 'Finish or close the open check-in first.', actions: move(false) };
      return { text: upcoming ? `Next: ${reminderNames[upcoming.kind]}, ${demoMoment(new Date(upcoming.at))}`
        : cycle.reminders_available ? 'None of Maya’s actions has a reminder coming up.'
          : 'Reminders are turned off on this server.', actions: move(true) };
    case 'week_done':
      return { text: 'The rest of this week is simulated. Anything you logged yourself is kept. Maya’s next session is today.',
        actions: [{ id: 'prepare', label: 'Prepare for the session', ready: !checkInOpen }] };
  }
}

/** Never expose simulated time in a private or standalone workspace. Native demos are opt-in. */
export function demoControlsAllowed({ browser, nativeEnabled, workspaces, privateSession }: {
  browser: boolean; nativeEnabled: boolean; workspaces: boolean; privateSession: boolean;
}) {
  return workspaces && !privateSession && (browser || nativeEnabled);
}

/** A native guest sees the scheduled in-app demo notification, never a normal iOS push preview. */
export function demoReminderAllowed(controls: boolean, offsetSeconds: number | undefined, label: string | undefined) {
  return controls && Boolean(offsetSeconds && label);
}
