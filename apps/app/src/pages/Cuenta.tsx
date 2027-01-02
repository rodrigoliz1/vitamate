import { errorText } from '../services/errorText';
import { t, uiLocale } from '@vitamate/domain';
import { lazy, Suspense, useState } from 'react';
import { IonButton, IonContent, IonIcon, IonModal, IonPage, IonSpinner } from '@ionic/react';
import { PRO_OPEN } from '../pro/open';
import { Link } from 'react-router-dom';
import type { ProMine } from '@vitamate/domain/pro';
import { proPending } from '../pro/Managed';
import { proApi } from '../pro/api';
import { callOutline, cardOutline, chevronForward, closeOutline, cloudDoneOutline, createOutline, logOutOutline, mailOutline, peopleOutline, personCircleOutline, ribbonOutline, settingsOutline, shieldCheckmarkOutline, trashOutline, trophyOutline, warningOutline } from 'ionicons/icons';
import { BrandMark } from '../components/BrandMark';
import { VoiceCreditsModal } from '../components/VoiceCreditsModal';
import type { VitamateSnapshot } from '../data/localRepository';
import type { BillingEntitlement, VoiceCreditBalance, VoiceCreditOffer } from '../services/api';

const ProExit = lazy(() => import('../pro/Exit'));

interface Props {
  snapshot: VitamateSnapshot;
  pro: ProMine;
  username?: string;
  cloudEmail: string | null;
  entitlement: BillingEntitlement | null;
  voiceBalance: VoiceCreditBalance | null;
  voiceOffers: VoiceCreditOffer[];
  billingBusy: boolean;
  billingMessage: string;
  onOpenSubscription(): void;
  onPurchaseVoice(offer: VoiceCreditOffer): Promise<unknown>;
  onSignOut(): Promise<void>;
  onDeleteAccount(eraseCases?: boolean): Promise<void>;
}

const goalLabels: Record<string, string> = {
  fat_loss: 'Perder grasa',
  muscle_gain: 'Ganar músculo',
  recomposition: 'Recomposición corporal',
  fitness: 'Mejorar condición',
  maintain: 'Mantenerme',
  habits: 'Crear hábitos',
  strength: 'Ganar fuerza',
};

