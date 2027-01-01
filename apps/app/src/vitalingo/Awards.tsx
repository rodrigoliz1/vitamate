import { IonIcon } from '@ionic/react';
import { shareOutline } from 'ionicons/icons';
import { t, uiLanguage, uiLocale } from '@vitamate/domain';
import { lingoAchievements, type LingoAward, type LingoProgress } from '@vitamate/domain/lingo';
import type { CelebrationItem } from '../components/Celebration';
import { Medal } from '../components/Medal';
import { shareCard } from '../services/share';

const side = () => uiLanguage() === 'en' ? 1 : 0;
export const awardName = (award: LingoAward) => award[uiLanguage()];
const goalText = (award: LingoAward, goal: number) => `${goal.toLocaleString(uiLocale())} ${award.unit[side()]}`;
/** La medalla recién ganada, lista para festejarse y compartirse. */
export const awardItem = (award: LingoAward): CelebrationItem => {
  const art = { icon: award.id, tier: award.level };
  const value = awardName(award), title = goalText(award, award.steps[award.level - 1]!);
  return { id: `lingo-${award.id}-${award.level}`, eyebrow: 'Medalla de VitaLingo', title: value, detail: title, art, share: { art, value, title: `${title} · VitaLingo` } };
};

/** Todas las medallas: cada una sube de metal conforme se avanza. */
export function AwardGrid({ progress }: { progress: LingoProgress }) {
  const awards = lingoAchievements(progress);
  const won = awards.reduce((sum, award) => sum + award.level, 0), all = awards.reduce((sum, award) => sum + award.steps.length, 0);
  // La que está más cerca de caer se enseña primero: es la que dan ganas de ir a buscar.
  const near = awards.filter((award) => award.level < award.steps.length).sort((a, b) => b.value / b.goal - a.value / a.goal)[0];
  return <section><h2>Medallas</h2><p className="lg-muted">{t`${won} de ${all} conseguidas`}</p>
    {near && <div className="lg-near"><Medal icon={near.id} tier={near.level + 1} size={64} /><p><small>La más cerca</small><strong translate="no">{awardName(near)}</strong><i className="lg-bar"><b style={{ width: `${near.value / near.goal * 100}%` }} /></i><small translate="no">{near.value.toLocaleString(uiLocale())} / {goalText(near, near.goal)}</small></p></div>}
    <ul className="lg-medals">{awards.map((award) => <li key={award.id} className={award.level ? 'is-won' : ''}>{award.level ? <button type="button" className="lg-medal-share" aria-label={t`Compartir ${awardName(award)}`} onClick={() => void shareCard(awardItem(award).share).catch(() => undefined)}><Medal icon={award.id} tier={award.level} size={78} /><IonIcon icon={shareOutline} /></button> : <Medal icon={award.id} tier={award.level} size={78} />}<strong translate="no">{awardName(award)}</strong>
      <small translate="no">{award.level === award.steps.length ? goalText(award, award.goal) : `${award.value.toLocaleString(uiLocale())} / ${goalText(award, award.goal)}`}</small>
      <span className="lg-steps" role="img" aria-label={t`Nivel ${award.level} de ${award.steps.length}`}>{award.steps.map((step, index) => <i key={step} className={index < award.level ? 'is-on' : ''} />)}</span></li>)}</ul></section>;
}
