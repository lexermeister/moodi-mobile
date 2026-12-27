import { use, useEffect, useLayoutEffect, useRef, type ComponentRef } from 'react';
import { Platform, type View } from 'react-native';
import type { BreathingGuide } from '../actions/BreatheWithMoodi';
import { useMoodiPanel } from './MoodiPanel';
import type { WaveAnswer } from './WaveComposer';
import { FollowEnd } from './WaveTurn';

export type WaveToolProps = {
  /** The chat message this check-in lives in. */
  id: string;
  /** False while it waits as one row and the person talks to Moodi. */
  active: boolean;
  reduceMotion: boolean;
  /** Keeps the rest of the turn in view and in focus as the check-in moves on. */
  onStep: () => void;
  /** Takes over the message box for an answer, or gives it back. */
  onAnswer: (answer: WaveAnswer | null) => void;
  onBreathe: (guide: BreathingGuide | null) => void;
};

const DOUBLE_TAP_MS = 400;

/** The next step's buttons appear where the last ones were, so the second tap of a double tap is dropped. */
export function useSingleTaps() {
  const last = useRef(0);
  return (press: () => void) => () => {
    const now = Date.now();
    if (now - last.current < DOUBLE_TAP_MS) return;
    last.current = now;
    press();
  };
}

/**
 * Tells the panel whether anything was done here, and how to put it away when something else is opened. `leave` resolves
 * to false while the answers are not stored.
 */
export function useToolLife(started: boolean, leave: () => Promise<boolean>) {
  const { setToolStarted, onLeaveTool } = useMoodiPanel();
  useLayoutEffect(() => { setToolStarted(started); }, [setToolStarted, started]);
  useEffect(() => { onLeaveTool(leave); });
  useEffect(() => () => onLeaveTool(null), [onLeaveTool]);
}

/** The pressed control goes with its step. The new question comes into view, and keyboard focus stays in this turn. */
export function useTurnFocus() {
  const turn = useRef<ComponentRef<typeof View>>(null);
  const followEnd = use(FollowEnd);
  function onStep() {
    followEnd();
    if (Platform.OS === 'web' && document.activeElement === document.body) {
      (turn.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
    }
  }
  return { turn, onStep };
}
