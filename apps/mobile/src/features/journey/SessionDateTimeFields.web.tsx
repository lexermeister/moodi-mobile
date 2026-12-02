import type { CSSProperties } from 'react';
import { theme } from '@/ui/theme';
import { calendarDateValue, type SessionDateTimeFieldsProps } from './upcomingSessionDateTime';

export function SessionDateTimeFields({ schedule, onChange, disabled, dateOnly, dateLabel = 'Date',
  maximumDate }: SessionDateTimeFieldsProps) {
  return <div style={fields}>
    <label style={field}>
      <span>{dateLabel}</span>
      <input type="date" style={input} required max={maximumDate ? calendarDateValue(maximumDate) : '9999-12-31'} value={schedule.date} disabled={disabled}
        onChange={event => onChange({ ...schedule, date: event.currentTarget.value })} />
    </label>
    {dateOnly ? null : <label style={field}>
      <span>Time</span>
      <input type="time" style={input} required value={schedule.time ?? ''} disabled={disabled}
        onChange={event => onChange({ ...schedule, time: event.currentTarget.value || null })} />
    </label>}
  </div>;
}

const fields: CSSProperties = { display: 'grid', gap: 8 };
const field: CSSProperties = {
  display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', columnGap: 8,
  minHeight: 48, padding: '8px 12px', boxSizing: 'border-box', borderRadius: 12,
  border: `1px solid ${theme.colors.line}`, backgroundColor: theme.colors.background,
  color: theme.colors.ink, fontSize: 15, fontWeight: 600, lineHeight: '20px', fontFamily: 'system-ui, sans-serif',
};
const input: CSSProperties = {
  minHeight: 28, maxWidth: '100%', paddingBlock: 0, boxSizing: 'border-box', border: 0, background: 'transparent',
  color: theme.colors.accent, font: 'inherit', textAlign: 'right',
};
