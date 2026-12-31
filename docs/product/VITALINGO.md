# VitaLingo

Curso de idiomas dentro de VITAMATE, paso a paso. Mecánicas conocidas de este tipo de apps,
con nombre, mascota (Pico, un colibrí), dibujos y lecciones propios.

## Qué hay
- Cursos: inglés, francés, italiano, portugués y alemán desde español; español desde inglés.
- 8 unidades × 5 niveles (40 por curso). 10 palabras y 6 frases por unidad.
- Ejercicios: elegir con dibujo, significado, parejas, armar la frase, escuchar y armar, escribir,
  dictado, completar y hablar (opcional).
- Vidas (5; una cada 4 h o al practicar), gemas, racha con protector, meta diaria, 3 misiones,
  logros, repaso espaciado, salto de unidad, 10 ligas y tabla entre amistades.

## Dónde vive
- Reglas y temario: `packages/domain/src/lingo/`. Para agregar una unidad: un bloque en `content.ts`.
- Pantallas: `apps/app/src/vitalingo/`. API: `apps/api/src/routes/lingo.ts`.
- Base: `supabase/migrations/202612310044_vitalingo.sql`.

## Límites conocidos
- Temario sin revisión de hablantes nativos (beta).
- El avance se calcula de sucesos; el servidor valida su forma pero no vuelve a calificar respuestas,
  así que alguien con conocimientos técnicos podría inflar su XP.
- Sin historias, conversación con IA ni niveles avanzados todavía.
- La voz es la del teléfono. Hablar usa transcripción de OpenAI (costo por uso, 60 al día por persona) y no guarda audio.
