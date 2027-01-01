import { useEffect, useRef, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { addOutline, alertCircleOutline, cardOutline, chevronForward, closeCircle, imagesOutline, megaphoneOutline, radioOutline, receiptOutline, settingsOutline, storefrontOutline } from 'ionicons/icons';
import { useLocation } from 'react-router-dom';
import { parsePesos, SHOP_CATEGORIES, SHOP_CATEGORY_NAMES, SHOP_CONDITION_NAMES, SHOP_CONDITIONS, shopRefusal, t, type ShopCategory, type ShopCondition, type ShopAccount, type ShopPanel, type ShopProduct, type ShopStore } from '@vitamate/domain';
import { PhotoFlow } from '../media/PhotoFlow';
import { networkApi } from '../services/network';
import { shareStore } from '../services/share';
import { openPayment, shopApi } from '../services/shop';
import { stableUrl, useRemote, waiting } from '../social/data';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { errorText, Sheet } from '../social/Sheets';
import { SheetFrame, useSubmit } from '../social/ui';
import type { SocialState } from '../state/useSocial';
import { openStudio } from '../live/engine';
import { SellerRegister, SellIntro } from './Register';
import { money, ProductPhoto, StoreFace, Submit, Switch } from './parts';
import './shop.css';

export function SellPage({ social, email }: { social: SocialState; email: string }) {
  const router = useIonRouter();
  const location = useLocation();
  const [say, toast] = useToast();
  const { data: panel, error, refresh } = useRemote<ShopPanel>(`shop-panel:${social.userId}`, () => social.userId ? shopApi.panel() : waiting());
  const [store, setStore] = useState(false);
  const [product, setProduct] = useState<ShopProduct | 'new' | null>(null);
  const [linking, setLinking] = useState(false);
  useIonViewDidEnter(() => { void refresh(); });
  const edit = async (id: string) => { try { setProduct(await shopApi.product(id)); } catch (reason) { say(errorText(reason)); } };
  const editing = new URLSearchParams(location.search).get('editar');
  const opened = useRef('');
  useEffect(() => { if (social.userId && editing && opened.current !== location.key && location.pathname.endsWith('/vender')) { opened.current = location.key ?? editing; void edit(editing); } });
  const link = async () => { if (linking) return; setLinking(true); try { await openPayment(panel?.store?.card ? await shopApi.sellerDashboard() : await shopApi.sellerLink()); await refresh(); } catch (reason) { say(errorText(reason)); } finally { setLinking(false); } };
  const mine = panel?.store;
  // Las tiendas de antes completan su registro la primera vez que entran.
  const [register, setRegister] = useState(false);
  const wanted = new URLSearchParams(location.search).get('registro') === '1';
  const registering = Boolean(panel?.adult && (register || wanted || (mine && !panel.seller)));
  const { data: account } = useRemote<ShopAccount>(`shop-account:${social.userId}`, () => social.userId && registering ? shopApi.account() : waiting());
  const leave = (done = false) => { setRegister(false); if (wanted || (mine && !panel?.seller && !done)) router.push('/social/tienda/cuenta', 'back', 'pop'); };
  return <IonPage className="app-page"><IonContent fullscreen><IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page shop-page"><NavBar title={mine ? 'Mi tienda' : 'Vender'} back="/social/tienda/cuenta">{mine && !registering && <button type="button" aria-label="Editar tienda" onClick={() => setStore(true)}><IonIcon icon={settingsOutline} /></button>}</NavBar>
      {!panel ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={4} />
        : !panel.adult ? <section className="empty-state"><span className="social-empty-icon"><IonIcon icon={storefrontOutline} /></span><h2>Para vender necesitas tener 18 años</h2><p>Si ya los tienes, revisa tu fecha de nacimiento en tu perfil.</p><button type="button" className="pill-button is-primary" onClick={() => router.push('/cuenta')}>Ir a mi perfil</button></section>
        : registering && account ? <SellerRegister known={panel.seller} store={mine ?? null} addresses={account.addresses} email={email} onCancel={() => leave()} onDone={(created) => { leave(true); say(created ? 'Tu tienda está lista. Agrega tu primer producto.' : 'Guardamos tus datos.'); void refresh(); }} />
        : registering ? <Skeleton rows={4} />
        : !mine ? <SellIntro fee={panel.fee} onStart={() => setRegister(true)} />
        : <><button type="button" className="product-store" onClick={() => router.push(`/social/tienda/t/${mine.id}`)}><StoreFace store={mine} /><span><strong translate="no">{mine.name}</strong><small>{mine.paused ? 'En pausa: nadie ve tus productos' : 'Abierta'}</small></span><b>Ver tienda</b></button>
          <div className="sell-numbers"><div><small>Ventas, 30 días</small><strong>{money(panel.month.sales)}</strong></div><div><small>Pedidos</small><strong>{panel.month.orders}</strong></div><div><small>Por recibir</small><strong>{money(panel.held)}</strong></div><div><small>Recibido</small><strong>{money(panel.sent)}</strong></div></div>
          <div className="settings-group"><button type="button" className="settings-row sell-link" onClick={() => router.push('/social/tienda/pedidos?ventas=1')}><IonIcon icon={receiptOutline} /><span className="social-setting"><strong>Pedidos</strong>{panel.todo > 0 && <small>{panel.todo === 1 ? '1 espera tu respuesta' : t`${panel.todo} esperan tu respuesta`}</small>}</span>{panel.todo > 0 && <b>{panel.todo}</b>}<IonIcon icon={chevronForward} /></button>
            <button type="button" className="settings-row sell-link" disabled={linking || panel.payments === 'off'} onClick={() => void link()}><IonIcon icon={cardOutline} /><span className="social-setting"><strong>Cobros con tarjeta</strong><small>{panel.payments === 'off' ? 'Muy pronto. Por ahora acuerda el pago en el chat del pedido.' : mine.card ? 'Activos. Ver mis depósitos.' : panel.linked ? 'Faltan datos para activarlos.' : t`Conecta tu cuenta de banco. Comisión de ${panel.fee}% por venta.`}</small></span>{linking ? <IonSpinner /> : panel.payments !== 'off' && <IonIcon icon={chevronForward} />}</button>
            <button type="button" className="settings-row sell-link" onClick={() => void openStudio(say)}><IonIcon icon={radioOutline} /><span className="social-setting"><strong>Vender en vivo</strong><small>Transmite y fija tus productos en pantalla.</small></span><IonIcon icon={chevronForward} /></button>
            <button type="button" className="settings-row sell-link" onClick={() => router.push('/social/tienda/anuncios')}><IonIcon icon={megaphoneOutline} /><span className="social-setting"><strong>Anuncios</strong><small>Lleva tus productos a más personas.</small></span><IonIcon icon={chevronForward} /></button></div>
          <div className="sell-tools"><button type="button" className="pill-button" onClick={() => void shareStore(mine.id).then((copied) => { if (copied) say('Enlace copiado.'); }, (reason: unknown) => say(errorText(reason)))}>Compartir mi tienda</button></div>
          <header className="sell-heading"><h2>Productos</h2><button type="button" className="pill-button is-primary" onClick={() => setProduct('new')}><IonIcon icon={addOutline} /><span>Agregar</span></button></header>
          {panel.products.length ? <div className="order-list">{panel.products.map((item) => <button type="button" key={item.id} onClick={() => void edit(item.id)}><ProductPhoto url={item.photo} title="" /><span><strong translate="no">{item.title}</strong><small>{item.stock ? item.stock === 1 ? 'Queda 1' : t`Quedan ${item.stock}` : 'Agotado'}{item.sold > 0 && <> · <span>{item.sold === 1 ? '1 vendido' : t`${item.sold} vendidos`}</span></>}</small>{item.hidden ? <i className="order-state is-problem">En revisión</i> : item.paused ? <i className="order-state">En pausa</i> : Boolean(item.waiting) && <i className="order-state is-paid">{item.waiting === 1 ? '1 pregunta por responder' : t`${item.waiting ?? 0} preguntas por responder`}</i>}</span><b>{money(item.price)}</b></button>)}</div>
            : <p className="social-note">Agrega tu primer producto con fotos claras y buena luz.</p>}</>}
    </main></IonContent>
    <Sheet open={store} onClose={() => setStore(false)}>{mine && <StoreForm store={mine} onClose={() => setStore(false)} onSaved={() => { setStore(false); say('Guardamos los cambios.'); void refresh(); }} />}</Sheet>
    <Sheet open={Boolean(product)} onClose={() => setProduct(null)}>{product && <ProductForm product={product === 'new' ? null : product} onClose={() => setProduct(null)} onSaved={(text) => { setProduct(null); say(text); void refresh(); }} />}</Sheet>{toast}</IonPage>;
}

function StoreForm({ store, onClose, onSaved }: { store: ShopStore; onClose(): void; onSaved(): void }) {
  const [name, setName] = useState(store.name ?? '');
  const [about, setAbout] = useState(store.about ?? '');
  const [place, setPlace] = useState(store.place ?? '');
  const [photo, setPhoto] = useState<string | null>(null);
  const [paused, setPaused] = useState(store.paused ?? false);
  const [picking, setPicking] = useState(false);
  const { busy, error, setError, submit } = useSubmit();
  const save = () => submit(async () => { await shopApi.saveStore({ name: name.trim(), about: about.trim(), place: place.trim(), paused, photo: photo ? await networkApi.uploadPhoto(photo) : null, keepPhoto: !photo }); onSaved(); });
  return <SheetFrame title="Editar tienda" onClose={onClose}><form className="shop-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <button type="button" className="store-photo" onClick={() => setPicking(true)}><StoreFace store={{ name, photo: photo ?? store.photo }} size={84} /><span>Cambiar foto</span></button>
    <label className="field"><span>Nombre de la tienda</span><input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} /></label>
    <label className="field"><span>De qué se trata (opcional)</span><textarea rows={2} maxLength={300} value={about} onChange={(event) => setAbout(event.target.value)} /></label>
    <label className="field"><span>Ciudad (opcional)</span><input value={place} maxLength={60} onChange={(event) => setPlace(event.target.value)} /></label>
    <div className="settings-group"><Switch label="Poner en pausa" hint="Tus productos dejan de verse. Los pedidos abiertos siguen." on={paused} onChange={setPaused} /></div>
    {error && <p className="form-error" role="alert">{error}</p>}<Submit busy={busy} disabled={name.trim().length < 2 }>Guardar</Submit></form>
    <PhotoFlow open={picking} onClose={() => setPicking(false)} mode="avatar" onError={setError} onDone={({ photos }) => { setError(''); setPhoto(photos[0]); }} /></SheetFrame>;
}

