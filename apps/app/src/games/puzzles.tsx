import { useEffect, useMemo, useRef, useState } from 'react';
import { IonIcon } from '@ionic/react';
import { arrowUndoOutline, backspaceOutline, bulbOutline, chevronBack, chevronForward, createOutline, eyeOutline } from 'ionicons/icons';
import { cellsOf, makeCrossword, makeSudoku, sees, t, type GameSolo, type Skill } from '@vitamate/domain';
import { sound } from './sound';

/** Lo avanzado en un pasatiempo, para seguir después donde se quedó. */
export interface PuzzleSave { cells: string[]; notes?: number[][]; hints: number; given?: number[] }
interface PuzzleProps { solo: GameSolo; saved: PuzzleSave | null; onSave(save: PuzzleSave): void; onSolved(answer: string, hints: number): void; locked: boolean }

export function SudokuBoard({ solo, saved, onSave, onSolved, locked }: PuzzleProps) {
  const puzzle = useMemo(() => makeSudoku(solo.seed, solo.level as Skill), [solo.seed, solo.level]);
  const [cells, setCells] = useState<string[]>(() => saved?.cells ?? [...puzzle.given]);
  const [notes, setNotes] = useState<number[][]>(() => saved?.notes ?? Array.from({ length: 81 }, () => []));
  const [hints, setHints] = useState(saved?.hints ?? 0);
  const [helped, setHelped] = useState<number[]>(saved?.given ?? []);
  const [picked, setPicked] = useState(() => Math.max(0, puzzle.given.indexOf('0')));
  const [writing, setWriting] = useState(false);
  const [check, setCheck] = useState(true);
  const past = useRef<Array<{ cells: string[]; notes: number[][] }>>([]);
  const fixed = (cell: number) => puzzle.given[cell] !== '0' || helped.includes(cell);
  const commit = (next: string[], nextNotes: number[][], nextHints = hints, nextHelped = helped) => {
    past.current.push({ cells, notes });
    setCells(next); setNotes(nextNotes); setHints(nextHints); setHelped(nextHelped);
    onSave({ cells: next, notes: nextNotes, hints: nextHints, given: nextHelped });
    if (next.join('') === puzzle.answer) onSolved(puzzle.answer, nextHints);
  };
  const put = (digit: number) => {
    if (locked || fixed(picked)) return;
    if (writing && cells[picked] === '0') { sound('tick'); commit(cells, notes.map((list, cell) => cell === picked ? list.includes(digit) ? list.filter((item) => item !== digit) : [...list, digit] : list)); return; }
    const value = cells[picked] === String(digit) ? '0' : String(digit);
    sound(value !== '0' && check && value !== puzzle.answer[picked] ? 'bad' : 'place');
    // Al poner un número, se borra de las notas de su fila, su columna y su cuadro.
    commit(cells.map((old, cell) => cell === picked ? value : old), notes.map((list, cell) => cell === picked ? [] : value !== '0' && sees(cell, picked) ? list.filter((item) => item !== digit) : list));
  };
  const erase = () => { if (!locked && !fixed(picked) && (cells[picked] !== '0' || notes[picked].length)) { sound('tick'); commit(cells.map((old, cell) => cell === picked ? '0' : old), notes.map((list, cell) => cell === picked ? [] : list)); } };
  const undo = () => { const last = past.current.pop(); if (!last) return; const keep = last.cells.map((value, cell) => helped.includes(cell) ? puzzle.answer[cell] : value); setCells(keep); setNotes(last.notes); onSave({ cells: keep, notes: last.notes, hints, given: helped }); };
  const hint = () => { if (locked) return; const cell = cells[picked] !== puzzle.answer[picked] ? picked : cells.findIndex((value, index) => value !== puzzle.answer[index]); if (cell < 0) return; sound('turn'); setPicked(cell); commit(cells.map((old, index) => index === cell ? puzzle.answer[cell] : old), notes.map((list, index) => index === cell ? [] : list), hints + 1, [...helped, cell]); };
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('input, textarea')) return;
    const move = ({ ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[event.key];
    if (move) { event.preventDefault(); setPicked((now) => (now + move + 81) % 81); } else if (/^[1-9]$/.test(event.key)) put(Number(event.key)); else if (event.key === 'Backspace' || event.key === 'Delete') erase(); else if (event.key === 'n') setWriting((now) => !now);
  };
  useEffect(() => { const listen = (event: KeyboardEvent) => keys.current(event); window.addEventListener('keydown', listen); return () => window.removeEventListener('keydown', listen); }, []);
  const digit = cells[picked];
  const left = (value: number) => 9 - cells.filter((cell) => cell === String(value)).length;
  return <div className="puzzle"><div className="sudoku-grid" role="grid" aria-label="Sudoku">{cells.map((value, cell) => { const wrong = check && value !== '0' && value !== puzzle.answer[cell]; return <button key={cell} type="button" role="gridcell" aria-selected={cell === picked}
      aria-label={t`Fila ${Math.floor(cell / 9) + 1}, columna ${cell % 9 + 1}: ${value === '0' ? 'vacía' : value}`} className={`${fixed(cell) ? 'is-given' : ''}${cell === picked ? ' is-picked' : sees(cell, picked) ? ' is-near' : ''}${value !== '0' && value === digit ? ' is-same' : ''}${wrong ? ' is-wrong' : ''}${helped.includes(cell) ? ' is-hint' : ''}`} onClick={() => setPicked(cell)}>
      {value !== '0' ? <b key={value}>{value}</b> : notes[cell].length ? <span>{Array.from({ length: 9 }, (_, index) => <i key={index}>{notes[cell].includes(index + 1) ? index + 1 : ''}</i>)}</span> : null}</button>; })}</div>
    <div className="puzzle-tools"><button type="button" onClick={undo}><IonIcon icon={arrowUndoOutline} />Deshacer</button><button type="button" onClick={erase}><IonIcon icon={backspaceOutline} />Borrar</button><button type="button" aria-pressed={writing} onClick={() => setWriting(!writing)}><IonIcon icon={createOutline} />Notas</button><button type="button" aria-pressed={check} onClick={() => setCheck(!check)}><IonIcon icon={eyeOutline} />Errores</button><button type="button" onClick={hint}><IonIcon icon={bulbOutline} />{hints ? t`Pista (${hints})` : 'Pista'}</button></div>
    <div className={`sudoku-pad${writing ? ' is-notes' : ''}`}>{Array.from({ length: 9 }, (_, index) => { const rest = left(index + 1); return <button key={index} type="button" disabled={locked || rest <= 0} onClick={() => put(index + 1)}><b>{index + 1}</b><small aria-label={t`Faltan ${Math.max(0, rest)}`}>{Math.max(0, rest)}</small></button>; })}</div></div>;
}

