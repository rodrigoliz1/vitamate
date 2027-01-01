import { keepLocal } from '../services/keep';
import { useEffect, useMemo, useState } from 'react';
import { IonButton, IonContent, IonIcon, IonModal, IonPage, IonSpinner, IonToast } from '@ionic/react';
import { Link } from 'react-router-dom';
import { bookOutline, cartOutline, chatbubbleEllipsesOutline, chevronBack, chevronForward, closeOutline, heart, locationOutline, refreshOutline } from 'ionicons/icons';
import { buildWeeklyGroceryList, convertText, foodForItem, formatFood, formatVolume, localDateKey, mealAlternatives, planWeeklyCost, referenceGroceryEstimate, weeklyMealPlanForDate, favoriteIdOf, type FavoriteDish, type DailyMealPlanSlot, type GroceryEstimate, type MealPlanOption, type MeasurementUnits, t, uiLocale, translate } from '@vitamate/domain';
import { BrandMark } from '../components/BrandMark';
import type { VitamateSnapshot } from '../data/localRepository';
import { FavoriteDishes } from '../components/FavoriteDishes';
import type { PatientPlan } from '@vitamate/domain/pro';
import { askChange, ManagedBanner } from '../pro/Managed';
import { MealPhoto, RecipeSheet, SwapSheet } from '../components/RecipeSheet';
import { forgetPrices, previewBudget, rememberPrices, storedPrices } from '../state/menu';
import { useToday } from '../state/today';
import { useUnits } from '../state/units';
import { estimateGroceryCost } from '../services/api';

const CHECKED_KEY = 'vitamate.weekly-grocery-checked.v2';
const MARKET_PREFS_KEY = 'vitamate.market-location.v1';
const AISLES = ['Frutas y verduras', 'Proteínas', 'Lácteos', 'Cereales y leguminosas', 'Bebidas vegetales', 'Semillas y grasas', 'Otros'];
const PRICE_WARNING = 'Los precios son aproximados y pueden variar según la tienda, marca, presentación, disponibilidad, ciudad y fecha de compra.';
const LOCATIONS = [
  ['Ciudad de México', 'Ciudad de México'], ['Guadalajara', 'Jalisco'], ['Monterrey', 'Nuevo León'], ['Puebla', 'Puebla'],
  ['Querétaro', 'Querétaro'], ['Mérida', 'Yucatán'], ['Tijuana', 'Baja California'], ['León', 'Guanajuato'],
  ['Toluca', 'Estado de México'], ['San Luis Potosí', 'San Luis Potosí'], ['Aguascalientes', 'Aguascalientes'],
  ['Chihuahua', 'Chihuahua'], ['Hermosillo', 'Sonora'], ['Veracruz', 'Veracruz'], ['Cancún', 'Quintana Roo'],
] as const;

function stored<T>(key: string, fallback: T): T {
  try { return JSON.parse(window.localStorage.getItem(key) ?? '') as T; }
  catch { return fallback; }
}

const money = (value: number | null | undefined) => value === null || value === undefined ? 'Sin datos' : `$${Math.round(value).toLocaleString(uiLocale())}`;
const quantityLabel = (quantity: number, unit: 'g' | 'ml' | 'pieza', units: MeasurementUnits) => unit === 'g' ? formatFood(quantity, units.food) : unit === 'ml' ? formatVolume(quantity, units.volume) : `${quantity} ${translate(quantity === 1 ? 'pieza' : 'piezas')}`;
const confidenceLabel = (value: GroceryEstimate['confidence']) => ({ high: 'Alta', medium: 'Media', low: 'Baja', unavailable: 'Sin datos' }[value]);

