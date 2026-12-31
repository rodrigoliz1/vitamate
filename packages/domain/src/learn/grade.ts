import { turnOf } from './parse.js';
import type { Answer, Exercise, Simulation } from './types.js';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Orden en que se enseñan pasos y parejas: revuelto, pero igual cada vez. */
export function learnOrder(id: string, length: number): number[] {
  const order = Array.from({ length }, (_, index) => index);
  for (let index = length - 1; index > 0; index -= 1) {
    const other = turnOf(`${id}:${index}`, index + 1);
    [order[index], order[other]] = [order[other], order[index]];
  }
  // Nunca se presenta ya resuelto.
  if (length > 1 && order.every((value, index) => value === index)) order.push(order.shift()!);
  return order;
}

/** Modelos simplificados: sirven para entender la relación entre variables, no para medir a nadie. */
export const SIMULATIONS: Record<Simulation, { label: string; unit: string; inputs: Array<{ label: string; unit: string; min: number; max: number; step: number; start: number }>; run(values: number[]): number }> = {
  cardiac: { label: 'Gasto cardiaco', unit: 'L/min', inputs: [{ label: 'Latidos por minuto', unit: 'lpm', min: 40, max: 190, step: 5, start: 60 }, { label: 'Sangre por latido', unit: 'ml', min: 50, max: 150, step: 5, start: 70 }], run: ([rate, stroke]) => Math.round(rate * stroke / 100) / 10 },
  volume: { label: 'Volumen de la sesión', unit: 'kg', inputs: [{ label: 'Series', unit: '', min: 1, max: 6, step: 1, start: 1 }, { label: 'Repeticiones', unit: '', min: 1, max: 20, step: 1, start: 5 }, { label: 'Peso', unit: 'kg', min: 5, max: 100, step: 5, start: 20 }], run: ([sets, reps, load]) => sets * reps * load },
  plate: { label: 'Parte del plato con verduras y fruta', unit: '%', inputs: [{ label: 'Verduras y fruta', unit: '', min: 0, max: 6, step: 1, start: 1 }, { label: 'Cereales', unit: '', min: 0, max: 6, step: 1, start: 3 }, { label: 'Proteína', unit: '', min: 0, max: 6, step: 1, start: 2 }], run: ([green, grain, protein]) => green + grain + protein ? Math.round(green / (green + grain + protein) * 100) : 0 },
};

export function grade(exercise: Exercise, answer: Answer | undefined): boolean {
  if (answer === undefined) return false;
  switch (exercise.type) {
    case 'choice': case 'case': case 'fix': case 'fill': case 'chart': return answer === exercise.answer;
    case 'truefalse': return answer === exercise.answer;
    case 'hotspot': return answer === exercise.answer;
    // Para parejas y pasos, la respuesta es el índice original elegido en cada posición.
    case 'match': return Array.isArray(answer) && answer.length === exercise.pairs.length && answer.every((value, index) => value === index);
    case 'order': return Array.isArray(answer) && answer.length === exercise.steps.length && answer.every((value, index) => value === index);
    case 'classify': return Array.isArray(answer) && answer.length === exercise.items.length && answer.every((value, index) => value === exercise.items[index].category);
    case 'short': {
      if (typeof answer !== 'string') return false;
      const text = plain(answer);
      return exercise.keywords.filter((group) => group.some((word) => text.includes(plain(word)))).length >= exercise.min;
    }
    case 'sim': {
      if (!Array.isArray(answer)) return false;
      const model = SIMULATIONS[exercise.sim];
      if (answer.length !== model.inputs.length || answer.some((value, index) => !(value >= model.inputs[index].min && value <= model.inputs[index].max))) return false;
      const result = model.run(answer);
      return result >= exercise.min && result <= exercise.max;
    }
  }
}

/** La solución en palabras, para la retroalimentación. */
export function solution(exercise: Exercise): string {
  switch (exercise.type) {
    case 'choice': case 'case': case 'fix': case 'fill': case 'chart': return exercise.options[exercise.answer];
    case 'truefalse': return exercise.answer ? 'Verdadero' : 'Falso';
    case 'match': return exercise.pairs.map(([a, b]) => `${a}: ${b}`).join(' · ');
    case 'order': return exercise.steps.join(' → ');
    case 'classify': return exercise.categories.map((category, index) => `${category}: ${exercise.items.filter((item) => item.category === index).map((item) => item.text).join(', ')}`).join(' · ');
    case 'hotspot': return '';
    case 'short': return '';
    case 'sim': return `${exercise.min} – ${exercise.max} ${SIMULATIONS[exercise.sim].unit}`;
  }
}
