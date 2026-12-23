/** Conditions retired by the comparator format, still present on saved gambit pages. */
const RETIRED_THRESHOLDS: Record<string, string> = {
  self_hp_below_percent: 'self_hp',
  self_sp_below_percent: 'self_sp',
  foe_hp_below_percent: 'foe_hp',
};

/** Translate saved lines on read. Pure: returns the same array when nothing is legacy. */
export function normalizeLegacyGambitLines<T>(lines: T[]): T[] {
  if (!Array.isArray(lines)) return lines;
  let changed = false;
  const result = lines.map((line: any) => {
    if (!line?.conditions?.some((condition: any) => RETIRED_THRESHOLDS[condition?.id])) return line;
    changed = true;
    return {
      ...line,
      conditions: line.conditions.map((condition: any) => {
        const id = RETIRED_THRESHOLDS[condition?.id];
        if (!id) return condition;
        return { id, params: { comparator: 'lt', unit: 'percent', value: Number(condition.params?.value ?? condition.value ?? 30) } };
      }),
    };
  });
  return changed ? result : lines;
}
