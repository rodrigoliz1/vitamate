import { useEffect, useState } from 'react';
import { useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import type { LingoLang } from '@vitamate/domain/lingo';
import { hush, release, warm } from './audio';

/** Mientras la pantalla se ve, sus frases están listas para sonar. Al salir, el audio se suelta. */
export function useVoices(lang: LingoLang, texts: string[], slow: string[] = [], hold = true): void {
  const [shown, setShown] = useState(true);
  const key = JSON.stringify([texts, slow]);
  useIonViewWillEnter(() => setShown(true));
  useIonViewWillLeave(() => { setShown(false); if (hold) { hush(); release(); } });
  // La lista se compara por lo que dice: cada dibujo trae un arreglo nuevo.
  useEffect(() => { if (shown) warm(lang, texts, slow, hold); }, [lang, key, shown, hold]);
  useEffect(() => { if (!hold) return undefined; return release; }, [hold]);
}
