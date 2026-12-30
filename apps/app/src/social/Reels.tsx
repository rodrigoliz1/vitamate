import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonPage, IonSpinner, useIonRouter, useIonViewDidEnter, useIonViewDidLeave } from '@ionic/react';
import { add, bookmark, bookmarkOutline, chatbubbleOutline, chevronBack, ellipsisHorizontal, eyeOutline, filmOutline, heart, heartOutline, paperPlaneOutline, play, volumeHigh, volumeMute } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t, uiLocale, type SocialPost } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { useCoverFeed, useSound } from '../media/music';
import { setNativeTheme } from '../services/nativePlatform';
import { networkApi } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { stableUrl } from './data';
import { MusicName, MusicSheet, trackOf } from './Music';
import { useToast } from './page';
import { PostComposer, ReportSheet, Rich, SharePost } from './PostCard';
import { errorText, Sheet } from './Sheets';
import { Thread } from './Thread';
import { Avatar, burst, centerOf, Verified } from './ui';
import { useHiddenTabs } from './useHiddenTabs';

const short = (value: number) => new Intl.NumberFormat(uiLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value);

export function ReelsPage({ social }: { social: SocialState }) {
  const { id } = useParams<{ id?: string }>();
  return <Reels key={id ?? 'todos'} first={id ?? null} social={social} />;
}

/** Videos a pantalla completa, uno a la vez. Con `first` empieza en ése y sigue con los demás. */
function Reels({ first, social }: { first: string | null; social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const [posts, setPosts] = useState<SocialPost[] | null>(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [sound, setSound] = useState(true);
  const [composing, setComposing] = useState(false);
  const [talking, setTalking] = useState<SocialPost | null>(null);
  const [sharing, setSharing] = useState<SocialPost | null>(null);
  const [menu, setMenu] = useState<SocialPost | null>(null);
  const [reporting, setReporting] = useState<SocialPost | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const loading = useRef(false);
  const ended = useRef(false);
  const shown = useRef<string[]>([]);
  const me = social.overview?.me ?? null;
  useHiddenTabs();
  useCoverFeed();
  useIonViewDidEnter(() => { setVisible(true); setNativeTheme('dark'); });
  useIonViewDidLeave(() => { setVisible(false); setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); });

  const load = useCallback(async () => {
    if (loading.current || ended.current) return;
    loading.current = true;
    try {
      const next = await networkApi.reels(shown.current.slice(-300), shown.current.length ? null : first);
      const fresh = next.filter(({ id }) => !shown.current.includes(id));
      if (!fresh.length) ended.current = true;
      shown.current = [...shown.current, ...fresh.map(({ id }) => id)];
      setPosts((current) => [...(current ?? []), ...fresh]);
      setError('');
    } catch (reason) { setError(errorText(reason)); } finally { loading.current = false; }
  }, [first]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (posts && index >= posts.length - 3) void load(); }, [index, posts, load]);

  const change = (next: SocialPost) => setPosts((current) => current && current.map((post) => post.id === next.id ? next : post));
  const drop = (id: string) => setPosts((current) => current && current.filter((post) => post.id !== id));
  const step = (by: number) => track.current?.scrollBy({ top: by * track.current.clientHeight, behavior: reducedMotion() ? 'auto' : 'smooth' });
  const covered = composing || Boolean(talking || sharing || reporting);
  useEffect(() => {
    if (!visible || covered) return undefined;
    const key = (event: KeyboardEvent) => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); step(event.key === 'ArrowDown' ? 1 : -1); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [visible, covered]);

  return <IonPage className="app-page reels-page"><IonContent fullscreen scrollY={false}>
    <main className="reels-shell">
      <header className="reels-top"><button type="button" aria-label="Volver" onClick={() => router.canGoBack() ? router.goBack() : router.push('/social', 'back', 'replace')}><IonIcon icon={chevronBack} /></button><h1>Reels</h1>
        <button type="button" aria-label={sound ? 'Quitar sonido' : 'Activar sonido'} onClick={() => setSound(!sound)}><IonIcon icon={sound ? volumeHigh : volumeMute} /></button>
        {me && <button type="button" aria-label="Crear reel" onClick={() => setComposing(true)}><IonIcon icon={add} /></button>}</header>
      {!posts?.length ? <div className="reels-empty">{!posts && !error ? <IonSpinner aria-label="Cargando" /> : <><IonIcon icon={filmOutline} /><h2>{error ? 'No pudimos cargar esto' : 'Todavía no hay reels'}</h2><p>{error || 'Sé la primera persona en subir uno: tu rutina, tu receta o tu carrera de hoy.'}</p><button type="button" className="pill-button is-primary" onClick={() => error ? void load() : setComposing(true)}>{error ? 'Reintentar' : 'Crear reel'}</button></>}</div>
        : <div className="reels-track" ref={track} onScroll={(event) => { const next = Math.round(event.currentTarget.scrollTop / Math.max(1, event.currentTarget.clientHeight)); if (next !== index) setIndex(next); }}>
          {posts.map((post, place) => <Reel key={post.id} post={post} mine={post.author.id === me?.id} near={Math.abs(place - index) <= 1} active={place === index && visible} covered={covered} sound={sound} onMuted={() => setSound(false)} onChange={change} onMessage={say}
            onComments={() => setTalking(post)} onShare={() => setSharing(post)} onMenu={() => setMenu(post)} onPerson={() => router.push(`/social/persona/${post.author.id}`)} />)}</div>}
    </main></IonContent>
    <IonActionSheet isOpen={Boolean(menu)} onDidDismiss={() => setMenu(null)} buttons={menu ? [
      ...(menu.author.id === me?.id ? [{ text: 'Eliminar reel', role: 'destructive', handler: () => { const { id } = menu; void networkApi.deletePost(id).then(() => { drop(id); say('Reel eliminado.'); }, (reason) => say(errorText(reason))); } }]
        : [{ text: 'No me interesa', handler: () => { const { id } = menu; drop(id); void networkApi.hide(id).catch(() => undefined); say('Verás menos como éste.'); } }, { text: 'Reportar', role: 'destructive', handler: () => { const target = menu; window.setTimeout(() => setReporting(target), 250); } }]),
      { text: 'Cancelar', role: 'cancel' }] : []} />
    <Sheet open={Boolean(talking)} onClose={() => setTalking(null)}>{talking && <Thread id={talking.id} social={social} onClose={() => setTalking(null)} onCount={(comments) => setPosts((current) => current && current.map((post) => post.id === talking.id && post.comments !== comments ? { ...post, comments } : post))} />}</Sheet>
    <Sheet open={Boolean(sharing)} onClose={() => setSharing(null)}>{sharing && <SharePost post={sharing} friends={social.overview?.friends ?? []} onClose={() => setSharing(null)} onSent={say} />}</Sheet>
    {me && <Sheet open={composing} onClose={() => setComposing(false)}><PostComposer reel me={me} friends={social.overview?.friends ?? []} isOpen={undefined} choices={[]} onClose={() => setComposing(false)} onPosted={(post) => { setComposing(false); shown.current = [post.id, ...shown.current]; setPosts((current) => [post, ...(current ?? [])]); setIndex(0); track.current?.scrollTo({ top: 0 }); workoutHaptics.done(); say('Tu reel ya se ve.'); }} /></Sheet>}
    {reporting && <ReportSheet open type="post" id={reporting.id} onClose={() => setReporting(null)} onDone={() => { drop(reporting.id); setReporting(null); say('Gracias por avisarnos. Ya no verás esto.'); }} />}{toast}</IonPage>;
}

