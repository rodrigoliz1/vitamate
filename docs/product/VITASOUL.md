# VITASOUL

Un lugar para detenerse: respirar, descansar, escribir y, si se quiere, vivir la fe propia. Se entra desde Hoy.

## Qué hay (etapas 1 y 2)
- **Momentos:** «Comienza tu día» (idea o pasaje, intención, un minuto de calma), «Haz una pausa» y «Cierra tu día»
  (ánimo, agradecimiento o examen, calma y sonido para dormir).
- **Calma:** respiración con 4 ritmos cómodos, 3 pausas guiadas por texto, 10 ambientes mezclables y pantalla para dormir.
- **Diario:** gratitud, intención, reflexión, oración y notas; buscar, favoritas, editar, exportar, Face ID.
- **Mi camino:** sin religión, católico o cristiano (evangélico o protestante). 49 pasajes, oraciones, rosario, examen y calendario.

## Reglas
- Ningún texto sagrado sale de la IA. `bible.ts` se extrajo de la Reina-Valera 1909 (dominio público, eBible.org);
  sólo se quitaron encabezados de salmos, corchetes y letras capitales. La reflexión propia siempre va aparte y con su nombre.
- Sin rachas, puntos, ligas ni VITACOINS. El ánimo bajo sólo muestra líneas de ayuda: no diagnostica.
- Religión, ánimo y diario viven cifrados en el dispositivo (`soul-<cuenta>`): no van al servidor, a la IA ni a las copias.
  Guardar un camino de fe pide consentimiento. Borrar la cuenta desde el dispositivo también borra esto en él.
- **El contenido religioso está cerrado en producción.** Sólo se ve en desarrollo o compilando con `VITE_SOUL_PATH=1`.
  Se abre cuando alguien de cada tradición lo apruebe: ver `VITASOUL_revision.md`.

## Dónde vive
- `packages/domain/src/soul/` (sonidos, calendario, textos), `apps/app/src/soul/` (pantallas),
  `SoulSoundPlugin.swift` (sonido con la pantalla apagada, temporizador y pantalla bloqueada).

## Límites conocidos
- Los pasajes del camino católico usan una traducción protestante, y así lo dice la pantalla. Falta una católica verificada.
- No hay evangelio del día ni santo del día: el leccionario en español tiene derechos reservados.
- El calendario omite san José y la Anunciación cuando caen en Semana Santa u octava de Pascua, porque se trasladan.
- El contenido religioso sólo está en español. Sin narración, programas, recordatorios, Apple Health ni VITACOACH (etapa 3).
- En la web del teléfono el sonido puede detenerse al apagar la pantalla; en la app de iPhone no debería.
