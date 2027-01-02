# VitaLingo 2: diseño y motor (fases 0 y 1)

Curso completo de A1 a C2. El motor está hecho y apagado: **todavía no hay contenido nuevo ni nada visible para la gente**. Las decisiones 6 y 7 de la sección 8 las aprobó Rodrigo el 1 de enero de 2027.
La edición actual está descrita en `VITALINGO.md`.

## 1. Lo que se comprobó en el código

| Afirmación del encargo | Resultado |
| --- | --- |
| 11 idiomas, 110 combinaciones, 40 unidades, 200 lecciones, 400 palabras, 240 frases | Cierto, contado con un programa |
| C2 tiene 20 palabras | Cierto: 2 unidades, 20 palabras, 12 frases |
| Las lecciones se arman en el teléfono, sin costo | Cierto (`course.ts`) |
| `localStorage` no aguanta años | Cierto: 5 años a 8 lecciones diarias son 14,608 sucesos y **6.1 MB**. Los navegadores suelen dar unos 5 MB |
| Recalcula todo cada minuto | Cierto: `useLingo` lo hace con un temporizador. Con ese historial tarda 113 ms en una Mac; en un iPhone está sin medir |
| `summarize()` relee hasta 20,000 sucesos | Cierto, y **también al abrir la tabla de amistades**, no sólo al enviar |
| El validador sólo acepta `saludos:w12` | Cierto: `^[a-z]{2,20}:[ws]\d{1,2}$` |
| El repaso termina en 30 días | Cierto: 0, 1, 3, 7, 14 y 30 |

Además se encontró lo que el encargo no menciona:

1. **Después de 20,000 sucesos el resumen ignoraba los nuevos.** Cada error cuenta como un suceso, así que alguien muy activo llegaba antes de lo previsto. El tope subió a 60,000 en la versión 50; el arreglo de fondo es el cálculo incremental.
2. **Lo estudiado sin conexión por más de 45 días se perdía en la cuenta.** El servidor lo rechazaba y el teléfono lo quitaba de pendientes sin avisar. Desde la versión 50 se acepta hasta 400 días.
3. **El validador es estricto.** Si una app nueva manda `edition` a un servidor viejo, se rechaza el suceso completo. La API va siempre primero.
4. **Máximo 30 palabras por suceso** y 900 sucesos al día. Una misión o un examen largo no cabe.
5. **Dos dispositivos pueden mandar sucesos en desorden.** El cálculo depende del orden, así que un resumen guardado no puede sólo sumar al final.

## 2. Correcciones al plan

| Plan original | Problema | Propuesta |
| --- | --- | --- |
| Repaso separado en reconocer, producir, escuchar y decir | 10,000 palabras × 4 son 40,000 tarjetas. 260 h alcanzan para unos 117,000 repasos de 8 s: menos de 3 por tarjeta | **Dos memorias por palabra**: entender y producir. Escuchar y decir se alternan dentro de ellas. Lo fallado al oído o al hablar queda marcado |
| Todas las palabras con la misma exigencia | En C2 tocan 57 palabras por unidad, con dos lecciones de 10 minutos | Cada palabra se marca **activa** (se produce) o **de reconocimiento**. Activas: 90 % en A1 y bajan hasta 40 % en C2; unas 6,000 en total |
| 4 versiones de cada control y examen | 60 controles y 6 exámenes son 264 versiones, todas con revisión nativa | Exámenes de nivel: 4 versiones cerradas. Controles: **banco de preguntas** con al menos el triple de lo que se usa, sin repetir lo ya visto |
| 5 textos por unidad y 280 h de lectura y escucha | Salen 14 minutos por texto, imposible con textos cortos | Largo por nivel: 60–100 palabras en A1, 150 en A2, 300 en B1, 500 en B2, 800 en C1 y 1,100 en C2, con segunda escucha sin texto |
| Mismo temario para todas las combinaciones | Lo que confunde a quien habla español no confunde a quien habla coreano | El programa es **por idioma que se aprende**. Explicaciones, traducciones y contrastes van aparte, por idioma de origen |
| Confirmar a los 7 días antes de avanzar | Detendría a quien estudia diario | Avanza con 85 %. La confirmación aparece a los 7 días y, si falla, abre repaso dirigido sin cerrar lo ya abierto |
| Examen externo a 20 personas | No dice cuál ni quién lo paga | Prueba externa gratuita al inicio y al final, con nivel declarado. La aplicación pagada es decisión de Rodrigo |
| La vía por accesibilidad | Un diploma con cuatro habilidades no puede callar que faltó una | El diploma lista las habilidades evaluadas. No dice el motivo |

