import { createContext, useContext } from 'react';
import type { ProMe } from '@vitamate/domain/pro';
export const MeContext = createContext<{ me: ProMe; refresh(): Promise<void>; set(me: ProMe): void } | null>(null);
export const useMe = () => useContext(MeContext)!;
