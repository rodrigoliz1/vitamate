import type { RunSportId } from './run/sports.js';
import type { PostMusic } from './music.js';
import type { PrivateRef, PrivateState } from './intimacy.js';
import type { ShopCard } from './shop.js';
import type { SharedWorkout } from './together.js';
import type { GameMatch } from './games/index.js';
import { dateText } from './i18n.js';
import { CHEERS, type CheerKind, type SocialActivity, type SocialPerson } from './social.js';

export type SocialRelation = 'self' | 'friend' | 'requested' | 'incoming' | 'none';
/** `friends` ya no se ofrece: queda para lo publicado antes de que existieran los mejores amigos. */
/** «everyone» sólo en publicaciones: es lo que cualquiera puede descubrir en Reels. */
export type SocialAudience = 'everyone' | 'followers' | 'friends' | 'close';
export type QuietGroup = 'messages' | 'posts' | 'challenges' | 'people' | 'shop' | 'games';

export type SocialProfile = SocialPerson & {
  bio: string; isOpen: boolean; visible: boolean; relation: SocialRelation;
  following: boolean; followsYou: boolean; followers: number; followed: number; posts: number;
  memberSince: string; quiet?: QuietGroup[]; searchable?: boolean; keepStories?: boolean; tagsFrom?: TagsFrom; messagesFrom?: TagsFrom; /** Se le puede escribir, aunque sea como solicitud. */ canMessage?: boolean; together?: PairStreak;
  /** Sólo aparece cuando ya cumple todo para pedir la verificación. */
  canVerify?: boolean; mutual?: number; mutualNames?: string[];
} & Partial<SocialActivity>;
export type SocialConnection = SocialPerson & { relation: SocialRelation; following?: boolean; isOpen?: boolean; mutual?: number; mutualNames?: string[] };

/** Logro que la persona decide enseñar. Nunca lleva peso, calorías ni salud. */
export type SocialCard =
  | { kind: 'streak'; days: number }
  | { kind: 'week'; sessions: number; target: number }
  | { kind: 'workout'; title: string; minutes: number; exercises: number }
  | { kind: 'trophy'; title: string; detail: string; icon: string; tier: number }
  | RunCard
  | GuideCard;
/** Actividad de VITARUN. El recorrido ya viene recortado por el servidor: nunca trae lo que su dueño ocultó. */
export interface RunCard { kind: 'run'; title: string; sport: RunSportId; meters: number; seconds: number; pace: number | null; up: number | null; lines: string[]; hr?: number; kcal?: number; record?: string; /** Firma del servidor; sólo viaja antes de publicar. */ seal?: string }
/** Pieza de contenido de la cuenta oficial. Lleva su versión en inglés para que cada quien la lea en su idioma. */
export interface GuideText { eyebrow: string; title: string; points?: string[]; note?: string; body?: string; question?: string; options?: string[] }
export type GuideCard = { kind: 'guide'; tone: number; art: string; en?: GuideText } & GuideText;

/** Persona señalada en una foto: cuál foto y en qué lugar, de 0 a 1. */
export type PhotoTag = SocialPerson & TagPlace;
export interface TagPlace { slot: number; x: number; y: number }
/** Quién puede etiquetarte; «conocidos» son tus amigos y a quienes sigues. */
export type TagsFrom = 'everyone' | 'known' | 'nobody';
export type NewTag = TagPlace & { id: string };
/** Cuántas personas caben en una publicación o en una historia. */
export const TAG_LIMIT = 20;
export interface SocialPost {
  id: string; author: SocialPerson; body: string; photos: string[]; card: SocialCard | null;
  audience: SocialAudience; createdAt: string; likes: number; liked: boolean; comments: number;
  /** Ancho entre alto de sus fotos. */
  /** Personas señaladas en sus fotos. */
  people?: PhotoTag[];
  ratio?: number | null; edited?: boolean; saved?: boolean; archived?: boolean;
  /** Con video, `photos` trae sólo su portada. */
  video?: string | null; videoSeconds?: number; views?: number;
  /** Sólo en reels: si ya sigues a quien lo publicó. */
  following?: boolean;
  music?: PostMusic | null;
  /** Productos de VITASHOP que enseña el video, y si le pagaron por enseñarlos. */
  products?: ShopCard[]; paidPromo?: boolean;
  /** Sólo para su autor: cuántas personas abrieron algún producto. */
  productOpens?: number;
}
/** Video que enseña un producto, para la página de la tienda. */
export interface ProductReel { id: string; photo: string | null; author: SocialPerson; views: number }
export interface SocialComment { id: string; author: SocialPerson; body: string; createdAt: string; parentId?: string | null; likes?: number; liked?: boolean; pinned?: boolean }
export type SocialThread = SocialPost & { thread: SocialComment[] };
export interface NewPost { body: string; photos: string[]; card: SocialCard | null; audience: SocialAudience; ratio?: number | null; video?: string | null; videoSeconds?: number; music?: PostMusic | null; products?: string[]; paidPromo?: boolean; people?: NewTag[] }

