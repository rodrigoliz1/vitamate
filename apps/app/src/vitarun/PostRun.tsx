import type { RunCard } from '@vitamate/domain';
import { drawBox, RUN_SPORTS, unpackLine } from '@vitamate/domain/run';
import { beats, clock, useFormat } from './format';
import './post.css';

/** La actividad dentro de una publicación, un aviso de club o la vista previa. */
export function PostRun({ card, small }: { card: RunCard; small?: boolean }) {
  const f = useFormat(), width = small ? 64 : 320, height = small ? 64 : 170, lines = drawBox(card.lines.map(unpackLine), width, height, small ? 6 : 14);
  return <div className={`post-achievement post-run${small ? ' is-small' : ''}`}>{lines.length > 0 && <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">{lines.map((line, index) => <polyline key={index} points={line.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} />)}</svg>}
    <span><strong>{card.title}</strong><small>{RUN_SPORTS[card.sport].name}{card.record ? ` · ★ ${card.record}` : ''}</small>{small ? <small>{f.far(card.meters)} · {clock(card.seconds)}</small> : <span className="post-run-numbers"><b>{f.far(card.meters)}</b><b>{clock(card.seconds)}</b>{card.pace ? <b>{f.rate(card.sport, card.pace)}</b> : null}{card.up ? <b>{f.climb(card.up)} ↑</b> : null}{card.hr ? <b>{beats(card.hr)}</b> : null}</span>}</span></div>;
}
