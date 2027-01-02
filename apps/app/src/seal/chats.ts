import { VOICE_SECONDS, POST_VIDEO_SECONDS, type Chat, type ChatMessage, type ChatSummary, type ReportEvidence, type Sealed } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { plainFetch } from '../services/video';
import { openFile, openMessage, sealMessage, toBase64, fromBase64, type Place } from './crypto';
import { fileRef, forgetFiles, openRef, uploadSealed, type SealedFile } from './files';
import { chatKeys, expectMembers, myIdentity, myKeys, notePeer, readySeal, sealUser } from './keys';

/** Lo que se escribe y se adjunta. Nunca sale de este dispositivo sin cerrarse. */
export interface Quote { body: string; photo?: boolean; voice?: boolean; video?: boolean; sticker?: boolean }
export interface FilmInfo { start: number; seconds: number; ratio: number; flip: boolean; muted: boolean }
export interface Draft {
  id: string; body: string; once?: boolean; temporary?: boolean; replyTo: string | null; quote?: Quote | null; ref: { type: 'post' | 'story'; id: string } | null;
  photos?: SealedFile[]; voice?: { file: SealedFile; seconds: number; peaks: number[] }; film?: FilmInfo & { file: SealedFile };
  sticker?: { id: string } | { file: SealedFile }; forwarded?: boolean;
}

interface Part { f: number; k: string; i: string; t: string }
interface Content { body?: unknown; quote?: unknown; photos?: unknown; voice?: unknown; film?: unknown; sticker?: unknown; forwarded?: unknown }

const locked = () => new Error('Abre tus chats con tu código para poder escribir.');

/** Lo escribió el teléfono de otra persona: cada dato se comprueba antes de usarlo. */
const words = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : '';
const within = (value: unknown, min: number, max: number, other: number) => typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : other;
const isPart = (value: unknown): value is Part => { const part = value as Part | null; return Boolean(part && typeof part === 'object' && Number.isInteger(part.f) && typeof part.k === 'string' && typeof part.i === 'string' && typeof part.t === 'string'); };

/** Lo de una sola vez: con qué se abre y, si es video, cómo se reproduce. */
const once = new Map<string, { part: Part; film?: FilmInfo }>();
function apply(message: ChatMessage, content: Content): ChatMessage {
  const { sealed: _sealed, files = [], ...rest } = message;
  const refTo = (part: Part) => fileRef(files[part.f], { k: part.k, i: part.i, t: part.t });
  const parts = (Array.isArray(content.photos) ? content.photos : []).filter(isPart).slice(0, 10);
  const next: ChatMessage = { ...rest, body: words(content.body, 2_000) };
  const film = content.film as Partial<FilmInfo> | undefined;
  const info: FilmInfo | null = film && isPart(film) ? { start: within(film.start, 0, 7_200, 0), seconds: within(film.seconds, .2, POST_VIDEO_SECONDS + 1, 1), ratio: within(film.ratio, .2, 5, .5625), flip: Boolean(film.flip), muted: Boolean(film.muted) } : null;
  if (message.once) {
    const part = info ? film as unknown as Part : parts[0];
    if (part) once.set(message.id, { part, ...(info ? { film: info } : {}) });
    // Si la descarga se cortó y el enlace sigue vivo, todavía no lo ha visto.
    return { ...next, once: { opened: message.once.opened && !links.has(message.id), ...(info ? { video: true } : {}) } };
  }
  const photos = parts.map(refTo).filter(Boolean);
  if (photos.length) next.photo = photos[0];
  if (photos.length > 1) next.photos = photos;
  const voice = content.voice as { seconds?: unknown; peaks?: unknown } | undefined;
  if (isPart(voice)) next.voice = { clip: refTo(voice), seconds: within((voice as { seconds?: unknown }).seconds, .3, VOICE_SECONDS + 2, 1), peaks: (Array.isArray((voice as { peaks?: unknown }).peaks) ? (voice as unknown as { peaks: unknown[] }).peaks : [8]).slice(0, 80).map((peak) => within(peak, 0, 100, 8)) };
  if (info) next.film = { video: refTo(film as unknown as Part), ...info };
  const sticker = content.sticker as { id?: unknown } | undefined;
  // Las versiones que no conocen los stickers leen el texto; aquí se quita.
  if (isPart(sticker)) { next.sticker = { image: refTo(sticker) }; next.body = ''; } else if (sticker && typeof sticker.id === 'string') { next.sticker = { id: words(sticker.id, 24) }; next.body = ''; }
  if (content.forwarded === true) next.forwarded = true;
  const quote = content.quote as Partial<Record<keyof Quote, unknown>> | null | undefined;
  if (next.replyTo && !next.replyTo.deleted && quote && typeof quote === 'object') next.replyTo = { ...next.replyTo, body: words(quote.body, 140), hasPhoto: Boolean(quote.photo), hasVoice: Boolean(quote.voice), hasVideo: Boolean(quote.video), hasSticker: Boolean(quote.sticker) };
  return next;
}

