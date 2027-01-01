import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { IonIcon, IonModal, IonSpinner, useIonRouter } from '@ionic/react';
import { closeCircle, closeOutline, eyeOffOutline, eyeOutline, personCircle, searchOutline } from 'ionicons/icons';
import { t, TAG_LIMIT, type PhotoTag, type SocialPerson, type SocialStory, type StoryMention } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { errorText } from '../services/errorText';
import { workoutHaptics } from '../services/workoutActivity';
import { stableUrl } from './data';
import { Avatar, Name, SheetFrame, useSubmit } from './ui';

/** Personas que se pueden mencionar, mientras se escribe. La gente cercana sale sin escribir nada. */
export function useMentionable(text: string | undefined, tag = false): { people: SocialPerson[] | null; error: string } {
  const [found, setFound] = useState<{ people: SocialPerson[] | null; error: string }>({ people: null, error: '' });
  useEffect(() => {
    if (text === undefined) return undefined;
    let live = true;
    const timer = window.setTimeout(() => void networkApi.mentionable(text, tag).then((people) => { if (live) setFound({ people, error: '' }); }, (reason) => { if (live) setFound((current) => ({ ...current, error: errorText(reason) })); }), text ? 220 : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [text, tag]);
  return found;
}

/** Buscar a quién etiquetar o mencionar. Sólo salen personas que lo permiten. */
export function PeoplePicker({ skip, focus, onPick }: { /** Quienes ya están. */ skip: string[]; focus?: boolean; onPick(person: SocialPerson): void }) {
  const [text, setText] = useState('');
  const { people, error } = useMentionable(text.trim(), true);
  const shown = people?.filter(({ id }) => !skip.includes(id));
  return <div className="people-picker"><label className="people-search"><IonIcon icon={searchOutline} aria-hidden="true" /><input type="search" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} autoFocus={focus} placeholder="Buscar personas" aria-label="Buscar personas" value={text} maxLength={60} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} /></label>
    {error ? <p className="form-error" role="alert">{error}</p> : !shown ? <div className="request-loading"><IonSpinner aria-label="Cargando" /></div> : shown.length ? <div className="settings-group">{shown.map((person) => <button type="button" className="settings-row social-row" key={person.id} onClick={() => { workoutHaptics.tap(); onPick(person); }}><Avatar person={person} /><Name person={person} /></button>)}</div>
      : <p className="social-note">{text.trim() ? 'Nadie con ese nombre permite que lo etiquetes.' : 'Aquí salen tus amigos y quienes te siguen. También puedes buscar por nombre.'}</p>}</div>;
}

const edge = (value: number) => Math.min(.98, Math.max(.02, value));
/** El globo apunta a su lugar sin salirse de la foto. */
const spot = ({ x, y }: { x: number; y: number }): CSSProperties => ({ left: `${x * 100}%`, top: `${y * 100}%`, '--at': `${x * 100}%` } as CSSProperties);

/** Nombres sobre la foto que se está viendo. */
export function PhotoTags({ tags }: { tags: PhotoTag[] }) {
  const router = useIonRouter();
  return <div className="photo-tags">{tags.map((tag) => <button type="button" key={tag.id} className={`photo-tag${tag.y > .82 ? ' is-up' : ''}`} style={spot(tag)} translate="no" onPointerUp={(event) => event.stopPropagation()} onClick={() => router.push(`/social/persona/${tag.id}`)}>{tag.username}</button>)}</div>;
}

/** Abre la lista de personas etiquetadas; en un video no llevan lugar. */
export function TaggedList({ people, open, title = 'En esta publicación', onClose, onLeave }: { title?: string; people: SocialPerson[]; open: boolean; onClose(): void; /** Antes de ir a un perfil. */ onLeave?(): void }) {
  const router = useIonRouter();
  return <IonModal className="sticker-modal" isOpen={open} onDidDismiss={onClose} initialBreakpoint={.5} breakpoints={[0, .5, .94]}>{open && <SheetFrame title={title} onClose={onClose}><div className="settings-group">{people.map((person) => <button type="button" className="settings-row social-row" key={person.id} onClick={() => { onClose(); onLeave?.(); window.setTimeout(() => router.push(`/social/persona/${person.id}`), 300); }}><Avatar person={person} /><Name person={person} /></button>)}</div></SheetFrame>}</IonModal>;
}

