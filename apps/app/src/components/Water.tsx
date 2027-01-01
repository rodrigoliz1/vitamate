import { useState } from 'react';
import { IonIcon, IonModal } from '@ionic/react';
import { addOutline, closeOutline, removeOutline, waterOutline } from 'ionicons/icons';
import { dateText, parseDecimal, t } from '@vitamate/domain';
import type { AppPreferences, VitamateSnapshot } from '../data/localRepository';
import { GLASS, litres, WATER_GOAL, waterOf, waterTotal } from '../models/pills';
import { workoutHaptics } from '../services/workoutActivity';
import { SheetFrame } from '../social/ui';
import { useToday } from '../state/today';

export interface WaterActions { addWater(ml: number, at?: string): string; deleteWater(id: string): void; savePreferences(changes: Partial<AppPreferences>): void }
const QUICK = [GLASS, 500, 750];

/** Cuánta agua lleva hoy. Un toque suma un vaso; al abrirla se corrige, se pone otra cantidad o se cambia la meta. */
export function WaterCard({ snapshot, actions }: { snapshot: VitamateSnapshot; actions: WaterActions }) {
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState('');
  const logs = waterOf(snapshot.waterLogs, today);
  const total = waterTotal(logs);
  const goal = snapshot.preferences.waterGoalMl ?? snapshot.nutritionTarget?.waterMl ?? WATER_GOAL;
  const add = (ml: number) => { workoutHaptics.tap(); actions.addWater(ml); };
  const amount = parseDecimal(other);
  const valid = amount !== null && Number.isFinite(amount) && amount >= 10 && amount <= 3_000;
  const setGoal = (next: number) => { workoutHaptics.tap(); actions.savePreferences({ waterGoalMl: Math.min(6_000, Math.max(500, next)) }); };
  return <section className={`water-card${total >= goal ? ' is-done' : ''}`} aria-label="Agua de hoy">
    <button type="button" className="water-open" onClick={() => setOpen(true)}><i className="water-glass" aria-hidden="true"><b style={{ transform: `scaleY(${Math.min(1, total / goal)})` }} /><IonIcon icon={waterOutline} /></i><span><strong>{litres(total)}</strong><small>{total >= goal ? 'Llegaste a tu meta de agua' : t`de ${litres(goal)} de agua hoy`}</small></span></button>
    <div><button type="button" className="pill-button" onClick={() => add(GLASS)} aria-label="Sumar un vaso de 250 ml"><IonIcon icon={addOutline} />Vaso</button><button type="button" className="pill-button" onClick={() => add(500)} aria-label="Sumar una botella de 500 ml"><IonIcon icon={addOutline} />Botella</button></div>
    <IonModal isOpen={open} onDidDismiss={() => setOpen(false)}>{open && <SheetFrame title="Agua de hoy" onClose={() => setOpen(false)}>
      <p className="water-total"><strong>{litres(total)}</strong> {t`de ${litres(goal)}`}</p>
      <div className="water-quick">{QUICK.map((ml) => <button type="button" key={ml} className="pill-button" onClick={() => add(ml)}>+{ml} ml</button>)}</div>
      <form className="water-other" onSubmit={(event) => { event.preventDefault(); if (!valid) return; add(Math.round(amount)); setOther(''); }}><input inputMode="numeric" aria-label="Otra cantidad en mililitros" placeholder="Otra cantidad (ml)" value={other} maxLength={5} onChange={(event) => setOther(event.target.value)} /><button type="submit" className="pill-button is-primary" disabled={!valid}>Sumar</button></form>
      <div className="settings-group"><div className="settings-row"><span className="settings-label">Meta diaria<small>Ajústala a lo que te funcione o te hayan indicado.</small></span><span className="water-goal"><button type="button" className="icon-button" aria-label="Bajar la meta" onClick={() => setGoal(goal - 250)}><IonIcon icon={removeOutline} /></button><b>{litres(goal)}</b><button type="button" className="icon-button" aria-label="Subir la meta" onClick={() => setGoal(goal + 250)}><IonIcon icon={addOutline} /></button></span></div></div>
      {logs.length > 0 && <div className="settings-group water-list">{logs.map((log) => <div className="settings-row" key={log.id}><span className="settings-label">{log.ml} ml<small>{dateText(new Date(log.at), { timeStyle: 'short' })}</small></span><button type="button" className="icon-button" aria-label={t`Quitar ${log.ml} ml`} onClick={() => actions.deleteWater(log.id)}><IonIcon icon={closeOutline} /></button></div>)}</div>}
    </SheetFrame>}</IonModal>
  </section>;
}
