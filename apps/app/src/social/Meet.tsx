import { useEffect, useMemo, useState } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { closeOutline, flagOutline, locationOutline, optionsOutline, peopleCircleOutline, shieldCheckmarkOutline } from 'ionicons/icons';
import { ageOn, coarse, MEET_GOALS, MEET_INTERESTS, MEET_LOOKING, t, translate, type MeetFilters, type MeetGoal, type MeetInterest, type MeetLooking, type MeetPerson, type MeetProfile } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { useRemote } from './data';
import { LoadError, NavBar, Skeleton, useToast } from './page';
import { ReportSheet } from './PostCard';
import { errorText, Sheet } from './Sheets';
import { Avatar, Name, SheetFrame, useSubmit } from './ui';

const ADULT = 18;
const ALL = { ...MEET_INTERESTS, ...MEET_GOALS } as Record<string, string>;
const keysOf = <T extends string>(values: Record<T, string>) => Object.keys(values) as T[];

function Chips<T extends string>({ label, values, chosen, max, onChange }: { label: string; values: Record<T, string>; chosen: T[]; max: number; onChange(next: T[]): void }) {
  return <div className="meet-chips" role="group" aria-label={label}>{keysOf(values).map((key) => { const on = chosen.includes(key); return <button type="button" key={key} aria-pressed={on} disabled={!on && chosen.length >= max} onClick={() => { workoutHaptics.tap(); onChange(on ? chosen.filter((item) => item !== key) : [...chosen, key]); }}>{values[key]}</button>; })}</div>;
}

/** Zona aproximada. El teléfono redondea antes de mandarla. */
const findZone = () => new Promise<{ lat: number; lng: number }>((resolve, reject) => {
  if (!navigator.geolocation) { reject(new Error('Este dispositivo no puede compartir su zona.')); return; }
  navigator.geolocation.getCurrentPosition(({ coords }) => resolve(coarse(coords.latitude, coords.longitude)),
    ({ code }) => reject(new Error(code === 1 ? 'Permite la ubicación para VITAMATE en Ajustes, o sigue sin tu zona.' : 'No pudimos encontrar tu zona. Inténtalo de nuevo.')), { enableHighAccuracy: false, timeout: 15_000, maximumAge: 3_600_000 });
});

