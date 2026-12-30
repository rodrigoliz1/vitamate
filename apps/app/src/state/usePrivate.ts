import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { intimacyKcal, isAdult, type IntimacyEntry, type IntimacySettings, type SocialPerson } from '@vitamate/domain';
import type { AppPreferences, VitamateSnapshot } from '../data/localRepository';
import { listenLive } from '../services/live';
import { networkApi } from '../services/network';

interface Actions { saveIntimacy(entries: IntimacyEntry[], replace?: boolean): void; deleteIntimacy(id: string | null): void; savePreferences(changes: Partial<AppPreferences>): void }
export interface PrivateLog {
  /** Mayor de edad: sin esto, nada de esta sección existe en la app. */
  adult: boolean; settings: IntimacySettings; entries: IntimacyEntry[]; couples: SocialPerson[]; weightKg: number;
  save(entry: IntimacyEntry): void; remove(id: string | null): void; set(changes: Partial<IntimacySettings>): void; sync(): Promise<void>;
}

/** El registro privado y lo que manda la pareja. Lo que llega se guarda aquí y el servidor borra su copia. */
export function usePrivate(snapshot: VitamateSnapshot, { saveIntimacy, deleteIntimacy, savePreferences }: Actions, ready: boolean): PrivateLog {
  const { profile, intimacy: entries, preferences: { intimacy: settings } } = snapshot;
  const [couples, setCouples] = useState<SocialPerson[]>([]);
  const adult = isAdult(profile);
  const weightKg = profile?.weightKg ?? 70;
  const state = useRef({ adult, on: settings.on, weightKg });
  state.current = { adult, on: settings.on, weightKg };
  const running = useRef(false);
  const again = useRef(false);
  // Cambia al cerrar sesión o apagar el registro: lo que venga de una consulta anterior ya no se guarda.
  const turn = useRef(0);

  const sync = useCallback(async (): Promise<void> => {
    if (!state.current.adult || !state.current.on) return;
    // Si llega algo mientras se consulta, se consulta otra vez al terminar.
    if (running.current) { again.current = true; return; }
    running.current = true;
    const mine = turn.current;
    try {
      do {
        again.current = false;
        const inbox = await networkApi.privateInbox();
        if (mine !== turn.current) return;
        setCouples(inbox.couples);
        if (!inbox.entries.length) continue;
        saveIntimacy(inbox.entries.map(({ id, at, minutes, intensity, person }) => ({ id, at, minutes, intensity, kcal: intimacyKcal(intensity, state.current.weightKg, minutes), protected: null, methods: [], finish: null, next: null, comfort: null, note: '', shared: { id, name: person.name }, createdAt: new Date().toISOString() })), false);
        await networkApi.privateTaken(inbox.entries.map(({ id }) => id));
      } while (again.current);
    } catch { /* Se intenta otra vez al volver a la app. */ } finally { running.current = false; }
  }, [saveIntimacy]);

  const active = ready && adult && settings.on;
  useEffect(() => {
    if (!active) { setCouples([]); return undefined; }
    void sync();
    const resume = () => { if (!document.hidden) void sync(); };
    const stop = listenLive(({ event }) => { if (event === 'private') void sync(); });
    document.addEventListener('visibilitychange', resume);
    return () => { turn.current += 1; stop(); document.removeEventListener('visibilitychange', resume); };
  }, [active, sync]);

  const save = useCallback((entry: IntimacyEntry) => saveIntimacy([entry]), [saveIntimacy]);
  const set = useCallback((changes: Partial<IntimacySettings>) => { state.current.on = changes.on ?? state.current.on; savePreferences({ intimacy: { ...settings, ...changes } }); }, [savePreferences, settings]);
  return useMemo(() => ({ adult, settings, entries, couples, weightKg, save, remove: deleteIntimacy, set, sync }), [adult, settings, entries, couples, weightKg, save, deleteIntimacy, set, sync]);
}