/** Tocar la foto elige el lugar; arrastrar el nombre lo mueve. */
export function TagEditor({ open, photos, ratio, video, value, onChange, onClose }: { open: boolean; photos: string[]; ratio?: number | null; /** La portada de un video: no hay lugares que elegir. */ video?: boolean; value: PhotoTag[]; onChange(tags: PhotoTag[]): void; onClose(): void }) {
  const [slot, setSlot] = useState(0);
  const [place, setPlace] = useState<{ x: number; y: number } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const held = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const shown = Math.min(slot, photos.length - 1);
  useEffect(() => { if (open) { setSlot(0); setPlace(null); } }, [open]);
  const at = (event: PointerEvent) => { const box = frame.current!.getBoundingClientRect(); return { x: edge((event.clientX - box.left) / box.width), y: edge((event.clientY - box.top) / box.height) }; };
  const full = value.length >= TAG_LIMIT;
  const here = video ? [] : value.filter((tag) => tag.slot === shown);
  const pick = (person: SocialPerson) => { onChange([...value, { ...person, slot: shown, ...(place ?? { x: .5, y: .5 }) }]); setPlace(null); };
  const remove = (id: string) => { workoutHaptics.tap(); onChange(value.filter((tag) => tag.id !== id)); };
  const drag = (event: PointerEvent, tag: PhotoTag) => {
    event.stopPropagation();
    held.current = { id: tag.id, x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    const grip = held.current;
    if (!grip) return;
    if (!grip.moved && Math.hypot(event.clientX - grip.x, event.clientY - grip.y) < 6) return;
    grip.moved = true;
    const next = at(event);
    onChange(value.map((tag) => tag.id === grip.id ? { ...tag, ...next } : tag));
  };
  return <IonModal isOpen={open} onDidDismiss={onClose}>{open && <SheetFrame title="Etiquetar personas" onClose={onClose} action={<button type="button" className="pill-button is-primary" onClick={onClose}>Listo</button>}>
    <div className={`tag-photo${place ? ' is-small' : ''}`} style={{ '--ratio': ratio ?? 1 } as CSSProperties}><div ref={frame} onClick={(event) => { if (video || full || held.current?.moved) { held.current = null; return; } const box = event.currentTarget.getBoundingClientRect(); setPlace({ x: edge((event.clientX - box.left) / box.width), y: edge((event.clientY - box.top) / box.height) }); workoutHaptics.tap(); }}>
      <img src={stableUrl(photos[shown])} alt={photos.length > 1 ? t`Foto ${shown + 1} de ${photos.length}` : 'Foto de la publicación'} draggable={false} />
      {here.map((tag) => <span key={tag.id} className={`photo-tag is-editing${tag.y > .82 ? ' is-up' : ''}`} style={spot(tag)} onPointerDown={(event) => drag(event, tag)} onPointerMove={move} onPointerUp={() => { if (held.current && !held.current.moved) held.current = null; }} onPointerCancel={() => { held.current = null; }} onClick={(event) => { event.stopPropagation(); held.current = null; }}><b translate="no">{tag.username}</b><button type="button" aria-label={t`Quitar a ${tag.name}`} onPointerDown={(event) => event.stopPropagation()} onClick={() => remove(tag.id)}><IonIcon icon={closeOutline} /></button></span>)}
      {place && <i className="tag-spot" style={{ left: `${place.x * 100}%`, top: `${place.y * 100}%` }} />}</div></div>
    {photos.length > 1 && !video && <div className="tag-slots" role="group" aria-label="Fotos">{photos.map((photo, index) => <button type="button" key={stableUrl(photo)} aria-pressed={index === shown} aria-label={t`Foto ${index + 1}`} onClick={() => { setSlot(index); setPlace(null); }}><img src={stableUrl(photo)} alt="" /></button>)}</div>}
    {place || video ? full ? null : <PeoplePicker key={place ? `${place.x}:${place.y}` : value.length} focus={Boolean(place)} skip={value.map(({ id }) => id)} onPick={pick} />
      : <p className="social-note">{full ? t`Caben hasta ${TAG_LIMIT} personas.` : 'Toca la foto donde está la persona. Arrastra su nombre para moverlo.'}</p>}
    {value.length > 0 && !place && <div className="settings-group">{value.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><Name person={person} /><button type="button" className="icon-button" aria-label={t`Quitar a ${person.name}`} onClick={() => remove(person.id)}><IonIcon icon={closeCircle} /></button></div>)}</div>}
  </SheetFrame>}</IonModal>;
}

