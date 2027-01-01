import { useState, type CSSProperties } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronForward, ellipseOutline, flower, locationOutline, moon } from 'ionicons/icons';
import { Link, Redirect, useParams } from 'react-router-dom';
import { localDateKey, t, uiLocale } from '@vitamate/domain';
import { BIBLE, CATHOLIC_PRAYERS, EVANGELICAL_TEXTS, MYSTERIES, hebrewDate, isChurch, isFaith, islamicDate, mysteriesFor, PASSAGES, PRAYER_METHODS, prayerTimes, qibla, season, SEASONS, shabbat, TRADITIONS, upcomingFaith, upcomingFeasts, type Count, type Faith, type MysterySet, type PrayerMethod, type SoulVault } from '@vitamate/domain/soul';
import { useBack } from '../services/useBack';
import { workoutHaptics } from '../services/workoutActivity';
import { useToast } from '../social/page';
import { Switch } from '../components/RoutineEditor';
import { Daily, Sacred } from './Home';
import { soul } from './store';
import { longDay, Night, Shell, type SoulProps } from './shell';

export function PathPage({ userId }: SoulProps) {
  return <Shell title="Mi camino" userId={userId}>{(vault) => vault.path === 'secular' ? <Redirect to="/vitasoul/ajustes" /> : isChurch(vault.path) ? <Path vault={vault} church={vault.path} /> : isFaith(vault.path) ? <FaithPath vault={vault} faith={vault.path} /> : null}</Shell>;
}
function Path({ vault, church }: { vault: SoulVault; church: 'catolico' | 'cristiano' }) {
  const today = localDateKey();
  const now = SEASONS[season(today)];
  const catholic = church === 'catolico';
  const set = MYSTERIES[mysteriesFor(new Date().getDay())];
  return <>
    <section className="so-season" style={{ '--season': now.color } as CSSProperties}><small>Tiempo litúrgico</small><h2 translate="no" lang="es">{now.name}</h2><p translate="no" lang="es">{now.about}</p></section>
    <Daily vault={vault} today={today} />
    {catholic && <Link to="/vitasoul/rosario" className="so-row"><i><IonIcon icon={flower} /></i><span><strong>Santo Rosario</strong><small translate="no">{set.name}</small></span><IonIcon icon={chevronForward} /></Link>}
    <Link to="/vitasoul/noche" className="so-row"><i><IonIcon icon={moon} /></i><span><strong>{catholic ? 'Examen del día' : 'Oración de la noche'}</strong><small>Con tu cierre del día</small></span><IonIcon icon={chevronForward} /></Link>
    <section><h2>Próximas fechas</h2><ul className="so-dates">{upcomingFeasts(today, church).map((feast) => <li key={feast.day + feast.name}><strong translate="no" lang="es">{feast.name}</strong><small>{longDay(feast.day)}</small></li>)}</ul><p className="so-muted">{catholic ? 'Calendario de la Iglesia en México. Tu diócesis o parroquia puede variar.' : 'Cada iglesia celebra de forma distinta: aquí van las fechas más compartidas.'}</p></section>
    <section><h2>Oraciones</h2>{catholic ? CATHOLIC_PRAYERS.map((prayer) => <details key={prayer.id} className="so-prayer"><summary translate="no">{prayer.title}</summary><p translate="no" lang="es">{prayer.text}</p><small>{prayer.source}</small></details>)
      : EVANGELICAL_TEXTS.map((ref) => <details key={ref} className="so-prayer"><summary translate="no">{BIBLE[ref]![0]}</summary><p translate="no" lang="es">{BIBLE[ref]![1]}</p><small translate="no">Reina-Valera 1909</small></details>)}</section>
    <section><h2>Pasajes</h2>{PASSAGES.map(([ref]) => <details key={ref} className="so-prayer"><summary translate="no">{BIBLE[ref]![0]}</summary><p translate="no" lang="es">{BIBLE[ref]![1]}</p></details>)}</section>
    <p className="so-muted">{catholic ? 'Los pasajes son de la Reina-Valera 1909, una traducción protestante de dominio público. Una traducción católica está en preparación.' : 'Los pasajes son de la Reina-Valera 1909, de dominio público.'} VITASOUL acompaña tu oración; no sustituye a tu comunidad ni a tu guía espiritual.</p>
  </>;
}

