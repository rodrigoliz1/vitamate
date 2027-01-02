import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { IonAlert, IonContent, IonIcon, IonModal, IonPage, useIonRouter, useIonViewWillEnter } from '@ionic/react';
import { addOutline, calendarOutline, chevronForward, clipboardOutline, cloudOfflineOutline, downloadOutline, ribbonOutline, searchOutline } from 'ionicons/icons';
import { useLocation, useParams } from 'react-router-dom';
import { localDateKey, t, translate } from '@vitamate/domain';
import { dietAdherence, formDue, freeSlots, PRO_CONSENT_VERSION, scopesFor, trainingAdherence, type DietPlan, type FormQuestion, type InviteKey, type PatientLink, type PatientPlan, type ProAppointment, type ProCard, type ProForm, type ProKind, type ProScope, type TrainingPlan } from '@vitamate/domain/pro';
import type { VitamateSnapshot } from '../data/localRepository';
import { newId } from '../care/actions';
import { shareFile } from '../services/share';
import { NavBar, useToast } from '../social/page';
import { Segments, SheetFrame, useSubmit } from '../social/ui';
import { useToday } from '../state/today';
import { proApi } from './api';
import { clearProInvite, pendingProInvite, readInvite } from './invite';
import { dayText, KIND_LABEL, peekWish, takeWish } from './Managed';
import { dayAfter, ProIdentity, ScopeList, Talk, useLoad, whenText } from './ui';
import type { ProAccess } from './usePro';

const STATE: Record<ProAppointment['state'], string> = { requested: 'Esperando respuesta', proposed: 'Por confirmar', confirmed: 'Confirmada', cancelled: 'Cancelada', done: 'Realizada', missed: 'No se realizó' };
const open = (one: ProAppointment) => ['requested', 'proposed', 'confirmed'].includes(one.state) && Date.parse(one.ends) > Date.now();
const keyId = (key: InviteKey) => 'token' in key ? key.token : 'code' in key ? key.code : key.pro;

/** Antes de aceptar: quién es, para qué pide cada cosa y qué pasa después. Nada se comparte hasta tocar «Aceptar». */
function InviteSheet({ invite, onClose, onDone }: { invite: InviteKey; onClose(): void; onDone(state: 'active' | 'requested'): void }) {
  const { data, error, reload } = useLoad(() => proApi.look(invite), [keyId(invite)]);
  const [kinds, setKinds] = useState<ProKind[] | null>(null), [scopes, setScopes] = useState<ProScope[] | null>(null), [agree, setAgree] = useState(false);
  const { busy, error: problem, submit } = useSubmit();
  if (!data) return <SheetFrame title="Vincularte con un profesional" onClose={onClose}>{error ? <><p role="alert">{error}</p><button type="button" className="pill-button is-primary" onClick={() => void reload()}>Reintentar</button></> : <p role="status">Un momento…</p>}</SheetFrame>;
  const areas = kinds ?? data.kinds, allowed = new Set(scopesFor(areas).map(({ id }) => id));
  const shared = (scopes ?? data.scopes ?? scopesFor(areas).filter(({ on }) => on).map(({ id }) => id)).filter((id) => allowed.has(id));
  return <SheetFrame title="Vincularte con un profesional" onClose={onClose}><ProIdentity pro={data.pro} kinds={data.kinds} />
    {data.org && <p className="pro-note">{t`Te atiende desde ${data.org.name}.`}</p>}
    {data.linked ? <p>Ya tienes una solicitud o relación con este profesional.</p> : data.minor ? <p>Por ahora sólo mayores de 18 años pueden vincularse con un profesional.</p> : <form className="pro-talk" onSubmit={(event) => { event.preventDefault(); void submit(async () => { const { state } = await proApi.accept({ ...invite, kinds: areas, scopes: shared, agree: true, version: PRO_CONSENT_VERSION }); onDone(state); }); }}>
      {data.kinds.length > 1 && <><h3>¿Qué te va a llevar?</h3><div className="pro-chips">{data.kinds.map((kind) => <button type="button" key={kind} aria-pressed={areas.includes(kind)} onClick={() => { const next = areas.includes(kind) ? areas.filter((one) => one !== kind) : [...areas, kind]; if (next.length) setKinds(next); }}>{KIND_LABEL[kind]}</button>)}</div></>}
      <h3>¿Qué quieres compartir?</h3><p className="pro-note">Lo verá sólo este profesional, para preparar y dar seguimiento a tu plan. Puedes apagar lo que quieras: recibirás tu plan igual y lo cambias cuando quieras.</p>
      <ScopeList kinds={areas} value={shared} onChange={setScopes} />
      <label className="pro-agree"><input type="checkbox" checked={agree} onChange={({ target }) => setAgree(target.checked)} /><span>Acepto que este profesional use los datos que dejé encendidos para atenderme. VITAMATE no los vende ni los usa para otra cosa. Puedo terminar la relación en cualquier momento; el expediente que haga lo conserva y lo cuida mi profesional.</span></label>
      {problem && <p className="form-error" role="alert">{problem}</p>}
      <button type="submit" className="pill-button is-primary is-wide" disabled={!agree || busy}>{data.direct ? 'Aceptar y vincularme' : 'Enviar solicitud'}</button>
      <button type="button" className="text-button" onClick={onClose}>Ahora no</button></form>}</SheetFrame>;
}

