import { useEffect, useMemo, useRef, useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { newspaperOutline, shareOutline } from 'ionicons/icons';
import { useParams } from 'react-router-dom';
import { dateText, translate, uiLocale, type RunCard } from '@vitamate/domain';
import { RUN_SPORTS, shareLines, visibleParts, type RunActivity, type SharePrivacy } from '@vitamate/domain/run';
import { Skeleton } from '../social/page';
import { PostComposer } from '../social/PostCard';
import { Sheet } from '../social/Sheets';
import { shareImage } from '../services/share';
import { RunPhoto, useTrack } from './Activity';
import { CARD_SIZES, loadPicture, paintRunCard, type CardArtInput, type CardBack, type CardSize } from './cardArt';
import { readRunPhoto, syncRun, type RunRecords } from './data';
import { recordsIn } from './finish';
import { beats, clock, useFormat } from './format';
import { recordName } from './Home';
import { onPhone, RunMap } from './native';
import { shareApi } from './remote';
import { Chips, Empty, Shell, Toggle, useAct, useRunApp, useSay, Wait } from './ui';

const COLORS = ['#c6e372', '#ffffff', '#ffb454', '#6fd3ff', '#ff8fb1'];
type Metric = 'distance' | 'time' | 'pace' | 'up' | 'hr' | 'kcal' | 'elapsed';
export function SharePage() { const { id } = useParams<{ id: string }>(); return <Shell key={id} title="Compartir" back={`/vitarun/actividad/${id}`}>{(records) => { const run = records.activities.find((item) => item.id === id); return run ? <Editor run={run} records={records} /> : <Empty title="Esta actividad ya no está" text="Se eliminó o es de otra cuenta." />; }}</Shell>; }
function Editor({ run, records }: { run: RunActivity; records: RunRecords }) {
  const f = useFormat(), say = useSay(), { userId, social } = useRunApp(), [busy, act] = useAct(), { data: opened, failed } = useTrack(run), { summary } = run, sport = RUN_SPORTS[run.sport], me = social.overview?.me;
  const [privacy, setPrivacy] = useState<SharePrivacy>(records.settings.share), [size, setSize] = useState<CardSize>('story'), [back, setBack] = useState<CardBack>(run.photos?.length ? 'photo' : onPhone && run.shape.length ? 'map' : 'plain'), [photo, setPhoto] = useState(run.photos?.[0] ?? ''), [color, setColor] = useState(COLORS[0]!), [logo, setLogo] = useState(true), [dated, setDated] = useState(true), [title, setTitle] = useState(run.title), [chosen, setChosen] = useState<Metric[]>(['distance', 'time', 'pace', ...(summary.up ? ['up' as const] : [])]);
  const wins = useMemo(() => recordsIn(run), [run]), [win, setWin] = useState<(typeof wins)[number]['id'] | ''>(wins[0]?.id ?? ''), record = win ? `${translate('Récord')}: ${recordName(win)}` : '';
  // Hasta que se abre el recorrido no hay dibujo: sin él no se sabe qué recortar.
  const lines = useMemo(() => opened ? shareLines(visibleParts(opened.analysis.points, records.zones, privacy)) : [], [opened, records.zones, privacy]);
  const all: Array<[Metric, string, string | null]> = [['distance', 'Distancia', f.far(summary.meters)], ['time', 'Tiempo', clock(summary.active)], ['pace', sport.pace ? 'Ritmo' : 'Velocidad', summary.pace ? f.rate(run.sport, summary.pace) : null], ['up', 'Desnivel', summary.up === null ? null : f.climb(summary.up)], ['elapsed', 'Tiempo total', clock(summary.elapsed)], ['hr', 'Pulso promedio', summary.hr && !privacy.hideBody ? beats(summary.hr) : null], ['kcal', 'Calorías', summary.kcal && !privacy.hideBody ? `${Math.round(summary.kcal)} kcal` : null]];
  const options = all.filter((item): item is [Metric, string, string] => item[2] !== null), metrics = options.filter(([id]) => chosen.includes(id)).slice(0, 5).map(([, label, value]) => ({ label: translate(label), value })), key = JSON.stringify([size, back, photo, color, logo, dated, title, metrics, record, lines]);
  const [picture, setPicture] = useState<{ url: string; canvas: HTMLCanvasElement } | null>(null), [working, setWorking] = useState(true), maps = useRef(new Map<string, string>());
  useEffect(() => {
    if (!opened && run.hasTrack && !failed) return undefined;
    let gone = false; setWorking(true);
    const timer = window.setTimeout(() => void (async () => {
      let image: HTMLImageElement | null = null, real = back;
      try {
        if (back === 'photo' && photo) { const data = await readRunPhoto(photo); if (data) image = await loadPicture(data); }
        if (back === 'map' && lines.length) { const [W, H] = CARD_SIZES[size], name = `${size}${JSON.stringify(lines)}`; if (!maps.current.has(name)) maps.current.set(name, (await RunMap.picture({ lines, width: W / 2, height: H / 2, dark: true })).image); image = await loadPicture(maps.current.get(name)!); }
      } catch { if (!gone) say(translate('Sin conexión no hay mapa; usamos el trazo.')); }
      if (!image) real = 'plain';
      const input: CardArtInput = { size, back: real, image, lines, color, title: title.trim(), when: dated ? dateText(new Date(run.at), { day: 'numeric', month: 'long', year: 'numeric' }, uiLocale()) : '', record, logo, metrics }, canvas = await paintRunCard(input);
      if (gone) return;
      setPicture({ canvas, url: canvas.toDataURL('image/jpeg', .8) }); setWorking(false);
    })().catch(() => { if (!gone) setWorking(false); }), 180);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [key, opened, failed]);
  const [card, setCard] = useState<RunCard | null>(null), cut = privacy.hideStart || privacy.hideEnd;
  return <><div className={`vr-poster is-${size}`}>{picture ? <img src={picture.url} alt={translate('Vista previa de tu tarjeta')} /> : <Skeleton rows={1} tall />}{working && <IonSpinner />}</div>
    <div className="vr-two"><button type="button" className="pill-button is-primary" disabled={working || !picture || Boolean(busy)} onClick={() => void act('image', () => shareImage(picture!.canvas, `${f.far(summary.meters)} · ${clock(summary.active)}`))}><IonIcon icon={shareOutline} />Compartir</button>{userId && me && <button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => void act('post', async () => { await syncRun(); setCard(await shareApi.card(run.id, privacy, record || undefined)); })}><IonIcon icon={newspaperOutline} /><Wait busy={busy === 'post'}>Publicar</Wait></button>}</div>
    <section><h2>Privacidad</h2><div className="settings-group"><Toggle label="No incluir el recorrido" on={privacy.hideMap} onChange={(hideMap) => setPrivacy({ ...privacy, hideMap })} /><Toggle label="Ocultar pulso y calorías" on={privacy.hideBody} onChange={(hideBody) => setPrivacy({ ...privacy, hideBody })} /></div>{!privacy.hideMap && <><p className="vr-label">Ocultar el principio y el final</p><Chips label="Ocultar el principio y el final" value={privacy.hideStart} options={[[0, 'No'], [200, '200 m'], [500, '500 m'], [1_000, '1 km']]} onChange={(meters) => setPrivacy({ ...privacy, hideStart: meters, hideEnd: meters })} /></>}<p className="vr-quiet">{records.zones.length ? 'Tus zonas ocultas siempre se recortan.' : !privacy.hideMap && !cut ? 'Así se ve dónde empiezas y terminas. Si es tu casa, mejor ocúltalo.' : 'Puedes agregar zonas ocultas en Privacidad.'} {failed && run.hasTrack ? translate('No pudimos abrir el recorrido, así que no se incluye.') : ''}</p></section>
    <section><h2>Diseño</h2><Chips label="Formato" value={size} options={[['story', 'Historia'], ['square', 'Cuadrada'], ['wide', 'Horizontal']]} onChange={(next) => setSize(next)} /><Chips label="Fondo" value={back} options={[...(onPhone && run.shape.length ? [['map', 'Mapa']] as const : []), ...(run.photos?.length ? [['photo', 'Foto']] as const : []), ['plain', 'Trazo']]} onChange={(next) => setBack(next)} />{back === 'photo' && (run.photos?.length ?? 0) > 1 && <div className="vr-photos">{run.photos!.map((id) => <span key={id} className={id === photo ? 'is-chosen' : ''}><RunPhoto id={id} onClick={() => setPhoto(id)} /></span>)}</div>}
      <div className="vr-colors" role="radiogroup" aria-label="Color">{COLORS.map((value) => <button type="button" role="radio" key={value} aria-checked={color === value} aria-label={value} style={{ background: value }} onClick={() => setColor(value)} />)}<label aria-label="Otro color"><input type="color" value={color} onChange={(event) => setColor(event.target.value)} /></label></div>
      <label className="field"><span>Título</span><input value={title} maxLength={60} onChange={(event) => setTitle(event.target.value)} /></label><div className="settings-group"><Toggle label="Fecha" on={dated} onChange={setDated} /><Toggle label="Logotipo de VITAMATE" on={logo} onChange={setLogo} /></div></section>
    <section><h2>Datos</h2><div className="vr-chips">{options.map(([id, name]) => <button type="button" key={id} aria-pressed={chosen.includes(id)} onClick={() => setChosen(chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id])}>{name}</button>)}</div>{wins.length > 0 && <Chips label="Récord" value={win} options={[['', 'Sin récord'], ...wins.map((item): [typeof win, string] => [item.id, recordName(item.id)])]} onChange={(next) => setWin(next)} />}</section>
    {me && <Sheet open={Boolean(card)} onClose={() => setCard(null)}>{card && <PostComposer me={me} friends={social.overview?.friends ?? []} isOpen={undefined} choices={[{ label: 'Mi actividad', card }]} initialCard={card} onClose={() => setCard(null)} onKept={() => setCard(null)} onPosted={() => { setCard(null); say(translate('Publicado.')); }} />}</Sheet>}</>;
}
