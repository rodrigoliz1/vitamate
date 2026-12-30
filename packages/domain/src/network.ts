import { CHEERS, type CheerKind, type SocialActivity, type SocialPerson } from './social.js';

export type SocialRelation = 'self' | 'friend' | 'requested' | 'incoming' | 'none';
export type SocialAudience = 'followers' | 'friends';
export type QuietGroup = 'messages' | 'posts' | 'challenges' | 'people';

export type SocialProfile = SocialPerson & {
  bio: string; isOpen: boolean; visible: boolean; relation: SocialRelation;
  following: boolean; followsYou: boolean; followers: number; followed: number; posts: number;
  memberSince: string; quiet?: QuietGroup[];
} & Partial<SocialActivity>;
export type SocialConnection = SocialPerson & { relation: SocialRelation; following?: boolean; isOpen?: boolean; mutual?: number };

/** Logro que la persona decide enseñar. Nunca lleva peso, calorías ni salud. */
export type SocialCard =
  | { kind: 'streak'; days: number }
  | { kind: 'week'; sessions: number; target: number }
  | { kind: 'workout'; title: string; minutes: number; exercises: number }
  | { kind: 'trophy'; title: string; detail: string; icon: string; tier: number };

export interface SocialPost {
  id: string; author: SocialPerson; body: string; photos: string[]; card: SocialCard | null;
  audience: SocialAudience; createdAt: string; likes: number; liked: boolean; comments: number;
}
export interface SocialComment { id: string; author: SocialPerson; body: string; createdAt: string }
export type SocialThread = SocialPost & { thread: SocialComment[] };
export interface NewPost { body: string; photos: string[]; card: SocialCard | null; audience: SocialAudience }

export interface SocialStory { id: string; photo: string | null; body: string; tone: number; audience: SocialAudience; createdAt: string; seen: boolean; liked: boolean; views?: number }
export interface StoryGroup { person: SocialPerson; seen: boolean; stories: SocialStory[] }

export type ReactionKind = 'heart' | 'strong' | 'fire' | 'like' | 'happy';
export interface ChatReply { id: string; mine: boolean; body: string; hasPhoto: boolean; deleted: boolean }
export type ChatRef = { type: 'story' } | { type: 'post'; id: string; post: { author: SocialPerson; body: string; photo: string | null; card: SocialCard | null } | null };
export interface ChatMessage {
  id: string; mine: boolean; createdAt: string; deleted: boolean;
  body?: string; photo?: string | null; ref?: ChatRef | null; replyTo?: ChatReply | null;
  reactions?: Array<{ kind: ReactionKind; mine: boolean }>;
}
export interface Chat { person: SocialPerson; open: boolean; muted: boolean; readAt: string | null; messages: ChatMessage[] }
export interface ChatSummary { person: SocialPerson; last: ChatMessage; muted: boolean; readAt: string | null; unread: number }

export type SocialNoticeKind = 'request' | 'accepted' | 'follow' | 'like' | 'comment' | 'story_like' | 'message' | 'cheer' | 'challenge' | 'challenge_joined';
export interface SocialNotice { id: string; kind: SocialNoticeKind; actor: SocialPerson; entity: string | null; extra: string | null; createdAt: string; read: boolean }
export interface SocialCounts { notices: number; chats: number }
export type ReportReason = 'harassment' | 'spam' | 'sexual' | 'violence' | 'self_harm' | 'other';
export type ReportedContent = 'post' | 'comment' | 'story' | 'message';

const CHEERS_EN: Record<CheerKind, string> = { great: 'You’re doing great!', streak: 'Keep that streak going!', train: 'Training today?', steady: 'So consistent!', congrats: 'Congratulations!', rest: 'Rest counts too' };

/** Texto del aviso, igual en el teléfono, en la app y en el push. */
export function noticeText(notice: Pick<SocialNotice, 'kind' | 'extra'>, english: boolean): string {
  const { kind, extra } = notice;
  if (kind === 'message') {
    if (extra === '#photo') return english ? 'Sent you a photo' : 'Te mandó una foto';
    if (extra === '#post') return english ? 'Shared a post with you' : 'Te compartió una publicación';
    return extra ?? (english ? 'Sent you a message' : 'Te mandó un mensaje');
  }
  if (kind === 'cheer') return (english ? CHEERS_EN : CHEERS)[extra as CheerKind] ?? (english ? 'Cheered you on' : 'Te mandó ánimo');
  if (kind === 'comment') return `${english ? 'Commented:' : 'Comentó:'} ${extra ?? ''}`.trim();
  const copy: Record<Exclude<SocialNoticeKind, 'message' | 'cheer' | 'comment'>, [string, string]> = {
    request: ['Quiere ser tu amistad', 'Wants to be your friend'],
    accepted: ['Aceptó tu solicitud', 'Accepted your request'],
    follow: ['Empezó a seguirte', 'Started following you'],
    like: ['Le gustó tu publicación', 'Liked your post'],
    story_like: ['Le gustó tu historia', 'Liked your story'],
    challenge: ['Te invitó a un reto', 'Invited you to a challenge'],
    challenge_joined: ['Entró a tu reto', 'Joined your challenge'],
  };
  return copy[kind][english ? 1 : 0];
}

/** Pantalla que abre cada aviso. */
export function noticePath(notice: Pick<SocialNotice, 'kind' | 'entity'> & { actor: Pick<SocialPerson, 'id'> }): string {
  if (notice.kind === 'message') return `/social/mensajes/${notice.actor.id}`;
  if ((notice.kind === 'like' || notice.kind === 'comment') && notice.entity) return `/social/publicacion/${notice.entity}`;
  if (notice.kind === 'accepted' || notice.kind === 'follow') return `/social/persona/${notice.actor.id}`;
  if (notice.kind === 'challenge' || notice.kind === 'challenge_joined' || notice.kind === 'cheer') return '/social?ver=retos';
  return '/social';
}

/** Rutas que un aviso puede abrir. Nada fuera de Amigos. */
export const isSocialPath = (path: string): boolean => /^\/social(?:\?ver=retos|\/(?:mensajes|avisos|(?:mensajes|persona|publicacion)\/[0-9a-f-]{36}))?$/.test(path);

export function timeAgo(iso: string, english: boolean, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return english ? 'now' : 'ahora';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1_440) return `${Math.floor(minutes / 60)} h`;
  if (minutes < 10_080) return `${Math.floor(minutes / 1_440)} d`;
  return new Date(iso).toLocaleDateString(english ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short' });
}

/** Une lo que llegó del servidor con lo que ya se veía, sin repetir ni perder páginas viejas. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const merged = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => merged.set(message.id, message));
  return [...merged.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
}
