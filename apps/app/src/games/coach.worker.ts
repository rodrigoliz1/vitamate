import { gradeChess, reviewChess, studyChess, type ChessMove, type ChessState } from '@vitamate/domain';

export type CoachJob = { id: number; kind: 'study'; state: ChessState; ms: number } | { id: number; kind: 'grade'; state: ChessState; next: ChessState; move: ChessMove; ms: number } | { id: number; kind: 'review'; log: string[]; ms: number };
/** El maestro piensa aparte, para que el tablero no se detenga. */
self.onmessage = ({ data }: MessageEvent<CoachJob>) => {
  if (data.kind === 'study') self.postMessage({ id: data.id, result: studyChess(data.state, data.ms) });
  else if (data.kind === 'grade') self.postMessage({ id: data.id, result: gradeChess(data.state, data.move, studyChess(data.state, data.ms), studyChess(data.next, data.ms)) });
  else { for (const graded of reviewChess(data.log, data.ms)) self.postMessage({ id: data.id, graded }); self.postMessage({ id: data.id, done: true }); }
};
