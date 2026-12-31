import type { ReactNode } from 'react';
import type { ShopCategory } from '@vitamate/domain';

/** Dibujos propios de la tienda: ni marcas ni fotos de productos que no existen. */
const TINTS: Record<ShopCategory, string> = { apparel: '#dcecb4', shoes: '#ffdcc2', equipment: '#cfd8e2', accessories: '#d6e6fb', supplements: '#e6dbf7', food: '#ffd9d3', wellness: '#cfecd9', books: '#fbe8b0', other: '#e7ddcf' };
const DRAWINGS: Record<ShopCategory, ReactNode> = {
  apparel: <><path d="M24 14 10 22l5 14 7-3v33h36V33l7 3 5-14-14-8c-3 6-9 9-16 9s-13-3-16-9z" fill="#7fae22" /><path d="M24 14c3 6 9 9 16 9s13-3 16-9l-7-2c-2 3-5 5-9 5s-7-2-9-5z" fill="#5f8212" /><path d="M34 42l6 7 10-14" fill="none" stroke="#f3fadf" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></>,
  shoes: <><path d="M10 40V24c5 4 11 3 14-3l22 18c5 4 11 4 17 6 6 2 8 6 8 11H10z" fill="#f2762e" /><path d="M8 54h64v5a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6z" fill="#fff8f0" /><path d="M32 30l-5 6M39 36l-5 6M46 41l-5 6" stroke="#fff8f0" strokeWidth="4" strokeLinecap="round" /><path d="M10 46c8 2 16 2 24 8H10z" fill="#c9551a" /></>,
  equipment: <><rect x="24" y="36" width="32" height="8" rx="3" fill="#8c98a6" /><rect x="14" y="22" width="12" height="36" rx="5" fill="#2f3a47" /><rect x="54" y="22" width="12" height="36" rx="5" fill="#2f3a47" /><rect x="6" y="29" width="8" height="22" rx="4" fill="#afd83a" /><rect x="66" y="29" width="8" height="22" rx="4" fill="#afd83a" /></>,
  accessories: <><rect x="29" y="8" width="22" height="18" rx="5" fill="#2d5f93" /><rect x="29" y="54" width="22" height="18" rx="5" fill="#2d5f93" /><rect x="21" y="20" width="38" height="40" rx="13" fill="#1d3f63" /><rect x="26" y="25" width="28" height="30" rx="8" fill="#0f2236" /><path d="M29 41h6l3-7 5 13 3-6h5" fill="none" stroke="#afd83a" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" /></>,
  supplements: <><rect x="24" y="10" width="32" height="13" rx="4" fill="#4b2f7a" /><rect x="18" y="21" width="44" height="49" rx="10" fill="#8258c4" /><rect x="18" y="35" width="44" height="22" fill="#f4effc" /><path d="M43 37l-9 11h7l-3 8 9-11h-7z" fill="#8258c4" /></>,
  food: <><path d="M40 24c-8-7-26-4-26 15 0 16 11 29 19 29 3 0 4-1 7-1s4 1 7 1c8 0 19-13 19-29 0-19-18-22-26-15z" fill="#e5493d" /><path d="M40 24c0-8 3-13 9-15" fill="none" stroke="#7a4a24" strokeWidth="4" strokeLinecap="round" /><path d="M44 17c2-8 10-10 17-8-1 8-8 12-17 8z" fill="#6fa62b" /><path d="M23 38c1-5 4-8 8-9" fill="none" stroke="#ffb1a9" strokeWidth="4" strokeLinecap="round" /></>,
  wellness: <><path d="M40 68c-3-16-1-26 0-36" fill="none" stroke="#2f7a4d" strokeWidth="4" strokeLinecap="round" /><path d="M40 44C22 46 12 36 12 18c18-1 28 8 28 26z" fill="#3f9c63" /><path d="M41 54c0-16 10-24 27-23 0 16-10 25-27 23z" fill="#74c48f" /><path d="M18 24c8 4 15 10 20 18M62 36c-7 4-13 9-19 16" fill="none" stroke="#e5f7ec" strokeWidth="2.500" strokeLinecap="round" opacity=".7" /></>,
  books: <><path d="M12 18c10-4 20-3 28 3v46c-8-6-18-7-28-3z" fill="#e0a31c" /><path d="M68 18c-10-4-20-3-28 3v46c8-6 18-7 28-3z" fill="#f4bf3f" /><path d="M19 29c5-1 10-1 14 1M19 39c5-1 10-1 14 1M61 29c-5-1-10-1-14 1M61 39c-5-1-10-1-14 1" fill="none" stroke="#fff6db" strokeWidth="3.500" strokeLinecap="round" /></>,
  other: <><path d="M40 10 68 24v32L40 70 12 56V24z" fill="#b98a55" /><path d="M40 38 68 24v32L40 70z" fill="#96693a" /><path d="M40 10 68 24 40 38 12 24z" fill="#dcb384" /><path d="M26 17l28 14v11l-7-3V34L19 20z" fill="#f6e6cf" /></>,
};
export function CategoryArt({ category }: { category: ShopCategory }) {
  return <span className="category-art" style={{ background: TINTS[category] }}><svg viewBox="0 0 80 80" aria-hidden="true">{DRAWINGS[category]}</svg></span>;
}
/** Escenas de los avisos de la portada. */
export const Scene = ({ items }: { items: ShopCategory[] }) => <span className="shop-scene" aria-hidden="true">{items.map((item, index) => <svg key={item} viewBox="0 0 80 80" className={`is-${index}`}>{DRAWINGS[item]}</svg>)}</span>;
