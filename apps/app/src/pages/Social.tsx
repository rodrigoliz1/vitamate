import { useEffect, useMemo, useRef, useState } from 'react';
import { IonContent, IonIcon, IonModal, IonPage, IonRefresher, IonRefresherContent, useIonRouter, useIonViewDidEnter, useIonViewDidLeave } from '@ionic/react';
import { cameraOutline, chatbubbleEllipsesOutline, imagesOutline, notificationsOutline, peopleCircleOutline, playCircleOutline, radioOutline, searchOutline, storefrontOutline } from 'ionicons/icons';
import { useLocation } from 'react-router-dom';
import { STORY_MUSIC_SECONDS, POST_MUSIC_SECONDS, t, type PostMusic, type SocialPost, type StoryGroup } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { networkApi } from '../services/network';
import { noticeStatus } from '../services/inbox';
import { listenLive } from '../services/live';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import { useCardChoices } from '../social/cards';
import { useRemote } from '../social/data';
import { EmptyFeed, Feed, joinPosts } from '../social/Feed';
import { LoadError, Skeleton, useToast } from '../social/page';
import { PostComposer } from '../social/PostCard';
import { MomentDoor, useMoments } from '../social/Moments';
import { Retos } from '../social/Retos';
import { errorText, InviteSheet, Sheet } from '../social/Sheets';
import { CreateStudio, type ComposeStart, type CreateMode } from '../media/CreateStudio';
import type { Picked } from '../media/pick';
import { takeHandOff } from '../media/shared';
import { readClip } from '../services/video';
import { useEdgeCamera } from '../social/useEdgeCamera';
import { clipOf } from '../media/MusicPicker';
import { StoryRail, StoryViewer } from '../social/Stories';
import { Avatar, Segments } from '../social/ui';
import { Requests } from '../social/Notices';
import { openStudio } from '../live/engine';
import { LiveCircles, useLiveRooms } from '../live/Rail';
import { Learn } from '../learn/Learn';
import { TAB_AGAIN } from '../services/tabTop';
import type { SocialState } from '../state/useSocial';

const REFRESH_MS = 45_000;

