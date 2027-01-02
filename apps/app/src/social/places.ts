import { bookOutline, calendarOutline, cartOutline, chatbubblesOutline, flameOutline, footstepsOutline, gameControllerOutline, languageOutline, leafOutline, medkitOutline, moonOutline, musicalNotesOutline, nutritionOutline, barbellOutline, schoolOutline, settingsOutline, sparklesOutline, trophyOutline, personOutline, radioOutline, peopleOutline, waterOutline } from 'ionicons/icons';
import { GAME_IDS, GAME_NAMES, translate, uiLanguage, type GameId } from '@vitamate/domain';
import { COURSES } from '@vitamate/domain/learn-content';
import { LINGO_LANGS, LINGO_LANG_IDS } from '@vitamate/domain/lingo';
import { BREATHS, PAUSES, SOUNDS } from '@vitamate/domain/soul';
import { HOOKS } from '../games/rules';
import { LESSONS, say, SUBJECTS } from '../learn/catalog';

/** Algo que vive dentro de VITAMATE y se abre desde el buscador. */
export interface Place { id: string; path: string; title: string; note: string; icon: string; game?: GameId; /** Otras palabras con las que alguien lo buscaría. */ words: string }

const GAME_WORDS: Partial<Record<GameId, string>> = { chess: 'chess tablero', checkers: 'checkers tablero', stars: 'chinese checkers canicas', line: 'connect four conecta 4', domino: 'dominoes fichas', cards: 'uno cartas', blackjack: 'veintiuno 21 cartas mesa', poker: 'poker holdem cartas mesa', city: 'monopoly ciudad propiedades tablero', sudoku: 'numeros puzzle', crossword: 'crossword palabras puzzle' };
type Row = [path: string, title: string, note: string, icon: string, words: string];
const SECTIONS: Row[] = [
  ['/juegos', 'Juegos', 'Contra VITAMATE o con amistades', gameControllerOutline, 'jugar partidas games play'],
  ['/ajedrez', 'Escuela de ajedrez', 'Lecciones y análisis de tus partidas', gameControllerOutline, 'chess school aprender aperturas'],
  ['/social?ver=aprende', 'Lecturas y audiolibros', 'Para leer u oír en pocos minutos', bookOutline, 'libros audiobooks books resumenes escuchar aprende learn'],
  ['/vitalearn', 'VITALEARN', 'Cursos con ejercicios y certificado', schoolOutline, 'cursos clases estudiar courses'],
  ['/vitalingo', 'VitaLingo', 'Aprende idiomas', languageOutline, 'idiomas lenguas languages ingles vocabulario'],
  ['/vitalingo/conversar', 'Conversar en otro idioma', 'VitaLingo', chatbubblesOutline, 'hablar pronunciacion speaking'],
  ['/vitalingo/verbos', 'Verbos y conjugaciones', 'VitaLingo', languageOutline, 'conjugar gramatica verbs grammar'],
  ['/vitalingo/historias', 'Historias para aprender idiomas', 'VitaLingo', bookOutline, 'stories cuentos'],
  ['/vitasoul', 'VITASOUL', 'Respira, descansa y escribe', moonOutline, 'meditacion meditar calma mindfulness ansiedad estres'],
  ['/vitasoul/respirar', 'Respirar', 'VITASOUL', leafOutline, 'respiracion breathing calma ansiedad'],
  ['/vitasoul/sonidos', 'Sonidos para relajarte', 'VITASOUL', musicalNotesOutline, 'ruido blanco musica audio sounds relax'],
  ['/vitasoul/dormir', 'Dormir', 'VITASOUL', moonOutline, 'sleep insomnio descansar noche'],
  ['/vitasoul/diario', 'Diario privado', 'VITASOUL', bookOutline, 'journal escribir notas'],
  ['/vitasoul/camino', 'Tu camino espiritual', 'VITASOUL', sparklesOutline, 'oracion biblia fe religion rezar rosario prayer bible'],
  ['/vitarun', 'VITARUN', 'Correr, caminar y rodar con GPS', footstepsOutline, 'correr caminar bicicleta carrera running walk bike maraton'],
  ['/nutricion', 'Comida', 'Registra lo que comes', nutritionOutline, 'nutricion calorias dieta alimentos food recetas macros'],
  ['/plan-semanal', 'Plan alimenticio y lista del súper', 'Nutrición', cartOutline, 'menu recetas semana compras grocery meal plan'],
  ['/entrenar', 'Entrenamientos', 'Rutinas guiadas', barbellOutline, 'ejercicio gimnasio gym rutina pesas workout training'],
  ['/coach', 'VITACOACH', 'Pregúntale lo que quieras', sparklesOutline, 'coach entrenador ayuda consejo'],
  ['/progreso', 'Tu progreso', 'Peso, sueño y actividad', trophyOutline, 'peso medidas avance graficas progress weight'],
  ['/logros', 'Metas y trofeos', 'Tus logros', trophyOutline, 'racha streak medallas goals'],
  ['/habitos', 'Hábitos', 'Forma uno o deja algo', flameOutline, 'dejar fumar alcohol vicios habits quit'],
  ['/recordatorios', 'Recordatorios', 'Agua, comidas y lo que necesites', waterOutline, 'alarma avisos agua reminders water'],
  ['/pastillero', 'Pastillero', 'Qué tomas y a qué hora', medkitOutline, 'medicina medicamentos pastillas pills medicine'],
  ['/calendario', 'Calendario', 'Tus días y fotos de avance', calendarOutline, 'calendar dias fotos'],
  ['/calendario/ciclo', 'VITACYCLE', 'Registro privado del ciclo', calendarOutline, 'menstruacion periodo regla ovulacion period cycle'],
  ['/vitacoins', 'VITACOINS', 'Las ganas cuidándote', trophyOutline, 'monedas coins puntos'],
  ['/social/tienda', 'VITASHOP', 'La tienda de la comunidad', cartOutline, 'comprar vender tienda shop store'],
  ['/social/tienda/vender', 'Vender en VITASHOP', 'Abre tu tienda', cartOutline, 'sell mi tienda publicar producto'],
  ['/social/tienda/pedidos', 'Mis pedidos', 'VITASHOP', cartOutline, 'compras envio orders'],
  ['/social/reels', 'Reels', 'Videos cortos', radioOutline, 'videos'],
  ['/social/momentos', 'Momento', 'Comparte cómo estás ahora', sparklesOutline, 'bereal foto'],
  ['/social/conocer', 'Conocer gente', 'Con tus mismos gustos y metas', peopleOutline, 'amigos personas meet friends'],
  ['/social/guardadas', 'Guardadas', 'Lo que guardaste en Social', bookOutline, 'saved favoritos'],
  ['/social/archivo', 'Archivo', 'Tus historias anteriores', bookOutline, 'archive historias'],
  ['/mis-profesionales', 'Mis profesionales', 'Tu nutriólogo o entrenador', personOutline, 'nutriologo entrenador doctor pro citas'],
  ['/cuenta', 'Cuenta', 'Tus datos y tu plan', personOutline, 'premium suscripcion perfil account'],
  ['/ajustes', 'Ajustes', 'Idioma, avisos y apariencia', settingsOutline, 'configuracion tema oscuro notificaciones settings dark'],
];

