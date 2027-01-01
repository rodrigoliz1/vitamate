import { errorText } from '../services/errorText';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IonIcon, IonModal, IonSpinner } from '@ionic/react';
import { chevronDown, closeOutline, imagesOutline } from 'ionicons/icons';
import { t } from '@vitamate/domain';
import { borrowNativeTheme } from '../services/nativePlatform';
import { workoutHaptics } from '../services/workoutActivity';
import { mountGallery, takeItem, type GalleryRequest } from './choose';
import { toggleItem, windowOf } from './grid';
import type { Picked } from './pick';
import { hasShelf, knownThumb, PhotoShelf, wantThumb, type Album, type ShelfAccess, type ShelfItem, type ShelfKind } from './shelf';

const PAGE = 150;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Miniatura que aparece cuando está lista, sin mover nada. */
export function Thumb({ id }: { id: string }) {
  const [thumb, setThumb] = useState(() => knownThumb(id));
  useEffect(() => { const now = knownThumb(id); setThumb(now); return now ? undefined : wantThumb(id, setThumb); }, [id]);
  return thumb ? <img src={thumb} alt="" draggable={false} decoding="async" /> : null;
}

/** Lo último guardado, si ya hay permiso; se actualiza al guardar algo nuevo. */
export function useLatest(count: number, kind: ShelfKind): { access: ShelfAccess | null; items: ShelfItem[]; ask(): void } {
  const [access, setAccess] = useState<ShelfAccess | null>(null);
  const [items, setItems] = useState<ShelfItem[]>([]);
  const load = useCallback((ask: boolean) => {
    if (!hasShelf()) return;
    void PhotoShelf.access({ ask }).then(async ({ state }) => {
      if (state === 'full' || state === 'limited') setItems((await PhotoShelf.items({ album: '', kind, offset: 0, limit: count })).items);
      setAccess(state);
    }).catch(() => undefined);
  }, [count, kind]);
  useEffect(() => {
    load(false);
    if (!hasShelf()) return undefined;
    const changed = PhotoShelf.addListener('changed', () => load(false));
    const back = () => load(false);
    window.addEventListener('vitamate:native-resume', back);
    return () => { window.removeEventListener('vitamate:native-resume', back); void changed.then((handle) => handle.remove()); };
  }, [load]);
  return { access, items, ask: () => load(true) };
}

/** En el botón de la galería se ve lo último que se guardó. */
export function ShelfFace({ kind = 'all' }: { kind?: ShelfKind }) {
  const { items: [last] } = useLatest(1, kind);
  return last ? <Thumb id={last.id} /> : <IonIcon icon={imagesOutline} />;
}

/** Galería propia: lo más reciente, álbumes y selección múltiple. Vive en la raíz de la app. */
export function GalleryHost() {
  const [request, setRequest] = useState<GalleryRequest | null>(null);
  const [open, setOpen] = useState(false);
  const result = useRef<Picked[]>([]);
  useEffect(() => { if (!hasShelf()) return undefined; mountGallery((next) => { result.current = []; setRequest(next); setOpen(true); }); return () => mountGallery(null); }, []);
  const close = (items: Picked[]) => { result.current = items; setOpen(false); };
  // Se entrega ya cerrada, para que lo siguiente no compita con esta pantalla.
  return <IonModal className="full-modal gallery-modal" isOpen={open} onDidDismiss={() => { setOpen(false); request?.done(result.current); setRequest(null); }}>{request && <Gallery {...request} onClose={close} />}</IonModal>;
}

/** Lo que hay en un álbum. Se pide por partes conforme se recorre. */
function useAlbum(album: string, kind: ShelfKind, ready: boolean, version: number) {
  const [total, setTotal] = useState<number | null>(null);
  const items = useRef(new Map<number, ShelfItem>());
  const asked = useRef(new Set<number>());
  const turn = useRef(0);
  const [, repaint] = useState(0);
  const load = useCallback((page: number) => {
    if (asked.current.has(page)) return;
    asked.current.add(page);
    const mine = turn.current;
    void PhotoShelf.items({ album, kind, offset: page * PAGE, limit: PAGE }).then((next) => {
      if (mine !== turn.current) return;
      next.items.forEach((item, index) => items.current.set(page * PAGE + index, item));
      setTotal(next.total);
      repaint((count) => count + 1);
    }, () => { if (mine === turn.current) { asked.current.delete(page); setTotal((known) => known ?? 0); } });
  }, [album, kind]);
  useEffect(() => {
    turn.current += 1;
    items.current = new Map();
    asked.current = new Set();
    setTotal(null);
    if (ready) load(0);
  }, [album, kind, ready, version, load]);
  return { total, items: items.current, need: (from: number, to: number) => { for (let page = Math.floor(from / PAGE); page * PAGE < to; page += 1) load(page); } };
}

