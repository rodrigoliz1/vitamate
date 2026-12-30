import { americanFootball, barbell, baseball, basketball, bicycle, boat, body, bowlingBall, fitness, flash, football, footsteps, golf, handRight, leaf, musicalNotes, tennisball, trailSign, walk, water } from 'ionicons/icons';
import { OUTCOMES, sportOf, t, translate, type SportGroup, type WorkoutSession } from '@vitamate/domain';

const ART: Record<string, string> = {
  tennis: tennisball, padel: tennisball, badminton: tennisball, squash: tennisball, pickleball: tennisball, table_tennis: tennisball, fronton: tennisball, football, basketball, volleyball: basketball, baseball, american_football: americanFootball,
  running: footsteps, walking: walk, hiking: trailSign, cycling: bicycle, spinning: bicycle, swimming: water, surf: water, rowing: boat, gym: barbell, functional: flash, yoga: leaf, pilates: body, dance: musicalNotes, boxing: handRight, martial_arts: body, climbing: trailSign, golf, bowling: bowlingBall,
};
const GROUP_ART: Record<SportGroup, string> = { racket: tennisball, team: football, move: footsteps, water, gym: barbell, other: fitness };
export const sportArt = (key: string): string => ART[key] ?? GROUP_ART[sportOf(key).group];

/** «Con Ana y Beto · Ganaste 6-4», para el historial propio. */
export function sharedLine({ shared }: Pick<WorkoutSession, 'shared'>): string {
  if (!shared) return '';
  const people = shared.with.length > 2 ? t`${shared.with[0]} y ${shared.with.length - 1} más` : shared.with.join(` ${translate('y')} `);
  const result = [shared.outcome ? translate(OUTCOMES[shared.outcome]) : '', shared.score].filter(Boolean).join(' ');
  return [people && t`Con ${people}`, result].filter(Boolean).join(' · ');
}
