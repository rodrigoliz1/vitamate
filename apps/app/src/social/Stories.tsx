import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { addOutline, cameraOutline, closeOutline, eyeOutline, flagOutline, heart, heartOutline, imagesOutline, send, textOutline, trashOutline } from 'ionicons/icons';
import { t, type SocialAudience, type SocialPerson, type StoryGroup } from '@vitamate/domain';
import { reducedMotion } from '../components/Celebration';
import { networkApi } from '../services/network';
import { setNativeTheme } from '../services/nativePlatform';
import { workoutHaptics } from '../services/workoutActivity';
import { pickPhoto, stableUrl, uploadPhoto } from './data';
import { ago, ReportSheet } from './PostCard';
import { Avatar, burst, centerOf, Segments, useSubmit } from './ui';

export function StoryRail({ me, groups, onOpen, onCreate }: { me: SocialPerson; groups: StoryGroup[]; onOpen(index: number): void; onCreate(): void }) {
  const mine = groups.findIndex(({ person }) => person.id === me.id);
  return <div className="story-rail" aria-label="Historias">
    <span className="story-item"><button type="button" aria-label={mine < 0 ? 'Crear una historia' : 'Ver tu historia'} onClick={() => mine < 0 ? onCreate() : onOpen(mine)}><Avatar person={me} size={62} ring={mine < 0 ? undefined : 'seen'} /><small>Tu historia</small></button>
      <button type="button" className="story-add" aria-label="Agregar a tu historia" onClick={onCreate}><IonIcon icon={addOutline} /></button></span>
    {groups.map((group, index) => group.person.id === me.id ? null : <span className="story-item" key={group.person.id}><button type="button" aria-label={t`Historia de ${group.person.name}`} onClick={() => onOpen(index)}><Avatar person={group.person} size={62} ring={group.seen ? 'seen' : 'new'} /><small translate="no">{group.person.name}</small></button></span>)}
  </div>;
}

