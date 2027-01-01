import { errorText } from '../services/errorText';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from 'react';
import { IonActionSheet, IonIcon, IonModal, IonSpinner, useIonRouter } from '@ionic/react';
import { addCircleOutline, addOutline, albumsOutline, bagHandleOutline, bookmark, bookmarkOutline, chatbubbleOutline, chevronBack, chevronForward, closeOutline, ellipsisHorizontal, filmOutline, heart, heartOutline, imagesOutline, linkOutline, lockClosed, musicalNotesOutline, optionsOutline, paperPlaneOutline, personAddOutline, personCircle, ribbonOutline, shareOutline, star, videocam, videocamOutline } from 'ionicons/icons';
import { POST_MUSIC_SECONDS, splitLinks, splitMentions, t, timeAgo, uiLocale, safeLink, weeklyRatio, type ReportedContent, type PostMusic, type PhotoTag, type ReportReason, type SocialAudience, type SocialCard, type SocialPerson, type SocialPost, type ShopCard, type ChatMessage } from '@vitamate/domain';
import { Flame, Medal } from '../components/Medal';
import { PostRun } from '../vitarun/PostRun';
import { evidenceOf, openChats, sendSealed } from '../seal/chats';
import { networkApi } from '../services/network';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import { PREVIEW, render, type Shot, type EditorStart } from '../media/PhotoEditor';
import type { ComposeStart } from '../media/CreateStudio';
import { DraftsSheet, useDrafts } from '../media/Drafts';
import { dropDraft, keepDraft, photoBlob, thumbOf, type PostDraft } from '../media/draftStore';
import { PhotoFlow } from '../media/PhotoFlow';
import { PhotoViewer, useLiftZoom } from '../media/Zoom';
import { sharePost } from '../services/share';
import { stableUrl, uploadPhoto, useRemote } from './data';
import { FeedVideo, VideoDraft, type ReadyVideo } from './FeedVideo';
import { GuideArt } from './Guide';
import { MusicPicker } from '../media/MusicPicker';
import { useCoverFeed } from '../media/music';
import { PostMusicLine } from './Music';
import { ProductPicker, promoText, ReelProducts } from './ReelProducts';
import { ExternalLink, LinkCard } from './Links';
import { MentionHints } from './Mentions';
import { PhotoTags, TagEditor, TaggedList, TagRow } from './Tagging';
import { TagHints } from './Hashtags';
import { AudiencePicker } from './CloseFriends';
import { pickMedia, readPhoto, shrink } from '../media/pick';
import { readClip, sendVideo, type VideoClip } from '../services/video';
import { Avatar, burst, centerOf, Name, Ring, SheetFrame, useSubmit } from './ui';

/** Texto con menciones, hashtags y direcciones como enlaces. */
export function Rich({ text }: { text: string }) {
  const router = useIonRouter();
  const link = (key: string, label: string, path: string) => <a key={key} className="mention" href={path} onClick={(event) => { event.preventDefault(); event.stopPropagation(); router.push(path); }}>{label}</a>;
  return <>{splitLinks(text).flatMap((piece, place) => piece.url ? [<ExternalLink key={place} url={piece.url}>{piece.text}</ExternalLink>] : splitMentions(piece.text).map((part, index) => part.username ? link(`${place}-${index}`, part.text, `/social/u/${part.username}`) : part.tag ? link(`${place}-${index}`, part.text, `/social/etiqueta/${encodeURIComponent(part.tag)}`) : part.text))}</>;
}

export const ago = (iso: string) => timeAgo(iso, uiLocale() === 'en-US');

export const AudienceMark = ({ audience }: { audience: SocialAudience }) => audience === 'followers' || audience === 'everyone' ? null : <IonIcon className={audience === 'close' ? 'close-mark' : ''} icon={audience === 'close' ? star : lockClosed} aria-label={audience === 'close' ? 'Mejores amigos' : 'Sólo amigos'} />;

/** El logro como pieza visual: mismo arte que los trofeos. */
export function CardArt({ card, small }: { card: SocialCard; small?: boolean }) {
  if (card.kind === 'guide') return <GuideArt guide={card} small={small} />;
  if (card.kind === 'run') return <PostRun card={card} small={small} />;
  const size = small ? 40 : 104;
  const content = card.kind === 'streak' ? { art: <Flame lit size={size} />, value: card.days === 1 ? '1 día' : t`${card.days} días`, label: 'de racha' }
    : card.kind === 'week' ? { art: <Ring ratio={weeklyRatio({ sessions: card.sessions, weeklyTarget: card.target })} size={size} stroke={small ? 5 : 10}><b>{card.sessions}/{card.target}</b></Ring>, value: card.sessions >= card.target ? '¡Semana cumplida!' : t`${card.sessions} de ${card.target} entrenamientos`, label: 'Mi semana' }
    : card.kind === 'workout' ? { art: <Medal icon="sessions" tier={3} size={size} />, value: card.title, label: card.exercises ? t`${card.minutes} min · ${card.exercises} ejercicios` : `${card.minutes} min` }
    : { art: <Medal icon={card.icon} tier={card.tier} size={size} />, value: card.title, label: card.detail };
  return <div className={`post-achievement is-${card.kind}${small ? ' is-small' : ''}`}><span className="post-achievement-art">{content.art}</span><span><strong>{content.value}</strong><small>{content.label}</small></span></div>;
}

