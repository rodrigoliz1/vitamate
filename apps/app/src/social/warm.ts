import { openChat, openChats, openRequests } from '../seal/chats';
import { networkApi } from '../services/network';
import { warm } from './data';

const CHATS = 4;

/** Con la app ya abierta y en calma se trae lo que más se visita, para que cada sección abra con su contenido. De uno en uno: nunca compite con lo que la persona está haciendo. */
export function warmSocial(userId: string): () => void {
  let stopped = false;
  void (async () => {
    const steps: Array<() => Promise<unknown>> = [
      () => warm(`feed:${userId}`, networkApi.posts),
      () => warm(`stories:${userId}`, networkApi.stories),
      () => warm(`notices:${userId}`, networkApi.notices),
      () => warm(`chat-requests:${userId}`, openRequests),
      () => warm(`profile:${userId}`, () => networkApi.profile(userId)),
      async () => { for (const { person } of (await warm(`chats:${userId}`, openChats) ?? []).slice(0, CHATS)) if (!stopped) await warm(`chat:${userId}:${person.id}`, () => openChat(person.id)); },
    ];
    for (const step of steps) { if (stopped || !navigator.onLine) return; await step(); }
  })();
  return () => { stopped = true; };
}
