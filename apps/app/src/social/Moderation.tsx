import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { IonActionSheet, IonAlert, IonContent, IonIcon, IonPage, IonSpinner, useIonRouter } from '@ionic/react';
import { checkmarkCircleOutline, peopleOutline } from 'ionicons/icons';
import { t, uiLocale, type ModerationItem, type ModerationType, type StaffPerson, type StaffState } from '@vitamate/domain';
import { moderationApi } from '../services/network';
import type { SocialState } from '../state/useSocial';
import { stableUrl, useRemote, waiting } from './data';
import { Cases } from './Cases';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { errorText, Sheet } from './Sheets';
import { Avatar, Name, Segments, SheetFrame, useSubmit } from './ui';

type List = 'open' | 'recent' | 'closed';
type View = List | 'orders';
const PAGE = 30;
const TYPES: Record<ModerationType, string> = { live: 'Transmisión en vivo', post: 'Publicación', comment: 'Comentario', story: 'Historia', moment: 'Momento', message: 'Mensaje reportado', person: 'Perfil de Conocer gente', product: 'Producto', question: 'Pregunta de la tienda', ad: 'Anuncio', username: 'Persona', run_segment: 'Segmento de VITARUN', run_effort: 'Tiempo en un segmento', run_club: 'Club de VITARUN', run_event: 'Salida de un club', run_note: 'Aviso de un club' };
const REASONS: Record<string, string> = { harassment: 'Acoso', spam: 'Spam o engaño', sexual: 'Contenido sexual', violence: 'Violencia', self_harm: 'Posible daño propio', username: 'Username', prohibited: 'Producto prohibido', scam: 'Estafa', other: 'Otra cosa' };
const EMPTY: Record<List, [string, string]> = { open: ['Nada por revisar', 'Aquí llega lo que reporta la comunidad.'], recent: ['Todavía no hay publicaciones', 'Aquí aparece lo que se comparte con todos.'], closed: ['Sin decisiones todavía', 'Lo que revises queda aquí.'] };
const DAYS: Array<[string, number | null]> = [['3 días', 3], ['7 días', 7], ['30 días', 30], ['Hasta nuevo aviso', null]];
const same = (a: ModerationItem, b: ModerationItem) => a.id === b.id && a.type === b.type;

/** Lo revisa una persona. De los chats sólo llega la copia que mandó quien reportó. */
export function ModerationPage({ social }: { social: SocialState }) {
  const me = social.overview?.me?.id;
  const router = useIonRouter();
  const [say, toast] = useToast();
  const [view, setView] = useState<View>('open');
  const list: List = view === 'orders' ? 'open' : view;
  const [staff, setStaff] = useState<StaffState | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const [removing, setRemoving] = useState<ModerationItem | null>(null);
  const [stopping, setStopping] = useState<ModerationItem | null>(null);
  const [team, setTeam] = useState(false);
  const [ended, setEnded] = useState(false);
  const { data, error, refresh, update } = useRemote<ModerationItem[]>(`moderation:${list}:${me ?? 'none'}`, () => me ? moderationApi.items(list) : waiting());
  const check = useCallback(() => moderationApi.me().then(setStaff, () => setStaff((known) => known ?? null)), []);
  useEffect(() => { if (me) void check(); }, [me, check]);
  useEffect(() => setEnded(false), [list]);
  const act = async (item: ModerationItem, action: () => Promise<unknown>, done: string, gone = true) => {
    setBusy(item.id);
    try { await action(); if (gone && list !== 'closed') update((items) => items.filter((other) => !same(other, item))); else await refresh(); say(done); void check(); } catch (reason) { say(errorText(reason)); } finally { setBusy(''); }
  };
  const more = async () => {
    const last = data?.[data.length - 1];
    if (!last) return;
    setBusy('more');
    try { const next = await moderationApi.items(list, last.at); if (next.length < PAGE) setEnded(true); update((items) => [...items, ...next.filter((item) => !items.some((other) => same(other, item)))]); } catch (reason) { say(errorText(reason)); } finally { setBusy(''); }
  };
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page"><NavBar title="Moderación">{staff?.owner && <button type="button" aria-label="Quién modera" onClick={() => setTeam(true)}><IonIcon icon={peopleOutline} /></button>}</NavBar>
    {staff === null ? <section className="empty-state"><h2>Sólo para quien modera</h2><p>Tu cuenta no tiene acceso a esta sección.</p></section> : <>
      <Segments<View> value={view} label="Moderación" onChange={setView} options={[{ value: 'open', label: 'Reportes', count: staff?.open }, { value: 'recent', label: 'Público' }, { value: 'closed', label: 'Revisado' }, { value: 'orders', label: 'Tienda', count: staff?.cases }]} />
      {view === 'orders' ? <Cases owner={Boolean(staff?.owner)} me={me} onMessage={say} onChanged={() => void check()} /> : !data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={4} /> : !data.length ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={checkmarkCircleOutline} /></span><h2>{EMPTY[list][0]}</h2><p>{EMPTY[list][1]}</p></section>
        : <div className="mod-list">{data.map((item) => <article key={`${item.type}:${item.id}`} className="mod-item">
          <header>{item.person ? <button type="button" className="mod-person" onClick={() => router.push(`/social/persona/${item.person!.id}`)}><Avatar person={item.person} size={36} /><Name person={item.person} /></button> : <strong translate="no">{`@${item.username}`}</strong>}<time>{new Date(item.at).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time></header>
          <p className="mod-tags"><span>{TYPES[item.type]}</span>{item.count > 1 && <span>{t`${item.count} reportes`}</span>}{item.reasons.map((reason) => <span key={reason} className="is-reason">{REASONS[reason] ?? 'Otra cosa'}</span>)}{item.content?.hidden && <span>Oculto</span>}{item.suspended && <span>Suspendida</span>}{Boolean(item.before) && <span>{item.before === 1 ? 'Ya se le quitó 1 cosa' : t`Ya se le quitaron ${item.before ?? 0} cosas`}</span>}{item.outcome && <span>{item.outcome === 'removed' ? 'Se quitó' : 'Se dejó'}</span>}</p>
          <Shown item={item} />
          <footer>{list !== 'closed' && item.type !== 'username' && <button type="button" className="pill-button is-danger" disabled={Boolean(busy)} onClick={() => setRemoving(item)}>Quitar</button>}
            {list === 'open' && <button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => void act(item, () => moderationApi.close(item.type, item.id, false), 'Se queda como está.')}>{busy === item.id ? <IonSpinner /> : item.type === 'username' ? 'Cerrar reporte' : 'Dejar'}</button>}
            {item.person && (item.suspended ? <button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => void act(item, () => moderationApi.suspend(item.person!.id, 0), 'Ya puede publicar de nuevo.', false)}>Quitar suspensión</button> : <button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => setStopping(item)}>Suspender</button>)}</footer></article>)}
          {!ended && data.length >= PAGE && <button type="button" className="pill-button is-wide" disabled={Boolean(busy)} onClick={() => void more()}>{busy === 'more' ? <IonSpinner /> : 'Ver más'}</button>}</div>}</>}
  </main></IonContent>
    <IonAlert isOpen={Boolean(removing)} onDidDismiss={() => setRemoving(null)} header="¿Quitar este contenido?" message={removing && ['person', 'product', 'question', 'ad'].includes(removing.type) ? 'Dejará de verse para todas las personas.' : 'Se borra para siempre, con sus fotos y videos.'} buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Quitar', role: 'destructive', handler: () => { if (removing) void act(removing, () => moderationApi.close(removing.type, removing.id, true), 'Se quitó.'); } }]} />
    <IonActionSheet isOpen={Boolean(stopping)} onDidDismiss={() => setStopping(null)} header="Podrá leer y borrar lo suyo, pero no publicar ni escribir." buttons={[...DAYS.map(([text, days]) => ({ text, handler: () => { if (stopping?.person) void act(stopping, () => moderationApi.suspend(stopping.person!.id, days), 'Cuenta suspendida.', false); } })), { text: 'Cancelar', role: 'cancel' }]} />
    <Sheet open={team} onClose={() => setTeam(false)}><Team onClose={() => setTeam(false)} /></Sheet>{toast}</IonPage>;
}

