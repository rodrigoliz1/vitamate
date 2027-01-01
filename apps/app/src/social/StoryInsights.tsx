import { errorText } from '../services/errorText';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { chatbubbleOutline, closeOutline, downloadOutline, eyeOutline, heart, heartOutline, trashOutline } from 'ionicons/icons';
import { t, type SocialStory, type StoryViewerPerson } from '@vitamate/domain';
import { createTrail } from '../media/spring';
import { networkApi } from '../services/network';
import { stableUrl } from './data';
import { Avatar, Verified } from './ui';

/** Quién vio tu historia. Sube con el dedo desde la historia y baja igual; su lugar lo pinta la historia. */
export function StoryInsights({ stories, index, open, active, panel, saving, onIndex, onClose, onDrag, onRelease, onSave, onDelete, onLeave }: { stories: SocialStory[]; index: number; open: boolean; /** Abierta o subiendo con el dedo. */ active: boolean; panel: RefObject<HTMLElement>; saving: boolean; onIndex(index: number): void; onClose(): void; /** Cuánto se ha bajado, en pixeles. */ onDrag(by: number): void; onRelease(speed: number): void; onSave(): void; onDelete(): void; onLeave(): void }) {
  const router = useIonRouter();
  const [people, setPeople] = useState<Record<string, StoryViewerPerson[]>>({});
  const [failed, setFailed] = useState('');
  const [tab, setTab] = useState<'seen' | 'liked'>('seen');
  const [turn, setTurn] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const drag = useRef({ onDrag, onRelease });
  drag.current = { onDrag, onRelease };
  const settle = useRef(0);
  const story = stories[index];
  useEffect(() => {
    if (!active || !story) return undefined;
    let live = true;
    setFailed('');
    void networkApi.storyViewers(story.id).then((next) => { if (live) setPeople((known) => ({ ...known, [story.id]: next })); }, (reason: Error) => { if (live) setFailed(errorText(reason)); });
    return () => { live = false; };
  }, [active, story, turn]);
  useEffect(() => { if (!open) setTab('seen'); }, [open]);
  // La miniatura elegida queda al centro.
  useLayoutEffect(() => {
    const track = strip.current;
    const item = track?.children[index] as HTMLElement | undefined;
    if (track && item && active) track.scrollTo({ left: item.offsetLeft - (track.clientWidth - item.clientWidth) / 2, behavior: open ? 'smooth' : 'auto' });
  }, [index, active, open]);
  const scrolled = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const track = strip.current;
      if (!track || !open) return;
      const middle = track.scrollLeft + track.clientWidth / 2;
      const distances = [...track.children].map((item) => Math.abs((item as HTMLElement).offsetLeft + item.clientWidth / 2 - middle));
      const next = distances.indexOf(Math.min(...distances));
      if (next !== index) onIndex(next);
    }, 110);
  };
  // Se baja con el dedo desde cualquier parte, si la lista está hasta arriba.
  useEffect(() => {
    const element = panel.current;
    if (!element || !open) return undefined;
    let held: { x: number; y: number; on: boolean; trail: ReturnType<typeof createTrail> } | null = null;
    const down = (event: TouchEvent) => {
      const [touch] = event.touches;
      const reading = list.current?.contains(event.target as Node) && list.current.scrollTop > 0;
      if (event.touches.length > 1 && held?.on) return;
      held = event.touches.length > 1 || reading ? null : { x: touch.clientX, y: touch.clientY, on: false, trail: createTrail() };
    };
    const move = (event: TouchEvent) => {
      if (!held) return;
      const [touch] = event.touches;
      const by = touch.clientY - held.y;
      if (!held.on) {
        if (Math.max(Math.abs(by), Math.abs(touch.clientX - held.x)) < 4) return;
        if (by <= Math.abs(touch.clientX - held.x)) { held = null; return; }
        held.on = true;
        held.y = touch.clientY;
      }
      if (event.cancelable) event.preventDefault();
      held.trail.add(touch.clientX, touch.clientY);
      drag.current.onDrag(Math.max(0, touch.clientY - held.y));
    };
    const up = (event: TouchEvent) => { const last = held; held = null; if (last?.on) drag.current.onRelease(event.type === 'touchcancel' ? 0 : last.trail.speed().vy); };
    element.addEventListener('touchstart', down, { passive: true });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', up);
    element.addEventListener('touchcancel', up);
    return () => { element.removeEventListener('touchstart', down); element.removeEventListener('touchmove', move); element.removeEventListener('touchend', up); element.removeEventListener('touchcancel', up); };
  }, [open, panel]);
  const known = story ? people[story.id] : undefined;
  const liked = known?.filter((person) => person.liked) ?? [];
  const shown = tab === 'liked' ? liked : [...liked, ...(known?.filter((person) => !person.liked) ?? [])];
  const go = (path: string) => { onLeave(); window.setTimeout(() => router.push(path), 260); };
  const views = known?.length ?? story?.views ?? 0;
  return <section className="story-insights" ref={panel} aria-label="Quién la vio" aria-hidden={!open}>
    <header><span aria-hidden="true" /><button type="button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></header>
    <div className="insight-strip" ref={strip} onScroll={scrolled}>{stories.map((item, place) => <button type="button" key={item.id} className={`tone-${item.tone}${place === index ? ' is-on' : ''}`} aria-label={t`Historia ${place + 1} de ${stories.length}`} aria-pressed={place === index} onClick={() => place === index ? onClose() : onIndex(place)}>{item.photo ? <img src={stableUrl(item.photo)} alt="" draggable={false} /> : <span translate="no">{item.body}</span>}<small><IonIcon icon={eyeOutline} />{people[item.id]?.length ?? item.views ?? 0}</small></button>)}</div>
    <div className="insight-panel"><i className="insight-notch" aria-hidden="true" />
      <div className="insight-bar"><div role="tablist" aria-label="Quién la vio"><button type="button" role="tab" aria-selected={tab === 'seen'} onClick={() => setTab('seen')}><IonIcon icon={eyeOutline} /><span>{views}</span><span className="sr-only">Vistas</span></button><button type="button" role="tab" aria-selected={tab === 'liked'} onClick={() => setTab('liked')}><IonIcon icon={tab === 'liked' ? heart : heartOutline} /><span>{liked.length}</span><span className="sr-only">Me gusta</span></button></div>
        <button type="button" aria-label="Guardar en Fotos" disabled={saving} onClick={onSave}>{saving ? <IonSpinner /> : <IonIcon icon={downloadOutline} />}</button><button type="button" aria-label="Eliminar historia" onClick={onDelete}><IonIcon icon={trashOutline} /></button></div>
      <div className="insight-list" ref={list}>{!known ? failed ? <div className="insight-empty"><p>{failed}</p><button type="button" className="pill-button" onClick={() => setTurn(turn + 1)}>Reintentar</button></div> : <IonSpinner />
        : shown.length ? <><h2>{tab === 'liked' ? 'Le gustó a' : 'Quién la vio'}</h2>{shown.map((person) => <div className="insight-row" key={person.id}><button type="button" className="social-open" onClick={() => go(`/social/persona/${person.id}`)}><span className="insight-face"><Avatar person={person} size={48} />{person.liked && <i><IonIcon icon={heart} aria-label="Le gustó" /></i>}</span><span><strong translate="no">{person.name}<Verified person={person} /></strong><small translate="no">{person.answers?.length ? person.answers.join(' · ') : `@${person.username}`}</small></span></button><button type="button" className="insight-chat" aria-label={t`Escribirle a ${person.name}`} onClick={() => go(`/social/mensajes/${person.id}`)}><IonIcon icon={chatbubbleOutline} /></button></div>)}</>
        : <div className="insight-empty"><IonIcon icon={tab === 'liked' ? heartOutline : eyeOutline} /><strong>{tab === 'liked' ? 'Todavía no tiene me gusta' : 'Todavía nadie la ha visto'}</strong></div>}
        <p className="insight-note">Sólo tú puedes ver esta lista.</p></div></div>
  </section>;
}