export interface SocialStory { id: string; photo: string | null; body: string; tone: number; audience: SocialAudience; createdAt: string; seen: boolean; liked: boolean; views?: number; media?: StoryMedia | null; results?: Record<string, StoryResult>;
  /** Mencionadas sin estar dibujadas. Las ocultas sólo llegan a su autor y a cada persona mencionada. */
  people?: StoryMention[]; /** Te menciona. */ named?: boolean; /** La puedes llevar a tu historia. */ repostable?: boolean }
export type StoryMention = SocialPerson & { hidden: boolean };
/** Lugar de un elemento en el lienzo 9:16: centro de 0 a 1, tamaño y giro en grados. */
export interface Placement { x: number; y: number; scale: number; rotation: number }
export type StorySticker = Placement & (
  | { type: 'mention'; userId: string; username: string; /** Esa persona quitó su mención. */ gone?: boolean }
  | { type: 'poll'; question: string; options: string[] }
  | { type: 'question'; question: string }
  /** Publicación compartida: ya va pintada en la imagen; esto sólo es el lugar que se toca. */
  | { type: 'post'; postId: string; width: number; height: number }
  /** Historia de alguien más, también pintada. Al tocarla se ve completa ahí mismo o se abre la de su autor. */
  | { type: 'story'; storyId: string; open: 'full' | 'author'; width: number; height: number; username?: string });
export interface StoryMedia {
  video?: string | null; overlay?: string | null; duration?: number; start?: number; muted?: boolean; flip?: boolean;
  filter?: string; frame?: Placement; colors?: [string, string]; stickers?: StorySticker[]; guide?: GuideCard; music?: PostMusic | null;
}
export interface StoryResult { choice: number | null; answered: boolean; counts: number[] | null }
export type StoryViewerPerson = SocialPerson & { liked: boolean; answers?: string[] };
export interface NewStory { photo: string | null; body: string; tone: number; audience: SocialAudience; media?: StoryMedia | null; people?: Array<{ id: string; hidden: boolean }> }
export const STORY_SECONDS = 60;
/** Videos del chat. */
export const POST_VIDEO_SECONDS = 60;
/** Reels y publicaciones: hasta tres minutos. */
export const REEL_SECONDS = 180;
export const REEL_LENGTHS = [15, 30, 60, 90, 180] as const;
/** Una historia que ya venció o se archivó: sólo la ve quien la hizo. */
export type KeptStory = SocialStory & { restorable: boolean };
export type ArchiveKind = 'stories' | 'posts' | 'moments';
export type ArchivedPost = SocialPost & { archivedAt: string };
export interface SocialMoment { id: string; person: SocialPerson; mine: boolean; day: string; photo: string; front: string | null; body: string; audience: 'friends' | 'close'; late: number | null; createdAt: string; reactions: Array<{ person: SocialPerson; kind: ReactionKind; mine: boolean }>; locked?: false }
/** Quién ya compartió, sin fotos, para quien todavía no lo hace. */
export interface LockedMoment { id: string; person: SocialPerson; mine: false; createdAt: string; locked: true }
export interface NewMoment { day: string; photo: string; front: string | null; body: string; audience: 'friends' | 'close'; late: number | null }
export interface SocialMemory { id: string; kind: 'moment' | 'story'; months: number; day: string; photo: string; front: string | null; body: string }
export interface MomentsToday { mine: SocialMoment | null; streak: number; moments: Array<SocialMoment | LockedMoment>; memories: SocialMemory[] }
/** Días seguidos en que dos personas se mandaron algo. */
export interface PairStreak { days: number; best: number; today: boolean; mine: boolean; theirs: boolean; resting: boolean }

