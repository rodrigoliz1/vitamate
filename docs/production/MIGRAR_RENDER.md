# Trasladar la API de VITAMATE a otra cuenta de Render

La API es un proceso Fastify sin base de datos local. Conserva el proyecto Supabase actual y vuelve a desplegar el código en la nueva cuenta. No es necesario copiar usuarios ni historiales a Render.

1. Publica primero la revisión auditada en GitHub. Los cambios están en la copia local `~/Developer/vitamate-audit-20261027`, rama `codex/auditoria-ios-20261027`. Aún no están subidos al remoto. Desplegar `main` antes de incorporar esta revisión utiliza el código anterior.
2. En la nueva cuenta de Render conecta GitHub y autoriza únicamente el repositorio `rodrigoliz1/vitamate`.
3. Elige **New → Blueprint**, selecciona el repositorio y la rama auditada, y utiliza `render.yaml`. La configuración solicita una instancia **Free** y deja los despliegues automáticos desactivados.
4. Como alternativa, crea **New → Web Service** con los valores de la tabla inferior. Deja **Root Directory** vacío porque la instalación necesita el monorepo y `packages/domain`.
5. En Environment introduce las variables de `api-production.env.example`. Los secretos se copian desde tu gestor seguro o el entorno anterior; nunca desde Git ni desde este documento. `NODE_VERSION=22.23.4` debe quedar explícito.
6. Espera el despliegue y prueba `https://NUEVO_SERVICIO.onrender.com/health`. La respuesta debe contener `ok: true`. Esto comprueba el proceso, no la disponibilidad de todos los proveedores.
7. Prueba una cuenta propia, consulta del perfil, catálogo y suscripción antes de cambiar el dominio. Brevo puede requerir autorizar la nueva IP saliente.
8. En el servicio anterior retira solamente la asociación de `api.vitamate.mx` si Render impide reutilizarla. En el servicio nuevo abre **Settings → Custom Domains**, agrega ese dominio y copia el destino DNS que Render indique. Cambia el CNAME de `api` en tu proveedor DNS, verifica el dominio y espera el certificado HTTPS. Conserva una copia del registro anterior. Si no puedes retirar el dominio desde la cuenta anterior, resuélvelo con soporte de Render antes del cambio.
9. Al conservar `api.vitamate.mx` no cambian `VITE_API_BASE_URL`, los endpoints de Stripe/Apple ni el binario iOS. Comprueba de nuevo las firmas de los webhooks y el CORS desde `capacitor://app.vitamate.mx`.
10. Si decides utilizar únicamente la nueva URL `onrender.com`, modifica `VITE_API_BASE_URL`, reconstruye web e iOS y actualiza los webhooks Stripe y Apple. Una variable cambiada en Vercel no actualiza una app ya instalada.

| Campo | Valor |
| --- | --- |
| Runtime | Node |
| Plan | Free para las pruebas |
| Root Directory | Vacío |
| Build Command | `corepack pnpm install --frozen-lockfile --prod=false --filter vitamate-api... && corepack pnpm --filter vitamate-api build` |
| Start Command | `corepack pnpm --filter vitamate-api start` |
| Health Check | `/health` |
| NODE_VERSION | `22.23.4` |
| NODE_ENV | `production` |

Render Free suspende el proceso después de 15 minutos sin tráfico y puede tardar aproximadamente un minuto en reactivarlo. Tiene límites de horas, transferencia y compilación. No ofrece SMTP saliente en los puertos habituales; el código envía los códigos mediante la API HTTPS de Brevo. Utiliza este plan para la beta y decide la infraestructura estable antes de abrir el servicio al público.

Fuentes consultadas el 27 de octubre de 2026: [inicio de un despliegue](https://render.com/docs/your-first-deploy), [Blueprint](https://render.com/docs/blueprint-spec), [dominios](https://render.com/docs/custom-domains), [Node](https://render.com/docs/node-version) y [plan gratuito](https://render.com/docs/free).
