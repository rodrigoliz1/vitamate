# VITAMATE PRO

Estado al 1 de enero de 2027: **abierto**. Portal en `https://pro.vitamate.mx` (proyecto `vitamate-pro` de Vercel), web y compilación 47 para iPhone. Migraciones 0053 a 0055 aplicadas. Falta probarlo con cuentas reales en producción.

## Cómo está armado

| Pieza | Dónde | Qué hace |
|---|---|---|
| App del paciente | `apps/app/src/pro/Mine.tsx` | Invitación, permisos, planes, mensajes, citas, cuestionarios, desvincular, llevarse sus datos |
| Modo profesional en el iPhone | `apps/app/src/pro/Work.tsx` | Pacientes, avance, mensajes, agenda, propuestas y ajustes rápidos, con la misma sesión |
| Portal web | `apps/pro` | Edición completa: expedientes, planes, rutinas, plantillas, reportes, equipo y verificación |
| API | `apps/api/src/routes/pro.ts` | `POST /v1/pro/<nombre>`; los identificadores van en el cuerpo, no en la dirección |
| Reglas compartidas | `packages/domain/src/pro` | Cálculos, límites y validación iguales en los tres lados |
| Base | `supabase/migrations/202701010053_vitamate_pro.sql` | Tablas `pro_*` y funciones que deciden cada permiso |

El portal va aparte porque necesita pantalla ancha y otro nivel de sesión, y así la app del paciente no carga código de expedientes. Comparte cuenta, API y reglas: no hay usuarios, alimentos ni ejercicios duplicados.

El plan profesional se **pone encima** del propio (`withProPlans`): no lo borra. Al dejar de seguirlo, el propio vuelve. Nutrición y entrenamiento son independientes.

## Seguridad

- Las tablas `pro_*` tienen RLS sin políticas. Sólo el servidor llama a sus funciones, y cada una revisa rol, relación vigente, categoría autorizada y organización.
- El rol profesional sale de la verificación hecha por la persona dueña en el portal. El cliente no puede mandarlo.
- Ver pacientes exige segundo paso (`PRO_MFA_REQUIRED`, encendido por omisión).
- Expedientes, planes, mensajes y respuestas se guardan cifrados con `HEALTH_DATA_KEY`. Si se pierde la llave, no se recuperan.
- Los archivos salen con una dirección firmada que vence en un minuto.
- El expediente no se edita en silencio: una corrección crea otro registro que reemplaza al anterior. Las consultas quedan en `pro_audit`.
- La recepción ve agenda, no expedientes.

## Sin conexión y conflictos

| Caso | Regla |
|---|---|
| Paciente sin internet | Ve el último plan guardado en su teléfono |
| Mensaje, respuesta, cita o propuesta sin internet | Espera en una fila. Cada envío lleva su identificador: repetirlo no lo duplica |
| El servidor rechaza un envío | Sale de la fila y se avisa. No detiene los demás |
| Dos ventanas editan el mismo plan | El borrador lleva número de revisión. El guardado atrasado se rechaza |
| Publicar | Crea una versión nueva; las anteriores no cambian |
| Mismo consumo registrado | Sólo cuenta lo que registra el paciente. Nada se marca solo |

## Fases y criterios

| Fase | Criterio | Comprobado |
|---|---|---|
| 1 Infraestructura | Nadie ve a quien no atiende; una invitación sirve una vez | Pruebas de integración; invitar, aceptar y terminar en pantalla |
| 2 Nutrición | Publicar una versión llega al paciente; una alergia pide confirmación | Pruebas; portal, app y registro de media porción en pantalla |
| 3 Entrenamiento | Asignado no cuenta como hecho | Pruebas; editor y publicación en pantalla |
| 4 Portal | Agenda, mensajes y modo del iPhone usan los mismos datos | Pedir y confirmar una cita, atender una solicitud y publicar desde el teléfono |
| 5 VITACOACH y equipos | VITACOACH no cambia un plan profesional; una clínica no ve a otra | Pruebas del servidor. **Falta** una conversación real con el proveedor |
| 6 Expansión | Límites en el servidor; directorio sólo con verificados | Pruebas. Sin precios ni cobros |

