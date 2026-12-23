import { File, Paths } from 'expo-file-system';
import { parseUpcomingSessionSchedule, type UpcomingSessionSchedule } from './upcomingSessionDateTime';
import { isPrivateSession, workspaceStorageKey } from '../demo/workspaceSession.native';
import { privateHistory, savePrivateHistory } from '../demo/privateHistory.native';

function scheduleFile() { return new File(Paths.document, workspaceStorageKey('upcoming-session.json')); }

export async function loadUpcomingSession() {
  if (isPrivateSession()) {
    const value = await (await privateHistory('/schedule')).json();
    return value === null ? null : parseUpcomingSessionSchedule(JSON.stringify(value));
  }
  const file = scheduleFile();
  return file.exists ? parseUpcomingSessionSchedule(await file.text()) : null;
}

export async function saveUpcomingSession(schedule: UpcomingSessionSchedule) {
  if (isPrivateSession()) return savePrivateHistory('/schedule', schedule);
  const file = scheduleFile();
  const temporaryFile = new File(Paths.document, workspaceStorageKey(`upcoming-session-${Date.now()}.tmp`));
  let moved = false;
  try {
    temporaryFile.create({ overwrite: true });
    await temporaryFile.write(JSON.stringify(schedule));
    await temporaryFile.move(file, { overwrite: true });
    moved = true;
  } finally {
    // A successful move changes temporaryFile.uri to the saved file.
    if (!moved && temporaryFile.exists) temporaryFile.delete();
  }
}
