# VITACITY · World Edition

Juego de propiedades para dos a cuatro lugares, con personas, bots o los dos. Todo el dinero es virtual: no se compra, no se cambia y no paga nada fuera de la partida.

## Dónde está cada cosa

| Parte | Archivos |
| --- | --- |
| Reglas y números, por versión | `packages/domain/src/games/city/rules.ts` |
| Motor (sin pantalla ni red) | `packages/domain/src/games/city/engine.ts` |
| Bots | `packages/domain/src/games/city/bot.ts` |
| Pasos para animar lo que pasó | `packages/domain/src/games/city/show.ts` |
| Tiempo por turno e inactividad | `packages/domain/src/games/clock.ts` |
| Salas, jugadas y reloj en el servidor | `apps/api/src/routes/games.ts` |
| Base de datos | `supabase/migrations/202612310042_vitacity.sql` (sólo agrega columnas, una tabla y funciones) |
| Pantallas | `apps/app/src/games/city/` |
| Imágenes del paquete oficial | `apps/app/public/media/vitacity/` |

## Cómo funciona

- El servidor tira los dados, baraja y decide. El teléfono sólo manda la jugada; las semillas y los mazos nunca salen del servidor.
- Cada jugada se guarda sobre una versión: si dos llegan a la vez, sólo entra una y la otra se vuelve a intentar.
- Una partida guarda la versión de reglas con la que empezó. Para cambiar precios o rentas se agrega una versión nueva en `CITY_RULES`; no se edita la que ya está en juego.
- Una cuenta ocupa un solo lugar. Quien sale o es expulsado no puede volver.

## Tiempo e inactividad

| Momento | Segundos |
| --- | --- |
| Tirar, cárcel y viaje | 20 |
| Comprar | 25 |
| Subasta | 15 |
| Administrar | 30 |
| Deudas y tratos | 40 |
| Mercado | 60 |

Al terminarse el tiempo se juega en automático. A la tercera vez seguida la persona sale y sus ciudades quedan libres. Una jugada propia vuelve el conteo a cero. Póquer, blackjack, VitaCards y dominó siguen la misma idea; ajedrez, damas, estrellas y línea no, porque se juegan por turnos sin prisa. El reloj avanza cuando alguien de la mesa la tiene abierta.

## Límites conocidos

- Con los números de la versión 1 casi nadie quiebra y construir rara vez se paga dentro de 12 o 24 rondas.
- Los bots deciden con reglas fijas; no aprenden de las personas.