const opened = new Map<string, Content>();
const KEEP = 1_500;
async function unseal(message: ChatMessage, place: Omit<Place, 'id' | 'temporary' | 'once'>): Promise<ChatMessage> {
  const { sealed } = message;
  if (!sealed) return message.body || message.photo || message.voice ? { ...message, plain: true } : message;
  const name = `${message.id}:${sealed.i}`;
  let content = opened.get(name);
  if (!content) {
    try {
      const value = await openMessage<Content>(sealed, { ...place, id: message.id, temporary: message.temporary, once: Boolean(message.once) }, myKeys());
      content = value && typeof value === 'object' ? value : {};
      notePeer(place.from, sealed.s, message.createdAt);
      opened.set(name, content);
      if (opened.size > KEEP) opened.delete(opened.keys().next().value!);
    } catch (reason) {
      const { sealed: _sealed, files: _files, ...rest } = message;
      return { ...rest, body: '', unreadable: (reason as { code?: string }).code === 'locked' ? 'locked' : 'broken' };
    }
  }
  return apply(message, content);
}
const placeOf = (message: ChatMessage, me: string, chat: string, group: boolean) => ({ from: message.mine ? me : group ? message.from?.id ?? '' : chat, to: group || message.mine ? chat : me });

/** Un tropiezo con la llave no impide ver la lista: esos mensajes se marcan como cerrados. */
const prepare = async () => { await readySeal().catch(() => undefined); return sealUser(); };

const openList = async (load: () => Promise<ChatSummary[]>): Promise<ChatSummary[]> => {
  const [me, chats] = await Promise.all([prepare(), load()]);
  for (const { person, group } of chats) if (!group) expectMembers(person.id, [person.id]);
  return Promise.all(chats.map(async (chat) => chat.last ? { ...chat, last: await unseal(chat.last, placeOf(chat.last, me, chat.person.id, Boolean(chat.group))) } : chat));
};
export const openChats = () => openList(networkApi.chats);
export const openRequests = () => openList(networkApi.chatRequests);
async function open(chat: Chat, id: string, me: string): Promise<Chat> {
  expectMembers(id, chat.group ? chat.group.members.map((member) => member.id) : [id]);
  return { ...chat, messages: await Promise.all(chat.messages.map((message) => unseal(message, placeOf(message, me, id, Boolean(chat.group))))) };
}
export const openChat = async (id: string, before: string | null = null): Promise<Chat> => { const [me, chat] = await Promise.all([prepare(), networkApi.chat(id, before)]); return open(chat, id, me); };
export const openTemporary = async (id: string): Promise<Chat> => { const [me, chat] = await Promise.all([prepare(), networkApi.temporaryChat(id)]); return open(chat, id, me); };

/** Cierra para todas las personas del chat. Si alguien cambió de teléfono mientras tanto, se vuelve a cerrar con su llave nueva. */
async function close<T>(chat: string, place: Place, content: Content, send: (sealed: Sealed) => Promise<T>): Promise<T> {
  await readySeal();
  for (let turn = 0; ; turn += 1) {
    const me = myIdentity();
    if (!me) throw locked();
    try { return await send(await sealMessage(content, place, me, await chatKeys(chat, turn > 0))); } catch (reason) {
      if ((reason as { code?: string }).code !== 'KEYS_CHANGED' || turn) throw reason;
      await readySeal(true);
    }
  }
}