export function Photos({ photos, ratio, tags = [], onDoubleTap }: { photos: string[]; tags?: PhotoTag[]; ratio?: number | null; onDoubleTap?(origin: { x: number; y: number }): void }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [named, setNamed] = useState(false);
  const here = tags.filter(({ slot }) => slot === index);
  const last = useRef({ at: 0, x: 0, y: 0 });
  const track = useRef<HTMLDivElement>(null);
  const wait = useRef(0);
  useLiftZoom(track);
  const step = (by: number) => track.current?.scrollBy({ left: by * track.current.clientWidth, behavior: 'smooth' });
  const tap = (event: PointerEvent) => {
    const now = Date.now();
    const near = Math.hypot(event.clientX - last.current.x, event.clientY - last.current.y) < 30;
    if (now - last.current.at < 300 && near) { last.current.at = 0; window.clearTimeout(wait.current); onDoubleTap?.({ x: event.clientX, y: event.clientY }); } else {
      last.current = { at: now, x: event.clientX, y: event.clientY };
      // Con ratón no hay pellizco: un clic la abre en grande.
      // Con el dedo, un toque muestra u oculta a quién se etiquetó.
      if (event.pointerType !== 'mouse') { if (here.length) wait.current = window.setTimeout(() => setNamed((on) => !on), 300); } else { const target = photos[index]; wait.current = window.setTimeout(() => setOpen(stableUrl(target)), 300); }
    }
  };
  return <div className="post-photos" style={{ '--ratio': ratio ?? 1 } as CSSProperties}>
    <div className="post-track" ref={track} onPointerUp={tap} onScroll={(event) => setIndex(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)))}>
      {photos.map((photo, position) => <img key={stableUrl(photo)} src={stableUrl(photo)} alt={photos.length > 1 ? t`Foto ${position + 1} de ${photos.length}` : 'Foto de la publicación'} loading="lazy" draggable={false} />)}</div>
    {photos.length > 1 && <span className="post-dots" aria-hidden="true">{photos.map((photo, position) => <i key={stableUrl(photo)} className={position === index ? 'is-on' : ''} />)}</span>}
    {photos.length > 1 && <><b className="post-count" translate="no" aria-hidden="true">{`${index + 1}/${photos.length}`}</b>{index > 0 && <button type="button" className="post-step is-back" aria-label="Foto anterior" onClick={() => step(-1)}><IonIcon icon={chevronBack} /></button>}{index < photos.length - 1 && <button type="button" className="post-step" aria-label="Foto siguiente" onClick={() => step(1)}><IonIcon icon={chevronForward} /></button>}</>}
    {named && here.length > 0 && <PhotoTags tags={here} />}
    {here.length > 0 && <button type="button" className="tag-badge" aria-pressed={named} aria-label={named ? 'Ocultar etiquetas' : 'Ver a quién se etiquetó'} onClick={() => setNamed(!named)}><IonIcon icon={personCircle} /></button>}
    <PhotoViewer photo={open} alt="Foto de la publicación" onClose={() => setOpen(null)} />
  </div>;
}

