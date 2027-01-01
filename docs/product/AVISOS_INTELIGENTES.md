# Avisos inteligentes

Dos sistemas que no se enciman:

- **En el teléfono** (`packages/domain/src/engagement/notices.ts`): comidas, entrenamiento, agua, frase del día, cierre del día y regreso los días 3, 5, 7, 10, 14, 21 y 30. Funcionan sin internet y usan datos que no salen del teléfono.
- **Desde el servidor** (`apps/api/src/services/nudges.ts` decide, `nudgePush.ts` manda): racha de VitaLingo o VITALEARN en peligro, Pico extraña, tu turno en un juego, la liga cierra hoy, historias sin ver, regreso y novedades sin probar.

## Cómo corre
La base (migración `202701010054`) llama cada hora a `GET /v1/notifications/tick` con una llave que ella misma generó. La misma llamada manda los recordatorios de citas de VITAMATE PRO.

## Reglas
- De 9:00 a 21:59, hora de cada teléfono. Al menos 2 h 30 min entre uno y otro.
- Tope diario: Suave 1, Activo 3 (de fábrica), Constante 5, No 0. Se elige en Ajustes. Quien tenía apagado «Seguimiento» empieza en No.
- Sólo llegan a teléfonos con la versión 46 o posterior: las anteriores no tienen cómo apagarlos.
- Tres seguidos sin abrir de un mismo tipo: la mitad de frecuencia. Seis: la cuarta parte.
- Ausencia: diario hasta el día 7, cada 2 días hasta el 14, cada 3 hasta el 30, semanal hasta el 90, y después nada.
- No se repite el mismo texto mientras haya otro sin usar.
- Nunca mencionan salud, peso, comida, ciclo ni nombres de otras personas: se leen con el teléfono bloqueado.
- Los textos están escritos de antemano, en español e inglés. No cuestan.

## Detenerlos
En la base: `select cron.unschedule('vitamate-avisos');`
