/** Deportes de VITARUN. Uno nuevo se agrega aquí y el resto de la app lo reconoce. */
export type RunSportId = 'run' | 'track' | 'trail' | 'walk' | 'hike' | 'ride' | 'treadmill' | 'indoor_ride';
export interface RunSport {
  name: string;
  /** Al aire libre usa GPS; en interiores nunca se dibuja un recorrido. */
  gps: boolean;
  foot: boolean;
  /** Ritmo (min/km) a pie; velocidad (km/h) en bicicleta. */
  pace: boolean;
  /** Más rápido que esto (m/s) no es una muestra creíble. */
  max: number;
  /** Más lento que esto (m/s) cuenta como estar detenido. */
  still: number;
  /** Para volver a contar hay que superar esta velocidad: la diferencia evita que la pausa entre y salga. */
  go: number;
  /** Segundos detenido antes de pausar solo. */
  wait: number;
  /** Nombre en el historial general de Entrenar y en Apple Health. */
  activity: 'running' | 'walking' | 'hiking' | 'cycling' | 'spinning';
  /** Actividad para rankings: una bicicleta nunca compite contra alguien corriendo. */
  family: 'run' | 'walk' | 'ride';
}
export const RUN_SPORTS: Record<RunSportId, RunSport> = {
  run: { name: 'Correr', gps: true, foot: true, pace: true, max: 11, still: .7, go: 1.4, wait: 5, activity: 'running', family: 'run' },
  track: { name: 'Correr en pista', gps: true, foot: true, pace: true, max: 11, still: .7, go: 1.4, wait: 6, activity: 'running', family: 'run' },
  trail: { name: 'Trail', gps: true, foot: true, pace: true, max: 11, still: .4, go: .9, wait: 10, activity: 'running', family: 'run' },
  walk: { name: 'Caminar', gps: true, foot: true, pace: true, max: 4.5, still: .3, go: .7, wait: 8, activity: 'walking', family: 'walk' },
  hike: { name: 'Senderismo', gps: true, foot: true, pace: true, max: 5, still: .2, go: .5, wait: 15, activity: 'hiking', family: 'walk' },
  ride: { name: 'Bicicleta', gps: true, foot: false, pace: false, max: 30, still: 1, go: 2.2, wait: 4, activity: 'cycling', family: 'ride' },
  treadmill: { name: 'Caminadora', gps: false, foot: true, pace: true, max: 11, still: .3, go: .7, wait: 8, activity: 'running', family: 'run' },
  indoor_ride: { name: 'Bicicleta fija', gps: false, foot: false, pace: false, max: 30, still: 0, go: 0, wait: 999, activity: 'spinning', family: 'ride' },
};
export const RUN_SPORT_IDS = Object.keys(RUN_SPORTS) as RunSportId[];
export const isRunSport = (value: unknown): value is RunSportId => typeof value === 'string' && Object.hasOwn(RUN_SPORTS, value);
