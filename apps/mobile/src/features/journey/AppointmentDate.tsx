import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import { appointmentDateLabel, appointmentDateParts } from './upcomingSessionDateTime';

export type AppointmentDateProps = {
  date: Date;
  style?: StyleProp<TextStyle>;
  includeYear?: boolean;
  alignEnd?: boolean;
};

/** Normal letterforms raised beside the day, with the month, comma and year on their regular baseline. */
export function AppointmentDate({ date, style, includeYear = true, alignEnd = false }: AppointmentDateProps) {
  const { fontScale } = useWindowDimensions();
  const { month, day, suffix, year } = appointmentDateParts(date, { includeYear });
  const fontSize = StyleSheet.flatten(style)?.fontSize ?? 14;
  const suffixSize = Math.max(10, Math.round(fontSize * 0.68));
  const raise = Math.max(2, Math.round(fontSize * 0.23 * fontScale));
  return <View accessible accessibilityLabel={appointmentDateLabel(date, { includeYear })}
    style={[styles.date, alignEnd && styles.end]}>
    <Text style={style}>{month}</Text>
    <View style={styles.day}>
      <Text style={style}>{day}</Text>
      <Text style={[style, { fontSize: suffixSize, lineHeight: Math.ceil(suffixSize * 1.2),
        marginLeft: 1, letterSpacing: 0, transform: [{ translateY: -raise }] }]}>{suffix}</Text>
      {year === undefined ? null : <Text style={style}>,</Text>}
    </View>
    {year === undefined ? null : <Text style={style}>{year}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  date: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', flexShrink: 1, columnGap: 4 },
  end: { justifyContent: 'flex-end' },
  day: { flexDirection: 'row', alignItems: 'baseline' },
});
