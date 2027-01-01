import { errorText } from '../services/errorText';
import { useEffect, useRef, useState } from 'react';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { checkmarkOutline, chevronBack, musicalNote, pause, play, searchOutline } from 'ionicons/icons';
import { clipLength, clipStart, MUSIC_MOODS, songSearchLink, t, type MusicMood, type MusicTrack, type PostMusic, type SongResult, type TrackClip } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { workoutHaptics } from '../services/workoutActivity';
import { useRemote } from '../social/data';
import { Segments, SheetFrame } from '../social/ui';
import { soundTime, useCoverFeed, useSound } from './music';

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export const clipOf = (track: MusicTrack, wanted: number, start = track.hook): TrackClip => {
  const seconds = clipLength(wanted, track.seconds);
  return { kind: 'track', id: track.id, title: track.title, artist: track.artist, audio: track.audio, seconds, start: clipStart(start, seconds, track.seconds) };
};
export const useTracks = () => useRemote('tracks', networkApi.tracks);

/** Barras que se mueven mientras suena. */
export const Beat = ({ on }: { on: boolean }) => <i className={`beat${on ? ' is-on' : ''}`} aria-hidden="true"><b /><b /><b /></i>;

/** Elegir música: pistas que suenan, o una canción conocida que sólo se menciona. */
export function MusicPicker({ open, seconds, value, onPick, onClose }: { open: boolean; seconds: number; value: PostMusic | null; onPick(music: PostMusic | null): void; onClose(): void }) {
  return <IonModal className="music-modal" isOpen={open} onDidDismiss={onClose}>{open && <Picker seconds={seconds} value={value} onPick={onPick} onClose={onClose} />}</IonModal>;
}

function Picker({ seconds, value, onPick, onClose }: { seconds: number; value: PostMusic | null; onPick(music: PostMusic | null): void; onClose(): void }) {
  useCoverFeed();
  const { data: tracks, error, refresh } = useTracks();
  const [tab, setTab] = useState<'tracks' | 'songs'>(value?.kind === 'song' ? 'songs' : 'tracks');
  const [mood, setMood] = useState<MusicMood | 'all'>('all');
  const [hearing, setHearing] = useState<MusicTrack | null>(null);
  const [chosen, setChosen] = useState<TrackClip | null>(value?.kind === 'track' ? value : null);
  const status = useSound(hearing && clipOf(hearing, 30), Boolean(hearing) && !chosen, 'list');
  const track = chosen && tracks?.find(({ id }) => id === chosen.id);
  if (chosen && track) return <SheetFrame title={track.title} onClose={onClose} action={<button type="button" className="icon-button" aria-label="Ver todas las pistas" onClick={() => { setHearing(null); setChosen(null); }}><IonIcon icon={chevronBack} /></button>}>
    <Fragment track={track} seconds={seconds} start={chosen.start} current={value?.kind === 'track' && value.id === track.id} onDone={onPick} onRemove={() => onPick(null)} /></SheetFrame>;
  const shown = (tracks ?? []).filter((item) => mood === 'all' || item.mood === mood);
  return <SheetFrame title="Música" onClose={onClose}>
    <Segments label="Tipo de música" value={tab} onChange={(next) => { setHearing(null); setTab(next); }} options={[{ value: 'tracks', label: 'Pistas' }, { value: 'songs', label: 'Canciones' }]} />
    {tab === 'songs' ? <Songs value={value} onPick={onPick} /> : <>
      <div className="music-moods" role="group" aria-label="Ánimo">{(['all', ...Object.keys(MUSIC_MOODS)] as Array<MusicMood | 'all'>).map((id) => <button type="button" key={id} aria-pressed={mood === id} onClick={() => { workoutHaptics.tap(); setMood(id); }}>{id === 'all' ? 'Todas' : MUSIC_MOODS[id]}</button>)}</div>
      {!tracks && (error ? <p className="form-error" role="alert">{error} <button type="button" className="text-button" onClick={() => void refresh()}>Reintentar</button></p> : <p className="music-wait"><IonSpinner /></p>)}
      <ul className="music-list">{shown.map((item) => { const on = hearing?.id === item.id; return <li key={item.id} className={on ? 'is-on' : ''}>
        <button type="button" className={`music-play mood-${item.mood}`} aria-label={on ? t`Pausar ${item.title}` : t`Escuchar ${item.title}`} onClick={() => { workoutHaptics.tap(); setHearing(on ? null : item); }}>{on ? status === 'loading' ? <IonSpinner /> : <IonIcon icon={pause} /> : <IonIcon icon={play} />}</button>
        <button type="button" className="music-row" aria-label={t`Elegir ${item.title}`} onClick={() => { workoutHaptics.tap(); setHearing(null); setChosen(clipOf(item, seconds)); }}><span><strong translate="no">{item.title}</strong><small><span translate="no">{item.artist}</span> · {MUSIC_MOODS[item.mood]} · <span translate="no">{clock(item.seconds)}</span></small></span>{on && <Beat on={status === 'playing'} />}</button></li>; })}</ul>
      {status === 'failed' && <p className="form-error" role="alert">No pudimos reproducirla. Revisa tu conexión e inténtalo de nuevo.</p>}
    </>}
  </SheetFrame>;
}

