/** Avisos inteligentes: cuál mandar, cuándo y con qué palabras. Están escritos de antemano, no cuestan y nunca hablan de salud, peso ni comida. */
export interface StudyFacts { away: number; streak: number; hour: number; reminder: boolean; league: boolean }
export interface NudgePerson {
  user: string; level: 1 | 2 | 3; today: string; hour: number; locale: string | null; name: string | null;
  /** Días de calendario sin abrir la app, a qué hora solía abrirla y hace cuántas horas. */
  away: number; seenHour: number; seenAgo: number;
  lingo: StudyFacts | null; learn: StudyFacts | null;
  /** Horas que alguien lleva esperando su jugada. */
  turn: number | null; stories: number; played: boolean; ran: boolean; social: boolean;
  /** Del más reciente al más viejo. */
  sent: Array<{ kind: string; variant: number; days: number; opened: boolean }>;
}
export type NudgeKind = 'turn' | 'lingo_risk' | 'learn_risk' | 'league' | 'lingo' | 'learn' | 'stories' | 'comeback' | 'discover';
export interface Nudge { kind: NudgeKind; variant: number; path: string; title: string; body: string }
type Text = [title: string, body: string];
type Both = { es: Text[]; en: Text[] };

/** Las etapas de una ausencia: ayer, unos días, una semana, más. */
const stage = (away: number): number => away <= 1 ? 0 : away <= 3 ? 1 : away <= 7 ? 2 : 3;

