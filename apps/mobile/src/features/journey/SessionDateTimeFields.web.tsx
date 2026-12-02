import { useImperativeHandle, useRef, type CSSProperties } from 'react';
import { theme } from '@/ui/theme';
import { calendarDateValue, parseSessionDate, parseSessionTime, type SessionDateTimeFieldsProps } from './upcomingSessionDateTime';

export function SessionDateTimeFields({ ref, schedule, onChange, disabled, dateOnly, dateLabel = 'Date',
  maximumDate }: SessionDateTimeFieldsProps) {
  const dateInput = useRef<HTMLInputElement>(null);
  const timeInput = useRef<HTMLInputElement>(null);

  function read() {
    const date = dateInput.current?.value ?? schedule.date;
    return {
      date: dateOnly ? date : parseSessionDate(date) ?? '',
      time: timeInput.current ? parseSessionTime(timeInput.current.value) : schedule.time,
    };
  }

  useImperativeHandle(ref, () => ({ read }));

  function reportChange() {
    onChange(read());
  }

  return <div style={fields}>
    <label style={field}>
      <span>{dateLabel}</span>
      {dateOnly
        ? <input ref={dateInput} type="date" style={input} required
            max={maximumDate ? calendarDateValue(maximumDate) : '9999-12-31'}
            value={schedule.date} disabled={disabled} onInput={reportChange} onChange={reportChange} />
        : <input ref={dateInput} type="text" style={dateStyle} required
            defaultValue={schedule.date.split('-').reverse().join('.')} disabled={disabled}
            placeholder="DD.MM.YYYY" aria-description="Enter the day, month, and four-digit year, in that order."
            autoComplete="off" spellCheck={false} onInput={reportChange} onChange={reportChange} />}
    </label>
    {dateOnly ? null : <label style={field}>
      <span>Time</span>
      <input ref={timeInput} type="text" style={timeStyle} required defaultValue={schedule.time ?? ''} disabled={disabled}
        placeholder="14:30" aria-description="Enter a time, for example 14:30." autoComplete="off" spellCheck={false}
        onInput={reportChange} onChange={reportChange} />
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
const dateStyle: CSSProperties = { ...input, width: '12ch' };
const timeStyle: CSSProperties = { ...input, width: '9ch' };
