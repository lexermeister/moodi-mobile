export const demoTranscriptCases = [
  { id: 'low-mood', label: 'Low mood and behavioral activation' },
  { id: 'social-anxiety', label: 'Social anxiety and a behavioral experiment' },
  { id: 'perfectionism', label: 'Perfectionism and repeated checking' },
] as const;

export type DemoTranscriptCase = typeof demoTranscriptCases[number]['id'];

const localHosts = ['127.0.0.1', 'localhost', '[::1]'];

export function canUseDemoTranscripts(platform: string, enabled: string | undefined,
  apiUrl: string | undefined, hostname: string | undefined) {
  if (platform !== 'web' || enabled !== '1' || !hostname) return false;
  try {
    const url = new URL(apiUrl ?? '');
    if (localHosts.includes(hostname)) {
      return localHosts.includes(url.hostname) && ['http:', 'https:'].includes(url.protocol);
    }
    return url.protocol === 'https:' && !localHosts.includes(url.hostname);
  } catch {
    return false;
  }
}
