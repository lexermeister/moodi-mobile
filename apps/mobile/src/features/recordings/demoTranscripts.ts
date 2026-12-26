import type { RecordingMetadata } from './recordingMetadata';

/** The sample the demo week follows. */
export const MAYA = 'low-mood';

export const demoTranscriptCases = [
  { id: MAYA, label: 'Low mood and three small steps' },
  { id: 'social-anxiety', label: 'Social anxiety and a behavioral experiment' },
  { id: 'perfectionism', label: 'Perfectionism and repeated checking' },
] as const;

export const workspaceTranscriptCases = [
  { id: 'mood-check-in', label: 'Daily mood check-in' },
  ...demoTranscriptCases,
] as const;

export type DemoTranscriptCase = typeof workspaceTranscriptCases[number]['id'];

const localHosts = ['127.0.0.1', 'localhost', '[::1]'];

export function canUseDemoTranscripts(platform: string, enabled: string | undefined,
  apiUrl: string | undefined, hostname: string | undefined) {
  if (enabled !== '1') return false;
  try {
    const address = apiUrl?.trim() ?? '';
    const url = new URL(address);
    if (platform === 'ios' || platform === 'android') {
      // The native URL implementation may truncate bracketed IPv6 hostnames.
      const host = /^http:\/\/\[::1\](?=[:/]|$)/i.test(address) ? '[::1]' : url.hostname.toLowerCase();
      const privateNetwork = localHosts.includes(host) || host.endsWith('.local') ||
        /^(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host);
      return Boolean(host) && (url.protocol === 'https:' || (url.protocol === 'http:' && privateNetwork));
    }
    if (platform !== 'web' || !hostname) return false;
    if (localHosts.includes(hostname)) {
      return localHosts.includes(url.hostname) && ['http:', 'https:'].includes(url.protocol);
    }
    return url.protocol === 'https:' && !localHosts.includes(url.hostname);
  } catch {
    return false;
  }
}

export function createDemoRecording(demoCase: DemoTranscriptCase, id: string, createdAt: Date): RecordingMetadata {
  return {
    id, demoCase, fileName: `${id}.demo-session`, createdAt: createdAt.toISOString(),
    durationMs: 0, sizeBytes: 0, processingStatus: 'local',
  };
}
