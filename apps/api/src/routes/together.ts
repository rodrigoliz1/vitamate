import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isSport, type PrivateInbox, type SharedWorkout } from '@vitamate/domain';
import { z } from 'zod';
import { callSocial } from '../repositories/socialRepository.js';
import { addProgressPhoto, deleteProgressPhoto, listProgressPhotos } from '../services/progressPhotos.js';
import { checkContent, withPhotos } from '../services/socialMedia.js';
import { pushPending } from '../services/socialNotices.js';
import { id, socialMember } from './social.js';

/** Algo que ya pasó, de hace dos meses a la fecha. */
const recent = z.string().datetime().refine((value) => { const age = Date.now() - Date.parse(value); return age > -10 * 60_000 && age < 62 * 86_400_000; });
export const sharedWorkoutSchema = z.object({
  id, sport: z.string().refine(isSport), minutes: z.number().int().min(1).max(1_440), at: recent, together: z.boolean(),
  score: z.string().trim().max(60).default(''), outcome: z.enum(['won', 'lost', 'draw']).nullable().default(null), people: z.array(id).min(1).max(9),
});
export const privateEntrySchema = z.object({ id, at: recent, minutes: z.number().int().min(1).max(600), intensity: z.union([z.literal(1), z.literal(2), z.literal(3)]) }).strict();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => { const age = Date.now() - Date.parse(`${value}T12:00:00Z`); return age > -36 * 3_600_000 && age < 3_660 * 86_400_000; });

/** Ejercicio con amigos, lo privado entre dos personas y las fotos de progreso. */
export async function togetherRoutes(app: FastifyInstance) {
  const param = (request: FastifyRequest) => id.parse((request.params as { id: string }).id);
  const accepted = (request: FastifyRequest) => z.object({ accept: z.boolean() }).parse(request.body).accept;

  app.post('/v1/social/workouts', async (request) => {
    const user = await socialMember(request, 'workout', 12);
    const workout = sharedWorkoutSchema.parse(request.body);
    if (workout.score) await checkContent({ text: workout.score });
    await callSocial('social_share_workout', { p_user: user, p_workout: workout });
    await pushPending(workout.people);
    return { id: workout.id };
  });
  app.post('/v1/social/workouts/:id/answer', async (request) => {
    const user = await socialMember(request, 'workout', 12);
    const workout = await callSocial<SharedWorkout>('social_answer_workout', { p_user: user, p_workout: param(request), p_accept: accepted(request) });
    await pushPending([workout.creator]);
    return { workout: await withPhotos(workout) };
  });

  // Privado. Aquí nunca llega nada más que cuándo, cuánto y con qué intensidad; lo demás se queda en la cuenta de quien lo escribió.
  app.get('/v1/social/private', async (request) => withPhotos(await callSocial<PrivateInbox>('social_private_inbox', { p_user: await socialMember(request, 'read') })));
  app.post('/v1/social/private/taken', async (request) => {
    const user = await socialMember(request, 'private', 30);
    await callSocial('social_private_taken', { p_user: user, p_entries: z.object({ ids: z.array(id).max(100) }).parse(request.body).ids });
    return { taken: true };
  });
  app.post('/v1/social/private/couples/:id', async (request) => {
    const user = await socialMember(request, 'private-ask', 6);
    await callSocial('social_couple_ask', { p_user: user, p_other: param(request) });
    await pushPending([param(request)]);
    return { asked: true };
  });
  app.put('/v1/social/private/couples/:id', async (request) => {
    const user = await socialMember(request, 'private', 30);
    await callSocial('social_couple_answer', { p_user: user, p_other: param(request), p_accept: accepted(request) });
    return { saved: true };
  });
  app.delete('/v1/social/private/couples/:id', async (request) => {
    await callSocial('social_couple_end', { p_user: await socialMember(request, 'private', 30), p_other: param(request) });
    return { ended: true };
  });
  app.post('/v1/social/private/people/:id/entries', async (request) => {
    const user = await socialMember(request, 'private-ask', 6);
    await callSocial('social_private_share', { p_user: user, p_other: param(request), p_entry: privateEntrySchema.parse(request.body) });
    await pushPending([param(request)]);
    return { shared: true };
  });
  app.post('/v1/social/private/entries/:id/answer', async (request) => {
    const user = await socialMember(request, 'private', 30);
    await callSocial('social_private_answer', { p_user: user, p_entry: param(request), p_accept: accepted(request) });
    return { saved: true };
  });
  app.put('/v1/social/private/people/:id/mute', async (request) => {
    const user = await socialMember(request, 'private', 30);
    const { on } = z.object({ on: z.boolean() }).parse(request.body);
    await callSocial('social_private_mute', { p_user: user, p_other: param(request), p_on: on });
    return { muted: on };
  });

  // Fotos de progreso: sólo su dueña o dueño puede pedirlas.
  app.get('/v1/progress-photos', async (request, reply) => { reply.header('cache-control', 'no-store'); return { photos: await listProgressPhotos(await socialMember(request, 'read')) }; });
  app.post('/v1/progress-photos', { bodyLimit: 5_000_000 }, async (request) => {
    const user = await socialMember(request, 'progress', 12);
    const body = z.object({ photo: z.string().max(4_800_000), day, pose: z.enum(['front', 'side', 'back']) }).parse(request.body);
    return { photo: await addProgressPhoto(user, body.day, body.pose, body.photo) };
  });
  app.delete('/v1/progress-photos/:id', async (request) => { await deleteProgressPhoto(await socialMember(request, 'progress', 12), param(request)); return { deleted: true }; });
}
