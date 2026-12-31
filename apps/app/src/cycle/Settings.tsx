import { useEffect, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonPage, useIonRouter } from '@ionic/react';
import { addOutline, chevronForward, closeOutline } from 'ionicons/icons';
import { activePregnancy, CATEGORIES, categoriesFor, COACH_SCOPES, CONTRACEPTIVES, CYCLE_MODES, CYCLE_REMINDERS, dayHasLog, methodOn, reminderApplies, shiftDay, t, translate, visitSummary, type CoachScope, type Contraceptive, type CycleDay, type CycleReminder, type ReminderKind } from '@vitamate/domain';
import { Switch } from '../components/RoutineEditor';
import type { VitamateSnapshot } from '../data/localRepository';
import { canLock, unlock } from '../services/deviceLock';
import { useBack } from '../services/useBack';
import { shareFile } from '../services/share';
import { NavBar, Skeleton, useToast } from '../social/page';
import { Sheet } from '../social/Sheets';
import { SheetFrame } from '../social/ui';
import type { CycleAccess } from '../state/useCycle';
import { ModeSheet, PregnancyEnd, PregnancyForm, ReminderForm } from './Forms';
import { CycleHealth, healthSupported } from './health';
import { Locked, useCycleLock, useShield } from './Lock';
import { PREGNANCY_FLAG } from './Page';
import './cycle.css';

type Open = { kind: 'mode' | 'pregnancy' | 'end' | 'pick' | 'clean' } | { kind: 'reminder'; reminder?: CycleReminder; of?: ReminderKind };
const SYNC = { idle: 'Guardado en este dispositivo', syncing: 'Copiando a tu cuenta…', saved: 'Guardado y copiado, cifrado, a tu cuenta', offline: 'Guardado aquí. Falta copiar cambios a tu cuenta', local: 'Guardado sólo en este dispositivo' } as const;

