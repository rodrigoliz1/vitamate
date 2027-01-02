import Fastify from "fastify";
import cors from "@fastify/cors";
import rawBody from "fastify-raw-body";
import helmet from "@fastify/helmet";
import {
  config,
  isLocalDevelopmentOrigin,
  isNativeAppOrigin,
} from "./config.js";
import { exerciseMediaRoutes } from "./routes/exerciseMedia.js";
import { foodRoutes } from "./routes/foods.js";
import { coachRoutes } from "./routes/coach.js";
import { nutritionRoutes } from "./routes/nutrition.js";
import { marketPriceRoutes } from "./routes/marketPrices.js";
import { billingRoutes } from "./routes/billing.js";
import { authRoutes } from "./routes/auth.js";
import { releaseRoutes } from './routes/release.js';
import { notificationRoutes } from "./routes/notifications.js";
import { socialRoutes } from "./routes/social.js";
import { networkRoutes } from './routes/network.js';
import { moderationRoutes } from './routes/moderation.js';
import { callRoutes } from './routes/calls.js';
import { shopRoutes } from './routes/shop.js';
import { liveRoutes } from './routes/live.js';
import { coinRoutes } from './routes/coins.js';
import { gameRoutes } from './routes/games.js';
import { discoverRoutes } from './routes/discover.js';
import { togetherRoutes } from './routes/together.js';
import { cycleRoutes } from './routes/cycle.js';
import { runRoutes } from './routes/run.js';
import { proRoutes } from './routes/pro.js';
import { linkRoutes } from "./routes/links.js";
import { lingoRoutes } from './routes/lingo.js';
import { learnRoutes } from './routes/learn.js';

export async function buildApp(options: { logger?: boolean } = {}) {
  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : { redact: ["req.headers.authorization", "req.headers.cookie"] },
    bodyLimit: 7_000_000,
    trustProxy: config.TRUST_PROXY,
  });
  const configuredOrigins = new Set(
    `${config.APP_ORIGIN},${config.PRO_ORIGIN}`
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin(origin, callback) {
      // Requests without Origin are server-to-server. During local development Vite
      // may move to another port, so accept loopback origins without opening CORS in production.
      const allowed =
        !origin ||
        configuredOrigins.has(origin) ||
        isNativeAppOrigin(origin) ||
        (process.env.NODE_ENV !== "production" &&
          isLocalDevelopmentOrigin(origin));
      const error = allowed
        ? null
        : Object.assign(new Error("Origen CORS no permitido."), {
            statusCode: 403,
            code: "CORS_ORIGIN_DENIED",
          });
      callback(error, allowed);
    },
  });
  // La app anuncia JSON incluso en acciones sin contenido (aceptar la prueba,
  // borrar la cuenta). Fastify las rechazaría con 400 antes de llegar a la ruta.
  app.addHook("onRequest", async (request) => {
    const { headers } = request.raw;
    const empty =
      headers["transfer-encoding"] === undefined &&
      (headers["content-length"] === undefined ||
        headers["content-length"] === "0");
    if (empty) delete headers["content-type"];
  });
  await app.register(rawBody, {
    field: "rawBody",
    global: false,
    encoding: false,
    runFirst: true,
  });
  app.setErrorHandler((unknownError, request, reply) => {
    const error =
      unknownError instanceof Error
        ? unknownError
        : new Error("Error desconocido");
    const statusCode = (error as Error & { statusCode?: number }).statusCode;
    const invalidRequest = error.name === "ZodError";
    const status =
      typeof statusCode === "number" ? statusCode : invalidRequest ? 400 : 500;
    if (status >= 500)
      request.log.error({ err: error, status }, "request failed");
    else
      request.log.warn(
        { code: (error as Error & { code?: string }).code, status },
        "request rejected",
      );
    const code =
      (error as Error & { code?: string }).code ??
      (status === 400 ? "INVALID_REQUEST" : "SERVER_ERROR");
    const exposeMessage =
      (error as Error & { exposeMessage?: boolean }).exposeMessage === true;
    const message = invalidRequest
      ? "Revisa los datos enviados."
      : status >= 500 && !exposeMessage
        ? "No fue posible completar la solicitud."
        : error.message;
    reply.code(status).send({ code, message });
  });
  app.get("/health", async () => ({ ok: true, service: "vitamate-api" }));
  await app.register(foodRoutes);
  await app.register(exerciseMediaRoutes);
  await app.register(coachRoutes);
  await app.register(nutritionRoutes);
  await app.register(marketPriceRoutes);
  await app.register(billingRoutes);
  await app.register(authRoutes);
  await app.register(notificationRoutes);
  await app.register(releaseRoutes);
  await app.register(socialRoutes);
  await app.register(networkRoutes);
  await app.register(moderationRoutes);
  await app.register(togetherRoutes);
  await app.register(callRoutes);
  await app.register(shopRoutes);
  await app.register(liveRoutes);
  await app.register(gameRoutes);
  await app.register(coinRoutes);
  await app.register(discoverRoutes);
  await app.register(cycleRoutes);
  await app.register(runRoutes);
  await app.register(proRoutes);
  await app.register(linkRoutes);
  await app.register(learnRoutes);
  await app.register(lingoRoutes);
  return app;
}
