import { keepLocal } from '../services/keep';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { addOutline, checkmark, closeOutline, exitOutline, flame, flagOutline, lockClosedOutline, peopleOutline, sparkles, trophy, trophyOutline } from 'ionicons/icons';
import { CHALLENGE_METRICS, challengeStanding, CHEERS, daysLeft, rankWeek, t, translate, uiLocale, weeklyRatio, type ChallengeMetric, type SocialChallenge, type SocialCheer, type SocialFriend, type SocialPerson } from '@vitamate/domain';
import { Confetti } from '../components/Celebration';
import { Medal } from '../components/Medal';
import { socialApi } from '../services/social';
import { workoutHaptics } from '../services/workoutActivity';
import type { SocialState } from '../state/useSocial';
import { ago } from './PostCard';
import { CHEER_ART, ChallengeForm, CheerGrid, errorText, Sheet } from './Sheets';
import { Avatar, Bar, CountUp, Ring, SheetFrame, toneOf, Verified } from './ui';

type Open = { type: 'challenge'; friendId?: string } | { type: 'cheer'; person: SocialFriend } | { type: 'leave'; challenge: SocialChallenge } | null;

export function Retos({ social, onOpen, onAdd, onMessage }: { social: SocialState; onOpen(id: string): void; onAdd(): void; onMessage(text: string): void }) {
  const [sheet, setSheet] = useState<Open>(null);
  const [busy, setBusy] = useState('');
  const { overview } = social;
  const me = overview?.me;
  if (!overview || !me) return null;
  const act = async (key: string, action: () => Promise<unknown>, done?: string) => {
    if (busy) return;
    setBusy(key);
    try { await social.run(action); if (done) { workoutHaptics.done(); onMessage(done); } } catch (reason) { onMessage(errorText(reason)); } finally { setBusy(''); }
  };
  const close = () => setSheet(null);
  const unread = overview.cheers.filter(({ read }) => !read);
  const invited = overview.challenges.filter(({ status }) => status === 'invited');
  const joined = overview.challenges.filter(({ status }) => status === 'joined');
  const people = rankWeek<SocialFriend>([me, ...overview.friends]);
  const shared = people.filter(({ sessions }) => sessions !== undefined);
  const podium = shared.slice(0, 3);
  const rest = people.filter((person) => !podium.includes(person));

  return <>
    {unread.length > 0 && <section className="cheer-stack"><header className="section-head"><h2>Te mandaron ánimos</h2><button type="button" disabled={Boolean(busy)} onClick={() => void act('cheers', socialApi.readCheers)}><IonIcon icon={checkmark} />Vistos</button></header>
      {unread.map((cheer, index) => <CheerCard key={cheer.id} cheer={cheer} index={index} onReply={() => { const person = overview.friends.find(({ id }) => id === cheer.from.id); if (person) setSheet({ type: 'cheer', person }); }} />)}</section>}

    {invited.length > 0 && <section><h2>Te invitaron a un reto</h2>{invited.map((challenge) => <article className="challenge-card is-invite" key={challenge.id}>
      <div className="invite-faces">{challenge.members.slice(0, 5).map((member, index) => <span key={member.id} style={{ '--i': index } as CSSProperties}><Avatar person={member} size={48} /></span>)}</div>
      <ChallengeHead challenge={challenge} />
      <p>{challenge.creator && <>{t`${challenge.creator.name} te invita.`} </>}{CHALLENGE_METRICS[challenge.metric].hint} Quienes participen verán tu avance en este reto.</p>
      <footer><button type="button" className="pill-button" disabled={Boolean(busy)} onClick={() => void act(challenge.id, () => socialApi.leaveChallenge(challenge.id))}>Ahora no</button><button type="button" className="pill-button is-primary" disabled={Boolean(busy)} onClick={() => void act(challenge.id, () => socialApi.joinChallenge(challenge.id, challenge.creator?.id), 'Ya estás dentro. ¡Con todo!')}>{busy === challenge.id ? <IonSpinner /> : 'Entrar al reto'}</button></footer>
    </article>)}</section>}

    <section><header className="section-head"><h2>Esta semana</h2></header>
      {overview.friends.length ? <div className="week-board">
        {podium.length > 1 && <div className={`podium of-${podium.length}`}>{podium.map((person, index) => <PodiumSpot key={person.id} person={person} place={1 + shared.filter((other) => weeklyRatio(other) > weeklyRatio(person)).length} order={index} own={person.id === me.id} onOpen={() => person.id === me.id ? onOpen(me.id) : setSheet({ type: 'cheer', person })} />)}</div>}
        {(podium.length > 1 ? rest : people).map((person) => <WeekRow key={person.id} person={person} own={person.id === me.id} onOpen={() => person.id === me.id ? onOpen(me.id) : setSheet({ type: 'cheer', person })} />)}
        <p className="social-note">El orden mide qué tanto cumple cada quien su propio plan, no quién entrena más.</p></div>
        : <button type="button" className="empty-goal" onClick={onAdd}><span className="social-empty-icon"><IonIcon icon={peopleOutline} /></span><span><strong>Agrega a tu primera amistad</strong><small>Escribe su username o comparte el tuyo.</small></span></button>}
    </section>

    <section><header className="section-head"><h2>Retos</h2>{overview.friends.length > 0 && <button type="button" onClick={() => setSheet({ type: 'challenge' })}><IonIcon icon={addOutline} />Nuevo</button>}</header>
      {joined.map((challenge) => <ChallengeCard key={challenge.id} challenge={challenge} myId={me.id} onLeave={() => setSheet({ type: 'leave', challenge })} />)}
      {!joined.length && <button type="button" className="empty-goal" onClick={() => overview.friends.length ? setSheet({ type: 'challenge' }) : onAdd()}><span className="social-empty-icon"><IonIcon icon={trophyOutline} /></span><span><strong>Pónganse una meta juntos</strong><small>{overview.friends.length ? 'Sumen entrenamientos en equipo o compitan una semana.' : 'Primero agrega a alguien para retarle.'}</small></span></button>}
    </section>

    <Sheet open={sheet?.type === 'challenge'} onClose={close}>{sheet?.type === 'challenge' && <ChallengeForm friends={overview.friends} initialFriend={sheet.friendId} onClose={close} onSave={async (challenge) => { await social.run(() => socialApi.createChallenge(challenge)); workoutHaptics.done(); onMessage('Reto creado. Les llegó la invitación.'); close(); }} />}</Sheet>
    <Sheet open={sheet?.type === 'cheer'} onClose={() => setSheet((current) => current?.type === 'cheer' ? null : current)}>{sheet?.type === 'cheer' && <SheetFrame title={t`Ánimo para ${sheet.person.name}`} onClose={close}>
      <div className="request-person"><Ring ratio={weeklyRatio(sheet.person)} size={96} stroke={6}><Avatar person={sheet.person} size={78} /></Ring>{sheet.person.sessions !== undefined && <small>{t`${sheet.person.sessions} de ${sheet.person.weeklyTarget} entrenamientos`}</small>}</div>
      <CheerGrid person={sheet.person} onSent={(text) => { onMessage(text); window.setTimeout(close, 650); }} />
      <footer className="social-sheet-links"><button type="button" onClick={() => { const { id } = sheet.person; close(); onOpen(id); }}>Ver perfil</button><button type="button" onClick={() => { const { id } = sheet.person; close(); window.setTimeout(() => setSheet({ type: 'challenge', friendId: id }), 350); }}>Proponer un reto</button></footer></SheetFrame>}</Sheet>
    <Sheet open={sheet?.type === 'leave'} onClose={close}>{sheet?.type === 'leave' && <SheetFrame title={sheet.challenge.finished ? '¿Quitar este reto?' : '¿Salir del reto?'} onClose={close}><p>{sheet.challenge.finished ? 'Dejarás de ver el resultado. Los demás lo conservan.' : 'Tu avance dejará de contar y no podrás volver a entrar.'}</p><IonButton expand="block" color="danger" onClick={() => { const { id } = sheet.challenge; close(); void act(id, () => socialApi.leaveChallenge(id)); }}>{sheet.challenge.finished ? 'Quitar' : 'Salir del reto'}</IonButton></SheetFrame>}</Sheet>
  </>;
}

