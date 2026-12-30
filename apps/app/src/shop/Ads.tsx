import { useEffect, useRef, useState } from 'react';
import { IonAlert, IonContent, IonIcon, IonPage, IonRefresher, IonRefresherContent, IonSpinner, useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { addOutline, megaphoneOutline } from 'ionicons/icons';
import { useLocation } from 'react-router-dom';
import { AD_MIN_BUDGET, AD_MIN_DAILY, AD_VIEW_PRICE, adStatus, parsePesos, t, uiLocale, type AdCampaign, type AdPlace, type AdStatus, type ShopPanel, type ShopPayments, type SocialPost } from '@vitamate/domain';
import { isNativeIos } from '../services/nativePlatform';
import { networkApi } from '../services/network';
import { openPayment, shopApi } from '../services/shop';
import { stableUrl, useRemote, waiting } from '../social/data';
import { LoadError, NavBar, Skeleton, useToast } from '../social/page';
import { errorText, Sheet } from '../social/Sheets';
import { Avatar, Segments, SheetFrame, useSubmit } from '../social/ui';
import type { SocialState } from '../state/useSocial';
import { money, Price, ProductPhoto, Submit, Switch } from './parts';
import './shop.css';

// Regla de Apple: en iPhone no se vende ni se invita a pagar presupuesto de anuncios. Aquí se ven, se pausan y se miden.
const canPay = !isNativeIos;
const STATUS: Record<AdStatus, string> = { review: 'En revisión', gone: 'Lo que anunciabas ya no está', unpaid: 'Sin pagar', done: 'Presupuesto usado', paused: 'En pausa', active: 'Activo' };
const views = (cents: number) => Math.floor(cents / AD_VIEW_PRICE).toLocaleString(uiLocale());

export function AdsPage({ social }: { social: SocialState }) {
  const router = useIonRouter();
  const [say, toast] = useToast();
  const { data, error, refresh } = useRemote<{ ads: AdCampaign[]; payments: ShopPayments }>(`ads:${social.userId}`, () => social.userId ? shopApi.ads() : waiting());
  const [form, setForm] = useState<AdCampaign | 'new' | null>(null);
  const [paying, setPaying] = useState<AdCampaign | null>(null);
  const [closing, setClosing] = useState<AdCampaign | null>(null);
  const [busy, setBusy] = useState('');
  const synced = useRef('');
  useIonViewDidEnter(() => { void refresh(); });
  // Al volver de pagar se confirma aquí mismo; el aviso de Stripe puede tardar.
  const location = useLocation();
  useEffect(() => {
    const values = new URLSearchParams(location.search);
    const session = values.get('sesion');
    if (!social.userId || !session || synced.current === session || values.get('pago') !== 'listo') return;
    synced.current = session;
    void shopApi.syncAd(session).then(async (paid) => { say(paid ? 'Tu anuncio ya tiene presupuesto.' : 'Todavía no recibimos el pago.'); await refresh(); }, (reason: unknown) => say(errorText(reason)));
  }, [location.search, social.userId, refresh, say]);
  const act = async (id: string, action: () => Promise<unknown>) => { if (busy) return; setBusy(id); try { await action(); await refresh(); } catch (reason) { say(errorText(reason)); } finally { setBusy(''); } };
  return <IonPage className="app-page"><IonContent fullscreen><IonRefresher slot="fixed" onIonRefresh={(event) => void refresh().finally(() => event.detail.complete())}><IonRefresherContent /></IonRefresher>
    <main className="page-shell sub-page shop-page"><NavBar title="Anuncios" back="/social/tienda/vender">{Boolean(data?.ads.length) && <button type="button" aria-label="Nuevo anuncio" onClick={() => setForm('new')}><IonIcon icon={addOutline} /></button>}</NavBar>
      {!data ? error ? <LoadError text={error} onRetry={() => void refresh()} /> : <Skeleton rows={4} /> : !data.ads.length ? <section className="meet-intro"><IonIcon icon={megaphoneOutline} /><h2>Lleva lo tuyo a más personas</h2><p>Anuncia un producto o una publicación entre las novedades y en la tienda. Siempre dice «Publicidad».</p>
        <ul><li><span>{canPay ? t`Pagas ${money(AD_VIEW_PRICE * 1000)} por cada mil veces que se ve, desde ${money(AD_MIN_BUDGET)}.` : 'Tú decides cuánto se usa al día.'}</span></li><li><span>Si lo detienes, te devolvemos lo que no se usó.</span></li><li><span>Nunca usamos la salud, el cuerpo ni los mensajes de nadie para elegir a quién mostrarlo.</span></li></ul><button type="button" className="pill-button is-primary is-wide" onClick={() => setForm('new')}>Crear anuncio</button></section>
        : data.ads.map((ad) => { const status = adStatus(ad); const left = Math.max(0, ad.paid - ad.spent); return <article className="ad-panel" key={ad.id}><header><ProductPhoto url={ad.product?.photo ?? ad.post?.photo ?? null} title="" /><span><strong translate="no">{ad.headline}</strong><i className={`order-state is-${status}`}>{STATUS[status]}</i></span></header>
          {ad.paid > 0 && <><div className="ad-budget"><span><i style={{ transform: `scaleX(${Math.min(1, ad.spent / ad.paid)})` }} /></span><small>{t`${money(ad.spent)} usados de ${money(ad.paid)}`}</small></div>
            <dl><div><dt>Veces visto</dt><dd>{ad.totals.views.toLocaleString(uiLocale())}</dd></div><div><dt>Personas</dt><dd>{ad.totals.people.toLocaleString(uiLocale())}</dd></div><div><dt>Lo abrieron</dt><dd>{ad.totals.opens.toLocaleString(uiLocale())}</dd></div>{ad.product && <div><dt>Ventas</dt><dd>{money(ad.totals.sales)}</dd></div>}</dl><Days ad={ad} /></>}
          {status === 'review' && <p className="social-note">Varias personas lo reportaron. Lo estamos revisando.</p>}
          <footer>{busy === ad.id ? <IonSpinner /> : <>{canPay && !['review', 'gone'].includes(status) && <button type="button" className="pill-button is-primary" disabled={data.payments === 'off'} onClick={() => setPaying(ad)}>{ad.paid ? 'Agregar presupuesto' : 'Pagar y activar'}</button>}
            {(status === 'active' || status === 'paused') && <button type="button" className="pill-button" onClick={() => void act(ad.id, () => shopApi.saveAd({ id: ad.id, product: ad.product?.id ?? null, post: ad.post?.id ?? null, headline: ad.headline, body: ad.body, places: ad.places, fresh: ad.fresh, daily: ad.daily, paused: !ad.paused }))}>{ad.paused ? 'Reanudar' : 'Pausar'}</button>}
            {status !== 'gone' && <button type="button" className="text-button" onClick={() => setForm(ad)}>Editar</button>}<button type="button" className="text-button is-danger" onClick={() => setClosing(ad)}>{left > 0 ? 'Terminar' : 'Eliminar'}</button></>}</footer></article>; })}
      {canPay && data?.payments === 'off' && <p className="shop-legal">Muy pronto podrás pagar tus anuncios. Mientras tanto puedes dejarlos listos.</p>}
      {data?.payments === 'test' && <p className="shop-legal">Modo de prueba: los pagos de anuncios no son de verdad.</p>}
      {data && !data.ads.length && <button type="button" className="text-button" onClick={() => router.push('/social/tienda/vender')}>Ir a mi tienda</button>}</main></IonContent>
    <Sheet open={Boolean(form)} onClose={() => setForm(null)}>{form && <AdForm ad={form === 'new' ? null : form} social={social} onClose={() => setForm(null)} onSaved={(ad) => { const fresh = form === 'new'; setForm(null); void refresh(); if (fresh && canPay && data?.payments !== 'off') setPaying(ad); else say('Guardamos tu anuncio.'); }} />}</Sheet>
    <Sheet open={Boolean(paying)} onClose={() => setPaying(null)}>{paying && <PaySheet ad={paying} onClose={() => setPaying(null)} />}</Sheet>
    <IonAlert isOpen={Boolean(closing)} onDidDismiss={() => setClosing(null)} header={closing && closing.paid > closing.spent ? '¿Terminar el anuncio?' : '¿Eliminar el anuncio?'} message={closing && closing.paid > closing.spent ? t`Deja de mostrarse y devolvemos ${money(closing.paid - closing.spent)} a tu tarjeta.` : 'También se borran sus resultados.'} buttons={[{ text: 'Regresar', role: 'cancel' }, { text: closing && closing.paid > closing.spent ? 'Terminar' : 'Eliminar', role: 'destructive', handler: () => { const { id } = closing!; void act(id, async () => { const back = await shopApi.closeAd(id); say(back ? t`Devolvimos ${money(back)}.` : 'Eliminamos el anuncio.'); }); } }]} />{toast}</IonPage>;
}

/** Vistas de los últimos catorce días. */
function Days({ ad }: { ad: AdCampaign }) {
  const days = ad.days.slice(-14);
  const top = Math.max(1, ...days.map((day) => day.views));
  if (days.length < 2) return null;
  return <div className="ad-days" role="img" aria-label={t`Vistas por día. El mejor día tuvo ${top}.`}>{days.map((day) => <i key={day.day} style={{ height: `${Math.max(4, day.views / top * 100)}%` }} />)}</div>;
}

function AdForm({ ad, social, onClose, onSaved }: { ad: AdCampaign | null; social: SocialState; onClose(): void; onSaved(ad: AdCampaign): void }) {
  const me = social.overview?.me ?? null;
  const panel = useRemote<ShopPanel>(`shop-panel:${social.userId}`, shopApi.panel);
  const posts = useRemote<SocialPost[]>(`posts:${social.userId}`, () => networkApi.posts(social.userId));
  const [id] = useState(() => ad?.id ?? crypto.randomUUID());
  const [kind, setKind] = useState<'product' | 'post'>(ad?.post ? 'post' : 'product');
  const [target, setTarget] = useState(ad?.product?.id ?? ad?.post?.id ?? '');
  const [headline, setHeadline] = useState(ad?.headline ?? '');
  const [body, setBody] = useState(ad?.body ?? '');
  const [places, setPlaces] = useState<AdPlace[]>(ad?.places ?? ['feed', 'shop']);
  const [fresh, setFresh] = useState(ad?.fresh ?? false);
  const [daily, setDaily] = useState(String((ad?.daily ?? 5_000) / 100));
  const { busy, error, submit } = useSubmit();
  const products = panel.data?.products.filter((item) => !item.hidden && !item.paused) ?? [];
  const open = posts.data?.filter((post) => post.audience === 'everyone') ?? [];
  const product = products.find((item) => item.id === target);
  const post = open.find((item) => item.id === target);
  // Una publicación no se muestra en la tienda.
  useEffect(() => { if (kind === 'post') setPlaces(['feed']); }, [kind]);
  const save = () => submit(async () => {
    const cap = parsePesos(daily);
    if (!target) throw new Error('Elige qué quieres anunciar.');
    if (!cap || cap < AD_MIN_DAILY) throw new Error(t`El límite diario mínimo es de ${money(AD_MIN_DAILY)}.`);
    onSaved(await shopApi.saveAd({ id, product: kind === 'product' ? target : null, post: kind === 'post' ? target : null, headline: headline.trim(), body: body.trim(), places, fresh, daily: cap, paused: ad?.paused ?? false }));
  });
  const photo = product?.photo ?? post?.photos[0] ?? null;
  return <SheetFrame title={ad ? 'Editar anuncio' : 'Nuevo anuncio'} onClose={onClose}><form className="shop-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    {!ad && <Segments<'product' | 'post'> label="Qué anunciar" value={kind} onChange={(value) => { setKind(value); setTarget(''); }} options={[{ value: 'product', label: 'Producto' }, { value: 'post', label: 'Publicación' }]} />}
    {!ad && (kind === 'product' ? products.length ? <div className="ad-targets" role="radiogroup" aria-label="Producto">{products.map((item) => <button type="button" key={item.id} role="radio" aria-checked={target === item.id} onClick={() => { setTarget(item.id); if (!headline) setHeadline(item.title.slice(0, 40)); }}><ProductPhoto url={item.photo} title={item.title} /><span translate="no">{item.title}</span></button>)}</div> : <p className="social-note">Primero agrega un producto a tu tienda.</p>
      : open.length ? <div className="ad-targets" role="radiogroup" aria-label="Publicación">{open.map((item) => <button type="button" key={item.id} role="radio" aria-checked={target === item.id} onClick={() => setTarget(item.id)}><ProductPhoto url={item.photos[0] ?? null} title="" /><span translate="no">{item.body || '…'}</span></button>)}</div> : <p className="social-note">Sólo puedes anunciar publicaciones tuyas que sean para todas las personas.</p>)}
    <label className="field"><span>Título</span><input value={headline} maxLength={40} onChange={(event) => setHeadline(event.target.value)} /></label>
    <label className="field"><span>Texto (opcional)</span><textarea rows={2} maxLength={125} value={body} onChange={(event) => setBody(event.target.value)} /></label>
    {me && target && <div className="ad-card is-preview" aria-label="Así se verá"><header><Avatar person={me} size={38} /><span><strong translate="no">{product?.store.name ?? me.name}</strong><small className="ad-label">Publicidad</small></span></header><div className="ad-open">{photo && <img src={stableUrl(photo)} alt="" />}<span><strong translate="no">{headline || '…'}</strong>{body && <span translate="no">{body}</span>}{product && <Price price={product.price} before={product.before} />}</span></div></div>}
    {kind === 'product' && <><h3>Dónde se muestra</h3><div className="meet-chips">{([['feed', 'Novedades'], ['shop', 'Tienda']] as Array<[AdPlace, string]>).map(([place, label]) => <button type="button" key={place} aria-pressed={places.includes(place)} onClick={() => setPlaces((current) => current.includes(place) ? current.length > 1 ? current.filter((item) => item !== place) : current : [...current, place])}>{label}</button>)}</div></>}
    <div className="settings-group"><Switch label="Sólo a quien no me sigue" hint="Para llegar a gente nueva." on={fresh} onChange={setFresh} /><div className="settings-row"><span className="social-setting"><strong>Límite por día</strong><small>En pesos. Se reparte durante el día.</small></span><input className="row-input" inputMode="decimal" aria-label="Límite por día" value={daily} maxLength={7} onChange={(event) => setDaily(event.target.value)} /></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}<Submit busy={busy} disabled={!target || headline.trim().length < 3}>{ad ? 'Guardar' : 'Continuar'}</Submit></form></SheetFrame>;
}

