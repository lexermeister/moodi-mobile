import type { CSSProperties } from 'react';
import { StyleSheet } from 'react-native';
import type { AppointmentDateProps } from './AppointmentDate';
import { appointmentDateLabel, appointmentDateParts } from './upcomingSessionDateTime';

/** A real typographic superscript, using the same font and proportion as the native date. */
export function AppointmentDate({ date, style, includeYear = true, alignEnd = false }: AppointmentDateProps) {
  const { month, day, suffix, year } = appointmentDateParts(date, { includeYear });
  const font = StyleSheet.flatten(style);
  const text: CSSProperties = {
    fontSize: font?.fontSize, fontWeight: font?.fontWeight, fontFamily: font?.fontFamily ?? '-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif',
    letterSpacing: font?.letterSpacing, color: font?.color as string | undefined,
    lineHeight: typeof font?.lineHeight === 'number' ? `${font.lineHeight}px` : undefined,
    textAlign: alignEnd ? 'right' : undefined,
  };
  return <span aria-label={appointmentDateLabel(date, { includeYear })} style={text}>
    {month} {day}<sup style={{ fontSize: '0.68em', fontWeight: 'inherit', fontFamily: 'inherit',
      letterSpacing: 0, marginLeft: '0.06em', position: 'relative', top: '-0.34em',
      verticalAlign: 'baseline', lineHeight: 0 }}>{suffix}</sup>
    {year === undefined ? '' : `, ${year}`}
  </span>;
}
