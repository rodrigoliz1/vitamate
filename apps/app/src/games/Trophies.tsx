import type { GameTrophy } from '@vitamate/domain';

const FIGURES: Record<string, string> = {
  first: 'M24 12v24M18 18l6-6', ten: 'M14 34V20M24 34V12M34 34V25', fifty: 'M13 17l5 14h12l5-14-7 6-4-10-4 10z', all: 'M15 15h7v7h-7zM26 15h7v7h-7zM15 26h7v7h-7zM26 26h7v7h-7z', row: 'M26 11L16 26h7l-2 11 11-16h-7z', hard: 'M12 35l9-17 5 8 3-5 7 14z', friends: 'M18 22a4 4 0 1 0 0-.1M30 22a4 4 0 1 0 0-.1M11 34c1-6 13-6 14 0M25 32c2-4 11-4 12 2',
  points: 'M24 11l4 8 9 1-6.5 6 2 9-8.500-4.500L15.500 35l2-9L11 20l9-1z', daily7: 'M13 16h22v19H13zM13 22h22M19 12v6M29 12v6', chess: 'M18 35h12M20 31c0-6-2-7-2-11 0-5 3-8 6-8s6 3 6 8c0 4-2 5-2 11z', checkers: 'M24 14a10 10 0 1 0 .1 0M24 19a5 5 0 1 0 .1 0', stars: 'M24 10l4 8h9l-5 7 5 7h-9l-4 7-4-7h-9l5-7-5-7h9z', line: 'M13 24a3 3 0 1 0 .1 0M20.500 24a3 3 0 1 0 .1 0M28 24a3 3 0 1 0 .1 0M35.500 24a3 3 0 1 0 .1 0M12 16h24M12 34h24', domino: 'M16 11h16v26H16zM16 24h16M24 17.500v.1M20.500 28v.1M27.500 33v.1', cards: 'M15 15l12-3 6 21-12 3zM24 20l2 8', blackjack: 'M14 14l13-3 5 20-13 3zM21 19l5 8M33 16l4 1-5 19-9-2', poker: 'M24 11c4 6 12 9 12 15 0 6-8 7-11 2 0 4 1 6 4 8H19c3-2 4-4 4-8-3 5-11 4-11-2 0-6 8-9 12-15z', sudoku: 'M13 13h22v22H13zM20.300 13v22M27.600 13v22M13 20.300h22M13 27.600h22', crossword: 'M19 11h10v26H19zM11 19h26v10H11z',
};
/** Medalla de juego: el borde dice si es de bronce, plata u oro; sin ganar se ve apagada, con su avance. */
export function GameMedal({ trophy, size = 72 }: { trophy: GameTrophy; size?: number }) {
  const won = trophy.have >= trophy.need;
  const around = 2 * Math.PI * 21.5;
  return <svg className={`game-medal is-${trophy.tone}${won ? ' is-won' : ''}`} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true"><circle className="medal-back" cx="24" cy="24" r="21.5" /><circle className="medal-edge" cx="24" cy="24" r="21.5" strokeDasharray={around} strokeDashoffset={around * (1 - trophy.have / trophy.need)} /><path d={FIGURES[trophy.id] ?? FIGURES.points} /></svg>;
}