// {n}: días de racha o cuántos hay. {name}: cómo se llama la persona.
const LINGO: Both[] = [
  { es: [['Pico ya calentó las alas 🐦', 'Una lección corta y tu idioma avanza hoy también.'], ['¿Practicamos?', 'Tres minutos con Pico. Cuentan aunque estés en la fila del súper.'], ['Psst, {name}', 'Pico tiene una lección lista y no sabe guardar secretos.'], ['Tu lección de hoy', 'Está servida. Se enfría.'], ['Pico mira el reloj ⏰', 'A esta hora sueles practicar. Él ya llegó.']],
    en: [['Pico has warmed up his wings 🐦', 'One short lesson and your language moves forward today too.'], ['Shall we practise?', 'Three minutes with Pico. They count even in the supermarket queue.'], ['Psst, {name}', 'Pico has a lesson ready and cannot keep a secret.'], ['Today’s lesson', 'It is served. It is getting cold.'], ['Pico is checking the time ⏰', 'You usually practise now. He is already here.']] },
  { es: [['Pico te extraña 🥺', 'Lleva días volando en círculos. Una lección y se le pasa.'], ['Pico preguntó por ti', 'Le dijimos que traías el día lleno. ¿Le confirmas que vuelves?'], ['Hay un colibrí en la ventana', 'Es Pico. Trae tu lección en el pico, claro.'], ['¿Seguimos donde te quedaste?', 'Tus palabras siguen frescas. Un repaso corto las sostiene.'], ['Pico aprendió a decir «vuelve»', 'En once idiomas. Está insoportable.']],
    en: [['Pico misses you 🥺', 'He has been flying in circles for days. One lesson will fix it.'], ['Pico asked about you', 'We told him you had a busy day. Will you tell him you are coming back?'], ['There is a hummingbird at the window', 'It is Pico. He brought your lesson.'], ['Pick up where you left off?', 'Your words are still fresh. A short review keeps them that way.'], ['Pico learned to say “come back”', 'In eleven languages. He is unbearable.']] },
  { es: [['Pico dejó de cantar 😢', 'Dice que sin ti no le salen los verbos.'], ['¿Te acuerdas de Pico?', 'Él de ti, sí. Te guardó tu lugar en el curso.'], ['Una semana es mucho para un colibrí', 'Vuelve con una lección fácil. Pico pone el entusiasmo.'], ['Tus palabras empiezan a borrarse', 'Un repaso de tres minutos las trae de vuelta.']],
    en: [['Pico stopped singing 😢', 'He says his verbs do not work without you.'], ['Remember Pico?', 'He remembers you. He saved your place in the course.'], ['A week is a long time for a hummingbird', 'Come back with an easy lesson. Pico brings the enthusiasm.'], ['Your words are starting to fade', 'A three-minute review brings them back.']] },
  { es: [['Pico sigue aquí', 'Sin reclamos. Cuando quieras, empezamos con algo fácil.'], ['Una lección y volviste', 'No hay que recuperar nada. Tu avance está completo.'], ['Pico te escribió una carta', 'Dice: «vuelve». Es un colibrí, escribe corto.'], ['Tu idioma te espera', 'Entra a repasar lo que ya sabías. Te vas a sorprender.']],
    en: [['Pico is still here', 'No hard feelings. Whenever you like, we start with something easy.'], ['One lesson and you are back', 'There is nothing to make up for. Your progress is intact.'], ['Pico wrote you a letter', 'It says: “come back”. He is a hummingbird, he writes short.'], ['Your language is waiting', 'Come in and review what you already knew. You will surprise yourself.']] },
];
const LINGO_RISK: Both = {
  es: [['Tu racha de {n} días está en peligro 🔥', 'Una lección corta la salva. Pico sostiene el fuego mientras tanto.'], ['Pico está cuidando tu racha', '{n} días no se tiran así nomás. Te quedan unas horas.'], ['{n} días seguidos. ¿Y hoy?', 'Tres minutos y sigue viva.'], ['Última llamada para tu racha', 'Pico ya se puso el casco de bombero. {n} días en juego.']],
  en: [['Your {n}-day streak is in danger 🔥', 'One short lesson saves it. Pico is holding the fire meanwhile.'], ['Pico is guarding your streak', 'You do not throw {n} days away like that. You have a few hours left.'], ['{n} days in a row. And today?', 'Three minutes keep it alive.'], ['Last call for your streak', 'Pico has put on his firefighter helmet. {n} days at stake.']],
};
const LEARN_RISK: Both = {
  es: [['{n} días aprendiendo', 'No cortes hoy. Una lección de VITALEARN basta.'], ['Tu racha de estudio sigue viva', 'Le faltan cinco minutos de hoy para llegar a mañana.'], ['Antes de que acabe el día', 'Una lección corta y tu racha de {n} días crece.']],
  en: [['{n} days of learning', 'Do not break it today. One VITALEARN lesson is enough.'], ['Your study streak is alive', 'It needs five minutes today to reach tomorrow.'], ['Before the day ends', 'One short lesson and your {n}-day streak grows.']],
};
const LEAGUE: Both = {
  es: [['La liga cierra hoy 🏆', 'Una lección más puede moverte de lugar. Pico ya está viendo la tabla.'], ['Últimas horas de la liga', 'Entra a ver en qué lugar vas y suma unos puntos.']],
  en: [['The league closes today 🏆', 'One more lesson can change your place. Pico is already watching the board.'], ['Final hours of the league', 'Check your place and add a few points.']],
};
const LEARN: Both[] = [
  { es: [['¿Cinco minutos para aprender algo?', 'Tu siguiente lección está lista en VITALEARN.'], ['Hoy toca saber algo nuevo', 'Corto, claro y sin tarea.'], ['Tu curso sigue abierto', 'Continúa justo donde te quedaste.']], en: [['Five minutes to learn something?', 'Your next lesson is ready in VITALEARN.'], ['Time to learn something new', 'Short, clear and no homework.'], ['Your course is open', 'Continue right where you left off.']] },
  { es: [['Tu curso te guarda la página', 'Retómalo con una lección corta.'], ['Lo último que aprendiste se repasa rápido', 'Un par de tarjetas y queda fijo.'], ['¿Retomamos VITALEARN?', 'La siguiente lección toma unos cinco minutos.']], en: [['Your course kept your page', 'Pick it up with one short lesson.'], ['What you learned last is quick to review', 'A couple of cards and it sticks.'], ['Back to VITALEARN?', 'The next lesson takes about five minutes.']] },
  { es: [['Ibas muy bien', 'Te falta menos de lo que crees para terminar tu curso.'], ['Una semana sin estudiar', 'Se arregla con una lección. La más corta también vale.']], en: [['You were doing great', 'You are closer to finishing your course than you think.'], ['A week without studying', 'One lesson fixes it. The shortest one counts too.']] },
  { es: [['Tu curso sigue donde lo dejaste', 'Cuando quieras, aquí está tu siguiente lección.'], ['Aprender no caduca', 'Vuelve con un repaso breve.']], en: [['Your course is where you left it', 'Whenever you like, your next lesson is here.'], ['Learning does not expire', 'Come back with a brief review.']] },
];
const TURN: Both = {
  es: [['Te toca jugar ♟️', 'Tu rival lleva {n} h esperando tu jugada.'], ['Alguien mira el tablero', 'Es tu turno desde hace {n} h. ¿Ya sabes qué mover?'], ['Tu rival ya se hizo un café', 'Sigue siendo tu turno.']],
  en: [['Your move ♟️', 'Your opponent has been waiting for {n} h.'], ['Someone is staring at the board', 'It has been your turn for {n} h. Do you know your move?'], ['Your opponent made coffee', 'It is still your turn.']],
};
const STORIES: Both = {
  es: [['Tus amistades subieron historias', 'Tienes {n} sin ver. Se van en menos de 24 horas.'], ['¿Qué andan haciendo tus amistades?', 'Hay {n} historias nuevas.']],
  en: [['Your friends posted stories', 'You have {n} unseen. They are gone in under 24 hours.'], ['What are your friends up to?', 'There are {n} new stories.']],
};
const COMEBACK: Both[] = [
  { es: [['{name}, ¿cómo va tu día?', 'Pasa un minuto por VITAMATE y deja anotado lo que llevas.'], ['Ayer no te vimos', 'Hoy con una cosa basta. Tú eliges cuál.'], ['Tu día sigue abierto', 'Anota algo pequeño y cuenta.']], en: [['{name}, how is your day?', 'Stop by VITAMATE for a minute and log what you have so far.'], ['We missed you yesterday', 'One thing is enough today. You choose which.'], ['Your day is still open', 'Log something small and it counts.']] },
  { es: [['Te extrañamos, {name}', 'VITAMATE está muy ordenado sin ti. Ven a moverle algo.'], ['¿Nos vemos hoy?', 'Un vaso de agua, una caminata, una lección. Lo que te quede a la mano.'], ['Tu lugar está apartado', 'Entra y sigue donde te quedaste.']], en: [['We miss you, {name}', 'VITAMATE is far too tidy without you. Come and move something.'], ['See you today?', 'A glass of water, a walk, a lesson. Whatever is within reach.'], ['Your seat is saved', 'Come in and continue where you left off.']] },
  { es: [['Ya se siente tu ausencia', 'Cinco minutos hoy y retomas el ritmo.'], ['¿Empezamos con algo fácil?', 'Nada de ponerse al corriente. Sólo lo de hoy.'], ['{name}, seguimos contigo', 'Tu avance está guardado, completo.']], en: [['It is quiet without you', 'Five minutes today and you are back in rhythm.'], ['Shall we start with something easy?', 'No catching up. Just today.'], ['{name}, we are still with you', 'Your progress is saved, all of it.']] },
  { es: [['Cuando quieras volver', 'Aquí está todo como lo dejaste.'], ['¿Le damos otra oportunidad?', 'Hoy, sólo una cosa. Mañana vemos.'], ['Ha pasado un rato, {name}', 'Hay novedades. Entra a verlas.']], en: [['Whenever you want to come back', 'Everything is as you left it.'], ['Shall we give it another go?', 'Just one thing today. Tomorrow we will see.'], ['It has been a while, {name}', 'There is news. Come and see.']] },
];
/** Lo que todavía no prueba, de una cosa a la vez. */
const DISCOVER: Array<{ path: string; fresh(person: NudgePerson): boolean; es: Text; en: Text }> = [
  { path: '/vitalingo', fresh: (person) => !person.lingo, es: ['Hay un colibrí que quiere conocerte 🐦', 'Se llama Pico y enseña once idiomas en lecciones cortas.'], en: ['A hummingbird wants to meet you 🐦', 'His name is Pico and he teaches eleven languages in short lessons.'] },
  { path: '/juegos', fresh: (person) => !person.played, es: ['¿Una partida?', 'Ajedrez, dominó, cartas y VITACITY. También contra tus amistades.'], en: ['Fancy a game?', 'Chess, dominoes, cards and VITACITY. Against your friends too.'] },
  { path: '/vitarun', fresh: (person) => !person.ran, es: ['Tu próxima caminata puede tener mapa', 'VITARUN guarda tu ruta, tu tiempo y tu ritmo.'], en: ['Your next walk can have a map', 'VITARUN keeps your route, time and pace.'] },
  { path: '/vitalearn', fresh: (person) => !person.learn, es: ['Aprende algo en lo que hierve el agua', 'VITALEARN tiene cursos cortos, con certificado.'], en: ['Learn something while the kettle boils', 'VITALEARN has short courses, with a certificate.'] },
  { path: '/social', fresh: (person) => !person.social, es: ['VITAMATE con alguien más sabe mejor', 'Busca a tus amistades y propónganse un reto.'], en: ['VITAMATE is better with someone', 'Find your friends and set a challenge.'] },
];

