import { useEffect, useState } from 'react';
import { IonActionSheet, IonAlert, IonContent, IonIcon, IonModal, IonPage } from '@ionic/react';
import { useBackTo } from '../services/useBack';
import { useParams } from 'react-router-dom';
import { checkmark, createOutline, ellipsisHorizontal, lockClosedOutline, medkitOutline, trashOutline } from 'ionicons/icons';
import { localDateKey, planFor, QUIT_KINDS, quitCheckId, quitName, quitStats, SMOKE_FREE, t, translate, uiLocale, type Quit, type QuitEvent } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { workoutHaptics } from '../services/workoutActivity';
import { NavBar, useToast } from '../social/page';
import { Bar, SheetFrame } from '../social/ui';
import { newId, type CareActions } from './actions';
import { HelpLines } from './Help';
import { Chips, QuitForm } from './QuitForm';
import { Urge } from './Urge';

const hourName = (hour: number) => new Intl.DateTimeFormat(uiLocale(), { hour: 'numeric' }).format(new Date(2026, 0, 1, hour));
const money = (value: number) => `$${value.toLocaleString(uiLocale())}`;

export function QuitPage({ snapshot, actions }: { snapshot: VitamateSnapshot; actions: CareActions }) {
  const { id } = useParams<{ id: string }>();
  const backTo = useBackTo();
  const [say, toast] = useToast();
  const [now, setNow] = useState(() => new Date());
  const [open, setOpen] = useState<'urge' | 'slip' | 'edit' | 'amount' | null>(null);
  const [menu, setMenu] = useState(false);
  const [removing, setRemoving] = useState(false);
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1_000); return () => window.clearInterval(timer); }, []);
  const quit = snapshot.quits.find((item) => item.id === id);
  if (!quit) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page"><NavBar title="Dejar algo" back="/habitos" /><p className="social-note">Este plan ya no existe.</p></main></IonContent></IonPage>;
  const events = snapshot.quitEvents.filter(({ quitId }) => quitId === quit.id);
  const stats = quitStats(quit, events, now);
  const info = QUIT_KINDS[quit.kind];
  const elapsed = Math.max(0, now.getTime() - stats.since.getTime());
  const hours = Math.floor(elapsed / 3_600_000);
  const minutes = Math.floor(elapsed / 60_000) % 60;
  const today = localDateKey(now);
  const check = (amount: number) => { actions.addQuitEvent({ id: quitCheckId(quit.id, today), quitId: quit.id, type: 'check', at: new Date().toISOString(), amount }); workoutHaptics.done(); };
  const next = SMOKE_FREE.find((item) => item.hours * 3_600_000 > elapsed);
  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page care-page">
    <NavBar title={quit.name ? <h1 translate="no">{quit.name}</h1> : translate(quitName(quit))} back="/habitos"><button type="button" aria-label="Opciones" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button></NavBar>
    <section className="quit-hero">{stats.started ? <><p>{quit.mode === 'reduce' ? 'Dentro de tu límite desde hace' : 'Llevas'}</p><h2><span><b>{Math.floor(hours / 24)}</b>{Math.floor(hours / 24) === 1 ? 'día' : 'días'}</span><span><b>{hours % 24}</b>h</span><span><b>{minutes}</b>min</span></h2>{stats.nextMilestone && <><Bar ratio={elapsed / (stats.nextMilestone * 86_400_000)} /><small>{stats.nextMilestone === 1 ? 'Siguiente logro: un día completo' : t`Siguiente logro: ${stats.nextMilestone} días`}</small></>}</>
      : <><p>Tu primer día</p><h2 className="is-date">{new Intl.DateTimeFormat(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(quit.startAt))}</h2><small>Aprovecha para guardar lo que te tienta y contarle a alguien.</small></>}
      <button type="button" className="urge-button" onClick={() => { workoutHaptics.tap(); setOpen('urge'); }}>Tengo ganas ahora</button></section>
    {quit.medical && <section className="care-safety"><h3><IonIcon icon={medkitOutline} />Con acompañamiento médico</h3><p>No lo suspendas de golpe. Temblores fuertes, confusión, fiebre o convulsiones son una emergencia.</p><HelpLines /></section>}
    {stats.started && <section className="quit-check"><h3>¿Cómo te fue hoy?</h3>{stats.checked ? <p><IonIcon icon={checkmark} />Tu día ya quedó marcado. <button type="button" className="inline-link" onClick={() => actions.deleteQuitEvent(quitCheckId(quit.id, today))}>Corregir</button></p>
      : <div className="care-choice">{quit.mode === 'quit' ? <><button type="button" onClick={() => { check(0); say('Un día más a tu favor.'); }}>Lo logré</button><button type="button" onClick={() => setOpen('slip')}>Tuve un tropiezo</button></> : <button type="button" onClick={() => setOpen('amount')}>{t`Anotar ${translate(info.unit ?? 'veces')}`}</button>}</div>}</section>}
    {stats.started && <dl className="quit-stats"><div><dt>Días a tu favor</dt><dd>{stats.goodDays}<small>{t` de ${stats.totalDays}`}</small></dd></div><div><dt>Mejor racha</dt><dd>{stats.best}<small>{stats.best === 1 ? ' día' : ' días'}</small></dd></div><div><dt>Ganas superadas</dt><dd>{stats.resisted}</dd></div>{quit.costPerDay ? <div><dt>Te has ahorrado</dt><dd translate="no">{money(stats.saved)}</dd></div> : null}</dl>}
    {(stats.riskHour !== null || stats.topTrigger || stats.topHelp) && <section className="care-insight"><h3>Lo que hemos visto</h3><ul>{stats.riskHour !== null && <li>{t`Cerca de esta hora (${hourName(stats.riskHour)}) llegan más las ganas. Te avisaremos media hora antes.`}</li>}{stats.topTrigger && <li>{t`Lo que más las provoca: ${translate(stats.topTrigger)}.`}{!planFor(quit, stats.topTrigger) && <> <button type="button" className="inline-link" onClick={() => setOpen('edit')}>Hacer un plan</button></>}</li>}{stats.topHelp && <li>{t`Lo que más te ayuda: ${translate(stats.topHelp)}.`}</li>}</ul></section>}
    {quit.plans.length > 0 && <section><h3>Tu plan</h3><div className="settings-group">{quit.plans.map((plan) => <div className="settings-row social-row" key={plan.trigger}><span><small translate="no">{translate(plan.trigger)}</small><strong translate="no">{translate(plan.action)}</strong></span></div>)}</div></section>}
    {quit.reasons.length > 0 && <section><h3>Por qué lo haces</h3><ul className="care-reasons" translate="no">{quit.reasons.map((reason) => <li key={reason}>{translate(reason)}</li>)}</ul></section>}
    {quit.kind === 'cigarettes' && quit.mode === 'quit' && stats.started && <section><h3>Lo que pasa en tu cuerpo</h3><ol className="care-timeline">{SMOKE_FREE.map((item) => { const done = item.hours * 3_600_000 <= elapsed; return <li key={item.when} className={done ? 'is-done' : item === next ? 'is-next' : ''}><i>{done && <IonIcon icon={checkmark} />}</i><span><strong>{item.when}</strong><small>{item.text}</small></span></li>; })}</ol><p className="social-note">Beneficios publicados por la Organización Mundial de la Salud. Cada cuerpo lleva su ritmo.</p></section>}
    <p className="care-tip">{info.tip}</p>
    {!quit.medical && <section><h3>Ayuda profesional</h3><HelpLines /></section>}
    <p className="social-note"><IonIcon icon={lockClosedOutline} /> Privado. Nada de esto aparece en Social. VITAMATE acompaña, no sustituye un tratamiento.</p>
  </main></IonContent>
    <IonModal className="full-modal urge-modal" isOpen={open === 'urge'} onDidDismiss={() => setOpen((value) => value === 'urge' ? null : value)}>{open === 'urge' && <Urge quit={quit} stats={stats} onEvent={(event) => { actions.addQuitEvent(event); say('Ganas superadas. Bien hecho.'); }} onSlip={() => window.setTimeout(() => setOpen('slip'), 380)} onClose={() => setOpen(null)} />}</IonModal>
    <IonModal isOpen={open === 'slip'} onDidDismiss={() => setOpen((value) => value === 'slip' ? null : value)}>{open === 'slip' && <Slip quit={quit} goodDays={stats.goodDays} onClose={() => setOpen(null)} onSave={(event, plan) => { actions.addQuitEvent(event); if (plan) actions.saveQuit({ ...quit, plans: [...quit.plans.filter(({ trigger }) => trigger !== plan.trigger), plan].slice(-5) }); setOpen(null); say('Anotado. Sigues en esto.'); }} />}</IonModal>
    <IonModal isOpen={open === 'amount'} onDidDismiss={() => setOpen((value) => value === 'amount' ? null : value)}>{open === 'amount' && <Amount quit={quit} onClose={() => setOpen(null)} onSave={(value) => { check(value); setOpen(null); say(value <= (quit.limitPerDay ?? 0) ? 'Dentro de tu límite.' : 'Anotado. Mañana vas otra vez.'); }} />}</IonModal>
    <IonModal isOpen={open === 'edit'} onDidDismiss={() => setOpen((value) => value === 'edit' ? null : value)}>{open === 'edit' && <QuitForm quit={quit} onClose={() => setOpen(null)} onSave={(next) => { actions.saveQuit(next); setOpen(null); say('Plan guardado.'); }} />}</IonModal>
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[{ text: 'Editar mi plan', icon: createOutline, handler: () => { window.setTimeout(() => setOpen('edit'), 320); } }, { text: 'Eliminar', icon: trashOutline, role: 'destructive', handler: () => { window.setTimeout(() => setRemoving(true), 320); } }, { text: 'Cancelar', role: 'cancel' }]} />
    <IonAlert isOpen={removing} onDidDismiss={() => setRemoving(false)} header="¿Eliminar este plan?" message="Se borran tus registros y no se pueden recuperar." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Eliminar', role: 'destructive', handler: () => { backTo('/habitos'); window.setTimeout(() => actions.deleteQuit(quit.id), 400); } }]} />{toast}</IonPage>;
}

