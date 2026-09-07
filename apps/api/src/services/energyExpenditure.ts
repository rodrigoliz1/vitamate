export type ActivityType = 'strength' | 'cardio' | 'mobility' | 'sport' | 'other';

const MET_RULES: Array<{ pattern: RegExp; met: number }> = [
  { pattern: /tenis|tennis/i, met: 7.3 },
  { pattern: /p[aá]del/i, met: 6.0 },
  { pattern: /f[uú]tbol/i, met: 7.0 },
  { pattern: /nataci[oó]n|nadar/i, met: 6.0 },
  { pattern: /correr|carrera|trote/i, met: 7.5 },
  { pattern: /caminata|caminar|caminadora/i, met: 3.5 },
  { pattern: /ciclismo|bicicleta/i, met: 6.0 },
  { pattern: /yoga|movilidad|estiramiento/i, met: 2.5 },
  { pattern: /pesas|fuerza|gimnasio|gym/i, met: 5.0 },
];

const DEFAULT_MET: Record<ActivityType, number> = {
  strength: 5.0,
  cardio: 5.5,
  mobility: 2.5,
  sport: 6.0,
  other: 4.0,
};

export interface EnergyExpenditure {
  activeCalories: number;
  totalCalories: number;
  metValue: number;
  method: 'MET_ACTIVE_V1';
  semantics: 'active_kcal_excludes_resting_energy';
}

export function metForActivity(title: string, activityType: ActivityType): number {
  return MET_RULES.find((rule) => rule.pattern.test(title))?.met ?? DEFAULT_MET[activityType];
}

/** ACSM-compatible MET conversion. `activeCalories` subtracts the 1-MET
 * resting component so dashboards never mix active and total expenditure. */
export function calculateEnergyExpenditure(input: {
  title: string;
  activityType: ActivityType;
  durationMinutes: number;
  weightKg: number;
}): EnergyExpenditure {
  const durationMinutes = Math.max(1, Math.min(1_440, Math.round(input.durationMinutes)));
  const weightKg = Math.max(20, Math.min(500, input.weightKg));
  const metValue = metForActivity(input.title, input.activityType);
  const totalCalories = Math.round((metValue * 3.5 * weightKg * durationMinutes) / 200);
  const activeCalories = Math.round((Math.max(0, metValue - 1) * 3.5 * weightKg * durationMinutes) / 200);
  return { activeCalories, totalCalories, metValue, method: 'MET_ACTIVE_V1', semantics: 'active_kcal_excludes_resting_energy' };
}
