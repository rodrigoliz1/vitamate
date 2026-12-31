# VITALEARN

Academia de aprendizaje dentro de VITAMATE. Ruta `/vitalearn`; se entra desde Aprende (pestaña Social) y desde Hoy.

## Arquitectura

| Capa | Dónde | Depende de |
|---|---|---|
| Motor (modelos, lector de contenido, calificación, progreso, repaso, XP, rachas, ligas) | `packages/domain/src/learn` | nada: funciones puras |
| Contenido oficial | `packages/domain/src/learn/content` (`@vitamate/domain/learn-content`) | motor |
| Servidor (copia de la cuenta, clasificación, certificados, tutor, editorial) | `apps/api/src/routes/learn.ts` y migración `202612310043_vitalearn.sql` | motor y contenido |
| Interfaz | `apps/app/src/vitalearn` | motor, contenido y servicios de la app |

Para separarlo en otra app bastan el motor, el contenido, la ruta del servidor y la carpeta de interfaz; la cuenta, los amigos y la IA se conectan por tres servicios.

## El progreso es una lista de sucesos

El teléfono guarda lo que la persona hizo (lección, repaso, evaluación) con sus respuestas y un identificador único.
XP, dominio, racha, logros y liga **se calculan** a partir de esa lista con la misma función en el teléfono y en el servidor.

- Repetir un envío no suma dos veces: el identificador es la llave.
- Sin conexión se guarda y se envía después; dos dispositivos se unen sin conflictos.
- El servidor vuelve a calificar cada respuesta; el XP nunca se recibe ya calculado.

Límite conocido: el contenido y sus respuestas viajan con la app, así que alguien con conocimientos técnicos podría
enviar respuestas correctas sin leer. El daño se limita con un tope de sucesos por día y porque cada recompensa es única.

## Reglas (configurables en `rules.ts`)

- **XP:** lección 10 (+5 sin errores), repaso 5 (máximo 4 al día), evaluación aprobada 20, unidad 30, curso 100. Cada una una sola vez, salvo el repaso.
- **Aprobar:** 80 %. No aprobar no bloquea nada.
- **Repaso espaciado (Leitner, versión 1):** cajas 0 a 5 con intervalos de 0, 1, 3, 7, 16 y 35 días. Un acierto sube una caja
  solo si el concepto ya tocaba; un fallo baja dos y lo pone para hoy. El dominio (caja/5) es una estimación.
- **Recomendación:** primero repasos vencidos; luego la siguiente lección del curso activo; luego un curso de los intereses elegidos.
- **Dificultad:** en práctica libre se priorizan los conceptos con caja baja y, entre ellos, los ejercicios más fallados. No se usa el tiempo de respuesta.
- **Racha:** cuenta los días con una actividad válida, con la fecha local del teléfono. Cada 7 días de estudio se gana un comodín
  (máximo 2) que cubre solo un día perdido.
- **Niveles por academia:** Explorador 0, Aprendiz 100, Avanzado 300, Especialista 700, Maestro 1500 XP. Son de juego, no una certificación.
- **Ligas:** Bronce a Élite, por XP de la semana (lunes a domingo): se sube al alcanzar la meta de la liga y se baja con menos de 30.

## Contenido y edición

Formato de texto descrito en `packages/domain/src/learn/parse.ts`. `validateCourse` impide publicar contenido incompleto.
Estados: `draft` → `review` → `specialist_review` → `published` / `unpublished`. Los tres cursos iniciales van como
**beta**: redactados con fuentes, **sin revisión de una persona especialista**. La app lo dice.

Publicar o corregir sin actualizar la app (requiere `ADMIN_BOOTSTRAP_TOKEN`):

```
node apps/api/scripts/publish-course.mjs ruta/curso.txt published "Nombre de quien revisó"
```

## Privacidad

- VITALEARN no lee peso, comidas, sueño, ciclo ni documentos, y el tutor no los recibe.
- La liga es voluntaria: sin activarla nadie ve nada. Solo se comparten nombre de usuario, XP y liga.
- Borrar la cuenta borra todo (llaves con `on delete cascade`). Desde Ajustes se puede exportar y borrar el progreso.