const part = (file: SealedFile, files: string[]): Part => { files.push(file.path); return { f: files.length - 1, k: file.k, i: file.i, t: file.t }; };
function contentOf(draft: Pick<Draft, 'body' | 'quote' | 'photos' | 'voice' | 'film' | 'sticker' | 'forwarded'>): { content: Content; files: string[] } {
  const files: string[] = [];
  const { quote, photos, voice, film, sticker, forwarded } = draft;
  const body = draft.body || (sticker ? 'Sticker' : '');
  const content: Content = { body, ...(quote ? { quote } : {}), ...(photos?.length ? { photos: photos.map((file) => part(file, files)) } : {}),
    ...(voice ? { voice: { ...part(voice.file, files), seconds: voice.seconds, peaks: voice.peaks } } : {}) };
  if (film) { const { file, ...info } = film; content.film = { ...part(file, files), ...info }; }
  if (sticker) content.sticker = 'file' in sticker ? part(sticker.file, files) : { id: sticker.id };
  if (forwarded) content.forwarded = true;
  return { content, files };
}

export async function sendSealed(chat: string, draft: Draft): Promise<ChatMessage> {
  const me = sealUser();
  const { id, once: single = false, temporary = false, replyTo, ref } = draft;
  const { content, files } = contentOf(draft);
  const send = (sealed: Sealed | null) => networkApi.sendMessage(chat, { id, sealed, files, once: single, temporary, replyTo, ref });
  const sent = !content.body && !files.length && !content.forwarded ? await send(null) : await close(chat, { id, from: me, to: chat, temporary, once: single }, content, send);
  return unseal(sent, { from: me, to: chat });
}

/** Se abre aquí y se cierra de nuevo para el otro chat, con copias propias de cada archivo. */
export async function forwardSealed(chat: string, message: ChatMessage): Promise<void> {
  const copy = async (ref: string, type: string) => { const answer = await plainFetch(await openRef(ref)); if (!answer.ok) throw new Error('Ese archivo ya no está disponible.'); const data = await answer.blob(); return uploadSealed(new Blob([data], { type: data.type.split(';')[0] || type })); };
  const { voice, film, sticker, ref } = message;
  const [photos, sound, video, image] = await Promise.all([Promise.all((message.photos ?? (message.photo ? [message.photo] : [])).map((url) => copy(url, 'image/jpeg'))), voice ? copy(voice.clip, 'audio/mp4') : null, film ? copy(film.video, 'video/mp4') : null, sticker?.image ? copy(sticker.image, 'image/png') : null]);
  await sendSealed(chat, { id: crypto.randomUUID(), body: message.body ?? '', replyTo: null, ref: ref?.type === 'post' && ref.post ? { type: 'post', id: ref.id } : null, forwarded: true, ...(photos.length ? { photos } : {}),
    ...(voice && sound ? { voice: { file: sound, seconds: voice.seconds, peaks: voice.peaks } } : {}), ...(film && video ? { film: { file: video, start: film.start ?? 0, seconds: film.seconds, ratio: film.ratio ?? .5625, flip: Boolean(film.flip), muted: Boolean(film.muted) } } : {}),
    ...(image ? { sticker: { file: image } } : sticker?.id ? { sticker: { id: sticker.id } } : {}) });
}

export async function editSealed(chat: string, message: ChatMessage, body: string): Promise<ChatMessage> {
  const me = sealUser();
  // Editar cambia el texto; lo adjunto y la cita se conservan tal cual.
  const before = [...opened.entries()].filter(([name]) => name.startsWith(`${message.id}:`)).pop()?.[1] ?? {};
  if (!before.photos && !message.plain && message.photo) throw new Error('Vuelve a abrir el chat para editar este mensaje.');
  const place = { id: message.id, from: me, to: chat, temporary: message.temporary, once: false };
  return unseal(await close(chat, place, { ...before, body }, (sealed) => networkApi.editMessage(message.id, sealed)), { from: me, to: chat });
}