function CodeSheet({ onClose, onCode }: { onClose(): void; onCode(key: InviteKey): void }) {
  const [value, setValue] = useState(''), [error, setError] = useState('');
  const go = (event: FormEvent) => {
    event.preventDefault();
    const text = value.trim(), token = /#([\w-]{20,60})$/.exec(text)?.[1] ?? (/^[\w-]{20,60}$/.test(text) ? text : undefined), code = (/\/profesional\/([a-z0-9]{6,12})$/i.exec(text)?.[1] ?? text).toLowerCase();
    if (token) onCode({ token }); else if (/^[a-z0-9]{6,12}$/.test(code)) onCode({ code }); else setError('Revisa el código o pega el enlace completo.');
  };
  return <SheetFrame title="Tengo una invitación" onClose={onClose}><form onSubmit={go}><label className="field"><span>Código o enlace</span><input autoCapitalize="none" autoCorrect="off" value={value} onChange={({ target }) => { setValue(target.value); setError(''); }} /></label><p className="pro-note">También puedes escanear el QR con la cámara de tu teléfono.</p>{error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="pill-button is-primary is-wide" disabled={!value.trim()}>Continuar</button></form></SheetFrame>;
}

function DirectorySheet({ onClose, onPick }: { onClose(): void; onPick(pro: ProCard): void }) {
  const [kind, setKind] = useState<'all' | ProKind>('all'), [modality, setModality] = useState(''), [text, setText] = useState(''), [asked, setAsked] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setAsked(text.trim()), 350); return () => window.clearTimeout(timer); }, [text]);
  const { data, error } = useLoad(() => proApi.directory({ ...(kind === 'all' ? {} : { kind }), ...(modality ? { modality } : {}), ...(asked ? { text: asked } : {}) }), [kind, modality, asked]);
  return <SheetFrame title="Buscar profesionales" onClose={onClose}><p className="pro-note">Aparecen sólo quienes lo pidieron y cuyas credenciales revisamos. El orden no se vende.</p>
    <Segments<'all' | ProKind> label="Especialidad" value={kind} onChange={setKind} options={[{ value: 'all', label: 'Todos' }, { value: 'nutrition', label: 'Nutrición' }, { value: 'training', label: 'Entrenamiento' }]} />
    <label className="field"><span>Ciudad, nombre o enfoque</span><input value={text} maxLength={60} onChange={({ target }) => setText(target.value)} /></label>
    <div className="pro-chips">{([['', 'Cualquier modalidad'], ['remote', 'En línea'], ['in_person', 'Presencial']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={modality === value} onClick={() => setModality(value)}>{label}</button>)}</div>
    {error && <p role="alert">{error}</p>}{data && !data.people.length && <p>Todavía no hay profesionales con esos datos. Si ya tienes el tuyo, pídele su invitación.</p>}
    {data && data.people.length > 0 && <div className="settings-group">{data.people.map((pro) => <button type="button" className="pro-row" key={pro.id} onClick={() => onPick(pro)}><i><IonIcon icon={ribbonOutline} /></i><span><strong translate="no">{pro.card.name}</strong><small>{pro.kinds.map((one) => translate(KIND_LABEL[one])).join(' · ')}{pro.card.city ? ` · ${pro.card.city}` : ''}{pro.card.languages?.length ? ` · ${pro.card.languages.join(', ')}` : ''}</small></span><IonIcon icon={chevronForward} /></button>)}</div>}</SheetFrame>;
}