Pruebas con base real: `sh supabase/local/start.sh` y luego `npx tsx --test tests/pro.integration.test.ts` en `apps/api`. **Si no hay Postgres local se omiten**, también en GitHub: antes de publicar hay que correrlas en una Mac con la base encendida o agregar Postgres al flujo de GitHub.

## Cómo se publicó (pasos hechos; el 9 sigue pendiente)

1. Revisión legal de la lista de abajo.
2. Respaldar la base y aplicar `202701010053_vitamate_pro.sql`. Sólo agrega.
3. Supabase: activar segundo paso por app de códigos (TOTP).
4. API: confirmar `HEALTH_DATA_KEY` y su respaldo; `PRO_MFA_REQUIRED=true`; `PRO_DRAFTS_ENABLED=false`; `CRON_SECRET`; `PRO_ORIGIN` ya vale `https://pro.vitamate.mx`.
5. Portal: proyecto aparte con raíz `apps/pro`, subdominio y variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y `VITE_API_BASE_URL=https://api.vitamate.mx`.
6. Recordatorios de citas: ya salen cada hora con `vitamate-avisos` (migración 0054), que llama a `/v1/notifications/tick`.
7. App: `VITE_PRO_URL` con la dirección del portal, versión nueva para iPhone y subir `NEWEST_IOS_BUILD`.
8. Publicar el aviso de privacidad actualizado antes o junto con la app.
9. Probar con dos cuentas ficticias en producción antes de invitar a alguien real.

Para volver atrás: publicar la versión anterior de API y app. Las tablas pueden quedarse; no afectan lo demás.

## Expedientes: conservar, exportar y borrar

Decisión de Rodrigo (1 de enero de 2027): borrar expedientes está permitido. Conservarlos, cuidarlos o borrarlos es responsabilidad de cada profesional. Está dicho en los términos (sección 13) y en el aviso de privacidad (sección 9).

- **Exportar:** un PDF por persona, o todos en un ZIP. Lo arma el navegador o el teléfono (`packages/expediente`); el archivo no pasa por otro servicio.
- **Respaldo:** `respaldo.vitamate`, dentro del ZIP, va sellado por el servidor. Si alguien lo altera no se restaura. Trae datos de salud sin contraseña: su cuidado es del profesional.
- **Restaurar:** en una cuenta profesional verificada, también una nueva. Llega a «Anteriores», nunca reactiva una relación. Si se pierde `HEALTH_DATA_KEY`, los respaldos tampoco se pueden comprobar.
- **Borrar:** dos confirmaciones y una palabra escrita. El servidor también exige la palabra.
- **Borrar la cuenta:** si hay expedientes, el servidor se detiene (`PRO_CASES`) hasta que la persona decide exportar o borrarlo todo.
- **Cuenta del paciente:** al borrarla se va también su expediente de VITAMATE, no las copias exportadas.

## Revisión legal pendiente

- Papeles de VITAMATE, profesional y clínica ante la ley mexicana de datos, y el contrato entre ellos.
- Alcance de las normas de expediente clínico para nutriólogos; no aplican igual a entrenadores.
- Consentimientos, aviso de privacidad y condiciones para profesionales. Son textos de trabajo.
- Menores: bloqueados hasta tener un mecanismo para madre, padre o tutor.
- Reglas de Apple sobre HealthKit y sobre cobrar planes a profesionales dentro o fuera de la app.

## Lo que no está hecho

- Cobros y precios. El plan comercial de una cuenta se cambia sólo en la base.
- Videollamada: las citas en línea no crean enlace; falta elegir proveedor.
- Tabla oficial de equivalentes: falta una fuente con licencia. El cambio por calorías es una cuenta y así lo dice.
- Consulta automática de cédulas: la revisa una persona.
- Uso de datos para mejorar la planeación: sólo existe el interruptor `secondary_use`, apagado, y el permiso voluntario de plantillas. No hay proceso que use esos datos.
- Ayuda para redactar: programada y apagada. Ver `EVALUACION_ASISTENTE.md`.
- Avisos al iPhone de PRO: el envío está programado; no se ha probado en un teléfono real.
