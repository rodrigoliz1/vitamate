import { proClient } from '@vitamate/domain/pro';
import { request } from '../services/api';
import type { ProRemote } from './store';

export const proApi = proClient((path, body) => request(path, { method: 'POST', body: JSON.stringify(body ?? {}) }));
export const proRemote: ProRemote = { mine: () => proApi.mine(), send: (call, body) => (proApi[call] as (input: unknown) => Promise<unknown>)(body) };
