import { useState, type CSSProperties } from 'react';
import { theme } from '@/ui/theme';
import { webFieldLabel } from '@/ui/webFields';
import type { SchedulePickerRowProps } from './SchedulePickerRow';

/** The real input fills the entire row, so Safari touches its native control directly.
 * Chromium can open its calendar/time popup from any segment with showPicker.
 * Keyboard users focus the same input, with a visible row focus ring.
 */
export function SchedulePickerRow({ kind, title, inputLabel, value, detail, required, disabled, onChange }: SchedulePickerRowProps) {
  const [focused, focus] = useState(false);
  return <div style={group} data-testid={`schedule-picker-${inputLabel}`}>
    <label style={{ ...row, ...(focused ? focusRing : null), ...(disabled ? { opacity: 0.65 } : null) }}>
      <span aria-hidden style={label}>{title}</span>
      <span aria-hidden style={{ ...readout, ...(!value && required ? { color: theme.colors.accent } : null) }}>{detail}</span>
      <span aria-hidden style={chevron}>›</span>
      <input aria-label={inputLabel} type={kind} value={value ?? ''} required={required} disabled={disabled}
        max={kind === 'date' ? '9999-12-31' : undefined}
        style={hitTarget} onFocus={() => focus(true)} onBlur={() => focus(false)}
        onClick={event => {
          // The input itself is the trusted click target, even when showPicker is not implemented.
          try { event.currentTarget.showPicker?.(); } catch { /* Keep the native input's default behavior. */ }
        }}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            try { event.currentTarget.showPicker?.(); } catch { /* Native date/time keyboard controls remain available. */ }
          }
        }}
        onChange={event => {
          if (!event.currentTarget.validity.badInput) onChange(event.currentTarget.value || null);
        }} />
    </label>
    {value && !required ? <button type="button" aria-label={`Clear ${inputLabel.toLowerCase()}`} disabled={disabled}
      style={clear} onClick={() => onChange(null)}>×</button> : null}
  </div>;
}

const group: CSSProperties = { display: 'flex', alignItems: 'center' };
const row: CSSProperties = {
  position: 'relative', display: 'flex', alignItems: 'center', flex: '1 1 auto', minWidth: 0,
  minHeight: theme.control.target, boxSizing: 'border-box', padding: `${theme.spacing.small}px ${theme.spacing.compact}px`,
  gap: theme.spacing.small,
};
const label: CSSProperties = { ...webFieldLabel, flexShrink: 1 };
const readout: CSSProperties = { color: theme.colors.muted, fontSize: theme.type.secondary.fontSize,
  lineHeight: `${theme.type.secondary.lineHeight}px`, fontFamily: webFieldLabel.fontFamily,
  flex: '1 1 auto', minWidth: 0, textAlign: 'right' };
const chevron: CSSProperties = { color: theme.colors.accent, fontSize: 18, lineHeight: '20px' };
const hitTarget: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', boxSizing: 'border-box',
  margin: 0, padding: 0, opacity: 0, fontSize: 16, cursor: 'pointer' };
const focusRing: CSSProperties = { outline: `2px solid ${theme.colors.accent}`, outlineOffset: '-2px', borderRadius: theme.radius.small };
const clear: CSSProperties = { flex: `0 0 ${theme.control.target}px`, minHeight: theme.control.target, background: 'transparent',
  border: 0, color: theme.colors.muted, fontSize: theme.type.section.fontSize, cursor: 'pointer', padding: 0 };
