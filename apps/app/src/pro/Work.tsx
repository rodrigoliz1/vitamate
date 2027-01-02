import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, useIonRouter, useIonViewDidLeave, useIonViewWillEnter } from '@ionic/react';
import { chevronForward, copyOutline, desktopOutline, keyOutline, lockClosedOutline, ribbonOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { localDateKey, t, translate } from '@vitamate/domain';
import { dietAdherence, dietDayTotals, dietWarnings, optionTotals, resize, trainingAdherence, type AgendaItem, type DietPlan, type PatientPlan, type PatientRow, type PlanFull, type PlanSummary, type ProMe, type ProState, type TrainingPlan } from '@vitamate/domain/pro';
import { shieldScreen } from '../cycle/disk';
import { openLink } from '../services/openLink';
import { supabase } from '../services/supabase';
import { NavBar, useToast } from '../social/page';
import { Segments, useSubmit } from '../social/ui';
import { proApi } from './api';
import { dayText, KIND_LABEL } from './Managed';
import { dayAfter, Talk, useLoad, whenText } from './ui';

/** Dirección del portal web. Sin ella no se inventa una: se explica dónde se hace. */
const PORTAL = (import.meta.env.VITE_PRO_URL as string | undefined)?.trim() ?? '';
const STATE: Record<ProState, [string, string]> = {
  draft: ['Tu registro está a medias', 'Termínalo en el portal web: datos, documentos y cédula o certificación.'], pending: ['Tu registro está en espera', 'Lo revisa una persona. Te avisamos en cuanto haya respuesta.'],
  review: ['Estamos revisando tus documentos', 'Lo revisa una persona. Te avisamos en cuanto haya respuesta.'], rejected: ['No pudimos verificar tu registro', 'Revisa el motivo y corrígelo en el portal web.'], suspended: ['Tu cuenta profesional está suspendida', 'Escríbenos a soporte@vitamate.mx.'], verified: ['', ''],
};

// El PDF sólo se carga cuando alguien lo pide.
const ExportCase = lazy(() => import('./Exit').then((all) => ({ default: all.ExportCase })));

/** Segundo paso con la misma cuenta: no cierra sesión ni pide la contraseña otra vez. */
export function SecondStep({ onDone }: { onDone(): void }) {
  const [factor, setFactor] = useState<{ id: string; uri?: string; secret?: string } | null>(null), [ready, setReady] = useState(false), [code, setCode] = useState(''), { busy, error, submit } = useSubmit();
  useEffect(() => { void supabase?.auth.mfa.listFactors().then(({ data }) => { const known = data?.totp[0]; if (known) setFactor({ id: known.id }); setReady(true); }); }, []);
  const start = () => void submit(async () => {
    const { data: old } = await supabase!.auth.mfa.listFactors();
    for (const one of old?.all ?? []) if (one.status !== 'verified') await supabase!.auth.mfa.unenroll({ factorId: one.id });
    const { data, error: problem } = await supabase!.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'VITAMATE PRO' });
    if (problem) throw new Error('No pudimos preparar el segundo paso. Inténtalo de nuevo.');
    setFactor({ id: data.id, uri: data.totp.uri, secret: data.totp.secret });
  });
  const check = (event: FormEvent) => { event.preventDefault(); void submit(async () => { const { error: problem } = await supabase!.auth.mfa.challengeAndVerify({ factorId: factor!.id, code }); if (problem) { setCode(''); throw new Error('Ese código no coincide. Usa el más reciente.'); } onDone(); }); };
  if (!ready) return <p role="status">Un momento…</p>;
  if (!factor) return <section className="care-empty"><i className="habit-icon tone-4"><IonIcon icon={lockClosedOutline} /></i><h2>Protege tu cuenta profesional</h2><p>Aquí verás información de otras personas. Por eso pedimos un código de una app como Contraseñas de iPhone.</p><button type="button" className="pill-button is-primary" disabled={busy} onClick={start}>Configurar</button>{error && <p className="form-error" role="alert">{error}</p>}</section>;
  return <form className="pro-card" onSubmit={check}><h3>Confirma que eres tú</h3>{factor.uri ? <><p>Agrega esta cuenta a tu app de códigos y escribe los 6 números que te dé.</p><div className="pro-actions"><a className="pill-button is-primary" href={factor.uri}><IonIcon icon={keyOutline} /> Abrir en Contraseñas</a><button type="button" className="pill-button" onClick={() => void navigator.clipboard.writeText(factor.secret!).catch(() => undefined)}><IonIcon icon={copyOutline} /> Copiar clave</button></div></> : <p>Escribe el código de 6 números de tu app de códigos.</p>}
    <input className="pro-code" aria-label="Código" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={({ target }) => setCode(target.value.replace(/\D/g, '').slice(0, 6))} />{error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="pill-button is-primary is-wide" disabled={busy || code.length < 6}>Continuar</button></form>;
}

