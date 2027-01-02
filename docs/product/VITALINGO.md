# VitaLingo

Curso de idiomas dentro de VITAMATE, paso a paso. Mecánicas conocidas de este tipo de apps,
con nombre, mascota (Pico, un colibrí), dibujos y lecciones propios.

## Qué hay
- 11 idiomas (español, inglés, francés, italiano, portugués, alemán, japonés, chino mandarín, coreano, ruso y neerlandés),
  cualquiera desde cualquiera: 110 cursos. Japonés, chino, coreano y ruso muestran su lectura en letras latinas
  y aceptan respuestas escritas así.
- 40 unidades × 5 niveles (200 lecciones por curso) en seis etapas A1–C2. 400 palabras y 240 frases por curso.
- Ejercicios: elegir con dibujo, significado, parejas, armar la frase, escuchar y armar, escribir,
  dictado, completar y hablar (opcional). Combos a las 5 y 10 seguidas.
- Vidas: 5; cada error cuesta una al momento (salir no la devuelve); una cada 4 h, al practicar,
  con 10 seguidas o comprando con gemas. Exámenes y repaso no cuestan vidas.
  Con VITAMATE Premium son infinitas.
- Racha encendida a las 3, 5 y 10 seguidas (color, chispas y Pico en llamas). Pico se asoma cada 5 seguidas y a mitad
  de una lección que va bien. Al final: resultado, racha del día, misiones cumplidas y medallas, cada una con su sonido.
  Todo el sonido se sintetiza (`vitalearn/feedback.ts`) y respeta el ajuste de sonido y «reducir movimiento».
- 10 medallas con 52 niveles; cada nivel paga gemas una sola vez.
- Gemas, doble XP 15 min, protector de racha, meta diaria, 3 misiones, logros, ligas y tabla entre amistades.
- Cada curso nuevo ofrece examen de ubicación A1–C1 (cinco preguntas por nivel, se sube con cuatro; «no lo sé» vale),
  o empezar de cero. Se puede repetir desde Logros. Salto de unidad, nivel dorado (100 gemas, se paga al empezar),
  cuaderno de errores, mis palabras y repaso espaciado.
- Todo corre en el teléfono y sin internet: 8 escenas para conversar, 6 historias, explicación de errores,
  diccionario de cada palabra que se puede tocar (11 idiomas) y conjugador. No usa modelos externos.
- Hablar: el reconocimiento de voz del propio iPhone marca cada palabra mientras se dice; califica por sonido, no por
  ortografía, y nunca enseña la transcripción. VITAMATE no recibe el audio.
- Cierre de lección con XP, precisión y tiempo. Widgets de racha, meta y palabra del día.

## Dónde vive
- Reglas y temario: `packages/domain/src/lingo/`. Para agregar una unidad: un bloque en `content.ts` (A1 inicial) o `advanced.ts`; ja, zh, ko, ru y nl van en `langs/`, un renglón por unidad y en el mismo orden.
- Pantallas: `apps/app/src/vitalingo/`. API: `apps/api/src/routes/lingo.ts` (sólo guarda el avance).
- Voz y micrófono: `NarratorPlugin.swift` y `SpeechPlugin.swift`. Widget: `WorkoutWidget/LingoWidget.swift`.
- Base: `supabase/migrations/202612310044_vitalingo.sql` y `202701020059_lingo2_engine.sql`.
- En el teléfono, el historial vive en IndexedDB (`disk.ts`); `localStorage` sólo guarda la portada para abrir al instante. La edición 2 está en `VITALINGO_2.md`.

## Límites conocidos
- Temario sin revisión de hablantes nativos (beta).
- El temario da una base ordenada hasta C2, pero 640 elementos por curso no bastan por sí solos para
  dominar un idioma: hace falta ampliar contenido, audio grabado y escritura libre evaluada.
- El avance se calcula de sucesos; el servidor valida su forma pero no vuelve a calificar respuestas,
  así que alguien con conocimientos técnicos podría inflar su XP.
- Las conversaciones son guiones con respuestas a elegir, no charla libre.
- Si el iPhone no tiene instalado el idioma, el reconocimiento de voz pasa por Apple y necesita conexión.
- La voz es la del teléfono.

## Conjugaciones

Se abren en tres lugares: el botón «Conjugar» después de cada respuesta, la guía de cada unidad y la sección Verbos (`/vitalingo/verbos`), que también busca por una forma («went» lleva a «go»). Tablas en `packages/domain/src/lingo/conjugate.ts`. Chino no conjuga; ruso y coreano todavía no tienen tablas.
