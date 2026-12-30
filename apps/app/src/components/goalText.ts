import { formatLoad, formatWeight, type GoalKind, type MeasurementUnits, type PersonalGoal, t } from '@vitamate/domain';

export const GOAL_KINDS: Record<GoalKind, { label: string; hint: string }> = {
  sessions: { label: 'Entrenar', hint: 'Sesiones terminadas desde hoy' },
  mealDays: { label: 'Registrar comidas', hint: 'Días con al menos una comida registrada' },
  streak: { label: 'Mantener una racha', hint: 'Días seguidos con algún registro' },
  load: { label: 'Subir un peso', hint: 'Tu mejor serie en un ejercicio' },
  weight: { label: 'Peso corporal', hint: 'Un cambio gradual, a tu ritmo' },
};

export function goalTitle(goal: Pick<PersonalGoal, 'kind' | 'target' | 'exerciseName'>, units: MeasurementUnits): string {
  if (goal.kind === 'sessions') return t`Terminar ${goal.target} entrenamientos`;
  if (goal.kind === 'mealDays') return t`Registrar comidas ${goal.target} días`;
  if (goal.kind === 'streak') return t`Racha de ${goal.target} días`;
  if (goal.kind === 'load') return t`${goal.exerciseName ?? 'Ejercicio'} con ${formatLoad(goal.target, units.weight)}`;
  return t`Llegar a ${formatWeight(goal.target, units.weight)}`;
}

export function goalValue(goal: Pick<PersonalGoal, 'kind' | 'target'>, value: number, units: MeasurementUnits): string {
  if (goal.kind === 'load') return t`${formatLoad(value, units.weight)} de ${formatLoad(goal.target, units.weight)}`;
  if (goal.kind === 'weight') return t`${formatWeight(value, units.weight)} ahora`;
  return t`${Math.min(value, goal.target)} de ${goal.target}`;
}
