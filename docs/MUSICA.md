# Música en historias y publicaciones

## Qué hay

- **Pistas:** 12 piezas originales de VITAMATE, de un minuto. Suenan en historias (15 segundos con foto, o lo que dure el video) y publicaciones (30 segundos). La persona escoge qué parte.
- **Canciones:** se busca una canción conocida y se muestra su nombre con enlace a Apple Music. No suena y no se guarda su portada.

## Por qué no suenan las canciones famosas

Ponerle una canción a una foto o un video necesita permiso de quien tiene los derechos. Instagram paga esos contratos. Revisado el 30 de diciembre de 2026:

- Apple (vistas previas de iTunes y MusicKit): no permite combinar su música con otro contenido.
- Deezer: uso no comercial y sin imágenes.
- Jamendo: el uso comercial requiere una licencia pagada.

Esto es una lectura de sus condiciones, no una opinión legal.

## Cómo sumar música con licencia

El catálogo vive en la tabla `social_tracks`. No hace falta actualizar la app.

1. Tener por escrito el permiso para usarla con fotos y videos de las personas usuarias, en todos los países donde esté la app.
2. Subir el archivo `.m4a` al almacén `music`, con un nombre nuevo.
3. Agregar la fila con título, artista, ánimo, duración, archivo y el permiso en `rights`.

Para retirar una pista: `update social_tracks set active = false where id = '…'`. Deja de sonar y de aparecer en todo lo ya publicado, aunque la etiqueta pintada sobre una historia dura hasta que venza.

## Cómo se hicieron las pistas

`music/synth.mjs` genera el sonido con fórmulas y `music/tracks.mjs` tiene las partituras; no se usó ninguna grabación ni muestra. `node music/build.mjs` las crea en `music/out` (requiere Mac, por `afconvert`) y `apps/api/scripts/upload-music.mjs` las sube.

Si se cambia una pista ya publicada, hay que darle otro nombre de archivo: los teléfonos guardan la copia anterior.

## Reglas del sonido

- El inicio empieza callado para no cortar lo que la persona viene oyendo. Al activar el sonido, vale para todas las publicaciones.
- Suena una sola pista a la vez: la que pasa por el centro de la pantalla.
- Se calla al abrir algo encima, cambiar de pestaña o salir de la app.
- Con pista, el sonido original del video se quita; en historias se puede volver a activar.