Las metas de unidades, palabras, frases y horas suman lo que dice el encargo (240, 10,000, 21,560 y 1,050) y se conservan.

## 3. Formato de datos

Todo es JSON en `content/lingo/<idioma>/<nivel>/`, fuera del código de la app. Un archivo por unidad y uno por idioma de origen.

```jsonc
// en/A1/u007.json
{
  "schema": 1, "edition": 2, "lang": "en", "id": "en2.u007", "level": "A1", "order": 7,
  "function": "Pedir en un café", "grammar": ["en.g012"],
  "words": [{
    "id": "en2.w00187", "text": "coffee", "kind": "noun", "active": true, "rank": 912,
    "ipa": "ˈkɔːfi", "forms": ["coffees"], "example": "en2.s00410", "audio": "device"
  }],
  "sentences": [{
    "id": "en2.s00410", "text": "Could I have a coffee, please?", "new": ["en2.w00187"], "reuses": ["en2.w00031"],
    "grammar": ["en.g012"], "accept": [], "register": "neutral", "audio": "a/en2.s00410.m4a"
  }],
  "texts": [{ "id": "en2.t0031", "kind": "dialogue", "lines": [{ "who": "A", "s": "…" }], "questions": ["en2.q0101"], "audio": "…" }],
  "lessons": [{ "n": 1, "kind": "context", "steps": [{ "use": "picture", "of": "en2.w00187" }] }],
  "source": [{ "what": "orden por frecuencia", "from": "NGSL 1.2", "license": "CC BY-SA 4.0" }],
  "review": { "auto": "pass", "second": "pass", "native": "pending" }
}
// en/A1/u007.es.json: traducciones, respuestas aceptadas en español, explicación de gramática y contrastes
```

- **Ids estables y numéricos**, sin significado. Nunca se reutilizan. Llevan cinco cifras: palabra `w`, frase `s`, texto `t`, pregunta `q`, gramática `g` y tarea de escritura `k`. La unidad es `u` con tres cifras (1 a 240) y el examen `e` con tres. El formato exacto está en `packages/domain/src/lingo/pack.ts`; este ejemplo lo resume.
- **Paquete** = un nivel de un idioma más un idioma de origen. Lleva versión, tamaño y SHA-256. El audio va en otro archivo para poder estudiar sin descargarlo.
- **Manifiesto de producción** (`manifest.json`): por unidad, estado (`planned`, `written`, `checked`, `second`, `native`, `locked`), autor, tokens y errores. Permite detenerse y seguir en otra sesión.
- Una unidad `locked` sólo cambia con una versión nueva del paquete y una nota.

**Revisión automática de cada lote:** esquema, ids, duplicados, ortografía, vocabulario no presentado (máximo 2 palabras nuevas por frase en A1 y A2), seis encuentros posteriores, respuestas ambiguas, opciones falsas que también serían válidas, largo por nivel y licencia presente. El programa cuenta las metas; nadie las cuenta a mano.

## 4. Motor

**Ediciones.** `edition` en sucesos y perfil; si falta, es la 1. El servidor manda a las apps anteriores sólo sucesos de la 1, pero **el cursor avanza con el último `seq` leído**, aunque se haya omitido. Cada curso cambia con un interruptor del servidor, reversible.

**Almacenamiento.** IndexedDB, que ya usan los chats cifrados y VITASOUL. Traslado en tres pasos: copiar, comprobar que el avance calculado es idéntico y sólo entonces marcar lo viejo como trasladado. La copia anterior se conserva una versión más.