/** Sin cuenta verificada y segundo paso no se pide ni un dato de pacientes. La base lo comprueba otra vez en cada llamada. */
function Door({ title, back, children }: { title: string; back: string; children(me: ProMe): ReactNode }) {
  const { data: me, error, reload } = useLoad(() => proApi.me(), []);
  useIonViewWillEnter(() => { shieldScreen(true); void reload(); });
  useIonViewDidLeave(() => shieldScreen(false));
  useEffect(() => { shieldScreen(true); return () => shieldScreen(false); }, []);
  const state = me?.profile?.state, portal = PORTAL ? <button type="button" className="pill-button is-primary" onClick={() => openLink(PORTAL)}>Abrir el portal web</button> : <p className="pro-note"><IonIcon icon={desktopOutline} /> El registro se hace desde una computadora, en el portal web de VITAMATE PRO, con esta misma cuenta.</p>;
  return <IonPage className="app-page"><IonContent fullscreen><IonRefresher slot="fixed" onIonRefresh={({ detail }) => void reload().finally(() => detail.complete())}><IonRefresherContent /></IonRefresher><main className="page-shell sub-page care-page pro-page"><NavBar title={title} back={back} />
    {!me ? <p role="status">{error || 'Un momento…'}</p> : !me.profile ? <section className="care-empty"><i className="habit-icon tone-0"><IonIcon icon={ribbonOutline} /></i><h2>VITAMATE PRO</h2><p>Para nutriólogos y entrenadores: invita a tus pacientes, prepara sus planes y da seguimiento. Revisamos tu cédula o certificación antes de activarte.</p>{portal}</section>
      : state !== 'verified' ? <section className="care-empty"><i className="habit-icon tone-0"><IonIcon icon={ribbonOutline} /></i><h2>{STATE[state!][0]}</h2><p>{STATE[state!][1]}</p>{me.profile.reason && <p translate="no">{me.profile.reason}</p>}{state !== 'suspended' && portal}</section>
      : !me.secure ? <SecondStep onDone={() => void reload()} /> : children(me)}</main></IonContent></IonPage>;
}