/** Las fotos llegan tapadas: quien modera decide si las ve. */
function Shown({ item }: { item: ModerationItem }) {
  const [open, setOpen] = useState(false);
  const { content, evidence } = item;
  const photos = [...(content?.photos ?? []), ...evidence.flatMap((one) => one.photos ?? [])];
  const body = item.type === 'message' ? item.excerpt : content?.body || item.excerpt;
  return <>{body && <p className="mod-body" translate="no">{body}</p>}
    {item.type === 'message' && <p className="social-note">{item.outcome ? 'La copia se borró al decidir.' : 'Copia que mandó quien reportó. El chat está cifrado y nadie más puede verlo.'}</p>}
    {!content && !['message', 'username'].includes(item.type) && <p className="social-note">Ya no existe.</p>}
    {(photos.length > 0 || content?.video) && (open ? <div className="mod-media">{content?.video ? <video src={stableUrl(content.video)} poster={photos[0] ? stableUrl(photos[0]) : undefined} controls playsInline /> : photos.map((url) => <img key={url} src={stableUrl(url)} alt="Contenido por revisar" />)}</div> : <button type="button" className="mod-cover" onClick={() => setOpen(true)}>{content?.video ? 'Mostrar video' : photos.length === 1 ? 'Mostrar foto' : t`Mostrar ${photos.length} fotos`}</button>)}</>;
}

function Team({ onClose }: { onClose(): void }) {
  const [people, setPeople] = useState<StaffPerson[] | null>(null);
  const [name, setName] = useState('');
  const { busy, error, setError, submit } = useSubmit();
  const load = useCallback(async () => setPeople(await moderationApi.staff()), []);
  useEffect(() => { load().catch((reason) => setError(errorText(reason))); }, [load, setError]);
  const add = (event: FormEvent) => { event.preventDefault(); if (name.trim()) void submit(async () => { await moderationApi.setStaff(name, true); setName(''); await load(); }); };
  return <SheetFrame title="Quién modera" onClose={onClose}><p>Pueden ver los reportes y lo público, quitar contenido y suspender cuentas. Si un pedido pagado tiene un problema, también ven ese pedido y su chat. Cada decisión queda registrada. Nadie puede leer los chats entre personas.</p>
    {people ? <div className="settings-group">{people.map((person) => <div className="settings-row social-row" key={person.id}><Avatar person={person} /><Name person={person}>{person.owner ? 'Administra' : undefined}</Name>{!person.owner && <button type="button" className="pill-button" disabled={busy} onClick={() => void submit(async () => { await moderationApi.setStaff(person.username, false); await load(); })}>Quitar</button>}</div>)}</div> : !error && <IonSpinner aria-label="Cargando" />}
    <form onSubmit={add}><label className="field"><span>Agregar por username</span><input value={name} autoCapitalize="none" autoCorrect="off" maxLength={21} placeholder="@username" onChange={(event) => { setName(event.target.value); setError(''); }} /></label>{error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="pill-button is-primary is-wide" disabled={busy || !name.trim()}>{busy ? <IonSpinner /> : 'Agregar'}</button></form></SheetFrame>;
}