const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Se arma al buscar, para que salga en el idioma de la app. */
export function places(): Place[] {
  const english = uiLanguage() === 'en' ? 1 : 0;
  return [
    ...GAME_IDS.map((game): Place => ({ id: `juego-${game}`, path: `/juegos/${game}`, title: GAME_NAMES[game], note: `${translate('Juego')} · ${translate(HOOKS[game])}`, icon: gameControllerOutline, game, words: `juego juegos jugar game ${GAME_WORDS[game] ?? ''}` })),
    ...SECTIONS.map(([path, title, note, icon, words]): Place => ({ id: path, path, title: translate(title), note: translate(note), icon, words: `${title} ${words}` })),
    ...LESSONS.map((lesson): Place => ({ id: `lectura-${lesson.id}`, path: `/aprende/${lesson.id}`, title: say(lesson.title), note: `${translate(lesson.book ? 'Audiolibro en síntesis' : 'Lectura y audio')}${lesson.book ? ` · ${lesson.book}` : ` · ${translate(SUBJECTS[lesson.subject].label)}`}`, icon: bookOutline, words: `${lesson.title.join(' ')} ${lesson.hook.join(' ')} ${SUBJECTS[lesson.subject].label} ${lesson.book ?? ''} lectura audiolibro libro audio book` })),
    ...COURSES.map((course): Place => ({ id: `curso-${course.id}`, path: `/vitalearn/curso/${course.id}`, title: course.title, note: `${translate('Curso')} · VITALEARN`, icon: schoolOutline, words: `curso clase course ${course.description} ${course.units.map(({ title }) => title).join(' ')}` })),
    ...LINGO_LANG_IDS.map((lang): Place => ({ id: `idioma-${lang}`, path: '/vitalingo/idiomas', title: english ? LINGO_LANGS[lang].en : LINGO_LANGS[lang].es, note: `${translate('Idioma')} · VitaLingo`, icon: languageOutline, words: `${LINGO_LANGS[lang].es} ${LINGO_LANGS[lang].en} ${LINGO_LANGS[lang].native} idioma aprender curso language learn` })),
    ...SOUNDS.map(({ id, name }): Place => ({ id: `sonido-${id}`, path: '/vitasoul/sonidos', title: name[english], note: `${translate('Sonido')} · VITASOUL`, icon: musicalNotesOutline, words: `${name.join(' ')} sonido relajar sound` })),
    ...BREATHS.map(({ id, title }): Place => ({ id: `respira-${id}`, path: '/vitasoul/respirar', title: title[english], note: `${translate('Respiración')} · VITASOUL`, icon: leafOutline, words: `${title.join(' ')} respirar respiracion breathing` })),
    ...PAUSES.map(({ id, title }): Place => ({ id: `pausa-${id}`, path: `/vitasoul/pausa/${id}`, title: title[english], note: `${translate('Pausa guiada')} · VITASOUL`, icon: moonOutline, words: `${title.join(' ')} pausa meditacion meditation` })),
  ];
}

/** Cada palabra debe empezar alguna de las suyas; lo que coincide en el nombre va primero. */
export function findPlaces(list: Place[], query: string): Place[] {
  const words = plain(query).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 || /\d/.test(word));
  if (!words.length) return [];
  const starts = (text: string, word: string) => text.split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(word));
  const whole = plain(query).trim();
  return list.flatMap((place) => {
    const title = plain(place.title), rest = plain(`${place.title} ${place.note} ${place.words}`);
    if (!words.every((word) => starts(rest, word))) return [];
    return [{ place, score: title === whole ? 4 : title.startsWith(whole) ? 3 : words.every((word) => starts(title, word)) ? 2 : 1 }];
  }).sort((a, b) => b.score - a.score).map(({ place }) => place);
}
