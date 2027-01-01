import { useEffect, useRef, useState } from 'react';
import type { VitamateSnapshot } from '../data/localRepository';
import { mealFromWatch, watchAvailable, watchBridge, type WatchMealEntry } from '../services/watch';

const KEY = 'vitamate.watch.logged';
const remembered = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } };

/** El reloj guarda sus comidas en el iPhone; aquí entran a la cuenta por el mismo camino que las demás. */
export function useWatch(snapshot: VitamateSnapshot, userId: string | null | undefined, ready: boolean, { addMeal, deleteMeal, selectMealPlanOption }: { addMeal(meal: WatchMealEntry): string; deleteMeal(id: string): void; selectMealPlanOption(slotId: string, index: 0 | 1): void }): { logged: string[]; paired: boolean } {
  const [logged, setLogged] = useState(remembered);
  const [paired, setPaired] = useState(false);
  const latest = useRef(snapshot);
  latest.current = snapshot;

  useEffect(() => {
    if (!watchAvailable) return undefined;
    const ask = () => void watchBridge.paired().then((value) => setPaired(value.paired)).catch(() => undefined);
    const first = window.setTimeout(ask, 1500);
    window.addEventListener('vitamate:native-resume', ask);
    return () => { window.clearTimeout(first); window.removeEventListener('vitamate:native-resume', ask); };
  }, []);

  useEffect(() => {
    if (!watchAvailable || !userId || !ready) return undefined;
    const applied = new Set<string>();
    let live = true;
    const drain = async () => {
      const { items } = await watchBridge.pending().catch(() => ({ items: [] }));
      const mine = items.filter((item) => item.owner === userId && !applied.has(`${item.kind}:${item.id}`));
      if (!live || !mine.length) return;
      let meals = latest.current.meals;
      for (const item of mine) {
        applied.add(`${item.kind}:${item.id}`);
        if (item.kind === 'undo') { deleteMeal(item.id); meals = meals.filter(({ id }) => id !== item.id); continue; }
        if (meals.some(({ id }) => id === item.id)) continue;
        const meal = mealFromWatch(item, { meals, mealPlans: latest.current.mealPlans });
        if (!meal) continue;
        if (meal.choose) selectMealPlanOption(meal.choose.slotId, meal.choose.index);
        addMeal(meal.entry);
        meals = [{ ...meal.entry, createdAt: meal.entry.occurredAt, confirmed: true }, ...meals];
      }
      setLogged((before) => {
        const next = [...new Set([...before, ...mine.map(({ id }) => id)])].slice(-60);
        localStorage.setItem(KEY, JSON.stringify(next));
        return next;
      });
      // Se suelta cuando ya quedó guardado; si la app se cierra antes, vuelve a entrar sin duplicarse.
      window.setTimeout(() => void watchBridge.done({ keys: mine.map(({ kind, id }) => `${kind}:${id}`) }).catch(() => undefined), 1500);
    };
    // También avisa cuando se marca una serie: la barra del entrenamiento escucha lo mismo.
    const news = () => { window.dispatchEvent(new CustomEvent('vitamate:watch')); void drain(); };
    const listener = watchBridge.addListener('watch', news);
    const resume = () => void drain();
    window.addEventListener('vitamate:native-resume', resume);
    resume();
    return () => { live = false; window.removeEventListener('vitamate:native-resume', resume); void listener.then((handle) => handle.remove()).catch(() => undefined); };
  }, [userId, ready, addMeal, deleteMeal, selectMealPlanOption]);

  return { logged, paired };
}
