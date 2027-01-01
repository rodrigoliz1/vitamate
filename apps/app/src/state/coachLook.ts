import { keepLocal } from '../services/keep';
import { useEffect, useState } from 'react';
import cedar from '../assets/coach/cedar.jpg';
import cedarSmall from '../assets/coach/cedar-small.jpg';
import marin from '../assets/coach/marin.jpg';
import marinSmall from '../assets/coach/marin-small.jpg';

/** Cada foto va con su voz en la llamada. */
export type CoachVoice = 'marin' | 'cedar';
export const COACH_LOOKS: Record<CoachVoice, { photo: string; small: string }> = {
  marin: { photo: marin, small: marinSmall },
  cedar: { photo: cedar, small: cedarSmall },
};

const KEY = 'vitamate.coach-look.v1';

export function useCoachLook(): [CoachVoice, (value: CoachVoice) => void] {
  const [voice, setVoice] = useState<CoachVoice>(() => (window.localStorage.getItem(KEY) === 'cedar' ? 'cedar' : 'marin'));
  useEffect(() => { keepLocal(KEY, voice); }, [voice]);
  return [voice, setVoice];
}