/** Cada cuántos días insistir según la ausencia. Después de tres meses ya no. */
const every = (away: number): number => away <= 7 ? 1 : away <= 14 ? 2 : away <= 30 ? 3 : away <= 90 ? 7 : Infinity;
/** Cuántos seguidos de este tipo lleva sin abrir. El de hoy todavía puede abrirse. */
const ignored = (person: NudgePerson, kind: string): number => { const past = person.sent.filter((one) => one.kind === kind && one.days > 0), open = past.findIndex((one) => one.opened); return open < 0 ? past.length : open; };
/** Lo que nadie abre se espacia: a los 3 seguidos, el doble; a los 6, el cuádruple. */
function rested(person: NudgePerson, kind: NudgeKind, days: number): boolean {
  if (days === Infinity) return false;
  const last = person.sent.find((one) => one.kind === kind), skipped = ignored(person, kind);
  return !last || last.days >= Math.min(14, days * (skipped >= 6 ? 4 : skipped >= 3 ? 2 : 1) * (person.level === 1 ? 2 : 1));
}
/** El texto que hace más tiempo no ve. `base` separa las etapas para no confundir sus números. */
function choose(person: NudgePerson, kind: NudgeKind, count: number, base = 0): number {
  const age = (variant: number) => person.sent.find((one) => one.kind === kind && one.variant === variant)?.days ?? 999;
  const start = Number(person.today.slice(-2)) % count;
  return Array.from({ length: count }, (_, index) => base + (start + index) % count).reduce((best, next) => age(next) > age(best) ? next : best);
}
const clamp = (hour: number) => Math.min(19, Math.max(9, hour));
/** Días en que el teléfono ya manda su propio aviso de regreso. */
const LOCAL = new Set([3, 5, 7, 10, 14, 21, 30]);

