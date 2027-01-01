import { errorText } from '../services/errorText';
import { LearnDoor } from '../vitalearn/Door';
import type { ProMine } from '@vitamate/domain/pro';
import { proAhead, ProAheadList } from '../pro/Managed';
import { RunAheadList, useRunAhead } from '../vitarun/ahead';
import '../vitarun/door.css';
import { learnDays } from '../vitalearn/days';
import { useEffect, useMemo, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonPage, IonSpinner, useIonViewDidEnter } from '@ionic/react';
import { Link, useHistory, useLocation } from 'react-router-dom';
import { addOutline, bedOutline, cameraOutline, chevronBack, chevronForward, eyeOffOutline, eyeOutline, flame, lockClosed, restaurantOutline, scaleOutline, trashOutline } from 'ionicons/icons';
import { calendarDays, calendarTotals, dayDetail, EFFORT_LEVELS, foodDay, formatWeight, isPastDay, localDateKey, monthGrid, photoPairs, POSES, t, translate, dateText, uiLocale, type CalendarDay, type IntimacyEntry, type PeriodGuess, type ProgressPhoto, type ProgressPose, type SocialPerson } from '@vitamate/domain';
import { CycleCard, cycleMark } from '../cycle/Card';
import { useCycleLock, useShield } from '../cycle/Lock';
import { intimacySummary, IntimacyForm } from '../care/IntimacyForm';
import type { VitamateSnapshot } from '../data/localRepository';
import { Pager } from '../components/Pager';
import { PhotoFlow } from '../media/PhotoFlow';
import { PhotoViewer } from '../media/Zoom';
import { isUnlocked, unlock } from '../services/deviceLock';
import { progressApi } from '../services/progressPhotos';
import { workoutHaptics } from '../services/workoutActivity';
import { ActivityForm, type NewActivity } from '../social/ActivityForm';
import { stableUrl, useRemote } from '../social/data';
import { NavBar, useToast } from '../social/page';
import { PrivateIntro } from '../social/PrivateSpace';
import { Sheet } from '../social/Sheets';
import { sharedLine, sportArt } from '../social/sports';
import { SheetFrame } from '../social/ui';
import type { CycleAccess } from '../state/useCycle';
import type { PrivateLog } from '../state/usePrivate';
import { useToday } from '../state/today';
import { useUnits } from '../state/units';
import { useEngagement } from '../state/useAchievements';

type Days = Map<string, CalendarDay>;
const dateOf = (key: string) => new Date(`${key}T12:00:00`);
const longDay = (key: string) => dateText(dateOf(key), { weekday: 'long', day: 'numeric', month: 'long' });
const titleDay = (key: string) => longDay(key).replace(/^./, (letter) => letter.toUpperCase());
const MARKS = { none: 'Sin registros completos', workout: 'Ejercicio', food: 'Plan de alimentación cumplido', both: 'Ejercicio y plan cumplidos' } as const;
/** 2 de enero de 2023 fue lunes. */
const weekLetters = () => Array.from({ length: 7 }, (_, index) => dateText(new Date(2023, 0, 2 + index), { weekday: 'narrow' }));