export function ProWorkPage() { return <Door title="Mi consulta" back="/cuenta">{() => <Work />}</Door>; }
function Work() {
  const router = useIonRouter(), [say, toast] = useToast(), [tab, setTab] = useState<'people' | 'agenda'>('people'), [text, setText] = useState(''), { busy, error: problem, submit } = useSubmit();
  const { data, error, reload } = useLoad(async () => { const from = new Date(), to = new Date(Date.now() + 14 * 86_400_000); from.setHours(0, 0, 0, 0); const [patients, agenda, board] = await Promise.all([proApi.patients(), proApi.agenda({ from: from.toISOString(), to: to.toISOString() }), proApi.dashboard()]); return { people: patients.patients, dates: agenda.appointments, board }; }, []);
  useIonViewWillEnter(() => { void reload(); });
  useEffect(() => { if (data?.board.notices.some(({ seen }) => !seen)) void proApi.seen({ side: 'pro' }).catch(() => undefined); }, [data]);
  if (!data) return <p role="status">{error || 'Un momento…'}</p>;
  const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), active = data.people.filter((one) => one.state === 'active' && plain(one.name ?? '').includes(plain(text.trim()))), asked = data.people.filter((one) => one.state === 'requested');
  const today = localDateKey(), dates = data.dates.filter((one) => ['requested', 'proposed', 'confirmed'].includes(one.state)).sort((a, b) => a.starts.localeCompare(b.starts)), now = dates.filter((one) => localDateKey(new Date(one.starts)) === today).length;
  const attention = (one: PatientRow) => one.unread + one.requests, sorted = [...active].sort((a, b) => attention(b) - attention(a) || (a.name ?? '').localeCompare(b.name ?? '', 'es'));
  const set = (one: AgendaItem, state: 'confirmed' | 'cancelled' | 'done' | 'missed') => void submit(async () => { await proApi.appointment({ id: one.id, state }); await reload(); say('Cita actualizada.'); });
  return <><p className="pro-note">{t`${data.people.filter(({ state }) => state === 'active').length} pacientes · ${now} citas hoy · ${data.board.proposals.length} propuestas por revisar`}</p>
    {problem && <p className="form-error" role="alert">{problem}</p>}
    {asked.map((one) => <article className="pro-card" key={one.id}><header><h3 translate="no">{one.name ?? '—'}</h3><small>Solicitud</small></header><p className="pro-note">{one.kinds.map((kind) => translate(KIND_LABEL[kind])).join(' · ')}</p><div className="pro-actions"><button type="button" className="pill-button is-primary" disabled={busy} onClick={() => void submit(async () => { await proApi.answerRequest({ id: one.id, accept: true }); await reload(); say('Paciente vinculado.'); })}>Aceptar</button><button type="button" className="pill-button" disabled={busy} onClick={() => void submit(async () => { await proApi.answerRequest({ id: one.id, accept: false }); await reload(); })}>Rechazar</button></div></article>)}
    <Segments<'people' | 'agenda'> label="Secciones" value={tab} onChange={setTab} options={[{ value: 'people', label: 'Pacientes' }, { value: 'agenda', label: 'Agenda', count: dates.filter(({ state }) => state === 'requested').length }]} />
    {tab === 'people' ? <section>{data.people.length > 6 && <label className="field"><span>Buscar</span><input type="search" value={text} onChange={({ target }) => setText(target.value)} /></label>}
      {sorted.length ? <div className="settings-group">{sorted.map((one) => <button type="button" className="pro-row" key={one.id} onClick={() => router.push(`/pro/${one.id}`)}><span><strong translate="no">{one.name ?? '—'}</strong><small>{one.plans.some(({ pending }) => pending) ? 'Plan con cambios sin publicar' : one.next ? t`Cita: ${whenText(one.next)}` : one.plans.some(({ state }) => state === 'active') ? 'Plan vigente' : 'Sin plan vigente'}</small></span>{attention(one) > 0 && <b>{attention(one)}</b>}<IonIcon icon={chevronForward} /></button>)}</div> : <p>{text ? 'Nadie coincide con esa búsqueda.' : 'Invita a tus pacientes desde el portal web.'}</p>}</section>
      : <section>{dates.map((one) => <article className="pro-card" key={one.id}><header><h3>{whenText(one.starts)}</h3><small>{one.state === 'requested' ? 'Por confirmar' : one.state === 'proposed' ? 'Propuesta' : 'Confirmada'}</small></header><p><span translate="no">{one.name}</span> · {one.modality === 'remote' ? 'En línea' : 'Presencial'}</p>{one.note && <p className="pro-pre" translate="no">{one.note}</p>}<div className="pro-actions">{one.state === 'requested' && <button type="button" className="pill-button is-primary" disabled={busy} onClick={() => set(one, 'confirmed')}>Confirmar</button>}{one.state === 'confirmed' && Date.parse(one.starts) < Date.now() && <><button type="button" className="pill-button is-primary" disabled={busy} onClick={() => set(one, 'done')}>Se realizó</button><button type="button" className="pill-button" disabled={busy} onClick={() => set(one, 'missed')}>No llegó</button></>}<button type="button" className="pill-button" disabled={busy} onClick={() => set(one, 'cancelled')}>Cancelar cita</button></div></article>)}{!dates.length && <p>No tienes citas en los próximos catorce días.</p>}</section>}{toast}</>;
}

