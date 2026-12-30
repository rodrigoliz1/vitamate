import { uiLanguage } from '@vitamate/domain';
import type { LessonState } from '../data/localRepository';

export type Subject = 'nutricion' | 'entrenamiento' | 'sueno' | 'mente' | 'productividad' | 'comunicacion' | 'negocios' | 'finanzas' | 'derecho';
export interface Source { text: string; url?: string }
type Pair = readonly [es: string, en: string];
export interface Lesson { id: string; subject: Subject; title: Pair; hook: Pair; minutes: number; /** Síntesis de un libro: se dice de quién es. */ book?: string; sources: Source[] }

export const SUBJECTS: Record<Subject, { label: string; tone: string }> = {
  nutricion: { label: 'Nutrición', tone: '#5a7a16' }, entrenamiento: { label: 'Entrenamiento', tone: '#b85a24' }, sueno: { label: 'Sueño', tone: '#4c5f9e' },
  mente: { label: 'Mente y hábitos', tone: '#80527c' }, productividad: { label: 'Productividad', tone: '#3b6f80' }, comunicacion: { label: 'Comunicación', tone: '#a5486a' },
  negocios: { label: 'Negocios', tone: '#7d6320' }, finanzas: { label: 'Finanzas', tone: '#2f7458' }, derecho: { label: 'Derecho', tone: '#6b5648' },
};

const doi = (text: string, id: string): Source => ({ text, url: `https://doi.org/${id}` });
const LFT: Source = { text: 'Ley Federal del Trabajo (Cámara de Diputados)', url: 'https://www.diputados.gob.mx/LeyesBiblio/pdf/LFT.pdf' };
const lesson = (id: string, subject: Subject, title: Pair, hook: Pair, sources: Source[], book?: string, minutes = 2): Lesson => ({ id, subject, title, hook, sources, book, minutes });