export function CalendarioPage({ snapshot, pro, log, cycle, friends, userId, onAddActivity, onHideCycle }: { snapshot: VitamateSnapshot; pro: ProMine; log: PrivateLog; cycle: CycleAccess; onHideCycle(): void; friends: SocialPerson[]; userId: string; onAddActivity(activity: NewActivity): void }) {
  const { history } = useEngagement(snapshot);
  const today = useToday();
  const [say, toast] = useToast();
  const [view, setView] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ kind: 'activity' | 'intro' | 'intimate' | 'photo'; day?: string; entry?: IntimacyEntry } | null>(null);
  const [open, setOpen] = useState(isUnlocked);
  const [zoom, setZoom] = useState<string | null>(null);
  const photos = useRemote<ProgressPhoto[]>(`progress:${userId}`, () => log.adult ? progressApi.list() : Promise.resolve([]));
  const { sync } = log;
  useIonViewDidEnter(() => { void sync(); });
  // Al salir de la app se vuelve a cerrar.
  useEffect(() => { const hide = () => { if (document.hidden) setOpen(isUnlocked()); }; document.addEventListener('visibilitychange', hide); return () => document.removeEventListener('visibilitychange', hide); }, []);

  const location = useLocation();
  const router = useHistory();
  useEffect(() => {
    if (location.pathname !== '/calendario' || !new URLSearchParams(location.search).has('foto')) return;
    router.replace('/calendario');
    if (log.adult) setAdding({ kind: 'photo' });
  }, [location.pathname, location.search, router, log.adult]);

  const flames = log.adult && log.settings.on && log.settings.flame;
  const ahead = useRunAhead(userId, today);
  const guided = useMemo(() => proAhead(pro, snapshot.workoutSessions, today), [pro, snapshot.workoutSessions, today]);
  const planned = useMemo(() => new Set([...ahead, ...guided].map(({ day: key }) => key)), [ahead, guided]);
  const studied = [...learnDays(userId)].filter((day) => day.startsWith(month)).length;
  const days = useMemo(() => calendarDays({ ...history, intimacy: flames ? log.entries : [] }), [history, flames, log.entries]);
  // De lo más nuevo a lo más viejo: al menos un año, o desde el primer registro.
  const months = useMemo(() => {
    const [year, current] = today.split('-').map(Number);
    const first = [...days.keys()].sort()[0]?.slice(0, 7) ?? today.slice(0, 7);
    const list: string[] = [];
    for (let back = 0; back < 120; back += 1) { const key = localDateKey(new Date(year, current - 1 - back, 1)).slice(0, 7); if (back > 11 && key < first) break; list.push(key); }
    return list;
  }, [days, today]);
  const years = useMemo(() => [...new Set(months.map((key) => key.slice(0, 4)))], [months]);
  const pages = view === 'month' ? months : years;
  const index = Math.max(0, pages.indexOf(view === 'month' ? month : month.slice(0, 4)));
  const totals = calendarTotals(days, pages[index]);
  const title = view === 'month' ? dateText(dateOf(`${month}-01`), { month: 'long', year: 'numeric' }) : pages[index];
  const locked = log.settings.lock && !open;
  const cycleLocked = useCycleLock(cycle.settings).locked;
  const period = useMemo(() => cycleMark(cycle, cycleLocked), [cycle, cycleLocked]);
  const showsCycle = Boolean(cycle.settings?.on && cycle.settings.inCalendar && !cycleLocked && cycle.view.periods.length);
  useShield(showsCycle && cycle.settings!.shield);
  const show = async () => { if (await unlock('Ver tu registro privado')) setOpen(true); };
  const startIntimate = (key?: string) => setAdding({ kind: log.settings.on ? 'intimate' : 'intro', day: key });
  const change = (next: 'month' | 'year') => { workoutHaptics.tap(); setView(next); };

  return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell sub-page calendar-page">
    <NavBar title="Calendario" back="/hoy">{log.adult && log.settings.on && <button type="button" aria-label={log.settings.flame ? 'Ocultar la flama' : 'Mostrar la flama'} aria-pressed={log.settings.flame} onClick={() => { log.set({ flame: !log.settings.flame }); say(log.settings.flame ? 'Flama oculta.' : 'Flama visible.'); }}><IonIcon icon={log.settings.flame ? eyeOutline : eyeOffOutline} /></button>}</NavBar>
    <div className="segmented" role="group" aria-label="Vista del calendario">{(['month', 'year'] as const).map((item) => <button type="button" key={item} className={view === item ? 'is-active' : ''} aria-pressed={view === item} onClick={() => change(item)}>{item === 'month' ? 'Mes' : 'Año'}</button>)}</div>
    <section className="calendar-card">
      <header><button type="button" aria-label={view === 'month' ? 'Mes anterior' : 'Año anterior'} disabled={index >= pages.length - 1} onClick={() => setMonth(view === 'month' ? months[index + 1] : lastOf(months, years[index + 1]))}><IonIcon icon={chevronBack} /></button><h2 aria-live="polite">{title}</h2><button type="button" aria-label={view === 'month' ? 'Mes siguiente' : 'Año siguiente'} disabled={index === 0} onClick={() => setMonth(view === 'month' ? months[index - 1] : lastOf(months, years[index - 1]))}><IonIcon icon={chevronForward} /></button></header>
      <Pager key={view} index={index} count={pages.length} onIndex={(next) => setMonth(view === 'month' ? months[next] : lastOf(months, years[next]))}>{(page) => view === 'month' ? <Month planned={planned} month={months[page]} days={days} period={period} assumed={(key) => foodDay(history, key) === 'assumed'} today={today} onDay={(key) => { workoutHaptics.tap(); setDay(key); }} /> : <Year year={years[page]} days={days} today={today} onMonth={(key) => { if (months.includes(key)) { setMonth(key); change('month'); } }} />}</Pager>
      <ul className="calendar-legend"><li><i className="mark is-workout" />Ejercicio</li><li><i className="mark is-food" />Plan cumplido</li><li><i className="mark is-both" />Los dos</li><li><i className="mark is-assumed" />Dado por cumplido</li>{flames && <li><i className="mark is-flame" />Íntimo</li>}{showsCycle && <li><i className="mark is-period" />Periodo</li>}{showsCycle && view === 'month' && cycle.view.forecasts[0]?.from.startsWith(month) && <li><i className="mark is-period is-guess" />Periodo estimado</li>}</ul>
    </section>
    <CycleCard cycle={cycle} locked={cycleLocked} hidden={Boolean(snapshot.preferences.hideCycle)} onHide={() => { onHideCycle(); say('Listo. Puedes activarlo después desde Ajustes.'); }} />
    <dl className="calendar-totals"><div><dt>Días completos</dt><dd>{totals.both}</dd></div><div><dt>Con ejercicio</dt><dd>{totals.workout}</dd></div><div><dt>Plan cumplido</dt><dd>{totals.food}</dd></div>{flames && <div><dt>Íntimos</dt><dd>{totals.intimacy}</dd></div>}</dl>
    <ProAheadList items={guided} />
    <RunAheadList items={ahead} />
    {studied > 0 && <LearnDoor title="Días de estudio" detail={t`${studied} este mes en VITALEARN`} />}
    <p className="social-note">Un día cuenta en tu plan cuando registras tus comidas y quedas cerca de tus calorías y proteína.</p>
    {log.adult && <Photos photos={photos.data} error={photos.error} onRetry={() => void photos.refresh()} onAdd={() => setAdding({ kind: 'photo' })} onDay={setDay} />}
  </main></IonContent>
    <Sheet open={day !== null} onClose={() => setDay(null)}>{day && <DayDetail day={day} snapshot={snapshot} mark={days.get(day)?.mark ?? 'none'} log={log} locked={locked} photos={(photos.data ?? []).filter((photo) => photo.day === day)} onUnlock={() => void show()} onZoom={setZoom} onClose={() => setDay(null)}
      onActivity={() => { setDay(null); later(() => setAdding({ kind: 'activity', day })); }} onPhoto={() => { setDay(null); later(() => setAdding({ kind: 'photo', day })); }} onIntimate={(entry) => { setDay(null); later(() => entry ? setAdding({ kind: 'intimate', day, entry }) : startIntimate(day)); }}
      onDeletePhoto={async (id) => { await progressApi.remove(id); photos.update((list) => list.filter((photo) => photo.id !== id)); say('Foto eliminada.'); }} />}</Sheet>
    <Sheet open={adding !== null && adding.kind !== 'photo'} onClose={() => setAdding(null)}>{adding?.kind === 'activity' ? <ActivityForm weightKg={log.weightKg} friends={friends} day={adding.day} onClose={() => setAdding(null)} onIntimate={log.adult ? () => startIntimate(adding.day) : undefined} onSave={(activity, count) => { onAddActivity(activity); setAdding(null); say(count ? 'Guardado en tu historial y enviado.' : 'Actividad guardada.'); }} />
      : adding?.kind === 'intro' ? <PrivateIntro onClose={() => setAdding(null)} onStart={() => { log.set({ on: true }); setAdding({ kind: 'intimate', day: adding.day }); }} />
      : adding?.kind === 'intimate' && <IntimacyForm log={log} day={adding.day} entry={adding.entry} onClose={() => setAdding(null)} />}</Sheet>
    <AddPhoto open={adding?.kind === 'photo'} day={adding?.day ?? today} taken={photos.data ?? []} onClose={() => setAdding(null)} onError={say} onSaved={(photo) => { photos.update((list) => [photo, ...list.filter((item) => item.day !== photo.day || item.pose !== photo.pose)].sort((left, right) => right.day.localeCompare(left.day))); void photos.refresh(); say('Foto guardada. Sólo la ves tú.'); }} />
    <PhotoViewer photo={zoom} alt="Foto de progreso" onClose={() => setZoom(null)} />{toast}</IonPage>;
}
const later = (run: () => void) => window.setTimeout(run, 320);
/** El mes más reciente de ese año. */
const lastOf = (months: string[], year: string) => months.find((key) => key.startsWith(year)) ?? months[0];