export function ProPatientPage() { const { id } = useParams<{ id: string }>(); return <Door title="Paciente" back="/pro">{() => <Patient id={id} />}</Door>; }
function Patient({ id }: { id: string }) {
  const [say, toast] = useToast(), [tab, setTab] = useState<'sum' | 'plans' | 'talk'>('sum'), { busy, error: problem, submit } = useSubmit();
  const { data, error, reload } = useLoad(async () => { const [{ patients }, shared, { proposals }] = await Promise.all([proApi.patients(), proApi.shared({ id, days: 30 }), proApi.proposals({ id })]); return { row: patients.find((one) => one.id === id)!, shared, proposals }; }, [id]);
  if (!data) return <p role="status">{error || 'Un momento…'}</p>;
  const { row, shared } = data, open = data.proposals.filter(({ state }) => state === 'open'), weights = shared.weights ?? [];
  return <><section className="pro-card"><header><h3 translate="no">{row.name ?? '—'}</h3><small>{row.kinds.map((kind) => translate(KIND_LABEL[kind])).join(' · ')}</small></header>{shared.diet?.allergies?.length ? <p className="form-error">{t`Alergias: ${shared.diet.allergies.join(', ')}`}</p> : null}<Suspense fallback={null}><ExportCase id={id} name={row.name} onDone={say} /></Suspense></section>
    <Segments<'sum' | 'plans' | 'talk'> label="Secciones" value={tab} onChange={(next) => { setTab(next); if (tab === 'talk') void reload(); }} options={[{ value: 'sum', label: 'Avance', count: open.length }, { value: 'plans', label: 'Planes' }, { value: 'talk', label: 'Mensajes', count: row.unread + row.requests }]} />
    {problem && <p className="form-error" role="alert">{problem}</p>}
    {tab === 'sum' && <section>{open.map((one) => <article className="pro-card" key={one.id}><header><h3 translate="no">{one.title}</h3><small>Propuesta</small></header><p className="pro-pre" translate="no">{one.detail}</p><p className="pro-note">La preparó tu paciente con VITACOACH. Aprobarla no cambia el plan: haz el ajuste y publícalo.</p><div className="pro-actions">{([[true, 'Me parece bien'], [false, 'Descartar']] as const).map(([accept, label]) => <button type="button" key={label} className={`pill-button${accept ? ' is-primary' : ''}`} disabled={busy} onClick={() => void submit(async () => { await proApi.proposals({ id, decide: one.id, accept }); await reload(); })}>{label}</button>)}</div></article>)}
      <article className="pro-card"><h3>Últimos siete días</h3><dl>{row.plans.filter(({ state }) => state === 'active').map((plan) => <Kept key={plan.id} plan={plan} shared={shared} />)}<dt>Peso</dt><dd>{shared.weights === null ? 'No lo comparte' : weights[0] ? `${weights[0].weightKg} kg${weights[1] ? ` (${weights[0].weightKg - weights[1].weightKg > 0 ? '+' : ''}${Math.round((weights[0].weightKg - weights[1].weightKg) * 10) / 10})` : ''}` : 'Sin registros'}</dd>{shared.sleep && shared.sleep.length > 0 && <><dt>Sueño</dt><dd>{Math.round(shared.sleep.slice(0, 7).reduce((sum, one) => sum + one.durationMinutes, 0) / Math.min(7, shared.sleep.length) / 6) / 10} h</dd></>}</dl></article>
      {shared.workouts && shared.workouts.length > 0 && <article className="pro-card"><h3>Entrenamientos recientes</h3>{shared.workouts.slice(0, 5).map((one) => <p key={one.id}><span translate="no">{one.workoutTitle}</span> · {dayText(localDateKey(new Date(one.completedAt)))} · {one.durationMinutes} min</p>)}</article>}
      {shared.meals && shared.meals.length > 0 && <article className="pro-card"><h3>Comidas recientes</h3>{shared.meals.slice(0, 8).map((one) => <p key={one.id}><span translate="no">{one.name}</span> · {dayText(localDateKey(new Date(one.occurredAt)))} · {one.calories} kcal</p>)}</article>}</section>}
    {tab === 'plans' && <section>{row.plans.filter(({ state }) => state !== 'ended').map((plan) => <QuickPlan key={plan.id} plan={plan} allergies={shared.diet?.allergies} onDone={(text) => { say(text); void reload(); }} />)}{!row.plans.length && <p>Prepara su primer plan en el portal web. Aquí podrás ajustarlo.</p>}</section>}
    {tab === 'talk' && <Talk side="pro" id={id} queue={[]} onSend={async (body) => { await proApi.message(body); }} />}{toast}</>;
}
function Kept({ plan, shared }: { plan: PlanSummary; shared: Awaited<ReturnType<typeof proApi.shared>> }) {
  const { data } = useLoad(() => proApi.plan({ id: plan.id }), [plan.id]);
  const kept = useMemo(() => { if (!data?.current || !data.starts) return null; const made = { id: data.id, kind: data.kind, starts: data.starts, ends: data.ends, value: data.current } as PatientPlan, from = dayAfter(-7), to = dayAfter(-1); return data.kind === 'nutrition' ? shared.meals && dietAdherence(made as PatientPlan<DietPlan>, shared.meals, from, to) : shared.workouts && trainingAdherence(made as PatientPlan<TrainingPlan>, shared.workouts, from, to); }, [data, shared]);
  return <><dt>{KIND_LABEL[plan.kind]}</dt><dd>{!data ? '…' : !kept ? 'No lo comparte' : kept.planned ? t`${kept.done} de ${kept.planned} con registro` : 'Aún no empieza'}</dd></>;
}

