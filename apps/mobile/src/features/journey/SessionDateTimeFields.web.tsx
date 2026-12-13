import { useImperativeHandle, useRef, useState, type CSSProperties } from 'react';
import { theme } from '@/ui/theme';
import { SessionDatePicker } from './SessionDatePicker.web';
import { calendarDateValue, type SessionDateTimeFieldsProps } from './upcomingSessionDateTime';

const hours = Array.from({ length: 12 }, (_, index) => String(index + 1));
const halfHourMinutes = ['00', '30'];

export function SessionDateTimeFields({ ref, schedule, onChange, disabled, dateOnly, dateOptional, dateLabel = 'Date',
  maximumDate }: SessionDateTimeFieldsProps) {
  const dateInput = useRef<HTMLInputElement>(null);
  const periodSelect = useRef<HTMLSelectElement>(null);
  const hourSelect = useRef<HTMLSelectElement>(null);
  const minuteSelect = useRef<HTMLSelectElement>(null);
  // Keep a saved off-interval minute available while the user edits this appointment.
  const [initialTime] = useState(schedule.time);
  const [initialHour, savedMinute = ''] = initialTime?.split(':') ?? [];
  const savedHour = Number(initialHour);
  const savedPeriod = savedHour < 12 ? 'AM' : 'PM';
  const minutes = savedMinute && !halfHourMinutes.includes(savedMinute)
    ? [...halfHourMinutes, savedMinute].sort()
    : halfHourMinutes;

  function read() {
    const date = dateInput.current?.value ?? schedule.date;
    if (!periodSelect.current || !hourSelect.current || !minuteSelect.current) return { date, time: schedule.time };

    const period = periodSelect.current.value;
    const hour = hourSelect.current.value;
    const minute = minuteSelect.current.value;
    if (!period || !hour || !minute) return { date, time: null };

    const hour24 = Number(hour) % 12 + (period === 'PM' ? 12 : 0);
    return { date, time: `${String(hour24).padStart(2, '0')}:${minute}` };
  }

  useImperativeHandle(ref, () => ({ read }));

  function reportChange() {
    onChange(read());
  }

  return <div style={fields}>
    {dateOnly ? <label style={field}>
      <span>{dateLabel}</span>
      <input ref={dateInput} type="date" style={input} required={!dateOptional}
        max={maximumDate ? calendarDateValue(maximumDate) : '9999-12-31'}
        value={schedule.date} disabled={disabled} onInput={reportChange} onChange={reportChange} />
    </label> : <SessionDatePicker label={dateLabel} value={schedule.date} disabled={disabled} fieldStyle={field}
      onSelect={date => onChange({ ...read(), date })} />}
    {dateOnly ? null : <div role="group" aria-label="Time" style={timeField}>
      <span aria-hidden="true">Time</span>
      <div style={timeControls}>
        <select ref={periodSelect} aria-label="AM/PM" style={timeSelect} required
          defaultValue={initialTime ? savedPeriod : ''} disabled={disabled} onChange={reportChange}>
          <option value="">AM/PM</option>
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </select>
        <select ref={hourSelect} aria-label="Hour" style={timeSelect} required
          defaultValue={initialTime ? String(savedHour % 12 || 12) : ''}
          disabled={disabled} onChange={reportChange}>
          <option value="">Hour</option>
          {hours.map(hour => <option key={hour} value={hour}>{hour}</option>)}
        </select>
        <select ref={minuteSelect} aria-label="Minute" style={timeSelect} required defaultValue={savedMinute}
          disabled={disabled} onChange={reportChange}>
          <option value="">Minute</option>
          {minutes.map(minute => <option key={minute} value={minute}>{minute}</option>)}
        </select>
      </div>
    </div>}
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
const timeField: CSSProperties = { ...field, gridTemplateColumns: 'minmax(0, 1fr)', rowGap: 6 };
const timeControls: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 };
const timeSelect: CSSProperties = {
  ...input, width: '100%', minHeight: 36, paddingInline: 5, fontSize: 14, textAlign: 'left', borderRadius: 8,
  border: `1px solid ${theme.colors.line}`, backgroundColor: theme.colors.surface,
};