function Month({ planned, month, days, period, assumed, today, onDay }: { planned: ReadonlySet<string>; month: string; days: Days; period(key: string): PeriodGuess; assumed(key: string): boolean; today: string; onDay(key: string): void }) {
  const [year, number] = month.split('-').map(Number);
  return <div className="month-grid">{weekLetters().map((letter, index) => <b key={index} aria-hidden="true">{letter}</b>)}
    {monthGrid(year, number - 1).map((key, index) => {
      if (!key) return <span key={`empty-${index}`} />;
      const item = days.get(key);
      const mark = item?.mark ?? 'none';
      const guess = !item?.food && assumed(key);
      const flow = period(key);
      return <button type="button" key={key} className={`is-${mark}${key === today ? ' is-today' : ''}`} disabled={!isPastDay(key)} aria-current={key === today ? 'date' : undefined} aria-label={[longDay(key), item ? translate(MARKS[mark]) : '', guess ? translate('Comidas sin registrar, día dado por cumplido') : '', item?.intimacy ? translate('Registro íntimo') : '', planned.has(key) ? translate('Salida planeada') : '', flow ? translate(flow === 'sure' ? 'Periodo' : 'Periodo estimado') : ''].filter(Boolean).join('. ')} onClick={() => onDay(key)}>
        <time translate="no">{Number(key.slice(8))}</time>{(mark === 'workout' || mark === 'food') && <i className={`mark is-${mark}`} />}{guess && mark === 'none' && <i className="mark is-assumed" />}{Boolean(item?.intimacy) && <i className="mark is-flame" />}{planned.has(key) && <i className="mark is-plan" />}{flow && <i className={`mark is-period${flow === 'sure' ? '' : ' is-guess'}`} />}</button>;
    })}</div>;
}

