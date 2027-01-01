import { useCallback, useEffect, useState } from 'react';
import { IonIcon, useIonRouter } from '@ionic/react';
import { chevronForward, radio } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { t, type SocialPerson } from '@vitamate/domain';
import { LoadError, Skeleton } from '../social/page';
import { Sheet } from '../social/Sheets';
import { Avatar, SheetFrame } from '../social/ui';
import { errorText } from '../services/errorText';
import { clock, hourText, sportName, useFormat } from './format';
import { RunMapView } from './Map';
import { liveApi, type LivePoint, type LiveRow, type MyLive } from './remote';
import { endLive } from './sharing';
import { useLive } from './session';
import { Chips, Empty, Shell, Stats, useAct, useEveryMinute, useRunApp, useSeen, Wait } from './ui';

/** A quién se le enseña dónde vas. Siempre se elige; nunca hay una selección guardada. */
export function LivePeople({ friends, chosen, hours, onHours, onSave, onClose, now }: { friends: SocialPerson[]; chosen: string[]; hours?: number; onHours?(hours: number): void; /** Ya está compartiendo. */ now?: boolean; onSave(people: string[]): void; onClose(): void }) {
  const [people, setPeople] = useState(chosen);
  return <SheetFrame title="VITA LIVE" onClose={onClose}>
    <p className="social-note">Quien elijas verá dónde vas mientras dura tu actividad: tu posición, tu recorrido, la distancia y el tiempo. Se muestra tu ubicación real, también dentro de tus zonas ocultas. Se apaga al terminar y puedes quitar a alguien en cualquier momento.</p>
    <fieldset><legend>¿Con quién?</legend><div className="friend-chips">{friends.map((person) => { const on = people.includes(person.id); return <button type="button" key={person.id} aria-pressed={on} className={on ? 'is-active' : ''} onClick={() => setPeople((current) => on ? current.filter((id) => id !== person.id) : current.length < 20 ? [...current, person.id] : current)}><Avatar person={person} /><span translate="no">{person.name}</span></button>; })}</div></fieldset>
    {onHours && <fieldset><legend>Como mucho durante</legend><Chips label="Como mucho durante" value={hours ?? 3} options={[[1, '1 h'], [3, '3 h'], [6, '6 h'], [12, '12 h']]} onChange={onHours} /></fieldset>}
    <p className="social-note">No es un servicio de emergencia. Si te quedas sin batería o sin señal, verán tu última posición con su hora.</p>
    <button type="button" className="pill-button is-primary is-wide" onClick={() => onSave(people)}>{now ? 'Guardar' : people.length ? 'Compartir al empezar' : 'No compartir'}</button></SheetFrame>;
}