/** Un tropiezo se anota sin regaños y se vuelve parte del plan. */
function Slip({ quit, goodDays, onSave, onClose }: { quit: Quit; goodDays: number; onSave(event: QuitEvent, plan: { trigger: string; action: string } | null): void; onClose(): void }) {
  const [trigger, setTrigger] = useState('');
  const [action, setAction] = useState('');
  return <SheetFrame title="Un tropiezo no te regresa al inicio" onClose={onClose}>
    <p>{goodDays === 1 ? 'Tu día a favor sigue contando.' : t`Tus ${goodDays} días a favor siguen contando.`} A mucha gente le toma varios intentos.</p>
    <h3>¿Qué lo provocó?</h3><Chips label="Qué lo provocó" options={[...new Set([...quit.plans.map((item) => item.trigger), ...QUIT_KINDS[quit.kind].triggers])].slice(0, 8)} value={[trigger]} onToggle={(option) => setTrigger(option === trigger ? '' : option)} />
    {trigger && <label className="field"><span>La próxima vez que pase, yo…</span><input value={action} maxLength={90} placeholder={translate(planFor(quit, trigger)?.action ?? 'saldré a caminar diez minutos')} onChange={(event) => setAction(event.target.value)} /></label>}
    <button type="button" className="pill-button is-primary is-wide" onClick={() => onSave({ id: newId(), quitId: quit.id, type: 'slip', at: new Date().toISOString(), ...(trigger ? { trigger } : {}) }, trigger && action.trim() ? { trigger, action: action.trim() } : null)}>Seguir adelante</button>
    <h3>Si hoy pesa mucho</h3><HelpLines /></SheetFrame>;
}

function Amount({ quit, onSave, onClose }: { quit: Quit; onSave(value: number): void; onClose(): void }) {
  const [value, setValue] = useState(quit.limitPerDay ?? 0);
  return <SheetFrame title={t`Hoy, en ${translate(QUIT_KINDS[quit.kind].unit ?? 'veces')}`} onClose={onClose}><div className="care-stepper"><button type="button" aria-label="Menos" onClick={() => { workoutHaptics.tap(); setValue(Math.max(0, value - 1)); }}>−</button><output>{value}</output><button type="button" aria-label="Más" onClick={() => { workoutHaptics.tap(); setValue(Math.min(200, value + 1)); }}>+</button></div><p className="care-center">{t`Tu límite es ${quit.limitPerDay ?? 0}`}</p><button type="button" className="pill-button is-primary is-wide" onClick={() => onSave(value)}>Guardar</button></SheetFrame>;
}
