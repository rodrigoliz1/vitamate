import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlanFull, ProKind } from '@vitamate/domain/pro';
import { api, type ApiError } from './api';

export interface Draft<T> { title: string; starts: string | null; ends: string | null; reviewOn: string | null; value: T }
/** Borrador con guardado automático, deshacer y aviso si alguien más lo cambió. Nunca pisa: la base compara la revisión. */
export function usePlan<T>(link: string, id: string, kind: ProKind, fresh: () => Draft<T>, isNew: boolean) {
  const [draft, setDraft] = useState<Draft<T> | null>(null), [full, setFull] = useState<PlanFull<T> | null>(null), [error, setError] = useState(''), [status, setStatus] = useState<'saved' | 'dirty' | 'saving' | 'failed' | 'stale'>('saved');
  const rev = useRef<number | null>(null), past = useRef<Draft<T>[]>([]), future = useRef<Draft<T>[]>([]), latest = useRef<Draft<T> | null>(null), saving = useRef<Promise<boolean> | null>(null), dirty = useRef(false), timer = useRef(0);
  const load = useCallback(async () => {
    if (isNew && rev.current === null) { const made = fresh(); latest.current = made; setDraft(made); return; }
    try { const plan = await api.plan({ id }) as unknown as PlanFull<T>; rev.current = plan.rev; setFull(plan); const made = { title: plan.title, starts: plan.starts, ends: plan.ends, reviewOn: plan.reviewOn, value: plan.draft ?? plan.current ?? fresh().value }; latest.current = made; dirty.current = false; past.current = []; future.current = []; setDraft(made); setStatus('saved'); setError(''); }
    catch (problem) { setError((problem as Error).message); }
  }, [id, isNew]);
  useEffect(() => { void load(); }, [load]);
  const save = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current);
    if (saving.current) await saving.current;
    if (!dirty.current || !latest.current) return true;
    const sent = latest.current; dirty.current = false; setStatus('saving');
    saving.current = (async () => {
      try { const answer = await api.savePlan({ id, link, kind, rev: rev.current, title: sent.title.trim() || 'Plan sin nombre', starts: sent.starts, ends: sent.ends, reviewOn: sent.reviewOn, value: sent.value as never }); rev.current = answer.rev; setStatus(dirty.current ? 'dirty' : 'saved'); return true; }
      catch (problem) { dirty.current = true; setStatus((problem as ApiError).code === 'PRO_STALE' ? 'stale' : 'failed'); setError((problem as Error).message); return false; }
    })();
    const done = await saving.current; saving.current = null; return done;
  }, [id, link, kind]);
  const put = useCallback((next: Draft<T>) => { latest.current = next; dirty.current = true; setDraft(next); setStatus((now) => now === 'stale' ? now : 'dirty'); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void save(), 1200); }, [save]);
  const change = useCallback((patch: Partial<Draft<T>>) => { const now = latest.current; if (!now) return; past.current = [...past.current.slice(-60), now]; future.current = []; put({ ...now, ...patch }); }, [put]);
  const undo = useCallback(() => { const back = past.current.pop(); if (back && latest.current) { future.current.push(latest.current); put(back); } }, [put]);
  const redo = useCallback(() => { const next = future.current.pop(); if (next && latest.current) { past.current.push(latest.current); put(next); } }, [put]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => { if (!(event.metaKey || event.ctrlKey)) return; const key = event.key.toLowerCase(), typing = /^(INPUT|TEXTAREA)$/.test((event.target as HTMLElement).tagName); if (key === 's') { event.preventDefault(); void save(); } else if (key === 'z' && !typing) { event.preventDefault(); if (event.shiftKey) redo(); else undo(); } };
    const leave = (event: BeforeUnloadEvent) => { if (dirty.current || saving.current) event.preventDefault(); };
    window.addEventListener('keydown', keys); window.addEventListener('beforeunload', leave);
    return () => { window.removeEventListener('keydown', keys); window.removeEventListener('beforeunload', leave); if (dirty.current) void save(); };
  }, [save, undo, redo]);
  const publish = async () => { if (!await save() || rev.current === null) throw new Error('Guarda el plan antes de publicarlo.'); const answer = await api.publishPlan({ id, rev: rev.current }); rev.current = answer.rev ?? rev.current; await load(); return answer; };
  return { draft, full, error, status, change, undo, redo, save, publish, reload: load };
}
