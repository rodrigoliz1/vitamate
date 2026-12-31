import type { LiveCard, LiveState, LiveSummary, ShopCard, SocialAudience, SocialPerson } from '@vitamate/domain';
import { request } from './api';

const send = <T>(method: string, path: string, body: unknown = {}) => request<T>(`/v1/live${path}`, { method, body: JSON.stringify(body) });
const get = <T>(path: string) => request<T>(`/v1/live${path}`);
export type LiveRoom = LiveCard & { photo?: string | null };

export const liveApi = {
  now: async (shop = false) => (await get<{ rooms: LiveRoom[] }>(`?shop=${shop ? 1 : 0}`)).rooms,
  servers: async () => (await get<{ servers: RTCIceServer[] }>('/servers')).servers,
  start: (live: { id: string; title: string; audience: SocialAudience; products: string[] }) => send<LiveCard>('POST', '', live),
  join: (id: string) => send<{ room: LiveCard & { from: number }; servers: RTCIceServer[] }>('POST', `/${id}/join`),
  state: (id: string, comments: number, signals: number) => get<LiveState>(`/${id}?comments=${comments}&signals=${signals}`),
  signal: (id: string, to: string | null, signals: unknown[]) => send('POST', `/${id}/signals`, { to, signals }),
  publish: async (id: string, sdp: string, tracks: Array<{ mid: string; kind: string }>) => (await send<{ answer: RTCSessionDescriptionInit }>('POST', `/${id}/media`, { step: 'publish', sdp, tracks })).answer,
  watch: async (id: string) => (await send<{ offer: RTCSessionDescriptionInit }>('POST', `/${id}/media`, { step: 'watch' })).offer,
  answer: (id: string, sdp: string) => send('POST', `/${id}/media`, { step: 'answer', sdp }),
  comment: (id: string, comment: string, body: string) => send('POST', `/${id}/comments`, { id: comment, body }),
  hideComment: (id: string, comment: string) => send('DELETE', `/${id}/comments/${comment}`),
  hearts: (id: string, count: number) => send('POST', `/${id}/hearts`, { count }),
  shelf: async (id: string) => (await get<{ products: ShopCard[] }>(`/${id}/products`)).products,
  setShelf: async (id: string, products: string[]) => (await send<{ products: ShopCard[] }>('PUT', `/${id}/products`, { products })).products,
  pin: (id: string, product: string | null) => send('PUT', `/${id}/pinned`, { product }),
  opened: (id: string, product: string) => send('POST', `/${id}/products/${product}/open`),
  people: async (id: string) => (await get<{ people: SocialPerson[] }>(`/${id}/people`)).people,
  remove: (id: string, person: string) => send('POST', `/${id}/remove`, { person }),
  leave: (id: string) => send('POST', `/${id}/leave`),
  end: (id: string) => send<LiveSummary>('POST', `/${id}/end`),
};
