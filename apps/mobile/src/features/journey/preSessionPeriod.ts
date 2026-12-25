const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const datedYear = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function briefPeriodLabel(start: string, end: string) {
  const endLabel = datedYear.format(new Date(end));
  if (start === end) return endLabel;
  const formatter = start.slice(0, 4) === end.slice(0, 4) ? shortDate : datedYear;
  return `${formatter.format(new Date(start))} – ${endLabel}`;
}