interface Shot { key: string; url: string; path?: string }
interface Row { id: string; name: string; stock: string }
const amount = (cents: number | null | undefined) => cents === null || cents === undefined ? '' : String(cents / 100);

function ProductForm({ product, onClose, onSaved }: { product: ShopProduct | null; onClose(): void; onSaved(text: string): void }) {
  const [id] = useState(() => product?.id ?? crypto.randomUUID());
  const [shots, setShots] = useState<Shot[]>(() => product?.photos.map((url, index) => ({ key: product.files?.[index] ?? url, url, path: product.files?.[index] })) ?? []);
  const [title, setTitle] = useState(product?.title ?? '');
  const [body, setBody] = useState(product?.body ?? '');
  const [category, setCategory] = useState<ShopCategory | null>(product?.category ?? null);
  const [condition, setCondition] = useState<ShopCondition>(product?.condition ?? 'new');
  const [price, setPrice] = useState(amount(product?.price));
  const [before, setBefore] = useState(amount(product?.before));
  const [rows, setRows] = useState<Row[]>(() => product?.options.map(({ id: key, name, stock }) => ({ id: key, name, stock: String(stock) })) ?? [{ id: 'u', name: '', stock: '1' }]);
  const [ships, setShips] = useState(product ? product.shipping !== null : true);
  const [shipping, setShipping] = useState(product?.shipping ? amount(product.shipping) : '');
  const [pickup, setPickup] = useState(product?.pickup ?? false);
  const [days, setDays] = useState(String(product?.days ?? 3));
  const [paused, setPaused] = useState(product?.paused ?? false);
  const [agreed, setAgreed] = useState(Boolean(product));
  const [picking, setPicking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { busy, error, setError, submit } = useSubmit();
  const several = rows.length > 1 || Boolean(rows[0]?.name);
  const regulated = category === 'supplements' || category === 'food';
  const change = (index: number, next: Partial<Row>) => setRows((current) => current.map((row, position) => position === index ? { ...row, ...next } : row));
  const save = () => submit(async () => {
    const cost = parsePesos(price);
    const old = before ? parsePesos(before) : null;
    const send = ships ? shipping ? parsePesos(shipping) : 0 : null;
    if (!shots.length) throw new Error('Agrega al menos una foto.');
    if (title.trim().length < 3) throw new Error('Escribe un nombre para el producto.');
    if (!category) throw new Error('Elige una categoría.');
    if (!cost || cost < 1_000) throw new Error('El precio mínimo es de $10.');
    if (before && (!old || old <= cost)) throw new Error('El precio anterior debe ser mayor que el actual.');
    if (ships && send === null) throw new Error('Revisa el costo de envío.');
    if (!ships && !pickup) throw new Error('Elige cómo se entrega: envío, en persona o ambos.');
    if (several && rows.some(({ name }) => !name.trim())) throw new Error('Ponle nombre a cada opción.');
    if (rows.some(({ stock }) => !/^\d{1,5}$/.test(stock))) throw new Error('Revisa cuántas piezas tienes.');
    if (shopRefusal(`${title}\n${body}`) === 'prohibited') throw new Error('Ese producto no se puede vender ni anunciar en VITASHOP. Consulta las reglas de la tienda.');
    const photos: string[] = [];
    for (const shot of shots) {
      const path = shot.path ?? await networkApi.uploadPhoto(shot.url);
      if (!shot.path) setShots((current) => current.map((item) => item.key === shot.key ? { ...item, path } : item));
      photos.push(path);
    }
    await shopApi.saveProduct({ id, title: title.trim(), body: body.trim(), category, condition, price: cost, before: old, photos, options: rows.map(({ id: key, name, stock }) => ({ id: key, name: name.trim(), stock: Number(stock), was: product?.options.find((option) => option.id === key)?.stock })), shipping: send, pickup, days: Math.min(30, Math.max(1, Number(days) || 3)), paused });
    onSaved(product ? 'Guardamos los cambios.' : 'Tu producto ya está en la tienda.');
  });
  return <SheetFrame title={product ? 'Editar producto' : 'Nuevo producto'} onClose={onClose}><form className="shop-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    {product?.hidden && <p className="shop-tip is-warning"><IonIcon icon={alertCircleOutline} /><span>Varias personas reportaron este producto. Está oculto mientras lo revisamos.</span></p>}
    <div className="product-shots">{shots.map((shot, index) => <figure key={shot.key}><img src={stableUrl(shot.url)} alt={t`Foto ${index + 1}`} /><button type="button" aria-label={t`Quitar foto ${index + 1}`} onClick={() => setShots((current) => current.filter((item) => item.key !== shot.key))}><IonIcon icon={closeCircle} /></button>{index === 0 && <figcaption>Portada</figcaption>}</figure>)}{shots.length < 8 && <button type="button" onClick={() => setPicking(true)}><IonIcon icon={imagesOutline} /><span>Agregar fotos</span></button>}</div>
    <label className="field"><span>Nombre del producto</span><input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} /></label>
    <label className="field"><span>Descripción</span><textarea rows={4} maxLength={2000} placeholder="Medidas, material, qué incluye, cómo se usa" value={body} onChange={(event) => setBody(event.target.value)} /></label>
    <h3>Categoría</h3><div className="meet-chips">{SHOP_CATEGORIES.map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{SHOP_CATEGORY_NAMES[item]}</button>)}</div>
    <h3>Condición</h3><div className="meet-chips">{SHOP_CONDITIONS.map((item) => <button type="button" key={item} aria-pressed={condition === item} onClick={() => setCondition(item)}>{SHOP_CONDITION_NAMES[item]}</button>)}</div>
    <div className="form-grid"><label className="field"><span>Precio en pesos</span><input inputMode="decimal" value={price} maxLength={10} onChange={(event) => setPrice(event.target.value)} /></label><label className="field"><span>Antes (opcional)</span><input inputMode="decimal" value={before} maxLength={10} onChange={(event) => setBefore(event.target.value)} /></label></div>
    <h3>{several ? 'Opciones y piezas' : 'Piezas disponibles'}</h3>{rows.map((row, index) => <div className="option-row" key={row.id}>{several && <input value={row.name} maxLength={40} placeholder="Talla, color o sabor" aria-label={t`Opción ${index + 1}`} onChange={(event) => change(index, { name: event.target.value })} />}<input inputMode="numeric" value={row.stock} maxLength={5} aria-label="Piezas" onChange={(event) => change(index, { stock: event.target.value.replace(/\D/g, '') })} />{rows.length > 1 && <button type="button" className="icon-button" aria-label={t`Quitar opción ${index + 1}`} onClick={() => setRows((current) => current.filter((_, position) => position !== index))}><IonIcon icon={closeCircle} /></button>}</div>)}
    {rows.length < 30 && <button type="button" className="text-button is-left" onClick={() => setRows((current) => [...(several ? current : [{ ...current[0], name: '' }]), { id: crypto.randomUUID().slice(0, 8), name: '', stock: '1' }])}>{several ? 'Agregar otra opción' : 'Agregar tallas, colores o sabores'}</button>}
    <h3>Entrega</h3><div className="settings-group"><Switch label="Hago envíos" on={ships} onChange={setShips} />{ships && <div className="settings-row"><span className="social-setting"><strong>Costo de envío</strong><small>Vacío: envío gratis.</small></span><input className="row-input" inputMode="decimal" placeholder="$0" aria-label="Costo de envío" value={shipping} maxLength={8} onChange={(event) => setShipping(event.target.value)} /></div>}<Switch label="Se puede recoger en persona" on={pickup} onChange={setPickup} /><div className="settings-row"><span className="social-setting"><strong>Días para prepararlo</strong></span><input className="row-input" inputMode="numeric" aria-label="Días para prepararlo" value={days} maxLength={2} onChange={(event) => setDays(event.target.value.replace(/\D/g, ''))} /></div></div>
    <div className="settings-group"><Switch label={regulated ? 'Cumple las normas sanitarias' : 'Cumple las reglas de VITASHOP'} hint={regulated ? 'Tiene etiqueta, caducidad vigente y no promete curar nada.' : 'Es mío, es original y puedo entregarlo.'} on={agreed} onChange={setAgreed} />{product && <Switch label="Poner en pausa" hint="Deja de verse, sin borrarlo." on={paused} onChange={setPaused} />}</div>
    {error && <p className="form-error" role="alert">{error}</p>}<Submit busy={busy} disabled={!agreed}>{product ? 'Guardar' : 'Publicar producto'}</Submit>{product && <button type="button" className="text-button is-danger" disabled={busy} onClick={() => setRemoving(true)}>Eliminar producto</button>}</form>
    <PhotoFlow open={picking} onClose={() => setPicking(false)} limit={8 - shots.length} mode="free" onError={setError} onDone={({ photos }) => { setError(''); setShots((current) => [...current, ...photos.map((url) => ({ key: crypto.randomUUID(), url }))].slice(0, 8)); }} />
    <IonAlert isOpen={removing} onDidDismiss={() => setRemoving(false)} header="¿Eliminar el producto?" message="Se borra con sus preguntas y opiniones. Los pedidos hechos se conservan." buttons={[{ text: 'Regresar', role: 'cancel' }, { text: 'Eliminar', role: 'destructive', handler: () => { void submit(async () => { await shopApi.removeProduct(id); onSaved('Eliminamos el producto.'); }); } }]} /></SheetFrame>;
}
