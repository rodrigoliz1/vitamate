import { localDateKey, type CoachStyle } from '../index.js';

const PHRASES: Record<CoachStyle, string[]> = {
  motivating: [
    'No necesitas ganas. Necesitas empezar; las ganas llegan después.',
    'Lo que repites cuando nadie te ve es lo que se nota después.',
    'Hoy también cuenta, aunque sea poquito.',
    'Tu versión de hace un mes estaría orgullosa de ti.',
    'Un día normal bien hecho vale más que un día perfecto que nunca llega.',
    'Ya sabes hacerlo. Solo falta hacerlo hoy.',
    'La constancia también se entrena.',
    'Cada registro es una promesa que sí cumpliste.',
    'Empieza chiquito, pero empieza hoy.',
    'El cansancio pasa. Saber que cumpliste se queda.',
  ],
  direct: [
    'Haz lo que toca y sigue con tu día.',
    'Menos planear, más empezar.',
    'Una sesión terminada vale más que diez planeadas.',
    'Lo que no registras, lo adivinas.',
    'No busques el momento perfecto. Usa este.',
    'Cumple primero, opina después.',
    'Diez minutos son mejores que cero.',
    'Tu plan funciona si lo usas.',
  ],
  calm: [
    'Ve a tu ritmo, pero ve.',
    'Un paso tranquilo sigue siendo un paso.',
    'Descansar es parte del camino, no una pausa del camino.',
    'Hoy basta con hacer una cosa bien.',
    'Sé paciente: tu cuerpo aprende despacio y recuerda mucho tiempo.',
    'No tienes que compensar ayer. Solo cuidar hoy.',
    'Respira, elige lo siguiente y hazlo con calma.',
    'Volver siempre es una buena decisión.',
  ],
  technical: [
    'La progresión sale de muchas sesiones normales, no de una extraordinaria.',
    'Si registras la carga, puedes progresarla.',
    'La tendencia de varias semanas dice más que el dato de hoy.',
    'Buena técnica primero; el peso la sigue.',
    'Proteína, sueño y constancia explican casi todo.',
    'Una serie a una o dos repeticiones del fallo ya estimula.',
    'El promedio semanal pesa más que un día suelto.',
    'El descanso entre series también es entrenamiento.',
  ],
  brief: ['Hoy sí.', 'Uno más.', 'Empieza.', 'Sigue sumando.', 'Lo de hoy, hoy.', 'Poco, pero siempre.', 'Vas bien. Sigue.', 'Cumple y descansa.'],
};

const hash = (value: string) => [...value].reduce((total, letter) => (Math.imul(total, 31) + letter.charCodeAt(0)) >>> 0, 7);

/** La misma durante todo el día; no repite la de ayer ni la de mañana. */
export function phraseOfDay(style: CoachStyle, date = new Date()): string {
  const list = PHRASES[style] ?? PHRASES.motivating;
  const [year, month, day] = localDateKey(date).split('-').map(Number);
  return list[Math.floor(Date.UTC(year, month - 1, day) / 86_400_000) % list.length];
}

/** Elige una variante estable para que el mismo aviso no suene idéntico cada día. */
export const pick = (options: string[], seed: string): string => options[hash(seed) % options.length];
