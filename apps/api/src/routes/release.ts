import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.js';
import { callSocial } from '../repositories/socialRepository.js';
import { requireUser } from '../services/auth.js';

/** Número de la compilación más nueva de iPhone. Una prueba revisa que coincida con el proyecto de Xcode. */
export const NEWEST_IOS_BUILD = 45;

export async function releaseRoutes(app: FastifyInstance) {
  /** La actualización se exige hasta que alguien ya la abrió desde TestFlight o la App Store: antes no habría de dónde bajarla. */
  app.get('/v1/app/version', async (request) => {
    await requireUser(request);
    const { build } = z.object({ build: z.coerce.number().int().min(1).max(1_000_000) }).parse(request.query);
    const newest = await callSocial<number>('app_release', { p_build: build, p_newest: NEWEST_IOS_BUILD });
    return { update: build < newest, url: config.APPLE_APP_ID ? `itms-beta://beta.itunes.apple.com/v1/app/${config.APPLE_APP_ID}` : 'itms-beta://' };
  });
}
