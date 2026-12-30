import { useEffect, useState } from 'react';
import { localDateKey } from '@vitamate/domain';

/** La fecha local; cambia sola a medianoche y al volver a una app que quedó abierta desde ayer. */
export function useToday(): string {
  const [today, setToday] = useState(() => localDateKey());
  useEffect(() => {
    let timer = 0;
    const check = () => {
      window.clearTimeout(timer);
      setToday(localDateKey());
      const midnight = new Date();
      midnight.setHours(24, 0, 1, 0);
      timer = window.setTimeout(check, midnight.getTime() - Date.now());
    };
    check();
    window.addEventListener('vitamate:native-resume', check);
    document.addEventListener('visibilitychange', check);
    return () => { window.clearTimeout(timer); window.removeEventListener('vitamate:native-resume', check); document.removeEventListener('visibilitychange', check); };
  }, []);
  return today;
}