export function PostCard({ post, myId, open, onChange, onRemoved, onShare, onMessage }: { post: SocialPost; myId: string; open?: boolean; onChange(post: SocialPost): void; onRemoved(id: string): void; onShare(post: SocialPost): void; onMessage(text: string): void }) {
  const router = useIonRouter();
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [expanded, setExpanded] = useState(Boolean(open));
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [videoOn, setVideoOn] = useState(true);
  const [naming, setNaming] = useState(false);
  const tagged = post.people ?? [];
  const untag = () => { void networkApi.untagPost(post.id).then(() => { onChange({ ...post, people: tagged.filter(({ id }) => id !== myId) }); onMessage('Quitamos tu etiqueta.'); }, (reason: Error) => onMessage(errorText(reason))); };
  const saving = useRef(false);
  const mine = post.author.id === myId;
  const body = post.card?.kind === 'guide' && uiLocale() === 'en-US' ? post.card.en?.body ?? post.body : post.body;
  const long = body.length > 260 || body.split('\n').length > 6;
  const like = async (on: boolean) => {
    if (saving.current || on === post.liked) return;
    saving.current = true;
    onChange({ ...post, liked: on, likes: Math.max(0, post.likes + (on ? 1 : -1)) });
    if (on) workoutHaptics.tap();
    try { await networkApi.like(post, on); } catch (reason) { onChange(post); onMessage(errorText(reason, 'No se pudo. Inténtalo de nuevo.')); } finally { saving.current = false; }
  };
  const keep = async () => {
    const on = !post.saved;
    onChange({ ...post, saved: on });
    workoutHaptics.tap();
    try { await networkApi.savePost(post.id, on); if (on) onMessage('Guardada. Está en tu perfil.'); } catch (reason) { onChange(post); onMessage(errorText(reason, 'No se pudo. Inténtalo de nuevo.')); }
  };
  const archive = (on: boolean) => { void networkApi.archivePost(post.id, on).then(() => { onRemoved(post.id); onMessage(on ? 'Archivada. Sólo tú la ves, en tu archivo.' : 'Ya se ve otra vez en tu perfil.'); }, (reason: Error) => onMessage(errorText(reason))); };
  const go = () => { if (!open) router.push(`/social/publicacion/${post.id}`); };
  return <article className="post">
    <header><button type="button" className="social-open" onClick={() => router.push(`/social/persona/${post.author.id}`)}><Avatar person={post.author} /><Name person={post.author}>{ago(post.createdAt)}{post.edited && <> · Editada</>}{post.audience !== 'followers' && post.audience !== 'everyone' && <> · <AudienceMark audience={post.audience} /></>}{promoText(post) && <> · <span>{promoText(post)}</span></>}</Name></button>
      <button type="button" className="icon-button" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button></header>
    {post.music && <PostMusicLine music={post.music} id={post.id} open={open} video={Boolean(post.video)} stopped={Boolean(post.video) && !videoOn} />}
    {body && <p className={`post-body${long && !expanded ? ' is-clipped' : ''}`} translate="no"><Rich text={body} /></p>}
    {long && !expanded && <button type="button" className="post-more" onClick={() => setExpanded(true)}>Ver más</button>}
    {post.card && <CardArt card={post.card} />}
    {!post.card && !post.photos.length && <LinkCard text={post.body} />}
    {post.video ? <FeedVideo src={post.video} poster={post.photos[0]} seconds={post.videoSeconds} ratio={post.ratio} music={post.music?.kind === 'track'} onPlaying={setVideoOn} onOpen={() => router.push(`/social/reels/${post.id}`)} onDoubleTap={(origin) => { burst(origin, heart); void like(true); }} /> : post.photos.length > 0 && <Photos photos={post.photos} ratio={post.ratio} tags={post.people} onDoubleTap={(origin) => { burst(origin, heart); void like(true); }} />}
    {post.video && tagged.length > 0 && <button type="button" className="likers-link" onClick={() => setNaming(true)}><IonIcon icon={personCircle} />{tagged.length === 1 ? t`Con ${tagged[0].name}` : t`Con ${tagged[0].name} y ${tagged.length - 1} más`}</button>}
    <TaggedList open={naming} people={tagged} onClose={() => setNaming(false)} />
    {post.video && <ReelProducts post={post} plain />}
    <footer>
      <button type="button" className={`post-action${post.liked ? ' is-liked' : ''}`} aria-pressed={post.liked} aria-label={post.liked ? 'Quitar me gusta' : 'Me gusta'} onClick={(event) => { if (!post.liked) burst(centerOf(event.currentTarget.firstElementChild ?? event.currentTarget), heart); void like(!post.liked); }}><IonIcon icon={post.liked ? heart : heartOutline} />{post.likes > 0 && <span>{post.likes}</span>}</button>
      <button type="button" className="post-action" aria-label="Comentarios" onClick={go}><IonIcon icon={chatbubbleOutline} />{post.comments > 0 && <span>{post.comments}</span>}</button>
      <button type="button" className="post-action" aria-label="Mandar por mensaje" onClick={() => onShare(post)}><IonIcon icon={paperPlaneOutline} /></button>
      <button type="button" className={`post-action is-save${post.saved ? ' is-saved' : ''}`} aria-pressed={Boolean(post.saved)} aria-label={post.saved ? 'Quitar de guardadas' : 'Guardar publicación'} onClick={() => void keep()}><IonIcon icon={post.saved ? bookmark : bookmarkOutline} /></button>
    </footer>
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[
      ...(mine ? [...(post.archived ? [{ text: 'Volver a mostrar en mi perfil', handler: () => archive(false) }] : [{ text: 'Archivar', handler: () => archive(true) }, { text: 'Editar publicación', handler: () => { window.setTimeout(() => setEditing(true), 250); } }]), { text: 'Eliminar para siempre', role: 'destructive', handler: () => { window.setTimeout(() => setDeleting(true), 250); } }]
        : [...(tagged.some(({ id }) => id === myId) ? [{ text: 'Quitar mi etiqueta', handler: untag }] : []), { text: 'Reportar publicación', role: 'destructive', handler: () => { window.setTimeout(() => setReporting(true), 250); } }]),
      { text: 'Cancelar', role: 'cancel' },
    ]} />
    <IonActionSheet isOpen={deleting} header="¿Eliminar para siempre?" subHeader="Se borran la foto, los comentarios y los me gusta. No se puede deshacer." onDidDismiss={() => setDeleting(false)} buttons={[{ text: 'Eliminar para siempre', role: 'destructive', handler: () => { void networkApi.deletePost(post.id).then(() => { onRemoved(post.id); onMessage('Publicación eliminada.'); }, (reason: Error) => onMessage(errorText(reason))); } }, ...(post.archived ? [] : [{ text: 'Mejor archivar', handler: () => archive(true) }]), { text: 'Cancelar', role: 'cancel' }]} />
    <EditPost post={post} open={editing} onClose={() => setEditing(false)} onSaved={(next) => { setEditing(false); onChange(next); onMessage('Cambios guardados.'); }} />
    <ReportSheet open={reporting} type="post" id={post.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onRemoved(post.id); onMessage('Gracias por avisarnos. Ya no verás esto.'); }} />
  </article>;
}

