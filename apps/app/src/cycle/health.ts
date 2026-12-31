import { Capacitor, registerPlugin } from '@capacitor/core';
import type { HealthSampleDay } from '@vitamate/domain';

interface CycleHealthPlugin {
  available(): Promise<{ available: boolean }>;
  authorize(options: { read: boolean; write: boolean }): Promise<{ asked: boolean; canWrite: boolean }>;
  read(options: { from: string }): Promise<{ samples: HealthSampleDay[] }>;
  write(options: { from: string; days: Array<{ day: string; flow: string; start: boolean }> }): Promise<{ written: boolean }>;
}
export const CycleHealth = registerPlugin<CycleHealthPlugin>('CycleHealth');
export const healthSupported = Capacitor.getPlatform() === 'ios';
