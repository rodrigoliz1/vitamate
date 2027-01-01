import { keepLocal } from '../services/keep';
import { useEffect, useState } from 'react';
import type { ColorTheme, ThemePreference } from '../config/appFeatures';
import { setNativeTheme } from '../services/nativePlatform';

/** index.html lee la misma clave antes de pintar para no destellar. */
const KEY = 'vitamate.theme-preference.v1';
const query = () => window.matchMedia('(prefers-color-scheme: dark)');

function load(): ThemePreference {
  const value = window.localStorage.getItem(KEY);
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function useThemePreference(): [ThemePreference, (value: ThemePreference) => void] {
  const [preference, setPreference] = useState<ThemePreference>(load);
  const [systemDark, setSystemDark] = useState(() => query().matches);

  useEffect(() => {
    const media = query();
    const update = () => setSystemDark(media.matches);
    media.addEventListener('change', update);
    // El sistema puede cambiar mientras la app está suspendida.
    window.addEventListener('vitamate:native-resume', update);
    return () => { media.removeEventListener('change', update); window.removeEventListener('vitamate:native-resume', update); };
  }, []);

  const theme: ColorTheme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    keepLocal(KEY, preference);
    setNativeTheme(theme);
  }, [theme, preference]);
  return [preference, setPreference];
}