/** Escoger qué parte suena. La ventana se arrastra sobre la silueta de la pista. */
function Fragment({ track, seconds, start: first, current, onDone, onRemove }: { track: MusicTrack; seconds: number; start: number; current: boolean; onDone(clip: TrackClip): void; onRemove(): void }) {
  const [start, setStart] = useState(() => clipOf(track, seconds, first).start);
  const [held, setHeld] = useState(false);
  const [playing, setPlaying] = useState(true);
  const clip = clipOf(track, seconds, start);
  const status = useSound(clip, playing && !held, 'fragment');
  const wave = useRef<HTMLDivElement>(null);
  const needle = useRef<HTMLSpanElement>(null);
  const grip = useRef(0);
  useEffect(() => {
    if (status !== 'playing') return undefined;
    let frame = 0;
    const step = () => { if (needle.current) needle.current.style.transform = `translateX(${Math.min(1, Math.max(0, (soundTime() - clip.start) / clip.seconds)) * (needle.current.parentElement?.clientWidth ?? 0)}px)`; frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [status, clip.start, clip.seconds]);
  const at = (x: number) => { const box = wave.current?.getBoundingClientRect(); return box ? (x - box.left) / box.width * track.seconds : 0; };
  const put = (time: number) => setStart(clipStart(time, clip.seconds, track.seconds));
  const room = track.seconds - clip.seconds;
  return <div className="music-fragment">
    <p>{t`Suena de ${clock(clip.start)} a ${clock(clip.start + clip.seconds)}`}</p>
    <div className={`music-wave${held ? ' is-held' : ''}`} ref={wave} role="slider" tabIndex={0} aria-label="Parte que suena" aria-valuemin={0} aria-valuemax={Math.round(room)} aria-valuenow={Math.round(clip.start)} aria-valuetext={`${clock(clip.start)} – ${clock(clip.start + clip.seconds)}`}
      onPointerDown={(event) => { const time = at(event.clientX); const inside = time >= clip.start && time <= clip.start + clip.seconds; grip.current = inside ? time - clip.start : clip.seconds / 2; event.currentTarget.setPointerCapture(event.pointerId); setHeld(true); workoutHaptics.tap(); put(time - grip.current); }}
      onPointerMove={(event) => { if (held) put(at(event.clientX) - grip.current); }} onPointerUp={() => setHeld(false)} onPointerCancel={() => setHeld(false)}
      onKeyDown={(event) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]; if (by) { event.preventDefault(); put(clip.start + by); } }}>
      {track.peaks.map((peak, index) => { const time = (index + .5) / track.peaks.length * track.seconds; return <i key={index} className={time >= clip.start && time <= clip.start + clip.seconds ? 'is-in' : ''} style={{ height: `${Math.max(8, peak ** 1.5 / 10)}%` }} />; })}
      <div style={{ left: `${clip.start / track.seconds * 100}%`, width: `${clip.seconds / track.seconds * 100}%` }}><span ref={needle} hidden={status !== 'playing'} /></div></div>
    <p className="social-note">{room < .5 ? 'Se usa completa.' : 'Arrastra para escoger la parte que más te guste.'}</p>
    <div className="music-actions"><button type="button" className="icon-button" aria-label={playing ? 'Pausar' : 'Escuchar'} onClick={() => setPlaying(!playing)}>{playing && status === 'loading' && !held ? <IonSpinner /> : <IonIcon icon={playing ? pause : play} />}</button>
      <button type="button" className="pill-button is-primary" onClick={() => { workoutHaptics.set(); onDone(clip); }}>Usar esta parte</button></div>
    {status === 'failed' && <p className="form-error" role="alert">No pudimos reproducirla. Revisa tu conexión e inténtalo de nuevo.</p>}
    {current && <button type="button" className="text-button is-danger" onClick={onRemove}>Quitar la música</button>}
  </div>;
}