function EditPost({ post, open, onClose, onSaved }: { post: SocialPost; open: boolean; onClose(): void; onSaved(post: SocialPost): void }) {
  const [body, setBody] = useState(post.body);
  const [audience, setAudience] = useState(post.audience);
  const [tags, setTags] = useState<PhotoTag[]>(post.people ?? []);
  const [tagging, setTagging] = useState(false);
  const { busy, error, setError, submit } = useSubmit();
  const empty = !body.trim() && !post.photos.length && !post.card;
  return <IonModal isOpen={open} onWillPresent={() => { setBody(post.body); setAudience(post.audience); setTags(post.people ?? []); setError(''); }} onDidDismiss={onClose}>{open && <SheetFrame title="Editar publicación" onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); if (!empty) void submit(async () => onSaved(await networkApi.editPost(post.id, body.trim(), audience, tags.map(({ id, slot, x, y }) => ({ id, slot, x, y }))))); }}>
    <label className="field"><span>Texto</span><textarea rows={5} maxLength={1_000} value={body} onChange={(event) => setBody(event.target.value)} /></label><MentionHints text={body} people={[]} onPick={setBody} /><TagHints text={body} onPick={setBody} />
    {post.photos.length > 0 && <><TagRow people={tags} onOpen={() => setTagging(true)} />{!tags.length && <div className="post-tools"><button type="button" className="pill-button" onClick={() => setTagging(true)}><IonIcon icon={personAddOutline} />Etiquetar</button></div>}
      <TagEditor open={tagging} photos={post.photos} ratio={post.ratio} video={Boolean(post.video)} value={tags} onChange={setTags} onClose={() => setTagging(false)} /></>}
    <AudiencePicker value={audience} everyone={Boolean(post.video)} onChange={setAudience} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide" disabled={busy || empty}>{busy ? <IonSpinner /> : 'Guardar'}</button></form></SheetFrame>}</IonModal>;
}

const REASONS: Record<ReportReason, string> = { harassment: 'Me molesta o acosa', spam: 'Es spam o engaño', sexual: 'Contenido sexual', violence: 'Violencia o amenazas', self_harm: 'Alguien puede hacerse daño', other: 'Otra cosa' };
export function ReportSheet({ open, type, id, message, onClose, onDone }: { open: boolean; type: ReportedContent; id: string; /** Al reportar un mensaje, se manda una copia: el servidor no puede leerlo. */ message?: ChatMessage; onClose(): void; onDone(): void }) {
  const { busy, error, submit } = useSubmit();
  return <IonModal isOpen={open} onDidDismiss={onClose}>{open && <SheetFrame title="¿Qué está mal?" onClose={onClose}><p>No le diremos a esa persona que fuiste tú.</p>{message && <p className="social-note">Se enviará a moderación una copia de este mensaje, y nada más de la conversación. El resto del chat sigue cifrado.</p>}{error && <p className="form-error" role="alert">{error}</p>}
    <div className="social-options">{(Object.keys(REASONS) as ReportReason[]).map((reason) => <button type="button" key={reason} disabled={busy} onClick={() => void submit(async () => { await networkApi.report(type, id, reason, message ? await evidenceOf(message) : null); onDone(); })}>{REASONS[reason]}</button>)}</div></SheetFrame>}</IonModal>;
}

export interface CardChoice { label: string; card: SocialCard }
const DRAFT_KINDS = { reel: ['reel'], post: ['post'] } as const;
type Draft = { id: number; preview: string; path?: string; shot: Shot };

