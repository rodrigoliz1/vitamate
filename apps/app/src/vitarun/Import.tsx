import { useMemo, useRef, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { checkmarkCircle, documentText, heart } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { t, translate } from '@vitamate/domain';
import { readRunFile, RUN_FILE_LIMIT, sameRun, RUN_SPORTS, type RunSample, type RunSportId, type RunTrack } from '@vitamate/domain/run';
import { errorText } from '../services/errorText';
import { shareFile } from '../services/share';
import { runState, type RunRecords } from './data';
import { bring, withBeats } from './finish';
import { clock, shortDate, sportName, usualTitle, useFormat } from './format';
import { onPhone, VitaRun, type HealthItem } from './native';
import { Shell, useAct, useRunApp, useSay, Wait } from './ui';

const sportOf = ({ type, indoor }: HealthItem): RunSportId => type === 'cycling' ? indoor ? 'indoor_ride' : 'ride' : type === 'hiking' ? 'hike' : type === 'walking' ? indoor ? 'treadmill' : 'walk' : indoor ? 'treadmill' : 'run';
interface Result { name: string; text: string; id?: string }
export function ImportPage() { return <Shell title="Importar y exportar">{(records) => <Import records={records} />}</Shell>; }
function Import({ records }: { records: RunRecords }) {
  const { weightKg } = useRunApp(), say = useSay(), f = useFormat(), input = useRef<HTMLInputElement>(null), [busy, act] = useAct(), [results, setResults] = useState<Result[]>([]), [health, setHealth] = useState<HealthItem[] | null>(null), [going, setGoing] = useState('');
  const files = (list: File[]) => act('files', async () => {
    const made: Result[] = [];
    for (const file of list.slice(0, 50)) {
      try {
        if (file.size > RUN_FILE_LIMIT) throw new Error(translate('El archivo es demasiado grande.'));
        const read = readRunFile(file.name, new Uint8Array(await file.arrayBuffer()));
        if (!read.track || !read.at) throw new Error(translate('Trae un recorrido sin horas: impórtalo como ruta.'));
        const sport = read.sport ?? 'run', { run, fresh } = await bring({ at: read.at, sport, source: 'file', title: read.name || usualTitle(sport, Date.parse(read.at)), track: read.track, weightKg });
        made.push({ name: file.name, text: fresh ? `${f.far(run.summary.meters)} · ${clock(run.summary.active)}` : translate('Ya la tenías'), id: run.id });
      } catch (reason) { made.push({ name: file.name, text: errorText(reason, 'No pudimos leer ese archivo.') }); }
      setResults([...made]);
      await new Promise((done) => { window.setTimeout(done, 0); });
    }
  });
  const look = () => act('health', async () => { const { ok } = await VitaRun.healthAsk({ write: false }); if (!ok) { say(translate('Salud no está disponible en este dispositivo.')); return; } setHealth((await VitaRun.healthList({ days: 365 })).items); });
  const fromHealth = async (item: HealthItem) => { setGoing(item.id); try {
    const { data } = await VitaRun.healthRead({ id: item.id }), { samples, beats, pauses, laps, end } = JSON.parse(data) as { samples: RunSample[]; beats: Array<[number, number]>; pauses: RunTrack['pauses']; laps: number[]; end: number }, sport = sportOf(item), track: RunTrack = { samples: withBeats(samples, beats), pauses, laps, end }, located = samples.length > 1;
    await bring({ at: new Date(item.at).toISOString(), sport, source: 'health', title: usualTitle(sport, item.at), track, weightKg, ...(!located && item.meters > 0 ? { typedMeters: item.meters } : {}), more: { healthId: item.id } });
  } finally { setGoing(''); } };
  const known = useMemo(() => new Set((health ?? []).filter((item) => sameRun(records.activities, { at: new Date(item.at).toISOString(), seconds: item.elapsed, family: RUN_SPORTS[sportOf(item)].family, healthId: item.id })).map(({ id }) => id)), [health, records.activities]), fresh = health?.filter(({ id }) => !known.has(id)) ?? [];
  const everything = () => { const { manualKeys: _keys, gone: _gone, ...all } = runState().records; return shareFile('vitarun.json', JSON.stringify({ app: 'VITAMATE', made: new Date().toISOString(), ...all }, null, 1)); };
  return <><section><h2>Desde un archivo</h2><p className="vr-quiet">GPX, TCX o FIT de tu reloj o de otra app. Puedes elegir varios. Se leen aquí mismo y quedan privados.</p><button type="button" className="pill-button is-primary is-wide" disabled={Boolean(busy)} onClick={() => input.current?.click()}><IonIcon icon={documentText} /><Wait busy={busy === 'files'}>Elegir archivos</Wait></button><input ref={input} type="file" multiple accept=".gpx,.tcx,.fit,application/gpx+xml,application/vnd.garmin.tcx+xml,application/octet-stream" hidden onChange={(event) => { const list = [...event.target.files ?? []]; event.target.value = ''; if (list.length) void files(list); }} />
      {results.length > 0 && <div className="vr-list">{results.map(({ name, text, id }, index) => id ? <Link key={index} to={`/vitarun/actividad/${id}`} className="vr-row"><IonIcon icon={checkmarkCircle} className="is-done" /><span><strong translate="no">{name}</strong><small>{text}</small></span></Link> : <p key={index} className="vr-row"><span><strong translate="no">{name}</strong><small className="is-alert">{text}</small></span></p>)}</div>}</section>
    {onPhone && <section><h2>Desde Apple Salud</h2>{!health ? <><p className="vr-quiet">Trae lo que grabaste con tu Apple Watch u otras apps. Tú eliges cuáles.</p><button type="button" className="pill-button is-wide" disabled={Boolean(busy)} onClick={() => void look()}><IonIcon icon={heart} /><Wait busy={busy === 'health'}>Buscar en Salud</Wait></button></> : !health.length ? <p className="vr-quiet">No encontramos actividades. Si esperabas verlas, revisa el permiso en Salud → Compartir → Apps.</p> : <>
      {fresh.length > 1 && <button type="button" className="pill-button is-wide" disabled={Boolean(busy)} onClick={() => void act('all', async () => { for (const item of fresh) await fromHealth(item); })}><Wait busy={busy === 'all'}>{t`Traer las ${fresh.length} que faltan`}</Wait></button>}<div className="vr-list">{health.slice(0, 200).map((item) => <button type="button" key={item.id} className="vr-row" disabled={known.has(item.id) || Boolean(busy)} onClick={() => void act('one', () => fromHealth(item))}><span><strong>{sportName(sportOf(item))} · {f.far(item.meters)}</strong><small>{shortDate(new Date(item.at).toISOString())} · {clock(item.active)} · <span translate="no">{item.source}</span></small></span><em>{going === item.id ? <IonSpinner /> : known.has(item.id) ? 'Ya está' : 'Traer'}</em></button>)}</div></>}</section>}
    <section><h2>Llevarte tus datos</h2><p className="vr-quiet">Cada actividad se exporta en GPX o TCX desde su pantalla, y el historial en CSV desde Rendimiento.</p><button type="button" className="pill-button is-wide" onClick={() => void everything().catch((reason) => say(errorText(reason)))}>Exportar todo en JSON</button></section></>;
}
