import type { SocialPerson } from '@vitamate/domain';
import { Avatar } from '../social/ui';
import { BotFace } from './BotFace';

export interface Player { seat: number; name: string; person: SocialPerson | null; bot: boolean; here: boolean }
export function Face({ player, size = 44 }: { player: Player; size?: number }) { return player.person && !player.bot ? <Avatar person={player.person} size={size} /> : <BotFace seat={player.seat} size={size} />; }
