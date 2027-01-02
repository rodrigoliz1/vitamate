import { errorText } from './services/errorText';
import { keepLocal } from './services/keep';
import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Redirect, Route, useLocation } from 'react-router-dom';
import { IonApp, IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs, setupIonicReact, useIonViewWillEnter } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { barbell, chatbubbles, home, lockClosed, people, restaurant } from 'ionicons/icons';
import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';
import '@vitamate/design-tokens/index.css';
import { ageOnDate, METRIC_UNITS, type UserProfile, t, uiLocale, weeklyMealPlanForDate } from '@vitamate/domain';
import { fromProfessional } from '@vitamate/domain/pro';
import { useManagedSnapshot, usePro } from './pro/usePro';
import { useToday } from './state/today';
import { Onboarding } from './components/Onboarding';
import { SignupJourney } from './components/SignupJourney';
import { PlanSelection } from './components/PlanSelection';
import { CloudUnreachable } from './components/CloudUnreachable';
import { BrandMark } from './components/BrandMark';
import { Avatar } from './social/ui';
import { DailyPhrase } from './components/DailyPhrase';
import { PremiumGate } from './components/PremiumGate';
import { SubscriptionModal } from './components/SubscriptionModal';
import { SubscriptionCelebration } from './components/SubscriptionCelebration';
import { PromoTrialModal, type PromoTrialNotice } from './components/PromoTrialModal';
import { BrandSplash } from './brand/BrandSplash';
import type { BillingEntitlement } from './services/api';
import { useLanguagePreference } from './state/language';
import { Celebration } from './components/Celebration';
import { Flame } from './components/Medal';
import { UnitsProvider } from './state/units';
import { Tour } from './tour/Tour';
import { PermissionSetup, permissionsWaiting } from './components/Permissions';
import { TOUR, tourSteps, TOUR_VERSION, type TourStep } from './tour/steps';
import { useAchievements } from './state/useAchievements';
import { useWatch } from './state/useWatch';
import { useWidgets } from './state/useWidgets';
import { widgetsAvailable } from './services/widgets';
import { useThemePreference } from './state/theme';
import Ajustes from './pages/Ajustes';
import Logros from './pages/Logros';
import Coach from './pages/Coach';
import Cuenta from './pages/Cuenta';
import Entrenar from './pages/Entrenar';
import Hoy from './pages/Hoy';
import Nutricion from './pages/Nutricion';
import PlanSemanal from './pages/PlanSemanal';
import Progreso from './pages/Progreso';
import PastilleroPage from './pages/Pastillero';
import Recordatorios from './pages/Recordatorios';
import { usePills } from './state/usePills';
import Social from './pages/Social';
import { ChatPage, ChatsPage } from './social/Chats';
import { ChatRequestsPage, FriendRequestsPage } from './social/Requests';
import { Navigator } from './components/Navigator';
import { LiveLayer } from './live/Layer';
import { CallLayer } from './social/CallLayer';
import { Offline } from './components/Offline';
import { NoticeBanner, NoticesPage } from './social/Notices';
import './pro/pro.css';
import { HabitsPage } from './care/Habits';
import './care/care.css';
import { GalleryHost } from './media/Gallery';
import { ShareHost } from './media/ShareHost';
import { LeaveSheet } from './social/Links';
import { SearchPage } from './social/Search';
import { HashtagPage } from './social/Hashtags';
import { ProfilePage } from './social/Profile';
import { ThreadPage } from './social/Thread';
import { MomentsPage } from './social/Moments';
import { MentionPage, SavedPage } from './social/Mentions';
import { UsernameGate } from './components/UsernameGate';
import { useSocial } from './state/useSocial';
import { MiniPlayer } from './soul/MiniPlayer';
import { ActiveWorkoutBar } from './components/ActiveWorkoutBar';
import { allowTables, forgetCoins, syncCoins } from './services/coins';
import { syncWorkoutActivity } from './services/workoutActivity';
import { PRO_OPEN } from './pro/open';
import { tapTab } from './services/tabTop';
import { useVitamate } from './state/useVitamate';
import { useCycle } from './state/useCycle';
import { usePrivate } from './state/usePrivate';
import { useCoachWeek } from './state/useCoachWeek';
import { Recover } from './components/Recover';
import { bringPages, later } from './components/later';
import { glide } from './components/glide';
import { warmSocial } from './social/warm';
import type { NewActivity } from './social/ActivityForm';
import './App.css';
import './features.css';
import './native.css';
import './social/social.css';
import './media/media.css';
import './media/gallery.css';
import './social/together.css';
import './social/archive.css';
import './pages/calendario.css';
import './pages/pills.css';
import { UpdateGate } from './components/UpdateGate';
import { Capacitor } from '@capacitor/core';
import { RUN_PAGES } from './vitarun/names';
import './cycle/entry.css';
import './wide.css';