/** Historias que alguien deja fijas en su perfil. */
export interface Highlight { id: string; title: string; count: number; cover: Pick<SocialStory, 'id' | 'photo' | 'body' | 'tone'> }
export interface OpenHighlight { id: string; title: string; cover: string | null; person: SocialPerson; stories: SocialStory[] }
export const HIGHLIGHT_TITLE = 24;
export interface StoryGroup { person: SocialPerson; seen: boolean; stories: SocialStory[] }

export type ReactionKind = 'heart' | 'strong' | 'fire' | 'like' | 'happy';
/** Nota de voz: enlace, duración y barras de 0 a 100. */
export interface VoiceNote { clip: string; seconds: number; peaks: number[] }
export const VOICE_SECONDS = 300;
export const EDIT_MINUTES = 15;
export const GROUP_LIMIT = 50;
export interface ChatReply { id: string; mine: boolean; name?: string; body: string; hasPhoto: boolean; hasVoice?: boolean; hasVideo?: boolean; hasSticker?: boolean; deleted: boolean }
export type ChatEvent = { type: 'created' | 'left' | 'photo' } | { type: 'added' | 'removed'; name: string } | { type: 'renamed'; name: string };
/** Registro de una llamada entre dos personas. */
export interface CallRef { type: 'call'; video: boolean; state: 'missed' | 'declined' | 'ended'; seconds: number }
/** Video del chat: archivo, qué parte se ve y su forma. La portada viaja como foto. */
export interface ChatFilmFile { video: string; seconds: number; start?: number; ratio?: number; flip?: boolean; muted?: boolean }
/** Te mencionó en su historia. Vacía cuando ya venció o quitaron la mención. */
export interface MentionRef { type: 'mention'; id: string; story: SocialStory | null }
/** Invitación a jugar; cambia con la partida. */
export interface GameRef { type: 'game'; id: string; match: GameMatch | null }
/** Solicitud de mensaje: la mandaste, te la mandaron, todavía no existe o no se puede. */
export type ChatRequest = 'sent' | 'received' | 'declined' | 'none' | 'closed';
export type ChatRef = { type: 'story' } | MentionRef | GameRef | CallRef | { type: 'workout'; id: string; workout: SharedWorkout | null } | PrivateRef | { type: 'post'; id: string; post: { author: SocialPerson; body: string; photo: string | null; card: SocialCard | null; reel?: boolean } | null };
/** Mensaje cerrado en el teléfono. `s` y `p`: llave de quien lo manda; `w`: la llave del mensaje, cerrada para cada persona. */
export interface Sealed { v: 1; s: string; n: string; i: string; c: string; w: Record<string, { i: string; k: string }>; p?: string | null }
export interface KeyBackup { v: 1; n: string; i: string; c: string }
export interface MyKey { id: string; public: string; backup: KeyBackup | null }
export interface ChatKey { user: string; id: string; public: string }
/** Copia que manda quien reporta un mensaje: es lo único de un chat que puede ver quien modera. */
export interface ReportEvidence { text: string; photos: string[] }
export interface StaffState { staff: boolean; owner: boolean; open: number; /** Pedidos con dinero retenido y un problema abierto. */ cases?: number }
export type StaffPerson = SocialPerson & { owner: boolean };
export type ModerationType = 'live' | 'post' | 'comment' | 'story' | 'moment' | 'message' | 'person' | 'product' | 'question' | 'ad' | 'username' | 'run_segment' | 'run_effort' | 'run_club' | 'run_event' | 'run_note';
export interface ModerationItem { type: ModerationType; id: string; count: number; at: string; outcome?: 'kept' | 'removed' | null; reasons: string[]; excerpt?: string | null; evidence: ReportEvidence[]; person: SocialPerson | null; username: string; suspended: boolean; before?: number; content: { body: string; photos?: string[]; video?: string | null; hidden: boolean } | null }
/** En un grupo, `arrived` y `seen` son de todos. Una hora nula: pasó antes de que se anotara. */
export interface MessageReceipt { arrived: boolean; seen: boolean; total: number; people: Array<{ id: string; deliveredAt: string | null; readAt: string | null }> }
export type MessageState = 'sent' | 'arrived' | 'seen';
/** Una palomita, dos, o dos azules. `readAt`: hasta dónde ha leído la otra persona. `arrivedUntil`: lo más nuevo que ya le llegó; lo anterior también. */
export function messageState(message: Pick<ChatMessage, 'createdAt' | 'receipt'>, readAt: string | null, arrivedUntil = 0): MessageState {
  const at = Date.parse(message.createdAt);
  if (message.receipt?.seen || (readAt && Date.parse(readAt) >= at)) return 'seen';
  return message.receipt?.arrived || arrivedUntil >= at ? 'arrived' : 'sent';
}
export const arrivedUntil = (messages: ChatMessage[]): number => messages.reduce((last, { mine, receipt, createdAt }) => mine && receipt?.arrived ? Math.max(last, Date.parse(createdAt)) : last, 0);