/** Cuestionario breve. Ninguna respuesta se califica y se puede dejar en blanco. */
function FormSheet({ form, onClose, onSend }: { form: ProForm; onClose(): void; onSend(answers: Record<string, string | number | boolean>): Promise<void> }) {
  const [answers, setAnswers] = useState<Record<string, string | number | boolean>>({}), { busy, error, submit } = useSubmit();
  const put = (id: string, value: string | number | boolean) => setAnswers((now) => ({ ...now, [id]: value }));
  const field = (one: FormQuestion) => one.type === 'scale' ? <div className="pro-scale">{[1, 2, 3, 4, 5].map((value) => <button type="button" key={value} aria-pressed={answers[one.id] === value} onClick={() => put(one.id, value)}>{value}</button>)}</div>
    : one.type === 'yesno' ? <div className="pro-chips">{([[true, 'Sí'], [false, 'No']] as const).map(([value, label]) => <button type="button" key={label} aria-pressed={answers[one.id] === value} onClick={() => put(one.id, value)}>{label}</button>)}</div>
    : one.type === 'choice' ? <div className="pro-chips">{one.options?.map((option) => <button type="button" key={option} aria-pressed={answers[one.id] === option} onClick={() => put(one.id, option)}><span translate="no">{option}</span></button>)}</div>
    : one.type === 'number' ? <input type="number" inputMode="decimal" aria-label={one.label} value={String(answers[one.id] ?? '')} onChange={({ target }) => setAnswers((now) => { const { [one.id]: _gone, ...rest } = now; return target.value === '' ? rest : { ...rest, [one.id]: Number(target.value) }; })} />
    : <textarea rows={3} maxLength={1000} aria-label={one.label} value={String(answers[one.id] ?? '')} onChange={({ target }) => put(one.id, target.value)} />;
  return <SheetFrame title={form.title} onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); void submit(() => onSend(Object.fromEntries(Object.entries(answers).filter(([, value]) => value !== '')))); }}><p className="pro-note">No hay respuestas correctas. Deja en blanco lo que prefieras no contestar.</p>{form.questions.map((one) => <fieldset className="pro-question" key={one.id}><legend translate="no">{one.label}</legend>{field(one)}{one.type === 'scale' && <small className="pro-note">1 es muy bajo, 5 es muy bueno</small>}</fieldset>)}{error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="pill-button is-primary is-wide" disabled={busy || !Object.keys(answers).length}>Enviar</button></form></SheetFrame>;
}

