import { IonIcon, IonModal } from '@ionic/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { chatbubbleEllipsesOutline, chevronForward, closeOutline, heart, restaurantOutline, snowOutline, timeOutline, walletOutline } from 'ionicons/icons';
import { fromProfessional } from '@vitamate/domain/pro';
import { convertText, favoriteIdOf, ingredientLine, t, translate, type MealPlanOption } from '@vitamate/domain';
import { mealImageFor } from '../data/staticMedia';
import { useUnits } from '../state/units';

export const RECIPE_LEVEL = { none: 'muy fácil', basic: 'fácil', intermediate: 'media', advanced: 'avanzada' } as const;

export function MealPhoto({ option }: { option: MealPlanOption }) {
  // La foto del parecido engañaría: un favorito lleva su propio signo y el plan de un profesional, un ícono.
  const favorite = Boolean(favoriteIdOf(option));
  const url = favorite || fromProfessional(option.id) ? null : mealImageFor(option);
  const [broken, setBroken] = useState('');
  return url && broken !== url ? <img src={url} alt={translate(option.name)} loading="lazy" decoding="async" onError={() => setBroken(url)} /> : <IonIcon className={favorite ? 'is-favorite' : undefined} icon={favorite ? heart : restaurantOutline} />;
}

/** Ingredientes con sus medidas, sazonadores y pasos; lo mismo en Nutrición y en la semana. */
export function RecipeContent({ option }: { option: MealPlanOption }) {
  const units = useUnits();
  const lines = option.ingredients.flatMap((text, index) => {
    if (option.seasonings && text === option.seasonings) return [];
    const item = option.items?.length === option.ingredients.length ? option.items[index] : null;
    return [(item && ingredientLine(item, units)) || convertText(text, units)];
  });
  if (option.place) return <div className="recipe-content"><section><h3>{t`De ${option.place}`}</h3><p>{t`Sirve ${option.portion ?? '1 porción'}. Las demás comidas del día ya están ajustadas para que quepa.`}</p></section></div>;
  return <div className="recipe-content">
    <section><h3>Ingredientes para una persona</h3><ul>{lines.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}</ul>{option.seasonings && <p className="recipe-seasonings"><b>Para sazonar:</b> {translate(option.seasonings)}</p>}</section>
    {option.steps.length > 0 && <section><h3>Preparación</h3><ol>{option.steps.map((step, index) => <li key={`${index}-${step}`}>{convertText(step, units)}</li>)}</ol></section>}
    {Boolean(option.keepsDays && option.keepsDays > 1) && <p className="recipe-keeps"><IonIcon icon={snowOutline} /> <span>Se conserva {option.keepsDays} días en refrigeración, en un recipiente cerrado.</span></p>}
  </div>;
}

export function RecipeFacts({ option }: { option: MealPlanOption }) {
  if (option.place || !option.prepMinutes) return null;
  return <p className="recipe-facts"><span><IonIcon icon={timeOutline} /> {option.prepMinutes} min · {RECIPE_LEVEL[option.difficulty]}</span>{Boolean(option.costMxn) && <span><IonIcon icon={walletOutline} /> ≈ ${option.costMxn} por porción</span>}</p>;
}

export function RecipeSheet({ option, label, onClose }: { option: MealPlanOption | null; label: string; onClose(): void }) {
  return <IonModal isOpen={Boolean(option)} onDidDismiss={onClose} className="grocery-modal">{option && <div className="grocery-modal-shell recipe-sheet">
    <div className="recipe-photo"><MealPhoto option={option} /><button type="button" onClick={onClose} aria-label="Cerrar"><IonIcon icon={closeOutline} /></button></div>
    <small>{label}</small><h2>{option.name}</h2>
    <RecipeFacts option={option} />
    <dl className="recipe-macros"><div><dt>Energía</dt><dd>{option.calories} kcal</dd></div><div><dt>Proteína</dt><dd>{option.proteinG} g</dd></div><div><dt>Carbos</dt><dd>{option.carbohydratesG} g</dd></div><div><dt>Grasas</dt><dd>{option.fatG} g</dd></div></dl>
    <RecipeContent option={option} />
  </div>}</IonModal>;
}

/** Otras recetas seguras para esta comida, con la porción ya ajustada a la persona. */
export function SwapSheet({ current, options, coachLink, onAsk, onPick, onClose }: { /** Plan de un profesional: lo que no está autorizado se le pide. */ onAsk?(): void; current: MealPlanOption | null; options: MealPlanOption[]; coachLink: string; onPick(option: MealPlanOption): void; onClose(): void }) {
  const delta = (option: MealPlanOption) => (current?.costMxn && option.costMxn ? option.costMxn - current.costMxn : 0);
  return <IonModal isOpen={Boolean(current)} onDidDismiss={onClose} className="grocery-modal">{current && <div className="grocery-modal-shell">
    <header><div><h2>Cambiar comida</h2></div><button type="button" onClick={onClose} aria-label="Cerrar"><IonIcon icon={closeOutline} /></button></header>
    <p className="swap-intro">{onAsk ? options.length ? 'Estas son las alternativas que autorizó tu profesional.' : 'Esta comida no tiene alternativas autorizadas. Puedes pedir un cambio.' : <>Todas respetan tus alergias y tu tipo de alimentación, y cubren lo mismo que {translate(current.name)}.</>}</p>
    <div className="swap-list">{options.map((option) => { const extra = delta(option); return <button type="button" key={option.id} onClick={() => onPick(option)}>
      <span className="weekly-meal-image"><MealPhoto option={option} /></span>
      <span><strong>{option.name}</strong><small>{option.calories} kcal · {option.proteinG} g de proteína{option.prepMinutes > 0 && <> · {option.prepMinutes} min</>}</small>{extra !== 0 && <em className={extra < 0 ? 'is-cheaper' : ''}>{extra < 0 ? t`Cuesta $${-extra} menos` : t`Cuesta $${extra} más`}</em>}</span>
      <IonIcon icon={chevronForward} />
    </button>; })}</div>
    {onAsk ? <button type="button" className="grocery-chat-button" onClick={onAsk}><IonIcon icon={chatbubbleEllipsesOutline} /> Pedir un cambio</button> : <Link className="grocery-chat-button" to={coachLink} onClick={onClose}><IonIcon icon={chatbubbleEllipsesOutline} /> Pedir otra idea a VITACOACH</Link>}
  </div>}</IonModal>;
}
