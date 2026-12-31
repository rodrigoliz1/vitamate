import { botAct, type AnyMove, type AnyState, type BoardGame, type Skill } from '@vitamate/domain';

let worker: Worker | null | undefined;
let last = 0;
const waiting = new Map<number, (act: [number, AnyMove]) => void>();
function start(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; act: [number, AnyMove] }>) => { waiting.get(data.id)?.(data.act); waiting.delete(data.id); };
    worker.onerror = () => { worker = null; };
  } catch { worker = null; }
  return worker;
}
/** La jugada del bot. Si no se pudo pensar aparte, piensa aquí mismo. */
export function think(game: BoardGame, state: AnyState, level: Skill): Promise<[seat: number, move: AnyMove]> {
  const helper = start();
  if (!helper) return Promise.resolve(botAct(game, state, level, Math.random));
  const id = last += 1;
  return new Promise((resolve) => {
    const rescue = window.setTimeout(() => { if (waiting.delete(id)) resolve(botAct(game, state, level, Math.random)); }, 4_000);
    waiting.set(id, (act) => { window.clearTimeout(rescue); resolve(act); });
    helper.postMessage({ id, game, state, level });
  });
}