const Social = ({ social, snapshot, onEnableNotifications }: { social: SocialState; snapshot: VitamateSnapshot; onEnableNotifications(): Promise<unknown> }) => {
  const { overview, refresh, counts } = social;
  const router = useIonRouter();
  const location = useLocation();
  const [tab, setTab] = useState<'home' | 'challenges' | 'learn'>('home');
  const [visible, setVisible] = useState(false);
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState('');
  /** La cámara y en qué modo se abrió. */
  const [creating, setCreating] = useState<CreateMode | null>(null);
  const [start, setStart] = useState<ComposeStart | null>(null);
  const [given, setGiven] = useState<Picked>();
  const [watching, setWatching] = useState<number | null>(null);
  const [music, setMusic] = useState<PostMusic | null>(null);
  const [telling, setTelling] = useState<SocialPost | null>(null);
  const [sharing, setSharing] = useState<StoryGroup | null>(null);
  const [lone, setLone] = useState<StoryGroup | null>(null);
  const [target, setTarget] = useState<string>();
  const [say, toast] = useToast();
  const me = overview?.me ?? null;
  const key = me?.id ?? 'none';
  const feed = useRemote(`feed:${key}`, async () => me ? networkApi.posts() : [], joinPosts);
  const stories = useRemote(`stories:${key}`, async () => me ? networkApi.stories() : []);
  const live = useLiveRooms(me?.id, false, visible);
  const reloadLive = live.refresh;
  const own = useRemote(`profile:${key}`, async () => me ? networkApi.profile(me.id) : null);
  const moments = useMoments(me?.id);
  const reloadMoments = moments.refresh;
  const choices = useCardChoices(snapshot);
  const [lookedFor, setLookedFor] = useState('');
  const groups = stories.data ?? [];
  const reloadFeed = feed.refresh;
  const reloadStories = stories.refresh;
  const reloadOwn = own.refresh;

  useIonViewDidEnter(() => { setVisible(true); void refresh(); void reloadFeed(); void reloadStories(); void reloadOwn(); void reloadMoments(); void reloadLive(); });
  useIonViewDidLeave(() => setVisible(false));
  // Tocar «Social» estando hasta arriba trae lo nuevo.
  useEffect(() => {
    if (!visible) return undefined;
    const again = (event: Event) => { if ((event as CustomEvent<string>).detail === 'social') void Promise.all([refresh(), reloadFeed(), reloadStories(), reloadMoments(), reloadLive()]).then(() => say('Ya ves lo más reciente.'), () => undefined); };
    window.addEventListener(TAB_AGAIN, again);
    return () => window.removeEventListener(TAB_AGAIN, again);
  }, [visible, refresh, reloadFeed, reloadStories, reloadMoments, reloadLive, say]);
  useEffect(() => {
    if (location.pathname !== '/social') return;
    const asked = new URLSearchParams(location.search).get('ver');
    if (asked === 'retos') setTab('challenges'); else if (asked === 'aprende') setTab('learn');
  }, [location.pathname, location.search]);
  // Un aviso de historia la abre directamente, si todavía existe.
  const wanted = location.pathname === '/social' ? new URLSearchParams(location.search).get('historia') : null;
  const found = wanted && stories.data ? stories.data.findIndex((group) => group.stories.some(({ id }) => id === wanted)) : -1;
  const looked = useRef('');
  useEffect(() => {
    if (!visible || !wanted || !stories.data) return;
    // La lista guardada puede ser anterior al aviso: antes de decir que no existe, se pide de nuevo.
    if (found < 0 && looked.current !== wanted) { void reloadStories().finally(() => { looked.current = wanted; setLookedFor(wanted); }); return; }
    router.push('/social', 'none', 'replace');
    if (found >= 0) { setTarget(wanted); setWatching(found); return; }
    // Puede ser de alguien que no sigues, como la original de una compartida.
    void networkApi.story(wanted).then(setLone, (reason: Error) => say(errorText(reason)));
  }, [visible, wanted, found, stories.data, router, say, reloadStories, lookedFor]);
  // «Usar esta pista» abre el editor con ella puesta.
  useEffect(() => {
    const asked = new URLSearchParams(location.search);
    const id = location.pathname === '/social' ? asked.get('pista') : null;
    if (!visible || !id) return;
    router.push('/social', 'none', 'replace');
    const story = asked.get('en') !== 'publicacion';
    void networkApi.tracks().then((tracks) => {
      const track = tracks.find((item) => item.id === id);
      if (!track) { say('Esa pista ya no está disponible. Elige otra.'); return; }
      setMusic(clipOf(track, story ? STORY_MUSIC_SECONDS : POST_MUSIC_SECONDS, Number(asked.get('desde')) || 0));
      if (story) setCreating('story'); else setComposing(true);
    }, (reason: Error) => say(errorText(reason)));
  }, [visible, location.pathname, location.search, router, say]);
  // Desde un hashtag se abre el redactor con él ya puesto.
  useEffect(() => {
    const tag = location.pathname === '/social' ? new URLSearchParams(location.search).get('etiqueta') : null;
    if (!visible || !tag) return;
    router.push('/social', 'none', 'replace');
    if (/^[\p{L}\p{N}_]{1,40}$/u.test(tag)) { setDraft(`#${tag} `); setComposing(true); }
  }, [visible, location.pathname, location.search, router]);
  // «Agregar a tu historia» abre el editor con la publicación puesta.
  useEffect(() => {
    const id = location.pathname === '/social' ? new URLSearchParams(location.search).get('contar') : null;
    if (!visible || !id) return;
    router.push('/social', 'none', 'replace');
    void networkApi.post(id).then((post) => { setTelling(post); setCreating('story'); }, (reason: Error) => say(errorText(reason)));
  }, [visible, location.pathname, location.search, router, say]);
  // Compartir en la tuya una historia donde te mencionan.
  useEffect(() => {
    const id = location.pathname === '/social' ? new URLSearchParams(location.search).get('compartir') : null;
    if (!visible || !id) return;
    router.push('/social', 'none', 'replace');
    void networkApi.story(id).then((group) => { setSharing(group); setCreating('story'); }, (reason: Error) => say(errorText(reason)));
  }, [visible, location.pathname, location.search, router, say]);
  useEffect(() => {
    if (!visible) return undefined;
    const timer = window.setInterval(() => { if (!document.hidden) { void refresh(); void reloadStories(); } }, REFRESH_MS);
    const stop = listenLive(({ event }) => { if (event === 'poll') void reloadStories(); });
    return () => { window.clearInterval(timer); stop(); };
  }, [visible, refresh, reloadStories]);

  const waiting = useMemo(() => overview ? overview.cheers.filter(({ read }) => !read).length + overview.challenges.filter(({ status }) => status === 'invited').length : 0, [overview]);
  const openPerson = (id: string) => router.push(`/social/persona/${id}`);
  const search = () => router.push('/social/buscar');
  const edge = useEdgeCamera(visible && !creating, Boolean(me), () => setCreating('story'));
  /** Primero se va la cámara: dos pantallas no la pueden usar a la vez. */
  const after = (next: () => void) => { setCreating(null); window.setTimeout(next, 340); };
  // Desde otra pantalla se puede pedir la cámara en un modo, o llegar con algo ya elegido.
  useEffect(() => {
    const asked = location.pathname === '/social' ? new URLSearchParams(location.search).get('crear') : null;
    if (!visible || !me || !asked) return;
    router.push('/social', 'none', 'replace');
    if (!['post', 'story', 'collage', 'reel'].includes(asked)) return;
    const items = new URLSearchParams(location.search).has('compartido') ? takeHandOff() : [];
    if (!items.length || asked === 'story') { setGiven(items[0]); setCreating(asked as CreateMode); return; }
    const photos = items.filter(({ kind }) => kind === 'photo').slice(0, 4);
    const compose = (next: ComposeStart) => { setStart(next); setComposing(true); };
    if (photos.length) compose({ reel: false, sources: photos.map(({ url }) => url) });
    else void readClip(items[0]).then((clip) => compose({ reel: asked === 'reel', clip }), (reason: Error) => say(errorText(reason)));
  }, [visible, me, location.pathname, location.search, router, say]);

  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void Promise.all([refresh(), reloadFeed(), reloadStories(), reloadMoments(), reloadLive()]).finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell social-page">
      <header className="social-top"><h1>Social</h1>{me && <>
        <button type="button" aria-label="Buscar" onClick={search}><IonIcon icon={searchOutline} /></button>
        <button type="button" aria-label="VITASHOP, la tienda" onClick={() => router.push('/social/tienda')}><IonIcon icon={storefrontOutline} /></button>
        <button type="button" aria-label={counts.notices ? t`Avisos: ${counts.notices}` : 'Avisos'} onClick={() => router.push('/social/avisos')}><IonIcon icon={notificationsOutline} />{counts.notices > 0 && <b key={counts.notices}>{counts.notices > 9 ? '9+' : counts.notices}</b>}</button>
        <button type="button" aria-label={counts.chats ? t`Mensajes: ${counts.chats}` : 'Mensajes'} onClick={() => router.push('/social/mensajes')}><IonIcon icon={chatbubbleEllipsesOutline} />{counts.chats > 0 && <b key={counts.chats}>{counts.chats > 9 ? '9+' : counts.chats}</b>}</button>
        <button type="button" className="social-top-me" aria-label="Mi perfil" onClick={() => openPerson(me.id)}><Avatar person={me} size={34} /></button></>}</header>

      <Segments<'home' | 'challenges' | 'learn'> label="Sección" value={tab} onChange={setTab} options={[{ value: 'home', label: 'Novedades', count: overview?.incoming.length }, { value: 'challenges', label: 'Retos', count: waiting }, { value: 'learn', label: 'Aprende' }]} />
        <div className="tab-panel" key={tab}>
          {tab === 'learn' ? <Learn lessons={snapshot.lessons} /> : !me ? social.error && !social.loading ? <LoadError text={social.error} onRetry={() => void refresh()} /> : <Skeleton tall /> : tab === 'home' ? <>
            <StoryRail live={<LiveCircles rooms={live.data ?? []} say={say} />} me={me} groups={groups} onOpen={setWatching} onCreate={() => setCreating('story')} />
            <MomentDoor data={moments.data} onOpen={() => router.push('/social/momentos')} />
            <nav className="social-doors" aria-label="Descubrir"><button type="button" onClick={() => router.push('/social/reels')}><IonIcon icon={playCircleOutline} /><span><strong>Reels</strong><small>Videos cortos</small></span></button><button type="button" onClick={() => router.push('/social/conocer')}><IonIcon icon={peopleCircleOutline} /><span><strong>Conocer gente</strong><small>Con tus gustos</small></span></button><button type="button" onClick={() => void openStudio(say)}><IonIcon icon={radioOutline} /><span><strong>En vivo</strong><small>Transmite ahora</small></span></button></nav>
            <NoticePermission onEnable={onEnableNotifications} onMessage={say} />
            {overview && <Requests social={social} onMessage={say} />}
            <button type="button" className="compose-row" onClick={() => setComposing(true)}><Avatar person={me} /><span>¿Qué quieres compartir?</span><IonIcon icon={imagesOutline} /></button>
            <Feed ads posts={feed.data} error={feed.error} author={null} myId={me.id} friends={overview?.friends ?? []} onUpdate={feed.update} onRetry={() => void reloadFeed()} onMessage={say}
              empty={<EmptyFeed title="Todavía no hay publicaciones" text="Comparte cómo te fue hoy o busca a quien ya entrena contigo." action="Buscar personas" onAction={search} />} />
          </> : <Retos social={social} onOpen={openPerson} onAdd={search} onMessage={say} />}
        </div>
    </main>
  </IonContent>

  {me && <>
    <Sheet open={composing} onClose={() => { setComposing(false); setMusic(null); setDraft(''); setStart(null); }}><PostComposer reel={start?.reel} start={start} initialBody={draft} initialMusic={music} me={me} friends={overview?.friends ?? []} isOpen={own.data?.isOpen} choices={choices} onClose={() => setComposing(false)} onKept={() => { setComposing(false); say('Guardamos tu borrador por 7 días.'); }} onPosted={(post) => { feed.update((posts) => [post, ...posts]); setComposing(false); workoutHaptics.done(); say(post.video && start?.reel ? 'Tu reel ya se ve.' : 'Publicado.'); }} /></Sheet>
    <IonModal className="full-modal" isOpen={creating !== null} enterAnimation={edge.enter} leaveAnimation={edge.leave} onDidDismiss={() => { setCreating(null); setTelling(null); setSharing(null); setGiven(undefined); if (!composing) setMusic(null); }}>{creating && <CreateStudio owner={me.id} mode={creating} music={music} given={given} post={telling} shared={sharing} choices={choices} onClose={() => setCreating(null)}
      onStory={() => { setCreating(null); void reloadStories(); say('Tu historia ya se ve.'); }} onKept={() => { setCreating(null); say('Guardamos tu borrador por 7 días.'); }} onCompose={(next) => after(() => { setStart(next); setComposing(true); })} onLive={() => after(() => void openStudio(say))} onMoment={() => after(() => router.push('/social/momentos'))} />}</IonModal>
    <IonModal className="full-modal" isOpen={watching !== null && Boolean(groups[watching])} onDidDismiss={() => { setWatching(null); setTarget(undefined); void reloadStories(); }}>{watching !== null && groups[watching] && <StoryViewer groups={groups} start={watching} storyId={target} myId={me.id} onClose={() => setWatching(null)} onChanged={() => void reloadStories()} />}</IonModal>
    <IonModal className="full-modal" isOpen={Boolean(lone)} onDidDismiss={() => setLone(null)}>{lone && <StoryViewer groups={[lone]} start={0} myId={me.id} onClose={() => setLone(null)} onChanged={() => void reloadStories()} />}</IonModal>
    <IonModal isOpen={visible && Boolean(social.invite)} onDidDismiss={social.dismissInvite}>{social.invite && <InviteSheet invite={social.invite} onClose={social.dismissInvite} onCancel={async () => {
      const person = overview?.outgoing.find(({ username }) => username === social.invite?.username);
      if (person) await social.run(() => socialApi.removeFriend(person.id));
      social.dismissInvite();
      say('Cancelamos la solicitud.');
    }} />}</IonModal>
  </>}
  <div ref={edge.peek} className={`camera-peek${edge.settling ? ' is-settling' : ''}`} aria-hidden="true"><IonIcon icon={cameraOutline} /></div>
  {toast}</IonPage>;
};

/** Sin permiso, los mensajes y retos sólo se verían al entrar. */
function NoticePermission({ onEnable, onMessage }: { onEnable(): Promise<unknown>; onMessage(text: string): void }) {
  const [state, setState] = useState<{ allowed: boolean; background: boolean } | null>(null);
  const check = () => void noticeStatus().then(setState).catch(() => undefined);
  useEffect(() => { check(); window.addEventListener('vitamate:native-resume', check); return () => window.removeEventListener('vitamate:native-resume', check); }, []);
  if (!state || (state.allowed && state.background)) return null;
  return <div className="notice-permission"><IonIcon icon={notificationsOutline} /><span><strong>{state.allowed ? 'Activa la actualización en segundo plano' : 'Entérate al momento'}</strong><small>{state.allowed ? 'En Configuración, General, Actualización en segundo plano. Así te avisamos con la app cerrada.' : 'Mensajes, solicitudes y retos llegan como notificación.'}</small></span>
    {!state.allowed && <button type="button" className="pill-button is-primary" onClick={() => void onEnable().then(check, (reason) => onMessage(errorText(reason)))}>Activar</button>}</div>;
}

export default Social;
