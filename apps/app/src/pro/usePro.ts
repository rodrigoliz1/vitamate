import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { exerciseGuide, localDateKey } from '@vitamate/domain';
import { followedPlan, planCovers, withProPlans, type PatientPlan, type ProKind, type ProMine } from '@vitamate/domain/pro';
import type { VitamateSnapshot } from '../data/localRepository';
import { cycleDisk } from '../cycle/disk';
import { useToday } from '../state/today';
import { proRemote } from './api';
import { EMPTY_PRO, ProStore, type Queued, type QueuedCall } from './store';

export interface ProAccess {
  loaded: boolean; mine: ProMine; choices: Record<string, string>; queue: Queued[]; readAt: string | null; syncing: boolean; rejected: string;
  /** El plan profesional que hoy manda en esa categoría, o nulo si se usa el propio. */
  managed: Record<ProKind, PatientPlan | null>;
  choose(slot: string, option: string): void;
  send(call: QueuedCall, body: Queued['body']): Promise<void>;
  refresh(): Promise<void>; dismissRejected(): void;
}
const nothing = () => () => undefined;
const idle = async () => undefined;

export function usePro(userId: string | null, ready: boolean): ProAccess {
  const today = useToday();
  const [store, setStore] = useState<ProStore | null>(null);
  const last = useRef<ProStore | null>(null);
  useEffect(() => {
    if (!userId || !ready) return undefined;
    const mine = new ProStore(cycleDisk(`pro-${userId}`), proRemote, localDateKey);
    setStore(mine); last.current = mine;
    const start = () => { if (!document.hidden) void mine.load().then(() => mine.sync()); };
    start();
    const events = ['online', 'vitamate:native-resume'];
    document.addEventListener('visibilitychange', start);
    for (const name of events) window.addEventListener(name, start);
    return () => { document.removeEventListener('visibilitychange', start); for (const name of events) window.removeEventListener(name, start); setStore(null); mine.close(); };
  }, [userId, ready]);
  useEffect(() => { if (!userId) { void last.current?.forget(); last.current = null; } }, [userId]);
  const state = useSyncExternalStore(store?.subscribe ?? nothing, store?.getState ?? (() => EMPTY_PRO));
  const managed = useMemo(() => {
    const now = (kind: ProKind) => { const plan = followedPlan(state.mine, kind); return plan && planCovers(plan, today) ? plan : null; };
    return { nutrition: now('nutrition'), training: now('training') };
  }, [state.mine, today]);
  const choose = useCallback((slot: string, option: string) => store?.choose(slot, option), [store]);
  const send = useCallback<ProAccess['send']>((call, body) => store ? store.send(call, body) : idle(), [store]);
  const refresh = useCallback(() => store ? store.sync() : idle(), [store]);
  const dismissRejected = useCallback(() => store?.dismissRejected(), [store]);
  return useMemo(() => ({ ...state, managed, choose, send, refresh, dismissRejected }), [state, managed, choose, send, refresh, dismissRejected]);
}

/** La app entera lee este resultado: si alguien sigue un plan profesional, se ve ése; el propio queda intacto debajo. */
export function useManagedSnapshot(own: VitamateSnapshot, store: Pick<ProAccess, 'mine' | 'choices'>, today: string): VitamateSnapshot {
  return useMemo(() => store.mine.plans.length ? withProPlans(own, store.mine, new Date(`${today}T12:00:00`), store.choices, exerciseGuide) : own, [own, store.mine, store.choices, today]);
}
