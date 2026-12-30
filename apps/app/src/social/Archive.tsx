import { useEffect, useMemo, useState } from 'react';
import { IonActionSheet, IonContent, IonIcon, IonModal, IonPage, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { archiveOutline, checkmarkCircle, closeOutline, ellipseOutline, ellipsisHorizontal, eyeOutline, playSharp, trashOutline } from 'ionicons/icons';
import { useLocation } from 'react-router-dom';
import { t, uiLocale, type ArchivedPost, type ArchiveKind, type KeptStory, type SocialMoment } from '@vitamate/domain';
import { networkApi } from '../services/network';
import type { SocialState } from '../state/useSocial';
import { CardArt } from './PostCard';
import { stableUrl, useRemote, waiting } from './data';
import { MomentCard } from './Moments';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { StoryViewer } from './Stories';
import { Segments } from './ui';

type Item = KeptStory | ArchivedPost | SocialMoment;
const PAGE = 60;
/** De aquí sale la página siguiente. */
const dateOf = (item: Item) => 'archivedAt' in item ? item.archivedAt : item.createdAt;
const EMPTY: Record<ArchiveKind, [string, string]> = {
  stories: ['Todavía no hay historias', 'Al cumplir 24 horas dejan de verse y se guardan aquí. Sólo tú puedes verlas.'],
  posts: ['Nada archivado', 'Archiva una publicación desde su menú para quitarla de tu perfil sin perderla.'],
  moments: ['Todavía no hay momentos', 'Cada momento que captures queda aquí, en orden, como un diario.'],
};
const WHAT: Record<ArchiveKind, string> = { stories: 'todas tus historias archivadas', posts: 'todas tus publicaciones archivadas', moments: 'todos tus momentos, también el de hoy' };

function Thumb({ item }: { item: Item }) {
  if ('person' in item) return <><img src={stableUrl(item.photo)} alt="" loading="lazy" />{item.front && <img className="archive-face" src={stableUrl(item.front)} alt="" loading="lazy" />}</>;
  if ('author' in item) return <>{item.photos[0] ? <img src={stableUrl(item.photos[0])} alt="" loading="lazy" /> : item.card ? <span className="archive-card"><CardArt card={item.card} /></span> : <span translate="no">{item.body}</span>}{item.video && <IonIcon className="archive-play" icon={playSharp} />}</>;
  return <>{item.photo ? <img src={stableUrl(item.photo)} alt="" loading="lazy" /> : <span className={`tone-${item.tone}`} translate="no">{item.body}</span>}<small><IonIcon icon={eyeOutline} />{item.views ?? 0}</small></>;
}

/** Lo que ya no se muestra. Sólo lo ve quien lo hizo, y de aquí se borra para siempre. */
export function ArchivePage({ social }: { social: SocialState }) {
  const me = social.overview?.me;
  const router = useIonRouter();
  const location = useLocation();
  const [say, toast] = useToast();
  const [kind, setKind] = useState<ArchiveKind>('stories');
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState<'some' | 'all' | null>(null);
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState<Partial<Record<ArchiveKind, boolean>>>({});
  const { data, error, refresh, update } = useRemote<Item[]>(`archive:${kind}:${me?.id ?? 'none'}`, () => me ? networkApi.archive<Item>(kind) : waiting());
  useIonViewDidEnter(() => { void refresh(); });
  useEffect(() => { const asked = new URLSearchParams(location.search).get('ver'); if (location.pathname === '/social/archivo' && (asked === 'moments' || asked === 'posts')) setKind(asked); }, [location.pathname, location.search]);
  const months = useMemo(() => {
    const groups: Array<{ label: string; items: Array<{ item: Item; index: number }> }> = [];
    (data ?? []).forEach((item, index) => {
      const label = new Date(dateOf(item)).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
      if (groups[groups.length - 1]?.label !== label) groups.push({ label, items: [] });
      groups[groups.length - 1].items.push({ item, index });
    });
    return groups;
  }, [data]);
  const change = (next: ArchiveKind) => { setKind(next); setPicked(null); setOpen(null); };
  const drop = (id: string) => update((items) => items.filter((item) => item.id !== id));
  const remove = async (ids: string[] | null) => {
    setBusy(true);
    try {
      for (let more = true; more;) ({ more } = await networkApi.clearArchive(kind, ids));
      update((items) => ids ? items.filter(({ id }) => !ids.includes(id)) : []);
      say(ids?.length === 1 ? 'Se eliminó para siempre.' : 'Se eliminaron para siempre.');
    } catch (reason) { say((reason as Error).message); void refresh(); } finally { setBusy(false); setPicked(null); }
  };
  const older = async () => {
    const last = data?.[data.length - 1];
    if (!last) return;
    setBusy(true);
    try { const next = await networkApi.archive<Item>(kind, dateOf(last)); if (next.length < PAGE) setEnded((all) => ({ ...all, [kind]: true })); update((items) => [...items, ...next.filter(({ id }) => !items.some((item) => item.id === id))]); } catch (reason) { say((reason as Error).message); } finally { setBusy(false); }
  };
  const tap = (item: Item, index: number) => {
    if (!picked) { if (kind === 'posts') router.push(`/social/publicacion/${item.id}`); else setOpen(index); return; }
    const next = new Set(picked);
    if (!next.delete(item.id)) { if (next.size === 200) return; next.add(item.id); }
    setPicked(next);
  };
  const shown = open === null ? undefined : data?.[open];
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page archive-page">
    <NavBar title={picked ? picked.size ? t`Elegiste ${picked.size}` : 'Elige lo que quieras borrar' : 'Archivo'} back={me ? `/social/persona/${me.id}` : '/social'}>
      {picked ? <><button type="button" aria-label="Eliminar para siempre" disabled={!picked.size || busy} onClick={() => setAsking('some')}>{busy ? <IonSpinner /> : <IonIcon icon={trashOutline} />}</button><button type="button" aria-label="Cancelar" onClick={() => setPicked(null)}><IonIcon icon={closeOutline} /></button></>
        : <button type="button" aria-label="Más opciones" disabled={!data?.length} onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>}</NavBar>
    <Segments<ArchiveKind> label="Archivo" value={kind} onChange={change} options={[{ value: 'stories', label: 'Historias' }, { value: 'posts', label: 'Publicaciones' }, { value: 'moments', label: 'Momentos' }]} />
    {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton tall /> : !data.length ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={archiveOutline} /></span><h2>{EMPTY[kind][0]}</h2><p>{EMPTY[kind][1]}</p></section>
      : <>{months.map(({ label, items }) => <section key={label}><h2>{label}</h2><div className="archive-grid">{items.map(({ item, index }) => <button type="button" key={item.id} className={picked?.has(item.id) ? 'is-picked' : ''} aria-pressed={picked ? picked.has(item.id) : undefined} aria-label={new Date(item.createdAt).toLocaleDateString(uiLocale(), { dateStyle: 'long' })} onClick={() => tap(item, index)}><Thumb item={item} /><time translate="no">{new Date(item.createdAt).getDate()}</time>{picked && <IonIcon className="archive-check" icon={picked.has(item.id) ? checkmarkCircle : ellipseOutline} />}</button>)}</div></section>)}
        {data.length >= PAGE && !ended[kind] && <button type="button" className="text-button" disabled={busy} onClick={() => void older()}>Ver más</button>}</>}
  </main></IonContent>
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[{ text: 'Seleccionar', handler: () => setPicked(new Set()) }, { text: 'Eliminar todo', role: 'destructive', handler: () => { window.setTimeout(() => setAsking('all'), 250); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={asking !== null} header={asking === 'all' ? t`¿Eliminar para siempre ${WHAT[kind]}?` : '¿Eliminar para siempre lo que elegiste?'} subHeader="No se puede deshacer." onDidDismiss={() => setAsking(null)} buttons={[{ text: 'Eliminar para siempre', role: 'destructive', handler: () => { void remove(asking === 'all' ? null : [...(picked ?? [])]); } }, { text: 'Cancelar', role: 'cancel' }]} />
    {me && kind === 'stories' && <IonModal className="full-modal" isOpen={Boolean(shown)} onDidDismiss={() => setOpen(null)}>{shown && open !== null && <StoryViewer kept groups={[{ person: me, seen: true, stories: [...(data as KeptStory[])].reverse() }]} start={0} storyId={shown.id} myId={me.id} onClose={() => setOpen(null)} onChanged={() => void refresh()} />}</IonModal>}
    {kind === 'moments' && <IonModal isOpen={Boolean(shown)} onDidDismiss={() => setOpen(null)}>{shown && <div className="modal-card moment-sheet"><header><div><h2>{new Date(shown.createdAt).toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</h2></div><button type="button" className="icon-button" aria-label="Cerrar" onClick={() => setOpen(null)}><IonIcon icon={closeOutline} /></button></header><MomentCard moment={shown as SocialMoment} onChange={(next) => update((items) => items.map((item) => item.id === next.id ? next : item))} onRemoved={(id) => { setOpen(null); drop(id); }} onMessage={say} /></div>}</IonModal>}
    {toast}</IonPage>;
}
