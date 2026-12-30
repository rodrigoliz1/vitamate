import { useEffect, useState } from 'react';
import { FOOD_ENGLISH, RECIPE_ENGLISH, setUiLanguage, type UiLanguage } from '@vitamate/domain';
import { english } from '../i18n/en';

export type LanguagePreference = 'system' | UiLanguage;
const DICTIONARY = { ...FOOD_ENGLISH, ...RECIPE_ENGLISH, ...english };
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

function apply(preference: LanguagePreference): UiLanguage {
  const language = resolve(preference);
  setUiLanguage(language, DICTIONARY);
  document.documentElement.lang = language === 'en' ? 'en-US' : 'es-MX';
  return language;
}

// Antes del primer dibujo, para que no aparezca un instante en el otro idioma.
apply(load());

export function useLanguagePreference(): [LanguagePreference, (value: LanguagePreference) => void] {
  const [preference, setPreference] = useState<LanguagePreference>(load);
  const [, setLanguage] = useState<UiLanguage>(() => resolve(load()));

  useEffect(() => {
    const update = () => setLanguage(apply(load()));
    window.addEventListener('languagechange', update);
    window.addEventListener('vitamate:native-resume', update);
    return () => { window.removeEventListener('languagechange', update); window.removeEventListener('vitamate:native-resume', update); };
  }, []);

  const change = (value: LanguagePreference) => {
    window.localStorage.setItem(KEY, value);
    setLanguage(apply(value));
    setPreference(value);
  };
  return [preference, change];
}
