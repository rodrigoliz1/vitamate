import { errorText } from '../services/errorText';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { IonAlert, IonIcon, IonSpinner } from '@ionic/react';
import { addOutline, arrowForward, cameraOutline, checkmarkCircle, chevronForward, closeCircle, heart, homeOutline, refreshOutline, storefrontOutline, warningOutline } from 'ionicons/icons';
import { dayTotals, dishConflicts, dishOption, favoriteIdOf, FAVORITE_LIMIT, localDateKey, t, uiLocale, type DishProposal, type DishVersion, type FavoriteDish, type MealPlanOption, type MealType, type WeeklyMealPlan } from '@vitamate/domain';
import type { VitamateSnapshot } from '../data/localRepository';
import { pickMedia } from '../media/pick';
import { fitPhotos } from '../services/coachPhotos';
import { adviseDish } from '../services/api';
import { workoutHaptics } from '../services/workoutActivity';
import { Sheet } from '../social/Sheets';
import { SheetFrame, useSubmit } from '../social/ui';
import { menuWithDishes } from '../state/menu';
import { RecipeContent } from './RecipeSheet';

const MOMENTS: Array<[MealType, string]> = [['breakfast', 'Desayuno'], ['lunch', 'Comida'], ['dinner', 'Cena'], ['snack', 'Colación']];
const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const momentName = (type: MealType) => MOMENTS.find(([id]) => id === type)![1];
type SaveDishes = (change: (dishes: FavoriteDish[]) => FavoriteDish[]) => void;

/** Lo que le gusta comer, dentro de su semana. */
export function FavoriteDishes({ snapshot, plan, onSave, onMessage }: { snapshot: VitamateSnapshot; plan: WeeklyMealPlan; onSave: SaveDishes; onMessage(text: string): void }) {
  const [open, setOpen] = useState<'new' | FavoriteDish | null>(null);
  const dishes = snapshot.favoriteDishes;
  return <section className="favorite-dishes">
    <header><h2>Tus platillos favoritos</h2><p>Dinos qué te gusta comer. Te proponemos una versión que quepa en tu meta o acomodamos la original una vez por semana.</p></header>
    {dishes.length > 0 && <div className="settings-group">{dishes.map((dish) => { const version = dish.choice === 'alternative' && dish.alternative ? dish.alternative : dish.original; return <button type="button" key={dish.id} className="favorite-row" onClick={() => setOpen(dish)}>
      <i aria-hidden="true"><IonIcon icon={heart} /></i><span><strong>{version.name}</strong><small>{dish.choice === 'none' ? 'Guardado, fuera del plan' : `${t`${DAYS[dish.weekday]}`} · ${t`${momentName(dish.mealType)}`}${dish.choice === 'original' && dish.place ? ` · ${dish.place}` : ''}`}</small></span><IonIcon icon={chevronForward} /></button>; })}</div>}
    {dishes.length < FAVORITE_LIMIT && <button type="button" className="pill-button is-wide favorite-add" onClick={() => setOpen('new')}><IonIcon icon={addOutline} />Agregar un platillo</button>}
    <Sheet open={open !== null} onClose={() => setOpen(null)}>{open && <DishSheet dish={open === 'new' ? null : open} snapshot={snapshot} plan={plan} onSave={onSave} onClose={() => setOpen(null)} onDone={(text) => { setOpen(null); onMessage(text); }} />}</Sheet>
  </section>;
}

