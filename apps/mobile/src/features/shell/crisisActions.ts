// Only invoked by an explicit button press. Neither action contacts anyone on its own.
export const SUPPORT_TEXT = 'Hey, I’m having a really hard time right now and don’t feel safe being alone. Could you call me or come stay with me? I could really use your support.';

export async function openUaeAmbulance(openDialer: (uri: string) => Promise<unknown>): Promise<boolean> {
  try { await openDialer('tel:998'); return true; }
  catch { return false; }
}

type ShareResult = 'shared' | 'cancelled';
export async function shareSupportMessage(message: string, openShare?: (message: string) => Promise<ShareResult>): Promise<ShareResult | 'edit'> {
  if (!openShare) return 'edit';
  try { return await openShare(message); }
  catch (cause) {
    if (typeof cause === 'object' && cause !== null && 'name' in cause && cause.name === 'AbortError') return 'cancelled';
    return 'edit';
  }
}