function Songs({ value, onPick }: { value: PostMusic | null; onPick(music: PostMusic | null): void }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ query: string; songs: SongResult[]; error?: string } | null>(null);
  const [byHand, setByHand] = useState(false);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const query = text.trim();
  useEffect(() => {
    if (query.length < 2) { setFound(null); return undefined; }
    let live = true;
    const timer = window.setTimeout(() => { networkApi.songs(query).then((songs) => { if (live) setFound({ query, songs }); }, (reason: Error) => { if (live) setFound({ query, songs: [], error: errorText(reason) }); }); }, 550);
    return () => { live = false; window.clearTimeout(timer); };
  }, [query]);
  const choose = (song: SongResult) => { workoutHaptics.set(); onPick({ kind: 'song', ...song }); };
  const waiting = query.length > 1 && found?.query !== query;
  return <div className="music-songs">
    <p className="social-note">Las canciones de otros artistas no suenan aquí: tienen derechos de autor. Se ve su nombre y se abren en Apple Music.</p>
    {byHand ? <form onSubmit={(event) => { event.preventDefault(); if (title.trim() && artist.trim()) choose({ title: title.trim(), artist: artist.trim(), link: songSearchLink(title.trim(), artist.trim()) }); }}>
      <label className="field"><span>Canción</span><input value={title} maxLength={120} autoFocus onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="field"><span>Artista</span><input value={artist} maxLength={120} onChange={(event) => setArtist(event.target.value)} /></label>
      <button type="submit" className="pill-button is-primary is-wide" disabled={!title.trim() || !artist.trim()}>Agregar</button><button type="button" className="text-button" onClick={() => setByHand(false)}>Regresar al buscador</button></form> : <>
      <label className="music-search"><IonIcon icon={searchOutline} aria-hidden="true" /><input type="search" value={text} maxLength={80} placeholder="Canción o artista" aria-label="Buscar canción o artista" autoCorrect="off" enterKeyHint="search" onChange={(event) => setText(event.target.value)} />{waiting && <IonSpinner />}</label>
      {found?.error && <p className="form-error" role="alert">{found.error}</p>}
      {found && !found.error && !found.songs.length && !waiting && <p>No encontramos esa canción.</p>}
      <ul className="music-list">{(found?.songs ?? []).map((song) => <li key={song.link}><button type="button" className="music-row is-song" onClick={() => choose(song)}><IonIcon icon={musicalNote} /><span><strong translate="no">{song.title}</strong><small translate="no">{song.artist}</small></span>{value?.kind === 'song' && value.link === song.link && <IonIcon icon={checkmarkOutline} aria-label="Elegida" />}</button></li>)}</ul>
      <button type="button" className="text-button" onClick={() => { setTitle(query); setByHand(true); }}>Escribirla a mano</button></>}
    {value?.kind === 'song' && <button type="button" className="text-button is-danger" onClick={() => onPick(null)}>Quitar la música</button>}
  </div>;
}
