import { keepLocal } from '../services/keep';
import { useEffect, useState } from 'react';
import { FOOD_ENGLISH, RECIPE_ENGLISH, setUiLanguage, type UiLanguage } from '@vitamate/domain';

export type LanguagePreference = 'system' | UiLanguage;
let dictionary: Record<string, string> = { ...FOOD_ENGLISH, ...RECIPE_ENGLISH };
let loaded: Promise<void> | null = null;
/** El inglés sólo se descarga cuando se usa. */
const loadEnglish = () => (loaded ??= import('../i18n/en').then(({ english }) => { dictionary = { ...dictionary, ...english }; }).catch((error: unknown) => { loaded = null; throw error; }));
const KEY = 'vitamate.language.v1';

function load(): LanguagePreference {
  const value = window.localStorage.getItem(KEY);
  return value === 'es' || value === 'en' ? value : 'system';
}

/** Español e inglés; un iPhone en otro idioma usa inglés. */
function resolve(preference: LanguagePreference): UiLanguage {
  if (preference !== 'system') return preference;
  const preferred = (navigator.languages?.length ? navigator.languages : [navigator.language]).map((tag) => tag.slice(0, 2).toLowerCase());
  return preferred.find((tag): tag is UiLanguage => tag === 'es' || tag === 'en') ?? 'en';
}

async function apply(preference: LanguagePreference): Promise<UiLanguage> {
  const language = resolve(preference);
  if (language === 'en') await loadEnglish().catch(() => undefined);
  setUiLanguage(language, dictionary);
  document.documentElement.lang = language === 'en' ? 'en-US' : 'es-MX';
  return language;
}

/** Se espera antes del primer dibujo, para que no aparezca un instante en el otro idioma. */
export const languageReady = apply(load());

export function useLanguagePreference(): [LanguagePreference, (value: LanguagePreference) => void] {
  const [preference, setPreference] = useState<LanguagePreference>(load);
  const [, setLanguage] = useState<UiLanguage>(() => resolve(load()));

  useEffect(() => {
    const update = () => void apply(load()).then(setLanguage);
    window.addEventListener('languagechange', update);
    window.addEventListener('vitamate:native-resume', update);
    return () => { window.removeEventListener('languagechange', update); window.removeEventListener('vitamate:native-resume', update); };
  }, []);

  const change = (value: LanguagePreference) => {
    keepLocal(KEY, value);
    setPreference(value);
    void apply(value).then(setLanguage);
  };
  return [preference, change];
}
