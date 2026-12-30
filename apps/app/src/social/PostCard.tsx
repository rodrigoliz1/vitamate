import { useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { IonActionSheet, IonIcon, IonModal, IonSpinner, useIonRouter } from '@ionic/react';
import { addOutline, chatbubbleOutline, closeOutline, ellipsisHorizontal, heart, heartOutline, imagesOutline, lockClosed, paperPlaneOutline, ribbonOutline } from 'ionicons/icons';
import { t, timeAgo, uiLocale, weeklyRatio, type ReportedContent, type ReportReason, type SocialAudience, type SocialCard, type SocialPerson, type SocialPost } from '@vitamate/domain';
import { Flame, Medal } from '../components/Medal';
import { networkApi } from '../services/network';
import type { NativePhotoSource } from '../services/nativeCamera';
import { workoutHaptics } from '../services/workoutActivity';
import { pickPhoto, stableUrl, uploadPhoto } from './data';
import { Avatar, burst, centerOf, Name, PhotoSourceSheet, Ring, Segments, SheetFrame, useSubmit } from './ui';

export const ago = (iso: string) => timeAgo(iso, uiLocale() === 'en-US');

/** El logro como pieza visual: mismo arte que los trofeos. */
export function CardArt({ card, small }: { card: SocialCard; small?: boolean }) {
  const size = small ? 40 : 104;
  const content = card.kind === 'streak' ? { art: <Flame lit size={size} />, value: card.days === 1 ? '1 día' : t`${card.days} días`, label: 'de racha' }
    : card.kind === 'week' ? { art: <Ring ratio={weeklyRatio({ sessions: card.sessions, weeklyTarget: card.target })} size={size} stroke={small ? 5 : 10}><b>{card.sessions}/{card.target}</b></Ring>, value: card.sessions >= card.target ? '¡Semana cumplida!' : t`${card.sessions} de ${card.target} entrenamientos`, label: 'Mi semana' }
    : card.kind === 'workout' ? { art: <Medal icon="sessions" tier={3} size={size} />, value: card.title, label: card.exercises ? t`${card.minutes} min · ${card.exercises} ejercicios` : `${card.minutes} min` }
    : { art: <Medal icon={card.icon} tier={card.tier} size={size} />, value: card.title, label: card.detail };
  return <div className={`post-achievement is-${card.kind}${small ? ' is-small' : ''}`}><span className="post-achievement-art">{content.art}</span><span><strong>{content.value}</strong><small>{content.label}</small></span></div>;
}

export function Photos({ photos, onDoubleTap }: { photos: string[]; onDoubleTap?(origin: { x: number; y: number }): void }) {
  const [index, setIndex] = useState(0);
  const last = useRef({ at: 0, x: 0, y: 0 });
  const tap = (event: PointerEvent) => {
    const now = Date.now();
    const near = Math.hypot(event.clientX - last.current.x, event.clientY - last.current.y) < 30;
    if (now - last.current.at < 300 && near) { last.current.at = 0; onDoubleTap?.({ x: event.clientX, y: event.clientY }); } else last.current = { at: now, x: event.clientX, y: event.clientY };
  };
  return <div className="post-photos" onPointerUp={tap}>
    <div className="post-track" onScroll={(event) => setIndex(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)))}>
      {photos.map((photo, position) => <img key={stableUrl(photo)} src={stableUrl(photo)} alt={photos.length > 1 ? t`Foto ${position + 1} de ${photos.length}` : 'Foto de la publicación'} loading="lazy" draggable={false} />)}</div>
    {photos.length > 1 && <span className="post-dots" aria-hidden="true">{photos.map((photo, position) => <i key={stableUrl(photo)} className={position === index ? 'is-on' : ''} />)}</span>}
  </div>;
}