export function PostComposer({ me, friends, isOpen: profileOpen, choices, initialCard, initialMusic, initialProducts, initialBody = '', reel, start, onKept, onPosted, onClose }: { /** Lo que llega de la cámara o de un borrador. */ start?: ComposeStart | null; onKept?(): void; /** Sólo un video, para el feed de reels. */ reel?: boolean; me: SocialPerson; friends: SocialPerson[]; isOpen: boolean | undefined; choices: CardChoice[]; initialCard?: SocialCard; initialMusic?: PostMusic | null; initialProducts?: ShopCard[]; initialBody?: string; onPosted(post: SocialPost): void; onClose(): void }) {
  useCoverFeed();
  const [music, setMusic] = useState<PostMusic | null>(initialMusic ?? null);
  const [picking, setPicking] = useState(false);
  const [products, setProducts] = useState<ShopCard[]>(initialProducts ?? []);
  const [paid, setPaid] = useState(false);
  const [shopping, setShopping] = useState(false);
  const [body, setBody] = useState(initialBody);
  const [photos, setPhotos] = useState<Draft[]>([]);
  const [card, setCard] = useState<SocialCard | null>(initialCard ?? null);
  const [choosing, setChoosing] = useState(false);
  const [tags, setTags] = useState<PhotoTag[]>([]);
  const [tagging, setTagging] = useState(false);
  const [source, setSource] = useState(false);
  const [audience, setAudience] = useState<SocialAudience>(reel ? 'everyone' : 'followers');
  const { busy, error, setError, submit } = useSubmit();
  const [ratio, setRatio] = useState<number | null>(null);
  const [editing, setEditing] = useState<EditorStart | null>(null);
  const turn = useRef(0);
  const writing = useRef<HTMLTextAreaElement>(null);
  const [clip, setClip] = useState<VideoClip | null>(null);
  const [video, setVideo] = useState<ReadyVideo | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const pickVideo = async (from: 'photos' | 'video' = 'photos') => {
    setOpening(true);
    setError('');
    try {
      const [item] = await pickMedia({ source: from, videos: 'only' });
      if (item) setClip(await readClip(item));
    } catch (reason) { setError(errorText(reason, 'No pudimos abrir ese video. Prueba con otro.')); } finally { setOpening(false); }
  };
  const addLink = () => {
    const url = linking ? safeLink(linking.trim()) : null;
    if (!url) { setError('Revisa el enlace. Debe verse como https://sitio.com'); return; }
    setError('');
    setBody((current) => `${current.trimEnd()}${current.trim() ? '\n' : ''}${url.href}`.slice(0, 1_000));
    setLinking(null);
  };
  const uploading = photos.some(({ path }) => !path) || video?.video === '';
  // Sube mientras se escribe: publicar se siente inmediato.
  const take = (edited: { photos: string[]; ratio: number; shots: Shot[] }) => {
    const mine = turn.current += 1;
    setError('');
    setRatio(edited.ratio);
    // Cada etiqueta sigue a su foto aunque cambie de lugar; si la foto ya no está, se va con ella.
    setTags((current) => current.flatMap((tag) => { const slot = edited.shots.findIndex(({ key }) => key === photos[tag.slot]?.shot.key); return slot < 0 ? [] : [{ ...tag, slot }]; }));
    setPhotos(edited.photos.map((preview, index) => ({ id: mine * 10 + index, preview, shot: edited.shots[index] })));
    edited.photos.forEach((preview, index) => void uploadPhoto(preview).then(
      (path) => setPhotos((current) => current.map((photo) => photo.id === mine * 10 + index ? { ...photo, path } : photo)),
      (reason: Error) => { if (turn.current !== mine) return; setPhotos((current) => current.filter((photo) => photo.id !== mine * 10 + index)); setError(errorText(reason)); }));
  };
  // ---------- Borradores ----------
  const { drafts, refresh: reloadDrafts } = useDrafts(me.id, DRAFT_KINDS[reel ? 'reel' : 'post']);
  const [listing, setListing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const draftId = useRef<string | null>(null);
  const reopen = async (id: string, data: PostDraft) => {
    setOpening(true);
    setError('');
    try {
      const shots = await Promise.all(data.shots.map(async ({ photo, ...rest }, key): Promise<Shot> => { const url = URL.createObjectURL(photo); try { const full = await readPhoto(url); return { ...rest, key, full, small: shrink(full, full.width, full.height, PREVIEW) }; } finally { URL.revokeObjectURL(url); } }));
      draftId.current = id;
      setBody(data.body); setCard(data.card); setMusic(data.music); setProducts(data.products); setPaid(data.paid); setAudience(data.audience);
      if (shots.length) take({ photos: shots.map((shot) => render(shot, data.ratio ?? .8, 'post')), ratio: data.ratio ?? .8, shots }); else setPhotos([]);
      setTags(data.people ?? []);
      if (!data.video) { setVideo(null); return; }
      // Lo subido la primera vez pudo borrarse del servidor: se sube de nuevo.
      setVideo({ ...data.video, video: '', poster: '' });
      const [path, poster] = await Promise.all([sendVideo(data.video.file), uploadPhoto(data.video.preview)]);
      setVideo((current) => current?.file === data.video?.file && current ? { ...current, video: path, poster } : current);
    } catch (reason) { setVideo(null); setError(errorText(reason, 'No pudimos abrir este borrador.')); } finally { setOpening(false); }
  };
  const filled = Boolean(body.trim() !== initialBody.trim() || photos.length || video || (card && card !== initialCard));
  const keep = () => void submit(async () => {
    const shots = await Promise.all(photos.map(async ({ shot: { full, view, quarter, angle, flip, look } }) => ({ photo: await photoBlob(full), view, quarter, angle, flip, look })));
    const data: PostDraft = { body, shots, ratio, card, music, products, paid, audience, people: tags, video: video && { file: video.file, preview: video.preview, seconds: video.seconds, ratio: video.ratio } };
    const cover = photos[0]?.preview ?? video?.preview;
    await keepDraft({ id: draftId.current ?? crypto.randomUUID(), owner: me.id, kind: reel ? 'reel' : 'post', thumb: cover ? thumbOf(await readPhoto(cover, 520)) : '', text: body.trim().slice(0, 80), data });
    workoutHaptics.done();
    if (onKept) onKept(); else onClose();
  });
  const opened = useRef(false);
  useEffect(() => {
    if (!start || opened.current) return;
    opened.current = true;
    if (start.draft) void reopen(start.draft.id, start.draft.data);
    else if (start.clip) setClip(start.clip);
    else if (start.sources?.length) setEditing({ sources: start.sources });
  // Sólo al abrir: después manda lo que la persona escriba.
  }, [start]);
  const ready = (reel ? Boolean(video) : Boolean(body.trim() || photos.length || card || video)) && !uploading;
  const save = (event: FormEvent) => { event.preventDefault(); if (ready) void submit(async () => { const post = await networkApi.createPost({ body: body.trim(), photos: video ? [video.poster] : photos.flatMap(({ path }) => path ? [path] : []), card, audience, ratio: video ? video.ratio : photos.length ? ratio : null, music: music?.kind === 'track' && video ? { ...music, seconds: video.seconds } : music, ...(video ? { video: video.video, videoSeconds: video.seconds, products: products.map(({ id }) => id), paidPromo: paid && products.some(({ mine }) => !mine) } : {}), people: video || photos.length ? tags.map(({ id, slot, x, y }) => ({ id, slot: video ? 0 : slot, x, y })) : [] }); if (draftId.current) void dropDraft(draftId.current).catch(() => undefined); onPosted(post); }); };
  return <form className="modal-card social-form post-composer" onSubmit={save}>
    <header><button type="button" className="icon-button" aria-label="Cerrar" onClick={() => filled ? setLeaving(true) : onClose()}><IonIcon icon={closeOutline} /></button><h2>{reel ? 'Nuevo reel' : 'Nueva publicación'}</h2><button type="submit" className="pill-button is-primary" disabled={!ready || busy}>{busy ? <IonSpinner /> : 'Publicar'}</button></header>
    {drafts.length > 0 && !filled && <button type="button" className="drafts-row" onClick={() => setListing(true)}><IonIcon icon={albumsOutline} /><span>{drafts.length === 1 ? 'Tienes 1 borrador' : t`Tienes ${drafts.length} borradores`}</span><IonIcon icon={chevronForward} /></button>}
    {reel && !video && <div className="reel-pick"><button type="button" disabled={opening} onClick={() => void pickVideo()}>{opening ? <IonSpinner /> : <IonIcon icon={filmOutline} />}<strong>Elegir un video</strong><small>De hasta 3 minutos. Se ve mejor en vertical.</small></button><button type="button" className="pill-button" disabled={opening} onClick={() => void pickVideo('video')}><IonIcon icon={videocamOutline} />Grabar</button></div>}
    <div className="post-write"><Avatar person={me} /><textarea ref={writing} aria-label="Escribe tu publicación" placeholder={reel ? 'Escribe una descripción' : '¿Qué quieres compartir?'} maxLength={1_000} rows={reel ? 2 : 4} value={body} autoFocus={!reel} onChange={(event) => { setBody(event.target.value); setError(''); event.target.style.height = 'auto'; event.target.style.height = `${event.target.scrollHeight}px`; }} /></div>
    <MentionHints text={body} people={friends} onPick={setBody} /><TagHints text={body} onPick={(next) => { setBody(next.slice(0, 1_000)); writing.current?.focus(); }} />
    {card && <div className="post-attached"><CardArt card={card} /><button type="button" className="photo-remove" aria-label="Quitar logro" onClick={() => setCard(null)}><IonIcon icon={closeOutline} /></button></div>}
    {video && <div className="post-previews"><span><img src={video.preview} alt="" />{video.video ? <IonIcon className="video-mark" icon={videocam} /> : <IonSpinner />}<button type="button" className="photo-remove" aria-label="Quitar video" onClick={() => { setVideo(null); setTags([]); }}><IonIcon icon={closeOutline} /></button></span></div>}
    {photos.length > 0 && <div className="post-previews">{photos.map((photo) => <span key={photo.id}><button type="button" className="post-preview" aria-label="Editar foto" onClick={() => setEditing({ sources: [], shots: photos.map(({ shot }) => shot), ratio: ratio ?? undefined, index: photos.indexOf(photo) })}><img src={photo.preview} alt="" /><IonIcon icon={optionsOutline} /></button>{!photo.path && <IonSpinner />}<button type="button" className="photo-remove" aria-label="Quitar foto" onClick={() => { const gone = photos.indexOf(photo); setPhotos((current) => current.filter(({ id }) => id !== photo.id)); setTags((current) => current.filter(({ slot }) => slot !== gone).map((tag) => tag.slot > gone ? { ...tag, slot: tag.slot - 1 } : tag)); }}><IonIcon icon={closeOutline} /></button></span>)}
      {photos.length < 4 && <button type="button" className="post-add" aria-label="Agregar otra foto" onClick={() => setSource(true)}><IonIcon icon={addOutline} /></button>}</div>}
    {(video || photos.length > 0) && <TagRow people={tags} onOpen={() => setTagging(true)} />}
    {tags.length > 0 && audience === 'close' && <p className="social-note">Sólo se etiqueta a quien esté en tu lista de mejores amigos: los demás no podrían verla.</p>}
    {music && <><div className="music-chip"><button type="button" aria-label="Cambiar la música" onClick={() => setPicking(true)}><IonIcon icon={musicalNotesOutline} /><span><strong translate="no">{music.title}</strong><small translate="no">{music.artist}</small></span></button><button type="button" className="icon-button" aria-label="Quitar la música" onClick={() => setMusic(null)}><IonIcon icon={closeOutline} /></button></div>
      {music.kind === 'track' && video && <p className="social-note">Se oirá la pista en lugar del sonido del video.</p>}</>}
    {(reel || video) && products.length > 0 && <div className="music-chip"><button type="button" aria-label="Cambiar productos" onClick={() => setShopping(true)}><IonIcon icon={bagHandleOutline} /><span>{products.length > 1 ? <strong>{t`${products.length} productos`}</strong> : <strong translate="no">{products[0].title}</strong>}<small>{paid && products.some(({ mine }) => !mine) ? 'Colaboración pagada' : 'Se abre desde el video'}</small></span></button><button type="button" className="icon-button" aria-label="Quitar productos" onClick={() => setProducts([])}><IonIcon icon={closeOutline} /></button></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="post-tools">{(video || photos.length > 0) && !tags.length && <button type="button" className="pill-button" onClick={() => setTagging(true)}><IonIcon icon={personAddOutline} />Etiquetar</button>}<button type="button" className="pill-button" onClick={() => { setBody((current) => `${current}${!current || /\s$/.test(current) ? '' : ' '}#`); writing.current?.focus(); }}><i className="tag-mark" aria-hidden="true">#</i>Hashtag</button>{!reel && <><button type="button" className="pill-button" disabled={photos.length >= 4 || Boolean(video)} onClick={() => setSource(true)}><IonIcon icon={imagesOutline} />Foto</button><button type="button" className="pill-button" disabled={photos.length > 0 || Boolean(video) || opening} onClick={() => void pickVideo()}>{opening ? <IonSpinner /> : <IonIcon icon={videocamOutline} />}Video</button><button type="button" className="pill-button" aria-expanded={linking !== null} onClick={() => setLinking((value) => value === null ? '' : null)}><IonIcon icon={linkOutline} />Enlace</button></>}<button type="button" className="pill-button" onClick={() => setPicking(true)}><IonIcon icon={musicalNotesOutline} />Música</button>{(reel || video) && <button type="button" className="pill-button" onClick={() => setShopping(true)}><IonIcon icon={bagHandleOutline} />Producto</button>}{!reel && choices.length > 0 && <button type="button" className="pill-button" aria-expanded={choosing} onClick={() => setChoosing((value) => !value)}><IonIcon icon={ribbonOutline} />Logro</button>}{body.length > 900 && <small>{1_000 - body.length}</small>}</div>
    {linking !== null && <div className="link-field"><input type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus aria-label="Enlace" placeholder="https://" value={linking} enterKeyHint="done" onChange={(event) => { setLinking(event.target.value); setError(''); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addLink(); } }} /><button type="button" className="pill-button is-primary" disabled={!linking.trim()} onClick={addLink}>Agregar</button></div>}
    {choosing && <div className="card-choices">{choices.map((choice) => <button type="button" key={choice.label} onClick={() => { setCard(choice.card); setChoosing(false); }}><CardArt card={choice.card} small /></button>)}</div>}
    <AudiencePicker value={audience} open={profileOpen} everyone={reel} onChange={setAudience} />
    {audience === 'followers' && !reel && <p className="social-note">{profileOpen === undefined ? 'La ven tus amigos y quienes te siguen.' : profileOpen ? 'Tu perfil es abierto: cualquiera en VITAMATE puede verla.' : 'Tu perfil es privado: la ven tus amigos y quienes ya te siguen.'}</p>}
    <DraftsSheet open={listing} drafts={drafts} onChange={reloadDrafts} onClose={() => setListing(false)} onOpen={(draft) => { setListing(false); if (draft.kind !== 'story') void reopen(draft.id, draft.data); }} />
    <IonActionSheet isOpen={leaving} header="¿Quieres guardarlo?" subHeader="Los borradores se conservan 7 días en este dispositivo." onDidDismiss={() => setLeaving(false)} buttons={[{ text: 'Guardar borrador', handler: keep }, { text: draftId.current ? 'Salir sin guardar cambios' : 'Descartar', role: 'destructive', handler: onClose }, { text: 'Seguir editando', role: 'cancel' }]} />
    <MusicPicker open={picking} seconds={video?.seconds ?? POST_MUSIC_SECONDS} value={music} onClose={() => setPicking(false)} onPick={(next) => { setMusic(next); setPicking(false); }} />
    <IonModal isOpen={shopping} onDidDismiss={() => setShopping(false)}>{shopping && <ProductPicker user={me.id} value={products} paid={paid} onChange={setProducts} onPaid={setPaid} onClose={() => setShopping(false)} />}</IonModal>
    <VideoDraft clip={clip} onClose={() => setClip(null)} onReady={(ready) => { setVideo(ready); setPhotos([]); setTags([]); setClip(null); }} />
    <TagEditor open={tagging} photos={video ? [video.preview] : photos.map(({ preview }) => preview)} ratio={video ? video.ratio : ratio} video={Boolean(video)} value={tags} onChange={setTags} onClose={() => setTagging(false)} />
    <PhotoFlow open={source} onClose={() => setSource(false)} limit={4 - photos.length} mode="post" onError={setError} onDone={take} editing={editing} onEditingEnd={() => setEditing(null)} extend={(sources) => ({ sources, shots: photos.map(({ shot }) => shot), ratio: ratio ?? undefined, index: photos.length })} />
  </form>;
}

/** Elegir a quién mandarle una publicación. */
export function SharePost({ post, friends, onClose, onSent }: { post: SocialPost; friends: SocialPerson[]; onClose(): void; onSent(text: string): void }) {
  const [sent, setSent] = useState<string[]>([]);
  const { busy, error, submit } = useSubmit();
  // Los grupos y con quien se platica van primero.
  const { data: chats } = useRemote('share-chats', openChats);
  const talked = (chats ?? []).filter((chat) => chat.group || friends.some(({ id }) => id === chat.person.id));
  const people = [...talked.map((chat) => ({ ...chat.person, group: Boolean(chat.group) })), ...friends.filter(({ id }) => !talked.some((chat) => chat.person.id === id)).map((person) => ({ ...person, group: false }))];
  const router = useIonRouter();
  // Sólo se lleva a una historia lo propio o lo que su autor dejó a la vista de cualquiera.
  const toStory = () => void submit(async () => {
    const open = ['everyone', 'followers'].includes(post.audience) && Boolean((await networkApi.profile(post.author.id)).isOpen);
    const { me } = await socialApi.overview();
    if (!open && me?.id !== post.author.id) throw new Error('Esa publicación es sólo para quienes eligió su autor.');
    onClose();
    window.setTimeout(() => router.push(`/social?contar=${post.id}`), 260);
  });
  return <SheetFrame title="Mandar a" onClose={onClose}><button type="button" className="settings-group settings-row group-action" disabled={busy} onClick={toStory}><IonIcon icon={addCircleOutline} />Agregar a tu historia</button><button type="button" className="settings-group settings-row group-action" onClick={() => void sharePost(post.id).then((copied) => { if (copied) onSent('Copiamos el enlace.'); }).catch(() => onSent('No pudimos abrir el menú para compartir.'))}><IonIcon icon={shareOutline} />Compartir fuera de VITAMATE</button>{error && <p className="form-error" role="alert">{error}</p>}
    {people.length ? <div className="settings-group">{people.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><Name person={person}>{person.group ? 'Grupo' : undefined}</Name><button type="button" className={`pill-button${sent.includes(person.id) ? '' : ' is-primary'}`} disabled={busy || sent.includes(person.id)} onClick={() => void submit(async () => {
      await sendSealed(person.id, { id: crypto.randomUUID(), body: '', replyTo: null, ref: { type: 'post', id: post.id } });
      setSent((current) => [...current, person.id]);
      onSent(t`Se la mandaste a ${person.name}.`);
    })}>{sent.includes(person.id) ? 'Enviada' : 'Enviar'}</button></div>)}</div> : <p>Agrega a alguien para poder mandarle publicaciones.</p>}
    <p className="social-note">Sólo la verá quien tenga permiso de ver la publicación original.</p></SheetFrame>;
}
