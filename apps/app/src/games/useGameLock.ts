import { useCallback, useEffect, useRef, useState } from 'react';
import { getConfig, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import { enterGame, leaveGame } from '../services/gameScreen';
import { setDarkScreen } from '../services/nativePlatform';

let held = 0;
function hold(by: 1 | -1): void {
  held += by;
  getConfig()?.set('swipeBackEnabled', !held);
  document.documentElement.classList.toggle('in-game', held > 0);
}

/**
 * Con la partida abierta sólo se sale con el botón «Salir»: ni el gesto desde la orilla ni el botón de regresar del navegador la cierran.
 * `free` la suelta justo antes de irse.
 */
export function useGameLock(playing: boolean, turns: boolean, dark = false): { asking: boolean; ask(): void; stay(): void; free(): void } {
  const history = useHistory();
  const [visible, setVisible] = useState(true);
  const [asking, setAsking] = useState(false);
  const loose = useRef<() => void>(() => undefined);
  useIonViewWillEnter(() => setVisible(true));
  useIonViewWillLeave(() => setVisible(false));
  // Mientras se ve el resultado la mesa sigue girada; se endereza al salir de la pantalla.
  useEffect(() => { if (!visible) return undefined; enterGame(turns); return leaveGame; }, [visible, turns]);
  useEffect(() => { if (!visible || !dark) return undefined; setDarkScreen(true); return () => setDarkScreen(false); }, [visible, dark]);
  const on = playing && visible;
  useEffect(() => {
    if (!on) return undefined;
    const open = history.block((_, action) => { if (action !== 'POP') return undefined; setAsking(true); return false; });
    hold(1);
    let mine = true;
    const release = () => { if (!mine) return; mine = false; open(); hold(-1); };
    loose.current = release;
    return release;
  }, [on, history]);
  const ask = useCallback(() => setAsking(true), []);
  const stay = useCallback(() => setAsking(false), []);
  const free = useCallback(() => loose.current(), []);
  return { asking, ask, stay, free };
}
