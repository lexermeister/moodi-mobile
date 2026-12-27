/** A therapist-review link is for an isolated guest's fictional demo recording only. */
export function canUseFictionalTherapistReview(workspaces: boolean, privateSession: boolean, demoCase: unknown) {
  return workspaces && !privateSession && Boolean(demoCase);
}

/** Keep the reviewer on the configured Moodi host and never expose private or unrelated URLs. */
export function therapistReviewUrl(value: unknown, base: string | undefined, browserOrigin?: string) {
  if (typeof value !== 'string' || !base) throw new Error('Couldn’t read the fictional review link.');
  const url = new URL(value);
  if (url.origin !== new URL(base, browserOrigin).origin || url.pathname !== '/therapist-review' ||
      url.search || url.username || url.password || !/^#[A-Za-z0-9_-]{43}$/.test(url.hash)) {
    throw new Error('Couldn’t read the fictional review link.');
  }
  return url.href;
}