**Cálculo incremental.** Un resumen guardado cada 500 sucesos. Un suceso nuevo se aplica sobre el último resumen; si llega uno más antiguo (otro dispositivo), se vuelve al resumen anterior a su hora y se repite desde ahí. Prueba obligatoria: miles de historiales al azar, en desorden y partidos, deben dar lo mismo que el cálculo completo.

**Memoria.** FSRS 6 con `ts-fsrs` (licencia MIT, sin dependencia de un servicio). Retención objetivo de 90 %. Las palabras de la edición 1 no se trasladan, porque sus ids no corresponden.

**Tablas nuevas** (desde la migración 0059): `lingo_summaries`, `lingo_exams` (respuestas e intentos), `lingo_diplomas`, `lingo_reports` («Mi respuesta también es correcta») y `lingo_editions` (interruptor por curso). Todas con seguridad por usuario e incluidas en el borrado de cuenta.

**Exámenes.** El servidor elige la versión, guarda las respuestas y vuelve a calificar. Las respuestas correctas de un examen con diploma no se mandan al teléfono.

**Qué se adapta:** glosario, conjugador (ruso y coreano no tienen tablas), widgets, palabra del día, medallas con cifras fijas, avisos, buscador y recorrido.

## 5. Habla y escritura libres

| Opción | Cubre | Costo |
| --- | --- | --- |
| Modelo del propio iPhone | Sólo equipos compatibles con Apple Intelligence, con la función encendida y en un idioma admitido. Apple habla de 15 idiomas; **falta confirmar cuáles de los 11 y probar si corrige bien** | 0 |
| Servidor: transcribir y evaluar | Todos los teléfonos e idiomas | ≈ 0.014 USD por 3 minutos hablados; menos de 0.001 USD por redacción |
| Llamada en vivo | Todos | 0.04 a 0.07 USD por minuto |

Propuesta: servidor para los exámenes, igual para todos; el modelo del iPhone sólo para práctica si pasa la prueba.
Los 66 controles y exámenes de un curso completo cuestan **≈ 1 USD por persona**. La práctica abierta de 5 minutos, 20 días al mes, cuesta **≈ 0.45 USD al mes**, y por eso va en Premium.
Nace apagado. Antes de decidir un examen se compara con dos evaluadores humanos en al menos 100 muestras por nivel; si no coincide con ellos tanto como ellos entre sí, no califica.

## 6. Costos estimados, inglés desde español

| Concepto | Cálculo | Estimado |
| --- | --- | --- |
| Audio | ≈ 3.2 M de caracteres (frases 1.2, textos 1.3, exámenes 0.7), con 50 % de repeticiones, a 16–30 USD por millón | **80 a 150 USD**, una vez |
| Almacenamiento y descarga | ≈ 60 h de audio, 1.3 GB, en un almacén sin cobro por descarga (Cloudflare R2, 0.015 USD por GB al mes) | Menos de 1 USD al mes |
| Revisión nativa | ≈ 160 h (exámenes, gramática y 5 % de muestra) a 15–25 USD la hora, **tarifa supuesta** | **2,400 a 4,000 USD**, una vez |
| Evaluadores para validar la calificación | 600 muestras, dos personas, 5 minutos | 1,500 a 2,500 USD |
| Producción | ≈ 120,000 tokens por unidad, 29 millones en total. **Es una suposición**: la fase 2 la mide | Por medir |

Los precios de voz vienen de un comparador, no de la tarifa oficial: se confirman antes de pedir el gasto. Cada idioma adicional repite casi todo, salvo el motor.

## 7. Riesgos