/** Ajustes rápidos: cantidades, series y cargas. Se guardan como borrador y la persona sólo los ve al publicar. */
function QuickPlan({ plan, allergies, onDone }: { plan: PlanSummary; allergies?: string[]; onDone(text: string): void }) {
  const [open, setOpen] = useState(false), { data, error, reload } = useLoad(async () => open ? await proApi.plan({ id: plan.id }) as PlanFull : null, [plan.id, open]), [value, setValue] = useState<DietPlan | TrainingPlan | null>(null), [day, setDay] = useState(0), { busy, error: problem, submit } = useSubmit();
  useEffect(() => { setValue(data ? data.draft ?? data.current : null); }, [data]);
  const diet = value && plan.kind === 'nutrition' ? value as DietPlan : null, training = value && plan.kind === 'training' ? value as TrainingPlan : null, changed = Boolean(data && value && value !== (data.draft ?? data.current));
  const stops = diet ? dietWarnings(diet, { allergies }).filter(({ level }) => level === 'stop') : [];
  const save = (publish: boolean) => void submit(async () => {
    let { rev } = data!;
    if (changed) rev = (await proApi.savePlan({ id: plan.id, link: data!.link, kind: plan.kind, title: data!.title, rev, starts: data!.starts, ends: data!.ends, reviewOn: data!.reviewOn, value: value! })).rev;
    if (publish) { const { version } = await proApi.publishPlan({ id: plan.id, rev }); onDone(t`Versión ${version} publicada.`); } else onDone('Borrador guardado.');
    await reload();
  });
  const number = (text: string) => Math.max(0, Math.min(9999, Number(text) || 0));
  return <article className="pro-card"><header><h3 translate="no">{plan.title}</h3><small>{plan.pending ? 'Con cambios sin publicar' : plan.state === 'draft' ? 'Borrador' : t`Versión ${plan.version}`}</small></header>
    {!open ? <button type="button" className="pill-button" onClick={() => setOpen(true)}>Ajustar</button> : !value ? <p role="status">{error || 'Un momento…'}</p> : <div className="pro-edit">
      {diet && <><div className="pro-chips">{diet.days.map((_, index) => <button type="button" key={index} aria-pressed={day === index} onClick={() => setDay(index)}>{t`Día ${index + 1}`}</button>)}</div><p className="pro-note">{Math.round(dietDayTotals(diet.days[day]).kcal)} kcal{diet.target.calories ? t` de ${diet.target.calories}` : ''}</p>
        {diet.days[day].meals.map((meal, at) => <fieldset className="pro-question" key={meal.id}><legend><span translate="no">{meal.label}</span> · {Math.round(optionTotals(meal.options[0]).kcal)} kcal</legend>{meal.options[0].items.map((item, index) => <label key={item.id}><span><span translate="no">{item.name}</span> ({item.unit})</span><input type="number" inputMode="decimal" min={0} value={item.quantity} onChange={({ target }) => setValue({ ...diet, days: diet.days.map((one, d) => d !== day ? one : { meals: one.meals.map((m, i) => i !== at ? m : { ...m, options: m.options.map((option, o) => o ? option : { ...option, items: option.items.map((old, k) => k === index ? resize(old, number(target.value)) : old) }) }) }) })} /></label>)}</fieldset>)}</>}
      {training && <><div className="pro-chips">{training.weeks.flatMap((week, w) => week.days.map((one, d) => <button type="button" key={one.id} aria-pressed={day === w * 100 + d} onClick={() => setDay(w * 100 + d)}><span translate="no">{training.weeks.length > 1 ? `S${w + 1} · ` : ''}{one.name}</span></button>))}</div>
        {training.weeks[Math.floor(day / 100)]?.days[day % 100]?.exercises.map((item, index) => <fieldset className="pro-question" key={item.id}><legend translate="no">{item.name}</legend>{([['sets', 'Series'], ['repsMin', 'Repeticiones'], ['loadKg', 'Carga (kg)']] as const).map(([key, label]) => key === 'repsMin' && item.repsMin === null ? null : <label key={key}><span>{label}</span><input type="number" inputMode="decimal" min={0} value={item[key] ?? ''} onChange={({ target }) => setValue({ ...training, weeks: training.weeks.map((week, w) => w !== Math.floor(day / 100) ? week : { ...week, days: week.days.map((one, d) => d !== day % 100 ? one : { ...one, exercises: one.exercises.map((old, k) => { if (k !== index) return old; const next = target.value === '' && key === 'loadKg' ? null : number(target.value); return key === 'repsMin' ? { ...old, repsMin: next, repsMax: old.repsMax === null ? null : Math.max(next ?? 0, old.repsMax) } : { ...old, [key]: next }; }) }) }) })} /></label>)}</fieldset>)}</>}
      {stops.length > 0 && <p className="form-error" role="alert">Hay una alerta que revisar antes de publicar. Ábrelo en el portal web.</p>}{problem && <p className="form-error" role="alert">{problem}</p>}
      <div className="pro-actions"><button type="button" className="pill-button is-primary" disabled={busy || stops.length > 0 || !(changed || plan.pending || plan.state === 'draft')} onClick={() => save(true)}>Publicar</button><button type="button" className="pill-button" disabled={busy || !changed} onClick={() => save(false)}>Guardar borrador</button></div></div>}</article>;
}