export function MeetPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const owner = social.userId;
  const profile = useRemote(`meet:${owner}`, async () => ({ value: await networkApi.meet() }));
  const mine = profile.data?.value ?? null;
  const [filters, setFilters] = useState<MeetFilters>({});
  const key = JSON.stringify(filters);
  const people = useRemote(`meet-people:${owner}:${mine?.active ?? ''}:${key}`, async () => mine?.active ? networkApi.meetPeople(filters) : []);
  const [sheet, setSheet] = useState<'edit' | 'filters' | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  useIonViewDidEnter(() => { void profile.refresh(); void people.refresh(); });
  const saved = (next: MeetProfile) => { profile.update(() => ({ value: next })); setSheet(null); void people.refresh(); say(next.active ? 'Ya pueden encontrarte.' : 'Ya no apareces aquí.'); };
  const connect = async (person: MeetPerson) => {
    if (busy) return;
    setBusy(person.id);
    try { await social.run(() => socialApi.requestFriend(person.username)); people.update((list) => list.map((item) => item.id === person.id ? { ...item, relation: 'requested' } : item)); workoutHaptics.done(); say(t`Le mandamos tu solicitud a ${person.name}.`); } catch (reason) { say(errorText(reason)); } finally { setBusy(''); }
  };
  const drop = (id: string) => people.update((list) => list.filter((item) => item.id !== id));
  const filtered = Object.values(filters).some(Boolean);
  return <IonPage className="app-page"><IonContent fullscreen>
    <IonRefresher slot="fixed" onIonRefresh={(event) => void people.refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page meet-page"><NavBar title="Conocer gente">{mine?.active && <button type="button" aria-label="Filtros" onClick={() => setSheet('filters')}><IonIcon icon={optionsOutline} />{filtered && <i className="meet-dot" />}</button>}</NavBar>
      {!profile.data ? profile.error ? <LoadError text={profile.error} onRetry={() => void profile.refresh()} /> : <Skeleton rows={4} />
        : !mine?.active ? <section className="meet-intro"><IonIcon icon={peopleCircleOutline} /><h2>Personas con tus mismos gustos</h2><p>Encuentra con quién entrenar, hacer amistad o ir a una carrera. Eliges qué mostrar y te sales cuando quieras.</p>
          <ul><li><IonIcon icon={shieldCheckmarkOutline} /><span>Sólo para mayores de 18. Ven tu edad si quieres, nunca tu fecha de nacimiento.</span></li><li><IonIcon icon={locationOutline} /><span>Tu zona es opcional y aproximada, de unos 10 km. Nadie ve dónde estás.</span></li><li><IonIcon icon={flagOutline} /><span>Nadie puede escribirte sin que aceptes su solicitud. Puedes reportar y bloquear.</span></li></ul>
          <button type="button" className="pill-button is-primary is-wide" onClick={() => setSheet('edit')}>{mine ? 'Volver a aparecer' : 'Empezar'}</button></section>
        : <><button type="button" className="social-share-row" onClick={() => setSheet('edit')}><span><strong>Así te encuentran</strong><small>{mine.interests.length ? mine.interests.slice(0, 3).map((item) => translate(MEET_INTERESTS[item])).join(', ') : 'Agrega tus gustos para mejores resultados.'}</small></span><b>Editar</b></button>
          {!people.data ? people.error ? <LoadError text={people.error} onRetry={() => void people.refresh()} /> : <Skeleton rows={4} /> : people.data.length ? <div className="meet-list">{people.data.map((person) => <PersonCard key={person.id} person={person} busy={busy === person.id} onOpen={() => router.push(`/social/persona/${person.id}`)} onConnect={() => void connect(person)} onReport={() => setReporting(person.id)} onHide={() => { drop(person.id); void networkApi.hide(person.id).catch(() => undefined); }} />)}</div>
            : <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={peopleCircleOutline} /></span><h2>{filtered ? 'Nadie con esos filtros' : 'Todavía no hay nadie más'}</h2><p>{filtered ? 'Prueba con un rango más amplio.' : 'Conforme se sume más gente la verás aquí.'}</p>{filtered && <button type="button" className="pill-button is-primary" onClick={() => setFilters({})}>Quitar filtros</button>}</section>}</>}
    </main></IonContent>
    <Sheet open={sheet === 'edit'} onClose={() => setSheet(null)}><EditMeet profile={mine} onSaved={saved} onClose={() => setSheet(null)} /></Sheet>
    <Sheet open={sheet === 'filters'} onClose={() => setSheet(null)}><Filters value={filters} hasZone={Boolean(mine?.zone)} onApply={(next) => { setFilters(next); setSheet(null); }} onClose={() => setSheet(null)} /></Sheet>
    {reporting && <ReportSheet open type="person" id={reporting} onClose={() => setReporting(null)} onDone={() => { drop(reporting); setReporting(null); say('Gracias por avisarnos. Ya no verás esto.'); }} />}{toast}</IonPage>;
}