function DishSheet({ dish, snapshot, plan, onSave, onClose, onDone }: { dish: FavoriteDish | null; snapshot: VitamateSnapshot; plan: WeeklyMealPlan; onSave: SaveDishes; onClose(): void; onDone(text: string): void }) {
  const profile = snapshot.profile!;
  const [name, setName] = useState(dish?.name ?? '');
  const [place, setPlace] = useState(dish?.place ?? '');
  const [recipe, setRecipe] = useState(dish?.recipe ?? '');
  const [photo, setPhoto] = useState('');
  const [mealType, setMealType] = useState<MealType>(dish?.mealType ?? 'lunch');
  const [proposal, setProposal] = useState<DishProposal | null>(dish ? { original: dish.original, alternative: dish.alternative, conflicts: dishConflicts(profile, dish.original) } : null);
  const [choice, setChoice] = useState<'original' | 'alternative' | null>(dish && dish.choice !== 'none' ? dish.choice : null);
  const [removing, setRemoving] = useState(false);
  const seen = useRef<string[]>(dish?.alternative ? [dish.alternative.name] : []);
  const id = useRef(dish?.id ?? crypto.randomUUID());
  const { busy, error, submit, setError } = useSubmit();
  const slots = plan.days.flatMap((day) => day.plan.meals).filter((slot) => slot.mealType === mealType);
  const aim = slots[0]?.target ?? plan.days[0]?.plan.meals[0]?.target;

  const ask = (again = false) => submit(async () => {
    if (!aim) throw new Error('Completa tus metas para que podamos acomodar este platillo en tu plan.');
    if (again && proposal?.alternative) seen.current = [...seen.current, proposal.alternative.name].slice(-8);
    const next = await adviseDish({
      locale: uiLocale() === 'en-US' ? 'en-US' : 'es-MX', name: name.trim(), place: place.trim(), recipe: recipe.trim(), ...(photo ? { photo } : {}), mealType,
      aim: { calories: aim.calories, proteinG: aim.proteinG, carbohydratesG: aim.carbohydratesG, fatG: aim.fatG },
      allergies: profile.allergies ?? [], dislikes: profile.dislikedFoods ?? [], dietaryPattern: profile.dietaryPattern, cookingLevel: profile.cookingLevel, minutes: profile.availableCookingMinutes ?? 30, avoid: seen.current,
    });
    // Al pedir otra idea, lo que ya se calculó del original no cambia.
    setProposal(again && proposal ? { ...next, original: proposal.original, conflicts: proposal.conflicts } : next);
    workoutHaptics.done();
  });
  const attach = async () => { try { const [item] = await pickMedia({ source: 'photos' }); if (item) setPhoto((await fitPhotos([item.url]))[0]); } catch (reason) { setError(errorText(reason, 'No pudimos abrir esa foto. Prueba con otra.')); } };
  const build = (weekday: number, kind: FavoriteDish['choice'], moment = mealType): FavoriteDish => ({ id: id.current, createdAt: dish?.createdAt ?? new Date().toISOString(), name: name.trim(), place: place.trim(), recipe: recipe.trim(), mealType: moment, weekday, choice: kind, original: proposal!.original, alternative: proposal!.alternative });
  const save = (next: FavoriteDish, text: string) => { onSave((dishes) => dishes.some((item) => item.id === next.id) ? dishes.map((item) => item.id === next.id ? next : item) : [...dishes, next]); workoutHaptics.done(); onDone(text); };

  if (!proposal) return <SheetFrame title="¿Qué te gusta comer?" onClose={onClose}><form onSubmit={(event: FormEvent) => { event.preventDefault(); void ask(); }}>
    <label className="field"><span>Platillo</span><input value={name} maxLength={120} autoFocus required placeholder="Pizza de pepperoni" onChange={(event) => setName(event.target.value)} /></label>
    <label className="field"><span>¿De dónde es?</span><input value={place} maxLength={80} placeholder="El lugar, o vacío si es de casa" onChange={(event) => setPlace(event.target.value)} /></label>
    <label className="field"><span>Tu receta o cómo la pides</span><textarea rows={3} value={recipe} maxLength={2_000} placeholder="Opcional. Mientras más sepamos, mejor el cálculo." onChange={(event) => setRecipe(event.target.value)} /></label>
    <button type="button" className="dish-photo" onClick={() => photo ? setPhoto('') : void attach()}>{photo ? <img src={photo} alt="" /> : <IonIcon icon={cameraOutline} />}<span>{photo ? 'Quitar la foto' : 'Agregar una foto de la receta o del platillo'}</span></button>
    <fieldset><legend>¿En qué momento lo comes?</legend><Chips options={MOMENTS} value={mealType} onChange={(next) => setMealType(next)} /></fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="submit" className="pill-button is-primary is-wide" disabled={busy || name.trim().length < 2}>{busy ? <><IonSpinner /> Buscando una buena versión…</> : 'Ver opciones'}</button></form></SheetFrame>;

  if (choice) return <PlaceDish kind={choice} build={build} initial={dish?.weekday} moment={mealType} snapshot={snapshot} plan={plan} saved={Boolean(dish)} onMoment={setMealType} onBack={() => setChoice(null)} onClose={onClose} onSave={(next) => save(next, t`${dishOption(next, choice, Infinity).name} ya está en tu semana. Las demás comidas de ese día se ajustaron.`)} onRemove={dish ? () => setRemoving(true) : undefined}>
    <Remove open={removing} onCancel={() => setRemoving(false)} onRemove={() => { onSave((dishes) => dishes.filter((item) => item.id !== dish!.id)); onDone('Lo quitamos de tus favoritos y tu menú volvió a acomodarse.'); }} /></PlaceDish>;

  const { original, alternative, conflicts } = proposal;
  const less = alternative ? original.calories - alternative.calories : 0;
  return <SheetFrame title={alternative ? 'Tenemos una propuesta' : 'Esto lleva tu platillo'} onClose={onClose}>
    {alternative && <article className="dish-card is-pick"><header><small>Versión VITAMATE</small><h3>{alternative.name}</h3></header><p>{alternative.note}</p><DishFacts version={alternative} less={less} protein={alternative.proteinG - original.proteinG} />
      <details><summary>Ver receta</summary><RecipeContent option={dishOption(build(0, 'alternative'), 'alternative', Infinity)} /></details>
      <div className="dish-actions"><button type="button" className="pill-button is-primary is-wide" disabled={busy} onClick={() => { workoutHaptics.tap(); setChoice('alternative'); }}>Me gusta, agrégala</button><button type="button" className="pill-button is-wide" disabled={busy} onClick={() => void ask(true)}>{busy ? <IonSpinner /> : <IonIcon icon={refreshOutline} />}Otra idea</button></div></article>}
    <article className="dish-card"><header><small><IonIcon icon={place.trim() ? storefrontOutline : homeOutline} />{place.trim() || 'Tu receta'}</small><h3>{original.name}</h3></header>{original.note && <p>{original.note}</p>}<DishFacts version={original} />
      {conflicts.length > 0 ? <p className="dish-alert"><IonIcon icon={warningOutline} />{t`No la agregamos a tu plan: puede llevar ${conflicts.join(', ')}, que está en tus alergias.`}</p>
        : <button type="button" className="pill-button is-wide" disabled={busy} onClick={() => { workoutHaptics.tap(); setChoice('original'); }}>{place.trim() ? 'No, quiero la de ese lugar' : 'No, quiero la mía'}<IonIcon icon={arrowForward} /></button>}</article>
    {error && <p className="form-error" role="alert">{error}</p>}
    <p className="dish-note">Son valores estimados para una porción normal. Nada cambia en tu plan hasta que lo confirmes.</p>
    {!dish && <button type="button" className="text-button" disabled={busy} onClick={() => save(build(4, 'none'), 'Guardado en tus favoritos.')}>Sólo guardarlo por ahora</button>}
  </SheetFrame>;
}

