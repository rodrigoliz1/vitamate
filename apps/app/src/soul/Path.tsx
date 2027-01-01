import { useState } from 'react';
import { IonIcon } from '@ionic/react';
import { chevronForward, flower, moon } from 'ionicons/icons';
import { Link, Redirect } from 'react-router-dom';
import { localDateKey, t } from '@vitamate/domain';
import { BIBLE, CATHOLIC_PRAYERS, EVANGELICAL_TEXTS, MYSTERIES, mysteriesFor, PASSAGES, season, SEASONS, upcomingFeasts, type MysterySet, type SoulVault } from '@vitamate/domain/soul';
import { useBack } from '../services/useBack';
import { workoutHaptics } from '../services/workoutActivity';
import { Daily } from './Home';
import { longDay, Night, Shell, type SoulProps } from './shell';

export function PathPage({ userId }: SoulProps) {
  return <Shell title="Mi camino" userId={userId}>{(vault) => vault.path === 'secular' ? <Redirect to="/vitasoul/ajustes" /> : <Path vault={vault} church={vault.path} />}</Shell>;
}
function Path({ vault, church }: { vault: SoulVault; church: 'catolico' | 'cristiano' }) {
  const today = localDateKey();
  const now = SEASONS[season(today)];
  const catholic = church === 'catolico';
  const set = MYSTERIES[mysteriesFor(new Date().getDay())];
  return <>
    <section className="so-season" style={{ '--season': now.color } as React.CSSProperties}><small>Tiempo litúrgico</small><h2 translate="no" lang="es">{now.name}</h2><p translate="no" lang="es">{now.about}</p></section>
    <Daily vault={vault} today={today} />
    {catholic && <Link to="/vitasoul/rosario" className="so-row"><i><IonIcon icon={flower} /></i><span><strong>Santo Rosario</strong><small translate="no">{set.name}</small></span><IonIcon icon={chevronForward} /></Link>}
    <Link to="/vitasoul/noche" className="so-row"><i><IonIcon icon={moon} /></i><span><strong>{catholic ? 'Examen del día' : 'Oración de la noche'}</strong><small>Con tu cierre del día</small></span><IonIcon icon={chevronForward} /></Link>
    <section><h2>Próximas fechas</h2><ul className="so-dates">{upcomingFeasts(today, church).map((feast) => <li key={feast.day + feast.name}><strong translate="no" lang="es">{feast.name}</strong><small>{longDay(feast.day)}</small></li>)}</ul><p className="so-muted">{catholic ? 'Calendario de la Iglesia en México. Tu diócesis o parroquia puede variar.' : 'Cada iglesia celebra de forma distinta: aquí van las fechas más compartidas.'}</p></section>
    <section><h2>Oraciones</h2>{catholic ? CATHOLIC_PRAYERS.map((prayer) => <details key={prayer.id} className="so-prayer"><summary translate="no">{prayer.title}</summary><p translate="no" lang="es">{prayer.text}</p><small>{prayer.source}</small></details>)
      : EVANGELICAL_TEXTS.map((ref) => <details key={ref} className="so-prayer"><summary translate="no">{BIBLE[ref]![0]}</summary><p translate="no" lang="es">{BIBLE[ref]![1]}</p><small translate="no">Reina-Valera 1909</small></details>)}</section>
    <section><h2>Pasajes</h2>{PASSAGES.map(([ref]) => <details key={ref} className="so-prayer"><summary translate="no">{BIBLE[ref]![0]}</summary><p translate="no" lang="es">{BIBLE[ref]![1]}</p></details>)}</section>
    <p className="so-muted">{catholic ? 'Los pasajes son de la Reina-Valera 1909, una traducción protestante de dominio público. Una traducción católica está en preparación.' : 'Los pasajes son de la Reina-Valera 1909, de dominio público.'} VITASOUL acompaña tu oración; no sustituye a tu comunidad ni a tu guía espiritual.</p>
  </>;
}

const prayer = (id: string) => CATHOLIC_PRAYERS.find((item) => item.id === id)!;
interface Bead { title: string; text: string; mystery?: number; intro?: string; count?: string }
function beads(set: MysterySet): Bead[] {
  const say = (id: string, extra: Partial<Bead> = {}): Bead => ({ title: prayer(id).title, text: prayer(id).text, ...extra });
  const aves = (many: number, extra: Partial<Bead>) => Array.from({ length: many }, (_, index) => say('ave', { ...extra, count: `${index + 1}/${many}` }));
  return [say('senal'), say('credo'), say('padre'), ...aves(3, {}), say('gloria'),
    ...MYSTERIES[set].list.flatMap(({ name, ref }, index) => [
      { title: name, text: ref ? BIBLE[ref]![1] : 'La Escritura no narra este misterio: la Iglesia lo enseña como parte de su fe.', intro: ref ? BIBLE[ref]![0] : '', mystery: index },
      say('padre', { mystery: index }), ...aves(10, { mystery: index }), say('gloria', { mystery: index }),
    ]), say('salve'), say('senal')];
}

export function RosaryPage({ userId }: SoulProps) {
  return <Night label="Santo Rosario" back="/vitasoul/camino" userId={userId}>{(vault) => vault.path === 'catolico' ? <Rosary /> : <Redirect to="/vitasoul" />}</Night>;
}
function Rosary() {
  const [set, setSet] = useState<MysterySet>(() => mysteriesFor(new Date().getDay()));
  const [at, setAt] = useState(-1);
  const goBack = useBack();
  const list = beads(set);
  const bead = list[at];
  const go = (next: number) => { setAt(next); if (next >= list.length) workoutHaptics.done(); else workoutHaptics.tap(); };
  if (at < 0) return <><div className="so-center"><h2 translate="no">{MYSTERIES[set].name}</h2><ol className="so-examen" translate="no" lang="es">{MYSTERIES[set].list.map((item) => <li key={item.name}><strong>{item.name}</strong></li>)}</ol><div className="so-times" role="radiogroup" aria-label="Misterios">{(Object.keys(MYSTERIES) as MysterySet[]).map((id) => <button type="button" key={id} role="radio" aria-checked={set === id} translate="no" onClick={() => setSet(id)}>{MYSTERIES[id].name.replace('Misterios ', '')}</button>)}</div></div><footer><button type="button" className="so-go" onClick={() => go(0)}>Empezar</button></footer></>;
  if (!bead) return <><div className="so-center"><h2>Rosario completo</h2><p>Quédate en silencio el tiempo que necesites.</p></div><footer><button type="button" className="so-go" onClick={() => goBack('/vitasoul/camino')}>Terminar</button></footer></>;
  return <><div className="so-center so-bead"><small translate="no">{bead.mystery === undefined ? MYSTERIES[set].name : `${bead.mystery + 1}. ${MYSTERIES[set].list[bead.mystery]!.name}`}</small><h2 translate="no">{bead.title}{bead.count && <em>{bead.count}</em>}</h2>{bead.intro && <cite translate="no">{bead.intro} · Reina-Valera 1909</cite>}<p translate="no" lang="es" aria-live="polite">{bead.text}</p></div>
    <span className="so-progress" role="progressbar" aria-label={t`Avance del rosario`} aria-valuenow={at + 1} aria-valuemin={0} aria-valuemax={list.length}><b style={{ width: `${((at + 1) / list.length) * 100}%` }} /></span>
    <footer><button type="button" className="so-go" onClick={() => go(at + 1)}>Siguiente</button><button type="button" className="so-plain" onClick={() => setAt(at - 1)}>Anterior</button></footer></>;
}