export interface ChatMessage {
  id: string; mine: boolean; createdAt: string; deleted: boolean;
  body?: string; photo?: string | null; ref?: ChatRef | null; replyTo?: ChatReply | null;
  reactions?: Array<{ kind: ReactionKind; mine: boolean }>;
  /** El grupo todavía no tiene nada que mostrar. */
  empty?: boolean;
  edited?: boolean; forwarded?: boolean; /** Uno de VITAMATE por su nombre, o la imagen de uno propio. */ sticker?: { id?: string; image?: string }; voice?: VoiceNote; photos?: string[]; film?: ChatFilmFile;
  /** Foto o video de una vez: el archivo sólo llega al abrirlo. `video` lo sabe el teléfono, no el servidor. */
  once?: { opened: boolean; video?: boolean };
  temporary?: boolean;
  /** Sólo en los propios: si ya llegó y si ya se leyó. */
  receipt?: MessageReceipt;
  /** En grupos, quién lo mandó. */
  from?: SocialPerson; event?: ChatEvent;
  sealed?: Sealed; files?: Array<string | null>;
  /** No se pudo abrir: falta la llave en este teléfono, o el mensaje llegó alterado. */
  unreadable?: 'locked' | 'broken';
  /** Se escribió antes del cifrado y todavía no se cierra. */
  plain?: boolean;
}
export type GroupMember = SocialPerson & { admin: boolean };
/** Lo que hay en el chat temporal con una persona: cuántos, cuántos sin leer y desde cuándo. */
export interface Fleeting { total: number; unread: number; at: string | null }
export const TEMPORARY_HOURS = 24;
export type CallState = 'ringing' | 'active' | 'ended' | 'missed' | 'declined' | 'cancelled';
export interface SocialCall { id: string; mine: boolean; video: boolean; state: CallState; createdAt: string; answeredAt: string | null; person: SocialPerson; busy?: boolean }
/** Como se lee en la pantalla de llamadas del iPhone, que a todas las presenta como video. */
export const callerName = (name: string, video: boolean, english: boolean): string => video ? name : `${name} · ${english ? 'Voice' : 'Voz'}`;
export interface CallCheck extends SocialCall { signals: Array<{ n: number; data: unknown }> }
export interface Chat { person: SocialPerson; open: boolean; friends?: boolean; request?: ChatRequest | null; /** Mensajes que caben antes de que acepte. */ left?: number | null; muted: boolean; readAt: string | null; messages: ChatMessage[]; temporary?: boolean; fleeting?: Fleeting; streak?: PairStreak | null; group?: { admin: boolean; members: GroupMember[] }; private?: PrivateState }
export interface ChatSummary { person: SocialPerson; request?: ChatRequest | null; group?: boolean; last: ChatMessage | null; fleeting?: Fleeting; streak?: PairStreak | null; muted: boolean; readAt: string | null; unread: number }