// Lo que no se abre en cada visita se descarga aparte.
const MyProsPage = later(() => import('./pro/Mine').then((m) => m.MyProsPage));
const MyProPage = later(() => import('./pro/Mine').then((m) => m.MyProPage));
const ProWorkPage = later(() => import('./pro/Work').then((m) => m.ProWorkPage));
const ProPatientPage = later(() => import('./pro/Work').then((m) => m.ProPatientPage));
const AdsPage = later(() => import('./shop/Ads').then((m) => m.AdsPage));
const CartPage = later(() => import('./shop/Orders').then((m) => m.CartPage));
const OrderPage = later(() => import('./shop/Orders').then((m) => m.OrderPage));
const OrdersPage = later(() => import('./shop/Orders').then((m) => m.OrdersPage));
const SellPage = later(() => import('./shop/Sell').then((m) => m.SellPage));
const ProductPage = later(() => import('./shop/Shop').then((m) => m.ProductPage));
const LiveLink = later(() => import('./live/Rail').then((m) => m.LiveLink));
const ShopAccountPage = later(() => import('./shop/Account').then((m) => m.ShopAccountPage));
const SavedProductsPage = later(() => import('./shop/Account').then((m) => m.SavedProductsPage));
const ShopPage = later(() => import('./shop/Shop').then((m) => m.ShopPage));
const StorePage = later(() => import('./shop/Shop').then((m) => m.StorePage));
const MeetPage = later(() => import('./social/Meet').then((m) => m.MeetPage));
const ReelsPage = later(() => import('./social/Reels').then((m) => m.ReelsPage));
const QuitPage = later(() => import('./care/QuitPage').then((m) => m.QuitPage));
const LessonPage = later(() => import('./learn/Reader').then((m) => m.LessonPage));
const LearnHome = later(() => import('./vitalearn/Home').then((x) => x.LearnHome));
const AcademyPage = later(() => import('./vitalearn/Home').then((x) => x.AcademyPage));
const CoursePage = later(() => import('./vitalearn/Home').then((x) => x.CoursePage));
const PlayPage = later(() => import('./vitalearn/Play').then((x) => x.PlayPage));
const ProgressPage = later(() => import('./vitalearn/More').then((x) => x.ProgressPage));
const LeaguePage = later(() => import('./vitalearn/More').then((x) => x.LeaguePage));
const LearnSettingsPage = later(() => import('./vitalearn/More').then((x) => x.LearnSettingsPage));
const CardsPage = later(() => import('./vitalearn/More').then((x) => x.CardsPage));
const CertificatePage = later(() => import('./vitalearn/More').then((x) => x.CertificatePage));
const LingoHome = later(() => import('./vitalingo/Home').then((x) => x.LingoHome));
const LingoLanguages = later(() => import('./vitalingo/Home').then((x) => x.LingoLanguages));
const LingoPlay = later(() => import('./vitalingo/Play').then((x) => x.LingoPlay));
const LingoGuide = later(() => import('./vitalingo/More').then((x) => x.LingoGuide));
const LingoLeague = later(() => import('./vitalingo/More').then((x) => x.LingoLeague));
const LingoShop = later(() => import('./vitalingo/More').then((x) => x.LingoShop));
const LingoProfilePage = later(() => import('./vitalingo/More').then((x) => x.LingoProfilePage));
const LingoWords = later(() => import('./vitalingo/More').then((x) => x.LingoWords));
const LingoVerbs = later(() => import('./vitalingo/More').then((x) => x.LingoVerbs));
const LingoWidgetSync = React.lazy(() => import('./vitalingo/widget'));
const LingoTalk = later(() => import('./vitalingo/Talk').then((x) => x.LingoTalk));
const LingoStories = later(() => import('./vitalingo/Talk').then((x) => x.LingoStories));
const SoulHome = later(() => import('./soul/Home').then((x) => x.SoulHome));
const SoulSettings = later(() => import('./soul/Home').then((x) => x.SoulSettings));
const BreathePage = later(() => import('./soul/Calm').then((x) => x.BreathePage));
const PausePage = later(() => import('./soul/Calm').then((x) => x.PausePage));
const SoundsPage = later(() => import('./soul/Calm').then((x) => x.SoundsPage));
const SleepPage = later(() => import('./soul/Calm').then((x) => x.SleepPage));
const DiaryPage = later(() => import('./soul/Diary').then((x) => x.DiaryPage));
const MorningPage = later(() => import('./soul/Moment').then((x) => x.MorningPage));
const EveningPage = later(() => import('./soul/Moment').then((x) => x.EveningPage));
const PathPage = later(() => import('./soul/Path').then((x) => x.PathPage));
const CountPage = later(() => import('./soul/Path').then((x) => x.CountPage));
const RosaryPage = later(() => import('./soul/Path').then((x) => x.RosaryPage));
const RunPage = later(() => import('./vitarun/pages').then((x) => x.RunPage));
/** Mientras se graba una actividad nada tapa la pantalla: los trofeos esperan al final. */
function OffRun({ children }: { children: React.ReactNode }) { return useLocation().pathname === '/vitarun/en-vivo' ? null : <>{children}</>; }
const RunHost = React.lazy(() => import('./vitarun/Host').then((x) => ({ default: x.RunHost })));
const ModerationPage = later(() => import('./social/Moderation').then((m) => m.ModerationPage));
const ArchivePage = later(() => import('./social/Archive').then((m) => m.ArchivePage));
const GamesPage = later(() => import('./games/Hub').then((m) => m.GamesPage));
const CoinsPage = later(() => import('./games/Coins').then((m) => m.CoinsPage));
const GamePage = later(() => import('./games/Hub').then((m) => m.GamePage));
const SoloPage = later(() => import('./games/Play').then((m) => m.SoloPage));
const SchoolPage = later(() => import('./games/School').then((m) => m.SchoolPage));
const ReviewPage = later(() => import('./games/School').then((m) => m.ReviewPage));
const ChessLessonPage = later(() => import('./games/School').then((m) => m.ChessLessonPage));
const MatchPage = later(() => import('./games/Play').then((m) => m.MatchPage));
const CyclePage = later(() => import('./cycle/Page').then((m) => m.CyclePage));
const CycleSettingsPage = later(() => import('./cycle/Settings').then((m) => m.CycleSettingsPage));
const CalendarioPage = later(() => import('./pages/Calendario').then((m) => m.CalendarioPage));

// El teclado lo gobierna nativePlatform.ts; la ayuda de Ionic sumaría un segundo desplazamiento.
setupIonicReact({ mode: 'ios', scrollAssist: false, scrollPadding: false, inputBlurring: false, navAnimation: glide });

const pendingProfileStorageKey = 'vitamate.pending-signup-profile.v1';
const pendingEmailStorageKey = 'vitamate.pending-signup-email.v1';

function initialPendingProfile(): UserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(pendingProfileStorageKey);
    return value ? (JSON.parse(value) as UserProfile) : null;
  } catch {
    return null;
  }
}

function initialPendingEmail(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(pendingEmailStorageKey);
}

const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  return <><Recover onFail={() => setReady(true)}><AppContent onReady={setReady} splashGone={splashGone} /></Recover><BrandSplash ready={ready} onGone={setSplashGone} /></>;
};

/** Al volver a una pantalla se dibuja otra vez: la hora o lo guardado en el teléfono pudo cambiar mientras estaba detrás. */
const Kept = ({ render }: { render(): React.ReactNode }) => {
  const entered = useRef(false);
  const [, redraw] = useState(0);
  useIonViewWillEnter(() => { if (entered.current) startTransition(() => redraw((count) => count + 1)); entered.current = true; });
  return <>{render()}</>;
};
/** Cambiar de pantalla no vuelve a dibujar las que quedaron abiertas detrás: sólo se dibujan si cambian sus datos o al entrar. */
const still = (render: () => React.ReactNode) => { let page: React.ReactNode; return () => (page ??= <Kept render={render} />); };

