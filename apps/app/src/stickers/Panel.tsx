import { errorText } from '../services/errorText';
import { useEffect, useState } from 'react';
import { IonActionSheet, IonIcon, IonModal } from '@ionic/react';
import { addOutline } from 'ionicons/icons';
import { t, translate } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { SheetFrame } from '../social/ui';
import { STICKERS, VitaSticker, stickerOf } from './art';
import { StickerCreator } from './Creator';
import { dropSticker, myStickers, noteSticker, recentStickers, type OwnSticker } from './library';
import './stickers.css';

/** Lo que se manda: uno de VITAMATE por su nombre, o la imagen de uno propio. */
export type StickerPick = { id: string } | { image: Blob };

export function StickerPanel({ owner, onClose, onPick }: { owner: string; onClose(): void; onPick(pick: StickerPick): void }) {
  const [mine, setMine] = useState<OwnSticker[] | null>(null);
  const [recent] = useState(() => recentStickers().filter((id) => stickerOf(id)));
  const [making, setMaking] = useState(false);
  const [removing, setRemoving] = useState<OwnSticker | null>(null);
  const [error, setError] = useState('');
  const load = () => void myStickers(owner).then(setMine, (reason: Error) => { setMine([]); setError(errorText(reason)); });
  useEffect(load, [owner]);
  const send = (id: string) => { noteSticker(id); workoutHaptics.tap(); onPick({ id }); };
  const cell = (id: string) => <button type="button" key={id} aria-label={t`Enviar sticker: ${translate(stickerOf(id)!.name)}`} onClick={() => send(id)}><VitaSticker id={id} /></button>;
  return <SheetFrame title="Stickers" onClose={onClose}><div className="sticker-panel">
    <h3>Tus stickers</h3><div className="sticker-shelf"><button type="button" className="sticker-create" onClick={() => setMaking(true)}><IonIcon icon={addOutline} /><small>Crear</small></button>{mine?.map((item) => <OwnCell key={item.id} item={item} onSend={() => { workoutHaptics.tap(); onPick({ image: item.image }); }} onHold={() => { workoutHaptics.tap(); setRemoving(item); }} />)}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {recent.length > 0 && <><h3>Recientes</h3><div className="sticker-shelf">{recent.map(cell)}</div></>}
    <h3 translate="no">VITAMATE</h3><div className="sticker-shelf">{STICKERS.map(({ id }) => cell(id))}</div></div>
    <IonModal className="full-modal" isOpen={making} onDidDismiss={() => setMaking(false)}>{making && <StickerCreator owner={owner} onClose={() => setMaking(false)} onReady={() => { setMaking(false); load(); }} />}</IonModal>
    <IonActionSheet isOpen={Boolean(removing)} header="Este sticker está guardado sólo en este dispositivo" onDidDismiss={() => setRemoving(null)} buttons={[{ text: 'Quitar sticker', role: 'destructive', handler: () => { if (removing) void dropSticker(removing.id).then(load, (reason: Error) => setError(errorText(reason))); } }, { text: 'Cancelar', role: 'cancel' }]} /></SheetFrame>;
}

function OwnCell({ item, onSend, onHold }: { item: OwnSticker; onSend(): void; onHold(): void }) {
  const [url, setUrl] = useState('');
  useEffect(() => { const link = URL.createObjectURL(item.image); setUrl(link); return () => URL.revokeObjectURL(link); }, [item.image]);
  useEffect(() => () => window.clearTimeout(hold.timer), []); const [hold] = useState({ timer: 0, held: false });
  return <button type="button" aria-label="Enviar sticker propio" onPointerDown={() => { hold.held = false; hold.timer = window.setTimeout(() => { hold.held = true; onHold(); }, 450); }} onPointerUp={() => window.clearTimeout(hold.timer)} onPointerLeave={() => window.clearTimeout(hold.timer)} onPointerCancel={() => window.clearTimeout(hold.timer)} onContextMenu={(event) => { event.preventDefault(); if (!hold.held) onHold(); }} onClick={() => { if (!hold.held) onSend(); }}>{url && <img src={url} alt="" draggable={false} />}</button>;
}
