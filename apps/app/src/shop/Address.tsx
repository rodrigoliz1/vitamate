import { useState } from 'react';
import { IonIcon } from '@ionic/react';
import { addOutline, checkmarkCircle, ellipseOutline, locationOutline } from 'ionicons/icons';
import { MEXICAN_STATES, type SavedAddress, type ShopAddress } from '@vitamate/domain';
import { shopApi } from '../services/shop';
import { SheetFrame, useSubmit } from '../social/ui';
import { EMPTY_ADDRESS } from './cart';
import { Submit, Switch } from './parts';

const FIELDS: Array<{ key: keyof ShopAddress; label: string; auto: string; mode?: 'tel' | 'numeric'; max: number; half?: boolean; optional?: boolean }> = [
  { key: 'name', label: 'Nombre de quien recibe', auto: 'name', max: 80 }, { key: 'phone', label: 'Teléfono', auto: 'tel', mode: 'tel', max: 18 }, { key: 'line', label: 'Calle y número', auto: 'address-line1', max: 120 }, { key: 'area', label: 'Colonia', auto: 'address-level3', max: 80, half: true, optional: true },
  { key: 'zip', label: 'Código postal', auto: 'postal-code', mode: 'numeric', max: 5, half: true }, { key: 'city', label: 'Ciudad', auto: 'address-level2', max: 80, half: true }, { key: 'state', label: 'Estado', auto: 'address-level1', max: 60, half: true }, { key: 'hint', label: 'Referencias (opcional)', auto: 'off', max: 160, optional: true },
];
export function addressProblem(address: ShopAddress): string {
  if (address.name.trim().length < 3) return 'Escribe el nombre de quien recibe.';
  if (address.phone.replace(/\D/g, '').length < 10) return 'Escribe un teléfono de 10 números.';
  if (address.line.trim().length < 4) return 'Escribe la calle y el número.';
  if (!/^\d{5}$/.test(address.zip)) return 'El código postal lleva 5 números.';
  return address.city.trim().length < 2 || address.state.trim().length < 2 ? 'Escribe la ciudad y el estado.' : '';
}
export function AddressFields({ value, onChange, skip = [] }: { value: ShopAddress; onChange(next: ShopAddress): void; skip?: Array<keyof ShopAddress> }) {
  return <div className="address-grid">{FIELDS.filter(({ key }) => !skip.includes(key)).map(({ key, label, auto, mode, max, half, optional }) => <label className={`field${half ? ' is-half' : ''}`} key={key}><span>{label}</span>
    {key === 'state' ? <select name={auto} autoComplete={auto} value={value.state} onChange={(event) => onChange({ ...value, state: event.target.value })}><option value="">Elige</option>{[...new Set([...(value.state && !MEXICAN_STATES.includes(value.state) ? [value.state] : []), ...MEXICAN_STATES])].map((state) => <option key={state} translate="no">{state}</option>)}</select>
      : <input name={auto} autoComplete={auto} inputMode={mode} maxLength={max} required={!optional} value={value[key]} onChange={(event) => { const text = event.target.value; onChange({ ...value, [key]: key === 'zip' ? text.replace(/\D/g, '') : text }); }} />}</label>)}</div>;
}
export const AddressText = ({ address }: { address: ShopAddress }) => <span translate="no">{address.line}{address.area && `, ${address.area}`}<br />{`${address.zip} ${address.city}, ${address.state}`}</span>;

const LABELS = ['Casa', 'Trabajo', 'Gimnasio'];
export function AddressForm({ current, first, onClose, onSaved }: { current: SavedAddress | null; /** Será la única: queda como principal. */ first: boolean; onClose(): void; onSaved(all: SavedAddress[], id: string): void }) {
  const [id] = useState(() => current?.id ?? crypto.randomUUID());
  const [address, setAddress] = useState<ShopAddress>(() => { const { id: _id, label: _label, main: _main, ...known } = current ?? { ...EMPTY_ADDRESS, id: '', label: '', main: false }; return known; });
  const [label, setLabel] = useState(current?.label ?? 'Casa');
  const [main, setMain] = useState(current?.main ?? first);
  const { busy, error, submit } = useSubmit();
  const save = () => submit(async () => { const problem = addressProblem(address); if (problem) throw new Error(problem); onSaved(await shopApi.saveAddress({ ...address, id, label: label.trim(), main }), id); });
  return <SheetFrame title={current ? 'Editar dirección' : 'Nueva dirección'} onClose={onClose}><form className="shop-form" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <div className="meet-chips">{LABELS.map((item) => <button type="button" key={item} aria-pressed={label === item} onClick={() => setLabel(item)}>{item}</button>)}</div>
    <AddressFields value={address} onChange={setAddress} />
    {!first && <div className="settings-group"><Switch label="Usar como principal" on={main} onChange={setMain} /></div>}
    {error && <p className="form-error" role="alert">{error}</p>}<Submit busy={busy}>Guardar dirección</Submit></form></SheetFrame>;
}

/** Elegir a dónde llega: en la portada y al pagar. */
export function AddressPicker({ list, value, onPick, onAdd }: { list: SavedAddress[]; value: string | null; onPick(address: SavedAddress): void; onAdd(): void }) {
  return <div className="address-pick" role="radiogroup" aria-label="Dirección de entrega">{list.map((address) => <button type="button" role="radio" aria-checked={value === address.id} key={address.id} onClick={() => onPick(address)}><IonIcon icon={value === address.id ? checkmarkCircle : ellipseOutline} /><span><strong>{address.label || 'Dirección'}</strong><small><AddressText address={address} /></small></span></button>)}
    <button type="button" className="is-add" onClick={onAdd}><IonIcon icon={list.length ? addOutline : locationOutline} /><span><strong>Agregar dirección</strong></span></button></div>;
}
