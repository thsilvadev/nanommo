/** Conditions retired by the comparator format, still present on saved gambit pages. */
const RETIRED_THRESHOLDS: Record<string, string> = {
  self_hp_below_percent: 'self_hp',
  self_sp_below_percent: 'self_sp',
  foe_hp_below_percent: 'foe_hp',
};

/** The retired foe HP band, as comparator and percent. An unknown or missing band reads as LOW. */
const FOE_HP_BANDS: Record<string, [string, number]> = {
  FULL: ['gt', 99], HIGH: ['gt', 69], MEDIUM: ['gt', 29], LOW: ['lt', 30], CRITICAL: ['lt', 10],
};

function translate(condition: any) {
  if (condition?.id === 'foe_hp_band') {
    const [comparator, value] = FOE_HP_BANDS[condition.params?.band ?? condition.band] ?? FOE_HP_BANDS.LOW;
    return { id: 'foe_hp', params: { comparator, unit: 'percent', value } };
  }
  const id = RETIRED_THRESHOLDS[condition?.id];
  if (!id) return condition;
  return { id, params: { comparator: 'lt', unit: 'percent', value: Number(condition.params?.value ?? condition.value ?? 30) } };
}

/** Translate saved lines on read. Pure: returns the same array when nothing is legacy. */
export function normalizeLegacyGambitLines<T>(lines: T[]): T[] {
  if (!Array.isArray(lines)) return lines;
  let changed = false;
  const result = lines.map((line: any) => {
    if (!line?.conditions?.some((condition: any) => condition?.id === 'foe_hp_band' || RETIRED_THRESHOLDS[condition?.id])) return line;
    changed = true;
    return { ...line, conditions: line.conditions.map(translate) };
  });
  return changed ? result : lines;
}
