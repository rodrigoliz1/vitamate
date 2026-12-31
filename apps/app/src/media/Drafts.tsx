import { useCallback, useEffect, useState } from 'react';
import { IonActionSheet, IonIcon, IonModal } from '@ionic/react';
import { albumsOutline, chevronForward, trashOutline } from 'ionicons/icons';
import { t } from '@vitamate/domain';
import { workoutHaptics } from '../services/workoutActivity';
import { SheetFrame } from '../social/ui';
import { draftDays, dropDraft, listDrafts, type Draft } from './draftStore';

/** Los borradores vigentes de esta cuenta en este dispositivo. */
export function useDrafts(owner: string, kinds?: ReadonlyArray<Draft['kind']>) {
  const [all, setAll] = useState<Draft[]>([]);
  const refresh = useCallback(() => { void listDrafts(owner).then(setAll, () => setAll([])); }, [owner]);
  useEffect(refresh, [refresh]);
  return { drafts: kinds ? all.filter(({ kind }) => kinds.includes(kind)) : all, refresh };
}

const NAMES: Record<Draft['kind'], string> = { story: 'Historia', post: 'Publicación', reel: 'Reel' };

export function DraftsSheet({ open, drafts, onOpen, onChange, onClose }: { open: boolean; drafts: Draft[]; onOpen(draft: Draft): void; onChange(): void; onClose(): void }) {
  const [dropping, setDropping] = useState<Draft | null>(null);
  const left = (at: number) => { const days = draftDays(at); return days === 1 ? 'Se borra hoy o mañana' : t`Se borra en ${days} días`; };
  return <><IonModal isOpen={open} onDidDismiss={onClose}>{open && <SheetFrame title="Borradores" onClose={onClose}>
    <p>Se guardan sólo en este dispositivo durante 7 días.</p>
    {drafts.length ? <div className="settings-group draft-list">{drafts.map((draft) => <div key={draft.id} className="settings-row"><button type="button" onClick={() => { workoutHaptics.tap(); onOpen(draft); }}>
      <span className="draft-thumb">{draft.thumb ? <img src={draft.thumb} alt="" /> : <IonIcon icon={albumsOutline} />}</span>
      <span className="social-setting"><strong>{NAMES[draft.kind]}</strong>{draft.text && <small translate="no" className="draft-text">{draft.text}</small>}<small>{left(draft.at)}</small></span><IonIcon icon={chevronForward} /></button>
      <button type="button" className="icon-button" aria-label="Eliminar borrador" onClick={() => setDropping(draft)}><IonIcon icon={trashOutline} /></button></div>)}</div> : <p className="social-note">No tienes borradores.</p>}
  </SheetFrame>}</IonModal>
  <IonActionSheet isOpen={Boolean(dropping)} header="¿Eliminar este borrador?" onDidDismiss={() => setDropping(null)} buttons={[{ text: 'Eliminar', role: 'destructive', handler: () => { if (dropping) void dropDraft(dropping.id).then(onChange, onChange); } }, { text: 'Cancelar', role: 'cancel' }]} /></>;
}
