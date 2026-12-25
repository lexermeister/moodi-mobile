import { useImperativeHandle, useRef, useState, type CSSProperties } from 'react';
import { webCompactControl, webDarkControl, webFieldControl, webFieldLabel, webFieldRow } from '@/ui/webFields';
import { theme } from '@/ui/theme';
import { SessionDatePicker } from './SessionDatePicker.web';
import { calendarDateValue, parseSessionTime, type SessionDateTimeFieldsProps } from './upcomingSessionDateTime';

export function SessionDateTimeFields({ ref, schedule, onChange, disabled, dateOnly, dateOptional, compactDate, dark, dateLabel = 'Date',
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

  const control = dark ? { ...field, ...webDarkControl } : field;
  return <div style={fields}>
    {dateOnly ? <label style={compactDate ? webFieldRow : control}>
      <span style={compactDate ? compactLabel : undefined}>{dateLabel}</span>
      <input ref={dateInput} type="date" style={compactDate ? compactInput : { ...input, ...(dark && { color: theme.colors.panelAccent }) }} required={!dateOptional}
        max={maximumDate ? calendarDateValue(maximumDate) : '9999-12-31'}
        value={schedule.date} disabled={disabled} onInput={reportChange} onChange={reportChange} />
    </label> : <SessionDatePicker label={dateLabel} value={schedule.date} disabled={disabled} fieldStyle={control}
      onSelect={date => onChange({ ...read(), date })} />}
    {dateOnly ? null : <label style={control}>
      <span>Time</span>
      <input ref={timeInput} type="time" style={input} required defaultValue={initialTime} disabled={disabled}
        onInput={event => reportTime(event.currentTarget)} onChange={event => reportTime(event.currentTarget)} />
    </label>}
  </div>;
}

const fields: CSSProperties = { display: 'grid', gap: theme.spacing.small };
const field: CSSProperties = {
  ...webFieldControl, ...webFieldLabel,
  display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', columnGap: theme.spacing.small,
  paddingBlock: 1,
};
const input: CSSProperties = {
  minHeight: theme.control.target, minWidth: 0, maxWidth: '100%', paddingBlock: 0, boxSizing: 'border-box',
  border: 0, background: 'transparent', color: theme.colors.accent, font: 'inherit', textAlign: 'right',
};
const compactLabel: CSSProperties = { flex: '1 1 40%' };
const compactInput: CSSProperties = {
  ...webFieldControl, ...webCompactControl, flex: '1 1 52%', minWidth: 132, maxWidth: '100%',
};