function PersonCard({ person, busy, onOpen, onConnect, onReport, onHide }: { person: MeetPerson; busy: boolean; onOpen(): void; onConnect(): void; onReport(): void; onHide(): void }) {
  const rest = person.interests.filter((item) => !person.shared.includes(item));
  const facts = [person.age ? t`${person.age} años` : '', person.near === 'zone' ? 'En tu zona' : person.near === 'region' ? 'Cerca de tu zona' : ''].filter(Boolean);
  const sent = person.relation === 'requested';
  return <article className="meet-card"><header><button type="button" className="social-open" onClick={onOpen}><Avatar person={person} size={58} /><Name person={person}>{facts.length ? facts.map((fact, index) => <span key={fact}>{index > 0 && ' · '}<span>{fact}</span></span>) : undefined}</Name></button><button type="button" className="icon-button" aria-label={t`No mostrar a ${person.name}`} onClick={onHide}><IonIcon icon={closeOutline} /></button></header>
    {person.about && <p translate="no">{person.about}</p>}
    {(person.shared.length > 0 || rest.length > 0) && <div className="meet-tags">{person.shared.map((item) => <span className="is-shared" key={item}>{ALL[item]}</span>)}{rest.slice(0, 4).map((item) => <span key={item}>{MEET_INTERESTS[item]}</span>)}</div>}
    {person.looking.length > 0 && <small>Busca: {person.looking.map((item, index) => <span key={item}>{index > 0 && ', '}<span>{MEET_LOOKING[item]}</span></span>)}</small>}
    <footer><button type="button" className={`pill-button${sent ? '' : ' is-primary'}`} disabled={busy || sent} onClick={onConnect}>{busy ? <IonSpinner /> : sent ? 'Solicitud enviada' : 'Conectar'}</button><button type="button" className="icon-button" aria-label={t`Reportar a ${person.name}`} onClick={onReport}><IonIcon icon={flagOutline} /></button></footer></article>;
}