export function CycleSettingsPage({ cycle, snapshot, onFlag }: { cycle: CycleAccess; snapshot: VitamateSnapshot; onFlag(on: boolean): void }) {
  const { settings, records, today, adult } = cycle;
  const router = useIonRouter();
  const goBack = useBack();
  const [say, toast] = useToast();
  const [sheet, setSheet] = useState<Open | null>(null);
  const [lockable, setLockable] = useState(false);
  const [asking, setAsking] = useState<'off' | 'erase' | null>(null);
  const { locked, open, error } = useCycleLock(settings);
  useEffect(() => { void canLock().then(setLockable); }, []);
  useShield(Boolean(settings?.shield));
  useEffect(() => { if (locked) setSheet(null); }, [locked]);
  const fail = (reason: unknown) => say(reason instanceof Error ? reason.message : 'No se pudo. Inténtalo de nuevo.');
  const close = () => setSheet(null);
  // Sin nada activado, esta pantalla no tiene qué ajustar.
  useEffect(() => { if (cycle.loaded && !settings?.on && router.routeInfo?.pathname === '/calendario/ciclo/ajustes') goBack('/calendario/ciclo'); }, [cycle.loaded, settings?.on, router, goBack]);

  if (!settings?.on || locked) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page calendar-page cyc-page"><NavBar title="Ajustes de VITACYCLE" back="/calendario/ciclo" />{locked ? <Locked onOpen={() => void open()} error={error} /> : <Skeleton rows={4} />}</main></IonContent></IonPage>;

  const cyclic = !['pregnancy', 'no_period'].includes(settings.mode);
  const method = methodOn(records, today);
  const setMethod = (next: Contraceptive) => {
    // Cambiar de método cierra el anterior: los ciclos viejos conservan el suyo.
    const kept = settings.methods.filter(({ from }) => from < today).map((span) => span.to ? span : { ...span, to: shiftDay(today, -1) });
    cycle.set({ methods: next === 'none' ? kept : [...kept, { method: next, from: today }] });
  };
  const setScope = (scope: CoachScope, on: boolean) => {
    cycle.consent(`coach_${scope}`, on);
    cycle.set((now) => { const coach = { ...now.coach }; if (on) coach[scope] = new Date().toISOString(); else delete coach[scope]; return { coach }; });
  };
  const setHealth = async (part: 'read' | 'write', on: boolean) => {
    if (on) {
      const { available } = await CycleHealth.available().catch(() => ({ available: false }));
      if (!available) return say('Apple Health no está disponible en este dispositivo.');
      const result = await CycleHealth.authorize({ read: part === 'read', write: part === 'write' }).catch(() => null);
      if (!result?.asked) return say('No pudimos pedir permiso a Apple Health.');
      if (part === 'write' && !result.canWrite) return say('Actívalo en la app Salud, en tu foto, Apps, VITAMATE.');
    } else if (part === 'write') await CycleHealth.write({ from: shiftDay(today, -730), days: [] }).catch(() => undefined);
    cycle.consent(part === 'read' ? 'health_read' : 'health_write', on);
    cycle.set((now) => ({ health: { ...now.health, [part]: on } }));
    return undefined;
  };
  const exportAll = () => shareFile('vitacycle-datos.json', JSON.stringify({ app: 'VITACYCLE', exportado: new Date().toISOString(), ajustes: settings, dias: [...records.days.values()].sort((a, b) => a.day.localeCompare(b.day)), etapas: records.stages, embarazos: records.pregnancies, citas: records.events, movimientos: records.kicks, ciclos_ajustados: records.fixes }, null, 2)).catch(fail);
  const flagged = Boolean(snapshot.profile?.safetyFlags.includes(PREGNANCY_FLAG));
  const kinds = (Object.keys(CYCLE_REMINDERS) as ReminderKind[]).filter((kind) => (kind !== 'period' || cyclic) && (kind !== 'weekly' || activePregnancy(records)) && !(['period', 'log', 'weekly'].includes(kind) && settings.reminders.some((item) => item.kind === kind)));

  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page settings-page cyc-page">
    <NavBar title="Ajustes de VITACYCLE" back="/calendario/ciclo" />
    <section><h2>Seguimiento</h2><div className="settings-group">
      <button type="button" className="settings-row settings-row--link" onClick={() => setSheet({ kind: 'mode' })}><span className="settings-label">Qué estás siguiendo<small>{CYCLE_MODES[settings.mode].name}</small></span><IonIcon icon={chevronForward} /></button>
      {cyclic && <><div className="settings-row"><span className="settings-label">Mostrar estimaciones<small>Apágalas si prefieres sólo registrar</small></span><Switch checked={settings.predictions} label="Mostrar estimaciones" onChange={(predictions) => cycle.set({ predictions })} /></div>
        <label className="settings-row"><span className="settings-label">Tu ciclo suele durar<small>Se usa mientras no haya suficientes registros</small></span><select value={settings.cycleDays ?? ''} onChange={(event) => cycle.set({ cycleDays: event.target.value ? Number(event.target.value) : null })}><option value="">No lo sé</option>{Array.from({ length: 41 }, (_, index) => index + 20).map((days) => <option key={days} value={days}>{t`${days} días`}</option>)}</select></label>
        <label className="settings-row"><span className="settings-label">Tu periodo suele durar</span><select value={settings.periodDays ?? ''} onChange={(event) => cycle.set({ periodDays: event.target.value ? Number(event.target.value) : null })}><option value="">No lo sé</option>{Array.from({ length: 9 }, (_, index) => index + 2).map((days) => <option key={days} value={days}>{t`${days} días`}</option>)}</select></label>
        {adult && <label className="settings-row"><span className="settings-label">Anticonceptivo<small>Las hormonas cambian lo que se puede estimar</small></span><select value={method} onChange={(event) => setMethod(event.target.value as Contraceptive)}>{(Object.keys(CONTRACEPTIVES) as Contraceptive[]).map((item) => <option key={item} value={item}>{CONTRACEPTIVES[item]}</option>)}</select></label>}</>}
      <div className="settings-row"><span className="settings-label">Mostrar en el calendario general<small>Tu periodo anotado y el estimado</small></span><Switch checked={settings.inCalendar} label="Mostrar en el calendario general" onChange={(inCalendar) => cycle.set({ inCalendar })} /></div>
      {(flagged || settings.mode === 'pregnancy' || settings.mode === 'postpartum') && <div className="settings-row"><span className="settings-label">Plan para embarazo o lactancia<small>Sin metas de bajar de peso. Se guarda en tu perfil y VITACOACH lo ve</small></span><Switch checked={flagged} label="Plan para embarazo o lactancia" onChange={onFlag} /></div>}
    </div></section>

    <section><h2>Qué registras</h2><div className="cyc-chips">{categoriesFor(settings.mode, adult).map((id) => { const shown = !settings.hidden.includes(id); return <button type="button" className="cyc-chip" key={id} aria-pressed={shown} onClick={() => cycle.set(({ hidden }) => ({ hidden: shown ? [...hidden, id] : hidden.filter((item) => item !== id) }))}>{CATEGORIES[id].name}</button>; })}</div>
      {settings.own.length > 0 && <div className="settings-group">{settings.own.map((item) => <div className="settings-row" key={item.id}><span className="settings-label" translate="no">{item.name}</span><button type="button" className="icon-button" aria-label={t`Quitar ${item.name}`} onClick={() => cycle.set({ own: settings.own.filter(({ id }) => id !== item.id) })}><IonIcon icon={closeOutline} /></button></div>)}</div>}
      <p className="settings-note">Ocultar algo no borra lo que ya anotaste.</p></section>

    <section><h2>Recordatorios</h2><div className="settings-group">
      {settings.reminders.map((item) => <div className="settings-row" key={item.id}><button type="button" className="social-open settings-label" onClick={() => setSheet({ kind: 'reminder', reminder: item })}>{item.title || translate(CYCLE_REMINDERS[item.kind])}<small>{reminderApplies(records, item, today) ? item.time : translate('En pausa: no aplica ahora')}</small></button><Switch checked={item.on} label={item.title || CYCLE_REMINDERS[item.kind]} onChange={(on) => cycle.set({ reminders: settings.reminders.map((other) => other.id === item.id ? { ...other, on } : other) })} /></div>)}
      {settings.reminders.length < 20 && <button type="button" className="settings-row settings-row--action" onClick={() => setSheet({ kind: 'pick' })}><IonIcon icon={addOutline} />Agregar recordatorio</button>}
      <div className="settings-row"><span className="settings-label">Decir de qué trata<small>Apagado, el aviso sólo dice que tienes un recordatorio personal</small></span><Switch checked={settings.openNotices} label="Decir de qué trata" onChange={(openNotices) => cycle.set({ openNotices })} /></div></div></section>

    <section><h2>Privacidad</h2><div className="settings-group">
      {(lockable || settings.lock) && <div className="settings-row"><span className="settings-label">Pedir Face ID o código<small>Cada vez que abras VITACYCLE en tu iPhone</small></span><Switch checked={settings.lock} label="Pedir Face ID o código" onChange={(lock) => void unlock('Cambiar la protección de VITACYCLE').then((ok) => { if (ok) cycle.set({ lock }); })} /></div>}
      <div className="settings-row"><span className="settings-label">Tapar al cambiar de app<small>En el iPhone no se ve en las apps recientes</small></span><Switch checked={settings.shield} label="Tapar al cambiar de app" onChange={(shield) => cycle.set({ shield })} /></div></div></section>

    <section><h2>Qué puede ver VITACOACH</h2><div className="settings-group">{(Object.keys(COACH_SCOPES) as CoachScope[]).map((scope) => <div className="settings-row" key={scope}><span className="settings-label">{COACH_SCOPES[scope].name}<small>{COACH_SCOPES[scope].hint}</small></span><Switch checked={Boolean(settings.coach[scope])} label={COACH_SCOPES[scope].name} onChange={(on) => setScope(scope, on)} /></div>)}</div>
      <p className="settings-note">VITACOACH usa inteligencia artificial de OpenAI. Al escribirle, recibe un resumen corto de lo que autorices aquí. Nunca recibe notas, vida sexual, pruebas ni anticonceptivos. Al apagarlo deja de recibirlo, aunque lo ya conversado sigue en ese chat hasta que lo borres.</p></section>

    {healthSupported && <section><h2>Apple Health</h2><div className="settings-group">
      <div className="settings-row"><span className="settings-label">Traer de Apple Health<small>Ciclo, temperatura, flujo y pruebas que autorices</small></span><Switch checked={settings.health.read} label="Traer de Apple Health" onChange={(on) => void setHealth('read', on)} /></div>
      <div className="settings-row"><span className="settings-label">Guardar mi sangrado en Apple Health<small>Sólo lo que anotas a mano. Nunca lo estimado</small></span><Switch checked={settings.health.write} label="Guardar mi sangrado en Apple Health" onChange={(on) => void setHealth('write', on)} /></div>
      {settings.health.read && <button type="button" className="settings-row settings-row--action" onClick={() => void cycle.importHealth().then((count) => say(count ? count === 1 ? translate('Se actualizó 1 día.') : t`Se actualizaron ${count} días.` : translate('No hay nada nuevo. Si esperabas datos, revisa los permisos en la app Salud.')), fail)}>Actualizar ahora</button>}</div></section>}

    <section><h2>Tus datos</h2><div className="settings-group">
      <div className="settings-row"><span className="settings-label">Estado<small role="status">{SYNC[cycle.sync]}</small></span></div>
      <button type="button" className="settings-row settings-row--action" onClick={() => void shareFile('vitacycle-resumen.txt', visitSummary(records, today, 6)).catch(fail)}>Descargar resumen para consulta</button>
      <button type="button" className="settings-row settings-row--action" onClick={() => void exportAll()}>Descargar todos mis datos</button>
      <button type="button" className="settings-row settings-row--action" onClick={() => setSheet({ kind: 'clean' })}>Borrar una parte</button>
      <button type="button" className="settings-row settings-row--link is-danger" onClick={() => setAsking('off')}><span className="settings-label">Desactivar VITACYCLE</span></button>
      <button type="button" className="settings-row settings-row--link is-danger" onClick={() => setAsking('erase')}><span className="settings-label">Borrar todo</span></button></div>
      <p className="settings-note">Lo que descargues queda fuera de VITAMATE: guárdalo en un lugar seguro. En tu cuenta se guarda cifrado; el personal no lo ve en sus herramientas de trabajo.</p></section>
  </main></IonContent>
    <Sheet open={sheet !== null} onClose={close}>{sheet && <div className="cyc-sheet" key={sheet.kind}>{sheet.kind === 'mode' ? <ModeSheet cycle={cycle} onPregnancy={() => setSheet({ kind: 'pregnancy' })} onEnd={() => setSheet({ kind: 'end' })} onClose={close} />
      : sheet.kind === 'pregnancy' ? <PregnancyForm cycle={cycle} pregnancy={activePregnancy(records)} onClose={close} />
      : sheet.kind === 'end' ? <PregnancyEnd cycle={cycle} onClose={close} />
      : sheet.kind === 'clean' ? <Clean cycle={cycle} onClose={close} onDone={(count) => { close(); say(count ? count === 1 ? translate('Se borró de 1 día.') : t`Se borró de ${count} días.` : translate('No había nada que borrar en esas fechas.')); }} />
      : sheet.kind === 'pick' ? <SheetFrame title="Nuevo recordatorio" onClose={close}><div className="settings-group">{kinds.map((kind) => <button type="button" className="settings-row settings-row--link" key={kind} onClick={() => setSheet({ kind: 'reminder', of: kind })}><span className="settings-label">{CYCLE_REMINDERS[kind]}</span><IonIcon icon={chevronForward} /></button>)}</div><p className="social-note">Las citas se recuerdan desde la propia cita.</p></SheetFrame>
      : <ReminderForm cycle={cycle} reminder={sheet.kind === 'reminder' ? sheet.reminder : undefined} kind={sheet.kind === 'reminder' ? sheet.of : undefined} onClose={close} />}</div>}</Sheet>
    <IonAlert isOpen={asking === 'off'} onDidDismiss={() => setAsking(null)} header="¿Desactivar VITACYCLE?" message="Desaparece del calendario y se apagan sus avisos. Tus registros se conservan por si vuelves." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Desactivar', handler: () => { cycle.set({ on: false }); } }]} />
    <IonAlert isOpen={asking === 'erase'} onDidDismiss={() => setAsking(null)} header="¿Borrar todo VITACYCLE?" message="Se borra de este dispositivo, de tu cuenta y de tus otros dispositivos. No se puede recuperar." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Borrar todo', role: 'destructive', handler: () => { void cycle.erase(); } }]} />
    {toast}</IonPage>;
}