/** El mejor aviso para esta hora, o ninguno. Lo urgente primero; lo demás, a la hora en que la persona suele entrar. */
export function pickNudge(person: NudgePerson): Nudge | null {
  const { hour, lingo, learn, away } = person, language = person.locale?.startsWith('en') ? 'en' : 'es';
  const make = (kind: NudgeKind, text: Both, path: string, n = 0, base = 0): Nudge => {
    const variant = choose(person, kind, text[language].length, base), [title, body] = text[language][variant - base];
    return { kind, variant, path, title: fill(title, person.name, n), body: fill(body, person.name, n) };
  };
  if (person.turn !== null && person.turn >= 3 && rested(person, 'turn', 1)) return make('turn', TURN, '/juegos', person.turn);
  if (lingo && lingo.away === 1 && lingo.streak >= 2 && hour >= 19 && rested(person, 'lingo_risk', 1)) return make('lingo_risk', LINGO_RISK, '/vitalingo', lingo.streak);
  if (learn && learn.away === 1 && learn.streak >= 3 && hour >= 19 && rested(person, 'learn_risk', 1)) return make('learn_risk', LEARN_RISK, '/vitalearn', learn.streak);
  if (lingo?.league && lingo.away > 0 && hour >= 16 && new Date(`${person.today}T12:00:00Z`).getUTCDay() === 0 && rested(person, 'league', 1)) return make('league', LEAGUE, '/vitalingo/liga');
  // Con recordatorio propio, el teléfono avisa solo los primeros días.
  const study = (kind: 'lingo' | 'learn', facts: StudyFacts | null, texts: Both[], path: string) =>
    facts && facts.away > 0 && hour >= clamp(facts.hour) && !(facts.reminder && away < 5) && rested(person, kind, every(facts.away)) ? make(kind, texts[stage(facts.away)], path, 0, stage(facts.away) * 10) : null;
  const lesson = study('lingo', lingo, LINGO, '/vitalingo') ?? study('learn', learn, LEARN, '/vitalearn');
  if (lesson) return lesson;
  if (person.stories > 0 && person.seenAgo >= 6 && hour >= 13 && rested(person, 'stories', 1)) return make('stories', STORIES, '/social', person.stories);
  if (away > 0 && !LOCAL.has(away) && hour >= clamp(person.seenHour) && rested(person, 'comeback', every(away))) return make('comeback', COMEBACK[stage(away)], '/hoy', 0, stage(away) * 10);
  const news = DISCOVER.map((one, variant) => ({ ...one, variant })).filter((one) => one.fresh(person));
  if (person.level > 1 && away <= 2 && hour >= 12 && hour < 19 && news.length && rested(person, 'discover', 3)) {
    // Cada novedad se ofrece una vez al mes.
    const next = news.find((one) => !person.sent.some((past) => past.kind === 'discover' && past.variant === one.variant && past.days < 30));
    if (next) return { kind: 'discover', variant: next.variant, path: next.path, title: next[language][0], body: next[language][1] };
  }
  return null;
}
/** Sin nombre, la frase se queda completa: «Te extrañamos, {name}» pasa a «Te extrañamos». */
const fill = (text: string, name: string | null, n: number): string => {
  const named = name ? text.replaceAll('{name}', name.split(/\s+/)[0].slice(0, 30)) : text.replace(/,? ?\{name\},? ?/g, '');
  const done = named.replaceAll('{n}', String(n));
  return done.charAt(0).toUpperCase() + done.slice(1);
};
export const nudgeTexts = (): Both[] => [...LINGO, LINGO_RISK, LEARN_RISK, LEAGUE, ...LEARN, TURN, STORIES, ...COMEBACK, { es: DISCOVER.map(({ es }) => es), en: DISCOVER.map(({ en }) => en) }];
