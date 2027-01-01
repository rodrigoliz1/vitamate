import { useEffect, useState } from 'react';
import { IonAlert, IonIcon } from '@ionic/react';
import { bed, book, chevronForward, flower, musicalNotes, settingsOutline, leaf, lockClosed } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { localDateKey, t } from '@vitamate/domain';
import { BIBLE, exportNotes, isChurch, isFaith, passageFor, PAUSES, readingFor, reflectionFor, season, SEASONS, TRADITIONS, type Reading, type SoulPath, type SoulVault } from '@vitamate/domain/soul';
import { Switch } from '../components/RoutineEditor';
import { canLock, unlock } from '../services/deviceLock';
import { shareFile } from '../services/share';
import { useToast } from '../social/page';
import { KINDS } from './Diary';
import { usePlayer, sound } from './player';
import { PATH_OPEN, soul } from './store';
import { pick, Shell, type SoulProps } from './shell';

/** Cielo propio: cambia con la hora y no usa imágenes. */
function Sky({ hour }: { hour: number }) {
  const time = hour < 5 || hour >= 20 ? 'night' : hour < 10 ? 'dawn' : hour < 17 ? 'day' : 'dusk';
  const stars = [[24, 22], [66, 46], [108, 18], [150, 52], [196, 26], [238, 60], [282, 16], [330, 40], [86, 72], [306, 76]];
  return <svg className={`so-sky is-${time}`} viewBox="0 0 360 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <rect width="360" height="220" className="so-sky-back" />
    {time === 'night' && stars.map(([x, y], index) => <circle key={index} cx={x} cy={y} r={index % 3 ? 1.1 : 1.8} fill="#fff" opacity={index % 2 ? 0.55 : 0.9} />)}
    <circle cx="288" cy={time === 'dawn' || time === 'dusk' ? 74 : 50} r={time === 'night' ? 17 : 26} className="so-sky-light" />
    <path d="M0 150 52 112 96 146 150 96 214 150 262 118 360 164V220H0Z" className="so-hill-far" />
    <path d="M0 184C60 150 112 190 176 168S300 150 360 186V220H0Z" className="so-hill-near" />
  </svg>;
}

export function SoulHome({ userId }: SoulProps) {
  return <Shell title="VITASOUL" back="/hoy" userId={userId} actions={<Link to="/vitasoul/ajustes" className="so-gear" aria-label="Ajustes de VITASOUL"><IonIcon icon={settingsOutline} /></Link>}>{(vault) => <Space vault={vault} />}</Shell>;
}

function Space({ vault }: { vault: SoulVault }) {
  const player = usePlayer();
  const hour = new Date().getHours();
  const today = localDateKey();
  const done = vault.moments[today] ?? [];
  const evening = hour >= 18 || hour < 4;
  const main = evening ? { to: '/vitasoul/noche', text: done.includes('noche') ? 'Ya cerraste tu día' : 'Cierra tu día', detail: 'Agradece, suelta el día y descansa', go: done.includes('noche') ? 'Repetir' : 'Empezar' }
    : hour < 12 ? { to: '/vitasoul/manana', text: done.includes('manana') ? 'Ya empezaste tu día' : 'Comienza tu día', detail: 'Una idea, una intención y un minuto de calma', go: done.includes('manana') ? 'Repetir' : 'Empezar' }
      : { to: '/vitasoul/respirar', text: 'Haz una pausa', detail: 'Dos minutos para volver a lo tuyo', go: 'Empezar' };
  if (!vault.started) return <Welcome vault={vault} />;
  return <>
    <Link to={main.to} className="so-hero"><Sky hour={hour} /><span><h2>{main.text}</h2><p>{main.detail}</p><b>{main.go}</b></span></Link>
    {player.state !== 'stopped' && <div className="so-playing"><IonIcon icon={musicalNotes} /><Link to="/vitasoul/sonidos">{player.state === 'paused' ? 'Ambiente en pausa' : 'Tu ambiente está sonando'}</Link><button type="button" className="pill-button" onClick={() => void sound.stop()}>Apagar</button></div>}
    <Daily vault={vault} today={today} />
    <nav className="so-grid" aria-label="Espacios de VITASOUL">
      <Link to="/vitasoul/respirar"><IonIcon icon={leaf} /><strong>Respirar</strong><small>De 1 a 10 minutos</small></Link>
      <Link to="/vitasoul/sonidos"><IonIcon icon={musicalNotes} /><strong>Sonidos</strong><small>Mezcla tu ambiente</small></Link>
      <Link to="/vitasoul/dormir"><IonIcon icon={bed} /><strong>Dormir</strong><small>Se apaga solo</small></Link>
      <Link to="/vitasoul/diario"><IonIcon icon={book} /><strong>Diario</strong><small>Sólo en este teléfono</small></Link>
    </nav>
    {vault.path !== 'secular' && <Link to="/vitasoul/camino" className="so-row"><i style={{ background: isFaith(vault.path) ? TRADITIONS[vault.path].color : SEASONS[season(today)].color }}><IonIcon icon={flower} /></i><span><strong>Mi camino</strong>{isFaith(vault.path) ? <small translate="no" lang="es">{TRADITIONS[vault.path].about}</small> : <small>{vault.path === 'catolico' ? 'Oraciones, rosario y calendario' : 'Oración, pasajes y calendario'}</small>}</span><IonIcon icon={chevronForward} /></Link>}
    <section><h2>Pausas guiadas</h2><div className="so-list">{PAUSES.map((pause) => <Link key={pause.id} to={`/vitasoul/pausa/${pause.id}`}><strong>{pick(pause.title)}</strong><small>{t`${Math.round(pause.steps.reduce((sum, [seconds]) => sum + seconds, 0) / 60)} min`}</small><IonIcon icon={chevronForward} /></Link>)}</div></section>
    <p className="so-private"><IonIcon icon={lockClosed} /><span>Lo que escribes y eliges aquí se queda cifrado en este dispositivo. No llega a VITAMATE, a tus amigos ni a la IA.</span></p>
  </>;
}