const PARTS = { all: 'Todo lo de esos días', notes: 'Notas', sex: 'Vida sexual', tests: 'Pruebas', contraception: 'Anticoncepción', bbt: 'Temperatura' } as const;
type Part = keyof typeof PARTS;
function without(day: CycleDay, part: Part): CycleDay {
  if (part === 'all') return { day: day.day, marks: {}, scales: {} };
  const next = { ...day, marks: { ...day.marks } };
  if (part === 'notes') delete next.note; else if (part === 'bbt') delete next.bbt;
  else for (const mark of Object.keys(CATEGORIES[part].options)) delete next.marks[mark];
  return next;
}
/** Borrado selectivo: qué y entre qué fechas. */
function Clean({ cycle, onClose, onDone }: { cycle: CycleAccess; onClose(): void; onDone(count: number): void }) {
  const [part, setPart] = useState<Part>('notes');
  const [from, setFrom] = useState([...cycle.records.days.keys()].sort()[0] ?? cycle.today);
  const [to, setTo] = useState(cycle.today);
  const [sure, setSure] = useState(false);
  const found = [...cycle.records.days.values()].filter(({ day }) => day >= from && day <= to).map((day) => ({ day, next: without(day, part) })).filter(({ day, next }) => part === 'all' ? dayHasLog(day) : JSON.stringify(day) !== JSON.stringify(next));
  return <SheetFrame title="Borrar una parte" onClose={onClose}><div className="cyc-form">
    <div className="cyc-chips" role="radiogroup" aria-label="Qué borrar">{(Object.keys(PARTS) as Part[]).filter((item) => cycle.adult || !['sex', 'contraception'].includes(item)).map((item) => <button type="button" role="radio" className="cyc-chip" key={item} aria-checked={part === item} aria-pressed={part === item} onClick={() => { setPart(item); setSure(false); }}>{PARTS[item]}</button>)}</div>
    <div className="cyc-two"><label className="field"><span>Desde</span><input type="date" max={to} value={from} onChange={(event) => { setFrom(event.target.value); setSure(false); }} /></label><label className="field"><span>Hasta</span><input type="date" max={cycle.today} value={to} onChange={(event) => { setTo(event.target.value); setSure(false); }} /></label></div>
    <p className="cyc-result" aria-live="polite">{found.length === 1 ? 'Hay 1 día con eso.' : t`Hay ${found.length} días con eso.`}</p>
    <button type="button" className={`pill-button is-wide${sure ? ' is-danger' : ''}`} disabled={!found.length} onClick={() => { if (!sure) return setSure(true); cycle.saveDays(found.map(({ next }) => next)); return onDone(found.length); }}>{sure ? 'Sí, borrar para siempre' : 'Borrar'}</button></div></SheetFrame>;
}
