import { IonIcon } from '@ionic/react';
import { addOutline, removeCircleOutline } from 'ionicons/icons';
import { isTime, MEAL_LABELS, type MealType, type RoutineSchedule } from '@vitamate/domain';

const WEEK: Array<[number, string, string]> = [[1, 'L', 'Lunes'], [2, 'M', 'Martes'], [3, 'X', 'Miércoles'], [4, 'J', 'Jueves'], [5, 'V', 'Viernes'], [6, 'S', 'Sábado'], [0, 'D', 'Domingo']];

export function Switch({ checked, label, onChange }: { checked: boolean; label: string; onChange(value: boolean): void }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><i /></button>;
}

export function RoutineEditor({ value, onChange }: { value: RoutineSchedule; onChange(value: RoutineSchedule): void }) {
  const editMeal = (id: string, changes: Partial<RoutineSchedule['meals'][number]>) => onChange({ ...value, meals: value.meals.map((meal) => meal.id === id ? { ...meal, ...changes } : meal) });
  const toggleDay = (day: number) => {
    const days = value.trainingDays.includes(day) ? value.trainingDays.filter((item) => item !== day) : [...value.trainingDays, day];
    if (days.length) onChange({ ...value, trainingDays: days.sort() });
  };
  const addSnack = () => onChange({ ...value, meals: [...value.meals, { id: `snack-${Date.now()}`, type: 'snack', time: '11:00', enabled: true }].sort((a, b) => a.time.localeCompare(b.time)) as RoutineSchedule['meals'] });

  return <div className="routine-editor">
    <h3>Comidas</h3>
    <div className="settings-group">
      {value.meals.map((meal) => <div className="settings-row" key={meal.id}>
        {meal.type === 'snack'
          ? <button type="button" className="routine-remove" aria-label="Quitar colación" onClick={() => onChange({ ...value, meals: value.meals.filter(({ id }) => id !== meal.id) })}><IonIcon icon={removeCircleOutline} /></button>
          : null}
        <span className="settings-label">{MEAL_LABELS[meal.type as MealType]}</span>
        <input type="time" aria-label={`Hora de ${MEAL_LABELS[meal.type]}`} value={meal.time} disabled={!meal.enabled} onChange={(event) => { if (isTime(event.target.value)) editMeal(meal.id, { time: event.target.value }); }} />
        <Switch checked={meal.enabled} label={`Avisar ${MEAL_LABELS[meal.type]}`} onChange={(enabled) => editMeal(meal.id, { enabled })} />
      </div>)}
      {value.meals.length < 8 && <button type="button" className="settings-row settings-row--action" onClick={addSnack}><IonIcon icon={addOutline} />Agregar colación</button>}
    </div>
    <h3>Entrenamiento</h3>
    <div className="settings-group">
      <div className="settings-row settings-row--days"><div className="weekday-picker" role="group" aria-label="Días de entrenamiento">
        {WEEK.map(([day, short, name]) => <button type="button" key={day} aria-label={name} aria-pressed={value.trainingDays.includes(day)} className={value.trainingDays.includes(day) ? 'is-active' : ''} onClick={() => toggleDay(day)}>{short}</button>)}
      </div></div>
      <div className="settings-row"><span className="settings-label">Hora de entrenar</span><input type="time" aria-label="Hora de entrenar" value={value.trainingTime} onChange={(event) => { if (isTime(event.target.value)) onChange({ ...value, trainingTime: event.target.value }); }} /></div>
    </div>
  </div>;
}