| Riesgo | Qué lo contiene |
| --- | --- |
| Producir 240 unidades con el mismo error | Lotes de una unidad, segunda revisión sin ver la justificación y alto obligatorio en la fase 2 |
| Anunciar «completo» sin revisión nativa | El interruptor del curso exige las diez condiciones del encargo |
| Reiniciar a alguien y que lo viva como pérdida | Cambio por curso, conserva racha, XP, gemas y medallas; camino anterior archivado y disculpa clara |
| Lista de palabras con licencia incompatible | NGSL permite uso comercial, pero su licencia obliga a compartir igual lo derivado. Se usa **sólo para ordenar por frecuencia**, con crédito. Antes de publicar conviene confirmarlo con un abogado. Ninguna lista sin licencia escrita |
| Calificar mal un examen | Revisión humana a petición, e historial de respuestas |
| Voz y textos que salen del teléfono | Aviso de privacidad actualizado antes de encenderlo; el audio se borra al calificar |

## 8. Decisiones que necesito de Rodrigo

1. **¿Pongo a dos personas nativas a revisar inglés?** Recomiendo sí, pero sólo después de aprobar el piloto. Para el piloto bastan unas 10 horas (150 a 250 USD).
2. **¿Autorizas el audio del piloto?** Siete unidades, unos 120,000 caracteres: **menos de 10 USD**. Recomiendo sí; sin audio no se puede juzgar la escucha.
3. **¿Inglés de Estados Unidos o británico?** Recomiendo estadounidense como base, con otros acentos en la escucha desde B1.
4. **¿Dónde se guardan los paquetes?** Recomiendo Cloudflare R2, porque no cobra descarga. Requiere que abras la cuenta; son las mismas llaves que faltan para los en vivo grandes.
5. **¿Qué es gratis?** Recomiendo: curso completo y exámenes gratis; práctica abierta diaria y vidas infinitas en Premium.
6. **¿Apruebas las correcciones de la sección 2?** Recomiendo sí. La más importante es usar dos memorias por palabra en vez de cuatro.
7. **¿Empiezo la fase 1?** Recomiendo sí: no gasta, no se ve y quita de raíz los topes que ya existen.

## 9. Estado

### Fase 1, motor: hecha
| Pieza | Dónde | Qué se comprobó |
| --- | --- | --- |
| Cálculo incremental | `lingo/progress.ts`, `lingo/ledger.ts` | 600 historiales al azar dan lo mismo que el cálculo anterior; 120 partidos, repetidos y en desorden dan lo mismo que el completo. Con 5 años, una lección nueva lee 1 suceso en vez de 14,608 |
| Almacenamiento en el teléfono | `vitalingo/disk.ts`, `vitalingo/book.ts` | Traslado completo, interrumpido y repetido; dos teléfonos sin conexión; cambio de cuenta; borrado; sin espacio |
| Resúmenes y ediciones en el servidor | `routes/lingo.ts`, migración 0059 | Contra Postgres local: desorden, envíos simultáneos, app anterior y borrado de cuenta |
| Memoria | `lingo/memory.ts` | FSRS 6, dos memorias por palabra, retención de 90 %. Se usa `ts-fsrs` 5.4.2: la 6 pide Node 24 y el proyecto usa 22 |
| Paquetes | `lingo/pack.ts`, `vitalingo/packs.ts` | Revisión automática de unidades (15 defectos distintos detectados), descarga con suma de verificación, actualización y borrado |
| Lecciones | `lingo/lesson2.ts` | Las nueve lecciones, repaso dirigido y escritura guiada, con una unidad de mentira |
| Exámenes | `lingo/exam.ts`, `routes/lingo.ts` | Se califican en el servidor, sin mandar las respuestas; 80 % y 70 %; tres días de espera; diploma sólo en C2 |

Arreglos que ya sirven a la edición 1:
- Lo estudiado hace semanas que llegaba tarde regresaba la liga a esa semana.
- Un hueco podía ofrecer la misma palabra dos veces, con y sin mayúscula.
- Al cambiar de cuenta durante una sincronización, la segunda cuenta no empezaba la suya.

**Sin probar:** el traslado en un iPhone real y la velocidad ahí; los ejercicios nuevos no tienen pantallas.

