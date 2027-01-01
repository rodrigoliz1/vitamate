/** Frases que se pueden tocar palabra por palabra: suenan, dicen qué significan y, si son verbos, cómo se conjugan. */
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IonIcon, IonModal } from '@ionic/react';
import { volumeHigh } from 'ionicons/icons';
import { uiLanguage } from '@vitamate/domain';
import { courseLangs, lingoMeaning, lingoTokens, lingoVerbsIn, lingoPieces, lingoSound, loadLingoGlossary, type LingoCourseId, type LingoGlossary, type LingoMeaning } from '@vitamate/domain/lingo';
import { SheetFrame } from '../social/ui';
import { say } from './audio';

export function useGlossary(course: LingoCourseId): LingoGlossary | null {
  const [glossary, setGlossary] = useState<LingoGlossary | null>(null);
  const { to } = courseLangs(course);
  useEffect(() => { let on = true; loadLingoGlossary(to).then((next) => { if (on) setGlossary(next); }).catch(() => undefined); return () => { on = false; }; }, [to]);
  return glossary?.lang === to ? glossary : null;
}

export function Conjugation({ meaning, course, onClose }: { meaning: LingoMeaning; course: LingoCourseId; onClose(): void }) {
  const ui = uiLanguage(), { to } = courseLangs(course), verb = meaning.verb!;
  return <IonModal isOpen onDidDismiss={onClose}><SheetFrame title={verb.verb} onClose={onClose}><div className="lg lg-tenses" translate="no">
    {verb.tenses.map((tense) => <section key={tense.es}><h3>{tense[ui]}</h3><table lang={to}><tbody>{tense.rows.map(([person, form]) => <tr key={`${person}${form}`}><th scope="row">{person}</th><td>{form}</td><td><button type="button" aria-label="Escuchar" onClick={() => say(form, to)}><IonIcon icon={volumeHigh} /></button></td></tr>)}</tbody></table></section>)}
  </div></SheetFrame></IonModal>;
}

/** Los verbos de la frase a la vista: un toque abre su conjugación. */
export function VerbChips({ text, tokens, course, glossary }: { text: string; tokens?: string[]; course: LingoCourseId; glossary: LingoGlossary | null }) {
  const [verb, setVerb] = useState<LingoMeaning | null>(null);
  const verbs = glossary && text ? lingoVerbsIn(course, glossary, tokens ?? lingoTokens(text), uiLanguage()) : [];
  if (!verbs.length) return null;
  return <div className="lg-verbs"><small>Conjugar</small>{verbs.map((item) => <button type="button" key={item.verb!.verb} translate="no" lang={courseLangs(course).to} onClick={() => setVerb(item)}>{item.verb!.verb}</button>)}
    {verb && <Conjugation meaning={verb} course={course} onClose={() => setVerb(null)} />}</div>;
}

/** `hits` pinta las palabras que ya se oyeron bien. Con `closed` no se revela el significado. */
export function Words({ text, tokens, course, glossary, hits, closed = false }: { text: string; tokens?: string[]; course: LingoCourseId; glossary: LingoGlossary | null; hits?: boolean[]; closed?: boolean }) {
  const { to } = courseLangs(course);
  const [open, setOpen] = useState(-1);
  const [verb, setVerb] = useState<LingoMeaning | null>(null);
  const box = useRef<HTMLSpanElement>(null), card = useRef<HTMLSpanElement>(null);
  const pieces = lingoPieces(text, tokens);
  const word = open >= 0 ? pieces.find((piece) => piece.word === open)?.text ?? '' : '', reader = uiLanguage();
  const sound = word && lingoSound(to, word, reader);
  // Toda la frase sólo cuando hay más de una palabra.
  const whole = word && pieces.filter((piece) => piece.word >= 0).length > 1 ? lingoSound(to, text, reader) ?? pieces.filter((piece) => piece.word >= 0).map((piece) => lingoSound(to, piece.text, reader) ?? piece.text).join(' ') : '';
  const found = open >= 0 && !closed && glossary ? lingoMeaning(course, glossary, word, reader) : [];
  // El globo queda debajo de su palabra, sin salirse por los lados.
  useLayoutEffect(() => {
    const word = box.current?.querySelector<HTMLElement>(`[data-word="${open}"]`), bubble = card.current;
    if (!word || !bubble || !box.current) return;
    const middle = word.offsetLeft + word.offsetWidth / 2, limit = box.current.offsetWidth - bubble.offsetWidth;
    const left = Math.max(0, Math.min(limit, middle - bubble.offsetWidth / 2));
    bubble.style.left = `${left}px`; bubble.style.top = `${word.offsetTop + word.offsetHeight + 8}px`; bubble.style.setProperty('--tip', `${Math.max(14, Math.min(bubble.offsetWidth - 14, middle - left))}px`);
  }, [open, found.length]);
  useEffect(() => {
    if (open < 0) return undefined;
    const close = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(-1); };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [open]);
  useEffect(() => setOpen(-1), [text, closed]);
  return <span className="lg-words-line" ref={box} translate="no" lang={to}>
    {pieces.map((piece, index) => piece.word < 0 ? <Fragment key={index}>{piece.text}</Fragment>
      : <button type="button" key={index} data-word={piece.word} className={hits?.[piece.word] ? 'is-heard' : ''} aria-expanded={open === piece.word} onClick={() => { say(piece.text, to); setOpen(open === piece.word ? -1 : piece.word); }}>{piece.text}</button>)}
    {open >= 0 && (sound || found.length > 0) && <span className="lg-mean" ref={card} role="status">
      {sound && <span className="lg-sounds"><small translate="yes">Suena así</small><em>{sound}</em></span>}
      {found.map((item) => <span key={item.word}>{found.length > 1 && <small>{item.word}</small>}<strong>{item.meaning}</strong>
        {item.verb && <button type="button" onClick={() => setVerb(item)}><span translate="yes">Conjugar</span></button>}
      </span>)}
      {whole && <span className="lg-whole"><small translate="yes">Toda la frase</small><em>{whole}</em><button type="button" aria-label="Escuchar toda la frase" onClick={() => say(text, to)}><IonIcon icon={volumeHigh} /></button></span>}
    </span>}
    {verb && <Conjugation meaning={verb} course={course} onClose={() => setVerb(null)} />}
  </span>;
}
