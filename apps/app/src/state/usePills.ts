import { useEffect, useRef, useState } from 'react';
import type { VitamateSnapshot } from '../data/localRepository';
import { GLASS, pillPlan } from '../models/pills';
import { forgetAnswers, onPillAnswer, pendingAnswers, pillBoxReady, publishPills, resendPills } from '../services/pills';

interface Actions { logDose(id: string, time: string, day: string, outcome: 'completed' | 'skipped' | null, at?: string): void; addWater(ml: number, at?: string, id?: string): string }
/** Mantiene al iPhone al tanto del pastillero y mete a la cuenta lo que se contestó desde las notificaciones. `owner` es nulo sin sesión e indefinido mientras no se sabe. */
export function usePills(snapshot: VitamateSnapshot, owner: string | null | undefined, { logDose, addWater }: Actions): void {
  const { reminders, reminderLogs, preferences: { discreetPills } } = snapshot;
  const saved = useRef<string[]>([]);
  // iOS descarta lo que se programa sin permiso. Se programa otra vez al darlo aquí o en Configuración.
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!pillBoxReady) return undefined;
    const again = () => { resendPills(); setTurn((count) => count + 1); };
    const names = ['vitamate:pills-allowed', 'vitamate:native-resume'];
    names.forEach((name) => window.addEventListener(name, again));
    return () => names.forEach((name) => window.removeEventListener(name, again));
  }, []);
  useEffect(() => {
    if (owner === undefined) return;
    const done = saved.current;
    saved.current = [];
    // Primero el plan con las respuestas ya guardadas; después se sueltan del teléfono.
    void publishPills(owner ? pillPlan(owner, reminders, reminderLogs, Boolean(discreetPills)) : null).then(() => { window.setTimeout(() => forgetAnswers(done), 1_500); });
  }, [owner, reminders, reminderLogs, discreetPills, turn]);

  useEffect(() => {
    if (!pillBoxReady || !owner) return undefined;
    const applied = new Set<string>();
    let live = true;
    const drain = async () => {
      const mine = (await pendingAnswers()).filter((item) => item.owner === owner && !applied.has(item.id));
      if (!live || !mine.length) return;
      for (const item of mine) {
        applied.add(item.id);
        saved.current.push(item.id);
        logDose(item.reminder, item.time, item.day, item.outcome, item.at);
        if (item.kind === 'water') addWater(GLASS, item.at, item.id);
      }
    };
    const resume = () => void drain();
    const listener = onPillAnswer(resume);
    window.addEventListener('vitamate:native-resume', resume);
    resume();
    return () => { live = false; window.removeEventListener('vitamate:native-resume', resume); void listener?.then((handle) => handle.remove()).catch(() => undefined); };
  }, [owner, logDose, addWater]);
}