export type SocialNoticeKind = 'request' | 'accepted' | 'follow' | 'like' | 'comment' | 'reply' | 'comment_like' | 'comment_pin' | 'mention' | 'tag' | 'story_like' | 'story_mention' | 'story_repost' | 'story_answer' | 'moment_reaction' | 'message' | 'cheer' | 'challenge' | 'challenge_joined' | 'workout_accepted' | 'run_live' | 'run_club' | 'run_event' | 'missed_call' | 'game_invite' | 'game_turn' | 'game_over' | 'live' | 'shop_order' | 'shop_message' | 'shop_question' | 'shop_answer' | 'shop_review' | 'shop_saved';
export interface SocialNotice { id: string; kind: SocialNoticeKind; actor: SocialPerson; entity: string | null; extra: string | null; createdAt: string; read: boolean; group?: { id: string; name: string } }
export interface SocialCounts { notices: number; chats: number; requests?: number }
export type ReportReason = 'harassment' | 'spam' | 'sexual' | 'violence' | 'self_harm' | 'other';
export type ReportedContent = 'live' | 'moment' | 'post' | 'comment' | 'story' | 'message' | 'person' | 'run_segment' | 'run_effort' | 'run_club' | 'run_event' | 'run_note';

const CHEERS_EN: Record<CheerKind, string> = { great: 'You’re doing great!', streak: 'Keep that streak going!', train: 'Training today?', steady: 'So consistent!', congrats: 'Congratulations!', rest: 'Rest counts too' };

/** Texto del aviso, igual en el teléfono, en la app y en el push. */
export function noticeText(notice: Pick<SocialNotice, 'kind' | 'extra'>, english: boolean): string {
  const { kind, extra } = notice;
  if (kind === 'message') {
    if (extra === '#photo') return english ? 'Sent you a photo' : 'Te mandó una foto';
    if (extra === '#video') return english ? 'Sent you a video' : 'Te mandó un video';
    if (extra === '#voice') return english ? 'Sent you a voice message' : 'Te mandó una nota de voz';
    if (extra === '#once') return english ? 'Sent you something to view once' : 'Te mandó algo para ver una sola vez';
    if (extra === '#temporary') return english ? 'Sent you a temporary message' : 'Te mandó un mensaje temporal';
    if (extra === '#post') return english ? 'Shared a post with you' : 'Te compartió una publicación';
    if (extra === '#request') return english ? 'Wants to send you a message' : 'Quiere mandarte un mensaje';
    if (extra === '#mention') return english ? 'Mentioned you in their story' : 'Te mencionó en su historia';
    if (extra === '#workout') return english ? 'Added you to a workout' : 'Te agregó a un ejercicio';
    // Lo privado no se anuncia: el teléfono puede estar a la vista de cualquiera.
    if (extra === '#private') return english ? 'Sent you a message' : 'Te mandó un mensaje';
    return extra ?? (english ? 'Sent you a message' : 'Te mandó un mensaje');
  }
  if (kind === 'cheer') return (english ? CHEERS_EN : CHEERS)[extra as CheerKind] ?? (english ? 'Cheered you on' : 'Te mandó ánimo');
  const quoted: Partial<Record<SocialNoticeKind, [string, string]>> = {
    comment: ['Comentó:', 'Commented:'], reply: ['Te respondió:', 'Replied to you:'], comment_like: ['Le gustó tu comentario:', 'Liked your comment:'], comment_pin: ['Fijó tu comentario:', 'Pinned your comment:'],
    mention: ['Te mencionó:', 'Mentioned you:'], story_answer: ['Respondió en tu historia:', 'Answered your story:'],
  };
  if (kind === 'shop_order') return shopText(extra ?? '', english);
  if (kind === 'shop_message') return `${english ? 'About your order: ' : 'Sobre tu pedido: '}${extra ?? ''}`;
  if (kind === 'shop_question') return `${english ? 'Asked about your product: ' : 'Preguntó por tu producto: '}${extra ?? ''}`;
  if (kind === 'shop_answer') return `${english ? 'Answered your question: ' : 'Respondió tu pregunta: '}${extra ?? ''}`;
  if (kind === 'shop_saved') { const [news, ...title] = (extra ?? '').split(':'); return `${news === 'price' ? english ? 'Lowered the price of ' : 'Bajó de precio: ' : english ? 'Back in stock: ' : 'Ya hay otra vez: '}${title.join(':')}`; }
  if (kind === 'shop_review') return english ? `Rated your product ${extra} out of 5` : `Calificó tu producto con ${extra} de 5`;
  if (kind === 'missed_call') return extra === '#video' ? english ? 'Missed video call' : 'Videollamada perdida' : english ? 'Missed call' : 'Llamada perdida';
  if (kind === 'live') return extra ? `${english ? 'Is live now: ' : 'Está en vivo: '}${extra}` : english ? 'Is live now' : 'Está en vivo';
  if (kind === 'game_invite' || kind === 'game_turn' || kind === 'game_over') return gameText(kind, extra ?? '', english);
  if (kind === 'workout_accepted') return english ? 'Confirmed your workout together' : 'Confirmó el ejercicio que hicieron';
  const lead = quoted[kind];
  if (lead) return `${lead[english ? 1 : 0]} ${extra ?? ''}`.trim();
  if (kind === 'run_live') return english ? 'Is sharing their activity with you live' : 'Te comparte su actividad en vivo';
  if (kind === 'run_club') return `${english ? 'Invited you to the club ' : 'Te invitó al club '}${extra ?? ''}`.trim();
  if (kind === 'run_event') return `${english ? 'Planned a club run: ' : 'Organizó una salida del club: '}${extra ?? ''}`.trim();
  const copy: Record<Exclude<SocialNoticeKind, 'run_live' | 'run_club' | 'run_event' | 'message' | 'cheer' | 'comment' | 'reply' | 'comment_like' | 'comment_pin' | 'mention' | 'story_answer' | 'workout_accepted' | 'missed_call' | 'game_invite' | 'game_turn' | 'game_over' | 'live' | 'shop_order' | 'shop_message' | 'shop_question' | 'shop_answer' | 'shop_review' | 'shop_saved'>, [string, string]> = {
    request: ['Quiere ser tu amistad', 'Wants to be your friend'],
    accepted: ['Aceptó tu solicitud', 'Accepted your request'],
    follow: ['Empezó a seguirte', 'Started following you'],
    like: ['Le gustó tu publicación', 'Liked your post'],
    story_like: ['Le gustó tu historia', 'Liked your story'],
    moment_reaction: ['Reaccionó a tu momento', 'Reacted to your moment'],
    story_mention: ['Te mencionó en su historia', 'Mentioned you in their story'],
    story_repost: ['Compartió tu historia en la suya', 'Shared your story in theirs'],
    tag: ['Te etiquetó en una publicación', 'Tagged you in a post'],
    challenge: ['Te invitó a un reto', 'Invited you to a challenge'],
    challenge_joined: ['Entró a tu reto', 'Joined your challenge'],
  };
  return copy[kind as keyof typeof copy][english ? 1 : 0];
}