const STORY_MS = 6_000;
export function StoryViewer({ groups: current, start, myId, onClose, onChanged }: { groups: StoryGroup[]; start: number; myId: string; onClose(): void; onChanged(): void }) {
  // El inicio se actualiza por detrás; lo que se está viendo no debe cambiar de lugar.
  const [groups] = useState(current);
  const first = (index: number) => { const position = groups[index]?.stories.findIndex(({ seen }) => !seen) ?? 0; return groups[index]?.person.id === myId ? 0 : Math.max(0, position); };
  const [place, setPlace] = useState(() => ({ group: start, story: first(start) }));
  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState('');
  const [viewers, setViewers] = useState<Array<SocialPerson & { liked: boolean }> | null>(null);
  const [reporting, setReporting] = useState(false);
  const press = useRef({ at: 0, x: 0, y: 0 });
  const surface = useRef<HTMLDivElement>(null);
  const { busy, submit } = useSubmit();
  const group = groups[place.group];
  const story = group?.stories[place.story];
  const mine = group?.person.id === myId;
  const paused = held || typing || Boolean(viewers) || reporting || busy || Boolean(story?.photo && loaded !== story.id);
  const isLiked = story ? liked[story.id] ?? story.liked : false;

  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  useEffect(() => { if (story && !mine && !story.seen) void networkApi.seeStory(story.id).catch(() => undefined); }, [story, mine]);
  if (!group || !story) return null;

  const move = (step: 1 | -1) => {
    setNote('');
    const next = place.story + step;
    if (group.stories[next]) return setPlace({ ...place, story: next });
    const other = place.group + step;
    if (!groups[other]) return step === 1 ? onClose() : setPlace({ ...place, story: 0 });
    return setPlace({ group: other, story: step === 1 ? first(other) : 0 });
  };
  const down = (event: PointerEvent) => { press.current = { at: Date.now(), x: event.clientX, y: event.clientY }; setHeld(true); event.currentTarget.setPointerCapture(event.pointerId); };
  const drag = (event: PointerEvent) => {
    const y = event.clientY - press.current.y;
    if (held && surface.current) surface.current.style.transform = y > 0 ? `translateY(${y}px) scale(${1 - Math.min(.12, y / 3_000)})` : '';
  };
  const up = (event: PointerEvent) => {
    if (!held) return;
    setHeld(false);
    const dx = event.clientX - press.current.x;
    const dy = event.clientY - press.current.y;
    const quick = Date.now() - press.current.at < 260;
    if (dy > 110 || (quick && dy > 50)) return onClose();
    if (surface.current) { surface.current.style.transition = 'transform 220ms cubic-bezier(.23,1,.32,1)'; surface.current.style.transform = ''; window.setTimeout(() => { if (surface.current) surface.current.style.transition = ''; }, 230); }
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return move(dx < 0 ? 1 : -1);
    if (quick && Math.hypot(dx, dy) < 12) move(event.clientX < window.innerWidth * .32 ? -1 : 1);
    return undefined;
  };
  const like = (event: React.MouseEvent) => {
    const next = !isLiked;
    setLiked((current) => ({ ...current, [story.id]: next }));
    if (next) { burst(centerOf(event.currentTarget), heart); workoutHaptics.tap(); }
    void networkApi.seeStory(story.id, next, group.person.id).catch(() => setLiked((current) => ({ ...current, [story.id]: !next })));
  };
  const reply = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (body) void submit(async () => {
      try { await networkApi.sendMessage(group.person.id, { id: crypto.randomUUID(), body, photo: null, replyTo: null, ref: { type: 'story', id: story.id } }); setText(''); setNote('Mensaje enviado'); }
      catch (reason) { setNote(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.'); }
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
  };
  return <div className="story-viewer" ref={surface}>
    <div className={`story-stage tone-${story.tone}${story.photo ? ' has-photo' : ''}`} key={story.id} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={() => setHeld(false)}>
      {story.photo && <><img className="story-blur" src={stableUrl(story.photo)} alt="" aria-hidden="true" /><img src={stableUrl(story.photo)} alt="Historia" draggable={false} onLoad={() => setLoaded(story.id)} onError={() => setLoaded(story.id)} />{loaded !== story.id && <IonSpinner />}</>}
      {story.body && <p translate="no">{story.body}</p>}
    </div>
    <header><div className={`story-bars${paused ? ' is-paused' : ''}`}>{group.stories.map((item, index) => <span key={item.id}><i className={index < place.story ? 'is-done' : index === place.story ? 'is-running' : ''} style={{ animationDuration: `${reducedMotion() ? STORY_MS * 2 : STORY_MS}ms` }} onAnimationEnd={() => move(1)} /></span>)}</div>
      <div><Avatar person={group.person} size={34} /><strong translate="no">{group.person.name}</strong><small>{ago(story.createdAt)}</small>
        {mine ? <button type="button" aria-label="Eliminar historia" disabled={busy} onClick={() => void submit(async () => { await networkApi.deleteStory(story.id); onChanged(); onClose(); })}><IonIcon icon={trashOutline} /></button> : <button type="button" aria-label="Reportar historia" onClick={() => setReporting(true)}><IonIcon icon={flagOutline} /></button>}
        <button type="button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></div></header>
    {note && <p className="story-note" role="status">{note}</p>}
    <footer>{mine ? <button type="button" className="story-views" onClick={() => void networkApi.storyViewers(story.id).then(setViewers).catch(() => setNote('No pudimos cargar esto. Inténtalo de nuevo.'))}><IonIcon icon={eyeOutline} />{story.views === 1 ? '1 persona la vio' : t`${story.views ?? 0} personas la vieron`}</button>
      : <form onSubmit={reply}><input value={text} maxLength={500} aria-label="Responder a la historia" placeholder="Responder…" enterKeyHint="send" onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(event) => setText(event.target.value)} />{text.trim() ? <button type="submit" aria-label="Enviar" onPointerDown={(event) => event.preventDefault()}><IonIcon icon={send} /></button> : <button type="button" className={isLiked ? 'is-liked' : ''} aria-label="Me gusta" aria-pressed={isLiked} onClick={like}><IonIcon icon={isLiked ? heart : heartOutline} /></button>}</form>}</footer>
    <IonModal isOpen={Boolean(viewers)} onDidDismiss={() => setViewers(null)} initialBreakpoint={.5} breakpoints={[0, .5, .9]}>{viewers && <div className="modal-card social-form"><header><div><h2>Quién la vio</h2></div></header>{viewers.length ? <div className="settings-group">{viewers.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><span><strong translate="no">{person.name}</strong></span>{person.liked && <IonIcon className="viewer-like" icon={heart} aria-label="Le gustó" />}</div>)}</div> : <p>Todavía nadie. Dura 24 horas.</p>}</div>}</IonModal>
    <ReportSheet open={reporting} type="story" id={story.id} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onChanged(); onClose(); }} />
  </div>;
}

