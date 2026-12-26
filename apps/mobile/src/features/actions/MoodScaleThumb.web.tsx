import type { MoodScaleThumbProps } from './MoodScaleThumb';
import './MoodScaleThumb.web.css';

export function MoodScaleThumb({ appearance, disabled }: MoodScaleThumbProps) {
  return <div className="moodi-score-thumb" data-appearance={appearance} data-disabled={disabled} />;
}
