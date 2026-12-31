import { Capacitor, registerPlugin } from '@capacitor/core';

interface GameScreenPlugin { enter(options: { wide: boolean }): Promise<void>; leave(): Promise<void> }
const GameScreen = registerPlugin<GameScreenPlugin>('GameScreen');
const native = Capacitor.getPlatform() === 'ios';
// Al pedir otra partida entra la pantalla nueva antes de que se vaya la anterior: sólo se endereza cuando ya no queda ninguna.
let open = 0;
/** En iPhone, las mesas de cartas ponen la pantalla acostada. */
export const enterGame = (wide: boolean): void => { open += 1; if (native) void GameScreen.enter({ wide }).catch(() => undefined); };
export const leaveGame = (): void => { open -= 1; if (native) window.setTimeout(() => { if (!open) void GameScreen.leave().catch(() => undefined); }, 60); };
