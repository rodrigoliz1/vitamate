import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Lockup } from '@vitamate/brand';
import { auth, configured } from './api';
import { Button, Field, Qr, useAction } from './ui';

type Step = 'loading' | 'password' | 'enroll' | 'code' | 'in';
/** Correo y contraseña, y siempre un segundo paso: aquí se ven expedientes de otras personas. */
export function Gate({ children }: { children: ReactNode }) {
  const [step, setStep] = useState<Step>('loading');
  const check = async () => {
    const { data: { session } } = await auth.getSession();
    if (!session) return setStep('password');
    const { data } = await auth.mfa.getAuthenticatorAssuranceLevel();
    if (data?.currentLevel === 'aal2') return setStep('in');
    setStep(data?.nextLevel === 'aal2' ? 'code' : 'enroll');
  };
  useEffect(() => { void check(); const again = () => void check(); window.addEventListener('vitamate-pro-auth', again); const { data } = auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') setStep('password'); }); return () => { window.removeEventListener('vitamate-pro-auth', again); data.subscription.unsubscribe(); }; }, []);
  if (step === 'in') return <>{children}</>;
  return <main className="gate"><section><Lockup className="gate__logo" /><span className="gate__pro">PRO</span>{!configured ? <p>Falta configurar la conexión de este portal.</p> : step === 'loading' ? <p aria-busy="true">Un momento…</p> : step === 'password' ? <Password onDone={check} /> : step === 'enroll' ? <Enroll onDone={check} /> : <Code onDone={check} />}{(step === 'enroll' || step === 'code') && <Button tone="quiet" onClick={() => void auth.signOut()}>Entrar con otra cuenta</Button>}</section></main>;
}
function Password({ onDone }: { onDone(): Promise<void> }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), { busy, run } = useAction();
  const submit = (event: FormEvent) => { event.preventDefault(); void run(async () => { const { error } = await auth.signInWithPassword({ email: email.trim(), password }); if (error) throw new Error(error.status === 400 ? 'El correo o la contraseña no coinciden.' : 'No pudimos iniciar sesión. Inténtalo de nuevo.'); await onDone(); }); };
  return <form onSubmit={submit}><h1>Entra con tu cuenta de VITAMATE</h1><p>Es la misma que usas en la app. Si no tienes, créala ahí primero.</p><Field label="Correo"><input type="email" autoComplete="username" required value={email} onChange={({ target }) => setEmail(target.value)} /></Field><Field label="Contraseña"><input type="password" autoComplete="current-password" required value={password} onChange={({ target }) => setPassword(target.value)} /></Field><Button tone="main" type="submit" busy={busy}>Entrar</Button></form>;
}
const digits = (value: string) => value.replace(/\D/g, '').slice(0, 6);
function Code({ onDone }: { onDone(): Promise<void> }) {
  const [code, setCode] = useState(''), { busy, run } = useAction();
  const submit = (event: FormEvent) => { event.preventDefault(); void run(async () => { const { data } = await auth.mfa.listFactors(), factor = data?.totp[0]; if (!factor) return onDone(); const { error } = await auth.mfa.challengeAndVerify({ factorId: factor.id, code }); if (error) { setCode(''); throw new Error('Ese código no coincide. Usa el más reciente.'); } await onDone(); }); };
  return <form onSubmit={submit}><h1>Confirma que eres tú</h1><p>Escribe el código de 6 números de tu app de autenticación.</p><Field label="Código"><input className="code" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={({ target }) => setCode(digits(target.value))} /></Field><Button tone="main" type="submit" busy={busy} disabled={code.length < 6}>Continuar</Button></form>;
}
function Enroll({ onDone }: { onDone(): Promise<void> }) {
  const [factor, setFactor] = useState<{ id: string; uri: string; secret: string } | null>(null), [code, setCode] = useState(''), { busy, run } = useAction();
  const start = () => void run(async () => {
    // Un intento que se quedó a medias impediría crear otro con el mismo nombre.
    const { data: old } = await auth.mfa.listFactors(); for (const one of old?.all ?? []) if (one.status !== 'verified') await auth.mfa.unenroll({ factorId: one.id });
    const { data, error } = await auth.mfa.enroll({ factorType: 'totp', friendlyName: 'VITAMATE PRO' }); if (error) throw new Error('No pudimos preparar el segundo paso. Inténtalo de nuevo.'); setFactor({ id: data.id, uri: data.totp.uri, secret: data.totp.secret });
  });
  const submit = (event: FormEvent) => { event.preventDefault(); void run(async () => { const { error } = await auth.mfa.challengeAndVerify({ factorId: factor!.id, code }); if (error) { setCode(''); throw new Error('Ese código no coincide. Usa el más reciente.'); } await onDone(); }); };
  if (!factor) return <div><h1>Protege tu cuenta profesional</h1><p>Aquí verás información de otras personas. Por eso, además de tu contraseña, pedimos un código de una app como Contraseñas de iPhone, Google Authenticator o 1Password.</p><Button tone="main" busy={busy} onClick={start}>Configurar</Button></div>;
  return <form onSubmit={submit}><h1>Escanea este código</h1><p>Ábrelo con tu app de autenticación y escribe los 6 números que te dé.</p><Qr text={factor.uri} label="Código QR para tu app de autenticación" /><details><summary>No puedo escanearlo</summary><code>{factor.secret}</code></details><Field label="Código"><input className="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={({ target }) => setCode(digits(target.value))} /></Field><Button tone="main" type="submit" busy={busy} disabled={code.length < 6}>Activar</Button></form>;
}
