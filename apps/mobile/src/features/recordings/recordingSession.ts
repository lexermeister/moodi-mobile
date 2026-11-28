export type RecordingPhase = 'idle' | 'starting' | 'recording' | 'pausing' | 'paused' | 'resuming' | 'stopping';

type Recorder = {
  uri: string | null;
  getStatus(): { durationMillis: number };
  pause(): void;
  record(): void;
  stop(): Promise<void>;
};

/** Owns capture transitions independently of React and persistence. */
export class RecordingSession {
  phase: RecordingPhase = 'idle';
  durationMs = 0;
  private resumeCancelled = false;
  private onPhase: (phase: RecordingPhase) => void;

  constructor(onPhase: (phase: RecordingPhase) => void) {
    this.onPhase = onPhase;
  }

  setPhase(phase: RecordingPhase) {
    if (phase === 'starting') this.durationMs = 0;
    this.phase = phase;
    this.onPhase(phase);
  }

  observeDuration(durationMs: number) {
    if (this.phase === 'recording' && Number.isFinite(durationMs)) {
      this.durationMs = Math.max(this.durationMs, durationMs);
    }
    return this.durationMs;
  }

  get canFinish() {
    return this.phase === 'recording' || this.phase === 'paused';
  }

  /** A paused capture stays paused. A resume being prepared must not start in the background. */
  background() {
    if (this.phase === 'resuming') this.resumeCancelled = true;
    return this.phase === 'recording';
  }

  async pause(recorder: Recorder, releaseKeepAwake: () => Promise<void>) {
    if (this.phase !== 'recording') return;
    this.observeDuration(recorder.getStatus().durationMillis);
    this.setPhase('pausing');
    try {
      recorder.pause();
    } catch (error) {
      this.setPhase('recording');
      throw error;
    }
    // Keep the session reserved until wake-lock cleanup completes.
    try {
      await releaseKeepAwake();
    } finally {
      this.setPhase('paused');
    }
  }

  async resume(
    recorder: Recorder,
    prepare: () => Promise<void>,
    isForeground: () => boolean,
    releaseKeepAwake: () => Promise<void>,
  ) {
    if (this.phase !== 'paused' || !isForeground()) return;
    this.resumeCancelled = false;
    this.setPhase('resuming');
    try {
      await prepare();
      if (this.resumeCancelled || !isForeground()) {
        throw new Error('The session is still paused because Moodi left the foreground.');
      }
      // record() resumes the existing recorder; preparing again would replace its audio.
      recorder.record();
      this.setPhase('recording');
    } catch (error) {
      try {
        await releaseKeepAwake();
      } finally {
        this.setPhase('paused');
      }
      throw error;
    }
  }

  async finish<T>(
    recorder: Recorder,
    finalize: (audio: { sourceUri: string; durationMs: number }) => Promise<T>,
    cleanup: () => Promise<void>,
    event?: { isFinished?: boolean; url?: string | null },
  ): Promise<T | null> {
    if (!this.canFinish) return null;
    const wasRecording = this.phase === 'recording';
    this.setPhase('stopping');
    try {
      const reportedDuration = recorder.getStatus().durationMillis;
      if (wasRecording && Number.isFinite(reportedDuration)) {
        this.durationMs = Math.max(this.durationMs, reportedDuration);
      }
      const durationMs = this.durationMs;
      // Paused recordings also need stop() to flush headers and finalize their audio.
      if (!event?.isFinished) await recorder.stop();
      const sourceUri = event?.url ?? recorder.uri;
      if (!sourceUri) throw new Error('The recorder stopped without returning an audio file.');
      return await finalize({ sourceUri, durationMs });
    } finally {
      try {
        await cleanup();
      } finally {
        this.setPhase('idle');
      }
    }
  }
}
