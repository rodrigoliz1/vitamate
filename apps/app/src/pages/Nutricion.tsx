import { errorText } from '../services/errorText';
import { LearnDoor } from '../vitalearn/Door';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { IonActionSheet, IonButton, IonContent, IonIcon, IonModal, IonPage, IonSpinner, IonToast } from '@ionic/react';
import { Link, useLocation } from 'react-router-dom';
import { addOutline, barcodeOutline, calendarOutline, cameraOutline, cartOutline, checkmarkCircleOutline, chevronBackOutline, chevronForwardOutline, closeOutline, createOutline, lockClosedOutline, restaurantOutline, searchOutline, timeOutline, trashOutline } from 'ionicons/icons';
import type { PatientPlan } from '@vitamate/domain/pro';
import { askChange, ManagedBanner } from '../pro/Managed';
import { atTime, dailyMealPlanFromWeek, defaultQuantityUnit, formatFood, localDateKey, nutritionForGrams, pendingMeals, routineFor, servingMassInGrams, usualMeals, weeklyMealPlanForDate, type DailyMealPlanSlot, type MealEntry, type MealPlanOption, type MealType, type PersonalFood, type FoodCatalogItem, t, dateText, uiLocale, translate } from '@vitamate/domain';
import { BarcodeScanner } from '../components/BarcodeScanner';
import { BrandMark } from '../components/BrandMark';
import { MealPhoto, RecipeContent, RECIPE_LEVEL } from '../components/RecipeSheet';
import { QuantityField } from '../components/MeasureInputs';
import { workoutHaptics } from '../services/workoutActivity';
import { useToday } from '../state/today';
import { useUnits } from '../state/units';
import { localFoodCatalog } from '../data/foodCatalog';
import type { VitamateSnapshot } from '../data/localRepository';
import { analyzeFoodPhoto, findFoodByBarcode, searchFoods } from '../services/api';
import { prepareFoodPhoto } from '../services/imageCompression';
import { pickNativePhoto } from '../services/nativeCamera';
import { isNativeIos } from '../services/nativePlatform';

interface Props {
  snapshot: VitamateSnapshot;
  isPremium: boolean;
  /** Plan de un profesional vigente hoy: se ve completo aunque la cuenta sea Gratis. */
  managed: PatientPlan | null;
  onRequestPremium(): void;
  onAddMeal(
    meal: Omit<MealEntry, 'id' | 'createdAt' | 'source' | 'confirmed'> & {
      source?: MealEntry['source'];
    },
  ): string;
  onUpdateMeal(id: string, changes: Pick<MealEntry, 'name' | 'mealType' | 'occurredAt' | 'calories' | 'proteinG' | 'carbohydratesG' | 'fatG'>): void;
  onDeleteMeal(id: string): void;
  onRestoreMeal(meal: MealEntry): void;
  onSavePersonalFood(
    food: Omit<PersonalFood, 'id' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
  ): void;
  onDeletePersonalFood(id: string): void;
  onSelectMealPlanOption(slotId: string, optionIndex: 0 | 1): void;
  onPickAuthorized(slotId: string, option: MealPlanOption): void;
}
type Mode = 'chooser' | 'search' | 'barcode' | 'photo' | 'personal';
type PeriodMode = 'day' | 'week' | 'month';
interface PendingMeal {
  name: string;
  source: MealEntry['source'];
  calories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  quantityGrams?: number;
  catalogFood?: FoodCatalogItem;
}
const TYPES: Record<MealType, string> = {
  breakfast: 'Desayuno',
  lunch: 'Comida',
  dinner: 'Cena',
  snack: 'Colación',
};
const foodLabel = ({ name, brand }: FoodCatalogItem) => brand && !name.toLocaleLowerCase('es-MX').includes(brand.toLocaleLowerCase('es-MX')) ? `${name} · ${brand}` : name;
interface ScanIssue { title: string; body: string; retry: boolean }
const EMPTY_PERSONAL = {
  barcode: undefined as string | undefined,
  name: '',
  servingLabel: '1 porción',
  calories: '',
  proteinG: '',
  carbohydratesG: '',
  fatG: '',
  fiberG: '',
};