const Remove = ({ open, onCancel, onRemove }: { open: boolean; onCancel(): void; onRemove(): void }) => <IonAlert isOpen={open} onDidDismiss={onCancel} header="¿Quitar de tus favoritos?" message="Las comidas de los días que faltan vuelven a tu menú normal." buttons={[{ text: 'Cancelar', role: 'cancel' }, { text: 'Quitar', role: 'destructive', handler: onRemove }]} />;

function DishFacts({ version, less = 0, protein = 0 }: { version: DishVersion; less?: number; protein?: number }) {
  return <><dl className="dish-facts"><div><dt>Energía</dt><dd>{version.calories} kcal</dd></div><div><dt>Proteína</dt><dd>{version.proteinG} g</dd></div><div><dt>Carbos</dt><dd>{version.carbohydratesG} g</dd></div><div><dt>Grasas</dt><dd>{version.fatG} g</dd></div></dl>
    {(less >= 40 || protein >= 4) && <p className="dish-saves"><IonIcon icon={checkmarkCircle} />{[less >= 40 ? t`${less} kcal menos` : '', protein >= 4 ? t`${protein} g más de proteína` : ''].filter(Boolean).join(' · ')}</p>}</>;
}

function Chips<Value extends string>({ options, value, onChange }: { options: ReadonlyArray<readonly [Value, string]>; value: Value; onChange(value: Value): void }) {
  return <div className="dish-chips">{options.map(([id, label]) => <button type="button" key={id} className={id === value ? 'is-active' : ''} aria-pressed={id === value} onClick={() => { workoutHaptics.tap(); onChange(id); }}>{label}</button>)}</div>;
}