const prayer = (id: string) => CATHOLIC_PRAYERS.find((item) => item.id === id)!;
interface Bead { title: string; text: string; mystery?: number; intro?: string; count?: string }
function beads(set: MysterySet): Bead[] {
  const say = (id: string, extra: Partial<Bead> = {}): Bead => ({ title: prayer(id).title, text: prayer(id).text, ...extra });
  const aves = (many: number, extra: Partial<Bead>) => Array.from({ length: many }, (_, index) => say('ave', { ...extra, count: `${index + 1}/${many}` }));
  return [say('senal'), say('credo'), say('padre'), ...aves(3, {}), say('gloria'),
    ...MYSTERIES[set].list.flatMap(({ name, ref }, index) => [
      { title: name, text: ref ? BIBLE[ref]![1] : 'La Escritura no narra este misterio: la Iglesia lo enseña como parte de su fe.', intro: ref ? BIBLE[ref]![0] : '', mystery: index },
      say('padre', { mystery: index }), ...aves(10, { mystery: index }), say('gloria', { mystery: index }),
    ]), say('salve'), say('senal')];
}

export function RosaryPage({ userId }: SoulProps) {
  return <Night label="Santo Rosario" back="/vitasoul/camino" userId={userId}>{(vault) => vault.path === 'catolico' ? <Rosary /> : <Redirect to="/vitasoul" />}</Night>;
}
function Rosary() {
  const [set, setSet] = useState<MysterySet>(() => mysteriesFor(new Date().getDay()));
  const [at, setAt] = useState(-1);
  const goBack = useBack();
  const list = beads(set);
  const bead = list[at];
  const go = (next: number) => { setAt(next); if (next >= list.length) workoutHaptics.done(); else workoutHaptics.tap(); };
  if (at < 0) return <><div className="so-center"><h2 translate="no">{MYSTERIES[set].name}</h2><ol className="so-examen" translate="no" lang="es">{MYSTERIES[set].list.map((item) => <li key={item.name}><strong>{item.name}</strong></li>)}</ol><div className="so-times" role="radiogroup" aria-label="Misterios">{(Object.keys(MYSTERIES) as MysterySet[]).map((id) => <button type="button" key={id} role="radio" aria-checked={set === id} translate="no" onClick={() => setSet(id)}>{MYSTERIES[id].name.replace('Misterios ', '')}</button>)}</div></div><footer><button type="button" className="so-go" onClick={() => go(0)}>Empezar</button></footer></>;
  if (!bead) return <><div className="so-center"><h2>Rosario completo</h2><p>Quédate en silencio el tiempo que necesites.</p></div><footer><button type="button" className="so-go" onClick={() => goBack('/vitasoul/camino')}>Terminar</button></footer></>;
  return <><div className="so-center so-bead"><small translate="no">{bead.mystery === undefined ? MYSTERIES[set].name : `${bead.mystery + 1}. ${MYSTERIES[set].list[bead.mystery]!.name}`}</small><h2 translate="no">{bead.title}{bead.count && <em>{bead.count}</em>}</h2>{bead.intro && <cite translate="no">{bead.intro} · Reina-Valera 1909</cite>}<p translate="no" lang="es" aria-live="polite">{bead.text}</p></div>
    <span className="so-progress" role="progressbar" aria-label={t`Avance del rosario`} aria-valuenow={at + 1} aria-valuemin={0} aria-valuemax={list.length}><b style={{ width: `${((at + 1) / list.length) * 100}%` }} /></span>
    <footer><button type="button" className="so-go" onClick={() => go(at + 1)}>Siguiente</button><button type="button" className="so-plain" onClick={() => setAt(at - 1)}>Anterior</button></footer></>;
}