function Reel({ post, mine, near, active, covered, sound, onMuted, onChange, onMessage, onComments, onShare, onMenu, onPerson }: { post: SocialPost; mine: boolean; near: boolean; active: boolean; covered: boolean; sound: boolean; onMuted(): void; onChange(post: SocialPost): void; onMessage(text: string): void; onComments(): void; onShare(): void; onMenu(): void; onPerson(): void }) {
  const player = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(reducedMotion());
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [open, setOpen] = useState(false);
  const [music, setMusic] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const tap = useRef({ at: 0, timer: 0 });
  const saving = useRef(false);
  const song = trackOf(post.music);
  const on = active && !paused;
  // Con comentarios encima el video sigue; con la hoja de la música, su pista suena sola.
  const status = useSound(song, on && sound && playing && !music, `reel:${post.id}`, onMuted);
  const muted = useRef(onMuted);
  muted.current = onMuted;
  useEffect(() => {
    const element = player.current;
    if (!element) return undefined;
    const run = () => {
      if (!on || document.hidden) { element.pause(); return; }
      element.muted = !sound || Boolean(song);
      void element.play().catch((reason: unknown) => { if (!(reason instanceof DOMException) || reason.name !== 'NotAllowedError') return; element.muted = true; muted.current(); void element.play().catch(() => undefined); });
    };
    run();
    document.addEventListener('visibilitychange', run);
    return () => document.removeEventListener('visibilitychange', run);
  }, [on, sound, song, near]);
  // Al pasar al siguiente, éste vuelve a su inicio y se cuenta como visto.
  useEffect(() => {
    if (!active) return undefined;
    setPaused(reducedMotion());
    const element = player.current;
    let seconds = 0;
    const timer = window.setInterval(() => { if (element && !element.paused) seconds += .5; }, 500);
    return () => { window.clearInterval(timer); if (element) element.currentTime = 0; setOpen(false); if (seconds >= 1 && !mine) void networkApi.reelSeen(post.id, seconds).catch(() => undefined); };
  }, [active, post.id, mine]);
  useEffect(() => () => window.clearTimeout(tap.current.timer), []);

  const act = async (next: SocialPost, action: () => Promise<unknown>) => {
    if (saving.current) return;
    saving.current = true;
    onChange(next);
    try { await action(); } catch (reason) { onChange(post); onMessage(errorText(reason)); } finally { saving.current = false; }
  };
  const like = (liked: boolean) => { if (liked === post.liked) return; if (liked) workoutHaptics.tap(); void act({ ...post, liked, likes: Math.max(0, post.likes + (liked ? 1 : -1)) }, () => networkApi.like(post, liked)); };
  const press = (event: React.MouseEvent) => {
    const now = Date.now();
    window.clearTimeout(tap.current.timer);
    if (now - tap.current.at < 300) { tap.current.at = 0; burst({ x: event.clientX, y: event.clientY }, heart); like(true); return; }
    tap.current = { at: now, timer: window.setTimeout(() => setPaused((value) => !value), 300) };
  };
  const poster = post.photos[0] ? stableUrl(post.photos[0]) : undefined;
  const tall = (post.ratio ?? 1) < .72;
  return <article className={`reel${tall ? ' is-tall' : ''}`} aria-label={t`Reel de ${post.author.name}`}>
    {!tall && poster && near && <img className="reel-back" src={poster} alt="" aria-hidden="true" />}
    {near ? <video ref={player} src={post.video ? stableUrl(post.video) : undefined} poster={poster} loop playsInline preload="auto" onClick={press} onPlaying={() => { setPlaying(true); setWaiting(false); }} onWaiting={() => setWaiting(true)} onPause={() => setPlaying(false)} onTimeUpdate={({ currentTarget: { currentTime, duration } }) => { if (bar.current && duration) bar.current.style.transform = `scaleX(${currentTime / duration})`; }} /> : poster && <img src={poster} alt="" />}
    {active && paused && !covered && <span className="reel-paused" aria-hidden="true"><IonIcon icon={play} /></span>}
    {active && !paused && waiting && <IonSpinner className="reel-wait" />}
    <div className="reel-side">
      <button type="button" className={post.liked ? 'is-liked' : ''} aria-pressed={post.liked} aria-label={post.liked ? 'Quitar me gusta' : 'Me gusta'} onClick={(event) => { if (!post.liked) burst(centerOf(event.currentTarget.firstElementChild ?? event.currentTarget), heart); like(!post.liked); }}><IonIcon icon={post.liked ? heart : heartOutline} />{post.likes > 0 && <span>{short(post.likes)}</span>}</button>
      <button type="button" aria-label="Comentarios" onClick={onComments}><IonIcon icon={chatbubbleOutline} />{post.comments > 0 && <span>{short(post.comments)}</span>}</button>
      <button type="button" aria-label="Mandar por mensaje" onClick={onShare}><IonIcon icon={paperPlaneOutline} /></button>
      <button type="button" aria-pressed={Boolean(post.saved)} aria-label={post.saved ? 'Quitar de guardadas' : 'Guardar publicación'} onClick={() => { workoutHaptics.tap(); void act({ ...post, saved: !post.saved }, () => networkApi.savePost(post.id, !post.saved)); }}><IonIcon icon={post.saved ? bookmark : bookmarkOutline} /></button>
      <button type="button" aria-label="Más opciones" onClick={onMenu}><IonIcon icon={ellipsisHorizontal} /></button></div>
    <div className={`reel-text${open ? ' is-open' : ''}`}>
      <div className="reel-author"><button type="button" className="social-open" onClick={onPerson}><Avatar person={post.author} size={38} /><strong translate="no">{post.author.name}<Verified person={post.author} /></strong></button>
        {!mine && post.following === false && <button type="button" className="reel-follow" onClick={() => { workoutHaptics.tap(); void act({ ...post, following: true }, () => networkApi.follow(post.author.id, true)); }}>Seguir</button>}</div>
      {post.body && <div className="reel-body" role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpen(!open)} onKeyDown={(event) => { if (event.key === 'Enter') setOpen(!open); }}><p translate="no"><Rich text={post.body} /></p></div>}
      {post.music && <MusicName music={post.music} playing={status === 'playing'} className="reel-music" onClick={() => setMusic(true)} />}
      {mine && <small><IonIcon icon={eyeOutline} />{post.views === 1 ? '1 persona lo vio' : t`${short(post.views ?? 0)} personas lo vieron`}</small>}</div>
    <i className="reel-bar" ref={bar} style={{ transform: 'scaleX(0)' } as CSSProperties} />
    <MusicSheet music={music && post.music ? post.music : null} onClose={() => setMusic(false)} /></article>;
}
