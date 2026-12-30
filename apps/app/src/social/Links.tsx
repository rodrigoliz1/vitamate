import { useEffect, useState } from 'react';
import { IonIcon, IonModal } from '@ionic/react';
import { linkOutline, openOutline, warningOutline } from 'ionicons/icons';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { safeLink, splitLinks } from '@vitamate/domain';
import { SheetFrame } from './ui';

const ASK = 'vitamate:leave';
/** Todo enlace que escribió otra persona pasa por aquí: primero se avisa a dónde va. */
export const askToLeave = (url: URL): void => { window.dispatchEvent(new CustomEvent(ASK, { detail: url.href })); };
const siteOf = (url: URL) => url.hostname.replace(/^www\./, '');

export function ExternalLink({ url, children }: { url: URL; children: string }) {
  return <a className="mention" href={url.href} rel="noopener noreferrer nofollow ugc" target="_blank" onClick={(event) => { event.preventDefault(); event.stopPropagation(); askToLeave(url); }}>{children.length > 38 ? `${children.replace(/^https?:\/\/(www\.)?/, '').slice(0, 34)}…` : children}</a>;
}

/** Tarjeta del primer enlace. Sólo enseña el dominio: no se visita el sitio para armarla. */
export function LinkCard({ text }: { text: string }) {
  const url = splitLinks(text).find((part) => part.url)?.url;
  if (!url) return null;
  const path = `${url.pathname}${url.search}`;
  return <button type="button" className="link-card" onClick={() => askToLeave(url)}><IonIcon icon={linkOutline} /><span><strong translate="no">{siteOf(url)}</strong><small translate={path.length > 1 ? 'no' : undefined}>{path.length > 1 ? path : 'Sitio externo'}</small></span><IonIcon icon={openOutline} /></button>;
}

/** Se monta una vez en la app. */
export function LeaveSheet() {
  const [url, setUrl] = useState<URL | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ask = (event: Event) => { const next = safeLink((event as CustomEvent<string>).detail); if (next) { setUrl(next); setOpen(true); } };
    window.addEventListener(ASK, ask);
    return () => window.removeEventListener(ASK, ask);
  }, []);
  const go = () => {
    setOpen(false);
    if (!url) return;
    if (Capacitor.isNativePlatform()) void Browser.open({ url: url.href }).catch(() => undefined); else window.open(url.href, '_blank', 'noopener,noreferrer');
  };
  const odd = url && (url.protocol === 'http:' || /(^|\.)xn--/.test(url.hostname));
  return <IonModal isOpen={open} onDidDismiss={() => setOpen(false)}>{url && <SheetFrame title="Vas a salir de VITAMATE" onClose={() => setOpen(false)}>
    <div className="leave-site"><IonIcon icon={odd ? warningOutline : openOutline} /><strong translate="no">{url.hostname}</strong><small translate="no">{url.href}</small></div>
    <p>Este enlace lo compartió otra persona y no lo revisamos. Fíjate bien en la dirección y no escribas contraseñas ni datos de tu tarjeta si algo no te convence.</p>
    {odd && <p className="form-error">{url.protocol === 'http:' ? 'Este sitio no usa conexión segura: lo que escribas ahí puede leerlo alguien más.' : 'La dirección usa letras especiales que pueden imitar a otro sitio.'}</p>}
    <button type="button" className="pill-button is-primary is-wide" onClick={() => setOpen(false)}>Quedarme aquí</button>
    <button type="button" className="text-button" onClick={go}>Abrir de todos modos</button></SheetFrame>}</IonModal>;
}