/** Original, traducción publicada o sentido propio, cada uno con su nombre. */
export function Sacred({ item, lang }: { item: Pick<Reading, 'original' | 'latin' | 'text' | 'notes' | 'sense'>; lang: string }) {
  return <div className="so-sacred">{item.original && <p className="so-original" translate="no" lang={lang} dir="auto">{item.original}</p>}{item.latin && <p className="so-latin" translate="no">{item.latin}</p>}
    {item.text && <p translate="no" lang="es">{item.text}</p>}{item.sense && <><small>En nuestras palabras</small><p translate="no" lang="es">{item.sense}</p></>}
    {item.notes && <details className="so-notes"><summary>Notas de la traducción</summary><p translate="no" lang="es">{item.notes}</p></details>}</div>;
}

/** Pasaje o idea del día. El texto sagrado y la reflexión propia nunca se confunden. */
export function Daily({ vault, today, bare }: { vault: SoulVault; today: string; bare?: boolean }) {
  if (vault.path === 'secular') {
    const [idea, question] = reflectionFor(today);
    return <section className="so-daily"><small>Idea de hoy</small><blockquote>{pick(idea)}</blockquote><p>{pick(question)}</p>{!bare && <Link to="/vitasoul/diario?nueva=reflexion" className="so-write">Escribir mi respuesta</Link>}</section>;
  }
  const write = !bare && <Link to="/vitasoul/diario?nueva=reflexion" className="so-write">Escribir mi respuesta</Link>;
  if (isFaith(vault.path)) {
    const tradition = TRADITIONS[vault.path], item = readingFor(today, vault.path);
    return <section className="so-daily is-sacred"><small translate="no" lang="es">{tradition.reading}</small><Sacred item={item} lang={tradition.lang} /><cite translate="no" lang="es">{item.name}{item.text && tradition.credit ? ` · ${tradition.credit}` : ''}</cite>
      <div><small>Reflexión de VITASOUL</small><p translate="no" lang="es">{item.reflection}</p><p translate="no" lang="es"><em>{item.question}</em></p></div>{write}</section>;
  }
  const [ref, reflection, question] = passageFor(today);
  const [name, text] = BIBLE[ref]!;
  return <section className="so-daily is-sacred"><small>Pasaje de hoy</small><blockquote translate="no" lang="es">{text}</blockquote><cite translate="no">{name} · Reina-Valera 1909</cite>
    <div><small>Reflexión de VITASOUL</small><p translate="no" lang="es">{reflection}</p><p translate="no" lang="es"><em>{question}</em></p></div>
    {write}</section>;
}

function Welcome({ vault }: { vault: SoulVault }) {
  return <>
    <div className="so-hero is-plain"><Sky hour={new Date().getHours()} /><span><h2>Un lugar para detenerte</h2><p>Respira, escucha, escribe y cierra el día con calma.</p></span></div>
    <section><h2>¿Cómo quieres vivirlo?</h2><p>Puedes cambiarlo cuando quieras.</p><PathPicker vault={vault} /></section>
    <button type="button" className="pill-button is-primary so-wide" onClick={() => soul.set(() => ({ started: true }))}>Continuar</button>
    <p className="so-private"><IonIcon icon={lockClosed} /><span>Tu elección, tu ánimo y tu diario se quedan cifrados en este dispositivo.</span></p>
  </>;
}