export const LESSONS: Lesson[] = [
  lesson('etiqueta', 'nutricion', ['Leer una etiqueta en diez segundos', 'Read a label in ten seconds'], ['Sellos, tres ingredientes y una columna.', 'Seals, three ingredients and one column.'], [{ text: 'NOM-051-SCFI/SSA1-2010, etiquetado de alimentos y bebidas, y su acuerdo de 2025 sobre la tercera fase', url: 'https://www.dof.gob.mx/' }]),
  lesson('habitos', 'mente', ['Hábitos que aguantan un mal día', 'Habits that survive a bad day'], ['Lo que sirve cuando se acaban las ganas.', 'What works once motivation runs out.'], [{ text: 'James Clear, Atomic Habits (2018)' }, doi('Lally y otros, European Journal of Social Psychology (2009)', '10.1002/ejsp.674')], 'Atomic Habits, James Clear'),
  lesson('ahorro', 'finanzas', ['Un colchón que sí se junta', 'A cushion you can really build'], ['Separar primero y vivir con el resto.', 'Set aside first, live on the rest.'], [{ text: 'CONDUSEF, educación financiera', url: 'https://www.condusef.gob.mx/' }, { text: 'Elizabeth Warren y Amelia Warren Tyagi, All Your Worth (2005): la división 50, 30 y 20' }]),
  lesson('dormir', 'sueno', ['Dormir bien empieza en la mañana', 'Good sleep starts in the morning'], ['La hora de levantarte manda más que la de acostarte.', 'Your wake-up time matters more than bedtime.'], [doi('Watson y otros, consenso AASM y SRS, Sleep (2015)', '10.5665/sleep.4716'), doi('Drake y otros, cafeína y sueño, Journal of Clinical Sleep Medicine (2013)', '10.5664/jcsm.3170')]),
  lesson('aurelio', 'mente', ['Meditaciones: lo que depende de ti', 'Meditations: what depends on you'], ['El diario de un emperador que intentaba portarse bien.', 'The diary of an emperor trying to behave well.'], [{ text: 'Marco Aurelio, Meditaciones (siglo II). Obra de dominio público', url: 'https://www.gutenberg.org/ebooks/2680' }], 'Marco Aurelio'),
  lesson('proteina', 'nutricion', ['Proteína: cuánta y cuándo', 'Protein: how much and when'], ['El total del día pesa más que la hora.', 'The daily total beats the exact hour.'], [doi('Morton y otros, British Journal of Sports Medicine (2018)', '10.1136/bjsports-2017-097608')]),
  lesson('laboral', 'derecho', ['Lo mínimo que te toca en tu trabajo', 'The minimum your job owes you in Mexico'], ['Vacaciones, aguinaldo y la jornada que ya cambia.', 'Vacation, year-end bonus and changing hours.'], [{ ...LFT, text: `${LFT.text}, artículos 76, 80, 87, 516 y 518` }, { text: 'Cámara de Diputados, reforma de la jornada laboral de 40 horas', url: 'https://comunicacionsocial.diputados.gob.mx/index.php/notilegis/publica-dof-reforma-para-reducir-jornada-laboral-de-48-a-40-horas-semanales-sin-disminucion-salarial-y-de-manera-gradual' }]),
  lesson('negociar', 'comunicacion', ['Negociar sin pelear', 'Negotiate without fighting'], ['La naranja, la cáscara y tu plan si no hay trato.', 'The orange, the peel and your plan if there’s no deal.'], [{ text: 'Roger Fisher y William Ury, Getting to Yes (1981)' }], 'Getting to Yes, Fisher & Ury'),
  lesson('fuerza', 'entrenamiento', ['Un poco más que la semana pasada', 'A little more than last week'], ['Cómo pedirle fuerza al cuerpo sin lastimarlo.', 'How to ask your body for strength without hurting it.'], [doi('Schoenfeld y otros, Journal of Sports Sciences (2017)', '10.1080/02640414.2016.1210197')]),
  lesson('numeros', 'negocios', ['Los números que salvan un negocio', 'The numbers that save a business'], ['Cuánto tienes que vender para no perder.', 'How much you must sell to avoid a loss.'], [{ text: 'U.S. Small Business Administration, punto de equilibrio', url: 'https://www.sba.gov/' }]),
  lesson('profundo', 'productividad', ['Una hora sin interrupciones', 'One hour without interruptions'], ['Por qué un mensaje de cinco segundos cuesta más.', 'Why a five-second message costs more.'], [{ text: 'Cal Newport, Deep Work (2016)' }, doi('Leroy, residuo de atención, Organizational Behavior and Human Decision Processes (2009)', '10.1016/j.obhdp.2009.04.002')], 'Deep Work, Cal Newport'),
  lesson('plato', 'nutricion', ['El plato que no necesita báscula', 'The plate that needs no scale'], ['Mitad, cuarto, cuarto y agua.', 'Half, quarter, quarter and water.'], [{ text: 'Harvard T.H. Chan School of Public Health, El plato para comer saludable', url: 'https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/' }]),
  lesson('credito', 'finanzas', ['La tarjeta, a tu favor', 'Make the card work for you'], ['Lo que cuesta de verdad pagar el mínimo.', 'What paying the minimum really costs.'], [{ text: 'Banco de México, Costo Anual Total', url: 'https://www.banxico.org.mx/CAT/' }, { text: 'CONDUSEF, tarjetas de crédito', url: 'https://www.condusef.gob.mx/' }]),
  lesson('escuchar', 'comunicacion', ['Escuchar de verdad', 'Really listening'], ['Una pregunta que evita la mitad de los pleitos.', 'One question that prevents many arguments.'], [{ text: 'Carl R. Rogers y Richard E. Farson, Active Listening (1957)' }, { text: 'Carl R. Rogers, On Becoming a Person (1961)' }], 'Carl Rogers'),
  lesson('caminar', 'entrenamiento', ['No son diez mil pasos', 'It isn’t ten thousand steps'], ['Los números amables que sí dio la ciencia.', 'The friendlier numbers science did give.'], [doi('Paluch y otros, The Lancet Public Health (2022)', '10.1016/S2468-2667(21)00302-9'), doi('OMS, guías de actividad física (2020)', '10.1136/bjsports-2020-102955')]),
  lesson('lean', 'negocios', ['Prueba tu idea antes de construirla', 'Test your idea before you build it'], ['Que descubrirlo cueste dos semanas y no dos años.', 'Let the discovery cost two weeks, not two years.'], [{ text: 'Eric Ries, The Lean Startup (2011)' }], 'The Lean Startup, Eric Ries'),
  lesson('consumidor', 'derecho', ['Si lo que compraste salió mal', 'When what you bought goes wrong'], ['Cinco reglas de Profeco que resuelven casi todo.', 'Five Mexican consumer rules that solve most problems.'], [{ text: 'Ley Federal de Protección al Consumidor (Cámara de Diputados), artículos 7, 56, 77, 92, 92 Ter y 105', url: 'https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf' }]),
  lesson('seneca', 'mente', ['La vida no es corta', 'Life isn’t short'], ['Séneca y las horas que regalamos.', 'Seneca and the hours we give away.'], [{ text: 'Séneca, Sobre la brevedad de la vida (hacia el año 49). Obra de dominio público' }], 'Séneca'),
  lesson('ultraprocesados', 'nutricion', ['Por qué se comen tan fácil', 'Why they’re so easy to eat'], ['El experimento de las 500 calorías.', 'The 500-calorie experiment.'], [doi('Hall y otros, Cell Metabolism (2019)', '10.1016/j.cmet.2019.05.008')]),
  lesson('inversion', 'finanzas', ['Invertir es más aburrido de lo que parece', 'Investing is duller than it looks'], ['Plazo, variedad, comisiones y paciencia.', 'Time, variety, fees and patience.'], [{ text: 'John C. Bogle, The Little Book of Common Sense Investing (2007)' }, { text: 'CONSAR y CNBV, instituciones autorizadas', url: 'https://www.gob.mx/cnbv' }]),
  lesson('despido', 'derecho', ['Si te despiden en México', 'If you’re dismissed in Mexico'], ['Los primeros días pesan más que el juicio.', 'The first days matter more than the trial.'], [{ ...LFT, text: `${LFT.text}, artículos 48, 50, 162, 518 y 684-B` }]),
  lesson('suntzu', 'negocios', ['El arte de no pelear', 'The art of not fighting'], ['Lo que Sun Tzu decía en realidad.', 'What Sun Tzu was really saying.'], [{ text: 'Sun Tzu, El arte de la guerra. Obra de dominio público', url: 'https://www.gutenberg.org/ebooks/132' }], 'Sun Tzu'),
  lesson('franklin', 'productividad', ['La libreta de Franklin', 'Franklin’s notebook'], ['Una virtud por semana y una derrota con humor.', 'One virtue a week, and a cheerful defeat.'], [{ text: 'Benjamin Franklin, Autobiografía (1791). Obra de dominio público', url: 'https://www.gutenberg.org/ebooks/20203' }], 'Benjamin Franklin'),
];

