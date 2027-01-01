export type PermissionId = 'notifications' | 'health' | 'location' | 'motion' | 'camera' | 'microphone' | 'photos' | 'speech' | 'bluetooth';
/** «none»: este aparato no lo tiene. */
export type PermissionState = 'ask' | 'granted' | 'denied' | 'none';

export interface PermissionInfo {
  id: PermissionId;
  title: string;
  /** Para qué sirve, con lo que la app hace de verdad. */
  why: string;
  /** Sube con cada permiso nuevo: quien ya contestó los demás ve sólo éste. */
  since: number;
}

/**
 * Lo que se pide al terminar el recorrido, en orden. Para una función nueva que necesite otro permiso basta agregarlo aquí
 * con `since` un número más alto, y su caso en PermissionsPlugin.swift. Apple rechaza pedir lo que ninguna función usa.
 * Los datos del ciclo no van aquí: se piden al encender VITACYCLE, porque es opcional y más íntimo.
 */
export const PERMISSIONS: PermissionInfo[] = [
  { id: 'notifications', since: 1, title: 'Avisos', why: 'Recordatorios, mensajes, llamadas y lo que te mande tu profesional.' },
  { id: 'health', since: 1, title: 'Salud', why: 'Tus pasos, tu sueño, tu pulso y tus entrenamientos del iPhone y del Apple Watch.' },
  { id: 'location', since: 1, title: 'Ubicación', why: 'El mapa y la distancia de tus actividades en VITARUN.' },
  { id: 'motion', since: 1, title: 'Movimiento', why: 'Tu cadencia y la distancia en la caminadora.' },
  { id: 'camera', since: 1, title: 'Cámara', why: 'Fotos de tus comidas, códigos de barras, historias y videollamadas.' },
  { id: 'microphone', since: 1, title: 'Micrófono', why: 'Llamadas, notas de voz y los ejercicios de VitaLingo.' },
  { id: 'photos', since: 1, title: 'Fotos', why: 'Elegir lo que compartes y guardar tus imágenes.' },
  { id: 'speech', since: 1, title: 'Reconocimiento de voz', why: 'Revisar tu pronunciación en VitaLingo.' },
  { id: 'bluetooth', since: 1, title: 'Bluetooth', why: 'Bandas de pulso y sensores deportivos en VITARUN.' },
];
export const PERMISSIONS_VERSION = Math.max(...PERMISSIONS.map(({ since }) => since));
export type PermissionStates = Partial<Record<PermissionId, PermissionState>>;

/** Lo que falta por preguntar en este teléfono, con lo nuevo desde la última vez. */
export const pendingPermissions = (states: PermissionStates, seen: number, all = PERMISSIONS): PermissionInfo[] => all.filter(({ id, since }) => since > seen && states[id] === 'ask');
