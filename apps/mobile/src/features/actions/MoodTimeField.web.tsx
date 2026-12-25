import { webCompactControl, webDarkControl, webFieldControl } from '@/ui/webFields';
import type { MoodTimeFieldProps } from './MoodTimeField';

export function MoodTimeField({ value, onChange, disabled, dark, compact, optional, label = 'Check-in time' }: MoodTimeFieldProps) {
  return <input aria-label={label} type="time" value={value} required={!optional} disabled={disabled}
    onChange={event => onChange(event.currentTarget.value)}
    style={{ ...webFieldControl, ...(compact && webCompactControl), ...(dark && webDarkControl), width: '100%' }} />;
}
