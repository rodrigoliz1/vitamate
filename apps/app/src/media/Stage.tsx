import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { IonIcon } from '@ionic/react';
import { arrowUp } from 'ionicons/icons';
import { t, type Placement, type StoryResult, type StorySticker } from '@vitamate/domain';
import type { Size } from './geometry';

/** Lienzo 9:16 más grande que cabe. No cambia de tamaño mientras se escribe. */
export function useStage(holder: RefObject<HTMLElement | null>, frozen = false): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const still = useRef(frozen);
  still.current = frozen;
  useLayoutEffect(() => {
    const element = holder.current;
    if (!element) return undefined;
    const measure = () => {
      if (still.current) return;
      const width = Math.min(element.clientWidth, element.clientHeight * 9 / 16);
      setSize({ width, height: width * 16 / 9 });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [holder, frozen]);
  return size;
}

export const placed = ({ x, y, scale, rotation }: Placement): CSSProperties => ({ left: `${x * 100}%`, top: `${y * 100}%`, transform: `translate(-50%, -50%) rotate(${rotation}deg) scale(${scale})` });

/** Elemento interactivo de una historia. Sin `onAnswer` sólo se muestra, como en el editor. */
export function StickerView({ sticker, result, author, onAnswer, onMention, onPost, onStory, onTyping }: { sticker: StorySticker; result?: StoryResult; author?: boolean; onAnswer?(answer: { choice?: number; body?: string }): void; onMention?(): void; onPost?(x: number): void; onStory?(x: number): void; onTyping?(typing: boolean): void }) {
  const [text, setText] = useState('');
  // Quien quitó su mención deja el hueco: las respuestas se guardan por lugar.
  if (sticker.type === 'mention' && sticker.gone) return null;
  if (sticker.type === 'mention') return <button type="button" className="sticker-mention" tabIndex={onMention ? 0 : -1} translate="no" onClick={onMention}>{`@${sticker.username}`}</button>;
  // La publicación ya está dibujada en la imagen; aquí sólo se puede tocar.
  if (sticker.type === 'post') return onPost ? <button type="button" className="sticker-post" aria-label="Ver publicación" style={{ width: `${sticker.width / 10.8}cqw`, height: `${sticker.height / 10.8}cqw` }} onClick={(event) => onPost(event.clientX)} /> : null;
  if (sticker.type === 'story') return onStory ? <button type="button" className="sticker-post" aria-label={sticker.username ? t`Ver la historia de @${sticker.username}` : 'Ver la historia'} style={{ width: `${sticker.width / 10.8}cqw`, height: `${sticker.height / 10.8}cqw` }} onClick={(event) => onStory(event.clientX)} /> : null;
  if (sticker.type === 'poll') {
    const counts = result?.counts;
    const total = counts?.reduce((sum, value) => sum + value, 0) ?? 0;
    const top = Math.max(1, ...counts ?? []);
    return <div className="sticker-card">{sticker.question && <strong translate="no">{sticker.question}</strong>}<div className="sticker-options">{sticker.options.map((option, index) => {
      const share = counts && total ? Math.round(counts[index] / total * 100) : 0;
      return <button type="button" key={index} tabIndex={onAnswer ? 0 : -1} aria-pressed={result?.choice === index} className={`${counts ? 'is-counted' : ''}${counts && counts[index] === top ? ' is-top' : ''}${result?.choice === index ? ' is-mine' : ''}`} style={{ '--share': share / 100 } as CSSProperties} onClick={onAnswer && (() => onAnswer({ choice: index }))}><span translate="no">{option}</span>{counts && <b>{share}%</b>}</button>;
    })}</div>{author && <small>{total === 1 ? '1 voto' : t`${total} votos`}</small>}</div>;
  }
  return <div className="sticker-card is-question"><strong translate="no">{sticker.question}</strong>{result?.answered ? <p>Respuesta enviada</p> : onAnswer ? <form onSubmit={(event) => { event.preventDefault(); if (text.trim()) { onAnswer({ body: text.trim() }); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); } }}><input value={text} maxLength={200} aria-label="Tu respuesta" placeholder="Escribe algo…" enterKeyHint="send" onFocus={() => onTyping?.(true)} onBlur={() => onTyping?.(false)} onChange={(event) => setText(event.target.value)} />{text.trim() && <button type="submit" aria-label="Enviar" onPointerDown={(event) => event.preventDefault()}><IonIcon icon={arrowUp} /></button>}</form> : <p>{author ? 'Las respuestas aparecen en quién la vio' : 'Escribe algo…'}</p>}</div>;
}

export function StageFrame({ size, className = '', background, children, frameRef }: { size: Size; className?: string; background?: [string, string]; children: ReactNode; frameRef?: RefObject<HTMLDivElement> }) {
  return <div ref={frameRef} className={`stage ${className}`} style={{ width: size.width, height: size.height, visibility: size.width ? undefined : 'hidden', ...(background ? { background: `linear-gradient(${background[0]}, ${background[1]})` } : {}) }}>{children}</div>;
}