const Nutricion = ({ snapshot, managed, isPremium, onRequestPremium, onAddMeal, onUpdateMeal, onDeleteMeal, onRestoreMeal, onSavePersonalFood, onDeletePersonalFood, onSelectMealPlanOption, onPickAuthorized }: Props) => {
  const units = useUnits();
  const [mode, setMode] = useState<Mode | null>(null);
  const [message, setMessage] = useState('');
  /** Lo último que se hizo de un toque, por si fue sin querer. */
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodCatalogItem[]>(localFoodCatalog);
  const [loading, setLoading] = useState(false);
  const [barcode, setBarcode] = useState('');
  const [scanIssue, setScanIssue] = useState<ScanIssue | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingMeal | null>(null);
  const [mealType, setMealType] = useState<MealType>('breakfast');
  const [portionG, setPortionG] = useState('100');
  const [personal, setPersonal] = useState(EMPTY_PERSONAL);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [editingMeal, setEditingMeal] = useState<MealEntry | null>(null);
  const [periodMode, setPeriodMode] = useState<PeriodMode>('day');
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const today = useToday();
  const shownToday = useRef(today);
  // Quien estaba viendo «hoy» sigue viendo hoy después de medianoche.
  useEffect(() => {
    const before = shownToday.current;
    shownToday.current = today;
    if (before !== today) setAnchorDate((date) => localDateKey(date) === before ? new Date() : date);
  }, [today]);
  // Desde el aviso o el calendario se abre el día por el que se preguntó.
  const location = useLocation();
  useEffect(() => {
    const day = new URLSearchParams(location.search).get('dia');
    if (location.pathname !== '/nutricion' || !day || !/^\d{4}-\d\d-\d\d$/.test(day) || day > localDateKey()) return;
    setPeriodMode('day');
    setAnchorDate(new Date(`${day}T12:00:00`));
  }, [location.pathname, location.search]);
  /** Se registra en el día que se está viendo, a esta misma hora. */
  const momentShown = () => {
    const now = new Date();
    if (periodMode !== 'day' || localDateKey(anchorDate) >= localDateKey(now)) return now.toISOString();
    const then = new Date(anchorDate);
    then.setHours(now.getHours(), now.getMinutes(), 0, 0);
    return then.toISOString();
  };
  const [forgetting, setForgetting] = useState<PersonalFood | null>(null);
  const period = useMemo(() => nutritionPeriod(anchorDate, periodMode), [anchorDate, periodMode]);
  const meals = useMemo(
    () =>
      snapshot.meals
        .filter((meal) => {
          const occurredAt = new Date(meal.occurredAt);
          return occurredAt >= period.start && occurredAt < period.end;
        })
        .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()),
    [snapshot.meals, period],
  );
  const totals = useMemo(
    () =>
      meals.reduce(
        (summary, meal) => ({
          calories: summary.calories + meal.calories,
          proteinG: summary.proteinG + meal.proteinG,
          carbohydratesG: summary.carbohydratesG + meal.carbohydratesG,
          fatG: summary.fatG + meal.fatG,
        }),
        { calories: 0, proteinG: 0, carbohydratesG: 0, fatG: 0 },
      ),
    [meals],
  );
  const currentPeriod = period.start <= new Date() && new Date() < period.end;
  const currentDay = periodMode === 'day' && localDateKey(anchorDate) === localDateKey();
  const usual = useMemo(() => (currentDay ? usualMeals(snapshot.meals, likelyMeal(snapshot)) : []), [currentDay, snapshot]);
  const repeat = ({ name, calories, proteinG, carbohydratesG, fatG, quantityGrams, source }: MealEntry) => {
    const id = onAddMeal({ name, calories, proteinG, carbohydratesG, fatG, quantityGrams, source, mealType: likelyMeal(snapshot), occurredAt: new Date().toISOString() });
    workoutHaptics.done();
    setUndo(() => () => onDeleteMeal(id));
    setMessage(t`Registraste ${name}.`);
  };
  const dailyPlan = useMemo(() => ((isPremium || managed) && currentDay ? dailyMealPlanFromWeek(weeklyMealPlanForDate(snapshot.mealPlans, anchorDate), anchorDate) : null), [isPremium, managed, currentDay, snapshot.mealPlans, anchorDate]);

  useEffect(() => {
    if (mode !== 'photo' || isPremium) return;
    setMode(null);
    onRequestPremium();
  }, [mode, isPremium, onRequestPremium]);

  useEffect(() => {
    const local = localFoodCatalog.filter((food) => [food.name, translate(food.name)].some((name) => name.toLocaleLowerCase('es-MX').includes(query.toLocaleLowerCase('es-MX'))));
    setResults(local);
    if (query.trim().length < 2) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (!cancelled) setLoading(true);
      try {
        const found = await searchFoods(query.trim());
        if (!cancelled) setResults(found);
      } catch {
        /* Offline catalog stays available. */
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 650);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const selectCatalogFood = (food: FoodCatalogItem) => {
    const grams = food.defaultPortionGrams ?? servingMassInGrams(food.servingSize, food.servingQuantity) ?? 100;
    setPortionG(String(grams));
    const nutrition = nutritionForGrams(food, grams);
    setPending({
      name: foodLabel(food),
      source: food.barcode ? 'barcode' : 'catalog',
      ...nutrition,
      quantityGrams: grams,
      catalogFood: food,
    });
  };

  const updateCatalogGrams = (value: string) => {
    setPortionG(value);
    if (!pending?.catalogFood) return;
    const grams = Number(value);
    if (!Number.isFinite(grams) || grams <= 0) return;
    setPending({
      ...pending,
      ...nutritionForGrams(pending.catalogFood, grams),
      quantityGrams: grams,
    });
  };

  const selectPersonalFood = (food: PersonalFood) =>
    setPending({ name: food.name, source: 'personal', calories: food.calories, proteinG: food.proteinG, carbohydratesG: food.carbohydratesG, fatG: food.fatG });

  const captureLabel = () => {
    setPersonal((current) => ({ ...current, barcode }));
    setEditingId(undefined);
    setScanIssue(null);
    setMode('personal');
  };

  const lookupBarcode = async (value = barcode) => {
    if (!/^\d{8,14}$/.test(value)) return setMessage('Ingresa un código de barras válido.');
    setBarcode(value);
    setScanIssue(null);
    const own = snapshot.personalFoods.find((food) => food.barcode === value);
    if (own) return selectPersonalFood(own);
    setLoading(true);
    try {
      const food = await findFoodByBarcode(value);
      if (food.caloriesPer100g === null) {
        setPersonal({ ...EMPTY_PERSONAL, name: foodLabel(food) });
        setScanIssue({ title: food.name, body: 'Encontramos el producto, pero sin calorías. Cópialas de la etiqueta y quedará guardado para tus siguientes escaneos.', retry: false });
      } else selectCatalogFood(food);
    } catch (error) {
      const missing = (error as { code?: string }).code === 'FOOD_NOT_FOUND';
      setScanIssue(missing
        ? { title: 'Este producto aún no está en la base', body: 'Copia una vez los datos de su etiqueta y quedará guardado para tus siguientes escaneos.', retry: false }
        : { title: 'No pudimos consultar el producto', body: errorText(error, 'Revisa tu conexión e inténtalo de nuevo.'), retry: true });
    } finally {
      setLoading(false);
    }
  };

  const choosePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.currentTarget.value = '';
    if (file.size > 18_000_000) return setMessage('La imagen original debe pesar menos de 18 MB.');
    try {
      setPhoto(await prepareFoodPhoto(file));
    } catch (error) {
      setMessage(errorText(error, 'No pudimos preparar la fotografía.'));
    }
  };

  const chooseNativePhoto = async (source: 'camera' | 'photos') => {
    try {
      const selected = await pickNativePhoto(source);
      if (selected) setPhoto(selected);
    } catch (error) {
      if (!String(error).toLocaleLowerCase('es-MX').includes('cancel')) setMessage(errorText(error, 'No pudimos abrir la fotografía.'));
    }
  };

  const analyzePhoto = async () => {
    if (!photo) return;
    setLoading(true);
    try {
      const analysis = await analyzeFoodPhoto(photo, uiLocale());
      const databaseMatches = analysis.items.filter((item) => item.dataSource !== 'vision');
      setPending({
        name: analysis.items.map((item) => (item.brand ? `${item.name} · ${item.brand}` : item.name)).join(', '),
        source: 'photo',
        ...analysis.totals,
      });
      setMessage(databaseMatches.length ? t`Reconocimos tu foto y ${databaseMatches.length} alimento${databaseMatches.length === 1 ? '' : 's'} se contrastaron con bases nutricionales. Confirma las porciones antes de guardar.` : t`Estimación visual con ${Math.round(analysis.overallConfidence * 100)}% de confianza. No encontramos una coincidencia suficientemente segura en las bases; confirma antes de guardar.`);
    } catch (error) {
      setMessage(errorText(error, 'No pudimos analizar la imagen.'));
    } finally {
      setLoading(false);
    }
  };

  const savePending = () => {
    if (!pending || pending.name.trim().length < 2) return;
    const { catalogFood: _catalogFood, ...meal } = pending;
    if (meal.quantityGrams !== undefined && (!Number.isFinite(meal.quantityGrams) || meal.quantityGrams <= 0)) return setMessage('Ingresa una cantidad válida.');
    onAddMeal({ ...meal, occurredAt: momentShown(), mealType });
    setPending(null);
    setMode(null);
    setPhoto(null);
    setBarcode('');
    setMessage('Alimento agregado a tu día.');
  };

  const savePersonal = (event: FormEvent) => {
    event.preventDefault();
    const values = [personal.calories, personal.proteinG, personal.carbohydratesG, personal.fatG, personal.fiberG].map(Number);
    if (personal.name.trim().length < 2 || values.some((value) => !Number.isFinite(value) || value < 0)) return setMessage('Revisa los datos del alimento.');
    onSavePersonalFood({
      id: editingId,
      ...(personal.barcode ? { barcode: personal.barcode } : {}),
      name: personal.name.trim(),
      servingLabel: personal.servingLabel.trim() || '1 porción',
      calories: values[0],
      proteinG: values[1],
      carbohydratesG: values[2],
      fatG: values[3],
      fiberG: values[4],
    });
    // Quien venía de escanear quiere registrarlo, no solo guardarlo.
    if (personal.barcode && !editingId) setPending({ name: personal.name.trim(), source: 'personal', calories: values[0], proteinG: values[1], carbohydratesG: values[2], fatG: values[3] });
    setPersonal(EMPTY_PERSONAL);
    setEditingId(undefined);
    setMessage('Alimento personal guardado.');
  };

  const editPersonal = (food: PersonalFood) => {
    setEditingId(food.id);
    setPersonal({
      barcode: food.barcode,
      name: food.name,
      servingLabel: food.servingLabel,
      calories: String(food.calories),
      proteinG: String(food.proteinG),
      carbohydratesG: String(food.carbohydratesG),
      fatG: String(food.fatG),
      fiberG: String(food.fiberG),
    });
  };
  const open = () => {
    setMealType(likelyMeal(snapshot));
    setMode('chooser');
    setPending(null);
    setScanIssue(null);
    setBarcode('');
    setPersonal(EMPTY_PERSONAL);
    setEditingId(undefined);
  };
  const title = useMemo(
    () =>
      ({
        chooser: '¿Cómo quieres registrar?',
        search: 'Buscar alimento',
        barcode: 'Código de barras',
        photo: 'Analizar una foto',
        personal: 'Mis alimentos',
      })[mode ?? 'chooser'],
    [mode],
  );

  return (
    <IonPage className="app-page">
      <IonContent fullscreen>
        <main className="page-shell">
          <header className="app-header">
            <BrandMark compact />
          </header>
          <section className="page-title page-title--action">
            <div>
              <p className="eyebrow">Nutrición</p>
              <h1>Tu registro diario</h1>
              <p>Busca, escanea, fotografía o crea tus propios alimentos.</p>
            </div>
            <IonButton className="primary-button" onClick={open}>
              <IonIcon slot="start" icon={addOutline} />
              Registrar alimento
            </IonButton>
          </section>
          <section className="nutrition-period-card" aria-label="Periodo del registro">
            <div className="nutrition-period-tabs" role="group" aria-label="Vista temporal">
              {(['day', 'week', 'month'] as PeriodMode[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={periodMode === value ? 'is-active' : ''}
                  aria-pressed={periodMode === value}
                  onClick={() => {
                    setPeriodMode(value);
                    setAnchorDate(new Date());
                  }}
                >
                  {value === 'day' ? 'Día' : value === 'week' ? 'Semana' : 'Mes'}
                </button>
              ))}
            </div>
            <div className="nutrition-period-navigation">
              <button type="button" aria-label="Periodo anterior" onClick={() => setAnchorDate((date) => shiftPeriod(date, periodMode, -1))}>
                <IonIcon icon={chevronBackOutline} />
              </button>
              <span>
                <IonIcon icon={calendarOutline} />
                <strong>{period.label}</strong>
                <small>
                  {meals.length === 1 ? '1 registro' : t`${meals.length} registros`}
                </small>
              </span>
              <button type="button" aria-label="Periodo siguiente" disabled={currentPeriod} onClick={() => setAnchorDate((date) => shiftPeriod(date, periodMode, 1))}>
                <IonIcon icon={chevronForwardOutline} />
              </button>
            </div>
          </section>
          <section className="daily-strip">
            <div>
              <span>Energía</span>
              <strong>
                {totals.calories.toLocaleString(uiLocale())}
                <small> kcal</small>
              </strong>
            </div>
            <div>
              <span>Proteína</span>
              <strong>{totals.proteinG} g</strong>
            </div>
            <div>
              <span>Carbos</span>
              <strong>{totals.carbohydratesG} g</strong>
            </div>
            <div>
              <span>Grasa</span>
              <strong>{totals.fatG} g</strong>
            </div>
          </section>
          {!isPremium && !managed && (
            <button className="nutrition-premium-preview" onClick={onRequestPremium}>
              <IonIcon icon={lockClosedOutline} />
              <span>
                <small>VITAMATE Premium</small>
                <strong>Desbloquea tu plan alimenticio personalizado</strong>
                <p>Dos opciones por comida, recetas, lista semanal del súper y análisis por foto.</p>
              </span>
              <IonIcon icon={chevronForwardOutline} />
            </button>
          )}
          {usual.length > 0 && (
            <section className="usual-meals" aria-label="Lo que comes seguido">
              <h2>Lo que comes seguido</h2>
              <div>
                {usual.map((meal) => (
                  <button type="button" key={meal.id} aria-label={t`Registrar ${meal.name}`} onClick={() => repeat(meal)}>
                    <strong translate="no">{meal.name}</strong>
                    <small>{meal.calories} kcal</small>
                    <IonIcon icon={addOutline} />
                  </button>
                ))}
              </div>
            </section>
          )}
          {meals.length === 0 ? (
            <section className="empty-state">
              <span>
                <IonIcon icon={restaurantOutline} />
              </span>
              <h2>Sin alimentos en este periodo</h2>
              <p>{currentDay ? 'Empieza con una búsqueda rápida, una foto o un producto escaneado.' : 'Cambia de día o periodo para consultar otros registros.'}</p>
              {currentDay && (
                <IonButton fill="outline" onClick={open}>
                  Registrar alimento
                </IonButton>
              )}
            </section>
          ) : (
            <section className="period-meal-history">
              <header>
                <div>
                  <p className="eyebrow">Historial</p>
                  <h2>{periodMode === 'day' ? 'Comidas del día' : periodMode === 'week' ? 'Comidas de la semana' : 'Comidas del mes'}</h2>
                </div>
                <span>{totals.calories.toLocaleString(uiLocale())} kcal</span>
              </header>
              <div className="meal-list">
                {meals.map((meal) => (
                  <article className="meal-row" key={meal.id}>
                    <span className="meal-row__icon">
                      <IonIcon icon={restaurantOutline} />
                    </span>
                    <div>
                      <small>
                        {periodMode !== 'day' && `${dateText(new Date(meal.occurredAt), { day: 'numeric', month: 'short' })} · `}
                        {TYPES[meal.mealType]}
                        {meal.quantityGrams ? ` · ${formatFood(meal.quantityGrams, units.food)}` : ''}
                      </small>
                      <strong>{meal.name}</strong>
                      <span>
                        {meal.proteinG}g P · {meal.carbohydratesG}g C · {meal.fatG}g G
                      </span>
                    </div>
                    <strong>
                      {meal.calories}
                      <small> kcal</small>
                    </strong>
                    {!meal.planSlotId && (
                      <button className="icon-button" aria-label={t`Editar ${meal.name}`} onClick={() => setEditingMeal(meal)}>
                        <IonIcon icon={createOutline} />
                      </button>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
          {dailyPlan && (
            <section className="meal-plan-section">
              <header>
                <div>
                  <p className="eyebrow">{managed ? 'Plan de tu profesional' : 'Plan alimenticio personalizado'}</p>
                  <h2>Tu plan de hoy</h2>
                  <p>{managed ? 'Esto es lo indicado. Sólo cuenta como consumido lo que tú registres.' : 'Elige una opción por comida; tu lista del súper usa el mismo plan.'}</p>
                </div>
                <div className="meal-plan-header-actions">
                  <span>{managed ? dailyPlan.meals.length : snapshot.profile?.mealsPerDay} comidas</span>
                  <Link to="/plan-semanal">
                    <IonIcon icon={cartOutline} /> Ver semana y lista del súper
                  </Link>
                </div>
              </header>
              {managed && <ManagedBanner plan={managed} />}
              {dailyPlan.status === 'needs_professional_review' ? (
                <div className="safety-notice">
                  <strong>Plan pendiente de revisión</strong>
                  <p>{dailyPlan.note}</p>
                </div>
              ) : (
                <div className="meal-plan-slots">
                  {dailyPlan.meals.map((slot) => (
                    <MealPlanSlotCard
                      key={slot.id}
                      slot={slot}
                      selected={meals.find((meal) => meal.planSlotId === slot.id)}
                      managed={managed}
                      onChoose={(index, portion) => {
                        const option = (slot.authorized ?? slot.options)[index];
                        const part = (value: number) => Math.round(value * portion * 10) / 10;
                        if (slot.authorized) onPickAuthorized(slot.id, option); else onSelectMealPlanOption(slot.id, index as 0 | 1);
                        onAddMeal({
                          name: option.name,
                          mealType: slot.mealType,
                          occurredAt: momentShown(),
                          calories: Math.round(option.calories * portion),
                          proteinG: part(option.proteinG),
                          carbohydratesG: part(option.carbohydratesG),
                          fatG: part(option.fatG),
                          source: 'manual',
                          planSlotId: slot.id,
                          planOptionId: option.id,
                        });
                        setMessage(t`${option.name} quedó elegido aquí y en tu semana, y se registró como comida realizada.`);
                      }}
                      onUndo={onDeleteMeal}
                    />
                  ))}
                </div>
              )}
              <p className="meal-plan-note">{dailyPlan.note}</p>
            </section>
          )}
          <LearnDoor to="/vitalearn/curso/nutricion-fundamentos" title="Aprende sobre nutrición" detail="Lecciones cortas, sin dietas ni juicios" />
        </main>
      </IonContent>
      <IonModal isOpen={Boolean(mode)} onDidDismiss={() => setMode(null)}>
        <div className="modal-card nutrition-modal">
          <header>
            <div>
              <p className="eyebrow">Nuevo registro</p>
              <h2>{title}</h2>
            </div>
            <button className="icon-button" aria-label="Cerrar" onClick={() => setMode(null)}>
              <IonIcon icon={closeOutline} />
            </button>
          </header>
          {pending ? (
            <section className="confirm-food">
              <p>{pending.catalogFood ? 'Indica el peso que realmente consumirás. Calorías y macronutrientes se recalculan al instante con los valores por 100 g de la fuente.' : 'Revisa la estimación antes de agregarla.'}</p>
              <label className="field">
                <span>Nombre</span>
                <input value={pending.name} onChange={(e) => setPending({ ...pending, name: e.target.value })} />
              </label>
              {pending.catalogFood && (
                <div className="portion-calculator">
                  <QuantityField key={pending.catalogFood.id ?? pending.catalogFood.name} label="Cantidad" grams={Number(portionG) || null} defaultUnit={defaultQuantityUnit(units)} onChange={(grams) => updateCatalogGrams(grams === null ? '' : String(grams))} />
                  <span>Referencia de la fuente: {pending.catalogFood.servingSize ?? 'sin porción declarada'} · información nutricional por 100 g</span>
                </div>
              )}
              <label className="field">
                <span>Momento</span>
                <select value={mealType} onChange={(e) => setMealType(e.target.value as MealType)}>
                  {Object.entries(TYPES).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-grid">
                <PendingNumber label="Calorías" value={pending.calories} onChange={(value) => setPending({ ...pending, calories: value })} />
                <PendingNumber label="Proteína (g)" value={pending.proteinG} onChange={(value) => setPending({ ...pending, proteinG: value })} />
                <PendingNumber label="Carbohidratos (g)" value={pending.carbohydratesG} onChange={(value) => setPending({ ...pending, carbohydratesG: value })} />
                <PendingNumber label="Grasa (g)" value={pending.fatG} onChange={(value) => setPending({ ...pending, fatG: value })} />
              </div>
              <IonButton expand="block" className="primary-button" disabled={Boolean(pending.catalogFood) && Number(portionG) <= 0} onClick={savePending}>
                Confirmar y registrar
              </IonButton>
              <button className="text-button" onClick={() => setPending(null)}>
                Volver
              </button>
            </section>
          ) : (
            <>
              {mode === 'chooser' && (
                <div className="food-method-grid">
                  <button
                    className={!isPremium ? 'is-premium-locked' : ''}
                    onClick={() => {
                      if (isPremium) setMode('photo');
                      else {
                        setMode(null);
                        onRequestPremium();
                      }
                    }}
                  >
                    <IonIcon icon={cameraOutline} />
                    <strong>Subir una foto {!isPremium && <IonIcon className="inline-premium-lock" icon={lockClosedOutline} />}</strong>
                    <span>{isPremium ? 'Identifica alimentos y estima porciones.' : 'Disponible con VITAMATE Premium.'}</span>
                  </button>
                  <button onClick={() => setMode('search')}>
                    <IonIcon icon={searchOutline} />
                    <strong>Buscar</strong>
                    <span>Catálogo VITAMATE y USDA, consultados automáticamente.</span>
                  </button>
                  <button onClick={() => setMode('barcode')}>
                    <IonIcon icon={barcodeOutline} />
                    <strong>Escanear código</strong>
                    <span>Consulta rápida de productos empacados.</span>
                  </button>
                  <button onClick={() => setMode('personal')}>
                    <IonIcon icon={createOutline} />
                    <strong>Mis alimentos</strong>
                    <span>Crea, edita y reutiliza alimentos propios.</span>
                  </button>
                </div>
              )}
              {mode === 'search' && (
                <section className="food-search">
                  <label className="field">
                    <span>Nombre o marca</span>
                    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ej. pollo, tortilla, yogurt" />
                  </label>
                  {loading && <p className="source-attribution">Buscando en VITAMATE y USDA…</p>}
                  <div className="food-results">
                    {results.map((food, index) => (
                      <button key={`${food.source}-${food.id ?? food.name}-${index}`} onClick={() => selectCatalogFood(food)}>
                        <span className="food-result-image">{food.imageUrl ? <img src={food.imageUrl} alt="" /> : <IonIcon icon={restaurantOutline} />}</span>
                        <span>
                          <strong>{food.name}</strong>
                          <small>
                            {food.brand ?? (food.source.toLowerCase().includes('usda') ? 'USDA' : food.source.toLowerCase().includes('open_food') ? 'Open Food Facts' : 'VITAMATE')} · porción sugerida {formatFood(food.defaultPortionGrams ?? servingMassInGrams(food.servingSize, food.servingQuantity) ?? 100, units.food)}
                          </small>
                        </span>
                        <b>
                          {food.caloriesPer100g ?? '—'} kcal<small>/100g</small>
                        </b>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              {mode === 'barcode' && (
                <section className="barcode-flow">
                  <BarcodeScanner onDetected={lookupBarcode} />
                  {loading && <p className="scan-status" role="status"><IonSpinner /> Buscando el producto…</p>}
                  {scanIssue && !loading && (
                    <div className="scan-issue" role="alert">
                      <strong>{scanIssue.title}</strong>
                      <p>{scanIssue.body}</p>
                      <div>
                        {scanIssue.retry && <button type="button" onClick={() => void lookupBarcode()}>Intentar de nuevo</button>}
                        <button type="button" onClick={captureLabel}>Escribir datos de la etiqueta</button>
                      </div>
                    </div>
                  )}
                  <label className="field">
                    <span>Número del código</span>
                    <input inputMode="numeric" value={barcode} onChange={(e) => { setBarcode(e.target.value.replace(/\D/g, '')); setScanIssue(null); }} placeholder="7501031311309" />
                  </label>
                  <IonButton expand="block" className="primary-button" disabled={loading} onClick={() => lookupBarcode()}>
                    {loading ? <IonSpinner /> : 'Buscar producto'}
                  </IonButton>
                  <p className="source-attribution">Datos de productos proporcionados en parte por Open Food Facts. Verifica siempre la etiqueta.</p>
                </section>
              )}
              {mode === 'photo' && (
                <section className="photo-flow">
                  {photo && (
                    <div className="photo-picker">
                      <img src={photo} alt="Vista previa del alimento" />
                    </div>
                  )}
                  {isNativeIos ? (
                    <div className="native-photo-actions">
                      <IonButton expand="block" className="primary-button" onClick={() => void chooseNativePhoto('camera')}>
                        <IonIcon slot="start" icon={cameraOutline} />
                        Tomar foto
                      </IonButton>
                      <IonButton expand="block" fill="outline" onClick={() => void chooseNativePhoto('photos')}>
                        Elegir del álbum
                      </IonButton>
                      <label className="text-button">
                        Elegir desde Archivos
                        <input className="sr-only" type="file" accept="image/*" onChange={choosePhoto} />
                      </label>
                    </div>
                  ) : (
                    <label className="photo-picker">
                      {photo ? (
                        <img src={photo} alt="Vista previa del alimento" />
                      ) : (
                        <>
                          <IonIcon icon={cameraOutline} />
                          <strong>Tomar o seleccionar foto</strong>
                          <span>JPG, PNG o WebP · se optimiza antes del análisis</span>
                        </>
                      )}
                      <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={choosePhoto} />
                    </label>
                  )}
                  <IonButton expand="block" className="primary-button" disabled={!photo || loading} onClick={analyzePhoto}>
                    {loading ? <IonSpinner /> : 'Analizar alimento'}
                  </IonButton>
                  <p className="source-attribution">Identificamos el contenido y lo contrastamos con bases nutricionales. Confirma siempre la porción antes de guardar.</p>
                </section>
              )}
              {mode === 'personal' && (
                <section className="personal-foods">
                  <form onSubmit={savePersonal} className="meal-form">
                    {personal.barcode && !editingId && <p className="scan-status">Escribe los datos de una porción, tal como vienen en la etiqueta.</p>}
                    <label className="field">
                      <span>Nombre</span>
                      <input value={personal.name} onChange={(e) => setPersonal({ ...personal, name: e.target.value })} />
                    </label>
                    <label className="field">
                      <span>Porción</span>
                      <input
                        value={personal.servingLabel}
                        onChange={(e) =>
                          setPersonal({
                            ...personal,
                            servingLabel: e.target.value,
                          })
                        }
                      />
                    </label>
                    <div className="form-grid">
                      {(['calories', 'proteinG', 'carbohydratesG', 'fatG', 'fiberG'] as const).map((key) => (
                        <label className="field" key={key}>
                          <span>
                            {
                              {
                                calories: 'Calorías',
                                proteinG: 'Proteína (g)',
                                carbohydratesG: 'Carbohidratos (g)',
                                fatG: 'Grasa (g)',
                                fiberG: 'Fibra (g)',
                              }[key]
                            }
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={personal[key]}
                            onChange={(e) =>
                              setPersonal({
                                ...personal,
                                [key]: e.target.value,
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <IonButton type="submit" expand="block" className="primary-button">
                      {editingId ? 'Actualizar alimento' : 'Guardar alimento'}
                    </IonButton>
                  </form>
                  {snapshot.personalFoods.length > 0 && (
                    <div className="personal-food-list">
                      <h3>Tu preselección</h3>
                      {snapshot.personalFoods.map((food) => (
                        <article key={food.id}>
                          <button
                            onClick={() => selectPersonalFood(food)}
                          >
                            <strong>{food.name}</strong>
                            <span>
                              {food.servingLabel} · {food.calories} kcal
                            </span>
                          </button>
                          <button className="icon-button" aria-label={t`Editar ${food.name}`} onClick={() => editPersonal(food)}>
                            <IonIcon icon={createOutline} />
                          </button>
                          <button className="icon-button" aria-label={t`Eliminar ${food.name}`} onClick={() => setForgetting(food)}>
                            <IonIcon icon={trashOutline} />
                          </button>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </IonModal>
      <IonActionSheet isOpen={Boolean(forgetting)} header={t`¿Eliminar ${forgetting?.name ?? ''} de tus alimentos?`} onDidDismiss={() => setForgetting(null)} buttons={[{ text: 'Eliminar', role: 'destructive', handler: () => { if (forgetting) onDeletePersonalFood(forgetting.id); } }, { text: 'Cancelar', role: 'cancel' }]} />
      <IonModal isOpen={Boolean(editingMeal)} onDidDismiss={() => setEditingMeal(null)}>
        <div className="modal-card nutrition-modal">
          <header>
            <div>
              <p className="eyebrow">Registro manual</p>
              <h2>Editar alimento</h2>
            </div>
            <button className="icon-button" aria-label="Cerrar" onClick={() => setEditingMeal(null)}>
              <IonIcon icon={closeOutline} />
            </button>
          </header>
          {editingMeal && (
            <form
              className="meal-form"
              onSubmit={(event) => {
                event.preventDefault();
                onUpdateMeal(editingMeal.id, editingMeal);
                setEditingMeal(null);
                setMessage('Registro actualizado.');
              }}
            >
              <label className="field">
                <span>Nombre</span>
                <input required value={editingMeal.name} onChange={(event) => setEditingMeal({ ...editingMeal, name: event.target.value })} />
              </label>
              <div className="form-grid">
                <label className="field">
                  <span>Momento</span>
                  <select
                    value={editingMeal.mealType}
                    onChange={(event) =>
                      setEditingMeal({
                        ...editingMeal,
                        mealType: event.target.value as MealType,
                      })
                    }
                  >
                    {Object.entries(TYPES).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Fecha y hora</span>
                  <input
                    type="datetime-local"
                    value={toLocalDateTime(editingMeal.occurredAt)}
                    onChange={(event) =>
                      setEditingMeal({
                        ...editingMeal,
                        occurredAt: new Date(event.target.value).toISOString(),
                      })
                    }
                  />
                </label>
                {(['calories', 'proteinG', 'carbohydratesG', 'fatG'] as const).map((key) => (
                  <label className="field" key={key}>
                    <span>
                      {
                        {
                          calories: 'Calorías',
                          proteinG: 'Proteína (g)',
                          carbohydratesG: 'Carbohidratos (g)',
                          fatG: 'Grasa (g)',
                        }[key]
                      }
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={editingMeal[key]}
                      onChange={(event) =>
                        setEditingMeal({
                          ...editingMeal,
                          [key]: Math.max(0, Number(event.target.value)),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <IonButton type="submit" expand="block" className="primary-button">
                Guardar cambios
              </IonButton>
              <IonButton
                type="button"
                expand="block"
                fill="clear"
                color="danger"
                className="record-delete-button"
                onClick={() => {
                  const gone = snapshot.meals.find(({ id }) => id === editingMeal.id);
                  onDeleteMeal(editingMeal.id);
                  setEditingMeal(null);
                  if (gone) setUndo(() => () => onRestoreMeal(gone));
                  setMessage('Registro eliminado.');
                }}
              >
                <IonIcon slot="start" icon={trashOutline} />
                Eliminar
              </IonButton>
            </form>
          )}
        </div>
      </IonModal>
      <IonToast isOpen={Boolean(message)} message={message} duration={undo ? 5000 : 3000} buttons={undo ? [{ text: 'Deshacer', handler: undo }] : []} onDidDismiss={() => { setMessage(''); setUndo(null); }} />
    </IonPage>
  );
};

/** Lo que de verdad se comió de lo indicado. */
const PORTIONS = [[0.5, 'La mitad'], [0.75, 'Casi todo'], [1, 'Todo'], [1.5, 'De más']] as const;

function MealPlanSlotCard({ slot, selected, managed, onChoose, onUndo }: { slot: DailyMealPlanSlot; selected?: MealEntry; managed: PatientPlan | null; onChoose(index: number, portion: number): void; onUndo(id: string): void }) {
  const [portion, setPortion] = useState(1);
  const pro = slot.authorized ? managed : null;
  const selectedOption = selected ? (slot.authorized ?? slot.options).find((option) => option.id === selected.planOptionId) : undefined;
  const options = slot.authorized ?? slot.options.filter((option, index) => index === 0 || option.id !== slot.options[0].id);
  return (
    <article className={`meal-plan-slot${selected ? ' meal-plan-slot--completed' : ''}`}>
      <header>
        <div>
          <small>{slot.label}</small>
          <strong>{slot.target.calories} kcal</strong>
        </div>
        <span>
          {slot.target.proteinG}g P · {slot.target.carbohydratesG}g C · {slot.target.fatG}g G
        </span>
      </header>
      {selected ? (
        <div className="completed-meal-card">
          <span className="meal-option-image">{selectedOption ? <MealPhoto option={selectedOption} /> : <IonIcon icon={checkmarkCircleOutline} />}</span>
          <div>
            <small>
              <IonIcon icon={checkmarkCircleOutline} /> Comida realizada
            </small>
            <strong>{selected.name}</strong>
            <span>
              {selected.calories} kcal · {selected.proteinG}g P
            </span>
          </div>
          <button onClick={() => onUndo(selected.id)}>Anular elección</button>
        </div>
      ) : (
        <div className="meal-option-grid">
          {options.map((option, index) => {
            return (
              <details className={`meal-option${(slot.authorized ? slot.options[0].id === option.id : slot.selectedOptionIndex === index) ? ' is-selected' : ''}`} key={`${slot.id}-${option.id}-${index}`}>
                <summary>
                  <span className="meal-option-image">
                    <MealPhoto option={option} />
                  </span>
                  <span>
                    <b>
                      {pro ? index === 0 ? 'Indicado' : 'Alternativa autorizada' : t`Opción ${index + 1}`}
                      {(slot.authorized ? slot.options[0].id === option.id : slot.selectedOptionIndex === index) ? ' · en tu semana' : ''}
                    </b>
                    <strong>{option.name}</strong>
                    <small>
                      {option.calories} kcal · {option.proteinG} g P
                    </small>
                    {option.prepMinutes > 0 && <small>
                      <IonIcon icon={timeOutline} /> {option.prepMinutes} min · {RECIPE_LEVEL[option.difficulty]}
                    </small>}
                  </span>
                </summary>
                <div className="meal-option-details">
                  <RecipeContent option={option} />
                  {pro && <div className="pro-portions" role="group" aria-label="Cuánto comiste">{PORTIONS.map(([value, label]) => <button type="button" key={value} aria-pressed={portion === value} onClick={() => setPortion(value)}>{label}</button>)}</div>}
                  <IonButton fill="outline" expand="block" onClick={() => onChoose(index, pro ? portion : 1)}>
                    <IonIcon slot="start" icon={checkmarkCircleOutline} />
                    {pro ? 'Ya lo comí' : 'Elegir y registrar'}
                  </IonButton>
                  {pro && <button type="button" className="text-button" onClick={() => askChange(pro, `${slot.label}: ${option.name}. `)}>Pedir un cambio</button>}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </article>
  );
}

function PendingNumber({ label, value, onChange }: { label: string; value: number; onChange(value: number): void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" min="0" step="0.1" value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
/** La comida pendiente cuyo horario queda más cerca de este momento. */
function likelyMeal(snapshot: VitamateSnapshot, now = new Date()): MealType {
  if (!snapshot.profile) return 'snack';
  const distance = (time: string) => Math.abs(atTime(now, time).getTime() - now.getTime());
  const pending = pendingMeals({ ...snapshot, profile: snapshot.profile }, routineFor(snapshot.profile), now);
  return [...pending].sort((a, b) => distance(a.time) - distance(b.time))[0]?.type ?? 'snack';
}

function toLocalDateTime(value: string): string {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function nutritionPeriod(anchor: Date, mode: PeriodMode): { start: Date; end: Date; label: string } {
  const start = new Date(anchor);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  if (mode === 'day') {
    end.setDate(end.getDate() + 1);
    return {
      start,
      end,
      label: new Intl.DateTimeFormat(uiLocale(), {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        ...(start.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const }),
      }).format(start),
    };
  }
  if (mode === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setDate(end.getDate() + 7);
    const last = new Date(end);
    last.setDate(last.getDate() - 1);
    const firstLabel = dateText(start, { day: 'numeric', month: 'short' });
    const lastLabel = dateText(last, { day: 'numeric', month: 'short', year: 'numeric' });
    return { start, end, label: `${firstLabel} – ${lastLabel}` };
  }
  start.setDate(1);
  end.setTime(start.getTime());
  end.setMonth(end.getMonth() + 1);
  return {
    start,
    end,
    label: dateText(start, { month: 'long', year: 'numeric' }),
  };
}

function shiftPeriod(anchor: Date, mode: PeriodMode, amount: number): Date {
  const next = new Date(anchor);
  if (mode === 'day') next.setDate(next.getDate() + amount);
  else if (mode === 'week') next.setDate(next.getDate() + amount * 7);
  // Desde el día 31, sumar un mes brincaría los de 30.
  else { next.setDate(1); next.setMonth(next.getMonth() + amount); }
  return next;
}
export default Nutricion;