export function PostCard({ post, myId, open, onChange, onRemoved, onShare, onMessage }: { post: SocialPost; myId: string; open?: boolean; onChange(post: SocialPost): void; onRemoved(id: string): void; onShare(post: SocialPost): void; onMessage(text: string): void }) {
  const router = useIonRouter();
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [expanded, setExpanded] = useState(Boolean(open));
  const saving = useRef(false);
  const mine = post.author.id === myId;
  const long = post.body.length > 260 || post.body.split('\n').length > 6;
  const like = async (on: boolean) => {
    if (saving.current || on === post.liked) return;
    saving.current = true;
    onChange({ ...post, liked: on, likes: Math.max(0, post.likes + (on ? 1 : -1)) });
    if (on) workoutHaptics.tap();
    try { await networkApi.like(post, on); } catch (reason) { onChange(post); onMessage(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); } finally { saving.current = false; }
  };
  const go = () => { if (!open) router.push(`/social/publicacion/${post.id}`); };
  return <article className="post">
    <header><button type="button" className="social-open" onClick={() => router.push(`/social/persona/${post.author.id}`)}><Avatar person={post.author} /><Name person={post.author}>{ago(post.createdAt)}{post.audience === 'friends' && <> · <IonIcon icon={lockClosed} aria-label="Sólo amigos" /></>}</Name></button>
      <button type="button" className="icon-button" aria-label="Más opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button></header>
    {post.body && <p className={`post-body${long && !expanded ? ' is-clipped' : ''}`} translate="no">{post.body}</p>}
    {long && !expanded && <button type="button" className="post-more" onClick={() => setExpanded(true)}>Ver más</button>}
    {post.card && <CardArt card={post.card} />}
    {post.photos.length > 0 && <Photos photos={post.photos} onDoubleTap={(origin) => { burst(origin, heart); void like(true); }} />}
    <footer>
      <button type="button" className={`post-action${post.liked ? ' is-liked' : ''}`} aria-pressed={post.liked} aria-label={post.liked ? 'Quitar me gusta' : 'Me gusta'} onClick={(event) => { if (!post.liked) burst(centerOf(event.currentTarget.firstElementChild ?? event.currentTarget), heart); void like(!post.liked); }}><IonIcon icon={post.liked ? heart : heartOutline} />{post.likes > 0 && <span>{post.likes}</span>}</button>
      <button type="button" className="post-action" aria-label="Comentarios" onClick={go}><IonIcon icon={chatbubbleOutline} />{post.comments > 0 && <span>{post.comments}</span>}</button>
      <button type="button" className="post-action" aria-label="Mandar por mensaje" onClick={() => onShare(post)}><IonIcon icon={paperPlaneOutline} /></button>
    </footer>
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[
      ...(mine ? [{ text: 'Eliminar publicación', role: 'destructive', handler: () => { void networkApi.deletePost(post.id).then(() => { onRemoved(post.id); onMessage('Publicación eliminada.'); }, (reason: Error) => onMessage(reason.message)); } }]
        : [{ text: 'Reportar publicación', role: 'destructive', handler: () => { window.setTimeout(() => setReporting(true), 250); } }]),
      { text: 'Cancelar', role: 'cancel' },
    ]} />
    <ReportSheet open={reporting} type="post" id={post.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onRemoved(post.id); onMessage('Gracias por avisarnos. Ya no verás esto.'); }} />
  </article>;
}

const REASONS: Record<ReportReason, string> = { harassment: 'Me molesta o acosa', spam: 'Es spam o engaño', sexual: 'Contenido sexual', violence: 'Violencia o amenazas', self_harm: 'Alguien puede hacerse daño', other: 'Otra cosa' };
export function ReportSheet({ open, type, id, onClose, onDone }: { open: boolean; type: ReportedContent; id: string; onClose(): void; onDone(): void }) {
  const { busy, error, submit } = useSubmit();
  return <IonModal isOpen={open} onDidDismiss={onClose}>{open && <SheetFrame title="¿Qué está mal?" onClose={onClose}><p>No le diremos a esa persona que fuiste tú.</p>{error && <p className="form-error" role="alert">{error}</p>}
    <div className="social-options">{(Object.keys(REASONS) as ReportReason[]).map((reason) => <button type="button" key={reason} disabled={busy} onClick={() => void submit(async () => { await networkApi.report(type, id, reason); onDone(); })}>{REASONS[reason]}</button>)}</div></SheetFrame>}</IonModal>;
}

export interface CardChoice { label: string; card: SocialCard }
type Draft = { id: number; preview: string; path?: string; error?: boolean };

