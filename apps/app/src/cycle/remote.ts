import type { CycleRecord } from '@vitamate/domain';
import { request } from '../services/api';
import type { CycleRemote } from './store';

const send = <T>(method: string, path: string, body?: unknown) => request<T>(`/v1/cycle${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
export const cycleRemote: CycleRemote = {
  pull: (since) => request<{ epoch: string | null; revision: number; more: boolean; records: CycleRecord[] }>(`/v1/cycle?since=${since}`),
  push: (epoch, records) => send('POST', '', { epoch, records }),
  erase: () => send('DELETE', ''),
  consent: (scope, granted, version) => send('POST', '/consents', { scope, granted, version }),
};
