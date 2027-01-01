import type { FastifyInstance } from 'fastify';
import { coinsFor, constancyCoins, type CoinFacts, type CoinHome, type CoinItem } from '@vitamate/domain';
import { z } from 'zod';
import { isPremium } from '../repositories/billingRepository.js';
import { callSocial } from '../repositories/socialRepository.js';
import { id, socialMember, today } from './social.js';

const move = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
export const reviewSchema = z.object({ accuracy: z.number().min(0).max(100), brilliant: z.number().int().min(0).max(300), good: z.number().int().min(0).max(300), inaccuracy: z.number().int().min(0).max(300), mistake: z.number().int().min(0).max(300), blunder: z.number().int().min(0).max(300), missedMates: z.number().int().min(0).max(300), hanging: z.number().int().min(0).max(300), worst: move.nullable() }).strict();

/** VITACOINS y repaso de ajedrez. Cuánto se gana sale siempre de los registros guardados, nunca de lo que diga el teléfono. */
export async function coinRoutes(app: FastifyInstance) {
  app.post('/v1/coins', async (request): Promise<CoinHome> => {
    const user = await socialMember(request, 'coins', 60);
    const { day, offset } = z.object({ day: today, offset: z.number().int().min(-840).max(840) }).parse(request.body);
    const facts = () => callSocial<CoinFacts>('coin_facts', { p_user: user, p_today: day, p_offset: offset });
    const earn = (items: CoinItem[]) => items.length ? callSocial<CoinItem[]>('coin_earn', { p_user: user, p_items: items }) : Promise.resolve([]);
    // Si no se puede confirmar la suscripción, el resto de los premios no espera: el regalo llega en la siguiente visita.
    const [found, premium] = await Promise.all([facts(), isPremium(user).catch(() => false)]);
    const fresh = await earn(coinsFor(found, day, premium));
    fresh.push(...await earn(constancyCoins(await facts(), day)));
    return { ...await callSocial<Omit<CoinHome, 'fresh'>>('coin_home', { p_user: user }), fresh };
  });

  app.get('/v1/chess', async (request) => callSocial('chess_mine', { p_user: await socialMember(request, 'game', 90) }));
  app.post('/v1/chess/games/:id/review', async (request) => {
    const user = await socialMember(request, 'game', 60);
    return { saved: await callSocial<boolean>('chess_review', { p_user: user, p_id: id.parse((request.params as { id: string }).id), p_review: reviewSchema.parse(request.body) }) };
  });
  app.post('/v1/chess/lessons', async (request) => {
    const user = await socialMember(request, 'game', 60);
    await callSocial('chess_learned', { p_user: user, p_lesson: z.object({ lesson: z.string().regex(/^[a-z0-9-]{2,40}$/) }).strict().parse(request.body).lesson });
    return { saved: true };
  });
}