const PATHS: Array<{ id: SoulPath; name: string; about: string }> = [
  { id: 'secular', name: 'Sin religión', about: 'Ideas, gratitud y atención plena' },
  { id: 'catolico', name: 'Católico', about: 'Pasajes, oraciones, rosario y calendario litúrgico' },
  { id: 'cristiano', name: 'Cristiano', about: 'Evangélico o protestante: pasajes, oración y calendario' },
  { id: 'judio', name: 'Judaísmo', about: 'Pirkei Avot, oraciones, Shabat y calendario hebreo' },
  { id: 'islam', name: 'Islam', about: 'Corán, súplicas, tasbih, horas de oración y alquibla' },
  { id: 'budista', name: 'Budismo', about: 'Dhammapada, refugios, metta y mala de 108' },
  { id: 'hindu', name: 'Hinduismo', about: 'Bhagavad Gita, mantras, japa de 108 y festividades' },
];
function PathPicker({ vault }: { vault: SoulVault }) {
  const [asking, setAsking] = useState<SoulPath | null>(null);
  const choose = (path: SoulPath) => {
    if (path === 'secular') { setAsking(null); soul.set(() => ({ path, consentAt: undefined })); } else if (vault.consentAt) soul.set(() => ({ path })); else setAsking(path);
  };
  return <div className="so-paths" role="radiogroup" aria-label="Mi camino">
    {PATHS.map(({ id, name, about }) => <div key={id}>
      <button type="button" role="radio" aria-checked={vault.path === id} disabled={id !== 'secular' && !PATH_OPEN} onClick={() => choose(id)}><strong>{name}</strong><small>{id !== 'secular' && !PATH_OPEN ? 'En revisión: pronto' : about}</small></button>
      {asking === id && <div className="so-consent"><p>Tu religión es un dato sensible. Si aceptas, la guardamos cifrada sólo en este dispositivo para mostrarte este contenido. Puedes quitarla cuando quieras.</p><button type="button" className="pill-button is-primary" onClick={() => { soul.set(() => ({ path: id, consentAt: new Date().toISOString() })); setAsking(null); }}>Acepto</button><button type="button" className="pill-button" onClick={() => setAsking(null)}>Ahora no</button></div>}
    </div>)}
    <small>Si tu tradición no está aquí, el camino sin religión también es para ti.</small>
  </div>;
}

export function SoulSettings({ userId }: SoulProps) {
  const [say, toast] = useToast();
  const [asking, setAsking] = useState(false);
  const [lockable, setLockable] = useState(false);
  useEffect(() => { void canLock().then(setLockable); }, []);
  const guarded = async (vault: SoulVault, action: () => void) => { if (!vault.locked || await unlock('Abrir tu diario')) action(); };
  return <Shell title="Ajustes de VITASOUL" userId={userId}>{(vault) => <>
    <section><h2>Mi camino</h2><PathPicker vault={vault} /></section>
    <section><h2>Privacidad</h2><div className="settings-group">
      {(lockable || vault.locked) && <div className="settings-row"><span className="settings-label">Pedir Face ID o código<small>Cada vez que abras tu diario</small></span><Switch checked={Boolean(vault.locked)} label="Pedir Face ID o código" onChange={(locked) => void unlock('Cambiar la protección de tu diario').then((ok) => { if (ok) soul.set(() => ({ locked })); })} /></div>}
      <button type="button" className="settings-row settings-row--action" disabled={!vault.notes.length} onClick={() => void guarded(vault, () => { shareFile('vitasoul-diario.txt', exportNotes(vault.notes, (kind) => KINDS[kind])).catch(() => say('No pudimos exportar.')); })}>Exportar mi diario</button>
      <button type="button" className="settings-row settings-row--link is-danger" onClick={() => void guarded(vault, () => setAsking(true))}><span className="settings-label">Borrar todo VITASOUL</span></button>
    </div><p className="so-muted">Nada de esto entra a las copias de seguridad ni a tu cuenta: si borras la app o cambias de teléfono, se pierde. Exporta tu diario para conservarlo.</p></section>
    {isFaith(vault.path) && <section><h2>Fuentes</h2><p className="so-muted"><span translate="no" lang="es">{TRADITIONS[vault.path].sources}</span> Las reflexiones y guías son de VITASOUL y no representan a ninguna comunidad religiosa.</p></section>}
    {isChurch(vault.path) && <section><h2>Fuentes</h2><p className="so-muted">Biblia Reina-Valera 1909, traducción protestante de dominio público, tomada de eBible.org. Una traducción católica está en preparación. Las reflexiones y guías son de VITASOUL y no representan a ninguna iglesia.</p></section>}
    <IonAlert isOpen={asking} onDidDismiss={() => setAsking(false)} header="¿Borrar todo VITASOUL?" message="Se borran tu diario, tu ánimo, tus mezclas y tu camino de este dispositivo. No se puede recuperar." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Borrar todo', role: 'destructive', handler: () => { soul.erase().catch(() => say('No pudimos borrarlo.')); } }]} />
    {toast}
  </>}</Shell>;
}
