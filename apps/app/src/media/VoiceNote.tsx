import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { arrowUp, chevronBack, mic, pause, play, refresh, trashOutline } from 'ionicons/icons';
import type { VoiceNote } from '@vitamate/domain';
import { timeText, useVoicePlayer, voiceLabel, type useVoiceNote } from './voice';

/** Nota de voz en la conversación: se escucha, se adelanta tocando las barras y se acelera. */
export function VoicePlayer({ note, link }: { note: VoiceNote; link?: () => Promise<string> }) {
  const { state, at, rate, toggle, seek, speed } = useVoicePlayer(note, link);
  const ratio = Math.min(1, at / Math.max(.1, note.seconds));
  const stop = (event: { stopPropagation(): void }) => event.stopPropagation();
  const jump = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); seek((event.clientX - box.left) / box.width); };
  const keys = (event: KeyboardEvent) => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); seek(ratio + (event.key === 'ArrowRight' ? .05 : -.05)); } };
  return <div className="voice-note"><button type="button" className="voice-play" aria-label={state === 'playing' ? 'Pausar' : voiceLabel(note.seconds)} onClick={() => void toggle()}>{state === 'loading' ? <IonSpinner /> : <IonIcon icon={state === 'playing' ? pause : state === 'failed' ? refresh : play} />}</button>
    <div className="voice-wave" role="slider" tabIndex={0} aria-label="Posición" aria-valuemin={0} aria-valuemax={Math.round(note.seconds)} aria-valuenow={Math.round(at)} onPointerDown={(event) => { stop(event); event.currentTarget.setPointerCapture(event.pointerId); jump(event); }} onPointerMove={(event) => { if (event.buttons) jump(event); }} onKeyDown={keys}>
      {note.peaks.map((peak, index) => <i key={index} className={index / note.peaks.length < ratio ? 'is-on' : ''} style={{ height: `${peak}%` }} />)}</div>
    {state === 'playing' || rate !== 1 ? <button type="button" className="voice-rate" aria-label="Velocidad" translate="no" onClick={speed}>{`${rate}×`}</button> : <time translate="no">{timeText(at > 0 ? at : note.seconds)}</time>}</div>;
}

/** Ocupa el lugar del campo de texto mientras se graba. */
export function RecordBar({ voice }: { voice: ReturnType<typeof useVoiceNote> }) {
  const { recording } = voice;
  if (!recording) return null;
  return <div className={`record-bar${recording.held ? ' is-held' : ''}`} role="status" aria-label="Grabando nota de voz" style={{ '--away': recording.pull } as CSSProperties}>
    <button type="button" className="chat-tool" aria-label="Descartar nota de voz" onClick={voice.cancel}><IonIcon icon={trashOutline} /></button>
    <div className="record-live"><i /><time translate="no">{timeText(recording.seconds)}</time>{recording.held ? <span><IonIcon icon={chevronBack} />Desliza para cancelar</span> : <div aria-hidden="true">{recording.levels.map((level, index) => <b key={index} style={{ height: `${Math.min(100, 10 + level * 420)}%` }} />)}</div>}</div>
    <button type="button" className="chat-send is-ready" aria-label="Enviar nota de voz" onPointerDown={(event) => event.preventDefault()} onClick={voice.send}><IonIcon icon={recording.held ? mic : arrowUp} /></button></div>;
}