function EditMeet({ profile, onSaved, onClose }: { profile: MeetProfile | null; onSaved(profile: MeetProfile): void; onClose(): void }) {
  const [birthday, setBirthday] = useState('');
  const [showAge, setShowAge] = useState(profile?.showAge ?? true);
  const [about, setAbout] = useState(profile?.about ?? '');
  const [interests, setInterests] = useState<MeetInterest[]>(profile?.interests ?? []);
  const [goals, setGoals] = useState<MeetGoal[]>(profile?.goals ?? []);
  const [looking, setLooking] = useState<MeetLooking[]>(profile?.looking ?? []);
  const [zone, setZone] = useState<{ lat: number; lng: number } | null | undefined>(undefined);
  const [finding, setFinding] = useState(false);
  const { busy, error, setError, submit } = useSubmit();
  const hasZone = zone === undefined ? Boolean(profile?.zone) : zone !== null;
  const latest = useMemo(() => { const now = new Date(); return `${now.getFullYear() - ADULT}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; }, []);
  useEffect(() => setError(''), [birthday, setError]);
  const flipZone = async () => {
    if (hasZone) { setZone(null); return; }
    setFinding(true);
    setError('');
    try { setZone(await findZone()); } catch (reason) { setError(errorText(reason)); } finally { setFinding(false); }
  };
  const save = (active: boolean) => submit(async () => {
    if (!profile && (!birthday || ageOn(birthday) < ADULT)) throw new Error(birthday ? 'Esta sección es sólo para mayores de 18 años.' : 'Escribe tu fecha de nacimiento.');
    onSaved(await networkApi.saveMeet({ active, showAge, about: about.trim(), interests, goals, looking, ...(profile ? {} : { birthday }), ...(zone === undefined ? {} : { zone }) }));
  });
  const toggle = (label: string, hint: string, on: boolean, onClick: () => void, waiting = false) => <div className="settings-row"><span className="social-setting"><strong>{label}</strong><small>{hint}</small></span>{waiting ? <IonSpinner /> : <button type="button" role="switch" className="switch" aria-label={label} aria-checked={on} onClick={onClick}><i /></button>}</div>;
  return <SheetFrame title="Así te encuentran" onClose={onClose}><form className="meet-form" onSubmit={(event) => { event.preventDefault(); void save(true); }}>
    {!profile && <label className="field"><span>Fecha de nacimiento</span><input type="date" max={latest} value={birthday} onChange={(event) => setBirthday(event.target.value)} /><small>Sólo para confirmar que tienes 18 o más. No se muestra y después no se puede cambiar.</small></label>}
    <h3>¿Qué te gusta?</h3><Chips label="¿Qué te gusta?" values={MEET_INTERESTS} chosen={interests} max={12} onChange={setInterests} />
    <h3>¿Qué quieres lograr?</h3><Chips label="¿Qué quieres lograr?" values={MEET_GOALS} chosen={goals} max={6} onChange={setGoals} />
    <h3>¿Qué buscas?</h3><Chips label="¿Qué buscas?" values={MEET_LOOKING} chosen={looking} max={5} onChange={setLooking} />
    <label className="field"><span>Algo sobre ti (opcional)</span><textarea rows={2} maxLength={200} value={about} onChange={(event) => setAbout(event.target.value)} /></label>
    <div className="settings-group">{toggle('Mostrar mi edad', 'Si la ocultas, no sales cuando filtran por edad.', showAge, () => setShowAge(!showAge))}{toggle('Usar mi zona', 'Aproximada, de unos 10 km. Sirve para ver primero a gente cercana.', hasZone, () => void flipZone(), finding)}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide" disabled={busy || finding || !interests.length}>{busy ? <IonSpinner /> : profile?.active ? 'Guardar' : 'Aparecer'}</button>
    {!interests.length && <p className="social-note">Elige al menos un gusto.</p>}
    {profile?.active && <button type="button" className="text-button" disabled={busy} onClick={() => void save(false)}>Dejar de aparecer</button>}</form></SheetFrame>;
}

function Filters({ value, hasZone, onApply, onClose }: { value: MeetFilters; hasZone: boolean; onApply(filters: MeetFilters): void; onClose(): void }) {
  const [from, setFrom] = useState(value.from ? String(value.from) : '');
  const [to, setTo] = useState(value.to ? String(value.to) : '');
  const [near, setNear] = useState(Boolean(value.near));
  const [interest, setInterest] = useState<MeetInterest | undefined>(value.interest);
  const age = (text: string) => { const number = Math.round(Number(text)); return text && Number.isFinite(number) ? Math.min(99, Math.max(ADULT, number)) : undefined; };
  const apply = () => { const [low, high] = [age(from), age(to)]; onApply({ ...(low && high && low > high ? { from: high, to: low } : { ...(low ? { from: low } : {}), ...(high ? { to: high } : {}) }), ...(near && hasZone ? { near: true } : {}), ...(interest ? { interest } : {}) }); };
  return <SheetFrame title="Filtros" onClose={onClose}><form className="meet-form" onSubmit={(event) => { event.preventDefault(); apply(); }}>
    <h3>Edad</h3><div className="form-grid"><label className="field"><span>Desde</span><input inputMode="numeric" maxLength={2} placeholder="18" value={from} onChange={(event) => setFrom(event.target.value.replace(/\D/g, ''))} /></label><label className="field"><span>Hasta</span><input inputMode="numeric" maxLength={2} placeholder="99" value={to} onChange={(event) => setTo(event.target.value.replace(/\D/g, ''))} /></label></div>
    <h3>Gusto</h3><Chips label="Gusto" values={MEET_INTERESTS} chosen={interest ? [interest] : []} max={2} onChange={(next) => setInterest(next.find((item) => item !== interest))} />
    <div className="settings-group"><div className="settings-row"><span className="social-setting"><strong>Sólo gente cercana</strong><small>{hasZone ? 'Quienes también comparten su zona.' : 'Primero activa tu zona en «Así te encuentran».'}</small></span><button type="button" role="switch" className="switch" aria-label="Sólo gente cercana" aria-checked={near && hasZone} disabled={!hasZone} onClick={() => setNear(!near)}><i /></button></div></div>
    <button type="submit" className="pill-button is-primary is-wide">Ver personas</button><button type="button" className="text-button" onClick={() => onApply({})}>Quitar filtros</button></form></SheetFrame>;
}
