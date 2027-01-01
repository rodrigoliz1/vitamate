# VITASOUL

Un lugar para detenerse: respirar, descansar, escribir y, si se quiere, vivir la fe propia. Se entra desde Hoy.

## Qué hay (etapas 1 y 2)
- **Momentos:** «Comienza tu día» (idea o pasaje, intención, un minuto de calma), «Haz una pausa» y «Cierra tu día»
  (ánimo, agradecimiento o examen, calma y sonido para dormir).
- **Calma:** respiración con 4 ritmos cómodos, 3 pausas guiadas por texto, 10 ambientes mezclables y pantalla para dormir.
- **Diario:** gratitud, intención, reflexión, oración y notas; buscar, favoritas, editar, exportar, Face ID.
- **Mi camino:** sin religión, católico, cristiano (evangélico o protestante), judaísmo, islam,
  budismo e hinduismo. Lecturas, oraciones, contadores (rosario, tasbih, mala, japa) y calendario de cada tradición.
  Islam suma horas de oración y alquibla; judaísmo, hora de velas y fin del Shabat (la ubicación se usa sólo en el teléfono).

## Reglas
- Ningún texto sagrado sale de la IA. `bible.ts` se extrajo de la Reina-Valera 1909 (dominio público, eBible.org);
  sólo se quitaron encabezados de salmos, corchetes y letras capitales. La reflexión propia siempre va aparte y con su nombre.
- Otras tradiciones (`scriptures.ts`): Corán en árabe con traducción de QuranEnc, Pirkei Avot y Tanaj de Sefaria,
  Dhammapada y suttas de SuttaCentral, Bhagavad Gita de gita/gita. Donde no hay traducción libre al español,
  va el original y un «sentido» escrito por nosotros y rotulado así.
- Bendición de velas, Hamotzí, Shehejeyanu, preceptos, refugios y mantras de la mala se escribieron según su fórmula usual,
  sin copiarse de una fuente: son lo primero que hay que cotejar.
- Sin rachas, puntos, ligas ni VITACOINS. El ánimo bajo sólo muestra líneas de ayuda: no diagnostica.
- Religión, ánimo y diario viven cifrados en el dispositivo (`soul-<cuenta>`): no van al servidor, a la IA ni a las copias.
  Guardar un camino de fe pide consentimiento. Borrar la cuenta desde el dispositivo también borra esto en él.
- El contenido religioso está abierto a todos desde la versión 35, por decisión de Rodrigo (31-dic-2026). Sigue sin revisión
  de una autoridad de cada tradición: `VITASOUL_revision.md` reúne todo lo que conviene cotejar.
- Si un ambiente sigue sonando fuera de VITASOUL, aparece un reproductor flotante (`MiniPlayer.tsx`) que se arrastra,
  pausa, quita o regresa a donde se encendió. `playing.ts` guarda el estado sin cargar VITASOUL en el resto de la app.

## Dónde vive
- `packages/domain/src/soul/` (sonidos, calendario, textos), `apps/app/src/soul/` (pantallas),
  `SoulSoundPlugin.swift` (sonido con la pantalla apagada, temporizador y pantalla bloqueada).

## Límites conocidos
- Nadie de estas tradiciones ha revisado el contenido. Las horas de oración se compararon con aladhan.com y coincidieron
  al minuto (un Asr difirió en uno). Las fechas islámicas pueden variar un día según el avistamiento de la luna;
  las budistas e hindúes están anotadas por año y habrá que agregar los siguientes.
- Los pasajes del camino católico usan una traducción protestante, y así lo dice la pantalla. Falta una católica verificada.
- No hay evangelio del día ni santo del día: el leccionario en español tiene derechos reservados.
- El calendario omite san José y la Anunciación cuando caen en Semana Santa u octava de Pascua, porque se trasladan.
- El contenido religioso sólo está en español. Sin narración, programas, recordatorios, Apple Health ni VITACOACH (etapa 3).
- En la web del teléfono el sonido puede detenerse al apagar la pantalla; en la app de iPhone no debería.
