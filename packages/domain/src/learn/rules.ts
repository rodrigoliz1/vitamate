/** Valores que se pueden ajustar sin tocar el motor. */
export const LEARN_RULES = {
  version: 1,
  xp: { lesson: 10, perfect: 5, review: 5, exam: 20, unit: 30, course: 100, reviewsPerDay: 4 },
  pass: 0.8,
  intervals: [0, 1, 3, 7, 16, 35],
  /** Ejercicios por repaso y por evaluación. */
  review: 8, unitExam: 8, courseExam: 15, diagnostic: 12,
  freezeEvery: 7, freezeMax: 2,
  levels: [{ name: 'Explorador', xp: 0 }, { name: 'Aprendiz', xp: 100 }, { name: 'Avanzado', xp: 300 }, { name: 'Especialista', xp: 700 }, { name: 'Maestro', xp: 1500 }],
  leagues: ['Bronce', 'Plata', 'Oro', 'Platino', 'Diamante', 'Élite'],
  /** XP de la semana para subir desde cada liga. */
  promote: [60, 100, 140, 180, 220],
  demote: 30,
} as const;
