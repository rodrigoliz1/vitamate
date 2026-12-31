import { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { settingsOutline } from 'ionicons/icons';
import { activePregnancy, CONSENT_VERSION, type CycleEvent } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { workoutHaptics } from '../services/workoutActivity';
import { NavBar, Skeleton, useToast } from '../social/page';
import { Sheet } from '../social/Sheets';
import { Segments } from '../social/ui';
import type { CycleAccess } from '../state/useCycle';
import { Analysis } from './Analysis';
import { CalendarView } from './CalendarView';
import { DayLog } from './DayLog';
import { EventForm, KickForm, ModeSheet, PeriodForm, PregnancyEnd, PregnancyForm } from './Forms';
import { Locked, useCycleLock, useShield } from './Lock';
import { Intro, Setup } from './Setup';
import { Today } from './Today';
import './cycle.css';

type Open = { kind: 'setup' | 'mode' | 'pregnancy' | 'end' | 'kicks' } | { kind: 'day'; day: string } | { kind: 'period'; start?: string } | { kind: 'event'; event?: CycleEvent; day?: string };
type Tab = 'today' | 'calendar' | 'analysis';
export const PREGNANCY_FLAG = 'pregnancy_or_breastfeeding' as const;

export function CyclePage({ cycle, snapshot, onFlag }: { cycle: CycleAccess; snapshot: VitamateSnapshot; onFlag(on: boolean): void }) {
  const { settings, records, loaded, unreadable, refresh } = cycle;
  const router = useIonRouter();
  const [say, toast] = useToast();
  const [tab, setTab] = useState<Tab>('today');
  const [sheet, setSheet] = useState<Open | null>(null);
  const { locked, open, error } = useCycleLock(settings);
  const active = Boolean(settings?.on);
  useShield(active && settings!.shield);
  useIonViewDidEnter(() => { void refresh(); });
  // Al bloquearse se cierra también lo que estuviera abierto encima.
  useEffect(() => { if (locked) setSheet(null); }, [locked]);
  const close = () => setSheet(null);
  const start = async () => {
    // Quien ya aceptó este mismo texto sólo lo vuelve a encender.
    if (settings && settings.consent.version === CONSENT_VERSION) { if (await open()) { cycle.set({ on: true }); workoutHaptics.done(); } } else setSheet({ kind: 'setup' });
  };
  const flagged = snapshot.profile?.safetyFlags.includes(PREGNANCY_FLAG);

  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page calendar-page cyc-page">
    <NavBar title="VITACYCLE" back="/calendario">{active && !locked && <button type="button" aria-label="Ajustes de VITACYCLE" onClick={() => router.push('/calendario/ciclo/ajustes')}><IonIcon icon={settingsOutline} /></button>}</NavBar>
    {!loaded ? unreadable ? <section className="empty-state"><h2>No pudimos abrir tus registros</h2><p>Siguen guardados. Desbloquea el iPhone e inténtalo de nuevo.</p><button type="button" className="pill-button is-primary" onClick={() => void refresh()}>Reintentar</button></section> : <Skeleton rows={4} />
      : !active ? <Intro again={Boolean(settings)} onStart={() => void start()} />
      : locked ? <Locked onOpen={() => void open()} error={error} />
      : <>
        <Segments value={tab} label="Secciones" options={[{ value: 'today', label: 'Hoy' }, { value: 'calendar', label: 'Calendario' }, { value: 'analysis', label: 'Análisis' }]} onChange={(next) => { workoutHaptics.tap(); setTab(next); }} />
        {tab === 'today' ? <Today cycle={cycle} actions={{
          onLog: (day) => setSheet({ kind: 'day', day }), onPeriod: (from) => setSheet({ kind: 'period', start: from }), onEvent: (event) => setSheet({ kind: 'event', event }),
          onKicks: () => setSheet({ kind: 'kicks' }), onMode: () => setSheet({ kind: 'mode' }), onPregnancy: () => setSheet({ kind: 'pregnancy' }), onEnd: () => setSheet({ kind: 'end' }),
          onSettings: () => router.push('/calendario/ciclo/ajustes'), onPlan: flagged ? undefined : () => { onFlag(true); say('Ajustamos tu plan. Lo puedes quitar en los ajustes de VITACYCLE.'); },
        }} />
          : tab === 'calendar' ? <CalendarView cycle={cycle} onLog={(day) => setSheet({ kind: 'day', day })} onEvent={(event, day) => setSheet({ kind: 'event', event, day })} onPeriod={(from) => setSheet({ kind: 'period', start: from })} />
          : <Analysis cycle={cycle} snapshot={snapshot} onPeriod={(from) => setSheet({ kind: 'period', start: from })} onError={say} />}
        {cycle.sync === 'offline' && <p className="social-note" role="status">Sin conexión: tus cambios están guardados aquí y se copiarán a tu cuenta después.</p>}
        {cycle.sync === 'local' && <p className="social-note" role="status">Por ahora se guarda sólo en este dispositivo.</p>}
      </>}
  </main></IonContent>
    <Sheet open={sheet !== null} onClose={close}>{sheet && <div className="cyc-sheet" key={sheet.kind}>{sheet.kind === 'setup' ? <Setup cycle={cycle} onClose={close} />
      : !settings ? null
      : sheet.kind === 'day' ? <DayLog cycle={cycle} day={sheet.day} onDay={(day) => setSheet({ kind: 'day', day })} onClose={close} />
      : sheet.kind === 'period' ? <PeriodForm cycle={cycle} start={sheet.start} onClose={close} />
      : sheet.kind === 'event' ? <EventForm cycle={cycle} event={sheet.event} day={sheet.day} onClose={close} />
      : sheet.kind === 'mode' ? <ModeSheet cycle={cycle} onPregnancy={() => setSheet({ kind: 'pregnancy' })} onEnd={() => setSheet({ kind: 'end' })} onClose={close} />
      : sheet.kind === 'pregnancy' ? <PregnancyForm cycle={cycle} pregnancy={activePregnancy(records)} onClose={close} />
      : sheet.kind === 'end' ? <PregnancyEnd cycle={cycle} onClose={close} />
      : <KickForm cycle={cycle} onClose={close} />}</div>}</Sheet>{toast}</IonPage>;
}
