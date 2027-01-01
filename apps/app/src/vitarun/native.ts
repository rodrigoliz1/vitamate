import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/** Puente con RunPlugin.swift y RunMapPlugin.swift. Lo que viaja como texto es JSON. */
export const onPhone = Capacitor.getPlatform() === 'ios';
export interface Permission { location: 'granted' | 'denied' | 'ask'; precise: boolean; services: boolean; motion: 'granted' | 'denied' | 'ask' | 'none' }
export interface Fix { acc: number; lat: number; lon: number; age: number }
export interface SensorItem { id: string; name: string; kinds: string[]; saved: boolean; connected: boolean }
export interface SensorState { bluetooth: 'on' | 'off' | 'denied' | 'none' | 'idle'; scanning: boolean; items: SensorItem[]; hr: number; cad: number; pow: number }
export interface WatchState { paired: boolean; installed: boolean; near: boolean; recording: boolean; hr: number }
export interface HealthItem { id: string; at: number; elapsed: number; active: number; type: 'running' | 'walking' | 'hiking' | 'cycling'; indoor: boolean; meters: number; source: string }
interface VitaRunPlugin {
  status(): Promise<Permission & { busy: boolean }>;
  ask(options: { what: 'location' | 'motion' }): Promise<Permission>;
  prepare(): Promise<void>; cool(): Promise<void>;
  start(options: { id: string; at: number; owner: string; config: string; meta: string }): Promise<{ problem?: string; view?: string }>;
  press(options: { action: string }): Promise<{ view: string }>;
  state(options: { owner: string }): Promise<{ id?: string; at: number; config: string; meta: string; view: string; interrupted: boolean; simulated: boolean; voice: boolean }>;
  trace(): Promise<{ lines: string }>;
  track(): Promise<{ track: string; simulated: boolean }>;
  clear(options: { id: string }): Promise<void>;
  voice(options: { on: boolean }): Promise<void>;
  /** Posición a VITA LIVE, también con la pantalla bloqueada. Sin dirección, deja de mandarla. */
  share(options: { url?: string; key?: string }): Promise<void>;
  sensors(options: { action?: 'scan' | 'stop' | 'save' | 'forget'; id?: string; wheel?: number }): Promise<SensorState>;
  healthAsk(options: { write: boolean }): Promise<{ ok: boolean }>;
  healthSave(options: { data: string }): Promise<{ id: string }>;
  healthList(options: { days: number }): Promise<{ items: HealthItem[] }>;
  healthRead(options: { id: string }): Promise<{ data: string }>;
  healthDelete(options: { id: string }): Promise<void>;
  watch(options: { action?: 'sensor' }): Promise<WatchState>;
  watchRuns(): Promise<{ items: string[] }>;
  watchDone(options: { id: string }): Promise<void>;
  addListener(name: 'run', listener: (data: { view: string; cues: string[] }) => void): Promise<PluginListenerHandle>;
  addListener(name: 'gps', listener: (data: Fix) => void): Promise<PluginListenerHandle>;
  addListener(name: 'permission', listener: (data: Permission) => void): Promise<PluginListenerHandle>;
  addListener(name: 'sensors', listener: (data: SensorState) => void): Promise<PluginListenerHandle>;
  addListener(name: 'ended' | 'back' | 'watchRun', listener: () => void): Promise<PluginListenerHandle>;
}
export const VitaRun = registerPlugin<VitaRunPlugin>('VitaRun');

export interface MapTrack { line: string; color?: string; width?: number; dashed?: boolean; alpha?: number; colors?: string[]; stops?: number[] }
export interface MapPin { lat: number; lon: number; kind: 'start' | 'end' | 'km' | 'stop' | 'friend' | 'dot'; text?: string; key?: string }
export interface MapLook { tracks?: MapTrack[]; pins?: MapPin[]; zones?: Array<{ lat: number; lon: number; radius: number }>; style?: 'standard' | 'satellite' | 'muted'; light?: boolean; fixed?: boolean; user?: boolean; room?: [number, number, number, number]; camera?: 'fit' | 'follow'; lat?: number; lon?: number }
export type MapEvent = { id: string } & ({ event: 'tap'; lat: number; lon: number } | { event: 'moved'; key: string; lat: number; lon: number } | { event: 'drawn'; line: string } | { event: 'free' });
export interface Place { name: string; detail: string; lat: number; lon: number }
interface RunMapPlugin {
  create(options: { id: string; mark: number } & MapLook): Promise<{ ready: boolean }>;
  draw(options: { id: string } & MapLook): Promise<void>;
  extend(options: { id: string; line: string; fresh?: boolean }): Promise<void>;
  camera(options: { id: string; action: 'fit' | 'follow' | 'heading' | 'north' | 'in' | 'out' }): Promise<void>;
  style(options: { id: string; name: string }): Promise<void>;
  cursor(options: { id: string; lat?: number; lon?: number }): Promise<void>;
  pencil(options: { id: string; on: boolean }): Promise<void>;
  remove(options: { id: string }): Promise<void>;
  picture(options: { lines: string[]; width: number; height: number; dark?: boolean }): Promise<{ image: string }>;
  path(options: { points: Array<[number, number]> }): Promise<{ line: string; meters: number }>;
  search(options: { query: string; lat?: number; lon?: number }): Promise<{ items: Place[] }>;
  addListener(name: 'map', listener: (data: MapEvent) => void): Promise<PluginListenerHandle>;
}
export const RunMap = registerPlugin<RunMapPlugin>('RunMap');
