import { File, Paths } from 'expo-file-system';
import { parseUpcomingSessionSchedule, type UpcomingSessionSchedule } from './upcomingSessionDateTime';

const scheduleFile = new File(Paths.document, 'upcoming-session.json');

export async function loadUpcomingSession() {
  return scheduleFile.exists ? parseUpcomingSessionSchedule(await scheduleFile.text()) : null;
}

export async function saveUpcomingSession(schedule: UpcomingSessionSchedule) {
  const temporaryFile = new File(Paths.document, `upcoming-session-${Date.now()}.tmp`);
  let moved = false;
  try {
    temporaryFile.create({ overwrite: true });
    await temporaryFile.write(JSON.stringify(schedule));
    await temporaryFile.move(scheduleFile, { overwrite: true });
    moved = true;
  } finally {
    // A successful move changes temporaryFile.uri to the saved file.
    if (!moved && temporaryFile.exists) temporaryFile.delete();
  }
}