/** Judaísmo, islam, budismo e hinduismo comparten pantalla; cambia lo que cada tradición usa. */
function FaithPath({ vault, faith }: { vault: SoulVault; faith: Faith }) {
  const today = localDateKey();
  const tradition = TRADITIONS[faith];
  const date = faith === 'judio' ? hebrewDate(today) : faith === 'islam' ? islamicDate(today) : null;
  return <>
    <section className="so-season" style={{ '--season': tradition.color } as CSSProperties}><small>Mi camino</small><h2 translate="no" lang="es">{date ? `${date.day} de ${date.name} de ${date.year}` : tradition.name}</h2><p translate="no" lang="es">{date ? `${tradition.name} · el día empieza al anochecer de la víspera` : tradition.about}</p></section>
    <Daily vault={vault} today={today} />
    {(faith === 'islam' || faith === 'judio') && <Times vault={vault} today={today} faith={faith} />}
    {tradition.counts.map((count, index) => <Link key={count.title} to={`/vitasoul/cuenta/${index}`} className="so-row"><i style={{ background: tradition.color }}><IonIcon icon={ellipseOutline} /></i><span><strong translate="no" lang="es">{count.title}</strong><small translate="no" lang="es">{count.about}</small></span><IonIcon icon={chevronForward} /></Link>)}
    <Link to="/vitasoul/noche" className="so-row"><i><IonIcon icon={moon} /></i><span><strong translate="no" lang="es">{tradition.night}</strong><small>Con tu cierre del día</small></span><IonIcon icon={chevronForward} /></Link>
    <section><h2>Próximas fechas</h2><ul className="so-dates">{upcomingFaith(today, faith).map((feast) => <li key={feast.day + feast.name}><strong translate="no" lang="es">{feast.name}</strong><small>{longDay(feast.day)}</small></li>)}</ul><p className="so-muted" translate="no" lang="es">{tradition.feastNote}</p></section>
    <section><h2>Oraciones</h2>{tradition.prayers.map((item) => <details key={item.id} className="so-prayer"><summary translate="no" lang="es">{item.title}</summary><Sacred item={item} lang={tradition.lang} /><small translate="no" lang="es">{item.source}{item.text && tradition.credit ? ` · ${tradition.credit}` : ''}</small></details>)}</section>
    <section><h2>Lecturas</h2>{tradition.readings.map((item) => <details key={item.name} className="so-prayer"><summary translate="no" lang="es">{item.name}</summary><Sacred item={item} lang={tradition.lang} /></details>)}</section>
    <p className="so-muted">VITASOUL acompaña tu práctica; no sustituye a tu comunidad ni a tu guía espiritual.</p>
  </>;
}

const clock = (at: Date | null) => at ? new Intl.DateTimeFormat(uiLocale(), { hour: 'numeric', minute: '2-digit' }).format(at) : '—';
/** Horas según el sol de donde estás. El lugar se redondea a un kilómetro y se queda cifrado en el teléfono. */
function Times({ vault, today, faith }: { vault: SoulVault; today: string; faith: 'islam' | 'judio' }) {
  const [say, toast] = useToast();
  const [busy, setBusy] = useState(false);
  const { place } = vault;
  const method = vault.prayer?.method ?? 'mwl', hanafi = Boolean(vault.prayer?.hanafi);
  const locate = () => {
    if (!navigator.geolocation) { say('Este dispositivo no puede compartir su ubicación.'); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => { setBusy(false); soul.set(() => ({ place: { lat: Math.round(coords.latitude * 100) / 100, lng: Math.round(coords.longitude * 100) / 100 } })); },
      () => { setBusy(false); say('No pudimos ver tu ubicación. Revisa el permiso en Ajustes.'); }, { maximumAge: 600_000, timeout: 15_000 });
  };
  const title = faith === 'islam' ? 'Horas de oración' : 'Horas de Shabat';
  if (!place) return <section><h2>{title}</h2><p className="so-muted">Se calculan en tu teléfono con la posición del sol. Tu ubicación no sale de aquí.</p><button type="button" className="pill-button is-primary so-wide" disabled={busy} onClick={locate}><IonIcon icon={locationOutline} /> {busy ? 'Buscando…' : 'Usar mi ubicación'}</button>{toast}</section>;
  const foot = <p className="so-muted">{faith === 'islam' ? 'Son aproximadas: pueden variar unos minutos. Si tu mezquita publica un horario, sigue el suyo.' : 'Son aproximadas: velas 18 minutos antes de la puesta del sol. Tu comunidad puede usar otra costumbre.'} <button type="button" className="so-link" disabled={busy} onClick={locate}>Actualizar ubicación</button></p>;
  if (faith === 'judio') { const { candles, ends } = shabbat(today, place); return <section><h2>{title}</h2><ul className="so-dates so-hours"><li><strong>Encendido de velas, viernes</strong><b>{clock(candles)}</b></li><li><strong>Termina Shabat, sábado</strong><b>{clock(ends)}</b></li></ul>{foot}{toast}</section>; }
  const times = prayerTimes(today, place, method, hanafi), now = Date.now();
  const next = times.find((time) => time.id !== 'sol' && time.at && time.at.getTime() > now)?.id;
  return <section><h2>{title}</h2><ul className="so-dates so-hours">{times.map((time) => <li key={time.id} className={time.id === next ? 'is-next' : ''}><strong translate="no" lang="es">{time.name}</strong>{time.id === next && <small>Sigue</small>}<b>{clock(time.at)}</b></li>)}</ul>
    <div className="so-qibla"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" /><text x="32" y="13">N</text><path d="M32 14 40 42 32 36 24 42Z" transform={`rotate(${qibla(place)} 32 32)`} /></svg><p><strong>{t`Alquibla: ${Math.round(qibla(place))}° desde el norte`}</strong><small>Usa la app Brújula de tu iPhone para encontrar esos grados.</small></p></div>
    <div className="settings-group"><label className="settings-row"><span className="settings-label">Método de cálculo</span><select value={method} translate="no" onChange={(event) => soul.set(() => ({ prayer: { method: event.target.value as PrayerMethod, hanafi } }))}>{Object.entries(PRAYER_METHODS).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}</select></label>
      <div className="settings-row"><span className="settings-label">Áser según la escuela hanafí</span><Switch checked={hanafi} label="Áser según la escuela hanafí" onChange={(value) => soul.set(() => ({ prayer: { method, hanafi: value } }))} /></div></div>{foot}{toast}</section>;
}