const BUDGETS = [10_000, 25_000, 50_000, 100_000];
function PaySheet({ ad, onClose }: { ad: AdCampaign; onClose(): void }) {
  const [text, setText] = useState('250');
  const { busy, error, submit } = useSubmit();
  const value = parsePesos(text) ?? 0;
  return <SheetFrame title="Presupuesto" onClose={onClose}><form className="shop-form" onSubmit={(event) => { event.preventDefault(); void submit(async () => openPayment(await shopApi.payAd(ad.id, crypto.randomUUID(), value))); }}>
    <div className="meet-chips">{BUDGETS.map((budget) => <button type="button" key={budget} aria-pressed={value === budget} onClick={() => setText(String(budget / 100))}>{money(budget)}</button>)}</div><label className="field"><span>Otra cantidad, en pesos</span><input inputMode="decimal" value={text} maxLength={8} onChange={(event) => setText(event.target.value)} /></label>
    <p className="shop-tip"><IonIcon icon={megaphoneOutline} /><span>{t`Alcanza para unas ${views(value)} vistas. Con tu límite de ${money(ad.daily)} al día dura al menos ${Math.max(1, Math.ceil(value / ad.daily))} días.`}</span></p>
    <p className="social-note">Pagas una sola vez. Si terminas el anuncio antes, te devolvemos lo que no se usó.</p>{error && <p className="form-error" role="alert">{error}</p>}<Submit busy={busy} disabled={value < AD_MIN_BUDGET || value > 5_000_000}>{t`Pagar ${money(value)}`}</Submit></form></SheetFrame>;
}