function BookSheet({ link, onClose, onSend }: { link: PatientLink; onClose(): void; onSend(starts: string, minutes: number, modality: 'in_person' | 'remote', note: string): Promise<void> }) {
  const { data, error } = useLoad(() => proApi.busy({ id: link.id }), [link.id]), places = link.pro.card.modality?.length ? link.pro.card.modality : (['in_person', 'remote'] as const);
  const [day, setDay] = useState(() => [1, 2, 3, 4, 5, 6, 7].map((ahead) => dayAfter(ahead)).find((one) => link.hours?.days.includes((new Date(`${one}T12:00:00Z`).getUTCDay() + 6) % 7)) ?? dayAfter(1)), [pick, setPick] = useState(''), [time, setTime] = useState('10:00'), [modality, setModality] = useState<'in_person' | 'remote'>(places[0]), [note, setNote] = useState(''), { busy, error: problem, submit } = useSubmit();
  const hours = data?.hours ?? null, slots = useMemo(() => hours ? freeSlots(hours, data!.busy, day) : [], [hours, data, day]), starts = hours ? pick : new Date(`${day}T${time}`).toISOString();
  return <SheetFrame title="Pedir una cita" onClose={onClose}>{error && <p role="alert">{error}</p>}{data && <form onSubmit={(event) => { event.preventDefault(); void submit(() => onSend(starts, hours?.minutes ?? 60, modality, note.trim())); }}>
    <label className="field"><span>Día</span><input type="date" min={localDateKey()} max={dayAfter(90)} value={day} onChange={({ target }) => { if (target.value) { setDay(target.value); setPick(''); } }} /></label>
    {hours ? slots.length ? <div className="pro-slots" role="group" aria-label="Horario">{slots.map((at) => <button type="button" key={at} aria-pressed={pick === at} onClick={() => setPick(at)}>{new Date(at).toTimeString().slice(0, 5)}</button>)}</div> : <p>Ese día no hay horarios libres. Prueba con otro.</p> : <label className="field"><span>Hora</span><input type="time" value={time} onChange={({ target }) => setTime(target.value || '10:00')} /></label>}
    {places.length > 1 && <div className="pro-chips">{places.map((one) => <button type="button" key={one} aria-pressed={modality === one} onClick={() => setModality(one)}>{one === 'remote' ? 'En línea' : 'Presencial'}</button>)}</div>}
    <label className="field"><span>Nota (opcional)</span><input maxLength={300} value={note} onChange={({ target }) => setNote(target.value)} /></label><p className="pro-note">Se muestra en la hora de tu teléfono. Queda como solicitud hasta que te la confirmen.</p>
    {problem && <p className="form-error" role="alert">{problem}</p>}<button type="submit" className="pill-button is-primary is-wide" disabled={busy || !starts}>Enviar solicitud</button></form>}</SheetFrame>;
}

function Appointment({ one, link, pro, say }: { one: ProAppointment; link?: PatientLink; pro: ProAccess; say(text: string): void }) {
  const [asking, setAsking] = useState(false), waiting = pro.queue.some(({ call, body }) => call === 'appointment' && body.id === one.id);
  const set = (state: 'confirmed' | 'cancelled') => void pro.send('appointment', { id: one.id, state }).then(() => say(state === 'confirmed' ? 'Cita confirmada.' : 'Cita cancelada.'));
  return <article className="pro-card"><header><h3>{whenText(one.starts)}</h3><small>{waiting ? 'Por enviar' : STATE[one.state]}</small></header><p className="pro-note"><span>{link && <span translate="no">{link.pro.card.name} · </span>}{one.modality === 'remote' ? 'En línea' : 'Presencial'} · {Math.round((Date.parse(one.ends) - Date.parse(one.starts)) / 60_000)} min</span></p>{one.note && <p className="pro-pre" translate="no">{one.note}</p>}
    {open(one) && !waiting && <div className="pro-actions">{one.state === 'proposed' && <button type="button" className="pill-button is-primary" onClick={() => set('confirmed')}>Confirmar</button>}<button type="button" className="pill-button" onClick={() => setAsking(true)}>Cancelar cita</button></div>}
    <IonAlert isOpen={asking} onDidDismiss={() => setAsking(false)} header="¿Cancelar la cita?" buttons={[{ text: 'Conservar', role: 'cancel' }, { text: 'Cancelar cita', role: 'destructive', handler: () => set('cancelled') }]} /></article>;
}

