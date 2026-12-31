import { Capacitor, registerPlugin } from '@capacitor/core';

interface GameScreenPlugin { enter(options: { turns: boolean }): Promise<void>; leave(): Promise<void>; turn(): Promise<void> }
const GameScreen = registerPlugin<GameScreenPlugin>('GameScreen');
/** En iPhone la pantalla se gira desde la partida; en la web lo decide el navegador. */
export const canTurn = Capacitor.getPlatform() === 'ios' && !/iPad/.test(navigator.userAgent);
const native = Capacitor.getPlatform() === 'ios';
// Al pedir otra partida entra la pantalla nueva antes de que se vaya la anterior: sólo se endereza cuando ya no queda ninguna.
let open = 0;
export const enterGame = (turns: boolean): void => { open += 1; if (native) void GameScreen.enter({ turns }).catch(() => undefined); };
export const leaveGame = (): void => { open -= 1; if (native) window.setTimeout(() => { if (!open) void GameScreen.leave().catch(() => undefined); }, 60); };
export const turnGame = (): void => { if (native) void GameScreen.turn().catch(() => undefined); };
