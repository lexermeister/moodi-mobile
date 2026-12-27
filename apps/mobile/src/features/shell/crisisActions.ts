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
export type CrisisSupport = { kind: 'self_harm' | 'urgent_self_harm'; acknowledgment: string; question?: string | null };

export function isCrisisSupport(value: unknown): value is CrisisSupport {
  if (!value || typeof value !== 'object') return false;
  const support = value as Record<string, unknown>;
  return (support.kind === 'self_harm' || support.kind === 'urgent_self_harm') &&
    typeof support.acknowledgment === 'string' && support.acknowledgment.trim().length > 0 &&
    (support.question == null || typeof support.question === 'string');
}

// These are the two fixed messages stored by earlier versions. Never infer urgency from arbitrary prose.
const legacyMessages: Record<CrisisSupport['kind'], string> = {
  self_harm: "I'm glad you told me. Please contact a trusted friend or family member. If nobody is available, seek urgent mental health care. If you might hurt yourself, call emergency services now (UAE ambulance: 998).",
  urgent_self_harm: "I'm glad you told me. Call emergency services now (UAE ambulance: 998). Please also ask a trusted friend or family member to stay with you.",
};

export function moodCrisisSupport(support?: CrisisSupport | null, legacyText?: string | null): CrisisSupport | null {
  if (support) return support;
  const kind = (Object.keys(legacyMessages) as CrisisSupport['kind'][]).find(value => legacyMessages[value] === legacyText);
  return kind ? {
    kind, acknowledgment: 'I’m really sorry things feel this painful right now. Your safety matters, and you don’t have to face this alone.',
  } : null;
}
