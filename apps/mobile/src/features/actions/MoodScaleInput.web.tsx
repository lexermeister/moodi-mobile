import { useRef, type PointerEvent } from 'react';

import type { MoodScaleInputProps } from './MoodScaleInput';
import { SCORE_MAX, SCORE_MIN } from './ratingDomain';
import './MoodScaleInput.web.css';

const middle = (SCORE_MIN + SCORE_MAX) / 2;
const dragThreshold = 8;

type Drag = {
  id: number;
  x: number;
  y: number;
  mode: 'pending' | 'slide' | 'scroll';
  score: number | null;
};

export function MoodScaleInput({ label, hint, disabled, value, onChange, trackInset }: MoodScaleInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null);

  function move(event: PointerEvent<HTMLDivElement>, released = false) {
    const current = drag.current;
    if (disabled || !current || current.id !== event.pointerId) return;

    if (current.mode === 'pending') {
      const dx = Math.abs(event.clientX - current.x);
      const dy = Math.abs(event.clientY - current.y);
      if (dy >= dragThreshold && dy >= dx) current.mode = 'scroll';
      else if (dx >= dragThreshold || released) current.mode = 'slide';
    }
    if (current.mode !== 'slide') return;

    const { left, width } = event.currentTarget.getBoundingClientRect();
    const trackWidth = width - 2 * trackInset;
    if (trackWidth <= 0) return;
    const fraction = Math.max(0, Math.min(1, (event.clientX - left - trackInset) / trackWidth));
    const score = Math.round(SCORE_MIN + fraction * (SCORE_MAX - SCORE_MIN));
    if (score === current.score) return;
    current.score = score;
    onChange(score);
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  return (
    <div
      className="moodi-score-control"
      data-disabled={disabled}
      onPointerDown={event => {
        if (disabled || !event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, mode: 'pending', score: value };
        if (event.pointerType === 'mouse') {
          input.current?.focus({ preventScroll: true });
          move(event, true);
        }
      }}
      onPointerMove={move}
      onPointerUp={event => { move(event, true); end(event); }}
      onPointerCancel={end}
      onLostPointerCapture={end}>
      <input
        ref={input}
        aria-label={label}
        aria-description={hint}
        aria-valuetext={value === null ? 'Not rated' : `${value} out of ${SCORE_MAX}`}
        className="moodi-score-input"
        disabled={disabled}
        min={SCORE_MIN}
        max={SCORE_MAX}
        step={1}
        type="range"
        value={value ?? middle}
        onChange={event => onChange(event.currentTarget.valueAsNumber)}
        onKeyDown={event => {
          if (value === null && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            onChange(middle);
          }
        }}
      />
    </div>
  );
}
