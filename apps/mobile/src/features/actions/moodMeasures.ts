type Scores = { energy_value?: number | null; sleep_quality_value?: number | null; motivation_value?: number | null };

const measures = [['energy_value', 'Energy'], ['sleep_quality_value', 'Sleep quality'], ['motivation_value', 'Motivation']] as const;

/** The scores saved beside mood, such as “Energy 3/10”. A score of 0 is still a score. */
export function otherMeasures(values: Scores) {
  return measures.flatMap(([key, label]) => values[key] == null ? [] : [`${label} ${values[key]}/10`]);
}