const ROWS = ['QWERTYUIOP', 'ASDFGHJKLÑ', 'ZXCVBNM'];
export function CrosswordBoard({ solo, saved, onSave, onSolved, locked }: PuzzleProps) {
  const puzzle = useMemo(() => makeCrossword(solo.seed, solo.level as Skill, solo.language), [solo.seed, solo.level, solo.language]);
  const { width, height, entries } = puzzle;
  const [cells, setCells] = useState<string[]>(() => saved?.cells ?? [...puzzle.cells].map((letter) => letter === '.' ? '.' : ''));
  const [hints, setHints] = useState(saved?.hints ?? 0);
  const [helped, setHelped] = useState<number[]>(saved?.given ?? []);
  const [word, setWord] = useState(0);
  const [picked, setPicked] = useState(() => cellsOf(entries[0], width)[0]);
  const [wrong, setWrong] = useState<number[]>([]);
  const grid = useRef<HTMLDivElement>(null);
  const covers = useMemo(() => entries.map((entry) => cellsOf(entry, width)), [entries, width]);
  const line = covers[word];
  const done = (index: number) => covers[index].every((cell) => cells[cell] === puzzle.cells[cell]);
  const full = (index: number) => covers[index].every((cell) => cells[cell]);
  const go = (index: number) => { const next = (index + entries.length) % entries.length; setWord(next); setPicked(covers[next].find((cell) => !cells[cell]) ?? covers[next][0]); };
  const commit = (next: string[], nextHints = hints, nextHelped = helped) => { setCells(next); setHints(nextHints); setHelped(nextHelped); setWrong([]); onSave({ cells: next, hints: nextHints, given: nextHelped }); if (next.join('') === puzzle.cells) onSolved(puzzle.cells, nextHints); else if (next.every(Boolean)) { sound('bad'); setWrong(next.flatMap((letter, cell) => letter !== puzzle.cells[cell] ? [cell] : [])); } };
  const touch = (cell: number) => {
    const here = covers.flatMap((list, index) => list.includes(cell) ? [index] : []);
    // Tocar otra vez la misma casilla cambia entre horizontal y vertical.
    setWord(cell === picked && here.length > 1 ? here.find((index) => index !== word)! : here.includes(word) ? word : here[0]);
    setPicked(cell);
  };
  const type = (letter: string) => {
    if (locked) return;
    const next = cells.slice();
    if (!helped.includes(picked)) next[picked] = letter;
    const at = line.indexOf(picked);
    const finished = line.every((cell) => next[cell] === puzzle.cells[cell]) && !done(word);
    sound(finished ? 'turn' : 'tick');
    commit(next);
    if (at < line.length - 1) setPicked(line[at + 1]);
    else if (finished) { const rest = entries.findIndex((_, index) => index > word && !covers[index].every((cell) => next[cell])); if (rest >= 0) { setWord(rest); setPicked(covers[rest].find((cell) => !next[cell])!); } }
  };
  const erase = () => {
    if (locked) return;
    const at = line.indexOf(picked);
    const cell = cells[picked] && !helped.includes(picked) ? picked : at > 0 ? line[at - 1] : picked;
    setPicked(cell);
    if (!helped.includes(cell)) commit(cells.map((old, index) => index === cell ? '' : old));
  };
  const hint = () => { if (locked) return; const cell = cells[picked] !== puzzle.cells[picked] ? picked : line.find((item) => cells[item] !== puzzle.cells[item]) ?? cells.findIndex((letter, index) => letter !== puzzle.cells[index]); if (cell === undefined || cell < 0) return; sound('turn'); setPicked(cell); if (!line.includes(cell)) setWord(covers.findIndex((list) => list.includes(cell))); commit(cells.map((old, index) => index === cell ? puzzle.cells[cell] : old), hints + 1, [...helped, cell]); };
  const review = () => { const bad = cells.flatMap((letter, cell) => letter && letter !== puzzle.cells[cell] ? [cell] : []); setWrong(bad); sound(bad.length ? 'bad' : 'turn'); };
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('input, textarea')) return;
    const move = ({ ArrowUp: -width, ArrowDown: width, ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[event.key];
    const letter = event.key.toUpperCase();
    if (move) { event.preventDefault(); const next = picked + move; if (next >= 0 && next < cells.length && cells[next] !== '.') touch(next); } else if (/^[A-ZÑ]$/.test(letter)) type(letter); else if (event.key === 'Backspace') { event.preventDefault(); erase(); } else if (event.key === 'Tab' && (event.target as HTMLElement).closest('.crossword-grid')) { event.preventDefault(); go(word + (event.shiftKey ? -1 : 1)); }
  };
  useEffect(() => { const listen = (event: KeyboardEvent) => keys.current(event); window.addEventListener('keydown', listen); return () => window.removeEventListener('keydown', listen); }, []);
  const entry = entries[word];
  const heads = new Map(entries.map(({ row, column, number }) => [row * width + column, number]));
  return <div className="puzzle is-crossword"><div ref={grid} className="crossword-grid" role="grid" aria-label="Crucigrama" style={{ gridTemplateColumns: `repeat(${width}, 1fr)`, aspectRatio: `${width} / ${height}`, '--side': Math.max(width, height) } as React.CSSProperties}>{cells.map((letter, cell) => letter === '.' ? <i key={cell} aria-hidden="true" /> : <button key={cell} type="button" role="gridcell" aria-selected={cell === picked} translate="no" aria-label={t`Casilla ${cell + 1}: ${letter || 'vacía'}`}
      className={`${cell === picked ? 'is-picked' : line.includes(cell) ? 'is-word' : ''}${wrong.includes(cell) ? ' is-wrong' : ''}${helped.includes(cell) ? ' is-hint' : ''}`} onClick={() => touch(cell)}>{heads.has(cell) && <small>{heads.get(cell)}</small>}{letter && <b key={letter}>{letter}</b>}</button>)}</div>
    <div className="clue-bar"><button type="button" aria-label="Pista anterior" onClick={() => go(word - 1)}><IonIcon icon={chevronBack} /></button><p aria-live="polite"><small>{t`${entry.number} ${entry.across ? 'horizontal' : 'vertical'} · ${entry.word.length} letras`}</small><strong translate="no">{entry.clue}</strong></p><button type="button" aria-label="Pista siguiente" onClick={() => go(word + 1)}><IonIcon icon={chevronForward} /></button></div>
    <div className="letter-pad" translate="no">{ROWS.map((row, index) => <div key={row}>{index === 2 && <button type="button" className="is-wide" aria-label={hints ? t`Dar una letra. Llevas ${hints}` : 'Dar una letra'} onClick={hint}><IonIcon icon={bulbOutline} /></button>}{[...row].filter((letter) => letter !== 'Ñ' || solo.language === 'es').map((letter) => <button key={letter} type="button" disabled={locked} onClick={() => type(letter)}>{letter}</button>)}{index === 2 && <button type="button" className="is-wide" aria-label="Borrar" onClick={erase}><IonIcon icon={backspaceOutline} /></button>}</div>)}</div>
    <div className="puzzle-tools"><button type="button" onClick={review}><IonIcon icon={eyeOutline} />Revisar</button><button type="button" onClick={hint}><IonIcon icon={bulbOutline} />{hints ? t`Dar letra (${hints})` : 'Dar letra'}</button></div>
    <details className="clue-list"><summary>Todas las pistas</summary>{[true, false].map((across) => <section key={String(across)}><h3>{across ? 'Horizontales' : 'Verticales'}</h3>{entries.map((item, index) => item.across === across ? <button key={index} type="button" className={`${index === word ? 'is-on' : ''}${full(index) ? ' is-full' : ''}`} onClick={() => { go(index); grid.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }}><b>{item.number}</b><span translate="no">{item.clue}</span></button> : null)}</section>)}</details></div>;
}
