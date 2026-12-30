import { useEffect, useRef, useState } from 'react';
import { IonIcon, IonModal, useIonRouter } from '@ionic/react';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { musicalNotes, openOutline, pause, play, volumeHigh, volumeMute } from 'ionicons/icons';
import { songLink, type PostMusic, type TrackClip } from '@vitamate/domain';
import { Beat } from '../media/MusicPicker';
import { setQuiet, useCovered, useCoverFeed, useQuiet, useSound } from '../media/music';
import { SheetFrame } from './ui';

export const trackOf = (music: PostMusic | null | undefined): TrackClip | null => music?.kind === 'track' && music.audio ? music : null;

/** Título y artista; al tocarlo se abre su hoja. */
export function MusicName({ music, playing, className, onClick }: { music: PostMusic; playing: boolean; className: string; onClick(): void }) {
  return <button type="button" className={className} onClick={onClick}>{playing ? <Beat on /> : <IonIcon icon={musicalNotes} aria-hidden="true" />}<span translate="no"><b>{music.title}</b> · {music.artist}</span></button>;
}

/** Música de una publicación. Suena la que va pasando por el centro de la pantalla, si la persona ya activó el sonido. */
export function PostMusicLine({ music, id, open, video, stopped }: { music: PostMusic; id: string; open?: boolean; video?: boolean; stopped?: boolean }) {
  const line = useRef<HTMLDivElement>(null);
  const [centered, setCentered] = useState(false);
  const [asked, setAsked] = useState(false);
  const [sheet, setSheet] = useState(false);
  const quiet = useQuiet();
  const covered = useCovered();
  const track = trackOf(music);
  const sounds = Boolean(track);
  useEffect(() => {
    const post = line.current?.closest('.post');
    if (!post || !sounds) return undefined;
    const middle = new IntersectionObserver(([entry]) => setCentered(entry.isIntersecting), { rootMargin: open ? '0px' : '-46% 0px -46% 0px' });
    const visible = new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) setAsked(false); });
    middle.observe(post);
    visible.observe(post);
    return () => { middle.disconnect(); visible.disconnect(); };
  }, [sounds, open]);
  const status = useSound(track, (centered || asked) && !quiet && !covered && !stopped, `post:${id}`, () => setQuiet(true));
  return <div className="post-music" ref={line}><MusicName music={music} playing={status === 'playing'} className="post-music-name" onClick={() => setSheet(true)} />
    {track && !video && <button type="button" className="icon-button" aria-label={quiet ? 'Activar sonido' : 'Quitar sonido'} onClick={() => { setAsked(quiet); setQuiet(!quiet); }}><IonIcon icon={quiet ? volumeMute : volumeHigh} /></button>}
    <MusicSheet music={sheet ? music : null} onClose={() => setSheet(false)} /></div>;
}

export function MusicSheet({ music, onClose, onLeave }: { music: PostMusic | null; onClose(): void; onLeave?(): void }) {
  return <IonModal className="music-sheet" isOpen={Boolean(music)} onDidDismiss={onClose}>{music && <Detail music={music} onClose={onClose} onLeave={onLeave} />}</IonModal>;
}
function Detail({ music, onClose, onLeave }: { music: PostMusic; onClose(): void; onLeave?(): void }) {
  useCoverFeed();
  const router = useIonRouter();
  const track = trackOf(music);
  const [playing, setPlaying] = useState(true);
  const status = useSound(track, playing, 'sheet', () => setPlaying(false));
  const use = (place: 'historia' | 'publicacion') => { onClose(); onLeave?.(); window.setTimeout(() => router.push(`/social?${new URLSearchParams({ pista: track?.id ?? '', desde: String(track?.start ?? 0), en: place })}`), 260); };
  const link = music.kind === 'song' ? songLink(music.link) : null;
  return <SheetFrame title="Música" onClose={onClose}>
    <div className="music-detail"><span><IonIcon icon={musicalNotes} /></span><div><strong translate="no">{music.title}</strong><small translate="no">{music.artist}</small></div>
      {track && <button type="button" className="icon-button" aria-label={playing ? 'Pausar' : 'Escuchar'} onClick={() => setPlaying(!playing)}>{status === 'playing' ? <Beat on /> : <IonIcon icon={playing ? pause : play} />}</button>}</div>
    {track ? <><button type="button" className="pill-button is-primary is-wide" onClick={() => use('historia')}>Usar en una historia</button><button type="button" className="pill-button is-wide" onClick={() => use('publicacion')}>Usar en una publicación</button></>
      : <><p className="social-note">Esta canción no suena en VITAMATE. Escúchala completa en Apple Music.</p>{link && <button type="button" className="pill-button is-primary is-wide" onClick={() => { if (Capacitor.isNativePlatform()) void Browser.open({ url: link }).catch(() => undefined); else window.open(link, '_blank', 'noopener,noreferrer'); }}><IonIcon icon={openOutline} />Abrir en Apple Music</button>}</>}
  </SheetFrame>;
}
