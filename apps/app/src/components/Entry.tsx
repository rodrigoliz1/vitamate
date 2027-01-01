import { useEffect, useState } from 'react';
import { IonContent, IonIcon, IonPage } from '@ionic/react';
import { arrowForward, barbell, language, leaf, moon, nutrition } from 'ionicons/icons';
import { BrandMark } from './BrandMark';
import './entry.css';

const TREES = [[34, 318, 1], [62, 332, .72], [318, 326, .8], [352, 312, 1.1], [92, 350, .6], [286, 352, .62]] as const;
const STARS = [[28, 40], [74, 92], [118, 30], [152, 74], [214, 44], [250, 98], [296, 36], [330, 84], [366, 52], [52, 140], [342, 138], [188, 20]] as const;

/** Amanecer entre dos laderas que forman la V. En oscuro es la misma vista, de noche y con luna. */
export function Landscape({ small = false }: { small?: boolean }) {
  return <div className={`entry-view${small ? ' is-small' : ''}`} aria-hidden="true"><svg viewBox="0 0 390 420" preserveAspectRatio="xMidYMax slice">
    <defs><radialGradient id="entry-glow"><stop offset="0" stopColor="var(--e-glow)" /><stop offset="1" stopColor="var(--e-glow)" stopOpacity="0" /></radialGradient></defs>
    <g className="entry-stars">{STARS.map(([x, y], index) => <circle key={x} cx={x} cy={y} r={index % 3 ? 1.3 : 2} style={{ animationDelay: `${index * 310}ms` }} />)}</g>
    <g className="entry-sun"><circle cx="195" cy="206" r="150" fill="url(#entry-glow)" /><circle className="entry-disc" cx="195" cy="206" r="46" /><path className="entry-moon" d="M214 166 A46 46 0 1 0 236 226 A38 38 0 0 1 214 166 Z" /></g>
    <g className="entry-cloud"><path d="M44 132 h70 a15 15 0 0 0 0 -30 a26 26 0 0 0 -48 -8 a19 19 0 0 0 -22 38 Z" /></g>
    <g className="entry-cloud is-slow"><path d="M276 92 h58 a12 12 0 0 0 0 -24 a21 21 0 0 0 -39 -6 a15 15 0 0 0 -19 30 Z" /></g>
    <path className="entry-far" d="M-10 286 C60 236 110 262 168 286 C236 312 300 232 400 262 V420 H-10 Z" />
    <path className="entry-left" d="M-10 148 C34 138 62 176 92 222 C124 272 158 322 216 352 V420 H-10 Z" />
    <path className="entry-right" d="M400 132 C352 126 326 172 298 218 C268 268 238 322 176 356 V420 H400 Z" />
    <g className="entry-trees">{TREES.map(([x, y, size]) => <g key={x} transform={`translate(${x} ${y}) scale(${size})`}><rect x="-3" y="-4" width="6" height="16" rx="3" /><path d="M0 -52 C17 -34 19 -2 0 -2 C-19 -2 -17 -34 0 -52 Z" /></g>)}</g>
    <path className="entry-near" d="M-10 364 C70 332 132 342 198 358 C264 374 330 336 400 356 V420 H-10 Z" />
    <path className="entry-path" d="M150 421 C168 400 238 394 222 380 C208 368 184 372 191 360 L199 360 C196 368 242 368 246 384 C250 402 214 404 214 421 Z" />
    <path className="entry-ground" d="M-10 408 C90 384 290 384 400 408 V421 H-10 Z" />
  </svg></div>;
}

const THINGS = [[nutrition, 'Come mejor sin complicarte'], [barbell, 'Entrena con un plan tuyo'], [moon, 'Duerme y descansa de verdad'], [leaf, 'Encuentra un rato de calma'], [language, 'Aprende un idioma']] as const;

/** Lo primero que se ve al instalar VITAMATE. */
export function Welcome({ onCreate, onSignIn }: { onCreate(): void; onSignIn(): void }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setAt((now) => (now + 1) % THINGS.length); }, 2_800);
    return () => window.clearInterval(timer);
  }, []);
  const [icon, text] = THINGS[at]!;
  return <IonPage className="entry-page"><IonContent fullscreen scrollY={false}><main className="entry entry-welcome">
    <Landscape />
    <header><BrandMark /></header>
    <section className="entry-copy">
      <h1>Cuídate a tu ritmo</h1>
      <p className="entry-thing" key={at} aria-hidden="true"><i><IonIcon icon={icon} /></i>{text}</p>
      <p className="entry-dots" aria-hidden="true">{THINGS.map(([, name], index) => <i key={name} className={index === at ? 'is-on' : ''} />)}</p>
      <p className="sr-only">Comida, ejercicio, sueño, calma e idiomas en una sola app.</p>
      <button type="button" className="entry-main" onClick={onCreate}>Crear mi cuenta<IonIcon icon={arrowForward} /></button>
      <button type="button" className="entry-quiet" onClick={onSignIn}>Iniciar sesión</button>
      <small>Empieza con unas preguntas. Tu plan y tu cuenta quedan listos al final.</small>
    </section>
  </main></IonContent></IonPage>;
}
