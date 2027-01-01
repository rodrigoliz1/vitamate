import { useState } from 'react';
import { normalizeUsername, type UserProfile } from '@vitamate/domain';
import type { OtpVerificationType } from '../services/api';
import { dismissNativeKeyboard } from '../services/nativePlatform';
import { AuthGate } from './AuthGate';
import { Welcome } from './Entry';
import { Onboarding } from './Onboarding';

type Stage = 'intro' | 'login' | 'quiz' | 'register' | 'verify';

interface SignupJourneyProps {
  busy: boolean;
  message: string;
  pendingProfile: UserProfile | null;
  pendingRegistrationEmail: string | null;
  onPendingProfile(profile: UserProfile): void;
  onRegistrationEmail(email: string): void;
  onRegister(email: string, password: string): Promise<{ verificationType: 'signup' }>;
  onResendRegistration(email: string): Promise<{ verificationType: OtpVerificationType }>;
  onSignIn(email: string, password: string): Promise<void>;
  onRequestPasswordRecovery(email: string): Promise<{ verificationType: 'recovery' }>;
  onResetPassword(email: string, otp: string, password: string): Promise<void>;
  onVerify(email: string, otp: string, type: OtpVerificationType): Promise<void>;
}

export function SignupJourney(props: SignupJourneyProps) {
  const [loginReturn, setLoginReturn] = useState<Extract<Stage, 'intro' | 'quiz'>>('intro');
  const [stage, setStage] = useState<Stage>(() => {
    if (props.pendingProfile && props.pendingRegistrationEmail) return 'verify';
    if (props.pendingProfile) return 'register';
    return 'intro';
  });

  const navigate = (next: Stage) => {
    dismissNativeKeyboard();
    setStage(next);
  };

  const register = async (email: string, password: string) => {
    const response = await props.onRegister(email, password);
    props.onRegistrationEmail(email.trim().toLocaleLowerCase('es-MX'));
    return response;
  };

  if (stage === 'intro') return <Welcome onCreate={() => navigate('quiz')} onSignIn={() => { setLoginReturn('intro'); navigate('login'); }} />;

  if (stage === 'quiz') return <Onboarding
    initialProfile={props.pendingProfile}
    initialStep={props.pendingProfile ? 8 : 0}
    onExitToAuth={() => { setLoginReturn('intro'); navigate('login'); }}
    onComplete={(profile) => { props.onPendingProfile(profile); navigate('register'); }}
  />;

  return <AuthGate
    key={stage}
    busy={props.busy}
    message={props.message}
    initialView={stage === 'register' ? 'register' : stage === 'verify' ? 'verify' : 'login'}
    initialEmail={stage === 'verify' ? props.pendingRegistrationEmail ?? '' : ''}
    suggestedUsername={normalizeUsername(props.pendingProfile?.preferredName ?? '')}
    onBack={() => navigate(stage === 'login' ? loginReturn : 'quiz')}
    onRegister={register}
    onResendRegistration={props.onResendRegistration}
    onSignIn={props.onSignIn}
    onRequestPasswordRecovery={props.onRequestPasswordRecovery}
    onResetPassword={props.onResetPassword}
    onVerify={props.onVerify}
  />;
}
