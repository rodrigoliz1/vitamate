import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { CallCheck, SocialCall } from '@vitamate/domain';
import { z } from 'zod';
import { callSocial } from '../repositories/socialRepository.js';
import { callServers } from '../services/callServers.js';
import { withPhotos } from '../services/socialMedia.js';
import { allowPersistentRequest } from '../services/rateLimit.js';
import { phoneOwner, pushCall, pushCallOver, pushPending } from '../services/socialNotices.js';
import { id, socialMember } from './social.js';

/** Recado entre los dos teléfonos: cómo es su conexión (SDP) o por dónde alcanzarla (ICE). */
export const callSignalSchema = z.union([
  z.object({ sdp: z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().min(1).max(60_000) }).strict() }).strict(),
  z.object({ ice: z.object({ candidate: z.string().max(1_200), sdpMid: z.string().max(40).nullable().optional(), sdpMLineIndex: z.number().int().min(0).max(20).nullable().optional(), usernameFragment: z.string().max(400).nullable().optional() }).strict() }).strict(),
  z.object({ state: z.object({ camera: z.boolean(), mic: z.boolean() }).strict() }).strict(),
]);

/** Llamadas y videollamadas entre amistades. La voz y el video van de teléfono a teléfono, cifrados. */
export async function callRoutes(app: FastifyInstance) {
  const param = (request: FastifyRequest) => id.parse((request.params as { id: string }).id);

  app.get('/v1/social/calls/servers', async (request) => { await socialMember(request, 'call', 40); return { servers: await callServers() }; });
  app.get('/v1/social/calls/ringing', async (request) => ({ call: await withPhotos(await callSocial<SocialCall | null>('social_call_ringing', { p_user: await socialMember(request, 'call-check', 240) })) }));
  app.post('/v1/social/calls', async (request) => {
    const user = await socialMember(request, 'call', 40);
    const call = z.object({ person: id, id, video: z.boolean() }).parse(request.body);
    const started = await callSocial<SocialCall>('social_call_start', { p_user: user, p_other: call.person, p_id: call.id, p_video: call.video });
    if (started.busy) await pushPending([call.person]);
    else if (started.mine && started.state === 'ringing') await pushCall(call.person, started.id);
    return withPhotos(started);
  });
  app.post('/v1/social/calls/:id/answer', async (request) => {
    const user = await socialMember(request, 'call', 40);
    const { accept } = z.object({ accept: z.boolean() }).parse(request.body);
    return withPhotos(await callSocial<SocialCall>('social_call_answer', { p_user: user, p_id: param(request), p_accept: accept }));
  });
  app.post('/v1/social/calls/:id/signals', async (request) => {
    const user = await socialMember(request, 'call-check', 240);
    const { signals } = z.object({ signals: z.array(callSignalSchema).min(1).max(40) }).parse(request.body);
    await callSocial('social_call_send', { p_user: user, p_id: param(request), p_data: signals });
    return { sent: true };
  });
  app.get('/v1/social/calls/:id', async (request) => {
    const user = await socialMember(request, 'call-check', 240);
    const { after } = z.object({ after: z.coerce.number().int().min(0).default(0) }).parse(request.query);
    const call = await callSocial<CallCheck>('social_call_check', { p_user: user, p_id: param(request), p_after: after });
    if (call.state === 'missed' && call.mine) await Promise.all([pushPending([call.person.id]), pushCallOver(call, call.person.id)]);
    return withPhotos(call);
  });
  app.post('/v1/social/calls/:id/end', async (request) => {
    const user = await socialMember(request, 'call', 40);
    const call = param(request);
    await callSocial('social_call_end', { p_user: user, p_id: call });
    const after = await callSocial<CallCheck>('social_call_check', { p_user: user, p_id: call, p_after: 0 });
    await Promise.all([pushPending([after.person.id]), after.mine ? pushCallOver(after, after.person.id) : undefined]);
    return { ended: true };
  });

  // Lo que pregunta el iPhone mientras suena con la app cerrada. No hay sesión: la llave vino con la llamada.
  const phone = async (request: FastifyRequest): Promise<string> => {
    const call = param(request);
    const owner = phoneOwner(request.headers['x-call-key'], call);
    if (!owner) throw Object.assign(new Error('Esta llamada no es de este teléfono.'), { statusCode: 401 });
    if (!await allowPersistentRequest(`call-phone:${call}`, 90)) throw Object.assign(new Error('Espera un momento.'), { statusCode: 429 });
    return owner;
  };
  app.get('/v1/calls/:id/phone', async (request) => {
    const owner = await phone(request);
    return { ringing: (await callSocial<SocialCall | null>('social_call_ringing', { p_user: owner }))?.id === param(request) };
  });
  app.post('/v1/calls/:id/phone/decline', async (request) => {
    const owner = await phone(request);
    // Si ya había terminado, no hay nada que rechazar.
    await callSocial('social_call_answer', { p_user: owner, p_id: param(request), p_accept: false }).catch(() => undefined);
    return { declined: true };
  });
}
