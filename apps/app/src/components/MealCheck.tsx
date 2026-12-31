import { IonIcon } from '@ionic/react';
import { restaurantOutline } from 'ionicons/icons';
import { Link } from 'react-router-dom';
import { t, uiLocale, type MealQuestion } from '@vitamate/domain';

/** Pregunta por un día reciente sin comidas o con el registro a medias. Un toque la contesta. */
export function MealCheck({ question, onAnswer }: { question: MealQuestion; onAnswer(): void }) {
  const day = new Date(`${question.day}T12:00:00`).toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric' });
  const number = (value: number) => value.toLocaleString(uiLocale());
  const empty = question.kind === 'empty';
  return <section className="meal-check" aria-label="Comidas por registrar">
    <i><IonIcon icon={restaurantOutline} /></i>
    <div><strong>{empty ? t`¿Qué comiste el ${day}?` : t`¿Te faltó anotar algo del ${day}?`}</strong>
      <p>{empty ? 'No registraste comidas, así que dimos el día por cumplido. Si las recuerdas, anótalas y tu balance será real.' : question.calories !== null && question.target !== null ? t`Llevas ${number(question.calories)} de ${number(question.target)} kcal. Si comiste algo más, agrégalo.` : question.meals === 1 ? 'Sólo hay una comida. Si comiste algo más, agrégalo.' : t`Hay ${question.meals} comidas. Si comiste algo más, agrégalo.`}</p>
      <div><Link className="pill-button is-primary" to={`/nutricion?dia=${question.day}`}>{empty ? 'Registrar comidas' : 'Completar'}</Link><button type="button" className="pill-button" onClick={onAnswer}>{empty ? 'Cumplí ese día' : 'Está completo'}</button></div></div>
  </section>;
}