/** Fila que abre el editor de etiquetas desde el redactor. */
export const TagRow = ({ people, onOpen }: { people: PhotoTag[]; onOpen(): void }) => people.length > 0 ? <div className="music-chip"><button type="button" aria-label="Cambiar etiquetas" onClick={onOpen}><IonIcon icon={personCircle} /><span><strong>{people.length === 1 ? '1 persona etiquetada' : t`${people.length} personas etiquetadas`}</strong><small translate="no">{people.map(({ username }) => `@${username}`).join(', ')}</small></span></button></div> : null;

/** Menciones de una historia que no van dibujadas. Oculta quiere decir que sólo la ven quien publica y esa persona. */
export function HiddenChoice({ hidden, onChange }: { hidden: boolean; onChange(hidden: boolean): void }) {
  return <div className="settings-group"><div className="settings-row"><span className="social-setting"><strong>Mención oculta</strong><small>Le avisamos y puede verla, pero nadie más sabrá que la mencionaste.</small></span><button type="button" role="switch" className="switch" aria-label="Mención oculta" aria-checked={hidden} onClick={() => onChange(!hidden)}><i /></button></div></div>;
}

/** Mencionar en una historia que ya se publicó. */
export function StoryPeople({ story, onSaved, onClose }: { story: SocialStory; onSaved(story: SocialStory): void; onClose(): void }) {
  const [people, setPeople] = useState<StoryMention[]>(story.people ?? []);
  const [hidden, setHidden] = useState(false);
  const { busy, error, submit } = useSubmit();
  const drawn = (story.media?.stickers ?? []).flatMap((sticker) => sticker.type === 'mention' && !sticker.gone ? [sticker.userId] : []);
  return <SheetFrame title="Mencionar" onClose={onClose} action={<button type="button" className="pill-button is-primary" disabled={busy} onClick={() => void submit(async () => onSaved(await networkApi.mentionInStory(story.id, people.map(({ id, hidden: secret }) => ({ id, hidden: secret })))))}>{busy ? <IonSpinner /> : 'Guardar'}</button>}>
    {error && <p className="form-error" role="alert">{error}</p>}
    {people.length > 0 && <div className="settings-group">{people.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><Name person={person}>{person.hidden ? 'Oculta' : 'A la vista'}</Name>
      <button type="button" className="icon-button" aria-label={person.hidden ? 'Mostrar la mención' : 'Ocultar la mención'} onClick={() => setPeople(people.map((item) => item.id === person.id ? { ...item, hidden: !item.hidden } : item))}><IonIcon icon={person.hidden ? eyeOffOutline : eyeOutline} /></button>
      <button type="button" className="icon-button" aria-label={t`Quitar a ${person.name}`} onClick={() => setPeople(people.filter(({ id }) => id !== person.id))}><IonIcon icon={closeCircle} /></button></div>)}</div>}
    <HiddenChoice hidden={hidden} onChange={setHidden} />
    {people.length < TAG_LIMIT && <PeoplePicker skip={[...people.map(({ id }) => id), ...drawn]} onPick={(person) => setPeople([...people, { ...person, hidden }])} />}
  </SheetFrame>;
}