/** Elegir el día y ver, antes de aceptar, cómo queda. */
function PlaceDish({ kind, build, initial, moment, snapshot, plan, saved, onMoment, onBack, onClose, onSave, onRemove, children }: { kind: 'original' | 'alternative'; build(weekday: number, kind: FavoriteDish['choice'], moment?: MealType): FavoriteDish; initial?: number; moment: MealType; snapshot: VitamateSnapshot; plan: WeeklyMealPlan; saved: boolean; onMoment(type: MealType): void; onBack(): void; onClose(): void; onSave(dish: FavoriteDish): void; onRemove?(): void; children: React.ReactNode }) {
  const today = localDateKey();
  const others = snapshot.favoriteDishes.filter(({ id }) => id !== build(0, kind).id);
  // Viernes, o el primer día que falta sin otro antojo.
  const [weekday, setWeekday] = useState(() => initial ?? [4, 5, 6, 3, 2, 1, 0].find((index) => plan.days[index]?.dateKey > today && !others.some((dish) => dish.choice !== 'none' && dish.weekday === index)) ?? 4);
  const dish = build(weekday, kind, moment);
  const key = `${weekday}:${moment}:${kind}`;
  const { before, after } = useMemo(() => {
    const day = plan.days[weekday];
    const next = menuWithDishes(snapshot.profile!, snapshot.nutritionTarget, snapshot.mealPlans, snapshot.meals, [...others, dish]);
    return { before: day, after: next?.days[weekday] ?? day };
  }, [key, plan, snapshot]);
  const past = before.dateKey < today;
  const chosen = (option: { options: MealPlanOption[]; selectedOptionIndex: number }) => option.options[option.selectedOptionIndex ?? 0];
  const mine = after.plan.meals.map(chosen).find((option) => favoriteIdOf(option) === dish.id);
  const total = dayTotals(after);
  const goal = after.plan.target?.calories;
  return <SheetFrame title="Tu semana con este platillo" onClose={onClose}>
    <fieldset><legend>¿Qué día?</legend><div className="dish-days">{DAYS.map((day, index) => <button type="button" key={day} className={index === weekday ? 'is-active' : ''} aria-pressed={index === weekday} aria-label={day} onClick={() => { workoutHaptics.tap(); setWeekday(index); }}>{t`${day}`.slice(0, 3)}</button>)}</div></fieldset>
    <fieldset><legend>¿En qué momento?</legend><Chips options={MOMENTS} value={moment} onChange={onMoment} /></fieldset>
    {mine?.portion && !past && <p className="dish-portion"><IonIcon icon={heart} /><span><strong>{t`Te toca ${mine.portion}`}</strong><small>{mine.calories < Math.round((kind === 'alternative' && dish.alternative ? dish.alternative : dish.original).calories * .97) ? 'Ajustamos la porción para que el día siga en tu meta.' : 'La porción completa cabe en tu día.'}</small></span></p>}
    {past || !mine ? <p className="dish-note">{past ? t`El ${t`${DAYS[weekday]}`.toLowerCase()} de esta semana ya pasó: empieza la próxima.` : 'Hoy ya registraste esa comida: empieza la próxima semana.'}</p> : <div className="dish-preview"><h3>{t`Así queda tu ${t`${DAYS[weekday]}`.toLowerCase()}`}</h3>
      <ul>{after.plan.meals.map((slot, index) => { const option = chosen(slot); const old = chosen(before.plan.meals[index]); return <li key={slot.id} className={favoriteIdOf(option) === dish.id ? 'is-mine' : ''}><span><small>{slot.label}</small><strong>{option.name}</strong></span><b translate="no">{option.calories !== old.calories && <s>{old.calories}</s>}{option.calories} kcal</b></li>; })}</ul>
      <p><strong>{total.calories} kcal</strong>{goal ? t` de ${goal} · ${total.proteinG} g de proteína` : ''}</p></div>}
    <p className="dish-note">{kind === 'original' && dish.place ? 'Va una vez por semana. No se suma a tu lista del súper porque se compra hecho.' : 'Va una vez por semana y sus ingredientes entran a tu lista del súper.'}</p>
    <button type="button" className="pill-button is-primary is-wide" onClick={() => onSave(dish)}>{saved ? 'Guardar cambios' : 'Agregar a mi plan'}</button>
    <button type="button" className="text-button" onClick={onBack}>{saved ? 'Cambiar de versión' : 'Volver a las opciones'}</button>
    {onRemove && <button type="button" className="text-button is-danger" onClick={onRemove}><IonIcon icon={closeCircle} />Quitar de mis favoritos</button>}{children}
  </SheetFrame>;
}