/** El servidor entrega el archivo cerrado una sola vez y lo borra; se abre aquí. */
export async function openOnce(id: string): Promise<OnceView> {
  const how = once.get(id);
  if (!how) throw new Error('Este teléfono no tiene la llave para abrirlo.');
  const { part: { k, i }, film } = how;
  if (!film) { const { file } = await networkApi.openOnce(id); return { photo: `data:image/jpeg;base64,${toBase64(await openFile(fromBase64(file), k, i))}` }; }
  // El permiso es uno solo: si la conexión falla a la mitad, el mismo enlace sirve para volver a intentarlo.
  const link = links.get(id) ?? await networkApi.openOnceVideo(id);
  links.set(id, link);
  const data = await download(link.url).catch((error: unknown) => { if ((error as { gone?: boolean }).gone) links.delete(id); throw error; });
  links.delete(id);
  void networkApi.onceArrived(id, link.path).catch(() => undefined);
  return { video: URL.createObjectURL(new Blob([await openFile(data, k, i)], { type: 'video/mp4' })), film };
}
export type OnceView = { photo: string } | { video: string; film: FilmInfo };
const links = new Map<string, { url: string; path: string }>();
async function download(url: string): Promise<ArrayBuffer> {
  for (let turn = 1; ; turn += 1) {
    const answer = await plainFetch(url).catch(() => null);
    if (answer && answer.status >= 400 && answer.status < 500) throw Object.assign(new Error('Ese video ya no está disponible.'), { gone: true });
    const data = answer?.ok ? await answer.arrayBuffer().catch(() => null) : null;
    if (data) return data;
    if (turn === 3) throw new Error('No se pudo descargar el video. Revisa tu conexión y toca otra vez.');
    await new Promise((resolve) => window.setTimeout(resolve, turn * 700));
  }
}

/** Copia que se manda a moderación sólo porque la persona reportó ese mensaje. */
export async function evidenceOf(message: ChatMessage): Promise<ReportEvidence> {
  const refs = message.once ? [] : message.photos ?? (message.photo ? [message.photo] : []);
  const photos = await Promise.all(refs.map(async (ref) => {
    const image = await (await plainFetch(await openRef(ref))).arrayBuffer();
    return networkApi.uploadPhoto(`data:image/jpeg;base64,${toBase64(image)}`);
  }));
  if (message.sticker?.image) {
    const image = await createImageBitmap(await (await plainFetch(await openRef(message.sticker.image))).blob());
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d')!; context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0);
    photos.push(await networkApi.uploadPhoto(canvas.toDataURL('image/jpeg', .86)));
  }
  return { text: message.sticker?.id ? `Sticker: ${message.sticker.id}` : message.body ?? '', photos };
}

let closing = '';
/** Lo que esta persona escribió antes del cifrado se cierra poco a poco, y el servidor borra lo legible. */
export async function sealOldMessages(): Promise<void> {
  const me = sealUser();
  if (!me || closing === me) return;
  closing = me;
  try {
    await readySeal();
    while (sealUser() === me && myIdentity()) {
      const { messages } = await networkApi.plainMessages();
      if (!messages.length) return;
      for (const message of messages) {
        if (sealUser() !== me) return;
        const upload = async (url: string, type: string) => { const answer = await plainFetch(url); if (!answer.ok) throw new Error('archivo'); return uploadSealed(new Blob([await answer.arrayBuffer()], { type })); };
        const urls = message.photos ?? (message.photo ? [message.photo] : []);
        const [photos, voice, film] = await Promise.all([Promise.all(urls.map((url) => upload(url, 'image/jpeg'))), message.voice ? upload(message.voice.clip, /\.wav\b/.test(message.voice.clip) ? 'audio/wav' : 'audio/mp4') : null, message.film ? upload(message.film.video, 'video/mp4') : null]);
        const { content, files } = contentOf({ body: message.body ?? '', photos, ...(message.voice && voice ? { voice: { file: voice, seconds: message.voice.seconds, peaks: message.voice.peaks } } : {}), ...(message.film && film ? { film: { file: film, start: message.film.start ?? 0, seconds: message.film.seconds, ratio: message.film.ratio ?? .5625, flip: Boolean(message.film.flip), muted: Boolean(message.film.muted) } } : {}) });
        await close(message.chat, { id: message.id, from: me, to: message.chat }, content, (sealed) => networkApi.sealMessage(message.id, sealed, files));
      }
    }
  } catch { closing = ''; /* Se retoma la próxima vez que se abra la app. */ }
}

export function forgetSealed(): void { opened.clear(); once.clear(); links.clear(); closing = ''; forgetFiles(); }
