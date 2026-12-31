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

## Reglas clásicas (versión 2)

Las partidas nuevas usan `CITY_RULES[2]`. Las que empezaron con la versión 1 terminan con ella.

- Ocho grupos de color de dos o tres ciudades. Con el color completo la renta sin casas se duplica y se puede construir: hasta cuatro casas por ciudad y luego un hotel, siempre parejo.
- Los dobles repiten turno; al tercero seguido se va a la cárcel. Caer en Cárcel también detiene.
- De la cárcel se sale con dobles, pagando $100 o con una carta. Al tercer intento sin dobles se paga a fuerza y se avanza. Salir con dobles no da otro tiro.
- Se construye, vende, hipoteca y negocia en cualquier momento del turno propio. Hipotecar da la mitad del precio; liberar cuesta 10% más; las casas se venden a la mitad. Un color con casas no se hipoteca ni se cambia.
- Quien no puede pagar quiebra: si le debía a una persona, esa persona recibe el efectivo y las ciudades (sin casas); si no, quedan libres.
- Express son 12 rondas, Classic 24 y Completo se juega hasta que quede una persona (tope de 100 rondas).
- Sin límite (`goal` 1000) no cuenta rondas y termina con la primera bancarrota; gana quien tenga más patrimonio. Rentas, impuestos, cartas y multas pueden dejar el saldo hasta en -$500 (`CITY_CREDIT`); comprar, construir, pujar y negociar siempre piden tener el dinero. Si alguien se rinde o sale, la partida sigue mientras queden dos.
- En el tablero cada ciudad se pinta del color de quien la tiene y muestra la renta que se paga en ese momento; la franja es su grupo.

## Cómo funciona

- El servidor tira los dados, baraja y decide. El teléfono sólo manda la jugada; las semillas y los mazos nunca salen del servidor.
- Cada jugada se guarda sobre una versión: si dos llegan a la vez, sólo entra una y la otra se vuelve a intentar.
- Contra bots, el teléfono guarda con qué reglamento empezó (`rules`); el servidor comprueba con el actual y, si no cuadra, con el primero.
- Una partida guarda la versión de reglas con la que empezó. Para cambiar precios o rentas se agrega una versión nueva en `CITY_RULES`; no se edita la que ya está en juego.
- Una cuenta ocupa un solo lugar. Quien sale o es expulsado no puede volver.

## Tiempo e inactividad

| Momento | Segundos |
| --- | --- |
| Tirar y cárcel | 30 (20 en la versión 1) |
| Viaje | 20 |
| Comprar | 25 |
| Subasta | 15 |
| Administrar | 45 (30 en la versión 1) |
| Deudas y tratos | 40 |
| Mercado (sólo versión 1) | 60 |

Al terminarse el tiempo se juega en automático. A la tercera vez seguida la persona sale y sus ciudades quedan libres. Una jugada propia vuelve el conteo a cero. Póquer, blackjack, VitaCards y dominó siguen la misma idea; ajedrez, damas, estrellas y línea no, porque se juegan por turnos sin prisa. El reloj avanza cuando alguien de la mesa la tiene abierta.

## Límites conocidos

- En simulaciones de cuatro bots, una partida Completo termina en unas 25 rondas. En Express entre dos rara vez alcanza el tiempo para juntar un color.
- Los bots deciden con reglas fijas; no aprenden de las personas.