function CheerCard({ cheer, index, onReply }: { cheer: SocialCheer; index: number; onReply(): void }) {
  const art = CHEER_ART[cheer.kind];
  return <button type="button" className="cheer-card" style={{ '--tone': art.tone, '--i': index } as CSSProperties} onClick={onReply}><span className="cheer-card-icon"><IonIcon icon={art.icon} /></span><span><strong>{CHEERS[cheer.kind]}</strong><small><span translate="no">{cheer.from.name}</span> · {ago(cheer.createdAt)}</small></span><em>Responder</em></button>;
}

function PodiumSpot({ person, place, order, own, onOpen }: { person: SocialFriend; place: number; order: number; own: boolean; onOpen(): void }) {
  const ratio = weeklyRatio(person);
  return <button type="button" className={`podium-spot is-${order + 1}${own ? ' is-own' : ''}`} style={{ '--i': order } as CSSProperties} onClick={onOpen} aria-label={own ? 'Tu semana' : t`Abrir a ${person.name}`}>
    <Ring ratio={ratio} size={order === 0 ? 86 : 70} stroke={6}><Avatar person={person} size={order === 0 ? 68 : 54} />{person.activeToday && <i className="today-dot"><IonIcon icon={checkmark} aria-label="Hoy" /></i>}</Ring>
    {own ? <strong>Tú</strong> : <strong translate="no">{person.name}<Verified person={person} /></strong>}
    <small>{person.sessions}/{person.weeklyTarget}{person.streak ? <span className="podium-streak"><IonIcon icon={flame} />{person.streak}</span> : null}</small>
    <span className="podium-step"><b>{place}</b></span>
  </button>;
}