const Cuenta = ({ snapshot, pro, username, cloudEmail, entitlement, voiceBalance, voiceOffers, billingBusy, billingMessage, onOpenSubscription, onPurchaseVoice, onSignOut, onDeleteAccount }: Props) => {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const confirmWord = uiLocale() === 'en-US' ? 'DELETE' : 'ELIMINAR';
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  // Quien atiende a otras personas decide primero qué hace con sus expedientes.
  const [exit, setExit] = useState<{ secure: boolean } | null>(null);
  const [eraseCases, setEraseCases] = useState(false);
  const startDelete = () => {
    setDeleteOpen(true);
    if (PRO_OPEN) void proApi.me().then((me) => { if (me.profile?.state === 'verified') setExit({ secure: me.secure }); }).catch(() => undefined);
  };
  const [voiceCatalogOpen, setVoiceCatalogOpen] = useState(false);
  const [signOutBusy, setSignOutBusy] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const profile = snapshot.profile!;
  const periodActive = !entitlement?.currentPeriodEnd || Date.parse(entitlement.currentPeriodEnd) > Date.now();
  const premium = entitlement?.plan === 'premium' && ['active', 'trialing'].includes(entitlement.status) && periodActive;
  return (
    <IonPage className="app-page">
      <IonContent fullscreen>
        <main className="page-shell account-shell">
          <header className="app-header">
            <BrandMark compact />
          </header>
          <section className="account-hero">
            <span>
              <IonIcon icon={personCircleOutline} />
            </span>
            <div>
              <p className="eyebrow">Tu cuenta</p>
              <h1>{profile.preferredName}</h1>
              <p>{cloudEmail ?? 'Perfil guardado localmente en este dispositivo'}</p>
            </div>
          </section>
          <div className="account-grid">
            <button className="account-card account-card--button" onClick={onOpenSubscription}>
              <header>
                <IonIcon icon={cardOutline} />
                <div>
                  <small>Suscripción</small>
                  <h2>VITAMATE {premium ? 'Premium' : 'Gratis'}</h2>
                </div>
                <IonIcon className="account-chevron" icon={chevronForward} />
              </header>
              <p>{premium ? (entitlement?.status === 'trialing' ? (entitlement.source === 'none' ? 'Tu regalo Premium de cinco días está activo.' : 'Tu prueba Premium está activa.') : entitlement?.source === 'none' ? (entitlement.currentPeriodEnd ? t`Tu regalo Premium llega hasta el ${new Intl.DateTimeFormat(uiLocale(), { dateStyle: 'long' }).format(new Date(entitlement.currentPeriodEnd))}.` : 'Tu regalo Premium está activo.') : entitlement?.source === 'license' ? t`Tu licencia Premium llega hasta el ${new Intl.DateTimeFormat(uiLocale(), { dateStyle: 'long' }).format(new Date(entitlement.currentPeriodEnd!))}.` : t`Tu acceso Premium está vigente y verificado por ${entitlement?.source === 'apple' ? 'App Store' : 'Stripe'}.`) : 'Nutrición, registro de alimentos y entrenamientos completos.'}</p>
              <span className="account-status">{premium ? 'Administrar plan' : 'Ver Premium'}</span>
            </button>
            {premium && (
              <button className="account-card account-card--button" onClick={() => setVoiceCatalogOpen(true)}>
                <header>
                  <IonIcon icon={callOutline} />
                  <div>
                    <small>Llamadas con VITACOACH</small>
                    <h2>{formatVoiceMinutes(voiceBalance?.totalRemainingSeconds ?? 0)} disponibles</h2>
                  </div>
                  <IonIcon className="account-chevron" icon={chevronForward} />
                </header>
                <p>
                  {formatVoiceMinutes(voiceBalance?.monthlyRemainingSeconds ?? 0)} del plan este mes · {formatVoiceMinutes(voiceBalance?.extraBalanceSeconds ?? 0)} extra sin caducidad.
                </p>
                <span className="account-status">Agregar minutos</span>
              </button>
            )}
            <section className="account-card">
              <header>
                <IonIcon icon={cloudEmail ? cloudDoneOutline : mailOutline} />
                <div>
                  <small>Cuenta y respaldo</small>
                  <h2>{cloudEmail ? 'Sincronización disponible' : 'Sin correo vinculado'}</h2>
                </div>
              </header>
              <p>{cloudEmail ? 'Tu historial puede sincronizarse de forma segura.' : 'Vincula un correo desde Progreso para proteger tu historial.'}</p>
              <Link to="/progreso">
                Administrar respaldo <IonIcon icon={chevronForward} />
              </Link>
            </section>
          </div>
          <section className="account-details">
            <h2>Datos del perfil</h2>
            <div>
              <Detail label="Nombre completo" value={profile.fullName ?? profile.preferredName} />
              <Detail label="Objetivo" value={goalLabels[profile.primaryGoal] ?? profile.primaryGoal} />
              <Detail label="Plan de entrenamiento" value={t`${profile.weeklyTrainingDays} días · ${profile.trainingMinutes} min`} />
              <Detail label="Nutrición" value={t`${profile.mealsPerDay} comidas · ${dietLabels[profile.dietaryPattern] ?? profile.dietaryPattern}`} />
              <Detail label="Cocina" value={t`${cookingLabels[profile.cookingLevel] ?? profile.cookingLevel} · hasta ${profile.availableCookingMinutes ?? 30} min`} />
              <Detail label="Privacidad" value="Datos sensibles protegidos" icon={shieldCheckmarkOutline} />
            </div>
          </section>
          <Link to="/ajustes" className="account-settings-link">
            <IonIcon icon={settingsOutline} />
            <span>
              <strong>Ajustes</strong>
              <small>Horarios, avisos, unidades y apariencia.</small>
            </span>
            <IonIcon icon={chevronForward} />
          </Link>
          {PRO_OPEN && <Link to="/mis-profesionales" className="account-settings-link">
            <IonIcon icon={ribbonOutline} />
            <span>
              <strong>Mis profesionales</strong>
              <small>{pro.links.some(({ state }) => state === 'active') ? pro.links.filter(({ state }) => state === 'active').map((link) => link.pro.card.name).join(', ') : 'Conecta con tu nutriólogo o entrenador.'}</small>
            </span>
            {proPending(pro) > 0 && <b className="account-badge">{proPending(pro)}</b>}
            <IonIcon icon={chevronForward} />
          </Link>}
          <Link to="/social" className="account-settings-link">
            <IonIcon icon={peopleOutline} />
            <span>
              <strong>{username ? `@${username}` : 'Amigos y username'}</strong>
              <small>Agrega amigos, propongan retos y mándense ánimos.</small>
            </span>
            <IonIcon icon={chevronForward} />
          </Link>
          <Link to="/logros" className="account-settings-link">
            <IonIcon icon={trophyOutline} />
            <span>
              <strong>Racha, metas y trofeos</strong>
              <small>Lo que llevas ganado y lo que sigue.</small>
            </span>
            <IonIcon icon={chevronForward} />
          </Link>
          <Link to="/progreso" className="account-settings-link">
            <IonIcon icon={createOutline} />
            <span>
              <strong>Editar metas, gustos y necesidades</strong>
              <small>Puedes volver a responder el cuestionario cuando quieras.</small>
            </span>
            <IonIcon icon={chevronForward} />
          </Link>
          <button className="account-signout-link" type="button" disabled={signOutBusy} onClick={async () => {
            setSignOutBusy(true);
            try { await onSignOut(); } catch (reason) { setSignOutError(errorText(reason, 'No se pudo cerrar la sesión. Inténtalo de nuevo.')); } finally { setSignOutBusy(false); }
          }}>
            <IonIcon icon={logOutOutline} />
            <span><strong>{signOutBusy ? 'Cerrando sesión…' : 'Cerrar sesión'}</strong><small>Puedes volver a entrar con tu correo cuando quieras.</small></span>
            {signOutBusy && <IonSpinner />}
          </button>
          {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
          <button className="account-delete-link" type="button" onClick={startDelete}>
            <IonIcon icon={trashOutline} />
            Eliminar mi cuenta y mis datos
          </button>
        </main>
      </IonContent>
      <VoiceCreditsModal isOpen={voiceCatalogOpen} balance={voiceBalance} offers={voiceOffers} busy={billingBusy} message={billingMessage} onDismiss={() => setVoiceCatalogOpen(false)} onPurchase={onPurchaseVoice} />
      <IonModal
        isOpen={deleteOpen}
        onDidDismiss={() => {
          setDeleteOpen(false);
          setConfirmation('');
          setDeleteError('');
          setExit(null);
          setEraseCases(false);
        }}
        className="account-delete-modal"
      >
        <section className="account-delete-dialog">
          <button className="subscription-close" aria-label="Cerrar" onClick={() => setDeleteOpen(false)}>
            <IonIcon icon={closeOutline} />
          </button>
          <span>
            <IonIcon icon={warningOutline} />
          </span>
          {exit ? <Suspense fallback={<p role="status">Un momento…</p>}><ProExit secure={exit.secure} onContinue={() => { setEraseCases(true); setExit(null); }} /></Suspense> : <>
          <p className="eyebrow">Acción permanente</p>
          <h2>Eliminar cuenta VITAMATE</h2>
          <p>Se eliminarán tu perfil, comidas, entrenamientos, documentos, memoria y conversaciones. Esta acción no se puede deshacer.</p>
          {eraseCases && <p><strong>También se borran todos los expedientes que llevas.</strong></p>}
          {pro.links.length > 0 && <p>Tus profesionales dejan de tener el expediente que hicieron contigo en VITAMATE, salvo las copias que ya hayan exportado.</p>}
          {premium && entitlement?.source === 'apple' && (
            <p>
              <strong>Importante:</strong> una suscripción de App Store seguirá cobrándose hasta que la canceles con Apple. Antes de eliminar tu cuenta, abre Suscripción y elige Administrar en App Store.
            </p>
          )}
          <label className="field">
            <span>{t`Escribe ${confirmWord} para confirmar`}</span>
            <input value={confirmation} autoCapitalize="characters" onChange={(event) => setConfirmation(event.target.value.toLocaleUpperCase('es-MX'))} />
          </label>
          {deleteError && <p className="form-error">{deleteError}</p>}
          <IonButton
            expand="block"
            color="danger"
            disabled={deleteBusy || confirmation !== confirmWord}
            onClick={async () => {
              setDeleteBusy(true);
              setDeleteError('');
              try {
                await onDeleteAccount(eraseCases);
                setDeleteOpen(false);
              } catch (error) {
                // La comprobación de arriba no alcanzó a llegar: el servidor avisa y se ofrece exportar.
                if ((error as { code?: string }).code === 'PRO_CASES') setExit({ secure: false });
                else setDeleteError(errorText(error, 'No fue posible eliminar la cuenta.'));
              } finally {
                setDeleteBusy(false);
              }
            }}
          >
            {deleteBusy ? <IonSpinner /> : 'Eliminar definitivamente'}
          </IonButton></>}
        </section>
      </IonModal>
    </IonPage>
  );
};

const dietLabels: Record<string, string> = { omnivore: 'Omnívora', vegetarian: 'Vegetariana', vegan: 'Vegana', pescatarian: 'Pescetariana', other: 'Otra' };
const cookingLabels: Record<string, string> = { basic: 'Básica', intermediate: 'Intermedia', advanced: 'Avanzada' };

function formatVoiceMinutes(seconds: number): string {
  return t`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} min`;
}

function Detail({ label, value, icon }: { label: string; value: string; icon?: string }) {
  return (
    <article>
      {icon && <IonIcon icon={icon} />}
      <span>
        <small>{label}</small>
        <strong>{value}</strong>
      </span>
    </article>
  );
}

export default Cuenta;
