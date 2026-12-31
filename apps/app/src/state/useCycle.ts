import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ageOnDate, buildCycle, cycleCoachLines, defaultSettings, editedByHand, healthWrites, isAdult, mergeHealth, planCycleNotices, shiftDay, type CycleDay, type CycleMode, type CycleRecords, type CycleSettings, type CycleView, type RecordKind } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { cycleDisk } from '../cycle/disk';
import { CycleHealth, healthSupported } from '../cycle/health';
import { syncCycleNotices } from '../cycle/notices';
import { cycleRemote } from '../cycle/remote';
import { CycleStore, type ConsentScope, type StoreState } from '../cycle/store';
import { newId } from '../care/actions';
import { useToday } from './today';

export interface CycleAccess {
  /** Terminó de leer lo guardado en este dispositivo. */
  loaded: boolean; unreadable: boolean; adult: boolean;
  /** La cuenta se registró como mujer: se le invita. No activa ni supone nada. */
  invited: boolean;
  today: string; records: CycleRecords; settings: CycleSettings | null; view: CycleView; sync: StoreState['sync'];
  save(kind: RecordKind, key: string, value: unknown): void;
  saveDays(days: CycleDay[]): void;
  /** Con una función, parte de lo último guardado: dos toques seguidos no se pisan. */
  set(changes: Partial<CycleSettings> | ((now: CycleSettings) => Partial<CycleSettings>)): void;
  setMode(mode: CycleMode): void;
  consent(scope: ConsentScope, granted: boolean): void;
  importHealth(): Promise<number>;
  erase(): Promise<void>; refresh(): Promise<void>;
  /** Lo autorizado para VITACOACH; vacío si no hay permiso. */
  coachLines(): string[];
}
const EMPTY: StoreState = { loaded: false, unreadable: false, records: { settings: null, days: new Map(), stages: [], pregnancies: [], events: [], kicks: [], fixes: [] }, sync: 'idle', pending: 0 };
const nothing = () => () => undefined;
const HEALTH_DAYS = 730;