function Gallery({ videos, limit, onClose }: GalleryRequest & { onClose(items: Picked[]): void }) {
  const [access, setAccess] = useState<ShelfAccess | null>(null);
  const [version, setVersion] = useState(0);
  const [kind, setKind] = useState<ShelfKind>(videos === 'only' ? 'videos' : videos ? 'all' : 'photos');
  const [albums, setAlbums] = useState<Album[]>([]);
  const [album, setAlbum] = useState<Album>({ id: '', title: '', count: 0 });
  const [listing, setListing] = useState(false);
  const [chosen, setChosen] = useState<ShelfItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  const readable = access === 'full' || access === 'limited';
  useEffect(() => borrowNativeTheme(), []);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const check = (ask: boolean) => void PhotoShelf.access({ ask }).then(({ state }) => { if (alive.current) setAccess(state); }, () => setAccess('denied'));
    check(true);
    // Al volver de Ajustes el permiso puede ser otro.
    const back = () => check(false);
    window.addEventListener('vitamate:native-resume', back);
    const changed = PhotoShelf.addListener('changed', () => setVersion((now) => now + 1));
    return () => { window.removeEventListener('vitamate:native-resume', back); void changed.then((handle) => handle.remove()); };
  }, []);
  useEffect(() => { if (readable) void PhotoShelf.albums({ kind }).then((next) => { if (alive.current) setAlbums(next.albums); }, () => undefined); }, [readable, kind, version]);
  const name = (item: Album) => item.id ? item.title : t`Recientes`;

  const deliver = async (items: ShelfItem[]) => {
    if (busy || !items.length) return;
    setBusy(true); setError('');
    try {
      const ready: Picked[] = [];
      for (let at = 0; at < items.length; at += 3) ready.push(...await Promise.all(items.slice(at, at + 3).map(takeItem)));
      if (alive.current) onClose(ready);
    } catch (reason) { if (alive.current) { setError(errorText(reason, 'No pudimos abrir esa foto. Prueba con otra.')); setBusy(false); } }
  };
  const choose = (item: ShelfItem) => {
    if (busy) return;
    const next = toggleItem(chosen, item, limit);
    if (next === chosen) { setError(t`Puedes elegir hasta ${limit}.`); return; }
    workoutHaptics.tap();
    setError('');
    setChosen(next);
    if (limit === 1) void deliver(next);
  };

  return <div className="gallery">
    <header><button type="button" className="icon-button" aria-label="Cerrar" onClick={() => onClose([])}><IonIcon icon={closeOutline} /></button>
      {readable ? <button type="button" className={`gallery-title${listing ? ' is-open' : ''}`} aria-expanded={listing} aria-label={t`Álbum: ${name(album)}`} onClick={() => { workoutHaptics.tap(); setListing(!listing); }}><strong>{name(album)}</strong><IonIcon icon={chevronDown} /></button> : <strong className="gallery-title">Fotos</strong>}
      <span /></header>
    {readable && videos === true && <div className="gallery-kinds" role="tablist" aria-label="Qué mostrar">{([['all', 'Todo'], ['photos', 'Fotos'], ['videos', 'Videos']] as const).map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={kind === id} onClick={() => { workoutHaptics.tap(); setKind(id); }}>{label}</button>)}</div>}
    {access === 'limited' && <p className="gallery-limited"><span>Sólo ves las fotos que elegiste.</span><button type="button" onClick={() => void PhotoShelf.chooseMore().then(() => setVersion((now) => now + 1))}>Elegir más</button><button type="button" onClick={() => void PhotoShelf.openSettings()}>Ver todas</button></p>}
    {readable ? <Grid key={`${album.id}|${kind}`} album={album.id} kind={kind} version={version} chosen={chosen} many={limit > 1} busy={busy} onChoose={choose} />
      : access === null || access === 'ask' ? <div className="gallery-empty"><IonSpinner /></div>
        : <div className="gallery-empty"><IonIcon icon={imagesOutline} /><h2>Permite el acceso a tus fotos</h2><p>En Ajustes, toca Fotos y elige Acceso total. Nada sale de tu teléfono hasta que lo mandas.</p><button type="button" className="pill-button is-primary" onClick={() => void PhotoShelf.openSettings()}>Abrir Ajustes</button></div>}
    <div className={`gallery-albums${listing ? ' is-open' : ''}`} aria-hidden={!listing} {...(listing ? {} : { inert: '' })}><ul>{albums.map((item) => <li key={item.id}><button type="button" aria-pressed={item.id === album.id} onClick={() => { workoutHaptics.tap(); setAlbum(item); setListing(false); }}><span>{item.cover && <Thumb id={item.cover} />}</span><span><strong translate={item.id ? 'no' : undefined}>{name(item)}</strong><small>{item.count.toLocaleString()}</small></span></button></li>)}</ul></div>
    {error && <p className="gallery-error" role="alert">{error}</p>}
    {limit > 1 && <footer className={chosen.length || busy ? 'is-on' : ''}><span>{chosen[0]?.video ? '1 video' : chosen.length === 1 ? '1 foto' : t`${chosen.length} fotos`}</span><button type="button" className="pill-button is-primary" disabled={busy || !chosen.length} onClick={() => void deliver(chosen)}>{busy ? <IonSpinner /> : 'Usar'}</button></footer>}
    {busy && limit === 1 && <div className="gallery-wait" role="status"><IonSpinner /></div>}
  </div>;
}

