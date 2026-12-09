import { useImperativeHandle, useRef, type CSSProperties } from 'react';
import { theme } from '@/ui/theme';
import { SessionDatePicker } from './SessionDatePicker.web';
import { calendarDateValue, type SessionDateTimeFieldsProps } from './upcomingSessionDateTime';

const clockNumbers = Array.from({ length: 60 }, (_, value) => String(value).padStart(2, '0'));
const hours = clockNumbers.slice(0, 24);

export function SessionDateTimeFields({ ref, schedule, onChange, disabled, dateOnly, dateLabel = 'Date',
  maximumDate }: SessionDateTimeFieldsProps) {
  const dateInput = useRef<HTMLInputElement>(null);
  const hourSelect = useRef<HTMLSelectElement>(null);
  const minuteSelect = useRef<HTMLSelectElement>(null);
  const [savedHour, savedMinute] = schedule.time?.split(':') ?? ['', ''];

  function read() {
    let time = schedule.time;
    if (hourSelect.current && minuteSelect.current) {
      const hour = hourSelect.current.value;
      const minute = minuteSelect.current.value;
      time = hour && minute ? `${hour}:${minute}` : null;
    }

    return { date: dateInput.current?.value ?? schedule.date, time };
  }

  useImperativeHandle(ref, () => ({ read }));

  function reportChange() {
    onChange(read());
  }

  return <div style={fields}>
    {dateOnly ? <label style={field}>
      <span>{dateLabel}</span>
      <input ref={dateInput} type="date" style={input} required
        max={maximumDate ? calendarDateValue(maximumDate) : '9999-12-31'}
        value={schedule.date} disabled={disabled} onInput={reportChange} onChange={reportChange} />
    </label> : <SessionDatePicker label={dateLabel} value={schedule.date} disabled={disabled} fieldStyle={field}
      onSelect={date => onChange({ ...read(), date })} />}
    {dateOnly ? null : <div role="group" aria-label="Time" style={field}>
      <span aria-hidden="true">Time</span>
      <div style={timeControls}>
        <select ref={hourSelect} aria-label="Hour" style={timeSelect} required defaultValue={savedHour}
          disabled={disabled} onChange={reportChange}>
          <option value="">Hour</option>
          {hours.map(hour => <option key={hour} value={hour}>{hour}</option>)}
        </select>
        <select ref={minuteSelect} aria-label="Minute" style={timeSelect} required defaultValue={savedMinute}
          disabled={disabled} onChange={reportChange}>
          <option value="">Minute</option>
          {clockNumbers.map(minute => <option key={minute} value={minute}>{minute}</option>)}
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
const timeControls: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6 };
const timeSelect: CSSProperties = {
  ...input, minHeight: 32, paddingInline: 6, textAlign: 'left', borderRadius: 8,
  border: `1px solid ${theme.colors.line}`, backgroundColor: theme.colors.surface,
};