/** Tasbih, mala o japa: se toca toda la pantalla y vibra. No se guarda ni suma puntos. */
export function CountPage({ userId }: SoulProps) {
  const { id } = useParams<{ id: string }>();
  return <Night label="Cuenta" back="/vitasoul/camino" userId={userId}>{(vault) => { const count = isFaith(vault.path) ? TRADITIONS[vault.path].counts[Number(id)] : undefined; return count && isFaith(vault.path) ? <Counter count={count} lang={TRADITIONS[vault.path].lang} /> : <Redirect to="/vitasoul" />; }}</Night>;
}
function Counter({ count, lang }: { count: Count; lang: string }) {
  const [done, setDone] = useState(0);
  const goBack = useBack();
  const total = count.rounds.reduce((sum, round) => sum + round.many, 0);
  let before = 0;
  const round = count.rounds.find((item) => { if (done < before + item.many) return true; before += item.many; return false; });
  const tap = () => { const next = done + 1; setDone(next); if (next === before + round!.many) workoutHaptics.done(); else workoutHaptics.tap(); };
  if (!round) return <><div className="so-center"><h2>Cuenta completa</h2><p>Quédate en silencio el tiempo que necesites.</p></div><footer><button type="button" className="so-go" onClick={() => goBack('/vitasoul/camino')}>Terminar</button><button type="button" className="so-plain" onClick={() => setDone(0)}>Repetir</button></footer></>;
  const at = done - before;
  return <><button type="button" className="so-count" onClick={tap} aria-label={t`${round.latin || round.text}: ${at} de ${round.many}`}>
    <svg viewBox="0 0 240 240" aria-hidden="true"><circle cx="120" cy="120" r="110" /><circle cx="120" cy="120" r="110" pathLength="1" style={{ strokeDashoffset: 1 - at / round.many }} /></svg>
    <span><b key={done}>{at}</b><small>/ {round.many}</small></span></button>
    <div className="so-center is-tight so-mantra"><h2 translate="no" lang={lang} dir="auto">{round.text}</h2>{round.latin && round.latin !== round.text && <p translate="no">{round.latin}</p>}<small translate="no" lang="es">{round.sense}</small></div>
    <span className="so-progress" role="progressbar" aria-label="Avance" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total}><b style={{ width: `${(done / total) * 100}%` }} /></span>
    <footer><p className="so-safe">Toca el círculo en cada repetición.</p><button type="button" className="so-plain" disabled={!done} onClick={() => setDone(done - 1)}>Corregir una</button></footer></>;
}