function WeekRow({ person, own, onOpen }: { person: SocialFriend; own: boolean; onOpen(): void }) {
  const shared = person.sessions !== undefined;
  return <button type="button" className={`week-row${own ? ' is-own' : ''}`} onClick={onOpen} aria-label={own ? 'Tu semana' : t`Abrir a ${person.name}`}><Avatar person={person} />
    <span>{own ? <strong>Tú</strong> : <strong translate="no">{person.name}<Verified person={person} /></strong>}{shared ? <small>{t`${person.sessions} de ${person.weeklyTarget} entrenamientos`}{person.streak ? <> · <IonIcon icon={flame} />{person.streak}</> : null}</small> : <small><IonIcon icon={lockClosedOutline} />Semana privada</small>}{shared && <Bar ratio={weeklyRatio(person)} />}</span>
    {!own && <IonIcon className="social-cheer-icon" icon={sparkles} />}</button>;
}

const scoreText = (metric: ChallengeMetric, score: number) => metric === 'plan' ? `${score}%` : `${score.toLocaleString(uiLocale())} ${translate(CHALLENGE_METRICS[metric].unit)}`;

function ChallengeHead({ challenge, onLeave }: { challenge: SocialChallenge; onLeave?(): void }) {
  const left = daysLeft(challenge.endsOn);
  const length = Math.max(1, daysLeft(challenge.endsOn, challenge.startsOn));
  return <><header><div><strong>{CHALLENGE_METRICS[challenge.metric].label}</strong><small>{challenge.mode === 'together' ? 'En equipo' : 'Competencia'} · {challenge.finished ? 'Terminó' : left <= 1 ? 'Último día' : t`Quedan ${left} días`}</small></div>
    {onLeave && <button type="button" className="icon-button" aria-label={challenge.finished ? 'Quitar reto' : 'Salir del reto'} onClick={onLeave}><IonIcon icon={challenge.finished ? closeOutline : exitOutline} /></button>}</header>
    {!challenge.finished && <span className={`challenge-time${left <= 1 ? ' is-last' : ''}`} aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, (length - left + 1) / length)})` }} /></span>}</>;
}

const CELEBRATED_KEY = 'vitamate.challenges-celebrated.v1';
/** El festejo sale una vez por reto, cuando la tarjeta está a la vista. */
function useCelebrateOnce(id: string, earned: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!earned || !ref.current) return undefined;
    let known: string[] = [];
    try { known = JSON.parse(window.localStorage.getItem(CELEBRATED_KEY) ?? '[]') as string[]; } catch { /* Se escribe de nuevo. */ }
    if (known.includes(id)) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      keepLocal(CELEBRATED_KEY, JSON.stringify([...known, id].slice(-60)));
      setOn(true);
      workoutHaptics.done();
    }, { threshold: .6 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [id, earned]);
  return { ref, on };
}

function ChallengeCard({ challenge, myId, onLeave }: { challenge: SocialChallenge; myId: string; onLeave(): void }) {
  const { ranking, total, ratio, done, winners } = challengeStanding(challenge);
  const waiting = challenge.members.filter(({ status }) => status === 'invited');
  const top = Math.max(1, ranking[0]?.score ?? 0);
  const won = winners.some(({ id }) => id === myId);
  const { ref, on } = useCelebrateOnce(challenge.id, done || won);
  const goal = challenge.metric === 'plan' ? '100%' : scoreText(challenge.metric, challenge.target ?? 0);
  const names = (people: SocialPerson[]) => new Intl.ListFormat(uiLocale(), { type: 'conjunction' }).format(people.map(({ id, name }) => id === myId ? translate('Tú') : name));
  const sum = Math.max(1, ranking.reduce((value, { score }) => value + (score ?? 0), 0));
  const together = challenge.mode === 'together';
  return <article ref={ref} className={`challenge-card${done ? ' is-done' : ''}${together ? '' : ' is-versus'}`}>
    {on && <Confetti burst={challenge.id} />}
    <ChallengeHead challenge={challenge} onLeave={onLeave} />
    {together ? <div className="team-goal">
      <TeamRing ratio={ratio} parts={ranking.map((member) => ({ id: member.id, share: (member.score ?? 0) / sum }))}><strong><CountUp value={total} suffix={challenge.metric === 'plan' ? '%' : ''} /></strong><small>{t`de ${goal}`}</small></TeamRing>
      <ul>{ranking.map((member) => <li key={member.id}><i className={`tone-${toneOf(member.id)}`} /><Avatar person={member} size={30} />{member.id === myId ? <strong>Tú</strong> : <strong translate="no">{member.name}<Verified person={member} /></strong>}<small>{challenge.metric === 'plan' ? `${member.score ?? 0}%` : (member.score ?? 0).toLocaleString(uiLocale())}</small></li>)}</ul></div>
      : <div className="race">{ranking.map((member, index) => <Lane key={member.id} ratio={(member.score ?? 0) / (challenge.metric === 'plan' ? 100 : top)} index={index} leader={member.place === 1 && (member.score ?? 0) > 0}>
        <Avatar person={member} size={36} /><span>{member.id === myId ? <strong>Tú</strong> : <strong translate="no">{member.name}<Verified person={member} /></strong>}<small>{scoreText(challenge.metric, member.score ?? 0)}</small></span></Lane>)}</div>}
    {done && <p className="challenge-result"><IonIcon icon={trophy} />Meta cumplida entre todos</p>}
    {!done && challenge.finished && together && <p className="challenge-result">{t`Llegaron al ${Math.round(ratio * 100)}% de la meta.`}</p>}
    {challenge.finished && !together && <div className="challenge-winner">{winners.length > 0 && <Medal icon="goal" tier={4} size={64} />}<strong>{winners.length === 0 ? 'Terminó sin registros' : winners.length === 1 ? won ? 'Ganaste este reto' : t`Ganó ${winners[0].name}` : t`Empate: ${names(winners)}`}</strong></div>}
    {waiting.length > 0 && !challenge.finished && <small className="challenge-waiting">{t`Falta que acepte: ${names(waiting)}`}</small>}
  </article>;
}

function Lane({ ratio, index, leader, children }: { ratio: number; index: number; leader: boolean; children: React.ReactNode }) {
  const [at, setAt] = useState(0);
  useEffect(() => { const timer = window.setTimeout(() => setAt(Math.min(1, Math.max(0, ratio))), 80 + index * 90); return () => window.clearTimeout(timer); }, [ratio, index]);
  const [face, label] = children as [React.ReactNode, React.ReactNode];
  return <div className={`lane${leader ? ' is-leader' : ''}`}><div className="lane-label">{label}</div><div className="lane-track"><i className="lane-fill" style={{ transform: `scaleX(${at})` }} /><div className="lane-runner" style={{ transform: `translateX(${at * 100}%)` }}>{face}</div><IonIcon className="lane-flag" icon={flagOutline} /></div></div>;
}

/** Un solo anillo donde se ve cuánto puso cada quien. */
function TeamRing({ ratio, parts, children }: { ratio: number; parts: Array<{ id: string; share: number }>; children: React.ReactNode }) {
  const [shown, setShown] = useState(0);
  useEffect(() => { const frame = requestAnimationFrame(() => setShown(ratio)); return () => cancelAnimationFrame(frame); }, [ratio]);
  const size = 132; const stroke = 13; const radius = (size - stroke) / 2; const length = 2 * Math.PI * radius;
  let before = 0;
  return <span className="ring team-ring" style={{ width: size, height: size }}><svg width={size} height={size} aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} />
    {parts.filter(({ share }) => share > 0).map(({ id, share }) => { const start = before; before += share; return <circle key={id} className={`team-part tone-${toneOf(id)}`} cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} style={{ strokeDasharray: `${Math.max(0, share * shown * length - 2)} ${length}`, strokeDashoffset: -start * shown * length }} />; })}</svg><span>{children}</span></span>;
}
