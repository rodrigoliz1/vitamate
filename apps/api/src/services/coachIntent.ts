import { z } from 'zod';
import type { CoachReply } from '../providers/openaiCoach.js';

export const coachIntentSchema = z.enum([
  'CHAT_ONLY',
  'LOG_FOOD',
  'UPDATE_FOOD',
  'DELETE_FOOD',
  'LOG_WORKOUT',
  'UPDATE_WORKOUT',
  'DELETE_WORKOUT',
  'LOG_WEIGHT',
  'LOG_SLEEP',
  'QUERY_PROGRESS',
  'QUERY_NUTRITION',
  'QUERY_WORKOUT',
  'SET_GOAL',
  'UNKNOWN',
]);

export type CoachIntent = z.infer<typeof coachIntentSchema>;

export function intentFromReply(reply: CoachReply): CoachIntent {
  if (reply.action?.type === 'log_meal') return 'LOG_FOOD';
  if (reply.action?.type === 'log_workout') return 'LOG_WORKOUT';
  if (reply.action?.type === 'log_sleep') return 'LOG_SLEEP';
  if (reply.action?.type === 'log_weight') return 'LOG_WEIGHT';
  if (reply.action?.type === 'add_goal') return 'SET_GOAL';
  if (reply.task === 'nutrition') return 'QUERY_NUTRITION';
  if (reply.task === 'training') return 'QUERY_WORKOUT';
  if (reply.task === 'progress') return 'QUERY_PROGRESS';
  return 'CHAT_ONLY';
}

export function classifyIntentHint(message: string): CoachIntent {
  const text = message.toLocaleLowerCase('es-MX').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(elimina|borra|quita)\b.*\b(comida|alimento|desayuno|cena|colacion)\b/.test(text)) return 'DELETE_FOOD';
  if (/\b(cambia|corrige|actualiza|edita)\b.*\b(comida|alimento|desayuno|cena|colacion)\b/.test(text)) return 'UPDATE_FOOD';
  if (/\b(elimina|borra|quita)\b.*\b(entrenamiento|ejercicio|actividad)\b/.test(text)) return 'DELETE_WORKOUT';
  if (/\b(cambia|corrige|actualiza|edita)\b.*\b(entrenamiento|ejercicio|actividad)\b/.test(text)) return 'UPDATE_WORKOUT';
  if (/\b(peso|pese|peso actual)\b.*\d+(?:[.,]\d+)?\s*(?:kg|kilos?)\b/.test(text)) return 'LOG_WEIGHT';
  if (/\b(dormi|sueno|descanso)\b.*\d+(?:[.,]\d+)?\s*(?:h|hrs?|horas?|min|minutos?)\b/.test(text)) return 'LOG_SLEEP';
  if (/\b(registra|agrega|anade|desayune|comi|cene|tome|bebi)\b/.test(text) && !/\b(entrenamiento|ejercicio|actividad)\b/.test(text)) return 'LOG_FOOD';
  if (/\b(registra|agrega|hice|entrene|corri|camine|jugue|nade)\b.*\b(entrenamiento|ejercicio|actividad|tenis|tennis|carrera|caminata|futbol|padel|natacion|gym|gimnasio)\b/.test(text)) return 'LOG_WORKOUT';
  if (/\b(progreso|avance|balance|como voy)\b/.test(text)) return 'QUERY_PROGRESS';
  if (/\b(calorias|proteina|macros|nutricion)\b/.test(text)) return 'QUERY_NUTRITION';
  if (/\b(rutina|entrenamiento|ejercicio)\b/.test(text)) return 'QUERY_WORKOUT';
  if (/\b(mi meta|mi objetivo|quiero bajar|quiero subir)\b/.test(text)) return 'SET_GOAL';
  return 'CHAT_ONLY';
}