/** Todos los datos del plan vigente: autor, fechas, versión y si se está siguiendo. La persona decide siempre. */
function PlanCard({ plan, link, snapshot, pro, say }: { plan: PatientPlan; link: PatientLink; snapshot: VitamateSnapshot; pro: ProAccess; say(text: string): void }) {
  const router = useIonRouter(), today = useToday(), { busy, error, submit } = useSubmit(), [asking, setAsking] = useState(false);
  const other = pro.mine.plans.find((one) => one.kind === plan.kind && one.state === 'active' && one.id !== plan.id);
  const kept = useMemo(() => { const from = dayAfter(-7, today), to = dayAfter(-1, today); return plan.state !== 'active' ? null : plan.kind === 'nutrition' ? dietAdherence(plan as PatientPlan<DietPlan>, snapshot.meals, from, to) : trainingAdherence(plan as PatientPlan<TrainingPlan>, snapshot.workoutSessions, from, to); }, [plan, snapshot.meals, snapshot.workoutSessions, today]);
  const follow = (on: boolean) => void submit(async () => { await proApi.follow({ id: plan.id, follow: on }); await pro.refresh(); say(on ? 'Ahora sigues este plan.' : 'Volviste a tu propio plan. Puedes retomarlo cuando quieras.'); });
  return <article className="pro-card"><header><h3 translate="no">{plan.title}</h3><small>{plan.state === 'active' ? today < plan.starts ? 'Empieza pronto' : plan.ends && today > plan.ends ? 'Terminó' : 'Lo estás siguiendo' : plan.state === 'offered' ? 'Nuevo' : 'En pausa'}</small></header>
    <dl><dt>Tipo</dt><dd>{KIND_LABEL[plan.kind]}</dd><dt>Autor</dt><dd translate="no">{plan.author}</dd><dt>Publicado</dt><dd>{dayText(plan.publishedAt)}</dd><dt>Vigencia</dt><dd>{dayText(plan.starts)} – {plan.ends ? dayText(plan.ends) : 'sin fecha de término'}</dd><dt>Versión</dt><dd>{plan.version}</dd>{plan.reviewOn && <><dt>Próxima revisión</dt><dd>{dayText(plan.reviewOn)}</dd></>}</dl>
    {plan.value.notes && <details><summary>Indicaciones</summary><p className="pro-pre" translate="no">{plan.value.notes}</p></details>}
    {kept && kept.planned > 0 && <p className="pro-note">{plan.kind === 'nutrition' ? t`Últimos siete días: ${kept.done} de ${kept.planned} comidas del plan con registro.` : t`Últimos siete días: ${kept.done} de ${kept.planned} sesiones con registro.`}</p>}
    {plan.state !== 'active' && other && <p className="pro-note">{t`Al seguirlo, «${other.title}» queda en pausa.`}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {link.state === 'active' && <div className="pro-actions">{plan.state === 'active' ? <><button type="button" className="pill-button is-primary" onClick={() => router.push(plan.kind === 'nutrition' ? '/plan-semanal' : '/entrenar')}>{plan.kind === 'nutrition' ? 'Ver mi semana' : 'Ver mi rutina'}</button><button type="button" className="pill-button" disabled={busy} onClick={() => setAsking(true)}>Dejar de seguirlo</button></> : <button type="button" className="pill-button is-primary" disabled={busy} onClick={() => follow(true)}>{plan.state === 'offered' ? 'Seguir este plan' : 'Retomarlo'}</button>}</div>}
    <IonAlert isOpen={asking} onDidDismiss={() => setAsking(false)} header="¿Dejar de seguir este plan?" message="Regresas a tu propio plan. La relación con tu profesional y tus mensajes siguen igual." buttons={[{ text: 'Conservar', role: 'cancel' }, { text: 'Dejar de seguirlo', handler: () => follow(false) }]} /></article>;
}

const Offline = ({ pro }: { pro: ProAccess }) => <>{pro.rejected && <p className="form-error" role="alert">{pro.rejected} <button type="button" className="text-button" onClick={pro.dismissRejected}>Entendido</button></p>}{pro.queue.length > 0 && !pro.syncing && <p className="pro-note"><IonIcon icon={cloudOfflineOutline} /> {pro.queue.length === 1 ? 'Hay 1 envío esperando conexión.' : t`Hay ${pro.queue.length} envíos esperando conexión.`}</p>}</>;

export function MyProsPage({ pro, snapshot }: { pro: ProAccess; snapshot: VitamateSnapshot }) {
  const router = useIonRouter(), location = useLocation(), today = useToday(), [say, toast] = useToast();
  const [sheet, setSheet] = useState<'code' | 'search' | null>(null), [invite, setInvite] = useState<InviteKey | null>(null), [form, setForm] = useState<ProForm | null>(null), { busy, error, submit } = useSubmit();
  const { mine } = pro, refresh = pro.refresh;
  const look = () => { const key = readInvite(new URLSearchParams(window.location.search)) ?? pendingProInvite(); if (key && window.location.pathname === '/mis-profesionales') { setInvite(key); if (window.location.search) window.history.replaceState({}, '', '/mis-profesionales'); } };
  useEffect(look, [location.pathname, location.search]);
  useIonViewWillEnter(() => { void refresh(); });
  // Los avisos se dan por vistos al abrir esta pantalla.
  useEffect(() => { if (mine.unseen.length && window.location.pathname === '/mis-profesionales') void proApi.seen({ side: 'patient' }).catch(() => undefined); }, [mine.unseen.length]);
  const active = mine.links.filter(({ state }) => state !== 'ended'), past = mine.links.filter(({ state }) => state === 'ended'), linkOf = (id: string) => mine.links.find((one) => one.id === id);
  const due = mine.forms.filter((one) => formDue(one, today) && !pro.queue.some(({ call, body }) => call === 'answer' && body.form === one.id)), dates = mine.appointments.filter(open).sort((a, b) => a.starts.localeCompare(b.starts)), offered = mine.plans.filter(({ state }) => state === 'offered');
  const close = () => { clearProInvite(); setInvite(null); };
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page care-page pro-page">
    <NavBar title="Mis profesionales" back="/cuenta"><button type="button" aria-label="Tengo una invitación" onClick={() => setSheet('code')}><IonIcon icon={addOutline} /></button></NavBar>
    <Offline pro={pro} />
    {offered.map((plan) => { const link = linkOf(plan.link); return link && <PlanCard key={plan.id} plan={plan} link={link} snapshot={snapshot} pro={pro} say={say} />; })}
    {due.length > 0 && <section><h2>Por contestar</h2><div className="settings-group">{due.map((one) => <button type="button" className="pro-row" key={one.id} onClick={() => setForm(one)}><i><IonIcon icon={clipboardOutline} /></i><span><strong translate="no">{one.title}</strong><small translate="no">{linkOf(one.link)?.pro.card.name}</small></span><IonIcon icon={chevronForward} /></button>)}</div></section>}
    {active.length > 0 ? <section><h2>Te atienden</h2><div className="settings-group">{active.map((link) => <button type="button" className="pro-row" key={link.id} onClick={() => router.push(`/mis-profesionales/${link.id}`)}><i><IonIcon icon={ribbonOutline} /></i><span><strong translate="no">{link.pro.card.name}</strong><small>{link.state === 'requested' ? 'Solicitud enviada' : link.kinds.map((kind) => translate(KIND_LABEL[kind])).join(' · ')}</small></span>{link.unread > 0 && <b aria-label={t`${link.unread} sin leer`}>{link.unread}</b>}<IonIcon icon={chevronForward} /></button>)}</div></section>
      : <section className="care-empty"><i className="habit-icon tone-0"><IonIcon icon={ribbonOutline} /></i><h2>Tu nutriólogo y tu entrenador, aquí</h2><p>Si te atiende un profesional que usa VITAMATE PRO, sus planes aparecen en tu app y tú registras lo que de verdad hiciste.</p><button type="button" className="pill-button is-primary" onClick={() => setSheet('code')}>Tengo una invitación</button></section>}
    {dates.length > 0 && <section><h2>Próximas citas</h2>{dates.map((one) => <Appointment key={one.id} one={one} link={linkOf(one.link)} pro={pro} say={say} />)}</section>}
    <section><div className="settings-group"><button type="button" className="pro-row" onClick={() => setSheet('search')}><i><IonIcon icon={searchOutline} /></i><span><strong>Buscar profesionales</strong><small>Sólo con credenciales revisadas</small></span><IonIcon icon={chevronForward} /></button>
      {mine.links.length > 0 && <button type="button" className="pro-row" disabled={busy} onClick={() => void submit(async () => { await shareFile('vitamate-mis-profesionales.json', JSON.stringify(await proApi.exportAll(), null, 2)); })}><i><IonIcon icon={downloadOutline} /></i><span><strong>Llevarme mis datos</strong><small>Permisos, planes, respuestas y lo que te han compartido</small></span></button>}
      <button type="button" className="pro-row" onClick={() => router.push('/pro')}><i><IonIcon icon={calendarOutline} /></i><span><strong>Soy profesional</strong><small>Abre tu consulta o regístrate</small></span><IonIcon icon={chevronForward} /></button></div>{error && <p className="form-error" role="alert">{error}</p>}</section>
    {past.length > 0 && <section><h2>Anteriores</h2><div className="settings-group">{past.map((link) => <button type="button" className="pro-row" key={link.id} onClick={() => router.push(`/mis-profesionales/${link.id}`)}><span><strong translate="no">{link.pro.card.name}</strong><small>{link.endedAt ? t`Terminó el ${dayText(link.endedAt)}` : 'Terminó'}</small></span><IonIcon icon={chevronForward} /></button>)}</div></section>}
    <p className="social-note">Tú decides qué ve cada quien y puedes cambiarlo cuando quieras. Para ejercer tus derechos de acceso, rectificación, cancelación u oposición escribe a privacidad@vitamate.mx.</p>
  </main></IonContent>
    <IonModal isOpen={sheet !== null} onDidDismiss={() => setSheet(null)}>{sheet === 'code' ? <CodeSheet onClose={() => setSheet(null)} onCode={(key) => { setSheet(null); setInvite(key); }} /> : sheet === 'search' ? <DirectorySheet onClose={() => setSheet(null)} onPick={(one) => { setSheet(null); setInvite({ pro: one.id }); }} /> : null}</IonModal>
    <IonModal isOpen={Boolean(invite)} onDidDismiss={close}>{invite && <InviteSheet invite={invite} onClose={close} onDone={(state) => { close(); void refresh(); say(state === 'active' ? 'Listo, ya están vinculados.' : 'Solicitud enviada. Te avisamos cuando responda.'); }} />}</IonModal>
    <IonModal isOpen={Boolean(form)} onDidDismiss={() => setForm(null)}>{form && <FormSheet form={form} onClose={() => setForm(null)} onSend={async (answers) => { await pro.send('answer', { id: newId(), form: form.id, day: localDateKey(), answers }); setForm(null); say('Gracias. Tu profesional lo verá.'); }} />}</IonModal>{toast}</IonPage>;
}

type Tab = 'plans' | 'talk' | 'dates' | 'data';
export function MyProPage({ pro, snapshot }: { pro: ProAccess; snapshot: VitamateSnapshot }) {
  const { id } = useParams<{ id: string }>(), router = useIonRouter(), [say, toast] = useToast(), link = pro.mine.links.find((one) => one.id === id);
  const [wish, setWish] = useState(() => peekWish(id)), [tab, setTab] = useState<Tab>(wish || link?.unread ? 'talk' : 'plans'), [booking, setBooking] = useState(false), [ending, setEnding] = useState(false), [scopes, setScopes] = useState<ProScope[] | null>(null), { busy, error, submit } = useSubmit();
  // Se lee al pintar y se suelta después: React puede pintar dos veces antes de mostrar.
  useEffect(() => { takeWish(id); }, [id]);
  useIonViewWillEnter(() => { const next = takeWish(id); if (next) { setWish(next); setTab('talk'); } void pro.refresh(); });
  if (!link) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page care-page"><NavBar title="Profesional" back="/mis-profesionales" /><p>{pro.loaded && !pro.syncing ? 'No encontramos esta relación.' : 'Un momento…'}</p></main></IonContent></IonPage>;
  const on = link.state === 'active', plans = pro.mine.plans.filter((one) => one.link === id), dates = pro.mine.appointments.filter((one) => one.link === id).sort((a, b) => b.starts.localeCompare(a.starts)), shared = scopes ?? link.scopes;
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page care-page pro-page"><NavBar title="Profesional" back="/mis-profesionales" /><ProIdentity pro={link.pro} kinds={link.kinds} /><Offline pro={pro} />
    {link.state === 'requested' ? <p>Tu solicitud está esperando respuesta. Todavía no se comparte nada.</p> : <Segments<Tab> label="Secciones" value={tab} onChange={setTab} options={[{ value: 'plans', label: 'Planes' }, { value: 'talk', label: 'Mensajes', count: link.unread }, { value: 'dates', label: 'Citas' }, { value: 'data', label: 'Mis datos' }]} />}
    {link.state !== 'requested' && tab === 'plans' && <section>{plans.map((plan) => <PlanCard key={plan.id} plan={plan} link={link} snapshot={snapshot} pro={pro} say={say} />)}{!plans.length && <p>{on ? 'Todavía no hay un plan publicado. Te avisamos cuando llegue.' : 'No quedan planes vigentes. Los anteriores están en «Llevarme mis datos».'}</p>}</section>}
    {link.state !== 'requested' && tab === 'talk' && <Talk key={wish ? `${wish.plan}${wish.text}` : id} id={id} queue={pro.queue} start={wish?.text} plan={wish?.plan} onSend={(body) => pro.send('message', body)} />}
    {link.state !== 'requested' && tab === 'dates' && <section>{on && <button type="button" className="pill-button is-primary" onClick={() => setBooking(true)}>Pedir una cita</button>}{dates.map((one) => <Appointment key={one.id} one={one} pro={pro} say={say} />)}{!dates.length && <p>Aquí aparecerán tus citas.</p>}</section>}
    {(tab === 'data' || link.state === 'requested') && <section>{on && <><h2>Lo que compartes</h2><p className="pro-note">{link.startedAt ? t`Vinculados desde el ${dayText(link.startedAt)}. Apagar algo no cambia tu plan.` : ''}</p><ScopeList kinds={link.kinds} value={shared} onChange={(next) => { setScopes(next); void submit(async () => { try { await proApi.share({ id, scopes: next, version: PRO_CONSENT_VERSION }); await pro.refresh(); say('Permisos actualizados.'); } finally { setScopes(null); } }); }} /></>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {link.state !== 'ended' ? <button type="button" className="text-button is-danger" disabled={busy} onClick={() => setEnding(true)}>{on ? 'Terminar la relación' : 'Retirar mi solicitud'}</button> : <p>Ya no puede ver tus datos ni publicar planes. Conserva el expediente que hizo contigo y tú, tu historial.</p>}</section>}
  </main></IonContent>
    <IonModal isOpen={booking} onDidDismiss={() => setBooking(false)}>{booking && <BookSheet link={link} onClose={() => setBooking(false)} onSend={async (starts, minutes, modality, note) => { await pro.send('appointment', { id: newId(), link: id, state: 'requested', starts, minutes, modality, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(note ? { note } : {}) }); setBooking(false); say('Solicitud de cita enviada.'); }} />}</IonModal>
    <IonAlert isOpen={ending} onDidDismiss={() => setEnding(false)} header={on ? '¿Terminar la relación?' : '¿Retirar tu solicitud?'} message={on ? 'Deja de ver tus datos desde ahora y sus planes dejan de aplicarse. Conservas tu historial. Tu profesional se queda con el expediente que hizo y responde por cuidarlo.' : 'No se compartió nada.'} buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: on ? 'Terminar' : 'Retirar', role: 'destructive', handler: () => void submit(async () => { await proApi.unlink({ id }); await pro.refresh(); router.push('/mis-profesionales', 'back'); }) }]} />{toast}</IonPage>;
}