function Year({ year, days, today, onMonth }: { year: string; days: Days; today: string; onMonth(key: string): void }) {
  return <div className="year-grid">{Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, '0')}`;
    const totals = calendarTotals(days, key);
    const name = dateText(new Date(Number(year), index, 1), { month: 'long' });
    return <button type="button" key={key} disabled={key > today.slice(0, 7)} aria-label={t`${name}: ${totals.both} días completos, ${totals.workout} con ejercicio, ${totals.food} con plan cumplido`} onClick={() => onMonth(key)}><strong>{dateText(new Date(Number(year), index, 1), { month: 'short' }).replace('.', '')}</strong>
      <span aria-hidden="true">{monthGrid(Number(year), index).map((cell, place) => { const item = cell ? days.get(cell) : undefined; return <i key={place} className={cell ? `is-${item?.mark ?? 'none'}${item?.intimacy ? ' has-flame' : ''}${cell === today ? ' is-today' : ''}` : 'is-gap'} />; })}</span></button>;
  })}</div>;
}

function DayDetail({ day, snapshot, mark, log, locked, photos, onUnlock, onZoom, onActivity, onPhoto, onIntimate, onDeletePhoto, onClose }: { day: string; snapshot: VitamateSnapshot; mark: CalendarDay['mark']; log: PrivateLog; locked: boolean; photos: ProgressPhoto[]; onUnlock(): void; onZoom(url: string): void; onActivity(): void; onPhoto(): void; onIntimate(entry?: IntimacyEntry): void; onDeletePhoto(id: string): Promise<void>; onClose(): void }) {
  const units = useUnits();
  const { history } = useEngagement(snapshot);
  const [removing, setRemoving] = useState<{ photo?: ProgressPhoto; entry?: IntimacyEntry } | null>(null);
  const [error, setError] = useState('');
  const detail = dayDetail(history, day);
  const target = snapshot.nutritionTarget?.status === 'calculated' ? snapshot.nutritionTarget.calories : null;
  const intimate = log.adult && log.settings.on ? log.entries.filter(({ at }) => localDateKey(new Date(at)) === day) : [];
  const number = (value: number) => value.toLocaleString(uiLocale());
  const food = foodDay(history, day);
  const empty = !detail.sessions.length && !detail.meals && !detail.sleepMinutes && !detail.weightKg && !photos.length && !intimate.length;
  return <SheetFrame title={titleDay(day)} onClose={onClose}><div className="day-detail">
    {mark !== 'none' && <p className={`day-mark is-${mark}`}><i className={`mark is-${mark}`} />{MARKS[mark]}</p>}
    {empty && <p>No hay nada registrado este día. Si hiciste algo, todavía puedes agregarlo.</p>}
    {food === 'assumed' && <p className="social-note">No anotaste comidas, así que tu plan se da por cumplido. No suma a tu racha ni a tus totales.</p>}
    {detail.sessions.map((session) => <article key={session.id}><i><IonIcon icon={sportArt(session.sport ?? 'gym')} /></i><span><strong>{session.workoutDayId === 'vitarun' ? <Link to={`/vitarun/actividad/${session.id}`} onClick={onClose}>{session.workoutTitle}</Link> : session.workoutTitle}</strong><small>{t`${session.durationMinutes} min`}{session.caloriesBurned ? t` · ${number(session.caloriesBurned)} kcal` : ''}</small>{session.shared && <small translate="no">{sharedLine(session)}</small>}</span></article>)}
    {detail.meals > 0 && <article><i className="is-food"><IonIcon icon={restaurantOutline} /></i><span><strong>{target ? t`${number(Math.round(detail.nutrition.calories))} de ${number(target)} kcal` : t`${number(Math.round(detail.nutrition.calories))} kcal`}</strong><small>{detail.meals === 1 ? t`1 comida · ${Math.round(detail.nutrition.proteinG)} g de proteína` : t`${detail.meals} comidas · ${Math.round(detail.nutrition.proteinG)} g de proteína`}</small></span></article>}
    {detail.sleepMinutes !== null && <article><i><IonIcon icon={bedOutline} /></i><span><strong>{t`${Math.floor(detail.sleepMinutes / 60)} h ${detail.sleepMinutes % 60} min`}</strong><small>Sueño</small></span></article>}
    {detail.weightKg !== null && <article><i><IonIcon icon={scaleOutline} /></i><span><strong>{formatWeight(detail.weightKg, units.weight)}</strong><small>Peso</small></span></article>}
    {intimate.length > 0 && (locked ? <button type="button" className="day-locked" onClick={onUnlock}><IonIcon icon={lockClosed} />Ver registro privado</button> : intimate.map((entry) => <article key={entry.id} className="is-intimate"><i><IonIcon icon={flame} /></i><button type="button" className="social-open" onClick={() => onIntimate(entry)}><span><strong>{t`Íntimo · ${entry.minutes} min · ${EFFORT_LEVELS[entry.intensity].name}`}</strong><small>{t`${entry.kcal} kcal`}{entry.shared && t` · con ${entry.shared.name}`}</small>{intimacySummary(entry) && <small>{intimacySummary(entry)}</small>}{entry.note && <small translate="no">{entry.note}</small>}</span></button><button type="button" className="icon-button" aria-label="Eliminar registro" onClick={() => setRemoving({ entry })}><IonIcon icon={trashOutline} /></button></article>))}
    {photos.length > 0 && <div className="day-photos">{photos.map((photo) => <figure key={photo.id}><button type="button" onClick={() => onZoom(stableUrl(photo.url))}><img src={stableUrl(photo.url)} alt={translate(POSES[photo.pose])} /></button><figcaption>{POSES[photo.pose]}<button type="button" aria-label="Eliminar foto" onClick={() => setRemoving({ photo })}><IonIcon icon={trashOutline} /></button></figcaption></figure>)}</div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {(food === 'assumed' || food === 'partial') && <Link className="pill-button is-wide" to={`/nutricion?dia=${day}`} onClick={onClose}><IonIcon icon={restaurantOutline} />{food === 'assumed' ? 'Registrar comidas' : 'Completar comidas'}</Link>}
    <div className="day-actions"><button type="button" className="pill-button is-primary" onClick={onActivity}><IonIcon icon={addOutline} />Actividad</button>{log.adult && <><button type="button" className="pill-button" onClick={onPhoto}><IonIcon icon={cameraOutline} />Foto</button><button type="button" className="pill-button" onClick={() => onIntimate()}><IonIcon icon={flame} />Íntimo</button></>}</div>
    <IonAlert isOpen={removing !== null} onDidDismiss={() => setRemoving(null)} header={removing?.photo ? '¿Eliminar esta foto?' : '¿Eliminar este registro?'} message="No se puede recuperar." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Eliminar', role: 'destructive', handler: () => { if (removing?.entry) log.remove(removing.entry.id); else if (removing?.photo) void onDeletePhoto(removing.photo.id).catch((reason) => setError(errorText(reason, 'No se pudo. Inténtalo de nuevo.'))); } }]} />
  </div></SheetFrame>;
}

const shortDate = (key: string) => dateText(dateOf(key), { day: 'numeric', month: 'short', year: 'numeric' });
function Photos({ photos, error, onRetry, onAdd, onDay }: { photos: ProgressPhoto[] | null; error: string; onRetry(): void; onAdd(): void; onDay(key: string): void }) {
  const pairs = photoPairs(photos ?? []);
  const [pose, setPose] = useState<ProgressPose | null>(null);
  const pair = pairs.find((item) => item.pose === pose) ?? pairs[0];
  return <section className="progress-photos"><header className="care-head"><h2>Fotos de progreso</h2><button type="button" onClick={onAdd}>Agregar</button></header>
    {!photos ? error ? <p className="social-note">{error} <button type="button" className="inline-link" onClick={onRetry}>Reintentar</button></p> : <IonSpinner aria-label="Cargando" />
      : !photos.length ? <button type="button" className="photos-empty" onClick={onAdd}><IonIcon icon={cameraOutline} /><span><strong>Toma tu primera foto</strong><small>Misma luz, misma distancia y misma postura. En unas semanas podrás compararlas aquí.</small></span></button> : <>
        {pair && <>{pairs.length > 1 && <div className="care-chips">{pairs.map((item) => <button type="button" key={item.pose} aria-pressed={item.pose === pair.pose} onClick={() => setPose(item.pose)}>{POSES[item.pose]}</button>)}</div>}
          <div className="photo-compare">{[pair.first, pair.last].map((photo, index) => <figure key={photo.id}><img src={stableUrl(photo.url)} alt={index ? 'Foto más reciente' : 'Primera foto'} loading="lazy" /><figcaption><strong>{index ? 'Ahora' : 'Antes'}</strong>{shortDate(photo.day)}</figcaption></figure>)}</div></>}
        <div className="photo-strip">{photos.map((photo) => <button type="button" key={photo.id} aria-label={t`Foto del ${longDay(photo.day)}`} onClick={() => onDay(photo.day)}><img src={stableUrl(photo.url)} alt="" loading="lazy" /><small>{shortDate(photo.day)}</small></button>)}</div></>}
    <p className="social-note"><IonIcon icon={lockClosed} /> Sólo las ves tú. No se publican ni se analizan.</p></section>;
}

function AddPhoto({ open, day, taken, onClose, onSaved, onError }: { open: boolean; day: string; taken: ProgressPhoto[]; onClose(): void; onSaved(photo: ProgressPhoto): void; onError(text: string): void }) {
  const [pick, setPick] = useState<{ pose: ProgressPose; day: string } | null>(null);
  const [source, setSource] = useState(false);
  return <><Sheet open={open} onClose={onClose}><SheetFrame title="Foto de progreso" onClose={onClose}><div className="day-detail"><p>{t`Para el ${longDay(day)}. ¿Desde dónde la vas a tomar?`}</p><div className="settings-group">{(Object.keys(POSES) as ProgressPose[]).map((pose) => <button type="button" className="settings-row social-row" key={pose} onClick={() => { setPick({ pose, day }); onClose(); later(() => setSource(true)); }}><span className="settings-label">{POSES[pose]}{taken.some((photo) => photo.day === day && photo.pose === pose) && <small>Reemplaza la que ya tienes de este día</small>}</span><IonIcon icon={chevronForward} /></button>)}</div><p className="social-note"><IonIcon icon={lockClosed} /> Sólo la ves tú. Puedes borrarla cuando quieras.</p></div></SheetFrame></Sheet>
    <PhotoFlow open={source} onClose={() => setSource(false)} mode="free" action="Guardar" onError={onError} onDone={async ({ photos: [photo] }) => { if (!pick || !photo) return; try { onSaved(await progressApi.add(photo, pick.day, pick.pose)); } catch (reason) { onError(errorText(reason, 'No pudimos guardar la foto. Inténtalo de nuevo.')); throw reason; } }} /></>;
}
