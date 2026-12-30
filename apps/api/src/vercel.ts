import type { IncomingMessage, ServerResponse } from "node:http";
import { buildApp } from "./app.js";

// Entrada serverless: Vercel entrega la petición de Node sin leer el cuerpo,
// así que las firmas de Stripe y Apple se verifican sobre los bytes originales.
const ready = buildApp().then(async (app) => {
  await app.ready();
  return app;
});

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const app = await ready;
  app.server.emit("request", request, response);
}
