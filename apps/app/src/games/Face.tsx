import type { SocialPerson } from '@vitamate/domain';
import { Avatar } from '../social/ui';
import { BotFace } from './BotFace';

export interface Player { seat: number; name: string; person: SocialPerson | null; bot: boolean; here: boolean; /** Ficha elegida, en VITACITY. */ look?: string | null; /** Retrato de un bot de VITACITY. */ portrait?: string | null }
export function Face({ player, size = 44 }: { player: Player; size?: number }) { if (player.portrait) return <img className="city-portrait" src={player.portrait} alt="" width={size} height={size} draggable={false} />; return player.person && !player.bot ? <Avatar person={player.person} size={size} /> : <BotFace seat={player.seat} size={size} />; }
