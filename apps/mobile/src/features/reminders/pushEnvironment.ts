export function watchPushReminder(_open: (id: string) => void): () => void {
  return () => {};
}

/** Only iPhone sends a notification. Other platforms preview the in-app card. */
export const sendTestReminder: (() => Promise<boolean>) | undefined = undefined;
