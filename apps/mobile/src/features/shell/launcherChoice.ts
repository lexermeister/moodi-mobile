/**
 * Whether tapping Moodi offers the waiting check-ins before recording. Decided once, on the tap, so the sheet never
 * swaps under a finger. A session that is starting now always comes first.
 */
export function offersCheckIns({ waiting, loading, sessionStarting }: {
  waiting: number; loading: boolean; sessionStarting: boolean;
}) {
  return !sessionStarting && (loading || waiting > 0);
}
