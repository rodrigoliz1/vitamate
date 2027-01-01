import { errorText } from '../services/errorText';
import { useEffect, useState } from 'react';
import { IonActionSheet, IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { addOutline, checkmarkCircle, ellipseOutline, imageOutline } from 'ionicons/icons';
import { HIGHLIGHT_TITLE, t, uiLocale, type Highlight, type KeptStory, type OpenHighlight, type SocialPerson, type SocialStory } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import { stableUrl, useRemote } from './data';
import { StoryViewer } from './Stories';
import { SheetFrame, useSubmit } from './ui';
import './highlights.css';

const Face = ({ story }: { story: Pick<SocialStory, 'photo' | 'body' | 'tone'> }) => story.photo ? <img src={stableUrl(story.photo)} alt="" loading="lazy" draggable={false} /> : <span className={`tone-${story.tone}`} translate="no">{story.body}</span>;

/** La fila de destacadas del perfil. En el propio, la primera crea una nueva. */
export function HighlightRow({ person, mine, onMessage }: { person: SocialPerson; mine: boolean; onMessage(text: string): void }) {
  const { data, refresh } = useRemote<Highlight[]>(`highlights:${person.id}`, () => networkApi.highlights(person.id));
  const [open, setOpen] = useState<OpenHighlight | null>(null);
  const [loading, setLoading] = useState('');
  const [editing, setEditing] = useState<OpenHighlight | 'new' | null>(null);
  const [menu, setMenu] = useState<Highlight | null>(null);
  const [asking, setAsking] = useState<Highlight | null>(null);
  const fetch = async (id: string) => { if (loading) return null; setLoading(id); try { return await networkApi.highlight(id); } catch (reason) { onMessage((reason as Error).message); void refresh(); return null; } finally { setLoading(''); } };
  const edit = async (id: string) => { const found = await fetch(id); if (found) setEditing(found); };
  if (!data?.length && !mine) return null;
  return <section className="highlight-row" aria-label="Historias destacadas">
    {mine && <button type="button" onClick={() => setEditing('new')}><span className="highlight-new"><IonIcon icon={addOutline} /></span><small>Nueva</small></button>}
    {(data ?? []).map((item) => <button type="button" key={item.id} aria-label={t`Historia destacada: ${item.title}`} onClick={() => void fetch(item.id).then((found) => { if (found) { workoutHaptics.tap(); setOpen(found); } })} onContextMenu={mine ? (event) => { event.preventDefault(); setMenu(item); } : undefined}><span className={`highlight-face${loading === item.id ? ' is-loading' : ''}`}><Face story={item.cover} /></span><small translate="no">{item.title}</small></button>)}
    <IonModal className="full-modal" isOpen={Boolean(open)} onDidDismiss={() => setOpen(null)}>{open && <StoryViewer kept highlight={{ title: open.title, onEdit: () => { const shown = open; setOpen(null); window.setTimeout(() => setEditing(shown), 320); } }} groups={[{ person: open.person, seen: true, stories: open.stories }]} start={0} storyId={open.stories[0]?.id} myId={mine ? person.id : ''} onClose={() => setOpen(null)} onChanged={() => void refresh()} />}</IonModal>
    <IonModal isOpen={Boolean(editing)} onDidDismiss={() => setEditing(null)}>{editing && <HighlightEditor me={person} current={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(text) => { setEditing(null); onMessage(text); void refresh(); }} />}</IonModal>
    <IonActionSheet isOpen={Boolean(menu)} header={menu?.title} onDidDismiss={() => setMenu(null)} buttons={[{ text: 'Editar destacada', handler: () => { if (menu) void edit(menu.id); } }, { text: 'Quitar del perfil', role: 'destructive', handler: () => { const item = menu; window.setTimeout(() => setAsking(item), 250); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={Boolean(asking)} header="¿Quitar esta destacada de tu perfil?" subHeader="Sus historias siguen en tu archivo." onDidDismiss={() => setAsking(null)} buttons={[{ text: 'Quitar', role: 'destructive', handler: () => { if (asking) void networkApi.deleteHighlight(asking.id).then(() => refresh(), (reason: Error) => onMessage(errorText(reason))); } }, { text: 'Cancelar', role: 'cancel' }]} />
  </section>;
}

/** Elegir historias, ponerles nombre y portada. */
function HighlightEditor({ me, current, onClose, onSaved }: { me: SocialPerson; current: OpenHighlight | null; onClose(): void; onSaved(text: string): void }) {
  const [stories, setStories] = useState<SocialStory[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() => current?.stories.map(({ id }) => id) ?? []);
  const [title, setTitle] = useState(current?.title ?? '');
  const [cover, setCover] = useState<string | null>(current?.cover ?? null);
  const [step, setStep] = useState<'pick' | 'name'>('pick');
  const [last, setLast] = useState<string | null>(null);
  const [failed, setFailed] = useState('');
  const { busy, error, submit } = useSubmit();
  useEffect(() => {
    let active = true;
    void Promise.all([networkApi.stories(), networkApi.archive<KeptStory>('stories')]).then(([rail, kept]) => {
      if (!active) return;
      const live = rail.find(({ person }) => person.id === me.id)?.stories ?? [];
      const all = [...[...live].reverse(), ...kept, ...(current?.stories ?? [])];
      setStories(all.filter((story, index) => all.findIndex(({ id }) => id === story.id) === index).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setLast(kept.length === 60 ? kept[59].createdAt : null);
    }, (reason: Error) => { if (active) setFailed(errorText(reason)); });
    return () => { active = false; };
  }, [me.id, current]);
  const more = () => void submit(async () => { if (!last) return; const next = await networkApi.archive<KeptStory>('stories', last); setStories((all) => [...(all ?? []), ...next.filter(({ id }) => !all?.some((story) => story.id === id))]); setLast(next.length === 60 ? next[59].createdAt : null); });
  const toggle = (id: string) => setPicked((now) => now.includes(id) ? now.filter((item) => item !== id) : now.length < 100 ? [...now, id] : now);
  const chosen = (stories ?? []).filter(({ id }) => picked.includes(id));
  const face = chosen.find(({ id }) => id === cover) ?? chosen[chosen.length - 1];
  const save = () => void submit(async () => { await networkApi.saveHighlight(current?.id ?? null, { title: title.trim(), stories: picked, cover: face?.id ?? null }); workoutHaptics.done(); onSaved(current ? 'Destacada actualizada.' : 'Ya está en tu perfil.'); });
  if (step === 'name') return <SheetFrame title="Nombre y portada" onClose={onClose}><div className="highlight-name">{face && <span className="highlight-face"><Face story={face} /></span>}<input value={title} maxLength={HIGHLIGHT_TITLE} placeholder="Nombre" aria-label="Nombre de la destacada" autoFocus onChange={(event) => setTitle(event.target.value)} /></div>
    <h3>Portada</h3><div className="highlight-covers">{chosen.map((story) => <button type="button" key={story.id} aria-pressed={story.id === face?.id} aria-label={t`Portada del ${new Date(story.createdAt).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long' })}`} onClick={() => setCover(story.id)}><Face story={story} /></button>)}</div>
    <p className="game-note">La ven las mismas personas que podían ver cada historia cuando la publicaste.</p>
    {error && <p className="form-error" role="alert">{error}</p>}<footer className="highlight-foot"><button type="button" className="pill-button" onClick={() => setStep('pick')}>Atrás</button><button type="button" className="pill-button is-primary" disabled={busy || !title.trim()} onClick={save}>{busy ? <IonSpinner /> : 'Guardar'}</button></footer></SheetFrame>;
  return <SheetFrame title={current ? 'Editar destacada' : 'Nueva destacada'} onClose={onClose}>
    {!stories ? failed ? <p className="form-error" role="alert">{failed}</p> : <div className="request-loading"><IonSpinner /></div> : !stories.length ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={imageOutline} /></span><h2>Todavía no hay historias</h2><p>Publica una historia y después podrás dejarla fija en tu perfil.</p></section>
      : <><div className="archive-grid highlight-pick">{stories.map((story) => <button type="button" key={story.id} className={picked.includes(story.id) ? 'is-picked' : ''} aria-pressed={picked.includes(story.id)} aria-label={new Date(story.createdAt).toLocaleDateString(uiLocale(), { dateStyle: 'long' })} onClick={() => toggle(story.id)}><Face story={story} /><time translate="no">{new Date(story.createdAt).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' })}</time><IonIcon className="archive-check" icon={picked.includes(story.id) ? checkmarkCircle : ellipseOutline} /></button>)}</div>{last && <button type="button" className="text-button" disabled={busy} onClick={more}>Ver más</button>}</>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <footer className="highlight-foot"><button type="button" className="pill-button is-primary" disabled={!picked.length} onClick={() => setStep('name')}>{picked.length ? t`Seguir con ${picked.length}` : 'Seguir'}</button></footer></SheetFrame>;
}

/** Desde una historia propia: agregarla a una destacada o empezar otra. */
export function PinStory({ story, me, onClose, onDone }: { story: SocialStory; me: SocialPerson; onClose(): void; onDone(text: string): void }) {
  const { data } = useRemote<Highlight[]>(`highlights:${me.id}`, () => networkApi.highlights(me.id));
  const [title, setTitle] = useState('');
  const { busy, error, submit } = useSubmit();
  const add = (item: Highlight) => void submit(async () => { const open = await networkApi.highlight(item.id); if (!open.stories.some(({ id }) => id === story.id)) await networkApi.saveHighlight(item.id, { title: open.title, stories: [...open.stories.map(({ id }) => id), story.id], cover: open.cover }); workoutHaptics.done(); onDone(t`Agregada a ${item.title}`); });
  const create = () => void submit(async () => { await networkApi.saveHighlight(null, { title: title.trim(), stories: [story.id], cover: story.id }); workoutHaptics.done(); onDone('Ya está en tu perfil.'); });
  return <SheetFrame title="Destacar en tu perfil" onClose={onClose}>
    {data && data.length > 0 && <div className="highlight-row is-sheet">{data.map((item) => <button type="button" key={item.id} disabled={busy} onClick={() => add(item)}><span className="highlight-face"><Face story={item.cover} /></span><small translate="no">{item.title}</small></button>)}</div>}
    <form className="highlight-name" onSubmit={(event) => { event.preventDefault(); if (title.trim()) create(); }}><span className="highlight-face"><Face story={story} /></span><input value={title} maxLength={HIGHLIGHT_TITLE} placeholder="Nombre de una nueva" aria-label="Nombre de la destacada" onChange={(event) => setTitle(event.target.value)} /></form>
    {error && <p className="form-error" role="alert">{error}</p>}
    <footer className="highlight-foot"><button type="button" className="pill-button is-primary" disabled={busy || !title.trim()} onClick={create}>{busy ? <IonSpinner /> : 'Crear destacada'}</button></footer></SheetFrame>;
}