/** Sólo existen las filas que se ven: con miles de fotos se desliza igual que con diez. */
function Grid({ album, kind, version, chosen, many, busy, onChoose }: { album: string; kind: ShelfKind; version: number; chosen: ShelfItem[]; many: boolean; busy: boolean; onChoose(item: ShelfItem): void }) {
  const { total, items, need } = useAlbum(album, kind, true, version);
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ width: 0, height: 0 });
  const [rows, setRows] = useState({ from: 0, to: 0 });
  const columns = view.width > 700 ? 6 : view.width > 480 ? 4 : 3;
  const cell = view.width / columns;
  const count = Math.ceil((total ?? 0) / columns);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(() => setView({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const look = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    const next = windowOf(element.scrollTop, element.clientHeight, cell, count);
    setRows((now) => now.from === next.from && now.to === next.to ? now : next);
  }, [cell, count]);
  useLayoutEffect(look, [look, view.height]);
  useEffect(() => { if (total) need(rows.from * columns, Math.min(total, rows.to * columns)); });
  return <div className="gallery-scroll" ref={scroller} onScroll={look}>
    {total === null ? <div className="gallery-empty"><IonSpinner /></div> : !total ? <div className="gallery-empty"><IonIcon icon={imagesOutline} /><h2>Aquí no hay nada todavía</h2></div>
      : <div className="gallery-grid" style={{ height: count * cell }} role="group" aria-label="Fotos y videos">{Array.from({ length: Math.min(total, rows.to * columns) - rows.from * columns }, (_, index) => {
        const at = rows.from * columns + index;
        const item = items.get(at);
        const order = item ? chosen.findIndex(({ id }) => id === item.id) : -1;
        return <button type="button" key={item?.id ?? at} disabled={!item || busy} aria-pressed={order >= 0} aria-label={item ? item.video ? t`Video ${at + 1}, ${clock(item.seconds)}` : t`Foto ${at + 1}` : undefined} className={order >= 0 ? 'is-on' : ''} style={{ width: cell, height: cell, transform: `translate(${(at % columns) * cell}px, ${Math.floor(at / columns) * cell}px)` }} onClick={() => item && onChoose(item)}>
          <span>{item && <Thumb id={item.id} />}{item?.video && <small>{clock(item.seconds)}</small>}{many && <i>{order < 0 ? '' : item?.video ? '✓' : order + 1}</i>}</span></button>;
      })}</div>}
  </div>;
}
