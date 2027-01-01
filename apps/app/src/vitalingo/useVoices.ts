import { useEffect, useRef, useState } from 'react';
import { useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import type { LingoLang } from '@vitamate/domain/lingo';
import { tuneFeedback } from '../vitalearn/feedback';
import { release, warm } from './audio';

/** Mientras la pantalla se ve, sus frases están listas para sonar. Al salir, el audio se suelta. */
export function useVoices(lang: LingoLang, texts: string[], slow: string[] = [], hold = true): void {
  const holder = useRef({}).current;
  const [shown, setShown] = useState(true);
  const key = JSON.stringify([texts, slow]);
  useIonViewWillEnter(() => setShown(true));
  useIonViewWillLeave(() => { setShown(false); release(holder); });
  // La lista se compara por lo que dice: cada dibujo trae un arreglo nuevo.
  useEffect(() => { if (shown) warm(lang, texts, slow, hold ? holder : undefined); }, [lang, key, shown, hold]);
  useEffect(() => { if (hold) void tuneFeedback(); return () => release(holder); }, [hold]);
}
