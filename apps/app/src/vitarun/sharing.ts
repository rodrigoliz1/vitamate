/** VITA LIVE mientras dura la actividad: empieza con las personas elegidas y se apaga solo al terminar o al vencer. */
import { packLine, unpackLine, type RunSportId, type Spot } from '@vitamate/domain/run';
import { apiUrl } from '../services/api';
import { onPhone, VitaRun } from './native';
import { liveApi, type LivePoint } from './remote';
import { liveState, liveTrace, onLive } from './session';

export async function beginLive(sport: RunSportId, hours: number, people: string[]): Promise<{ id: string; key: string }> {
  const { id, key } = await liveApi.start(crypto.randomUUID(), sport, hours, people);
  return { id, key };
}
let active = '', timer = 0, line: Spot[] = [], sending = false;
/** Empieza a mandar la posición de la actividad en curso. Se puede llamar de nuevo: sólo hay un envío a la vez. */
export function followLive(): void {
  const { run } = liveState(), live = run?.meta.live;
  if (!live || run!.view.phase === 'done' || active === live.id) return;
  stopFollowing(); active = live.id;
  // En el iPhone lo manda el grabador, que sigue con la pantalla bloqueada.
  if (onPhone) { void VitaRun.share({ url: new URL(apiUrl(`/v1/run/lives/${live.id}/signal`), window.location.href).href, key: live.key }); return; }
  line = []; void liveTrace().then((lines) => { line = lines.flatMap(unpackLine); });
  const unhear = onLive(() => { const at = liveState().run?.view.at, last = line.at(-1); if (at && (!last || Math.abs(last.lat - at.lat) + Math.abs(last.lon - at.lon) > .00015)) line.push(at); if (line.length > 2_000) line = line.filter((_, index) => index % 2 === 0); });
  const beat = async () => {
    const view = liveState().run?.view;
    if (!view?.at || sending || (view.phase !== 'running' && view.phase !== 'paused' && view.phase !== 'auto')) return;
    sending = true;
    const point: LivePoint = { lat: view.at.lat, lon: view.at.lon, at: new Date().toISOString(), line: line.length > 1 ? packLine(line) : '', meters: view.meters, active: view.active, phase: view.phase };
    try { if (!(await liveApi.signal(live.id, live.key, point)).open) stopFollowing(); } catch { /* la siguiente lleva todo lo recorrido */ } finally { sending = false; }
  };
  timer = window.setInterval(() => void beat(), 15_000); window.setTimeout(() => void beat(), 3_000);
  drop = unhear;
}
let drop: (() => void) | null = null;
export function stopFollowing(): void { window.clearInterval(timer); timer = 0; drop?.(); drop = null; active = ''; line = []; }
export async function endLive(live: { id: string; key: string }): Promise<void> {
  stopFollowing();
  if (onPhone) await VitaRun.share({}).catch(() => undefined);
  await liveApi.signal(live.id, live.key, null, true).catch(() => liveApi.end(live.id));
}
