import type { RunPageName } from './pages';

/** Las direcciones se conocen sin descargar las pantallas. Las fijas van antes que `:id`. */
export const RUN_PAGES: RunPageName[] = ['', 'iniciar', 'en-vivo', 'actividad/:id', 'compartir/:id', 'historial', 'records', 'rendimiento', 'mapa', 'rutas', 'rutas/crear', 'rutas/:id', 'segmentos', 'segmentos/crear', 'segmentos/:id', 'objetivos', 'eventos', 'planes', 'entrenamientos', 'equipo', 'clubes', 'clubes/:id', 'live', 'live/:id', 'ajustes', 'privacidad', 'sensores', 'importar'];
