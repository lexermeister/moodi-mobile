import { useImperativeHandle, useRef, useState, type CSSProperties } from 'react';
import { theme } from '@/ui/theme';
import { SessionDatePicker } from './SessionDatePicker.web';
import { calendarDateValue, parseSessionTime, type SessionDateTimeFieldsProps } from './upcomingSessionDateTime';

export function SessionDateTimeFields({ ref, schedule, onChange, disabled, dateOnly, dateOptional, dateLabel = 'Date',
  maximumDate }: SessionDateTimeFieldsProps) {
  const dateInput = useRef<HTMLInputElement>(null);
  const timeInput = useRef<HTMLInputElement>(null);
  const [initialTime] = useState(schedule.time ?? '');
  const selectedTime = useRef(schedule.time);

  function read() {
    return {
      date: dateInput.current?.value ?? schedule.date,
      time: dateOnly ? schedule.time : parseSessionTime(timeInput.current?.value ?? '') ?? selectedTime.current,
    };
  }

  useImperativeHandle(ref, () => ({
    read() {
      // Commit the active time segment before reading it in the Save handler.
      timeInput.current?.blur();
      return read();
    },
  }));

  function reportTime(input: HTMLInputElement) {
    const value = parseSessionTime(input.value);
    if (value !== null || (input.value === '' && !input.validity.badInput)) {
      selectedTime.current = value;
    }
    onChange(read());
  }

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
    {dateOnly ? null : <label style={field}>
      <span>Time</span>
      <input ref={timeInput} type="time" style={input} required defaultValue={initialTime} disabled={disabled}
        onInput={event => reportTime(event.currentTarget)} onChange={event => reportTime(event.currentTarget)} />
    </label>}
  </div>;
}

const fields: CSSProperties = { display: 'grid', gap: 8 };
const field: CSSProperties = {
  display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', columnGap: 8,
  minHeight: 48, padding: '2px 12px', boxSizing: 'border-box', borderRadius: 12,
  border: `1px solid ${theme.colors.line}`, backgroundColor: theme.colors.background,
  color: theme.colors.ink, fontSize: theme.type.body.fontSize, fontWeight: 600, lineHeight: '20px', fontFamily: 'system-ui, sans-serif',
};
const input: CSSProperties = {
  minHeight: theme.control.target, maxWidth: '100%', paddingBlock: 0, boxSizing: 'border-box', border: 0, background: 'transparent',
  color: theme.colors.accent, font: 'inherit', textAlign: 'right',
};