### Notas para quien siga
- Si cambian las reglas de `progress.ts`, hay que subir `LINGO_LEDGER`: los resúmenes guardados se descartan y se recalcula todo.
- La copia anterior (`vitamate.lingo.v1.*`) se conserva en el teléfono una versión más. Después se puede quitar junto con `move` en `book.ts`.
- Un curso se prueba sin abrirlo: renglón en `lingo_editions` con la persona en `testers`. Abrirlo o cerrarlo es cambiar `open`.
- Para descargar paquetes en la web falta añadir su dirección a `connect-src` en `apps/app/vercel.json`.
- Las respuestas abiertas de un examen quedan pendientes (`passed` vacío) hasta que exista el evaluador de la fase 4.

### Falta
- **Fase 2, piloto:** siete unidades de inglés desde español, sus pantallas y el audio de muestra. Necesita las decisiones 1 a 5.
- Pantallas de exámenes, Ajustes para borrar paquetes, aviso de cambio de curso y adaptación de glosario, widgets y medallas.

## Fuentes

- FSRS: [ts-fsrs](https://npmjs.com/package/ts-fsrs)
- Modelo en el iPhone: [Apple, modelos 2025](https://machinelearning.apple.com/research/apple-foundation-models-2025-updates), [foro de Apple](https://developer.apple.com/forums/thread/805378)
- Almacén: [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/)
- Voz: [comparador 2026](https://resources.rework.com/tools/ai-data-infra/best-text-to-speech-apis-2026), [Google](https://cloud.google.com/text-to-speech/pricing)
- Transcripción y evaluación: [OpenAI](https://developers.openai.com/api/docs/pricing)
- Frecuencia: [NGSL](https://www.newgeneralservicelist.com/new-general-service-list)

## Anexo. Programa de inglés, A1 a C2

Cada renglón es una unidad: **situación** · gramática o recurso. Control cada 4 unidades y examen al final de cada nivel. La pronunciación acompaña cada unidad; el vocabulario se asigna al escribirla, por frecuencia y utilidad. Es un borrador propio, sin revisión nativa.

### A1: 24 unidades

Misión del nivel: resolver una situación breve con ayuda visual.

1. **Saludar y despedirse** · be: I, you
2. **Decir tu nombre y deletrear** · alfabeto; my, your
3. **Países e idiomas** · be: he, she, it; from
4. **Números, edad y teléfono** · preguntas con be
5. **Familia** · 's de posesión; his, her
6. **Cosas de todos los días** · a, an; plurales
7. **Pedir en un café** · can I have; please
8. **Dónde está** · there is, there are; in, on, under
9. **La casa** · the; adjetivo antes del nombre
10. **Trabajos y estudios** · presente simple: I, you, we, they
11. **Tu rutina** · presente simple: he, she, it
12. **La hora y los días** · at, on, in con tiempo
13. **Gustos** · like, love, hate + -ing
14. **Comida y compras** · some, any; contables e incontables
15. **Precios y tallas** · how much, how many; this, that, these, those
16. **Ropa y colores** · presente continuo: ahora
17. **La ciudad** · imperativo; direcciones
18. **Transporte** · have to; by bus, on foot
19. **Clima y estaciones** · it como sujeto; adverbios de frecuencia
20. **Habilidades** · can, can't
21. **Ayer** · was, were
22. **Lo que hiciste** · pasado simple regular
23. **Un viaje corto** · pasado simple irregular
24. **Planes para mañana** · going to

### A2: 32 unidades

Misión del nivel: completar una gestión cotidiana.

1. **Hablar de tu semana** · presente simple frente a continuo
2. **Describir personas** · look like, be like; orden de adjetivos
3. **Recuerdos de la infancia** · used to
4. **Contar una anécdota** · pasado continuo y simple
5. **Comparar ciudades** · comparativos
6. **Lo mejor y lo peor** · superlativos
7. **En el restaurante** · would like; a few, a little
8. **Recetas** · secuencia: first, then, after that
9. **Salud y dolores** · should, shouldn't
10. **En la farmacia** · must, mustn't, don't have to
11. **Hotel** · peticiones: could, would
12. **Aeropuerto** · futuro con presente continuo
13. **Invitar y rechazar** · would you like to, shall we
14. **Predecir** · will; I think, maybe
15. **Ofrecer ayuda y prometer** · will de decisión
16. **Experiencias** · presente perfecto: ever, never
17. **Lo que acabas de hacer** · just, already, yet
18. **Cuánto tiempo** · for, since
19. **Mudarse** · too, enough
20. **Tecnología básica** · verbos con partícula frecuentes
21. **Dinero** · verbos con dos objetos
22. **Trabajo diario** · -ing e infinitivo básicos
23. **Hacer una cita** · preguntas indirectas amables
24. **Dar instrucciones** · when, before, after con presente
25. **Condiciones reales** · first conditional
26. **Cosas y lugares** · who, which, that
27. **Naturaleza** · artículos con lugares
28. **Deporte** · play, do, go; adverbios de modo
29. **Noticias sencillas** · pasiva en presente
30. **Inventos** · pasiva en pasado
31. **Mensajes y correos** · so, because, but, although
32. **Celebraciones** · something, anyone, nowhere

### B1: 44 unidades

Misión del nivel: narrar u opinar por dos minutos y escribir 100 palabras.

1. **Presentarte a fondo** · preguntas de sujeto y objeto
2. **Hábitos que cambian** · used to, be used to, get used to
3. **Cambios en tu vida** · presente perfecto frente a pasado
4. **Proyectos en curso** · presente perfecto continuo
5. **Antes de eso** · pasado perfecto
6. **Contar una historia** · tiempos narrativos
7. **Un malentendido** · estilo indirecto: say, tell
8. **Lo que me preguntaron** · preguntas indirectas
9. **Planes firmes y posibles** · going to, will, might
10. **Mañana a esta hora** · futuro continuo
11. **Viaje con problemas** · had to, couldn't, managed to
12. **Reclamar en una tienda** · cortesía: I'm afraid, would you mind
13. **Dar consejo** · should, ought to, had better
14. **Suponer** · must, might, can't be
15. **Reglas de un lugar** · be allowed to, be supposed to
16. **Si pudiera** · second conditional
17. **Deseos** · wish con pasado
18. **Decidir** · unless, as long as, in case
19. **Describir un lugar** · relativas con where, whose
20. **Información extra** · relativas explicativas
21. **Cómo se hace** · pasiva en varios tiempos
22. **Mandar hacer algo** · have something done
23. **Entrevista de trabajo** · preguntas de experiencia
24. **Reuniones** · acuerdo y desacuerdo
25. **Opinar** · in my opinion; matizar con quite, rather
26. **Ventajas y desventajas** · on the one hand, however
27. **Ciencia en la vida diaria** · nombres abstractos; the o sin artículo
28. **Medio ambiente** · cantidades: most, few, plenty of
29. **Cine y series** · adjetivos en -ed e -ing
30. **Música** · so, such, so that
31. **Libros** · verbos con -ing o infinitivo
32. **Cambios de sentido** · stop, remember, try + -ing o infinitivo
33. **Amistad** · verbos con preposición
34. **Emociones** · make, let + verbo
35. **Salud mental y descanso** · adverbios de grado
36. **Comida del mundo** · compuestos y sustantivos como adjetivo
37. **Internet y privacidad** · verbos con partícula separables
38. **Estafas y cuidado** · advertir: watch out, otherwise
39. **Emergencias** · imperativos y secuencia rápida
40. **Historia de un país** · pasiva y fechas
41. **Costumbres** · tend to, be likely to
42. **Dinero y metas** · by, until; plazos
43. **Vivienda** · comparar con as, than, far
44. **Escribir una reseña** · conectores de causa y resultado

### B2: 48 unidades

Misión del nivel: sostener una conversación con desacuerdo y escribir 200 palabras.

1. **Primeras impresiones** · preguntas de confirmación
2. **Identidad** · aspecto: estados y acciones
3. **Rumbos de vida** · third conditional
4. **Arrepentimientos** · wish y if only con pasado perfecto
5. **Presente por culpa del pasado** · condicionales mixtas
6. **Deducir lo que pasó** · must have, can't have
7. **Críticas suaves** · should have, needn't have
8. **Negociar un plazo** · provided that, otherwise, supposing
9. **Trabajar en equipo** · verbos de informe: suggest, insist, deny
10. **Presentar resultados** · describir tendencias
11. **Correos formales** · registro: formal y neutro
12. **Quejas por escrito** · nominalización básica
13. **Debatir** · conceder y contestar
14. **Persuadir** · énfasis con do y auxiliares
15. **Noticias** · pasiva de informe: is said to
16. **Titulares** · elipsis y verbos cortos
17. **Ciencia y datos** · precisión: roughly, up to, at least
18. **Salud pública** · causa: lead to, result in, stem from
19. **Energía y clima** · futuro perfecto
20. **Ciudades del futuro** · futuro perfecto continuo
21. **Tecnología y trabajo** · relativas reducidas
22. **Aprender mejor** · cláusulas con participio
23. **Creatividad** · gerundios como sujeto
24. **Arte** · describir con adjetivos compuestos
25. **Viajar lento** · inversión tras adverbios negativos, primera parte
26. **Aventura** · narración: pasado perfecto continuo
27. **Humor** · dobles sentidos y juegos de sonido
28. **Citas y relaciones** · verbos con partícula de relaciones
29. **Crianza** · would y used to para hábitos
30. **Vejez** · artículos con grupos: the elderly
31. **Justicia** · obligación y permiso formales
32. **Consumo** · cuantificadores: neither, either, none
33. **Publicidad** · comparativos dobles: the more, the better
34. **Economía diaria** · preposiciones tras nombres y adjetivos
35. **Emprender** · sustantivos contables y no: matices
36. **Entrevistas difíciles** · ganar tiempo: well, the thing is
37. **Explicar un proceso** · secuencias complejas
38. **Resolver un conflicto** · lenguaje diplomático
39. **Hablar por teléfono** · aclarar y confirmar
40. **Acentos del mundo** · habla conectada y reducciones
41. **Deporte y cuerpo** · colocaciones con make, do, take, have
42. **Comida y cultura** · uso de it: preparar el sujeto
43. **Mitos** · even if, even though, despite
44. **Mente** · sustantivos derivados: -ness, -ity, -ment
45. **Redes sociales** · lenguaje informal y abreviado
46. **Historia personal** · it-cleft: it was… that
47. **Escribir un ensayo** · estructura y cohesión
48. **Resumir** · parafrasear sin copiar

### C1: 48 unidades

Misión del nivel: argumentar cinco minutos y escribir 300 palabras.

1. **Precisión al hablar** · matizar: to some extent, arguably
2. **Argumentar en serio** · premisa, prueba y conclusión
3. **Refutar** · concesión avanzada: much as, albeit
4. **Negociación** · condicionales sin if: should you, were it to
5. **Liderar reuniones** · turnos, interrumpir con tacto
6. **Mala noticia** · suavizar y atenuar
7. **Presentación larga** · marcadores de discurso
8. **Preguntas difíciles** · evadir, reconducir, reconocer límites
9. **Leer entre líneas** · presuposición e implicatura
10. **Ironía** · tono y énfasis contrastivo
11. **Ensayo académico** · nominalización densa
12. **Citar y atribuir** · verbos de informe con postura
13. **Datos discutibles** · cautela: appear to, be thought to
14. **Método** · pasiva avanzada y agentes
15. **Causas complejas** · encadenar causa y efecto
16. **Definir** · relativas avanzadas: of which, whereby
17. **Ética** · modalidad de juicio
18. **Derecho en palabras simples** · shall, hereby: reconocerlos
19. **Medicina para pacientes** · registro experto y cotidiano
20. **Finanzas** · metáforas de movimiento
21. **Política sin gritar** · distancia y neutralidad
22. **Periodismo** · estructura y sesgo
23. **Entrevista en vivo** · habla rápida y reparaciones
24. **Reportaje** · ritmo y orden de la información
25. **Inversión** · hardly, not only, no sooner
26. **Énfasis** · what-cleft y adelantar información
27. **Elipsis y sustitución** · so, do so, one, ones
28. **Cohesión** · referencia y cadenas léxicas
29. **Artículos difíciles** · genérico, único y abstracto
30. **Preposiciones finas** · matices de over, through, by
31. **Verbos con partícula abstractos** · come across, put down to
32. **Colocaciones fuertes** · adverbio + adjetivo
33. **Expresiones fijas** · uso y frecuencia real
34. **Familias de palabras** · prefijos y sufijos cultos
35. **Falsos amigos avanzados** · contraste con español
36. **Registro** · una idea en cuatro tonos
37. **Cartas de peso** · motivación, recomendación
38. **Informe** · recomendaciones y alcance
39. **Propuesta** · viabilidad e impacto
40. **Crítica cultural** · evaluar sin adjetivos vacíos
41. **Relato** · punto de vista y voz
42. **Diálogo creíble** · contracciones y omisiones
43. **Poesía y canción** · ritmo e imagen
44. **Acentos y variedades** · léxico de EE. UU., Reino Unido y otros
45. **Habla profesional** · jerga: entenderla y evitarla
46. **Debate formal** · cierre y réplica
47. **Conferencia** · tomar notas y sintetizar
48. **Mediar** · explicar a otra persona lo leído

### C2: 44 unidades

Misión del nivel: adaptar una misma idea a dos públicos, al hablar y al escribir.

1. **Matiz mínimo** · sinónimos que no lo son
2. **Subtexto** · lo dicho, lo callado
3. **Humor inglés** · subestimar y exagerar
4. **Sarcasmo** · entonación y contexto
5. **Juegos de palabras** · polisemia y homofonía
6. **Referencias culturales** · alusiones frecuentes
7. **Modismos vivos** · variar y romper expresiones
8. **Metáfora** · sostenerla y mezclarla a propósito
9. **Connotación** · palabras con carga
10. **Eufemismos** · política, empresa y muerte
11. **Tabú y cortesía** · qué decir y a quién
12. **Cambio de registro** · dentro de una misma charla
13. **Voz propia** · ritmo y longitud de frase
14. **Retórica** · paralelismo, anáfora y tríadas
15. **Discurso memorable** · apertura y cierre
16. **Improvisar** · hablar cinco minutos sin guion
17. **Entrevista hostil** · mantener la postura
18. **Negociar a varias bandas** · ambigüedad estratégica
19. **Mediación intercultural** · explicar sin juzgar
20. **Interpretar** · resumir oralmente al instante
21. **Traducir ideas** · equivalencia y pérdida
22. **Editar a otros** · señalar con precisión
23. **Editarte** · cortar sin perder
24. **Texto legal** · ambigüedad y alcance
25. **Texto científico** · densidad y claridad
26. **Filosofía** · distinciones finas
27. **Historia e interpretación** · sesgo del narrador
28. **Economía y poder** · agencia escondida en la gramática
29. **Columna de opinión** · tono y autoridad
30. **Reseña exigente** · elogio con reservas
31. **Sátira** · imitar un género
32. **Cuento** · economía y elipsis
33. **Novela: voces** · dialecto y clase social
34. **Poesía** · sonido, corte y ambigüedad
35. **Teatro** · intención detrás de la frase
36. **Inglés antiguo en el actual** · restos: lest, whence, subjuntivo
37. **Subjuntivo** · be it, suffice it to say
38. **Sintaxis poco común** · inversión y posposición literarias
39. **Variación mundial** · India, Nigeria, Singapur, Caribe
40. **Habla veloz** · solapamientos y medias frases
41. **Jerga que envejece** · fechar una palabra
42. **Lenguaje y prejuicio** · nombrar con cuidado
43. **Proyecto: investigar** · fuentes, postura y texto largo
44. **Proyecto: defender** · exposición y preguntas