const AppContent: React.FC<{ onReady(ready: boolean): void; splashGone: boolean }> = ({ onReady, splashGone }) => {
  const own = useVitamate();
  const pro = usePro(own.cloud.userId, own.cloud.snapshotReady);
  const day = useToday();
  // Con un plan profesional vigente toda la app lo muestra; el propio sigue guardado debajo y es el único que se sincroniza.
  const snapshot = useManagedSnapshot(own.snapshot, pro, day);
  const managedKinds = useMemo(() => (['nutrition', 'training'] as const).filter((kind) => pro.managed[kind]), [pro.managed]);
  const actions: typeof own = {
    ...own, snapshot,
    selectMealPlanOption: (slotId, index) => { const option = fromProfessional(slotId) ? weeklyMealPlanForDate(snapshot.mealPlans)?.days.flatMap(({ plan }) => plan.meals).find(({ id }) => id === slotId)?.options[index] : null; if (option) pro.choose(slotId, option.id); else if (!fromProfessional(slotId)) own.selectMealPlanOption(slotId, index); },
    // Sólo se puede pasar a una opción que el profesional autorizó; cualquier otra se pide, no se cambia.
    replaceMealPlanOption: (slotId, option) => { if (fromProfessional(slotId)) { if (fromProfessional(option.id)) pro.choose(slotId, option.id); } else own.replaceMealPlanOption(slotId, option); },
  };
  const [theme, setTheme] = useThemePreference();
  const [language, setLanguage] = useLanguagePreference();
  // La cuenta recuerda el idioma en uso para que VITACOACH y los avisos respondan igual.
  const locale = uiLocale();
  const storedLocale = snapshot.profile?.locale;
  useEffect(() => { if (storedLocale && storedLocale !== locale) actions.setLocale(locale); }, [storedLocale, locale, actions.setLocale]);
  // Las mesas con fichas son para mayores de edad, y no se le enseñan a quien está dejando las apuestas.
  const grown = ageOnDate(snapshot.profile?.dateOfBirth ?? '') >= 18;
  const quitting = snapshot.quits.some(({ kind, endedAt }) => kind === 'gambling' && !endedAt);
  useEffect(() => allowTables(grown && !quitting), [grown, quitting]);
  // Lo registrado tarda unos segundos en llegar a la cuenta; después se revisa si ganó VITACOINS.
  const coinsFor = actions.cloud.snapshotReady ? actions.cloud.userId : null;
  const logged = `${snapshot.meals.length}:${snapshot.workoutSessions.length}:${snapshot.sleepEntries.length}:${snapshot.weightEntries.length}`;
  useEffect(() => { if (!coinsFor) return undefined; void syncCoins(); return forgetCoins; }, [coinsFor]);
  useEffect(() => { if (!coinsFor) return undefined; const timer = window.setTimeout(() => void syncCoins(true), 7_000); return () => window.clearTimeout(timer); }, [coinsFor, logged]);
  const [pendingProfile, setPendingProfile] = useState<UserProfile | null>(initialPendingProfile);
  const [pendingRegistrationEmail, setPendingRegistrationEmail] = useState<string | null>(initialPendingEmail);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [celebration, setCelebration] = useState<BillingEntitlement | null>(null);
  const [promoNotice, setPromoNotice] = useState<PromoTrialNotice | null>(null);
  const [promoPresentation, setPromoPresentation] = useState<{ key: string; storage: 'session' | 'local' } | null>(null);
  const [promoError, setPromoError] = useState('');
  const handledCheckout = useRef<string | null>(null);
  const handledVoiceCheckout = useRef<string | null>(null);
  useEffect(() => {
    if (actions.cloud.sessionReady && !actions.cloud.email) void syncWorkoutActivity(null);
  }, [actions.cloud.sessionReady, actions.cloud.email]);
  useEffect(() => {
    const cloudEmail = actions.cloud.email?.trim().toLocaleLowerCase('es-MX');
    if (!cloudEmail || !actions.cloud.snapshotReady || !pendingProfile || cloudEmail !== pendingRegistrationEmail) return;
    if (!snapshot.profile) actions.completeOnboarding(pendingProfile);
    window.localStorage.removeItem(pendingProfileStorageKey);
    window.localStorage.removeItem(pendingEmailStorageKey);
    setPendingProfile(null);
    setPendingRegistrationEmail(null);
  }, [actions.cloud.email, actions.cloud.snapshotReady, actions.completeOnboarding, pendingProfile, pendingRegistrationEmail, snapshot.profile]);
  useEffect(() => {
    if (!actions.cloud.email) return;
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get('checkout');
    const sessionId = params.get('session_id');
    const key = `${checkout ?? ''}:${sessionId ?? ''}`;
    if (!checkout || handledCheckout.current === key) return;
    handledCheckout.current = key;
    // El estado se escribe de inmediato para que cancelar o completar Checkout
    // nunca reinicie al cuestionario al volver de Stripe.
    actions.completePlanSelection();
    const clearCheckoutUrl = () => window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    if (checkout === 'cancelled') {
      clearCheckoutUrl();
      return;
    }
    if (checkout !== 'success') return;
    let cancelled = false;
    const confirm = async () => {
      if (!sessionId) {
        // Compatibilidad con sesiones creadas antes de incluir session_id en
        // success_url: el webhook puede haber proyectado el acceso mientras
        // la persona estaba en Stripe.
        const entitlement = await actions.refreshBilling();
        if (!cancelled && entitlement?.plan === 'premium' && ['active', 'trialing'].includes(entitlement.status)) {
          setCelebration(entitlement);
        }
        clearCheckoutUrl();
        return;
      }
      for (let attempt = 0; attempt < 5 && !cancelled; attempt += 1) {
        try {
          const result = await actions.reconcileCheckout(sessionId);
          if (result.entitlement.plan === 'premium' && ['active', 'trialing'].includes(result.entitlement.status)) {
            if (!cancelled) setCelebration(result.entitlement);
            clearCheckoutUrl();
            return;
          }
        } catch {
          // El webhook puede llegar unos segundos después; reintentamos la
          // consulta firmada al servidor antes de mostrar cualquier estado.
        }
        await new Promise((resolve) => window.setTimeout(resolve, 900 * (attempt + 1)));
      }
      if (!cancelled) {
        const entitlement = await actions.refreshBilling();
        if (entitlement?.plan === 'premium' && ['active', 'trialing'].includes(entitlement.status)) {
          setCelebration(entitlement);
        }
      }
      clearCheckoutUrl();
    };
    void confirm();
    return () => {
      cancelled = true;
    };
  }, [actions.cloud.email, actions.completePlanSelection, actions.reconcileCheckout, actions.refreshBilling]);
  useEffect(() => {
    if (!actions.cloud.email) return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get('voice_topup');
    const sessionId = params.get('session_id');
    const key = `${status ?? ''}:${sessionId ?? ''}`;
    if (!status || handledVoiceCheckout.current === key) return;
    handledVoiceCheckout.current = key;
    const clear = () => window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    if (status === 'cancelled' || !sessionId) {
      clear();
      return;
    }
    void actions
      .reconcileVoiceCheckout(sessionId)
      .then(clear)
      .catch(() => undefined);
  }, [actions.cloud.email, actions.reconcileVoiceCheckout]);
  useEffect(() => {
    const userId = actions.cloud.userId;
    if (!userId || !snapshot.profile || !snapshot.planSelectionCompleted || actions.billing.promoTrial) return;
    let cancelled = false;
    let timer: number | undefined;
    let attempt = 0;
    const delays = [250, 1_000, 2_500];
    const retry = () => {
      timer = window.setTimeout(() => {
        void actions.refreshBilling().finally(() => {
          attempt += 1;
          if (!cancelled && attempt < delays.length) retry();
        });
      }, delays[attempt]);
    };
    retry();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [actions.billing.promoTrial, actions.cloud.userId, actions.refreshBilling, snapshot.planSelectionCompleted, snapshot.profile]);
  useEffect(() => {
    const promo = actions.billing.promoTrial;
    const userId = actions.cloud.userId;
    if (!userId || !snapshot.profile || !snapshot.planSelectionCompleted || !promo || promoNotice || subscriptionOpen || celebration) return;

    let notice: PromoTrialNotice | null = null;
    let storage: 'session' | 'local' = 'session';
    let key = '';
    if (promo.state === 'available' && promo.eligible) {
      notice = 'gift';
      key = `vitamate.promo.gift:v2:${userId}`;
    } else if (promo.state === 'active' && promo.endsAt) {
      const remainingCalendarDays = calendarDaysUntil(promo.endsAt);
      if (remainingCalendarDays === 2) notice = 'two_days';
      else if (remainingCalendarDays === 1) notice = 'one_day';
      else if (remainingCalendarDays === 0) notice = 'today';
      storage = 'local';
      key = notice ? `vitamate.promo.reminder:${userId}:${promo.endsAt}:${notice}` : '';
    } else if (promo.state === 'expired' && !actions.billing.isPremium) {
      notice = 'expired';
      key = `vitamate.promo.expired:${userId}:${promo.endsAt ?? 'used'}`;
    }
    const targetStorage = storage === 'local' ? window.localStorage : window.sessionStorage;
    if (!notice || !key || targetStorage.getItem(key)) return;
    setPromoError('');
    setPromoPresentation({ key, storage });
    setPromoNotice(notice);
  }, [actions.billing.isPremium, actions.billing.promoTrial, actions.cloud.userId, celebration, promoNotice, snapshot.planSelectionCompleted, snapshot.profile, subscriptionOpen]);
  const { savePreferences } = actions;
  const social = useSocial(actions.cloud.userId, actions.cloud.email, snapshot, Boolean(actions.cloud.snapshotReady && snapshot.profile));
  const units = snapshot.profile?.measurement ?? METRIC_UNITS;
  const ready = Boolean(actions.cloud.email && actions.cloud.snapshotReady && snapshot.profile && snapshot.planSelectionCompleted && !celebration && !promoNotice && !social.needsUsername && splashGone);
  const [touring, setTouring] = useState(false);
  // Una cuenta nueva lo ve al entrar; las demás, sólo cuando se agrega algo.
  const watch = useWatch(snapshot, actions.cloud.userId, Boolean(actions.cloud.snapshotReady && snapshot.profile), actions);
  usePills(snapshot, actions.cloud.noticeOwner, actions);
  const forMe = ({ needsWatch, needsPros }: TourStep) => (!needsWatch || watch.paired) && (!needsPros || PRO_OPEN);
  const unseen = tourSteps(snapshot.preferences.tour).filter(forMe);
  const tour = touring ? TOUR.filter(forMe) : unseen;
  const endTour = useCallback(() => { setTouring(false); savePreferences({ tour: TOUR_VERSION }); }, [savePreferences]);
  // Después del recorrido, una sola vez en este teléfono, el iPhone pregunta por lo que la app usa.
  const [asking, setAsking] = useState(permissionsWaiting);
  const permissionsDone = useCallback(() => setAsking(false), []);
  const calm = ready && !tour.length && !asking;
  useWidgets(snapshot, actions.cloud.sessionReady, actions.cloud.userId && snapshot.profile ? { id: actions.cloud.userId, premium: actions.billing.isPremium || Boolean(pro.managed.nutrition), logged: watch.logged } : null, actions.health.summary?.activeCaloriesToday);
  const achievements = useAchievements(snapshot, calm, units, actions.recordAchievements);
  const log = usePrivate(snapshot, actions, Boolean(actions.cloud.userId && actions.cloud.snapshotReady && snapshot.profile));
  const cycle = useCycle(snapshot, actions.cloud.userId, Boolean(actions.cloud.userId && actions.cloud.snapshotReady && snapshot.profile));
  const { updateProfile } = actions;
  /** Sólo cuando la persona lo pide: VITACYCLE nunca cambia el plan por su cuenta. */
  const setPregnancyPlan = useCallback((on: boolean) => { const profile = snapshot.profile; if (!profile || profile.safetyFlags.includes('pregnancy_or_breastfeeding') === on) return; updateProfile({ ...profile, safetyFlags: on ? [...profile.safetyFlags, 'pregnancy_or_breastfeeding'] : profile.safetyFlags.filter((flag) => flag !== 'pregnancy_or_breastfeeding') }); }, [snapshot.profile, updateProfile]);
  const { addManualWorkout } = actions;
  const training = useMemo(() => ({ weightKg: snapshot.profile?.weightKg ?? 70, sessions: snapshot.workoutSessions, add: (activity: NewActivity) => { addManualWorkout(activity); } }), [snapshot.profile?.weightKg, snapshot.workoutSessions, addManualWorkout]);
  const weightKg = snapshot.profile?.weightKg ?? 70;
  const runApp = useMemo(() => ({ userId: actions.cloud.userId, weightKg, social }), [actions.cloud.userId, weightKg, social]);
  const runCoach = useRef<string[]>([]);
  const keepRunLines = useCallback((lines: string[]) => { runCoach.current = lines; }, []);
  const [runOpen, setRunOpen] = useState(() => window.localStorage.getItem('vitamate.run.live') === '1');
  useEffect(() => { const open = () => setRunOpen(true); window.addEventListener('vitamate:run-open', open); return () => window.removeEventListener('vitamate:run-open', open); }, []);
  // En el iPhone puede llegar algo grabado con el reloj aunque aquí nunca se haya abierto VITARUN.
  const runs = Boolean(actions.cloud.userId && snapshot.profile) && (runOpen || Capacitor.isNativePlatform() || window.localStorage.getItem('vitamate.run.used') === actions.cloud.userId);
  const lastRunner = useRef<string | null>(null);
  useEffect(() => { const gone = lastRunner.current; lastRunner.current = actions.cloud.userId; if (gone && !actions.cloud.userId) { runCoach.current = []; setRunOpen(false); void import('./vitarun/data').then(({ forgetRun }) => forgetRun(gone)).catch(() => undefined); } }, [actions.cloud.userId]);
  useCoachWeek(snapshot, calm && actions.billing.isPremium, actions);
  // BrandSplash cubre la pantalla mientras no se sabe a dónde ir.
  const loaded = actions.cloud.sessionReady && (!actions.cloud.email || actions.cloud.snapshotReady || actions.cloud.failed);
  useEffect(() => { onReady(loaded); }, [loaded, onReady]);
  // Con la primera pantalla a la vista se traen las demás: al tocarlas ya están.
  const settled = Boolean(splashGone && snapshot.profile && snapshot.planSelectionCompleted);
  useEffect(() => { if (!settled) return undefined; let stop = () => undefined as void; const timer = window.setTimeout(() => { stop = bringPages(); }, 900); return () => { window.clearTimeout(timer); stop(); }; }, [settled]);
  const socialId = settled ? social.overview?.me?.id : undefined;
  useEffect(() => { if (!socialId) return undefined; let stop = () => undefined as void; const timer = window.setTimeout(() => { stop = warmSocial(socialId); }, 1_200); return () => { window.clearTimeout(timer); stop(); }; }, [socialId]);
  if (!actions.cloud.sessionReady) return <IonApp />;
  if (!actions.cloud.email)
    return (
      <IonApp>
        <SignupJourney
          busy={actions.cloud.busy}
          message={actions.cloud.message}
          pendingProfile={pendingProfile}
          pendingRegistrationEmail={pendingRegistrationEmail}
          onPendingProfile={(profile) => {
            keepLocal(pendingProfileStorageKey, JSON.stringify(profile));
            window.localStorage.removeItem(pendingEmailStorageKey);
            setPendingProfile(profile);
            setPendingRegistrationEmail(null);
          }}
          onRegistrationEmail={(email) => {
            keepLocal(pendingEmailStorageKey, email);
            setPendingRegistrationEmail(email);
          }}
          onRegister={actions.registerWithPassword}
          onResendRegistration={actions.resendRegistrationCode}
          onSignIn={actions.signInWithPassword}
          onRequestPasswordRecovery={actions.requestPasswordRecovery}
          onResetPassword={actions.resetPasswordWithOtp}
          onVerify={actions.verifyOtp}
        />
      </IonApp>
    );
  if (actions.cloud.failed && !actions.cloud.snapshotReady)
    return (
      <IonApp>
        <CloudUnreachable onRetry={actions.cloud.retry} onSignOut={actions.signOutCloud} />
      </IonApp>
    );
  if (!actions.cloud.snapshotReady) return <IonApp />;
  if (!snapshot.profile)
    return (
      <IonApp>
        <Onboarding onComplete={actions.completeOnboarding} />
      </IonApp>
    );
  if (!snapshot.planSelectionCompleted)
    return (
      <IonApp>
        <PlanSelection entitlement={actions.billing.entitlement} offers={actions.billing.offers} configured={actions.billing.configured} loading={actions.billing.busy} statusMessage={actions.billing.message} native={actions.billing.native} onRefresh={actions.billing.refresh} onPurchase={actions.billing.purchase} onManage={actions.billing.manage} onRestore={actions.billing.restore} onComplete={actions.completePlanSelection} />
      </IonApp>
    );
  const english = uiLocale() === 'en-US';
  const premium = actions.billing.isPremium;
  const requirePremium = () => setSubscriptionOpen(true);
  const gated = (title: string, node: React.ReactNode) => (premium ? node : <PremiumGate title={title} onUnlock={requirePremium} />);

  return (
    <IonApp>
      <UpdateGate signedIn={Boolean(actions.cloud.userId)} />
      <UnitsProvider units={units}><IonReactRouter>
        <IonTabs>
          <IonRouterOutlet>
            <Route exact path="/hoy" render={still(() => <Hoy snapshot={snapshot} pro={pro.mine} water={actions} isPremium={premium} onRequestPremium={requirePremium} health={actions.health} care={actions} onSavePreferences={actions.savePreferences} />)} />
            <Route exact path="/habitos" render={still(() => <HabitsPage snapshot={snapshot} actions={actions} />)} />
            <Route exact path="/habitos/dejar/:id" render={() => <QuitPage snapshot={snapshot} actions={actions} />} />
            <Route exact path="/nutricion" render={still(() => <Nutricion snapshot={snapshot} managed={pro.managed.nutrition} isPremium={premium} onRequestPremium={requirePremium} onAddMeal={actions.addMeal} onUpdateMeal={actions.updateMeal} onDeleteMeal={actions.deleteMeal} onRestoreMeal={(item) => actions.restoreEntry({ list: 'meals', item })} onSavePersonalFood={actions.savePersonalFood} onDeletePersonalFood={actions.deletePersonalFood} onSelectMealPlanOption={actions.selectMealPlanOption} onPickAuthorized={actions.replaceMealPlanOption} />)} />
            <Route exact path="/plan-semanal" render={still(() => (pro.managed.nutrition ? (_title: string, node: React.ReactNode) => node : gated)('Plan alimenticio y lista semanal del súper', <PlanSemanal snapshot={snapshot} managed={pro.managed.nutrition} onSaveBudget={(weeklyFoodBudgetMxn) => actions.applyProfileChanges({ weeklyFoodBudgetMxn })} onSaveDishes={actions.saveFavoriteDishes} onReplaceMealPlanOption={actions.replaceMealPlanOption} />))} />
            <Route exact path="/entrenar" render={still(() => <Entrenar snapshot={snapshot} managed={pro.managed.training} friends={social.overview?.friends ?? []} log={log} onAddActivity={training.add} onCompleteWorkout={actions.completeGuidedWorkout} onAddManualWorkout={actions.addManualWorkout} onUpdateWorkout={actions.updateWorkoutSession} onDeleteWorkout={actions.deleteWorkoutSession} />)} />
            <Route
              exact
              path="/coach"
              render={still(() => gated('VITACOACH por chat y llamada', <Coach snapshot={snapshot} managed={managedKinds} onPropose={(proposal) => pro.send('propose', { id: crypto.randomUUID(), ...proposal })} cycleLines={() => [...runCoach.current, ...cycle.coachLines()]} healthSummary={actions.health.summary ?? undefined} voiceBalance={actions.billing.voiceBalance} voiceOffers={actions.billing.voiceOffers} billingBusy={actions.billing.busy} billingMessage={actions.billing.message} onRefreshVoice={actions.billing.refresh} onPurchaseVoice={actions.billing.purchaseVoice} onVoiceBalance={actions.billing.setVoiceBalance} onAppendMessages={actions.appendCoachMessages} onMergeMessages={actions.mergeCoachMessages} onApplyMemoryUpdates={actions.applyCoachMemoryUpdates} onClear={actions.clearCoach} onAddMeal={actions.addMeal} onDeleteMeal={actions.deleteMeal} onAddManualWorkout={actions.addManualWorkout} onDeleteWorkout={actions.deleteWorkoutSession} onAddSleep={actions.addSleep} onDeleteSleep={actions.deleteSleep} onAddWeight={actions.addWeight} onDeleteWeight={actions.deleteWeight} onSaveReminder={actions.saveReminder} onDeleteReminder={actions.deleteReminder} onEnableNotifications={actions.enableNotifications} onAddGoal={actions.addGoal} onDeleteGoal={actions.deleteGoal} onApplyProfileChanges={actions.applyProfileChanges} onRestoreEntry={actions.restoreEntry} onAddHealthDocument={actions.addHealthDocument} onReplaceMealPlanOption={actions.replaceMealPlanOption} onReplaceMealPlanIngredient={actions.replaceMealPlanIngredient} />))}
            />
            <Route exact path="/progreso" render={still(() => gated('Progreso, metas y personalización', <Progreso snapshot={snapshot} onAddWeight={actions.addWeight} onAddSleep={actions.addSleep} onDeleteSleep={actions.deleteSleep} onUpdateProfile={actions.updateProfile} health={actions.health} cloud={actions.cloud} onRequestMagicLink={actions.requestMagicLink} onSyncCloud={actions.syncCloud} onSignOutCloud={actions.signOutCloud} />))} />
            <Route exact path="/cuenta" render={still(() => <Cuenta snapshot={snapshot} pro={pro.mine} username={social.overview?.me?.username} cloudEmail={actions.cloud.email} entitlement={actions.billing.entitlement} voiceBalance={actions.billing.voiceBalance} voiceOffers={actions.billing.voiceOffers} billingBusy={actions.billing.busy} billingMessage={actions.billing.message} onPurchaseVoice={actions.billing.purchaseVoice} onOpenSubscription={requirePremium} onSignOut={actions.signOutCloud} onDeleteAccount={actions.deleteAccount} />)} />
            <Route exact path="/social" render={still(() => <Social social={social} snapshot={snapshot} onEnableNotifications={actions.enableNotifications} />)} />
            <Route exact path="/social/avisos" render={still(() => <NoticesPage social={social} />)} />
            <Route exact path="/social/mensajes" render={still(() => <ChatsPage social={social} />)} />
            <Route exact path="/social/solicitudes" render={still(() => <FriendRequestsPage social={social} />)} />
            <Route exact path="/social/mensajes/solicitudes" render={still(() => <ChatRequestsPage social={social} />)} />
            <Route exact path="/social/mensajes/:id([0-9a-f-]{36})" render={() => <ChatPage social={social} training={training} log={log} />} />
            <Route exact path="/social/persona/:id" render={() => <ProfilePage social={social} snapshot={snapshot} training={training} />} />
            <Route exact path="/social/u/:username" render={() => <MentionPage social={social} />} />
            <Route exact path="/social/reels" render={still(() => <ReelsPage social={social} />)} />
            <Route exact path="/social/reels/:id" render={() => <ReelsPage social={social} />} />
            <Route exact path="/social/conocer" render={still(() => <MeetPage social={social} />)} />
            <Route exact path="/social/buscar" render={still(() => <SearchPage social={social} />)} />
            <Route exact path="/social/etiqueta/:tag" render={() => <HashtagPage social={social} />} />
            <Route exact path="/social/en-vivo/:id" render={() => <LiveLink user={social.userId} />} />
            <Route exact path="/social/tienda" render={still(() => <ShopPage social={social} />)} />
            <Route exact path="/social/tienda/p/:id" render={() => <ProductPage social={social} />} />
            <Route exact path="/social/tienda/t/:id" render={() => <StorePage social={social} />} />
            <Route exact path="/social/tienda/carrito" render={still(() => <CartPage social={social} />)} />
            <Route exact path="/social/tienda/pedidos" render={still(() => <OrdersPage social={social} />)} />
            <Route exact path="/social/tienda/pedidos/:id" render={() => <OrderPage social={social} />} />
            <Route exact path="/social/tienda/vender" render={still(() => <SellPage social={social} email={actions.cloud.email ?? ''} />)} />
            <Route exact path="/social/tienda/cuenta" render={still(() => <ShopAccountPage social={social} />)} />
            <Route exact path="/social/tienda/guardados" render={still(() => <SavedProductsPage social={social} />)} />
            <Route exact path="/social/tienda/anuncios" render={still(() => <AdsPage social={social} />)} />
            <Route exact path="/aprende/:id" render={() => <LessonPage lessons={snapshot.lessons} onSave={actions.saveLesson} />} />
            {RUN_PAGES.map((name) => <Route exact key={name || 'vitarun'} path={name ? `/vitarun/${name.replace(':id', ':id([0-9a-f-]{36})')}` : '/vitarun'} render={name.includes(':') ? () => <RunPage name={name} app={runApp} /> : still(() => <RunPage name={name} app={runApp} />)} />)}
            <Route exact path="/vitasoul" render={still(() => <SoulHome userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/ajustes" render={still(() => <SoulSettings userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/respirar" render={still(() => <BreathePage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/pausa/:id" render={() => <PausePage userId={actions.cloud.userId} />} />
            <Route exact path="/vitasoul/sonidos" render={still(() => <SoundsPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/dormir" render={still(() => <SleepPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/diario" render={still(() => <DiaryPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/manana" render={still(() => <MorningPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/noche" render={still(() => <EveningPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/camino" render={still(() => <PathPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitasoul/cuenta/:id" render={() => <CountPage userId={actions.cloud.userId} />} />
            <Route exact path="/vitasoul/rosario" render={still(() => <RosaryPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalingo" render={still(() => <LingoHome userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />)} />
            <Route exact path="/vitalingo/leccion/:unit/:node" render={() => <LingoPlay kind="leccion" userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />} />
            <Route exact path="/vitalingo/saltar/:unit" render={() => <LingoPlay kind="saltar" userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />} />
            <Route exact path="/vitalingo/practica" render={still(() => <LingoPlay kind="practica" userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />)} />
            <Route exact path="/vitalingo/guia/:unit" render={() => <LingoGuide userId={actions.cloud.userId} />} />
            <Route exact path="/vitalingo/idiomas" render={still(() => <LingoLanguages userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalingo/liga" render={still(() => <LingoLeague userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalingo/tienda" render={still(() => <LingoShop userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />)} />
            <Route exact path="/vitalingo/perfil" render={still(() => <LingoProfilePage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalingo/palabras" render={still(() => <LingoWords userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalingo/verbos" render={still(() => <LingoVerbs userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalingo/conversar" render={still(() => <LingoTalk userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalingo/historias" render={still(() => <LingoStories userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalingo/errores" render={still(() => <LingoPlay kind="errores" userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />)} />
            <Route exact path="/vitalingo/dorado/:unit" render={() => <LingoPlay kind="legendario" userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />} />
            <Route exact path="/vitalingo/ubicacion" render={still(() => <LingoPlay kind="ubicacion" userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />)} />
            <Route exact path="/vitalearn" render={still(() => <LearnHome userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalearn/academia/:id" render={() => <AcademyPage userId={actions.cloud.userId} />} />
            <Route exact path="/vitalearn/curso/:id" render={() => <CoursePage userId={actions.cloud.userId} />} />
            <Route exact path="/vitalearn/estudiar/:kind/:id" render={() => <PlayPage userId={actions.cloud.userId} premium={premium} onPremium={requirePremium} />} />
            <Route exact path="/vitalearn/progreso" render={still(() => <ProgressPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalearn/liga" render={still(() => <LeaguePage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalearn/ajustes" render={still(() => <LearnSettingsPage userId={actions.cloud.userId} />)} />
            <Route exact path="/vitalearn/tarjetas/:id" render={() => <CardsPage userId={actions.cloud.userId} />} />
            <Route exact path="/vitalearn/certificado/:id" render={() => <CertificatePage userId={actions.cloud.userId} name={snapshot.profile?.fullName || snapshot.profile?.preferredName || ''} />} />
            <Route exact path="/vitacoins" render={still(() => <CoinsPage />)} />
            <Route exact path="/juegos" render={still(() => <GamesPage social={social} />)} />
            <Route exact path="/ajedrez" render={still(() => <SchoolPage social={social} />)} />
            <Route exact path="/ajedrez/partida/:id" render={() => <ReviewPage social={social} />} />
            <Route exact path="/ajedrez/leccion/:id" render={() => <ChessLessonPage social={social} />} />
            <Route exact path="/juegos/partida/:id" render={() => <MatchPage social={social} />} />
            <Route exact path="/juegos/:game" render={() => <GamePage social={social} />} />
            <Route exact path="/juegos/:game/jugar" render={() => <SoloPage social={social} />} />
            <Route exact path="/social/moderacion" render={still(() => <ModerationPage social={social} />)} />
            <Route exact path="/social/archivo" render={still(() => <ArchivePage social={social} />)} />
            <Route exact path="/social/momentos" render={still(() => <MomentsPage social={social} prefs={{ on: Boolean(snapshot.preferences.momentNotices), set: actions.savePreferences, askPermission: actions.enableNotifications }} />)} />
            <Route exact path="/social/guardadas" render={still(() => <SavedPage social={social} />)} />
            <Route exact path="/social/publicacion/:id" render={() => <ThreadPage social={social} />} />
            <Route exact path="/mis-profesionales" render={still(() => <MyProsPage pro={pro} snapshot={snapshot} />)} />
            <Route exact path="/mis-profesionales/:id" render={() => <MyProPage pro={pro} snapshot={snapshot} />} />
            <Route exact path="/pro" render={still(() => <ProWorkPage />)} />
            <Route exact path="/pro/:id" render={() => <ProPatientPage />} />
            <Route exact path="/calendario/ciclo" render={still(() => <CyclePage cycle={cycle} snapshot={snapshot} onFlag={setPregnancyPlan} />)} />
            <Route exact path="/calendario/ciclo/ajustes" render={still(() => <CycleSettingsPage cycle={cycle} snapshot={snapshot} onFlag={setPregnancyPlan} />)} />
            <Route exact path="/calendario" render={still(() => <CalendarioPage snapshot={snapshot} pro={pro.mine} log={log} cycle={cycle} onHideCycle={() => actions.savePreferences({ hideCycle: true })} friends={social.overview?.friends ?? []} userId={actions.cloud.userId ?? ''} onAddActivity={training.add} />)} />
            <Route exact path="/logros" render={still(() => <Logros snapshot={snapshot} onAddGoal={actions.addGoal} onDeleteGoal={actions.deleteGoal} />)} />
            <Route exact path="/ajustes" render={still(() => <Ajustes snapshot={snapshot} log={log} cycle={cycle} theme={theme} language={language} onSetLanguage={setLanguage} onSetTheme={setTheme} onSaveRoutine={actions.saveRoutine} onSaveMeasurement={actions.saveMeasurement} onSavePreferences={actions.savePreferences} onEnableNotifications={actions.enableNotifications} onConnectHealth={actions.health.connect} onTour={() => setTouring(true)} />)} />
            <Route exact path="/recordatorios" render={still(() => <Recordatorios snapshot={snapshot} onSave={actions.saveReminder} onDelete={actions.deleteReminder} onComplete={actions.completeReminder} onEnableNotifications={actions.enableNotifications} actions={actions} />)} />
            <Route exact path="/pastillero" render={still(() => <PastilleroPage snapshot={snapshot} actions={actions} />)} />
            <Route exact path="/">
              <Redirect to="/hoy" />
            </Route>
            <Route>
              <Redirect to="/hoy" />
            </Route>
          </IonRouterOutlet>
          <IonTabBar slot="bottom" className="app-tab-bar">
            <IonTabButton tab="hoy" href="/hoy" onClick={() => void tapTab('hoy')}>
              <IonIcon icon={home} />
              <IonLabel>{english ? 'Today' : 'Hoy'}</IonLabel>
            </IonTabButton>
            <IonTabButton tab="nutricion" href="/nutricion" onClick={() => void tapTab('nutricion')}>
              <IonIcon icon={restaurant} />
              <IonLabel>{english ? 'Nutrition' : 'Nutrición'}</IonLabel>
            </IonTabButton>
            <IonTabButton tab="entrenar" href="/entrenar" onClick={() => void tapTab('entrenar')}>
              <IonIcon icon={barbell} />
              <IonLabel>{english ? 'Train' : 'Entrenar'}</IonLabel>
            </IonTabButton>
            <IonTabButton tab="coach" href={premium ? '/coach' : undefined} onClick={premium ? () => void tapTab('coach') : requirePremium} className="vitacoach-tab">
              <IonIcon icon={chatbubbles} />
              <IonLabel>VITACOACH</IonLabel>
              {!premium && <IonIcon className="tab-lock" icon={lockClosed} />}
            </IonTabButton>
            <IonTabButton tab="social" href="/social" onClick={() => void tapTab('social')}>
              <IonIcon icon={people} />
              <IonLabel>Social</IonLabel>
              {social.pending > 0 && <span className="tab-count" aria-label={t`Novedades: ${social.pending}`}>{social.pending > 9 ? '9+' : social.pending}</span>}
            </IonTabButton>
          </IonTabBar>
        </IonTabs>
        <div className="side-brand"><BrandMark compact /></div>
        <nav className="side-account" aria-label={english ? 'Account' : 'Cuenta'}><Link to="/cuenta">{social.overview?.me ? <Avatar person={social.overview.me} size={36} /> : <span className="avatar-link">{snapshot.profile.preferredName.charAt(0)}</span>}<span><strong translate="no">{snapshot.profile.preferredName}</strong><small>{english ? 'Account and settings' : 'Cuenta y ajustes'}</small></span></Link></nav>
        <MiniPlayer />
        {runs && <React.Suspense fallback={null}><RunHost userId={actions.cloud.userId} weightKg={weightKg} onRuns={actions.syncRuns} onCoach={keepRunLines} /></React.Suspense>}
        <ActiveWorkoutBar profileCompletedAt={snapshot.profile.completedAt} />
        <SubscriptionModal isOpen={subscriptionOpen} onDismiss={() => setSubscriptionOpen(false)} entitlement={actions.billing.entitlement} offers={actions.billing.offers} configured={actions.billing.configured} loading={actions.billing.busy} statusMessage={actions.billing.message} native={actions.billing.native} onRefresh={actions.billing.refresh} onPurchase={actions.billing.purchase} onManage={actions.billing.manage} onRestore={actions.billing.restore} onLeavingForCheckout={actions.completePlanSelection} />
        {promoNotice && (
          <PromoTrialModal
            isOpen
            notice={promoNotice}
            preferredName={snapshot.profile.preferredName}
            endsAt={actions.billing.promoTrial?.endsAt}
            busy={actions.billing.busy}
            message={promoError}
            onPresented={() => {
              if (!promoPresentation) return;
              const storage = promoPresentation.storage === 'local' ? window.localStorage : window.sessionStorage;
              storage.setItem(promoPresentation.key, new Date().toISOString());
            }}
            onDismiss={() => { setPromoError(''); setPromoNotice(null); setPromoPresentation(null); }}
            onClaim={async () => {
              try {
                const entitlement = await actions.billing.claimPromotionalTrial();
                setPromoNotice(null);
                setPromoPresentation(null);
                setCelebration(entitlement);
              } catch (error) {
                setPromoError(errorText(error, 'No fue posible activar tu regalo Premium.'));
              }
            }}
            onSubscribe={() => { setPromoNotice(null); setPromoPresentation(null); setSubscriptionOpen(true); }}
          />
        )}
        <NoticeBanner />
        <Navigator />
        <LiveLayer userId={social.userId} />
        <Offline />
        <CallLayer userId={social.userId} />
        <LeaveSheet />
        <ShareHost social={social} premium={premium} />
        <GalleryHost />
        {tour.length > 0 && <Tour key={touring ? 'again' : 'first'} steps={tour} premium={premium} ready={ready && !subscriptionOpen} onDone={endTour} />}
        {asking && <PermissionSetup ready={ready && !tour.length && !subscriptionOpen} onDone={permissionsDone} onNotifications={actions.enableNotifications} onHealth={actions.health.connect} />}
        <OffRun><DailyPhrase ready={calm && !subscriptionOpen && !achievements.items.length && achievements.streakNotice === null} name={snapshot.profile.preferredName} /></OffRun>
        {widgetsAvailable && <React.Suspense fallback={null}><LingoWidgetSync userId={actions.cloud.userId} ready={ready} /></React.Suspense>}
        <UsernameGate social={social} preferredName={snapshot.profile.preferredName} open={!celebration && !promoNotice && !subscriptionOpen} />
        {celebration && <SubscriptionCelebration entitlement={celebration} isOpen onDismiss={() => setCelebration(null)} />}
        <OffRun>{achievements.streakNotice !== null && <StreakNotice days={achievements.streakNotice} onDone={achievements.clearStreak} />}
        {!tour.length && achievements.items.length > 0 && <Celebration items={achievements.items} onDone={achievements.clear} />}</OffRun>
      </IonReactRouter></UnitsProvider>
    </IonApp>
  );
};

export default App;

/** Aviso breve la primera vez que el día cuenta para la racha. */
function StreakNotice({ days, onDone }: { days: number; onDone(): void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 3200);
    return () => window.clearTimeout(timer);
  }, [onDone]);
  return <button type="button" className="streak-notice" role="status" onClick={onDone}><Flame lit size={34} /><span><strong>{days === 1 ? '¡Empezó tu racha!' : t`¡${days} días de racha!`}</strong><small>Hoy ya cuenta</small></span></button>;
}

function calendarDaysUntil(value: string) {
  const now = new Date();
  const end = new Date(value);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  return Math.round((endDay - today) / 86_400_000);
}