const GAMES: Record<string, [string, string]> = { chess: ['Ajedrez', 'Chess'], checkers: ['Damas', 'Checkers'], stars: ['Damas chinas', 'Chinese checkers'], line: ['Cuatro en línea', 'Four in a row'], domino: ['Dominó', 'Dominoes'], cards: ['VitaCards', 'VitaCards'], city: ['VITACITY', 'VITACITY'] };
function gameText(kind: 'game_invite' | 'game_turn' | 'game_over', extra: string, english: boolean): string {
  const [game, outcome] = extra.split(':');
  const name = (GAMES[game] ?? ['un juego', 'a game'])[english ? 1 : 0];
  if (kind === 'game_invite') return english ? `Invited you to play ${name}` : `Te invitó a jugar ${name}`;
  if (kind === 'game_turn') return english ? `It's your turn in ${name}` : `Es tu turno en ${name}`;
  return outcome === 'win' ? english ? `You won at ${name}` : `Ganaste en ${name}` : outcome === 'draw' ? english ? `Your ${name} game was a draw` : `Tu partida de ${name} quedó en empate` : english ? `Your ${name} game is over` : `Terminó tu partida de ${name}`;
}

/** Pantalla que abre cada aviso. */
const SHOP_TEXTS: Record<string, [string, string]> = {
  requested: ['Quiere comprarte algo. Revisa el pedido', 'Wants to buy from you. Check the order'], paid: ['Pagó su pedido. Ya puedes prepararlo', 'Paid for their order. You can prepare it'], accepted: ['Aceptó tu pedido', 'Accepted your order'],
  shipped: ['Envió tu pedido', 'Shipped your order'], ready: ['Tu pedido está listo para recoger', 'Your order is ready to pick up'], delivered: ['Recibió su pedido', 'Received their order'],
  problem: ['Reportó un problema con su pedido', 'Reported a problem with their order'], cancelled: ['Canceló el pedido', 'Canceled the order'], refunded: ['El pedido se devolvió', 'The order was refunded'],
  settled: ['VITAMATE revisó el pedido y lo dio por entregado', 'VITAMATE reviewed the order and closed it as delivered'], remind_accept: ['Sigue esperando que aceptes su pedido', 'Is still waiting for you to accept the order'],
  remind_ship: ['Ya pagó y espera su envío', 'Already paid and is waiting for the order'], remind_receive: ['¿Ya tienes tu pedido? Confírmalo o cuéntanos si algo salió mal', 'Do you have your order yet? Confirm it or tell us if something went wrong'],
};
const shopText = (step: string, english: boolean): string => (SHOP_TEXTS[step] ?? ['Hay novedades en tu pedido', 'Your order has an update'])[english ? 1 : 0];

