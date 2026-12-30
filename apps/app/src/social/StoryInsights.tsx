import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { IonIcon, IonSpinner, useIonRouter } from '@ionic/react';
import { chatbubbleOutline, closeOutline, downloadOutline, eyeOutline, heart, heartOutline, trashOutline } from 'ionicons/icons';
import { t, type SocialStory, type StoryViewerPerson } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { stableUrl } from './data';
import { Avatar, Verified } from './ui';

/** Quién vio tu historia. Sube con el dedo desde la historia y baja igual. */
export function StoryInsights({ stories, index, open, lift, saving, onIndex, onClose, onSave, onDelete, onLeave }: { stories: SocialStory[]; index: number; open: boolean; /** Cuánto se ha jalado hacia arriba, en pixeles. */ lift: number; saving: boolean; onIndex(index: number): void; onClose(): void; onSave(): void; onDelete(): void; onLeave(): void }) {
  const router = useIonRouter();
  const [people, setPeople] = useState<Record<string, StoryViewerPerson[]>>({});
  const [failed, setFailed] = useState('');
  const [tab, setTab] = useState<'seen' | 'liked'>('seen');
  const [turn, setTurn] = useState(0);
  const [drop, setDrop] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const grab = useRef<{ y: number; at: number; on: boolean } | null>(null);
  const settle = useRef(0);
  const story = stories[index];
  const active = open || lift > 0;
  useEffect(() => {
    if (!active || !story) return undefined;
    let live = true;
    setFailed('');
    void networkApi.storyViewers(story.id).then((next) => { if (live) setPeople((known) => ({ ...known, [story.id]: next })); }, (reason: Error) => { if (live) setFailed(reason.message); });
    return () => { live = false; };
  }, [active, story, turn]);
  useEffect(() => { if (!open) { setDrop(0); setTab('seen'); } }, [open]);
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
  const down = (event: PointerEvent) => { if (event.pointerType === 'mouse' || (list.current?.contains(event.target as Node) && list.current.scrollTop > 0)) return; grab.current = { y: event.clientY, at: Date.now(), on: false }; };
  const move = (event: PointerEvent) => {
    const held = grab.current;
    if (!held) return;
    const by = event.clientY - held.y;
    if (!held.on && by > 10) { held.on = true; held.y = event.clientY; event.currentTarget.setPointerCapture(event.pointerId); }
    if (!held.on && by < -10) { grab.current = null; return; }
    if (held.on) setDrop(Math.max(0, event.clientY - held.y));
  };
  const up = (event: PointerEvent) => {
    const held = grab.current;
    grab.current = null;
    if (!held?.on) return;
    const by = event.clientY - held.y;
    if (by > 130 || by / Math.max(1, Date.now() - held.at) > .5) onClose(); else setDrop(0);
  };
  const known = story ? people[story.id] : undefined;
  const liked = known?.filter((person) => person.liked) ?? [];
  const shown = tab === 'liked' ? liked : [...liked, ...(known?.filter((person) => !person.liked) ?? [])];
  const go = (path: string) => { onLeave(); window.setTimeout(() => router.push(path), 260); };
  const views = known?.length ?? story?.views ?? 0;
  return <section className={`story-insights${open ? ' is-open' : ''}${lift || drop ? ' is-held' : ''}`} aria-label="Quién la vio" aria-hidden={!open} style={{ '--shift': open ? `${drop}px` : `calc(100% - ${lift}px)` } as CSSProperties} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = null; setDrop(0); }}>
    <header><span aria-hidden="true" /><button type="button" aria-label="Cerrar" onClick={onClose}><IonIcon icon={closeOutline} /></button></header>
    <div className="insight-strip" ref={strip} onScroll={scrolled}>{stories.map((item, place) => <button type="button" key={item.id} className={`tone-${item.tone}${place === index ? ' is-on' : ''}`} aria-label={t`Historia ${place + 1} de ${stories.length}`} aria-pressed={place === index} onClick={() => place === index ? onClose() : onIndex(place)}>{item.photo ? <img src={stableUrl(item.photo)} alt="" draggable={false} /> : <span translate="no">{item.body}</span>}<small><IonIcon icon={eyeOutline} />{people[item.id]?.length ?? item.views ?? 0}</small></button>)}</div>
    <div className="insight-panel"><i className="insight-notch" aria-hidden="true" />
      <div className="insight-bar"><div role="tablist" aria-label="Quién la vio"><button type="button" role="tab" aria-selected={tab === 'seen'} onClick={() => setTab('seen')}><IonIcon icon={eyeOutline} /><span>{views}</span><span className="sr-only">Vistas</span></button><button type="button" role="tab" aria-selected={tab === 'liked'} onClick={() => setTab('liked')}><IonIcon icon={tab === 'liked' ? heart : heartOutline} /><span>{liked.length}</span><span className="sr-only">Me gusta</span></button></div>
        <button type="button" aria-label="Guardar en Fotos" disabled={saving} onClick={onSave}>{saving ? <IonSpinner /> : <IonIcon icon={downloadOutline} />}</button><button type="button" aria-label="Eliminar historia" onClick={onDelete}><IonIcon icon={trashOutline} /></button></div>
      <div className="insight-list" ref={list}>{!known ? failed ? <div className="insight-empty"><p>{failed}</p><button type="button" className="pill-button" onClick={() => setTurn(turn + 1)}>Reintentar</button></div> : <IonSpinner />
        : shown.length ? <><h2>{tab === 'liked' ? 'Le gustó a' : 'Quién la vio'}</h2>{shown.map((person) => <div className="insight-row" key={person.id}><button type="button" className="social-open" onClick={() => go(`/social/persona/${person.id}`)}><span className="insight-face"><Avatar person={person} size={48} />{person.liked && <i><IonIcon icon={heart} aria-label="Le gustó" /></i>}</span><span><strong translate="no">{person.name}<Verified person={person} /></strong><small translate="no">{person.answers?.length ? person.answers.join(' · ') : `@${person.username}`}</small></span></button><button type="button" className="insight-chat" aria-label={t`Escribirle a ${person.name}`} onClick={() => go(`/social/mensajes/${person.id}`)}><IonIcon icon={chatbubbleOutline} /></button></div>)}</>
        : <div className="insight-empty"><IonIcon icon={tab === 'liked' ? heartOutline : eyeOutline} /><strong>{tab === 'liked' ? 'Todavía no tiene me gusta' : 'Todavía nadie la ha visto'}</strong></div>}
        <p className="insight-note">Esta lista está disponible mientras dura tu historia: 24 horas.</p></div></div>
  </section>;
}
