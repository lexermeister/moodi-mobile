import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { theme } from '@/ui/theme';
import { calendarDateValue, localCalendarDate } from './upcomingSessionDateTime';
import { appNow } from '../demo/appClock';
import { AppointmentDate } from './AppointmentDate';

const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const fullDateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
const weekdayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const weekdays = Array.from({ length: 7 }, (_, day) => weekdayLabel.format(new Date(2024, 0, day + 1)));
const arrowOffsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export function SessionDatePicker({ label, value, disabled, onSelect, fieldStyle }: {
  label: string;
  value: string;
  disabled: boolean;
  onSelect: (date: string) => void;
  fieldStyle: CSSProperties;
}) {
  const [activeDate, setActiveDate] = useState<Date | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const activeDay = useRef<HTMLButtonElement>(null);
  const focusDay = useRef(false);
  const calendarId = useId();
  const today = calendarDateValue(appNow());
  const selected = value ? localCalendarDate(value) : null;
  const activeDayValue = activeDate ? calendarDateValue(activeDate) : null;

  useEffect(() => {
    if (focusDay.current && activeDate) {
      focusDay.current = false;
      activeDay.current?.focus();
    }
  }, [activeDate]);

  function close() {
    setActiveDate(null);
    trigger.current?.focus();
  }

  function toggle() {
    if (activeDate) {
      close();
      return;
    }
    focusDay.current = true;
    setActiveDate(selected ?? localCalendarDate(today));
  }

  function changeMonth(offset: number) {
    if (!activeDate) return;
    const next = new Date(activeDate);
    next.setDate(1);
    next.setMonth(next.getMonth() + offset);
    setActiveDate(next);
  }

  function moveDay(event: KeyboardEvent<HTMLButtonElement>, date: Date) {
    const offset = arrowOffsets[event.key];
    if (!offset) return;
    event.preventDefault();
    const next = new Date(date);
    next.setDate(next.getDate() + offset);
    focusDay.current = true;
    setActiveDate(next);
  }

  function select(date: string) {
    onSelect(date);
    close();
  }

  const days = activeDate ? daysInMonth(activeDate) : [];
  const firstColumn = days.length ? (days[0].getDay() + 6) % 7 + 1 : 1;
  return <div>
    <button ref={trigger} type="button" disabled={disabled} aria-expanded={!!activeDate}
      aria-controls={activeDate ? calendarId : undefined}
      aria-label={selected ? `${label}: ${fullDateLabel.format(selected)}` : `${label}: Pick a date`}
      style={{ ...fieldStyle, width: '100%', textAlign: 'left', cursor: disabled ? 'default' : 'pointer' }}
      onClick={toggle}>
      <span>{label}</span>
      <span style={{ color: theme.colors.accent }}>{selected ? <AppointmentDate date={selected} /> : 'Pick a date'} <span aria-hidden="true">▾</span></span>
    </button>
    {activeDate ? <div id={calendarId} role="group" aria-label="Calendar" style={styles.calendar}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}>
      <div style={styles.monthRow}>
        <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)} style={styles.control}>‹</button>
        <span aria-live="polite" style={styles.month}>{monthLabel.format(activeDate)}</span>
        <button type="button" aria-label="Next month" onClick={() => changeMonth(1)} style={styles.control}>›</button>
      </div>
      <div style={styles.grid}>
        {weekdays.map((day, index) => <span key={index} aria-hidden="true" style={styles.weekday}>{day}</span>)}
        {days.map((date, index) => {
          const day = calendarDateValue(date);
          const active = day === activeDayValue;
          return <button key={day} ref={active ? activeDay : undefined} type="button" tabIndex={active ? 0 : -1}
            aria-label={fullDateLabel.format(date)} aria-pressed={day === value}
            aria-current={day === today ? 'date' : undefined}
            onClick={() => select(day)} onKeyDown={event => moveDay(event, date)}
            style={{
              ...styles.control,
              ...(index === 0 ? { gridColumnStart: firstColumn } : {}),
              ...(day === value ? styles.selected : day === today ? styles.today : {}),
            }}>{date.getDate()}</button>;
        })}
      </div>
    </div> : null}
  </div>;
}

function daysInMonth(date: Date): Date[] {
  const end = new Date(date);
  end.setMonth(end.getMonth() + 1, 0);
  return Array.from({ length: end.getDate() }, (_, index) => {
    const day = new Date(date);
    day.setDate(index + 1);
    return day;
  });
}

const styles = {
  calendar: {
    marginTop: 6, padding: 8, border: `1px solid ${theme.colors.line}`,
    borderRadius: 12, backgroundColor: theme.colors.surface, fontFamily: 'system-ui, sans-serif',
  },
  monthRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 },
  month: { color: theme.colors.ink, fontSize: 15, fontWeight: 700, textAlign: 'center' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(7,minmax(0,1fr))', gap: 2 },
  weekday: { textAlign: 'center', color: theme.colors.muted, fontSize: theme.type.caption.fontSize, paddingBlock: 4 },
  control: {
    minWidth: 30, minHeight: theme.control.target, border: '1px solid transparent', borderRadius: 8,
    backgroundColor: 'transparent', color: theme.colors.ink, font: 'inherit', fontSize: 14, cursor: 'pointer',
  },
  today: { borderColor: theme.colors.lavender, color: theme.colors.accent },
  selected: { backgroundColor: theme.colors.accent, color: '#fff', fontWeight: 700 },
} satisfies Record<string, CSSProperties>;
