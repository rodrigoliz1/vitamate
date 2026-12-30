import { IonButton, IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { checkmarkCircle, trashOutline } from 'ionicons/icons';
import { useState } from 'react';
import { SheetFrame, useSubmit } from '../social/ui';
import { COACH_LOOKS, type CoachVoice } from '../state/coachLook';

interface CoachOptionsProps {
  open: boolean;
  voice: CoachVoice;
  temporary: boolean;
  canClear: boolean;
  busy: boolean;
  onClose(): void;
  onVoice(voice: CoachVoice): void;
  onTemporary(on: boolean): void;
  onClear(forget: boolean): Promise<void>;
}

const LOOKS: Array<{ voice: CoachVoice; label: string }> = [{ voice: 'marin', label: 'Voz femenina' }, { voice: 'cedar', label: 'Voz masculina' }];

export function CoachOptions(props: CoachOptionsProps) {
  return <IonModal isOpen={props.open} onDidDismiss={props.onClose}>{props.open && <Options {...props} />}</IonModal>;
}

function Options({ voice, temporary, canClear, busy, onClose, onVoice, onTemporary, onClear }: CoachOptionsProps) {
  const [clearing, setClearing] = useState(false);
  const [forget, setForget] = useState(false);
  const { busy: sending, error, submit } = useSubmit();
  const toggle = (label: string, hint: string, on: boolean, onClick: () => void) => <div className="settings-row"><span className="social-setting"><strong>{label}</strong><small>{hint}</small></span><button type="button" role="switch" className="switch" aria-label={label} aria-checked={on} disabled={busy || sending} onClick={onClick}><i /></button></div>;
  if (clearing) return <SheetFrame title="¿Limpiar la conversación?" onClose={onClose}>
    <p>Se borran los mensajes y las transcripciones de llamadas en todos tus dispositivos. No se puede deshacer. Tus comidas, entrenamientos y metas se quedan.</p>
    <div className="settings-group">{toggle('Olvidar también lo que sabe de mí', 'Gustos y detalles que fue aprendiendo al platicar.', forget, () => setForget(!forget))}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <IonButton expand="block" className="coach-clear-button" disabled={sending || busy} onClick={() => void submit(async () => { await onClear(forget); onClose(); })}>{sending ? <IonSpinner /> : 'Limpiar conversación'}</IonButton>
    <IonButton expand="block" fill="clear" disabled={sending} onClick={() => setClearing(false)}>Cancelar</IonButton>
  </SheetFrame>;
  return <SheetFrame title="VITACOACH" onClose={onClose}>
    <div className="coach-looks" role="radiogroup" aria-label="Foto y voz de VITACOACH">
      {LOOKS.map((look) => <button type="button" role="radio" aria-checked={look.voice === voice} key={look.voice} onClick={() => onVoice(look.voice)}>
        <img src={COACH_LOOKS[look.voice].photo} alt="" /><IonIcon icon={checkmarkCircle} aria-hidden="true" /><span>{look.label}</span></button>)}
    </div>
    <p className="coach-looks-note">Es un coach con inteligencia artificial. La foto y la voz son sólo su presentación, y la voz cambia en tu próxima llamada.</p>
    <div className="settings-group">
      {toggle('Chat temporal', 'No se guarda y no usa lo que ya platicaron.', temporary, () => { onTemporary(!temporary); onClose(); })}
      <button type="button" className="settings-row settings-row--action coach-clear" disabled={busy || !canClear} onClick={() => setClearing(true)}><span className="social-setting"><strong>Limpiar conversación</strong><small>{canClear ? 'Empieza de cero con tu coach.' : 'Todavía no hay mensajes guardados.'}</small></span><IonIcon icon={trashOutline} aria-hidden="true" /></button>
    </div>
  </SheetFrame>;
}
