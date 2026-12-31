import { useState } from 'react';
import { IonIcon, IonSpinner } from '@ionic/react';
import { businessOutline, cardOutline, checkmarkCircle, lockClosedOutline, personOutline, radioOutline, storefrontOutline, trendingUpOutline } from 'ionicons/icons';
import { cleanRfc, rfcProblem, SHOP_CATEGORIES, SHOP_CATEGORY_NAMES, t, type SavedAddress, type SellerKind, type SellerRecord, type ShopCategory, type ShopStore } from '@vitamate/domain';
import { PhotoFlow } from '../media/PhotoFlow';
import { networkApi } from '../services/network';
import { shopApi } from '../services/shop';
import { workoutHaptics } from '../services/workoutActivity';
import { useSubmit } from '../social/ui';
import { AddressFields, addressProblem } from './Address';
import { EMPTY_ADDRESS } from './cart';
import { CategoryArt } from './art';
import { StoreFace, Switch } from './parts';

export const RULES = ['Vende sólo lo que tienes y puedes entregar.', 'No se permiten medicamentos, esteroides, armas, vapeadores ni productos falsos.', 'No prometas que un producto cura enfermedades.', 'Los suplementos y alimentos deben cumplir las normas sanitarias y llevar su etiqueta.', 'Tú respondes por tus productos, tus facturas y tus impuestos.'];
const STEPS = ['Quién vende', 'Contacto', 'Tu tienda', 'Revisar'];

export function SellIntro({ fee, onStart }: { fee: number; onStart(): void }) {
  return <section className="seller-intro"><span className="seller-hero"><CategoryArt category="apparel" /><CategoryArt category="equipment" /><CategoryArt category="food" /></span><h2>Abre tu tienda en VITASHOP</h2><p>{t`Publicar es gratis. Sólo cobramos ${fee}% cuando vendes con tarjeta.`}</p>
    <ul><li><IonIcon icon={storefrontOutline} /><span><strong>Tu propio escaparate</strong><small>Productos, opiniones, preguntas y pedidos en un lugar.</small></span></li><li><IonIcon icon={radioOutline} /><span><strong>Vende en vivo y en reels</strong><small>Muestra el producto en pantalla y llévalos directo a comprar.</small></span></li><li><IonIcon icon={trendingUpOutline} /><span><strong>Anuncios a tu medida</strong><small>Llega a más personas cuando lo necesites.</small></span></li></ul>
    <button type="button" className="pill-button is-primary is-wide" onClick={onStart}>Registrarme como vendedor</button><small className="seller-need">Ten a la mano tu RFC y tu dirección.</small></section>;
}