export const ROUTES: Array<{ id: string; title: Pair; hook: Pair; lessons: string[] }> = [
  { id: 'comer', title: ['Comer mejor sin dieta', 'Eat better without a diet'], hook: ['Del súper al plato', 'From the store to your plate'], lessons: ['etiqueta', 'plato', 'proteina', 'ultraprocesados'] },
  { id: 'dinero', title: ['Tu dinero en orden', 'Your money in order'], hook: ['Primero el colchón, luego lo demás', 'The cushion first, then the rest'], lessons: ['ahorro', 'credito', 'inversion'] },
  { id: 'derechos', title: ['Tus derechos en México', 'Your rights in Mexico'], hook: ['En tu trabajo y al comprar', 'At work and when you buy'], lessons: ['laboral', 'despido', 'consumidor'] },
  { id: 'empezar', title: ['Poner un negocio', 'Start a business'], hook: ['Probar, contar y elegir dónde competir', 'Test, count and choose where to compete'], lessons: ['lean', 'numeros', 'suntzu', 'negociar'] },
  { id: 'calma', title: ['Cabeza en calma', 'A calmer mind'], hook: ['Dos clásicos, buen sueño y un método', 'Two classics, good sleep and a method'], lessons: ['aurelio', 'dormir', 'habitos', 'seneca'] },
];

/** Canales originales. Títulos comprobados en YouTube el 30 de diciembre de 2026. */
export const VIDEOS: Array<{ id: string; title: string; by: string; subject: Subject }> = [
  { id: 'xyQY8a-ng6g', title: 'How the food you eat affects your brain', by: 'TED-Ed, Mia Nacamulli', subject: 'nutricion' },
  { id: '2tM1LFFxeKg', title: 'What makes muscles grow?', by: 'TED-Ed, Jeffrey Siegel', subject: 'entrenamiento' },
  { id: 'gedoSfZvBgE', title: 'The benefits of a good night’s sleep', by: 'TED-Ed, Shai Marcu', subject: 'sueno' },
  { id: 'RcGyVTAoXEU', title: 'How to make stress your friend', by: 'TED, Kelly McGonigal', subject: 'mente' },
  { id: 'iDbdXTMnOmE', title: 'How to manage your time more effectively', by: 'TED-Ed, Brian Christian', subject: 'productividad' },
  { id: 'lEXBxijQREo', title: 'How sugar affects the brain', by: 'TED-Ed, Nicole Avena', subject: 'nutricion' },
  { id: 'wxzc_2c6GMg', title: 'How do carbohydrates impact your health?', by: 'TED-Ed, Richard J. Wood', subject: 'nutricion' },
  { id: 'MMmOLN5zBLY', title: 'The benefits of a bilingual brain', by: 'TED-Ed, Mia Nacamulli', subject: 'comunicacion' },
];

export const say = (pair: Pair): string => pair[uiLanguage() === 'en' ? 1 : 0];
export const findLesson = (id: string): Lesson | undefined => LESSONS.find((item) => item.id === id);

/** La misma durante todo el día, aunque se termine: primero lo que falta por leer. */
export function lessonOfDay(day: string, states: LessonState[]): Lesson {
  const before = new Set(states.filter(({ done }) => done && done.slice(0, 10) < day).map(({ id }) => id));
  const pool = LESSONS.filter(({ id }) => !before.has(id));
  const list = pool.length ? pool : LESSONS;
  return list[Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % list.length];
}

/** Lo que sigue en su ruta o, si no tiene, otra sin leer del mismo tema. */
export function nextLesson(id: string, states: LessonState[]): Lesson | undefined {
  const done = new Set(states.filter((item) => item.done).map((item) => item.id));
  const route = ROUTES.find(({ lessons }) => lessons.includes(id));
  const after = route?.lessons.slice(route.lessons.indexOf(id) + 1).find((item) => !done.has(item));
  const subject = findLesson(id)?.subject;
  return findLesson(after ?? '') ?? LESSONS.find((item) => item.id !== id && item.subject === subject && !done.has(item.id)) ?? LESSONS.find((item) => item.id !== id && !done.has(item.id));
}
