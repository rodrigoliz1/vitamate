import { daysBetween, shiftDay, type CycleRecords, type Pregnancy } from './model.js';

/** 280 días desde el primer día de la última menstruación (ACOG, opinión 700). Supone ciclos de 28 días; un ultrasonido temprano es más exacto. */
export const PREGNANCY_DAYS = 280;
export const dueFromLastPeriod = (lmp: string): string => shiftDay(lmp, PREGNANCY_DAYS);

export interface Gestation { week: number; day: number; trimester: 1 | 2 | 3; /** Días para la fecha probable; negativo si ya pasó. */ left: number; ratio: number; past: boolean }
export function gestation({ due }: Pick<Pregnancy, 'due'>, today: string): Gestation {
  const left = daysBetween(today, due);
  const total = Math.max(0, PREGNANCY_DAYS - left);
  const week = Math.floor(total / 7);
  return { week, day: total % 7, trimester: week < 14 ? 1 : week < 28 ? 2 : 3, left, ratio: Math.min(1, total / PREGNANCY_DAYS), past: total >= 294 };
}
export const activePregnancy = ({ pregnancies }: Pick<CycleRecords, 'pregnancies'>): Pregnancy | null => pregnancies.filter(({ endedAt }) => !endedAt).at(-1) ?? null;
export const lastBirth = ({ pregnancies }: Pick<CycleRecords, 'pregnancies'>): Pregnancy | null => pregnancies.filter(({ endedAt, ending }) => endedAt && ending === 'birth').at(-1) ?? null;
/** Una fecha probable razonable: ni ya vencida por más de tres semanas ni a más de 40 semanas. */
export const dueError = (due: string, today: string): string | null => { const left = daysBetween(today, due); return left > PREGNANCY_DAYS ? 'Esa fecha queda a más de 40 semanas. Revísala.' : left < -21 ? 'Esa fecha ya pasó hace más de tres semanas. Revísala.' : null; };

/** Desarrollo por semanas de gestación. Fuente: MedlinePlus, «Fetal development» (Biblioteca Nacional de Medicina de EE. UU.). */
const DEVELOPMENT: Array<[until: number, text: string]> = [
  [3, 'Las semanas se cuentan desde tu última menstruación, por eso las primeras dos ocurren antes de la concepción.'],
  [4, 'El embrión se implanta en la pared del útero y empieza a recibir nutrientes de tu sangre.'],
  [5, 'Comienzan a formarse el cerebro, la médula espinal y el corazón. Es una etapa sensible: consulta antes de tomar cualquier medicamento.'],
  [7, 'Aparecen los brotes de brazos y piernas, y el corazón ya late con ritmo regular.'],
  [8, 'Brazos y piernas crecen, y se empiezan a distinguir manos y pies.'],
  [9, 'Ya empezaron a crecer todos los órganos esenciales. Se forman los codos y se ven los dedos de los pies.'],
  [10, 'Los rasgos de la cara son más claros. Al terminar esta semana deja de llamarse embrión y pasa a ser feto.'],
  [14, 'La cara está bien formada, salen las uñas y ya puede cerrar el puño.'],
  [18, 'Los huesos se endurecen, se mueve y se estira, y hace gestos de succión.'],
  [21, 'Ya puede oír. Entre las semanas 16 y 24 se suelen sentir los primeros movimientos.'],
  [22, 'Un vello fino lo cubre por completo y aparecen cejas y pestañas.'],
  [25, 'Empieza a guardar grasa y se desarrollan las vías bajas de los pulmones.'],
  [26, 'Los ojos ya están formados y puede sobresaltarse con ruidos fuertes.'],
  [30, 'El cerebro crece rápido y los párpados se abren y se cierran.'],
  [34, 'Gana peso y hace movimientos rítmicos de respiración, aunque los pulmones siguen madurando.'],
  [37, 'Pesa alrededor de 2.5 kg, tiene horas de sueño definidas y el corazón ya está completo.'],
  [42, 'Puede nacer en cualquier momento. Entre las semanas 37 y 42 es lo habitual.'],
];
export const developmentOf = (week: number): string => (DEVELOPMENT.find(([until]) => week <= until) ?? DEVELOPMENT[DEVELOPMENT.length - 1])[1];

/** Ideas por trimestre para platicar en consulta. No son indicaciones. */
export const TRIMESTER_NOTES: Record<1 | 2 | 3, { title: string; items: string[] }> = {
  1: { title: 'Primer trimestre', items: ['Agenda tu primera consulta prenatal si todavía no la tienes.', 'Lleva una lista de lo que tomas: medicamentos, suplementos y tés.', 'Pregunta por el ácido fólico y los primeros estudios.', 'El cansancio y las náuseas son comunes. Si no retienes líquidos, llama a tu médico.'] },
  2: { title: 'Segundo trimestre', items: ['Pregunta por el ultrasonido que revisa la anatomía del bebé.', 'Pregunta cuándo te toca el estudio de glucosa.', 'Si no has sentido movimientos a las 24 semanas, avisa a tu médico.', 'Es buen momento para platicar qué ejercicio te conviene.'] },
  3: { title: 'Tercer trimestre', items: ['Aprende cómo se mueve tu bebé: su patrón es la mejor referencia.', 'Platica tu plan de parto y cuándo ir al hospital.', 'Pregunta por las vacunas que tocan en estas semanas.', 'Deja lista la maleta y quién te acompaña.'] },
};

/** Cuándo no esperar. Texto informativo fijo: no depende de lo que se registre. */
export const URGENT_SIGNS: Record<'pregnancy' | 'postpartum' | 'cycle', string[]> = {
  pregnancy: ['Sangrado vaginal o salida de líquido', 'El bebé se mueve menos de lo habitual o cambió su patrón', 'Dolor de cabeza intenso, ver luces o hinchazón repentina de cara o manos', 'Dolor fuerte en el abdomen, fiebre o dificultad para respirar'],
  postpartum: ['Sangrado que empapa una toalla en una hora o coágulos grandes', 'Fiebre, o una herida roja, caliente o con pus', 'Dolor en el pecho, falta de aire o una pierna hinchada y dolorosa', 'Dolor de cabeza intenso o cambios en la vista', 'Pensamientos de hacerte daño o de dañar al bebé'],
  cycle: ['Sangrado que empapa una toalla o un tampón cada hora por varias horas', 'Periodos de más de 8 días', 'Más de 90 días sin periodo, sin embarazo ni anticonceptivo que lo explique', 'Sangrado después de un año sin menstruar', 'Dolor que no te deja hacer tu día'],
};
