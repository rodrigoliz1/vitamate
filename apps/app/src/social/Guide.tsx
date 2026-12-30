import { IonIcon } from '@ionic/react';
import { barbell, bed, book, cafe, checkmarkDone, flame, footsteps, heart, leaf, moon, nutrition, people, sunny, timer, trophy, water } from 'ionicons/icons';
import { uiLocale, type GuideCard, type GuideText } from '@vitamate/domain';
import { Isotype } from '../brand/Logo';

const ART: Record<string, string> = { barbell, bed, book, cafe, check: checkmarkDone, flame, footsteps, heart, leaf, moon, nutrition, people, sunny, timer, trophy, water };
export const guideText = (guide: GuideCard): GuideText => uiLocale() === 'en-US' && guide.en ? guide.en : guide;

/** Pieza de la cuenta VITAMATE. Se dibuja aquí, sin imágenes: siempre nítida y en el idioma de quien la ve. */
export function GuideArt({ guide, small, story }: { guide: GuideCard; small?: boolean; story?: boolean }) {
  const { eyebrow, title, points, note } = guideText(guide);
  if (small) return <div className={`post-achievement is-small guide-tone-${guide.tone}`}><span className="post-achievement-art"><IonIcon icon={ART[guide.art] ?? leaf} style={{ fontSize: 30 }} /></span><span><strong translate="no">{title}</strong><small translate="no">{eyebrow}</small></span></div>;
  return <div className={`guide guide-tone-${guide.tone}${story ? ' is-story' : ''}`} translate="no">
    <Isotype className="guide-mark" /><header><IonIcon icon={ART[guide.art] ?? leaf} /><span>{eyebrow}</span></header>
    <strong>{title}</strong>
    {points && points.length > 0 && <ol>{points.map((point) => <li key={point}>{point}</li>)}</ol>}
    {note && <p>{note}</p>}</div>;
}
