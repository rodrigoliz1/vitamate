import { errorText } from '../../services/errorText';
import { keepLocal } from '../../services/keep';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { IonIcon, IonModal, IonSpinner, useIonRouter, useIonViewWillEnter } from '@ionic/react';
import { addOutline, checkmarkCircle, chevronForward, closeCircle, copyOutline, enterOutline, peopleOutline, personAddOutline, playSharp } from 'ionicons/icons';
import { CITY_MODES, CITY_TOKENS, SKILL_NAMES, TOKEN_NAMES, seatTokens, t, uiLanguage, type CityRounds, type CityStats, type CityToken, type GameMatch, type Skill, type SocialPerson } from '@vitamate/domain';
import { gamesApi, type RoomChange } from '../../services/games';
import { useRemote, waiting } from '../../social/data';
import { Avatar, Segments, SheetFrame } from '../../social/ui';
import { Face, type Player } from '../Face';
import { openSolo } from '../Play';
import { readSolo } from '../store';
import { COLORS, cash, media } from './board';
import { keepToken, myToken } from './token';
import './lobby.css';

type Mode = CityRounds;
const MODES: Array<{ goal: Mode; time: string; text: string }> = [{ goal: 12, time: '15 a 25 minutos', text: '12 rondas. Gana el mayor patrimonio.' }, { goal: 24, time: '35 a 50 minutos', text: '24 rondas, para construir de verdad.' }, { goal: 100, time: '45 a 90 minutos', text: 'Se juega hasta que quede una sola persona en pie.' }, { goal: 1000, time: 'Sin tiempo fijo', text: 'Sin rondas. Termina con la primera bancarrota y puedes deber hasta $500.' }];
/** Express, Classic, Completo o Sin límite, con sus reglas a la vista desde el principio. */
function ModePick({ value, disabled, onChange }: { value: Mode; disabled?: boolean; onChange(goal: Mode): void }) {
  return <div className="city-modes" role="radiogroup" aria-label="Modo de juego">{MODES.map(({ goal, time, text }) => <button key={goal} type="button" role="radio" aria-checked={value === goal} disabled={disabled && value !== goal} onClick={() => { if (!disabled) onChange(goal); }}><strong>{CITY_MODES[goal]}</strong><span>{text}</span><small>{time}</small></button>)}</div>;
}
function TokenPick({ value, taken = [], onChange }: { value: CityToken; taken?: string[]; onChange(token: CityToken): void }) {
  return <div className="city-tokens" role="radiogroup" aria-label="Tu ficha">{CITY_TOKENS.map((token) => <button key={token} type="button" role="radio" aria-checked={value === token} disabled={taken.includes(token)} aria-label={TOKEN_NAMES[token]} style={{ '--own': COLORS[token] } as CSSProperties} onClick={() => onChange(token)}><img src={media(`token-${token}`)} alt="" /><small>{TOKEN_NAMES[token]}</small></button>)}</div>;
}
const LEVELS = ([1, 2, 3] as const).map((value) => ({ value: String(value), label: SKILL_NAMES[value] }));
function FriendRows({ friends, chosen, full, onToggle }: { friends: SocialPerson[]; chosen: string[]; full: boolean; onToggle(id: string): void }) {
  return friends.length ? <div className="invite-list">{friends.map((friend) => <button type="button" key={friend.id} aria-pressed={chosen.includes(friend.id)} disabled={full && !chosen.includes(friend.id)} onClick={() => onToggle(friend.id)}><Avatar person={friend} size={44} /><span><strong translate="no">{friend.name}</strong><small translate="no">@{friend.username}</small></span><i /></button>)}</div> : <p className="game-note">Todavía no tienes amistades aquí. Comparte el código de la sala para que entren.</p>;
}
/** Bots de la sala, cada uno con su dificultad. */
function BotRows({ value, room, onChange }: { value: Skill[]; room: number; onChange(bots: Skill[]): void }) {
  return <div className="city-bots">{value.map((level, index) => <div key={index}><span>{t`Bot ${index + 1}`}</span><Segments<string> label={t`Dificultad del bot ${index + 1}`} value={String(level)} options={LEVELS} onChange={(next) => onChange(value.map((item, at) => at === index ? Number(next) as Skill : item))} /><button type="button" className="icon-button" aria-label={t`Quitar el bot ${index + 1}`} onClick={() => onChange(value.filter((_, at) => at !== index))}><IonIcon icon={closeCircle} aria-hidden="true" /></button></div>)}
    {value.length < room && <button type="button" className="city-add" onClick={() => onChange([...value, 2])}><IonIcon icon={addOutline} aria-hidden="true" />Agregar un bot</button>}</div>;
}

