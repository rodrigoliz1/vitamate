import { botAct, type AnyState, type BoardGame, type Skill } from '@vitamate/domain';

/** El bot piensa aparte para que las animaciones no se detengan. */
self.onmessage = ({ data }: MessageEvent<{ id: number; game: BoardGame; state: AnyState; level: Skill }>) => { self.postMessage({ id: data.id, act: botAct(data.game, data.state, data.level, Math.random) }); };