export function noticePath(notice: Pick<SocialNotice, 'kind' | 'entity' | 'group'> & { extra?: string | null; actor: Pick<SocialPerson, 'id'> }): string {
  if (notice.kind === 'message' && notice.extra === '#request') return '/social/mensajes/solicitudes';
  if (notice.kind === 'request') return '/social/solicitudes';
  if (notice.kind === 'message') return `/social/mensajes/${notice.group?.id ?? notice.actor.id}${notice.extra === '#temporary' ? '?temporal=1' : ''}`;
  if (['like', 'comment', 'reply', 'comment_like', 'comment_pin', 'mention', 'tag'].includes(notice.kind) && notice.entity) return `/social/publicacion/${notice.entity}`;
  if (['story_like', 'story_mention', 'story_repost', 'story_answer'].includes(notice.kind) && notice.entity) return `/social?historia=${notice.entity}`;
  if (notice.kind === 'moment_reaction') return '/social/momentos';
  if (notice.kind === 'run_live' && notice.entity) return `/vitarun/live/${notice.entity}`;
  if ((notice.kind === 'run_club' || notice.kind === 'run_event') && notice.entity) return `/vitarun/clubes/${notice.entity}`;
  if (notice.kind === 'live' && notice.entity) return `/social/en-vivo/${notice.entity}`;
  if (['game_invite', 'game_turn', 'game_over'].includes(notice.kind) && notice.entity) return `/juegos/partida/${notice.entity}`;
  if ((notice.kind === 'shop_order' || notice.kind === 'shop_message') && notice.entity) return `/social/tienda/pedidos/${notice.entity}`;
  if (['shop_question', 'shop_answer', 'shop_review', 'shop_saved'].includes(notice.kind) && notice.entity) return `/social/tienda/p/${notice.entity}`;
  if (notice.kind === 'workout_accepted' || notice.kind === 'missed_call') return `/social/mensajes/${notice.actor.id}`;
  if (notice.kind === 'accepted' || notice.kind === 'follow') return `/social/persona/${notice.actor.id}`;
  if (notice.kind === 'challenge' || notice.kind === 'challenge_joined' || notice.kind === 'cheer') return '/social?ver=retos';
  return '/social';
}

/** Rutas que un aviso puede abrir. Nada fuera de Social, Juegos y VITARUN. */
export const isSocialPath = (path: string): boolean => /^\/juegos\/partida\/[0-9a-f-]{36}$|^\/vitarun\/(?:live|clubes)\/[0-9a-f-]{36}$|^\/social(?:\?ver=retos|\?historia=[0-9a-f-]{36}|\/(?:mensajes|avisos|reels|conocer|archivo|solicitudes|mensajes\/solicitudes|momentos(?:\?tomar=1)?|mensajes\/[0-9a-f-]{36}\?temporal=1|tienda|tienda\/(?:p|pedidos)\/[0-9a-f-]{36}|(?:mensajes|persona|publicacion|reels|en-vivo)\/[0-9a-f-]{36}))?$/.test(path);

export function timeAgo(iso: string, english: boolean, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return english ? 'now' : 'ahora';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1_440) return `${Math.floor(minutes / 60)} h`;
  if (minutes < 10_080) return `${Math.floor(minutes / 1_440)} d`;
  return dateText(new Date(iso), { day: 'numeric', month: 'short' }, english ? 'en-US' : 'es-MX');
}

/** Une lo que llegó del servidor con lo que ya se veía, sin repetir ni perder páginas viejas. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const merged = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => merged.set(message.id, message));
  return [...merged.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
}

export interface HashtagInfo { /** Sin acentos ni mayúsculas: así se compara. */ tag: string; /** Como lo escribe la mayoría. */ shown: string; posts: number }