export function CreateRoom({ friends, chosen, look, goal: first, onClose, onMade }: { friends: SocialPerson[]; chosen?: string; look: CityToken; goal: Mode; onClose(): void; onMade(id: string): void }) {
  const [goal, setGoal] = useState<Mode>(first);
  const [people, setPeople] = useState<string[]>(chosen ? [chosen] : []);
  const [bots, setBots] = useState<Skill[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [id] = useState(() => crypto.randomUUID());
  const make = () => { setBusy(true); setError(''); void gamesApi.room({ id, goal, people, bots, look }).then((match) => onMade(match.id), (reason: Error) => setError(errorText(reason))).finally(() => setBusy(false)); };
  return <SheetFrame title="Crear sala" onClose={onClose}><ModePick value={goal} onChange={setGoal} />
    <h3>Invita a tus amistades</h3><FriendRows friends={friends} chosen={people} full={people.length + bots.length >= 3} onToggle={(person) => setPeople((now) => now.includes(person) ? now.filter((item) => item !== person) : [...now, person])} />
    <h3>Bots</h3><BotRows value={bots} room={3 - people.length} onChange={setBots} />
    <p className="game-note">También puedes compartir el código cuando la sala esté abierta. Caben cuatro.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className="pill-button is-primary is-wide" disabled={busy} onClick={make}>{busy ? <IonSpinner /> : 'Crear sala'}</button></SheetFrame>;
}
function JoinRoom({ onClose, onJoined }: { onClose(): void; onJoined(id: string): void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <SheetFrame title="Entrar con código" onClose={onClose}><form className="city-join" onSubmit={(event) => { event.preventDefault(); setBusy(true); setError(''); void gamesApi.join(code).then((match) => onJoined(match.id), (reason: Error) => setError(errorText(reason))).finally(() => setBusy(false)); }}>
    <label htmlFor="city-code">Código de seis letras y números</label><input id="city-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6))} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="ABC234" />
    {error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="pill-button is-primary is-wide" disabled={busy || code.length !== 6}>{busy ? <IonSpinner /> : 'Entrar'}</button></form></SheetFrame>;
}

function Numbers({ stats }: { stats: CityStats }) {
  const rows: Array<[string, string | number]> = [['Jugadas', stats.played], ['Ganadas', stats.won], ['Terminadas', stats.completed], ['Rendiciones', stats.surrendered], ['Ganadas en Express', stats.express], ['Ganadas en Classic', stats.classic], ['Ganadas en Completo y Sin límite', Math.max(0, stats.won - stats.express - stats.classic)], ['Ciudades adquiridas', stats.bought], ['Mayor patrimonio', cash(stats.worth)], ['Tratos cerrados', stats.trades], ['Botines', stats.pots]];
  return <section className="play-card"><h2>Tus números</h2><dl className="city-numbers">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {stats.recent.length > 0 && <><h3>Últimas partidas</h3><ul className="city-recent">{stats.recent.map((item) => <li key={item.at}><span><strong>{item.outcome === 'win' ? 'Ganaste' : item.surrendered ? 'Te rendiste' : item.outcome === 'draw' ? 'Empate' : 'No ganaste'}</strong><small>{CITY_MODES[item.rounds as Mode] ?? ''} · {t`${item.seats} lugares`} · {new Date(item.at).toLocaleDateString(uiLanguage() === 'en' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short' })}</small></span><b>{cash(item.worth)}</b></li>)}</ul></>}</section>;
}

/** El menú de VITACITY: modo, ficha, bots, salas y números. */
export function CityMenu({ user, friends, matches, say }: { user: string; friends: SocialPerson[]; matches: ReactNode; say(text: string): void }) {
  const router = useIonRouter();
  const [goal, setGoal] = useState<Mode>(() => { const kept = Number(localStorage.getItem('vitamate.city.mode')); return (kept in CITY_MODES ? kept : 12) as Mode; });
  const [look, setLook] = useState(myToken);
  const [rivals, setRivals] = useState(3);
  const [level, setLevel] = useState<Skill>(() => { const kept = Number(localStorage.getItem('vitamate.games.level.city')); return kept === 1 || kept === 3 ? kept : 2; });
  const [open, setOpen] = useState(() => readSolo(user, 'city'));
  const [sheet, setSheet] = useState<'create' | 'join' | null>(null);
  const [busy, setBusy] = useState(false);
  const stats = useRemote<CityStats>('city-stats', user ? gamesApi.cityStats : waiting);
  useIonViewWillEnter(() => { setOpen(readSolo(user, 'city')); if (user) void stats.refresh(); });
  useEffect(() => { setOpen(readSolo(user, 'city')); }, [user]);
  const mode = (next: Mode) => { setGoal(next); keepLocal('vitamate.city.mode', String(next)); };
  const go = (id: string) => { setSheet(null); router.push(`/juegos/partida/${id}`); };
  const start = async () => { setBusy(true); try { keepLocal('vitamate.games.level.city', String(level)); await openSolo(user, { game: 'city', level, seats: rivals + 1, goal, daily: null, language: uiLanguage() }, 0); router.push('/juegos/city/jugar'); } catch (error) { say(errorText(error, 'No se pudo empezar.')); } finally { setBusy(false); } };
  return <>
    {open && <button type="button" className="resume-row" onClick={() => router.push('/juegos/city/jugar')}><IonIcon icon={playSharp} aria-hidden="true" /><span><strong>Sigue tu partida</strong><small>{CITY_MODES[open.solo.goal as Mode] ?? 'Express'} · {SKILL_NAMES[open.solo.level]}</small></span><IonIcon icon={chevronForward} aria-hidden="true" /></button>}
    {matches}
    <section className="play-card"><h2>Tu ficha</h2><TokenPick value={look} onChange={(token) => { setLook(token); keepToken(token); }} /></section>
    <section className="play-card"><h2>Modo</h2><ModePick value={goal} onChange={mode} /></section>
    <section className="play-card"><h2>Contra bots</h2><h3>Rivales</h3><Segments<string> label="Rivales" value={String(rivals)} onChange={(value) => setRivals(Number(value))} options={[1, 2, 3].map((value) => ({ value: String(value), label: String(value) }))} /><h3>Dificultad</h3><Segments<string> label="Dificultad" value={String(level)} onChange={(value) => setLevel(Number(value) as Skill)} options={LEVELS} /><button type="button" className="pill-button is-primary is-wide" disabled={busy} onClick={() => void start()}>{busy ? <IonSpinner /> : open ? 'Empezar de nuevo' : 'Jugar'}</button></section>
    <section className="play-card"><h2>Con amistades</h2><p>De dos a cuatro lugares, con personas, bots o los dos. Se juega en vivo.</p><div className="city-doors"><button type="button" className="pill-button is-primary" onClick={() => setSheet('create')}><IonIcon icon={peopleOutline} aria-hidden="true" />Crear sala</button><button type="button" className="pill-button" onClick={() => setSheet('join')}><IonIcon icon={enterOutline} aria-hidden="true" />Tengo un código</button></div></section>
    {stats.data && stats.data.played > 0 && <Numbers stats={stats.data} />}
    <IonModal isOpen={sheet === 'create'} onDidDismiss={() => setSheet(null)}>{sheet === 'create' && <CreateRoom friends={friends} look={look} goal={goal} onClose={() => setSheet(null)} onMade={go} />}</IonModal>
    <IonModal isOpen={sheet === 'join'} onDidDismiss={() => setSheet(null)}>{sheet === 'join' && <JoinRoom onClose={() => setSheet(null)} onJoined={go} />}</IonModal></>;
}

/** La sala de espera: quién está, con qué ficha y si ya está listo. */
export function CityRoom({ match, players, friends, busy, onChange, onStart, onAnswer, say }: { match: GameMatch; players: Player[]; friends: SocialPerson[]; busy: boolean; onChange(change: RoomChange): void; onStart(): void; onAnswer(accept: boolean): void; say(text: string): void }) {
  const [inviting, setInviting] = useState(false);
  const me = match.seats.find(({ seat }) => seat === match.mine);
  const seats = match.seats.filter(({ status }) => status !== 'left');
  const host = seats.find(({ person, seat }) => person && seat !== match.mine)?.person?.name ?? '';
  const tokens = seatTokens(seats.map(({ look }) => look));
  const bots = seats.flatMap(({ bot, person }) => bot && !person ? [bot] : []);
  const joined = seats.filter(({ status }) => status === 'joined');
  const pending = joined.filter(({ person, ready, seat }) => person && !ready && !(match.hosting && seat === match.mine));
  const mode = (match.goal in CITY_MODES ? match.goal : 12) as Mode;
  const look = tokens[seats.findIndex(({ seat }) => seat === match.mine)] ?? myToken();
  if (me?.status === 'invited') return <section className="match-lobby city-room"><h2>{t`${host} te invitó a VITACITY`}</h2><p>{MODES.find(({ goal }) => goal === mode)!.text}</p><div className="lobby-actions"><button type="button" className="pill-button" disabled={busy} onClick={() => onAnswer(false)}>Ahora no</button><button type="button" className="pill-button is-primary" disabled={busy} onClick={() => onAnswer(true)}>Entrar a la sala</button></div></section>;
  const share = async () => { const text = t`Juega VITACITY conmigo en VITAMATE. Código de la sala: ${match.code ?? ''}`; try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(match.code ?? ''); say('Código copiado.'); } } catch { /* Cerró la ventana de compartir. */ } };
  return <section className="match-lobby city-room">
    {match.code && <div className="city-code"><small>Código de la sala</small><strong translate="no">{match.code}</strong><div><button type="button" className="pill-button" onClick={() => void navigator.clipboard.writeText(match.code!).then(() => say('Código copiado.'), () => say('No pudimos copiarlo.'))}><IonIcon icon={copyOutline} aria-hidden="true" />Copiar</button><button type="button" className="pill-button" onClick={() => void share()}>Compartir</button></div></div>}
    <ul className="city-seats">{seats.map((seat, index) => { const player = players.find((item) => item.seat === seat.seat)!; const bot = Boolean(seat.bot && !seat.person); return <li key={seat.seat} style={{ '--own': COLORS[tokens[index]] } as CSSProperties}><Face player={player} size={44} /><span><strong translate="no">{seat.seat === match.mine ? 'Tú' : bot ? t`Bot ${bots.length > 1 ? seats.slice(0, index + 1).filter(({ person }) => !person).length : ''}`.trim() : player.name}</strong><small>{bot ? SKILL_NAMES[seat.bot!] : seat.status === 'invited' ? 'Invitación enviada' : seat.ready || (match.hosting && seat.seat === match.mine) || (!match.hosting && index === 0) ? 'Listo' : 'Preparándose'}</small></span><img src={media(`token-${tokens[index]}`)} alt={TOKEN_NAMES[tokens[index]]} />
      {match.hosting && seat.seat !== match.mine ? <button type="button" className="icon-button" disabled={busy} aria-label={t`Quitar a ${bot ? 'el bot' : player.name}`} onClick={() => { if (!bot) { onChange({ remove: seat.seat }); return; } const at = seats.slice(0, index).filter(({ person }) => !person).length; onChange({ bots: bots.filter((_, item) => item !== at) }); }}><IonIcon icon={closeCircle} aria-hidden="true" /></button> : seat.status === 'joined' && (bot || seat.ready) ? <IonIcon className="is-ready" icon={checkmarkCircle} aria-hidden="true" /> : <i />}</li>; })}
      {Array.from({ length: 4 - seats.length }, (_, index) => <li key={`free${index}`} className="is-free"><i className="city-hole" /><span><strong>Lugar libre</strong></span>{match.hosting && <div><button type="button" className="pill-button" disabled={busy} onClick={() => setInviting(true)}><IonIcon icon={personAddOutline} aria-hidden="true" />Invitar</button><button type="button" className="pill-button" disabled={busy} onClick={() => onChange({ bots: [...bots, 2] })}>Bot</button></div>}</li>)}</ul>
    {match.hosting && bots.length > 0 && <div className="city-part"><h3>Dificultad de los bots</h3>{bots.map((level, index) => <Segments<string> key={index} label={t`Dificultad del bot ${index + 1}`} value={String(level)} options={LEVELS} onChange={(next) => onChange({ bots: bots.map((item, at) => at === index ? Number(next) as Skill : item) })} />)}</div>}
    <div className="city-part"><h3>Tu ficha</h3><TokenPick value={look} taken={seats.flatMap(({ seat, look: other, person }) => person && seat !== match.mine && other ? [other] : [])} onChange={(token) => { keepToken(token); onChange({ look: token }); }} /></div>
    <div className="city-part"><h3>Modo</h3><ModePick value={mode} disabled={!match.hosting || busy} onChange={(goal) => { if (goal !== mode) onChange({ goal }); }} /></div>
    <div className="city-go">{match.hosting ? <><button type="button" className="pill-button is-primary is-wide" disabled={busy || joined.length < 2 || pending.length > 0} onClick={onStart}>Empezar</button><p>{joined.length < 2 ? 'Invita a alguien o agrega un bot para empezar.' : pending.length ? t`Falta que esté listo: ${pending.map(({ person }) => person?.name ?? '').join(', ')}` : seats.length > joined.length ? 'Si empiezas ahora, quien no haya entrado se queda fuera.' : 'Todo listo.'}</p></>
      : <><button type="button" className={`pill-button is-wide${me?.ready ? '' : ' is-primary'}`} disabled={busy} onClick={() => onChange({ ready: !me?.ready })}>{me?.ready ? 'Todavía no estoy listo' : 'Estoy listo'}</button><p>{me?.ready ? 'Empieza cuando lo decida quien abrió la sala.' : 'Elige tu ficha y avisa cuando estés listo.'}</p></>}</div>
    <IonModal isOpen={inviting} onDidDismiss={() => setInviting(false)}>{inviting && <SheetFrame title="Invitar a la sala" onClose={() => setInviting(false)}><FriendRows friends={friends.filter(({ id }) => !seats.some(({ person }) => person?.id === id))} chosen={[]} full={seats.length >= 4} onToggle={(id) => { setInviting(false); onChange({ invite: id }); }} /></SheetFrame>}</IonModal></section>;
}
