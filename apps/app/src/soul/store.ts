/** VITASOUL vive sólo en este dispositivo, cifrado: camino, ánimo y diario nunca se mandan al servidor ni a la IA. */
import { useEffect, useSyncExternalStore } from 'react';
import { EMPTY_VAULT, readVault, type NoteKind, type SoulVault } from '@vitamate/domain/soul';
import { cycleDisk } from '../cycle/disk';

/** El contenido religioso sólo se enseña en las compilaciones de revisión hasta que esté aprobado. */
export const PATH_OPEN = import.meta.env.DEV || import.meta.env.VITE_SOUL_PATH === '1';

export const soulDisk = (user: string) => cycleDisk(`soul-${user}`);
interface State { user: string; vault: SoulVault | null; error: boolean }
let state: State = { user: '', vault: null, error: false };
const listeners = new Set<() => void>();
const emit = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()); };

async function open(user: string, again = false): Promise<void> {
  if (user === state.user && !again) return;
  emit({ user, vault: null, error: false });
  try {
    const vault = readVault(await soulDisk(user).read());
    if (!PATH_OPEN) vault.path = 'secular';
    if (state.user === user) emit({ vault });
  } catch { if (state.user === user) emit({ error: true }); } // Ilegible no es vacío: no se escribe encima.
}

// Una escritura a la vez; si hay varias esperando, sólo importa la última.
let writing: Promise<void> | null = null;
let dirty = false;
function save(): void {
  dirty = true;
  writing ??= (async () => {
    while (dirty) {
      dirty = false;
      const { user, vault } = state;
      if (vault) await soulDisk(user).write(JSON.stringify(vault)).catch(() => emit({ error: true }));
    }
    writing = null;
  })();
}

export const soul = {
  set(change: (vault: SoulVault) => Partial<SoulVault>): void {
    if (!state.vault) return;
    emit({ vault: { ...state.vault, ...change(state.vault) } });
    save();
  },
  note(kind: NoteKind, text: string): void {
    const clean = text.trim();
    if (clean) soul.set((vault) => ({ notes: [{ id: crypto.randomUUID(), at: new Date().toISOString(), kind, text: clean.slice(0, 5_000) }, ...vault.notes] }));
  },
  moment(day: string, which: string): void {
    soul.set((vault) => ({ moments: { ...vault.moments, [day]: [...new Set([...(vault.moments[day] ?? []), which])] } }));
  },
  async erase(): Promise<void> { await writing; await soulDisk(state.user).clear(); emit({ vault: structuredClone(EMPTY_VAULT), error: false }); },
  retry: () => open(state.user, true),
};

export function useSoul(userId: string | null): State {
  const user = userId ?? 'local';
  useEffect(() => { void open(user); }, [user]);
  const current = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => state);
  return current.user === user ? current : { user, vault: null, error: false };
}