export function LivePage() { return <Shell title="VITA LIVE">{() => <Lives />}</Shell>; }
function Lives() {
  const router = useIonRouter(), seen = useSeen(), { social } = useRunApp(), { run } = useLive(), [busy, act] = useAct();
  const [data, setData] = useState<{ mine: MyLive | null; lives: LiveRow[] } | null>(null), [failed, setFailed] = useState(''), [editing, setEditing] = useState(false);
  const load = useCallback(() => liveApi.list().then((next) => { setData(next); setFailed(''); }, (reason) => setFailed(errorText(reason))), []);
  useEffect(() => { if (!seen) return undefined; void load(); const timer = window.setInterval(() => void load(), 30_000); return () => window.clearInterval(timer); }, [seen, load]);
  if (!data) return failed ? <LoadError text={failed} onRetry={() => void load()} /> : <Skeleton rows={2} tall />;
  const { mine, lives } = data, friends = social.overview?.friends ?? [];
  return <>
    {mine && <section className="vr-card vr-sharing"><p className="vr-live-dot"><i />Estás compartiendo tu ubicación</p><p>{mine.people.length ? mine.people.map(({ name }) => name).join(', ') : 'Nadie la está viendo'} · {t`hasta las ${hourText(mine.expiresAt)}`}</p>
      <div className="vr-two"><button type="button" className="pill-button" onClick={() => setEditing(true)}>Cambiar personas</button><button type="button" className="pill-button is-danger" disabled={Boolean(busy)} onClick={() => void act('end', async () => { const live = run?.meta.live; await (live && live.id === mine.id ? endLive(live) : liveApi.end(mine.id)); await load(); }, 'Dejaste de compartir tu ubicación.')}><Wait busy={busy === 'end'}>Dejar de compartir</Wait></button></div></section>}
    <section><h2>Tus amistades en vivo</h2>{lives.length ? <div className="vr-list">{lives.map((live) => <button type="button" key={live.id} className="vr-row" onClick={() => router.push(`/vitarun/live/${live.id}`)}><Avatar person={live.person} /><span><strong translate="no">{live.person.name}</strong><small>{sportName(live.sport)} · {t`empezó a las ${hourText(live.startedAt)}`}</small></span><IonIcon icon={chevronForward} /></button>)}</div> : <p className="vr-quiet">Cuando una amistad comparta su actividad contigo, aparece aquí.</p>}</section>
    {!mine && <section className="vr-list"><button type="button" className="vr-row" onClick={() => friends.length ? router.push('/vitarun/iniciar') : router.push('/social')}><IonIcon icon={radio} /><span><strong>{friends.length ? 'Compartir mi próxima actividad' : 'Agrega amistades para compartir'}</strong><small>{friends.length ? 'Eliges con quién antes de empezar' : 'Sólo la ven las amistades que elijas'}</small></span><IonIcon icon={chevronForward} /></button></section>}
    <p className="social-note">VITA LIVE no llama ni avisa a servicios de emergencia. Si corres en un lugar apartado, cuéntale a alguien tu ruta y tu hora de regreso.</p>
    <Sheet open={editing && Boolean(mine)} onClose={() => setEditing(false)}>{mine && <LivePeople now friends={friends} chosen={mine.people.map(({ id }) => id)} onClose={() => setEditing(false)} onSave={(people) => { setEditing(false); void act('people', async () => { await liveApi.people(mine.id, people); await load(); }, 'Listo.'); }} />}</Sheet>
  </>;
}

export function WatchLivePage() { const { id } = useParams<{ id: string }>(); return <Shell title="En vivo" back="/vitarun/live" key={id}>{() => <Watch id={id} />}</Shell>; }
function Watch({ id }: { id: string }) {
  const f = useFormat(), seen = useSeen(), now = useEveryMinute();
  const [live, setLive] = useState<(LiveRow & { now: LivePoint | null }) | null>(null), [gone, setGone] = useState('');
  useEffect(() => {
    if (!seen || gone) return undefined;
    const load = () => liveApi.open(id).then(setLive, (reason) => { if ((reason as { code?: string }).code === 'RUN_GONE') setGone('1'); });
    void load(); const timer = window.setInterval(() => void load(), 15_000); return () => window.clearInterval(timer);
  }, [id, seen, gone]);
  if (gone) return <Empty title="Terminó" text="Esta actividad ya terminó o dejaron de compartirla contigo." />;
  if (!live) return <Skeleton rows={2} tall />;
  const at = live.now, age = at ? Math.max(0, Math.round((now - Date.parse(at.at)) / 60_000)) : null, stale = age !== null && age >= 3;
  return <>
    <header className="vr-person"><Avatar person={live.person} /><span><strong translate="no">{live.person.name}</strong><small>{sportName(live.sport)} · {t`desde las ${hourText(live.startedAt)}`}</small></span></header>
    {at ? <><RunMapView className="is-tall" tools camera="fit" tracks={at.line ? [{ line: at.line, color: '#c6e372', width: 6 }] : []} pins={[{ lat: at.lat, lon: at.lon, kind: 'friend', text: live.person.name.slice(0, 12) }]} label="Mapa de su recorrido" />
      <p className={`vr-signal is-inline is-${stale ? 'poor' : 'good'}`} role="status"><i />{stale ? t`Última posición hace ${age!} min` : 'Posición reciente'}</p>
      {stale && <p className="vr-quiet">Puede no tener señal o batería. El punto del mapa es donde estaba a las {hourText(at.at)}.</p>}
      <Stats big items={[['Distancia', f.far(at.meters)], ['Tiempo', clock(at.active)]]} /><Stats items={[['Estado', at.phase === 'running' ? 'En marcha' : 'En pausa']]} /></> : <p className="vr-quiet">Todavía no llega su primera posición.</p>}
    <p className="social-note">Compartir termina solo a las {hourText(live.expiresAt)} o cuando acabe su actividad.</p>
  </>;
}
