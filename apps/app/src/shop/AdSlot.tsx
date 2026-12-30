import { useEffect, useState } from 'react';
import { IonActionSheet, IonIcon, useIonRouter } from '@ionic/react';
import { ellipsisHorizontal } from 'ionicons/icons';
import type { Ad, AdPlace } from '@vitamate/domain';
import { shopApi } from '../services/shop';
import { stableUrl } from '../social/data';
import { Avatar } from '../social/ui';
import { Price, ProductCard, ShopReport, useSeen } from './parts';
import './shop.css';

/** Anuncios para una pantalla. Si falla o no hay, simplemente no aparece nada. */
export function useAds(place: AdPlace, count: number, on: boolean): { ads: Ad[]; drop(id: string): void } {
  const [ads, setAds] = useState<Ad[]>([]);
  useEffect(() => { if (!on) return undefined; let active = true; shopApi.showAds(place, count).then((next) => { if (active) setAds(next); }, () => undefined); return () => { active = false; }; }, [place, count, on]);
  return { ads, drop: (id) => setAds((current) => current.filter((ad) => ad.id !== id)) };
}

export function AdSlot({ ad, compact, onDrop, onMessage }: { ad: Ad; compact?: boolean; onDrop(): void; onMessage(text: string): void }) {
  const router = useIonRouter();
  const [menu, setMenu] = useState(false);
  const [why, setWhy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const element = useSeen(() => { void shopApi.seen(ad.serve).catch(() => undefined); });
  const open = () => { void shopApi.seen(ad.serve, true).catch(() => undefined); router.push(ad.product ? `/social/tienda/p/${ad.product.id}` : `/social/publicacion/${ad.post?.id}`); };
  const photo = ad.product?.photo ?? ad.post?.photo ?? null;
  const more = <button type="button" className="ad-more" aria-label="Opciones del anuncio" onClick={() => setMenu(true)}><IonIcon icon={ellipsisHorizontal} /></button>;
  return <section ref={element} className={compact ? 'ad-cell' : 'ad-card'} aria-label="Publicidad">
    {compact && ad.product ? <><ProductCard product={{ ...ad.product, mine: true }} onOpen={open} onMessage={onMessage} badge={<span className="ad-label">Publicidad</span>} />{more}</>
      : <><header><Avatar person={ad.owner} size={38} /><span><strong translate="no">{ad.product?.store.name ?? ad.owner.name}</strong><small className="ad-label">Publicidad</small></span>{more}</header>
        <button type="button" className="ad-open" onClick={open}>{photo && <img src={stableUrl(photo)} alt="" loading="lazy" draggable={false} />}<span><strong translate="no">{ad.headline}</strong>{ad.body && <span translate="no">{ad.body}</span>}{ad.product && <Price price={ad.product.price} before={ad.product.before} />}</span><b>{ad.product ? 'Ver producto' : 'Ver publicación'}</b></button></>}
    <IonActionSheet isOpen={menu} onDidDismiss={() => setMenu(false)} buttons={[
      { text: 'No me interesa', handler: () => { void shopApi.hideAd(ad.id).catch(() => undefined); onDrop(); onMessage('No volverás a ver ese anuncio.'); } },
      { text: 'Por qué lo veo', handler: () => setWhy(true) },
      { text: 'Reportar', role: 'destructive', handler: () => setReporting(true) },
      { text: 'Cancelar', role: 'cancel' }]} />
    <IonActionSheet isOpen={why} onDidDismiss={() => setWhy(false)} header="Por qué ves este anuncio" subHeader="Alguien pagó para mostrarlo en esta pantalla. No usamos tu salud, tu cuerpo, tu actividad ni tus mensajes para elegirlo, y quien se anuncia no sabe quién lo vio." buttons={[{ text: 'Entendido', role: 'cancel' }]} />
    <ShopReport type="ad" id={reporting ? ad.id : null} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onDrop(); onMessage('Gracias por avisarnos. Ya no verás esto.'); }} /></section>;
}