const PlanSemanal = ({ snapshot, managed, onSaveBudget, onSaveDishes, onReplaceMealPlanOption }: { snapshot: VitamateSnapshot; managed: PatientPlan | null; onSaveDishes(change: (dishes: FavoriteDish[]) => FavoriteDish[]): void; onSaveBudget(weeklyFoodBudgetMxn: number): void; onReplaceMealPlanOption(slotId: string, option: MealPlanOption): void }) => {
  const units = useUnits();
  const [activeDay, setActiveDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [groceryOpen, setGroceryOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [recipe, setRecipe] = useState<{ option: MealPlanOption; label: string } | null>(null);
  const [swap, setSwap] = useState<DailyMealPlanSlot | null>(null);
  const [scope, setScope] = useState<boolean | null>(null);
  const [adjusted, setAdjusted] = useState(0);
  const [toast, setToast] = useState('');
  const [prices, setPrices] = useState(storedPrices);
  const [marketPrefs, setMarketPrefs] = useState(() => stored(MARKET_PREFS_KEY, { city: 'Guadalajara', state: 'Jalisco', periodDays: 7, people: 1 }));
  const [estimate, setEstimate] = useState<GroceryEstimate | null>(null);
  const [estimateLoading, setEstimateLoading] = useState(false);
  const [estimateError, setEstimateError] = useState('');
  const profile = snapshot.profile!;
  const [budgetDraft, setBudgetDraft] = useState(String(profile.weeklyFoodBudgetMxn));

  useEffect(() => { keepLocal(MARKET_PREFS_KEY, JSON.stringify(marketPrefs)); }, [marketPrefs]);

  const today = useToday();
  useEffect(() => { setActiveDay((new Date().getDay() + 6) % 7); }, [today]);
  const plan = useMemo(() => weeklyMealPlanForDate(snapshot.mealPlans, new Date(`${today}T12:00:00`)), [snapshot.mealPlans, today]);
  // Las marcas son de esta semana y de esta cuenta: el lunes la lista empieza limpia.
  const listKey = `${plan?.weekStart ?? ''}:${profile.completedAt}`;
  const [marks, setMarks] = useState<{ list: string; checked: Record<string, boolean> }>(() => stored(CHECKED_KEY, { list: '', checked: {} }));
  const checked = marks.list === listKey ? marks.checked : {};
  const setChecked = (recipe: (current: Record<string, boolean>) => Record<string, boolean>) => setMarks((current) => ({ list: listKey, checked: recipe(current.list === listKey ? current.checked : {}) }));

  useEffect(() => { keepLocal(CHECKED_KEY, JSON.stringify(marks)); }, [marks]);
  // Los primeros días pueden venir de una versión anterior, sin cantidades exactas: la lista empieza hoy.
  const fromToday = scope ?? Boolean(plan?.days.some(({ dateKey, plan: { meals } }) => dateKey < today && meals.some(({ options }) => !options[0].items)));
  const grocery = useMemo(() => plan ? buildWeeklyGroceryList(plan, {}, fromToday ? today : '') : { items: [], seasonings: [] }, [plan, fromToday, today]);

  useEffect(() => {
    if (!plan || !grocery.items.length) return undefined;
    let active = true;
    const input = { ...marketPrefs, weekStart: plan.weekStart, weeklyBudgetMxn: profile.weeklyFoodBudgetMxn, items: grocery.items };
    const timer = window.setTimeout(async () => {
      setEstimateLoading(true); setEstimateError('');
      try {
        const result = await estimateGroceryCost(input);
        if (!active) return;
        setEstimate(result); rememberPrices(result); setPrices(storedPrices());
      } catch {
        // Sin conexión también hay lista con costo; se avisa que son precios de referencia.
        if (active) { setEstimate(referenceGroceryEstimate(input)); setEstimateError('No pudimos consultar los precios oficiales. Estos son precios de referencia.'); }
      } finally { if (active) setEstimateLoading(false); }
    }, 350);
    return () => { active = false; window.clearTimeout(timer); };
  }, [grocery.items, marketPrefs, plan, profile.weeklyFoodBudgetMxn]);

  // El costo de la semana sale del menú que se ve, con los precios oficiales ya conocidos: no espera a la red.
  const weekCost = useMemo(() => (plan ? planWeeklyCost(plan, prices) : 0), [plan, prices]);
  const [preview, setPreview] = useState<{ budget: number; cost: number; changes: number } | null>(null);
  const draftAmount = Number(budgetDraft);
  useEffect(() => {
    if (!budgetOpen || !(draftAmount >= 300)) return undefined;
    const timer = window.setTimeout(() => setPreview({ budget: draftAmount, ...previewBudget(profile, snapshot.nutritionTarget, snapshot.mealPlans, snapshot.meals, snapshot.favoriteDishes, draftAmount) }), 350);
    return () => window.clearTimeout(timer);
  }, [budgetOpen, draftAmount, profile, snapshot.meals, snapshot.mealPlans, snapshot.favoriteDishes, snapshot.nutritionTarget]);
  const alternatives = useMemo(() => {
    if (!swap || !plan) return [];
    if (swap.authorized) return swap.authorized.filter(({ id }) => id !== swap.options[0].id);
    const other = swap.options[(swap.selectedOptionIndex ?? 0) === 0 ? 1 : 0];
    return [other, ...mealAlternatives(profile, plan, swap.id, prices)].filter((option, index, all) => option.id !== swap.options[swap.selectedOptionIndex ?? 0].id && all.findIndex(({ id }) => id === option.id) === index);
  }, [swap, plan, profile, prices]);

  if (!plan) return <IonPage className="app-page"><IonContent fullscreen><main className="page-shell weekly-plan-shell"><header className="app-header"><BrandMark compact /></header><section className="empty-state"><h1>Tu plan semanal se está preparando</h1><p>Guarda nuevamente tus metas desde Progreso para crear el plan de esta semana.</p></section></main></IonContent></IonPage>;
  const day = plan.days[activeDay];

  const budget = profile.weeklyFoodBudgetMxn;
  const over = Math.round(weekCost - budget);
  const eaten = day.plan.meals.reduce((sum, slot) => sum + slot.options[slot.selectedOptionIndex ?? 0].calories, 0);
  const listTotal = estimate?.weekTotalMxn ?? estimate?.medianTotalMxn ?? null;
  // «Ajo, sal y pimienta» y «Limón y sal» se leen como una sola lista sin repetir.
  const seasonings = [...new Map(grocery.seasonings.flatMap((text) => translate(text).replace(/ (al gusto|to taste)$/i, '').split(/, | (?:y|o|and|or) /)).map((item) => [item.toLowerCase(), item.charAt(0).toUpperCase() + item.slice(1)] as const)).values()].filter((name) => !grocery.items.some((item) => translate(item.name).toLowerCase() === name.toLowerCase()));
  const official = estimate?.items.filter(({ source }) => source === 'PROFECO QQP').length ?? 0;
  const openBudget = () => { setBudgetDraft(String(budget)); setPreview(null); setBudgetOpen(true); };
  const rebalance = () => { onSaveBudget(budget); setAdjusted(budget); };
  /** En meal prep la misma comida se cocina para varios días: el cambio aplica a todos los que faltan. */
  const pick = (option: MealPlanOption) => {
    if (!swap) return;
    const chosen = swap.options[swap.selectedOptionIndex ?? 0].id;
    const position = day.plan.meals.findIndex(({ id }) => id === swap.id);
    const same = !swap.authorized && profile.mealPreparationPreference === 'meal_prep' ? plan.days.filter(({ dateKey }) => dateKey >= localDateKey()).map((item) => item.plan.meals[position]).filter((slot) => slot && slot.id !== swap.id && slot.options[slot.selectedOptionIndex ?? 0].id === chosen) : [];
    for (const slot of [swap, ...same]) onReplaceMealPlanOption(slot.id, option);
    setSwap(null);
    setToast(same.length ? t`${option.name} ya está en tu semana, en ${same.length + 1} días.` : t`${option.name} ya está en tu semana y en la lista del súper.`);
  };
  const displayItems = estimate?.items ?? [];
  // Por pasillo, en el orden en que se recorre el súper.
  const aisles = AISLES.map((name) => ({ name, items: displayItems.filter((item) => { const category = foodForItem(item)?.food.category ?? item.category; return AISLES.includes(category) ? category === name : name === 'Otros'; }) })).filter(({ items }) => items.length);

  const updateCity = (city: string) => {
    const location = LOCATIONS.find(([name]) => name === city);
    if (!location) return;
    forgetPrices(); setPrices({});
    setMarketPrefs((current) => ({ ...current, city: location[0], state: location[1] }));
  };

  return <>
    <IonPage className="app-page"><IonContent fullscreen><main className="page-shell weekly-plan-shell">
      <header className="app-header"><BrandMark compact /><Link to="/nutricion" className="back-link"><IonIcon icon={chevronBack} /> Nutrición</Link></header>
      <section className="weekly-plan-hero"><div><h1>Tu semana, resuelta</h1><p>{managed ? 'El plan que te asignaron, con su lista del súper.' : 'Menús con porciones calculadas para tu meta, dentro de tu presupuesto y con lista del súper.'}</p></div>
        {managed ? <ManagedBanner plan={managed} /> : <><button className="weekly-budget-button" onClick={openBudget}><strong>{money(weekCost)}</strong><span>{t`de $${budget.toLocaleString(uiLocale())} por persona a la semana`}</span><small>Ajustar <IonIcon icon={chevronForward} /></small><i className={`budget-meter${over > 0 ? ' is-over' : ''}`} aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, weekCost / Math.max(1, budget))})` }} /></i></button>
        <p className="budget-status">{over <= 0 ? t`Te quedan unos $${(-over).toLocaleString(uiLocale())} para antojos o comidas fuera.` : adjusted === budget ? t`Es el menú más económico que encontramos para tu meta: pasa unos $${over.toLocaleString(uiLocale())} de tu presupuesto.` : t`Este menú pasa unos $${over.toLocaleString(uiLocale())} de tu presupuesto.`}{over > 0 && adjusted !== budget && <button type="button" onClick={rebalance}>Ajustar el menú</button>}</p></>}
      </section>
      <nav className="week-day-tabs" aria-label="Días del plan">{plan.days.map((item, index) => <button key={item.dateKey} className={index === activeDay ? 'is-active' : ''} onClick={() => setActiveDay(index)}><span>{translate(item.label).slice(0, 3)}</span><small>{new Date(`${item.dateKey}T12:00:00`).getDate()}</small></button>)}</nav>
      <section className="weekly-day-plan"><header><h2>{day.label}</h2><span>{eaten} kcal{day.plan.target ? t` de ${day.plan.target.calories}` : ''}</span></header>{!day.plan.meals.length && <p>{day.plan.note}</p>}{day.plan.meals.map((slot) => { const option = slot.options[slot.selectedOptionIndex ?? 0]; return <article className="weekly-meal-card" key={slot.id}><button type="button" className="weekly-meal-image" onClick={() => setRecipe({ option, label: slot.label })} aria-label={t`Ver receta de ${option.name}`}><MealPhoto option={option} /></button><div><small>{slot.label}{favoriteIdOf(option) && <em className="favorite-mark"><IonIcon icon={heart} />Tu favorito</em>}</small><strong>{option.name}</strong><span>{option.portion ? `${option.portion} · ` : ''}{option.calories} kcal · {option.proteinG} g de proteína{option.place ? ` · ${option.place}` : option.prepMinutes > 0 && <> · {`${option.prepMinutes}\u00a0min`}</>}{option.costMxn ? ` · ≈\u00a0$${option.costMxn}` : ''}</span></div><div className="weekly-meal-actions"><button type="button" onClick={() => setRecipe({ option, label: slot.label })}><IonIcon icon={bookOutline} /> {option.place ? 'Ver detalle' : 'Ver receta'}</button><button type="button" onClick={() => setSwap(slot)}><IonIcon icon={refreshOutline} /> Cambiar</button></div></article>; })}{Boolean(day.plan.meals.length) && <p className="meal-plan-note">{day.plan.note}</p>}</section>
      {!managed && Boolean(day.plan.meals.length) && <FavoriteDishes snapshot={snapshot} plan={plan} onSave={onSaveDishes} onMessage={setToast} />}
      <button className="grocery-summary-card" onClick={() => setGroceryOpen(true)}><span><IonIcon icon={cartOutline} /></span><div><small>Lista semanal del súper</small><strong>{grocery.items.length} productos · {estimateLoading && !estimate ? 'calculando…' : t`${money(listTotal)} estimados`}</strong><p>{Object.values(checked).filter(Boolean).length} marcados. Toca para ver cantidades y precios.</p></div><IonIcon icon={chevronForward} /></button>
    </main></IonContent></IonPage>

    <IonModal isOpen={groceryOpen} onDidDismiss={() => setGroceryOpen(false)} className="grocery-modal"><div className="grocery-modal-shell">
      <header><div><h2>Qué comprar</h2></div><button onClick={() => setGroceryOpen(false)} aria-label="Cerrar"><IonIcon icon={closeOutline} /></button></header>
      <div className="nutrition-period-tabs grocery-scope" role="group" aria-label="Qué días incluye la lista"><button type="button" className={fromToday ? '' : 'is-active'} aria-pressed={!fromToday} onClick={() => setScope(false)}>Toda la semana</button><button type="button" className={fromToday ? 'is-active' : ''} aria-pressed={fromToday} onClick={() => setScope(true)}>De hoy al domingo</button></div>
      <section className="market-controls" aria-label="Parámetros del estimado"><label><span><IonIcon icon={locationOutline} /> Ciudad</span><select value={marketPrefs.city} onChange={(event) => updateCity(event.target.value)}>{LOCATIONS.map(([city, state]) => <option key={`${city}-${state}`} value={city}>{city}, {state}</option>)}</select></label><label><span>Periodo</span><select value={marketPrefs.periodDays} onChange={(event) => setMarketPrefs((current) => ({ ...current, periodDays: Number(event.target.value) }))}><option value={7}>1 semana</option><option value={14}>2 semanas</option><option value={28}>4 semanas</option></select></label><label><span>Personas</span><input type="number" min="1" max="20" value={marketPrefs.people} onChange={(event) => setMarketPrefs((current) => ({ ...current, people: Math.max(1, Math.min(20, Number(event.target.value) || 1)) }))} /></label></section>
      {estimateLoading && <div className="market-loading"><IonSpinner /><span>Consultando precios normalizados…</span></div>}
      {estimateError && <p className="market-partial">{estimateError}</p>}
      {estimate && <><section className="market-totals"><article><small>Económico</small><strong>{money(estimate.economicTotalMxn)}</strong></article><article className="is-primary"><small>Costo promedio</small><strong>{money(listTotal)}</strong></article><article><small>Costo alto</small><strong>{money(estimate.highTotalMxn)}</strong></article></section>{estimate.unpricedItems > 0 && <p className="market-partial">Estimado de {estimate.pricedItems} ingredientes; {estimate.unpricedItems} no tienen aún una referencia compatible.</p>}<section className="market-meta"><span>Confianza: <b>{confidenceLabel(estimate.confidence)}</b></span><span>Calculado para esta semana: <b>{new Intl.DateTimeFormat(uiLocale(), { dateStyle: 'medium' }).format(new Date(estimate.calculatedAt))}</b></span>{estimate.latestObservedAt && <span>Último precio observado: <b>{new Intl.DateTimeFormat(uiLocale(), { dateStyle: 'medium' }).format(new Date(`${estimate.latestObservedAt}T12:00:00`))}</b></span>}<span>{official ? t`${official} de ${estimate.pricedItems} con precio oficial de PROFECO` : 'Precios de referencia de VITAMATE'}</span></section>{estimate.categories.length > 0 && <section className="market-categories"><h3>Desglose por categoría</h3>{estimate.categories.map((category) => <div key={category.category}><span>{category.category}</span><strong>{money(category.medianCostMxn)}</strong></div>)}</section>}</>}
      <p className="grocery-disclaimer">{PRICE_WARNING}</p>
      {aisles.map(({ name, items }) => <section className="grocery-aisle" key={name}><h3>{name}<small>{items.filter(({ id }) => checked[id]).length} de {items.length}</small></h3><div className="grocery-list market-grocery-list">{items.map((item) => <article key={item.id} className={checked[item.id] ? 'is-checked' : ''}><label><input type="checkbox" checked={Boolean(checked[item.id])} onChange={(event) => setChecked((current) => ({ ...current, [item.id]: event.target.checked }))} /><span><strong>{item.name}</strong><small>{item.packageDescription ? convertText(item.packageDescription, units) : quantityLabel(item.requiredQuantity, item.unit, units)}{item.purchaseQuantity !== null && item.purchaseQuantity !== item.requiredQuantity ? t` · usas ${quantityLabel(item.requiredQuantity, item.unit, units)}` : ''}</small>{item.pantry && <small>Despensa: dura varias semanas</small>}{!item.source && <small>{item.reasonUnavailable}</small>}</span></label><b>{item.medianCostMxn === null ? 'Sin precio' : money(item.medianCostMxn)}{item.source === 'PROFECO QQP' && <small>PROFECO</small>}</b><Link aria-label={t`Cambiar ${item.name}`} to={`/coach?planAction=replace_ingredient&ingredient=${encodeURIComponent(item.name)}&draft=${encodeURIComponent(t`Sustituye ${item.name} por un ingrediente compatible en todas las comidas seleccionadas de mi plan semanal. Aplica el cambio al plan y a la lista del súper.`)}`} onClick={() => setGroceryOpen(false)}><IonIcon icon={refreshOutline} /></Link></article>)}</div></section>)}
      {grocery.seasonings.length > 0 && <details className="market-methodology"><summary>También vas a usar</summary><ul>{seasonings.map((item) => <li key={item}>{item}</li>)}</ul></details>}
      {estimate && <details className="market-methodology"><summary>Cómo se calcula</summary><p>{estimate.methodology}</p></details>}
      {!managed && <Link className="grocery-chat-button" to={`/coach?draft=${encodeURIComponent(translate('Quiero hacer cambios a mi plan alimenticio y lista semanal del súper:') + ' ')}`} onClick={() => setGroceryOpen(false)}><IonIcon icon={chatbubbleEllipsesOutline} /> Ajustar con VITACOACH</Link>}
    </div></IonModal>

    <IonModal isOpen={budgetOpen} onDidDismiss={() => setBudgetOpen(false)} className="budget-modal"><div className="budget-modal-shell"><header><div><h2>Tu presupuesto</h2></div><button onClick={() => setBudgetOpen(false)} aria-label="Cerrar"><IonIcon icon={closeOutline} /></button></header><p>Armamos el menú con este límite: elegimos recetas y aprovechamos cada compra en varias comidas, sin bajar tus calorías ni tu proteína.</p><div className="budget-chips">{[700, 1000, 1400, 2000].map((amount) => <button type="button" key={amount} className={draftAmount === amount ? 'is-active' : ''} aria-pressed={draftAmount === amount} onClick={() => setBudgetDraft(String(amount))}>${amount.toLocaleString(uiLocale())}</button>)}</div><label>Por persona a la semana (MXN)<input type="number" min="300" step="50" inputMode="numeric" value={budgetDraft} onChange={(event) => setBudgetDraft(event.target.value)} /></label><div className="budget-comparison" aria-live="polite">{draftAmount < 300 ? <small>El mínimo es de $300.</small> : preview?.budget !== draftAmount ? <><span>Calculando tu menú</span><IonSpinner /></> : <><span>Tu menú costaría</span><strong>{money(preview.cost)}</strong><small>{preview.cost > draftAmount ? t`Es lo más económico que encontramos para tu meta: faltarían $${Math.round(preview.cost - draftAmount).toLocaleString(uiLocale())}.` : 'Cabe en tu presupuesto.'} {preview.changes === 0 ? 'Tu menú queda igual.' : preview.changes === 1 ? 'Cambia 1 comida.' : t`Cambian ${preview.changes} comidas.`}</small></>}</div><IonButton expand="block" className="primary-button" disabled={!(draftAmount >= 300)} onClick={() => { onSaveBudget(draftAmount); setAdjusted(draftAmount); setBudgetOpen(false); setToast('Listo: tu menú y tu lista del súper ya usan este presupuesto.'); }}>Usar este presupuesto</IonButton><Link className="budget-coach-link" to={`/coach?draft=${encodeURIComponent(t`Ajusta mi plan y lista semanal a un presupuesto máximo de $${budgetDraft} MXN, conservando mis metas de proteína y calorías.`)}`} onClick={() => setBudgetOpen(false)}>Platicarlo con VITACOACH</Link></div></IonModal>
    <RecipeSheet option={recipe?.option ?? null} label={recipe?.label ?? ''} onClose={() => setRecipe(null)} />
    <SwapSheet current={swap ? swap.options[swap.selectedOptionIndex ?? 0] : null} options={alternatives} onPick={pick} onClose={() => setSwap(null)} onAsk={managed && swap?.authorized ? () => { const text = `${day.label}, ${swap.label}: ${swap.options[0].name}. `; setSwap(null); askChange(managed, text); } : undefined} coachLink={swap ? `/coach?planAction=replace_meal&planSlotId=${encodeURIComponent(swap.id)}&draft=${encodeURIComponent(t`Cambia ${swap.options[swap.selectedOptionIndex ?? 0].name} del ${day.label} por otra comida compatible con aproximadamente ${swap.options[swap.selectedOptionIndex ?? 0].calories} kcal y ${swap.options[swap.selectedOptionIndex ?? 0].proteinG} g de proteína. Aplica el cambio a mi plan.`)}` : '/coach'} />
    <IonToast isOpen={Boolean(toast)} message={toast} duration={2600} onDidDismiss={() => setToast('')} />
  </>;
};

export default PlanSemanal;