/** Parte un texto en trozos normales, menciones y hashtags, para volverlos enlaces. Igual que `social_tags_in` en la base. */
export function splitMentions(text: string): Array<{ text: string; username?: string; tag?: string }> {
  const parts: Array<{ text: string; username?: string; tag?: string }> = [];
  let from = 0;
  for (const match of text.matchAll(/(^|[^A-Za-z0-9_@])@([A-Za-z][A-Za-z0-9_]{2,19})(?![A-Za-z0-9_])|(^|[^\p{L}\p{N}_&/#])#([\p{L}\p{N}_]{1,40})(?![\p{L}\p{N}_])/gu)) {
    const [, before = '', username, lead = '', tag] = match;
    if (tag && !/[^0-9_]/.test(tag)) continue;
    const start = match.index + before.length + lead.length;
    if (start > from) parts.push({ text: text.slice(from, start) });
    parts.push(username ? { text: `@${username}`, username: username.toLowerCase() } : { text: `#${tag}`, tag: tag.toLowerCase() });
    from = start + (username ?? tag).length + 1;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

const TAIL = /[.,;:!?'")\]}»”]+$/;
/** Dirección segura para abrir, o nulo. Sólo web, con dominio real y sin usuario escondido antes de la arroba. */
export function safeLink(text: string): URL | null {
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password && /^[a-z0-9.-]+\.[a-z][a-z0-9-]+$/i.test(url.hostname) ? url : null;
  } catch { return null; }
}
/** Separa los enlaces del texto. `hostname` viene en su forma técnica: un dominio con letras disfrazadas se nota. */
export function splitLinks(text: string): Array<{ text: string; url?: URL }> {
  const parts: Array<{ text: string; url?: URL }> = [];
  let from = 0;
  for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+/gi)) {
    const word = match[0].replace(TAIL, '');
    const url = safeLink(word);
    if (!url || (match.index > 0 && /[A-Za-z0-9@]/.test(text[match.index - 1]))) continue;
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push({ text: word, url });
    from = match.index + word.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

/** Comentarios que puede fijar quien publicó, y productos que caben en un video. */
export const PIN_LIMIT = 3;
export const REEL_PRODUCTS = 3;
export const REEL_SPEEDS = [.5, 1, 1.5, 2] as const;

/** Un solo nivel, como se lee: cada comentario con sus respuestas debajo, y lo fijado primero. */
export function threadComments(comments: SocialComment[]): Array<SocialComment & { replies: SocialComment[] }> {
  const roots = new Map(comments.filter(({ parentId }) => !parentId).map((comment) => [comment.id, { ...comment, replies: [] as SocialComment[] }]));
  for (const comment of comments) if (comment.parentId) roots.get(comment.parentId)?.replies.push(comment);
  return [...roots.values()].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

/** Se puede corregir el texto propio durante los primeros 15 minutos. */
export const canEdit = (message: ChatMessage, now = Date.now()): boolean => message.mine && !message.deleted && !message.event && Boolean(message.body) && now - Date.parse(message.createdAt) < EDIT_MINUTES * 60_000;

/** Altura de las barras de una nota de voz, de 0 a 100, a partir de su nivel medido. */
export function voicePeaks(levels: number[], bars = 40): number[] {
  if (!levels.length) return Array.from({ length: bars }, () => 8);
  const groups = Array.from({ length: bars }, (_, index) => {
    const from = Math.floor(index * levels.length / bars);
    return Math.max(...levels.slice(from, Math.max(from + 1, Math.floor((index + 1) * levels.length / bars))));
  });
  const top = Math.max(.02, ...groups);
  return groups.map((level) => Math.max(8, Math.round(level / top * 100)));
}

/** A qué chat se puede contestar desde la notificación. En un grupo el teléfono no puede comprobar quiénes están, así que se abre la app. */
export const replyTarget = (notice: Pick<SocialNotice, 'kind' | 'extra' | 'group'> & { actor: Pick<SocialPerson, 'id'> }): { chat: string; temporary: boolean } | null =>
  notice.kind === 'message' && !notice.group && notice.extra !== '#request' ? { chat: notice.actor.id, temporary: notice.extra === '#temporary' } : null;
