import { useEffect, useRef, useState } from 'react';
import { IonToast } from '@ionic/react';

/** Avisa una vez al perder la conexión y otra al recuperarla. Un corte de dos segundos no molesta a nadie. */
export function Offline() {
  const [text, setText] = useState('');
  const told = useRef(false);
  useEffect(() => {
    let timer = 0;
    const check = () => {
      window.clearTimeout(timer);
      if (!navigator.onLine) timer = window.setTimeout(() => { told.current = true; setText('Sin conexión. Lo que registres se guarda aquí y se sube después.'); }, 2_500);
      else if (told.current) { told.current = false; setText('Ya hay conexión.'); }
    };
    check();
    window.addEventListener('online', check); window.addEventListener('offline', check);
    return () => { window.clearTimeout(timer); window.removeEventListener('online', check); window.removeEventListener('offline', check); };
  }, []);
  return <IonToast isOpen={Boolean(text)} message={text} position="top" duration={3_500} onDidDismiss={() => setText('')} />;
}
