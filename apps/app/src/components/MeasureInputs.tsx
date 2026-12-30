import { useState } from 'react';
import { feetAndInches, feetToCm, IMPERIAL_UNITS, METRIC_UNITS, parseDecimal, QUANTITY_LABELS, quantityFromGrams, quantityToGrams, weightFromKg, weightToKg, type HeightUnit, type MeasurementUnits, type QuantityUnit, type WeightUnit, t } from '@vitamate/domain';

const clean = (value: string) => value.replace(/[^\d.,]/g, '').slice(0, 7);

/** Conserva el texto tal como se escribe y entrega siempre kilos (o null si está vacío). */
export function WeightField({ label, kg, unit, placeholder, onChange }: { label: string; kg: number | null; unit: WeightUnit; placeholder?: string; onChange(kg: number | null): void }) {
  const [text, setText] = useState(() => kg ? String(weightFromKg(kg, unit)) : '');
  const [shownUnit, setShownUnit] = useState(unit);
  if (shownUnit !== unit) {
    setShownUnit(unit);
    setText(kg ? String(weightFromKg(kg, unit)) : '');
  }
  return <label className="field"><span>{label} ({unit})</span><input inputMode="decimal" autoComplete="off" value={text} placeholder={placeholder} onChange={(event) => {
    const next = clean(event.target.value);
    setText(next);
    const value = parseDecimal(next);
    onChange(value === null ? null : weightToKg(value, unit));
  }} /></label>;
}

export function HeightField({ cm, unit, onChange }: { cm: number | null; unit: HeightUnit; onChange(cm: number | null): void }) {
  const initial = cm ? feetAndInches(cm) : null;
  const [feet, setFeet] = useState(initial ? String(initial.feet) : '');
  const [inches, setInches] = useState(initial ? String(initial.inches) : '');
  const [text, setText] = useState(cm ? String(Math.round(cm)) : '');
  const [shownUnit, setShownUnit] = useState(unit);
  if (shownUnit !== unit) {
    setShownUnit(unit);
    setFeet(initial ? String(initial.feet) : '');
    setInches(initial ? String(initial.inches) : '');
    setText(cm ? String(Math.round(cm)) : '');
  }
  if (unit === 'cm') return <label className="field"><span>Estatura (cm)</span><input inputMode="decimal" autoComplete="off" value={text} onChange={(event) => { const next = clean(event.target.value); setText(next); onChange(parseDecimal(next)); }} /></label>;
  const update = (nextFeet: string, nextInches: string) => {
    setFeet(nextFeet);
    setInches(nextInches);
    const whole = parseDecimal(nextFeet);
    onChange(whole === null ? null : feetToCm(whole, parseDecimal(nextInches) ?? 0));
  };
  return <div className="field height-field" role="group" aria-label="Estatura en pies y pulgadas"><span>Estatura</span><div>
    <label><input aria-label="Pies" inputMode="numeric" value={feet} onChange={(event) => update(event.target.value.replace(/\D/g, '').slice(0, 1), inches)} /> ft</label>
    <label><input aria-label="Pulgadas" inputMode="numeric" value={inches} onChange={(event) => update(feet, event.target.value.replace(/\D/g, '').slice(0, 2))} /> in</label>
  </div></div>;
}

const QUANTITY_UNITS: QuantityUnit[] = ['g', 'oz', 'lb', 'kg', 'ml', 'floz', 'cup', 'l'];

/** Cantidad de un alimento en la unidad que tenga a la mano la persona. */
export function QuantityField({ grams, defaultUnit, label = 'Cantidad', onChange }: { grams: number | null; defaultUnit: QuantityUnit; label?: string; onChange(grams: number | null): void }) {
  const [unit, setUnit] = useState<QuantityUnit>(defaultUnit);
  const [text, setText] = useState(() => grams ? String(quantityFromGrams(grams, defaultUnit)) : '');
  const drink = ['ml', 'floz', 'cup', 'l'].includes(unit);
  return <div className="field quantity-field" role="group" aria-label={label}><span>{label}</span><div>
    <input aria-label={t`${label}, valor`} inputMode="decimal" autoComplete="off" value={text} onChange={(event) => {
      const next = clean(event.target.value);
      setText(next);
      const value = parseDecimal(next);
      onChange(value ? quantityToGrams(value, unit) : null);
    }} />
    <select aria-label="Unidad" value={unit} onChange={(event) => {
      const next = event.target.value as QuantityUnit;
      setUnit(next);
      setText(grams ? String(quantityFromGrams(grams, next)) : '');
    }}>{QUANTITY_UNITS.map((item) => <option key={item} value={item}>{QUANTITY_LABELS[item]}</option>)}</select>
  </div>{unit !== 'g' && grams ? <small>{drink ? t`Se calcula como ${Math.round(grams)} g, con densidad parecida al agua.` : t`Equivale a ${Math.round(grams)} g.`}</small> : null}</div>;
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange(value: T): void }) {
  return <div className="segmented" role="group" aria-label={label}>{options.map(([option, text]) => <button type="button" key={option} aria-pressed={value === option} className={value === option ? 'is-active' : ''} onClick={() => onChange(option)}>{text}</button>)}</div>;
}

export function UnitSystemPicker({ value, onChange }: { value: MeasurementUnits; onChange(value: MeasurementUnits): void }) {
  const system = value.weight === 'lb' && value.height === 'ft' ? 'imperial' : 'metric';
  return <Segmented label="Sistema de medidas" value={system} options={[['metric', 'Kilos y centímetros'], ['imperial', 'Libras y pies']]} onChange={(next) => onChange(next === 'imperial' ? IMPERIAL_UNITS : METRIC_UNITS)} />;
}
