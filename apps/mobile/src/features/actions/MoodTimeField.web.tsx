import { theme } from '@/ui/theme';
import type { MoodTimeFieldProps } from './MoodTimeField';

export function MoodTimeField({ value, onChange, disabled, dark, label = 'Check-in time' }: MoodTimeFieldProps) {
  return <input aria-label={label} type="time" value={value} required disabled={disabled}
    onChange={event => onChange(event.currentTarget.value)} style={{ minHeight: theme.control.button, width: '100%', boxSizing: 'border-box',
      borderRadius: theme.radius.button, border: `1px solid ${dark ? theme.colors.panelLine : theme.colors.line}`, padding: `${theme.spacing.small}px ${theme.spacing.compact}px`,
      fontFamily: 'system-ui, sans-serif', fontSize: theme.type.secondary.fontSize, color: dark ? theme.colors.panelText : theme.colors.ink, background: dark ? theme.colors.panelSurface : theme.colors.surface }} />;
}