export function PostComposer({ me, isOpen: profileOpen, choices, initialCard, onPosted, onClose }: { me: SocialPerson; isOpen: boolean | undefined; choices: CardChoice[]; initialCard?: SocialCard; onPosted(post: SocialPost): void; onClose(): void }) {
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<Draft[]>([]);
  const [card, setCard] = useState<SocialCard | null>(initialCard ?? null);
  const [choosing, setChoosing] = useState(false);
  const [source, setSource] = useState(false);
  const [audience, setAudience] = useState<SocialAudience>('followers');
  const { busy, error, setError, submit } = useSubmit();
  const uploading = photos.some(({ path, error: failed }) => !path && !failed);
  const add = async (from: NativePhotoSource) => {
    try {
      const preview = await pickPhoto(from);
      if (!preview) return;
      const id = Date.now();
      setPhotos((current) => [...current, { id, preview }]);
      // Sube mientras se escribe: publicar se siente inmediato.
      try { const path = await uploadPhoto(preview); setPhotos((current) => current.map((photo) => photo.id === id ? { ...photo, path } : photo)); }
      catch (reason) { setPhotos((current) => current.filter((photo) => photo.id !== id)); throw reason; }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No pudimos abrir la fotografía seleccionada.'); }
  };
  const ready = Boolean(body.trim() || photos.length || card) && !uploading;
  const save = (event: FormEvent) => { event.preventDefault(); if (ready) void submit(async () => { onPosted(await networkApi.createPost({ body: body.trim(), photos: photos.flatMap(({ path }) => path ? [path] : []), card, audience })); }); };
  return <form className="modal-card social-form post-composer" onSubmit={save}>
    <header><button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button><h2>Nueva publicación</h2><button type="submit" className="pill-button is-primary" disabled={!ready || busy}>{busy ? <IonSpinner /> : 'Publicar'}</button></header>
    <div className="post-write"><Avatar person={me} /><textarea aria-label="Escribe tu publicación" placeholder="¿Qué quieres compartir?" maxLength={1_000} rows={4} value={body} autoFocus onChange={(event) => { setBody(event.target.value); setError(''); event.target.style.height = 'auto'; event.target.style.height = `${event.target.scrollHeight}px`; }} /></div>
    {card && <div className="post-attached"><CardArt card={card} /><button type="button" className="photo-remove" aria-label="Quitar logro" onClick={() => setCard(null)}><IonIcon icon={closeOutline} /></button></div>}
    {photos.length > 0 && <div className="post-previews">{photos.map((photo) => <span key={photo.id}><img src={photo.preview} alt="Foto por publicar" />{!photo.path && <IonSpinner />}<button type="button" className="photo-remove" aria-label="Quitar foto" onClick={() => setPhotos((current) => current.filter(({ id }) => id !== photo.id))}><IonIcon icon={closeOutline} /></button></span>)}
      {photos.length < 4 && <button type="button" className="post-add" aria-label="Agregar otra foto" onClick={() => setSource(true)}><IonIcon icon={addOutline} /></button>}</div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="post-tools"><button type="button" className="pill-button" disabled={photos.length >= 4} onClick={() => setSource(true)}><IonIcon icon={imagesOutline} />Foto</button>{choices.length > 0 && <button type="button" className="pill-button" aria-expanded={choosing} onClick={() => setChoosing((value) => !value)}><IonIcon icon={ribbonOutline} />Logro</button>}{body.length > 900 && <small>{1_000 - body.length}</small>}</div>
    {choosing && <div className="card-choices">{choices.map((choice) => <button type="button" key={choice.label} onClick={() => { setCard(choice.card); setChoosing(false); }}><CardArt card={choice.card} small /></button>)}</div>}
    <h3>¿Quién la ve?</h3>
    <Segments<SocialAudience> label="¿Quién la ve?" value={audience} onChange={setAudience} options={[{ value: 'followers', label: profileOpen ? 'Todos' : 'Seguidores' }, { value: 'friends', label: 'Sólo amigos' }]} />
    <p className="social-note">{audience === 'friends' ? 'Sólo quienes aceptaste como amigos.' : profileOpen === undefined ? 'La ven tus amigos y quienes te siguen.' : profileOpen ? 'Tu perfil es abierto: cualquiera en VITAMATE puede verla.' : 'Tu perfil es privado: la ven tus amigos y quienes ya te siguen.'}</p>
    <PhotoSourceSheet isOpen={source} onClose={() => setSource(false)} onPick={(from) => void add(from)} />
  </form>;
}

/** Elegir a quién mandarle una publicación. */
export function SharePost({ post, friends, onClose, onSent }: { post: SocialPost; friends: SocialPerson[]; onClose(): void; onSent(text: string): void }) {
  const [sent, setSent] = useState<string[]>([]);
  const { busy, error, submit } = useSubmit();
  return <SheetFrame title="Mandar a" onClose={onClose}>{error && <p className="form-error" role="alert">{error}</p>}
    {friends.length ? <div className="settings-group">{friends.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><Name person={person} /><button type="button" className={`pill-button${sent.includes(person.id) ? '' : ' is-primary'}`} disabled={busy || sent.includes(person.id)} onClick={() => void submit(async () => {
      await networkApi.sendMessage(person.id, { id: crypto.randomUUID(), body: '', photo: null, replyTo: null, ref: { type: 'post', id: post.id } });
      setSent((current) => [...current, person.id]);
      onSent(t`Se la mandaste a ${person.name}.`);
    })}>{sent.includes(person.id) ? 'Enviada' : 'Enviar'}</button></div>)}</div> : <p>Agrega a alguien para poder mandarle publicaciones.</p>}
    <p className="social-note">Sólo la verá quien tenga permiso de ver la publicación original.</p></SheetFrame>;
}
