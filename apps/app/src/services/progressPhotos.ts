import type { ProgressPhoto, ProgressPose } from '@vitamate/domain';
import { request } from './api';

/** Fotos de progreso: van a un almacén propio y sólo su dueña o dueño recibe el enlace. */
export const progressApi = {
  list: async () => (await request<{ photos: ProgressPhoto[] }>('/v1/progress-photos')).photos,
  add: async (photo: string, day: string, pose: ProgressPose) => (await request<{ photo: ProgressPhoto }>('/v1/progress-photos', { method: 'POST', body: JSON.stringify({ photo, day, pose }) })).photo,
  remove: (id: string) => request(`/v1/progress-photos/${id}`, { method: 'DELETE' }),
};