/** Alta en cuatro pasos. Los datos fiscales y de contacto quedan fuera de la tienda pública. */
export function SellerRegister({ known, store, addresses, email, onDone, onCancel }: { known: SellerRecord | null; store: ShopStore | null; addresses: SavedAddress[]; email: string; onDone(created: boolean): void; onCancel(): void }) {
  const main = addresses[0];
  const [step, setStep] = useState(0);
  const [data, setData] = useState<SellerRecord>(() => known ?? { kind: 'person', legalName: '', rfc: '', phone: main?.phone ?? '', email, categories: [], address: main ? { name: main.name, phone: main.phone, line: main.line, area: main.area, city: main.city, state: main.state, zip: main.zip, hint: '' } : EMPTY_ADDRESS });
  const [name, setName] = useState(store?.name ?? '');
  const [about, setAbout] = useState(store?.about ?? '');
  const [photo, setPhoto] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [truth, setTruth] = useState(false);
  const [rules, setRules] = useState(false);
  const [problem, setProblem] = useState('');
  const { busy, error, setError, submit } = useSubmit();
  const set = (next: Partial<SellerRecord>) => { setProblem(''); setData((now) => ({ ...now, ...next })); };
  const person = data.kind === 'person';
  const check = (at: number): string => {
    if (at === 0) {
      if (data.legalName.trim().length < 3) return person ? 'Escribe tu nombre completo, como en tu identificación.' : 'Escribe la razón social.';
      const wrong = rfcProblem(data.rfc, data.kind);
      return wrong === 'length' ? person ? 'El RFC de una persona lleva 13 caracteres.' : 'El RFC de una empresa lleva 12 caracteres.' : wrong === 'generic' ? 'Usa tu RFC, no el genérico.' : wrong ? 'Revisa tu RFC: algo no coincide.' : '';
    }
    if (at === 1) {
      if (data.phone.replace(/\D/g, '').length < 10) return 'Escribe un teléfono de 10 números.';
      if (!/^\S+@\S+\.\S{2,}$/.test(data.email.trim())) return 'Revisa el correo.';
      return addressProblem({ ...data.address, name: data.legalName, phone: data.phone });
    }
    if (at === 2) return name.trim().length < 2 ? 'Ponle nombre a tu tienda.' : data.categories.length ? '' : 'Elige al menos una categoría.';
    return '';
  };
  const next = () => { const wrong = check(step); setProblem(wrong); if (!wrong) { workoutHaptics.tap(); setError(''); setStep(step + 1); } };
  const finish = () => submit(async () => {
    await shopApi.saveSeller({ ...data, legalName: data.legalName.trim(), rfc: cleanRfc(data.rfc), email: data.email.trim(), address: { ...data.address, name: data.legalName.trim().slice(0, 80), phone: data.phone } });
    await shopApi.saveStore({ name: name.trim(), about: about.trim(), place: store?.place || data.address.city.trim().slice(0, 60), paused: store?.paused ?? false, photo: photo ? await networkApi.uploadPhoto(photo) : null, keepPhoto: !photo });
    workoutHaptics.done(); onDone(!store);
  });
  const chips = (item: ShopCategory) => set({ categories: data.categories.includes(item) ? data.categories.filter((other) => other !== item) : [...data.categories, item] });
  return <form className="shop-form seller-form" noValidate onSubmit={(event) => { event.preventDefault(); if (step < 3) next(); else if (truth && rules) void finish(); }}>
    <header><ol aria-label={t`Paso ${step + 1} de 4`}>{STEPS.map((label, index) => <li key={label} className={index <= step ? 'is-done' : ''} />)}</ol><h2>{STEPS[step]}</h2></header>
    {step === 0 && <><div className="seller-kinds" role="radiogroup" aria-label="Tipo de persona">{([['person', 'Persona física', 'Vendes a tu nombre', personOutline], ['business', 'Persona moral', 'Tienes una empresa', businessOutline]] as Array<[SellerKind, string, string, string]>).map(([kind, title, hint, icon]) => <button type="button" role="radio" key={kind} aria-checked={data.kind === kind} onClick={() => set({ kind })}><IonIcon icon={icon} /><strong>{title}</strong><small>{hint}</small></button>)}</div>
      <label className="field"><span>{person ? 'Nombre completo' : 'Razón social'}</span><input value={data.legalName} maxLength={120} autoComplete={person ? 'name' : 'organization'} onChange={(event) => set({ legalName: event.target.value })} /></label>
      <label className="field"><span>RFC</span><input value={data.rfc} maxLength={16} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder={person ? '13 caracteres' : '12 caracteres'} onChange={(event) => set({ rfc: event.target.value.toUpperCase() })} /></label>
      <p className="seller-private"><IonIcon icon={lockClosedOutline} /><span>Estos datos no aparecen en tu tienda. Sólo comprobamos que el RFC esté bien escrito.</span></p></>}
    {step === 1 && <><label className="field"><span>Teléfono</span><input value={data.phone} inputMode="tel" autoComplete="tel" maxLength={18} onChange={(event) => set({ phone: event.target.value })} /></label><label className="field"><span>Correo para ventas</span><input value={data.email} type="email" autoCapitalize="none" autoComplete="email" maxLength={120} onChange={(event) => set({ email: event.target.value })} /></label>
      <h3>Desde dónde vendes</h3><AddressFields value={data.address} skip={['name', 'phone', 'hint']} onChange={(address) => set({ address })} /><p className="seller-private"><IonIcon icon={lockClosedOutline} /><span>Quien compra sólo ve la ciudad.</span></p></>}
    {step === 2 && <><button type="button" className="store-photo" onClick={() => setPicking(true)}><StoreFace store={{ name, photo: photo ?? store?.photo ?? null }} size={92} /><span>{photo || store?.photo ? 'Cambiar logo' : 'Agregar logo'}</span></button>
      <label className="field"><span>Nombre de la tienda</span><input value={name} maxLength={40} onChange={(event) => { setProblem(''); setName(event.target.value); }} /></label><label className="field"><span>De qué se trata (opcional)</span><textarea rows={2} maxLength={300} value={about} onChange={(event) => setAbout(event.target.value)} /></label>
      <h3>¿Qué vas a vender?</h3><div className="seller-cats">{SHOP_CATEGORIES.map((item) => <button type="button" key={item} aria-pressed={data.categories.includes(item)} onClick={() => chips(item)}><CategoryArt category={item} /><small>{SHOP_CATEGORY_NAMES[item]}</small>{data.categories.includes(item) && <IonIcon icon={checkmarkCircle} />}</button>)}</div></>}
    {step === 3 && <><dl className="seller-check"><div><dt>{person ? 'Persona física' : 'Persona moral'}</dt><dd translate="no">{data.legalName}<br />{cleanRfc(data.rfc)}</dd></div><div><dt>Contacto</dt><dd translate="no">{data.phone}<br />{data.email}</dd></div><div><dt>Dirección</dt><dd translate="no">{data.address.line}{data.address.area && `, ${data.address.area}`}<br />{`${data.address.zip} ${data.address.city}, ${data.address.state}`}</dd></div><div><dt>Tienda</dt><dd translate="no">{name}</dd></div></dl>
      <h3>Reglas de venta</h3><ul className="seller-rules">{RULES.map((rule) => <li key={rule}>{rule}</li>)}</ul>
      <div className="settings-group"><Switch label="Mis datos son verdaderos" hint="Tengo 18 años o más y puedo vender a este nombre." on={truth} onChange={setTruth} /><Switch label="Acepto las reglas de venta" on={rules} onChange={setRules} /></div>
      <p className="seller-private"><IonIcon icon={cardOutline} /><span>Para cobrar con tarjeta, Stripe te pedirá después tu identificación y tu cuenta de banco. VITAMATE no las recibe.</span></p></>}
    {(problem || error) && <p className="form-error" role="alert">{problem || error}</p>}
    <footer><button type="button" className="pill-button" disabled={busy} onClick={() => { setProblem(''); if (step) setStep(step - 1); else onCancel(); }}>{step ? 'Atrás' : 'Ahora no'}</button><button type="submit" className="pill-button is-primary" disabled={busy || (step === 3 && !(truth && rules))}>{busy ? <IonSpinner /> : step < 3 ? 'Seguir' : store ? 'Guardar' : 'Abrir mi tienda'}</button></footer>
    <PhotoFlow open={picking} onClose={() => setPicking(false)} mode="avatar" onError={setError} onDone={({ photos }) => { setError(''); setPhoto(photos[0]); }} /></form>;
}
