/**
 * El recorrido guiado. Para enseñar una función nueva basta agregar aquí su paso, con la pantalla, lo que se señala y `since`
 * un número más alto: quien empieza la ve dentro del recorrido y quien ya usaba VITAMATE ve sólo lo nuevo.
 * `tests/tour.test.ts` avisa si una sección de la app se queda sin explicar.
 */
export interface TourStep {
  id: string;
  /** Pantalla que se abre. */
  path: string;
  /** Lo que se ilumina. Sin él, o si no está a la vista, la tarjeta va sola. */
  target?: string;
  title: string;
  text: string;
  /** Es de Premium: sin él se señala esto y no se abre la pantalla. */
  locked?: { path: string; target: string };
  /** Otras pantallas que este paso también explica. */
  covers?: string[];
  /** Sólo para quien tiene un Apple Watch enlazado. */
  needsWatch?: boolean;
  /** Sólo cuando VITAMATE PRO ya está abierto. */
  needsPros?: boolean;
  since: number;
}

export const TOUR: TourStep[] = [
  { id: 'welcome', path: '/hoy', since: 1, title: 'Te damos la bienvenida', text: 'Te enseño VITAMATE en un par de minutos. Avanza solo, y puedes pausarlo, regresar o saltarlo. Lo encuentras después en Ajustes.' },
  { id: 'streak', path: '/hoy', target: '.streak-card', covers: ['/logros'], since: 1, title: 'Tu racha', text: 'Cada día que registras algo cuenta. Tócala para ver tus metas y tus trofeos.' },
  { id: 'today', path: '/hoy', target: '.dashboard-grid', since: 1, title: 'Tu día de un vistazo', text: 'Lo que has comido, lo que te queda y cómo va tu semana de entrenamiento.' },
  { id: 'progress', path: '/hoy', target: '.welcome-door', covers: ['/progreso'], since: 7, title: 'Tu progreso está en tu saludo', text: 'Toca tu nombre para abrirlo. Con Premium ves cómo cambian tu peso, tu sueño y tu actividad, y ajustas tu plan.' },
  { id: 'tabs', path: '/hoy', target: 'ion-tab-bar', since: 2, title: 'Sube de un toque', text: 'Toca otra vez la pestaña en la que estás y vuelves hasta arriba. Sirve en todas las secciones.' },
  { id: 'food', path: '/nutricion', target: '.page-title--action', since: 1, title: 'Registra lo que comes', text: 'Búscalo, escanéalo o crea tus alimentos. Lo que comes seguido se repite de un toque y con Premium basta una foto.' },
  { id: 'menu', path: '/nutricion', target: '.meal-plan-section, .nutrition-premium-preview', covers: ['/plan-semanal'], since: 1, title: 'Tu plan de comidas', text: 'Con Premium tienes un menú a tu medida, con recetas y la lista del súper de la semana.' },
  { id: 'place', path: '/entrenar', target: '.training-location-card', since: 1, title: 'Entrena donde estés', text: 'Elige si hoy vas al gimnasio o te quedas en casa y los ejercicios se adaptan.' },
  { id: 'workout', path: '/entrenar', target: '.workout-grid', since: 1, title: 'Entrenamientos guiados', text: 'Abre un día y te llevamos serie por serie, con demostraciones, descansos y el peso de la última vez.' },
  { id: 'coach', path: '/coach', target: '.coach-input-footer, .coach-footer', locked: { path: '/hoy', target: '.vitacoach-tab' }, since: 1, title: 'VITACOACH', text: 'Con Premium, pregúntale lo que quieras por mensaje, nota de voz, foto o llamada. Conoce tu plan y tus avances.' },
  { id: 'stories', path: '/social', target: '.story-rail', covers: ['/social/momentos', '/social/archivo', '/social/guardadas'], since: 1, title: 'Comparte tu día', text: 'Sube historias, fotos, collages y videos. Con Momento, tú y tus amistades comparten cómo están justo ahora.' },
  { id: 'discover', path: '/social', target: '.social-doors', covers: ['/social/reels', '/social/conocer', '/social/en-vivo'], since: 1, title: 'Reels, gente nueva y en vivo', text: 'Mira videos cortos, conoce personas con tus gustos o transmite en vivo.' },
  { id: 'chats', path: '/social', target: '.social-top', covers: ['/social/mensajes', '/social/avisos', '/social/buscar'], since: 1, title: 'Mensajes y llamadas', text: 'Aquí buscas personas, ves tus avisos y abres tus chats. Las llamadas suenan en tu iPhone aunque VITAMATE esté cerrada.' },
  { id: 'temporary', path: '/social', target: '.social-top', since: 3, title: 'Chat temporal', text: 'Dentro de un chat, desliza de abajo hacia arriba. Lo que escriban ahí se borra en 24 horas. Repite el gesto para salir.' },
  { id: 'challenges', path: '/social', target: '.slide-tabs', covers: ['/aprende'], since: 1, title: 'Retos y lecturas', text: 'En Retos compites con tus amistades. En Aprende hay lecturas cortas para leer u oír.' },
  { id: 'shop', path: '/social/tienda', target: '.shop-top', since: 1, title: 'VITASHOP', text: 'La tienda de la comunidad. Compra a otras personas o abre tu propia tienda.' },
  { id: 'mentions', path: '/social', target: '.story-rail', since: 5, title: 'Etiqueta y menciona', text: 'Etiqueta a tus amigos en tus fotos, menciónalos en tus historias, también en oculto, y comparte en la tuya la historia donde te mencionen.' },
  { id: 'requests', path: '/social', target: '.social-top', covers: ['/social/solicitudes'], since: 9, title: 'Escribe a quien quieras', text: 'Manda un mensaje a alguien que todavía no es tu amigo: le llega como solicitud. Las tuyas están en Mensajes y las de amistad, en Avisos.' },
  { id: 'chatgames', path: '/social', target: '.social-top', since: 9, title: 'Juega desde el chat', text: 'Toca el control dentro de un chat para invitar a una partida. También puedes contestar mensajes desde la notificación, sin abrir la app.' },
  { id: 'receipts', path: '/social', target: '.social-top', since: 10, title: 'Mensajes claros', text: 'Una palomita: enviado. Dos: entregado. Dos azules: leído. Desliza tu mensaje a la izquierda para ver la hora. En Avisos, desliza igual para borrar.' },
  { id: 'searchall', path: '/social/buscar', target: '.search-form', since: 9, title: 'Búscalo todo', text: 'El buscador también encuentra juegos, audiolibros, cursos, idiomas y cualquier sección de VITAMATE.' },
  { id: 'games', path: '/juegos', target: '.game-grid', covers: ['/ajedrez'], since: 1, title: 'Juegos', text: 'Ajedrez, dominó, cartas, VITACITY y retos del día, contra VITAMATE o con tus amistades. También hay una escuela de ajedrez.' },
  { id: 'coins', path: '/vitacoins', target: '.coin-hero', since: 1, title: 'VITACOINS', text: 'Las ganas cuidándote. No se compran ni valen dinero: son tu marcador de constancia.' },
  { id: 'watch', path: '/hoy', needsWatch: true, since: 4, title: 'VITAMATE en tu Apple Watch', text: 'Registra lo que comes seguido, respira y marca tus series desde la muñeca. También puedes poner tu día en la carátula.' },
  { id: 'soul', path: '/hoy', target: '.so-door', covers: ['/vitasoul'], since: 1, title: 'VITASOUL', text: 'Un espacio tranquilo para respirar, dormir con sonidos y escribir tu diario. Lo que escribes se queda cifrado en tu teléfono.' },
  { id: 'lingo', path: '/hoy', target: '.lg-door', covers: ['/vitalingo'], since: 1, title: 'VitaLingo', text: 'Aprende idiomas con lecciones cortas, pronunciación y repaso de tus errores.' },
  { id: 'learn', path: '/hoy', target: '.vl-door', covers: ['/vitalearn'], since: 1, title: 'VITALEARN', text: 'Cursos breves con ejercicios, tarjetas de repaso y certificados al terminar.' },
  { id: 'habits', path: '/habitos', target: '.slide-tabs', since: 1, title: 'Hábitos', text: 'Forma un hábito paso a paso o lleva, en privado, la cuenta de algo que quieres dejar.' },
  { id: 'reminders', path: '/recordatorios', target: '.reminder-presets', since: 1, title: 'Recordatorios', text: 'Agua, medicamentos, comidas o lo que necesites, a la hora que tú digas.' },
  { id: 'pills', path: '/recordatorios', target: '.reminder-presets button:nth-child(2)', covers: ['/pastillero'], since: 5, title: 'Agua y pastillero', text: 'Suma cada vaso de agua y anota qué tomas y a qué hora. Contesta desde el aviso: «Ya me las tomé» o «Recuérdame más tarde».' },
  { id: 'run', path: '/hoy', target: '.vr-door', covers: ['/vitarun'], since: 6, title: 'VITARUN', text: 'Graba tus corridas, caminatas y rodadas con GPS, mira tu mapa y tus tiempos, y arma planes. Todo es privado hasta que tú lo compartas.' },
  { id: 'calendar', path: '/calendario', target: '.calendar-card', since: 1, title: 'Tu calendario', text: 'Tus días cumplidos, tus fotos de avance y VITACYCLE, el registro privado y opcional del ciclo.' },
  { id: 'pros', path: '/cuenta', target: '.account-settings-link', covers: ['/mis-profesionales', '/pro'], needsPros: true, since: 8, title: 'Mis profesionales', text: 'Si te atiende un nutriólogo o entrenador, acepta su invitación en Cuenta. Su plan aparece en tu app y tú decides qué compartes.' },
  { id: 'account', path: '/cuenta', target: '.account-hero', since: 1, title: 'Tu cuenta', text: 'Tus datos, tu plan y todo lo relacionado con tu cuenta.' },
  { id: 'settings', path: '/ajustes', target: '.settings-page > section:nth-of-type(2)', since: 1, title: 'A tu manera', text: 'Cambia horarios, avisos, unidades, idioma y apariencia. Aquí puedes repetir este recorrido.' },
  { id: 'nudges', path: '/ajustes', target: '.nudge-setting', since: 7, title: 'Avisos a tu ritmo', text: 'Pico y VITAMATE te avisan de tu racha, tu turno o lo que dejaste a medias. Tú eliges cuánto insisten, o los apagas.' },
  { id: 'end', path: '/hoy', since: 1, title: 'Ya conoces VITAMATE', text: 'Empieza por algo pequeño: registra tu próxima comida o tu primer entrenamiento.' },
];

export const TOUR_VERSION = Math.max(...TOUR.map(({ since }) => since));

/** `seen`: hasta dónde lo ha visto. 0 es una cuenta recién creada; las anteriores al recorrido no lo traen y ya conocen lo primero. */
export const tourSteps = (seen: number | undefined, all = TOUR): TourStep[] => all.filter(({ since }) => since > (seen ?? 1));

/** Tiempo para leer sin prisa y alcanzar a mirar lo señalado. */
export const readingTime = (text: string): number => Math.min(11_000, 2_400 + text.trim().split(/\s+/).length * 300);

export const placeOf = (step: TourStep, premium: boolean): { path: string; target?: string } => !premium && step.locked ? step.locked : step;
