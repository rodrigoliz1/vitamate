# VITARUN

Registro de actividades con GPS dentro de VITAMATE: correr, pista, trail, caminar, senderismo, bicicleta, caminadora y bici fija.

## Arquitectura

- **Un solo motor** (`packages/domain/src/run/live.ts`, `LiveRun`). La web lo usa directo; en el iPhone, `RunRecorder.swift` lo ejecuta con JavaScriptCore desde `run-engine.js`, que genera `vite.config.ts`. Por eso el resultado en vivo y el análisis posterior coinciden.
- **Primero el dispositivo.** Cada lectura se escribe a disco al llegar. Si la app se cierra, al volver se ofrece seguir o guardar; el hueco cuenta como pausa.
- **Sincronización cifrada.** `services/vaultStore.ts` ↔ `/v1/run`. El servidor guarda los registros y los recorridos sellados con `HEALTH_DATA_KEY`. Cada registro lleva identificador y época: repetir un envío no duplica.
- **Lo público va aparte.** Publicaciones, segmentos, clubes y VITA LIVE reciben una copia recortada. El servidor vuelve a aplicar las zonas ocultas y firma la tarjeta (`services/runShare.ts`): el cliente no puede saltárselas.
- **Reloj.** Graba con `HKWorkoutSession` y manda las lecturas al iPhone, que las analiza con el mismo motor.

## Cómo se calcula

| Dato | Método |
| --- | --- |
| Distancia | Haversine sobre lecturas con precisión de 50 m o mejor. Se suma por trozos de 1.6 veces la precisión (5 a 20 m) para no contar el temblor. Los saltos imposibles para el deporte se descartan. |
| Hueco de señal | Más de 15 s: línea recta entre los dos puntos reales, informada aparte. No se inventan puntos. |
| Desnivel | Mediana de las últimas lecturas; suma al superar 1.5 m con barómetro o 4 m con GPS. |
| Ritmo actual | Últimos 20 s, con la velocidad Doppler del GPS si existe. |
| Calorías | Estimación con el peso: ecuaciones del ACSM a pie, MET del Compendio en bicicleta. Se muestra con «≈». |
| Carga | Minutos por esfuerzo percibido (1 a 10). Describe lo hecho; no predice lesiones. |
| Zonas de pulso | Sólo con un pulso máximo medido por la persona. No se usa una fórmula por edad. |
| Récords | Mejor tramo dentro de la actividad. Lo escrito a mano y lo simulado no cuentan. |

Los planes sólo se aligeran (dolor, esfuerzo muy alto, malas sensaciones, 50 % más de lo habitual o semana incompleta); nunca agregan carga.

## Privacidad

- Todo es privado al crearse. Publicar siempre es una acción de la persona.
- Al compartir se recortan principio, final y zonas ocultas; el pulso y las calorías se ocultan por defecto.
- VITACOACH recibe cifras, nunca coordenadas, títulos ni notas, y sólo si está activado.
- VITA LIVE: amistades elegidas, de 1 a 12 horas. Al terminar se borra la última posición.
- No se escriben coordenadas en los registros del servidor.

## Publicar

1. Migraciones `202701010051` y `202701010052`, antes que la API. No borran ni cambian datos existentes.
2. API, después web y al final la compilación de iPhone (45).
3. El App ID del reloj necesita la capacidad HealthKit.

## Límites conocidos

- En la web no hay calles de fondo, sólo el trazo, y la grabación exige la página abierta y la pantalla encendida.
- Trazar rutas nuevas sobre el mapa existe sólo en el iPhone, usa caminos a pie de Apple Mapas y necesita conexión. En la web se importa un GPX o se convierte una actividad. Una ruta en bici no toma en cuenta ciclovías.
- Apple Mapas no permite descargar mapas: sin conexión se graba y se sigue la ruta, pero el fondo puede salir vacío.
- Navegación: avisa de los giros, de las salidas de la ruta y de lo que falta, calculado sobre el trazo; no dice nombres de calles.
- El mapa de calor es sólo personal. Uno general exige muchas personas y un método de anonimato.
- VITA LIVE no tiene enlaces públicos ni avisa a servicios de emergencia.
- La importación de Strava o Garmin es por archivo (GPX, TCX, FIT). Conectar sus cuentas exige que aprueben a VITAMATE en sus programas.

## Falta probar en un dispositivo real

Precisión y batería en una corrida larga con pantalla bloqueada; cadencia y barómetro; voz con música; banda de pulso y sensores Bluetooth; guardar en Salud; Apple Watch completo; VITA LIVE entre dos cuentas.
