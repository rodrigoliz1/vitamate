import { useEffect, type ComponentType } from 'react';
import { ActivityPage } from './Activity';
import { ClubPage, ClubsPage } from './Clubs';
import { GearPage } from './Gear';
import { EventsPage, GoalsPage } from './Goals';
import { HistoryPage, InsightsPage, MyMapPage, RecordsPage } from './History';
import { HomePage } from './Home';
import { ImportPage } from './Import';
import { LiveRunPage } from './Live';
import { LivePage, WatchLivePage } from './LiveShare';
import { PlansPage, WorkoutsPage } from './Plans';
import { RouteEditorPage, RoutePage, RoutesPage } from './Routes';
import { SegmentEditorPage, SegmentPage, SegmentsPage } from './Segments';
import { RunPrivacyPage, RunSensorsPage, RunSettingsPage } from './Settings';
import { SharePage } from './Share';
import { StartPage } from './Start';
import { RunAppProvider, type RunApp } from './ui';

const PAGES = {
  '': HomePage, iniciar: StartPage, 'en-vivo': LiveRunPage, 'actividad/:id': ActivityPage, 'compartir/:id': SharePage, historial: HistoryPage, records: RecordsPage, rendimiento: InsightsPage, mapa: MyMapPage,
  rutas: RoutesPage, 'rutas/crear': RouteEditorPage, 'rutas/:id': RoutePage, segmentos: SegmentsPage, 'segmentos/crear': SegmentEditorPage, 'segmentos/:id': SegmentPage,
  objetivos: GoalsPage, eventos: EventsPage, planes: PlansPage, entrenamientos: WorkoutsPage, equipo: GearPage, clubes: ClubsPage, 'clubes/:id': ClubPage, live: LivePage, 'live/:id': WatchLivePage,
  ajustes: RunSettingsPage, privacidad: RunPrivacyPage, sensores: RunSensorsPage, importar: ImportPage,
} satisfies Record<string, ComponentType>;
export type RunPageName = keyof typeof PAGES;
/** Todas las pantallas de VITARUN en una sola descarga. */
export function RunPage({ name, app }: { name: RunPageName; app: RunApp }) {
  const Page = PAGES[name];
  useEffect(() => { window.dispatchEvent(new Event('vitamate:run-open')); }, []);
  return <RunAppProvider value={app}><Page /></RunAppProvider>;
}