export function useCycle(snapshot: VitamateSnapshot, userId: string | null, ready: boolean): CycleAccess {
  const today = useToday();
  const adult = isAdult(snapshot.profile);
  const [store, setStore] = useState<CycleStore | null>(null);
  const last = useRef<CycleStore | null>(null);
  useEffect(() => {
    if (!userId || !ready) return undefined;
    const mine = new CycleStore(cycleDisk(userId), cycleRemote);
    setStore(mine); last.current = mine;
    const start = () => { if (!document.hidden) void mine.load().then(() => mine.sync()); };
    start();
    document.addEventListener('visibilitychange', start);
    window.addEventListener('online', start);
    window.addEventListener('vitamate:native-resume', start);
    return () => {
      document.removeEventListener('visibilitychange', start); window.removeEventListener('online', start); window.removeEventListener('vitamate:native-resume', start);
      setStore(null); mine.close();
    };
  }, [userId, ready]);
  useEffect(() => { if (!userId) { void last.current?.forget(); last.current = null; } }, [userId]);
  const state = useSyncExternalStore(store?.subscribe ?? nothing, store?.getState ?? (() => EMPTY));
  const { loaded } = state;
  const born = snapshot.profile?.dateOfBirth;
  // La edad sólo se usa aquí, en el teléfono, para el punto de partida: no se guarda con los registros.
  const age = useMemo(() => born ? ageOnDate(born, new Date(`${today}T12:00:00`)) || null : null, [born, today]);
  const records = useMemo<CycleRecords>(() => ({ ...state.records, age }), [state.records, age]);
  const { settings } = records;
  const view = useMemo(() => buildCycle(records, today), [records, today]);
  const latest = useRef({ records, today, adult }); latest.current = { records, today, adult };

  // Se sube un momento después del último cambio.
  useEffect(() => { if (!store || !state.pending) return undefined; const timer = window.setTimeout(() => void store.sync(), 1_200); return () => window.clearTimeout(timer); }, [store, state.pending, records]);
  // Sin sesión, apagado o borrado, no queda ningún aviso.
  useEffect(() => {
    if (ready && !loaded) return undefined;
    const timer = window.setTimeout(() => void syncCycleNotices(ready ? planCycleNotices(records, today) : []), 1_000);
    return () => window.clearTimeout(timer);
  }, [ready, loaded, records, today]);

  const save = useCallback((kind: RecordKind, key: string, value: unknown) => { void store?.put([{ kind, key, value }]); }, [store]);
  const saveDays = useCallback((days: CycleDay[]) => { void store?.put(days.map((day) => ({ kind: 'day' as const, key: day.day, value: editedByHand(latest.current.records.days.get(day.day), day) }))); }, [store]);
  const set = useCallback<CycleAccess['set']>((changes) => { const now = store?.getState().records.settings ?? defaultSettings(latest.current.today); void store?.put([{ kind: 'settings', key: 'me', value: { ...now, ...(typeof changes === 'function' ? changes(now) : changes) } }]); }, [store]);
  const setMode = useCallback((mode: CycleMode) => {
    const { records: now, today: day } = latest.current;
    const open = now.stages.filter(({ to }) => !to).at(-1);
    if (open?.mode === mode) { set({ mode, on: true }); return; }
    void store?.put([
      ...(open ? [{ kind: 'stage' as const, key: open.id, value: { ...open, to: day } }] : []),
      { kind: 'stage', key: newId(), value: { mode, from: day } },
    ]);
    set({ mode, on: true });
  }, [store, set]);
  const consent = useCallback((scope: ConsentScope, granted: boolean) => store?.consent(scope, granted), [store]);

  const importHealth = useCallback(async () => {
    const { records: now, today: day, adult: grown } = latest.current;
    if (!store || !healthSupported || !now.settings?.on || !now.settings.health.read) return 0;
    const { samples } = await CycleHealth.read({ from: shiftDay(day, -HEALTH_DAYS) });
    const days = mergeHealth(store.getState().records, samples, grown).filter((item) => item.day <= day);
    if (days.length) await store.put(days.map((item) => ({ kind: 'day' as const, key: item.day, value: item })));
    return days.length;
  }, [store]);
  const reads = Boolean(settings?.on && settings.health.read);
  useEffect(() => {
    if (!reads || !healthSupported) return undefined;
    const run = () => void importHealth().catch(() => undefined);
    run();
    window.addEventListener('vitamate:native-resume', run);
    return () => window.removeEventListener('vitamate:native-resume', run);
  }, [reads, importHealth]);
  // Salud recibe el estado completo de lo anotado a mano: repetirlo no duplica nada.
  const writes = Boolean(settings?.on && settings.health.write);
  const written = useMemo(() => writes ? JSON.stringify(healthWrites(records, shiftDay(today, -HEALTH_DAYS))) : '', [writes, records, today]);
  useEffect(() => {
    if (!writes || !healthSupported) return undefined;
    const timer = window.setTimeout(() => void CycleHealth.write({ from: shiftDay(latest.current.today, -HEALTH_DAYS), days: JSON.parse(written) as [] }).catch(() => undefined), 3_000);
    return () => window.clearTimeout(timer);
  }, [writes, written]);

  // Si se borró todo desde otro dispositivo, también se quita de Salud lo que este iPhone escribió.
  const wrote = useRef(false);
  useEffect(() => {
    if (!loaded) wrote.current = false; // Otra cuenta u otra sesión: lo de Salud no se toca.
    else if (writes) wrote.current = true;
    else if (wrote.current && healthSupported) { wrote.current = false; if (!settings) void CycleHealth.write({ from: shiftDay(latest.current.today, -HEALTH_DAYS), days: [] }).catch(() => undefined); }
  }, [writes, loaded, settings]);

  const erase = useCallback(async () => {
    const wrote = latest.current.records.settings?.health.write;
    await store?.erase();
    if (wrote && healthSupported) await CycleHealth.write({ from: shiftDay(latest.current.today, -HEALTH_DAYS), days: [] }).catch(() => undefined);
  }, [store]);
  const refresh = useCallback(async () => { await store?.sync(); }, [store]);
  const coachLines = useCallback(() => cycleCoachLines(latest.current.records, latest.current.today), []);

  return useMemo(() => ({ loaded, unreadable: state.unreadable, adult, invited: snapshot.profile?.biologicalSexForCalculation === 'female', today, records, settings, view, sync: state.sync, save, saveDays, set, setMode, consent, importHealth, erase, refresh, coachLines }),
    [loaded, state.unreadable, state.sync, adult, snapshot.profile?.biologicalSexForCalculation, today, records, settings, view, save, saveDays, set, setMode, consent, importHealth, erase, refresh, coachLines]);
}