export function StoryComposer({ onDone, onClose }: { onDone(): void; onClose(): void }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [body, setBody] = useState('');
  const [tone, setTone] = useState(0);
  const [audience, setAudience] = useState<SocialAudience>('followers');
  const { busy, error, setError, submit } = useSubmit();
  const pick = async (source: 'camera' | 'photos') => { try { const next = await pickPhoto(source); if (next) setPhoto(next); } catch (reason) { setError(reason instanceof Error ? reason.message : 'No pudimos abrir la fotografía seleccionada.'); } };
  const editing = Boolean(photo) || writing;
  useEffect(() => { setNativeTheme('dark'); return () => setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); }, []);
  return <div className="story-viewer story-composer">
    <div className={`story-stage tone-${tone}${photo ? ' has-photo' : ''}`}>
      {photo && <><img className="story-blur" src={photo} alt="" aria-hidden="true" /><img src={photo} alt="Foto de tu historia" /></>}
      {editing ? <textarea aria-label="Texto de la historia" placeholder={photo ? 'Agrega un texto' : 'Escribe algo'} maxLength={200} rows={photo ? 2 : 5} value={body} autoFocus={!photo} onChange={(event) => { setBody(event.target.value); setError(''); }} />
        : <div className="story-start"><h2>Tu historia</h2><p>Dura 24 horas y luego desaparece.</p><button type="button" onClick={() => void pick('camera')}><IonIcon icon={cameraOutline} />Tomar foto</button><button type="button" onClick={() => void pick('photos')}><IonIcon icon={imagesOutline} />Elegir foto</button><button type="button" onClick={() => setWriting(true)}><IonIcon icon={textOutline} />Escribir</button></div>}
    </div>
    <header><div><button type="button" aria-label="Cerrar" onClick={() => { if (!editing) return onClose(); setPhoto(null); setWriting(false); return setBody(''); }}><IonIcon icon={closeOutline} /></button></div></header>
    {error && <p className="story-note" role="alert">{error}</p>}
    {editing && <footer>{!photo && <div className="story-tones" role="group" aria-label="Fondo">{[0, 1, 2, 3, 4, 5].map((item) => <button type="button" key={item} className={`tone-${item}${item === tone ? ' is-on' : ''}`} aria-label={t`Fondo ${item + 1}`} aria-pressed={item === tone} onClick={() => setTone(item)} />)}</div>}
      <div className="story-send"><Segments<SocialAudience> label="¿Quién la ve?" value={audience} onChange={setAudience} options={[{ value: 'followers', label: 'Seguidores' }, { value: 'friends', label: 'Amigos' }]} />
        <button type="button" className="pill-button is-primary" disabled={busy || (!photo && !body.trim())} onClick={() => void submit(async () => { await networkApi.createStory({ photo: photo ? await uploadPhoto(photo) : null, body: body.trim(), tone, audience }); workoutHaptics.done(); onDone(); })}>{busy ? <IonSpinner /> : 'Compartir'}</button></div></footer>}
  </div>;
}
