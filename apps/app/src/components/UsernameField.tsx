import { useEffect, useState } from 'react';
import { isUsername, normalizeUsername } from '@vitamate/domain';
import { socialApi } from '../services/social';

export type UsernameStatus = 'empty' | 'short' | 'checking' | 'free' | 'taken' | 'unknown';
const HINTS: Record<UsernameStatus, string> = {
  empty: 'De 3 a 20 letras, números o guion bajo.',
  short: 'Empieza con una letra y usa al menos 3 caracteres.',
  checking: 'Revisando si está libre…',
  free: 'Está libre.',
  taken: 'Ese ya no está disponible. Prueba con otro.',
  // Sin conexión se puede seguir: el servidor vuelve a revisarlo al guardar.
  unknown: 'No pudimos revisarlo ahora. Lo confirmamos al guardar.',
};

export function useUsernameStatus(value: string): UsernameStatus {
  const [checked, setChecked] = useState<{ value: string; status: UsernameStatus }>({ value: '', status: 'empty' });
  useEffect(() => {
    if (!isUsername(value)) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      socialApi.usernameAvailable(value)
        .then((available): UsernameStatus => available ? 'free' : 'taken', (): UsernameStatus => 'unknown')
        .then((status) => { if (!cancelled) setChecked({ value, status }); });
    }, 400);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [value]);
  if (!value) return 'empty';
  if (!isUsername(value)) return 'short';
  return checked.value === value ? checked.status : 'checking';
}

export const canUseUsername = (status: UsernameStatus): boolean => status === 'free' || status === 'unknown';

export function UsernameField({ value, status, onChange }: { value: string; status: UsernameStatus; onChange(value: string): void }) {
  return <label className="field username-field"><span>Username</span>
    <div><b aria-hidden="true">@</b><input type="text" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} maxLength={24} required value={value} onChange={(event) => onChange(normalizeUsername(event.target.value))} placeholder="tu_username" /></div>
    <small className={`is-${status}`} role="status">{HINTS[status]}</small>
  </label>;
}
