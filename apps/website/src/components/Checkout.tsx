"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { money, type Choice, type Connection, type PlanId } from "@/lib";
import { api, connect, forgetSession, savedSession, signIn, Trouble, verifyCode, type Access, type CodeKind } from "./account";
import { GetApp } from "./GetApp";

type Step = "loading" | "choose" | "done" | "waiting";
const date = (value: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "long" }).format(new Date(value));
const message = (reason: unknown) => reason instanceof Trouble ? reason.message : "No pudimos completarlo. Inténtalo de nuevo.";
const isPremium = (access: Access | null) => access?.plan === "premium" && ["active", "trialing"].includes(access.status) && (!access.currentPeriodEnd || Date.parse(access.currentPeriodEnd) > Date.now());
export const terms = ({ renews, amount, months }: Choice) => renews ? `Se cobran ${money(amount)} hoy y se renueva cada ${months === 12 ? "año" : "mes"} por el mismo importe hasta que canceles.` : `Un solo pago de ${money(amount)}. No se renueva ni se guarda para otro cobro.`;

export function Checkout({ plans, open, giftDays, connection }: { plans: Choice[]; open: boolean; giftDays: number; connection: Connection | null }) {
  const [step, setStep] = useState<Step>("loading");
  const [picked, setPicked] = useState<PlanId>("year");
  const [email, setEmail] = useState<string | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const started = useRef(false);

  const refresh = useCallback(async () => {
    const { entitlement } = await api<{ entitlement: Access }>("/v1/billing/status");
    setAccess(entitlement); setEmail(savedSession()?.email ?? "");
  }, []);
  const fail = useCallback((reason: unknown) => { if (reason instanceof Trouble && reason.code === "AUTH_REQUIRED") { setEmail(null); setAccess(null); } setError(message(reason)); }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    connect(connection);
    void (async () => {
      const query = new URLSearchParams(window.location.search), wanted = query.get("plan"), paid = query.get("session_id");
      if (plans.some(({ id }) => id === wanted)) setPicked(wanted as PlanId);
      const license = query.get("licencia"), subscription = query.get("checkout");
      if (license || subscription) window.history.replaceState(null, "", "/comprar");
      try {
        if (paid && (license === "lista" || subscription === "success")) {
          const result = await api<{ entitlement: Access; pending: boolean }>(license ? "/v1/billing/license/reconcile" : "/v1/billing/reconcile-checkout", { sessionId: paid });
          setAccess(result.entitlement); setEmail(savedSession()?.email ?? "");
          setStep(result.pending ? "waiting" : "done");
          return;
        }
        if (savedSession()) await refresh();
      } catch (reason) { fail(reason); }
      setStep("choose");
    })();
  }, [connection, fail, plans, refresh]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); } catch (reason) { fail(reason); }
    setBusy(false);
  }
  const leave = (url: string) => { window.location.assign(url); return new Promise<void>(() => undefined); };
  const choice = plans.find(({ id }) => id === picked) ?? plans[0];
  const pay = () => run(async () => {
    const back = { returnUrl: window.location.origin, page: "comprar" };
    const { url } = await api<{ url: string }>(choice.renews ? "/v1/billing/checkout" : "/v1/billing/license/checkout", choice.renews ? { interval: choice.id, ...back } : { plan: choice.id, ...back });
    await leave(url);
  });
  const manage = () => run(async () => leave((await api<{ url: string }>("/v1/billing/portal", { returnUrl: window.location.origin, page: "comprar" })).url));
  const signOut = () => { forgetSession(); setEmail(null); setAccess(null); setError(""); };

  if (step === "loading") return <div className="buy-note" role="status"><p>Un momento…</p></div>;
  if (step === "done") return <div className="buy-note"><h2>Ya tienes Premium.</h2><p>{access?.licenseUntil ? `Tu licencia llega hasta el ${date(access.licenseUntil)}.` : access?.currentPeriodEnd ? `Tu periodo actual termina el ${date(access.currentPeriodEnd)}.` : ""} Abre VITAMATE con {email ? <strong>{email}</strong> : "este mismo correo"} y lo verás activo.</p><GetApp /></div>;
  if (step === "waiting") return <div className="buy-note"><h2>Falta que se confirme tu pago.</h2><p>Si pagaste en efectivo puede tardar hasta un día hábil. Premium se activa solo en tu cuenta; no hace falta pagar otra vez.</p><button className="button" type="button" disabled={busy} onClick={() => void run(async () => { await refresh(); setStep("choose"); })}>Revisar mi cuenta</button></div>;

  const premium = isPremium(access), renewing = premium && !access?.cancelAtPeriodEnd && (access?.source === "stripe" || access?.source === "apple");
  const group = (renews: boolean, title: string, note: string) => <fieldset><legend>{title}</legend><p>{note}</p>{plans.filter((plan) => plan.renews === renews).map((plan) => (
    <label key={plan.id} className="buy-option"><input type="radio" name="plan" value={plan.id} checked={picked === plan.id} onChange={() => setPicked(plan.id)} /><span><strong>{plan.name}</strong>{plan.months > 1 && <small>{money(Math.round(plan.amount / plan.months))} por mes</small>}</span><b>{money(plan.amount)}</b></label>
  ))}</fieldset>;

  return (
    <div className="buy">
      <div className="buy-plans">{group(true, "Suscripción", "Se renueva sola y la cancelas cuando quieras.")}{group(false, "Un solo pago", "Pagas el tiempo que quieres. No se renueva.")}</div>
      <aside className="buy-side">
        <h2>Premium {choice.renews ? choice.name.toLowerCase() : `por ${choice.name}`}</h2>
        <strong className="buy-total">{money(choice.amount)} <small>MXN, IVA incluido</small></strong>
        <p>{terms(choice)}</p>
        {!open ? <><p className="buy-soon">Los pagos en la web abren muy pronto.{giftDays > 0 && ` Mientras tanto, tu cuenta nueva incluye ${giftDays} días de Premium de regalo.`}</p><GetApp className="button button-wide" /></>
          : email === null ? <Identify onDone={() => run(refresh)} />
          : <>
            <p className="buy-who"><span>{email}</span><button type="button" onClick={signOut}>Cambiar</button></p>
            {premium && <p className="buy-soon">{access?.source === "license" || access?.licenseUntil ? `Tienes Premium hasta el ${date(access.licenseUntil ?? access.currentPeriodEnd!)}.` : renewing ? "Ya tienes una suscripción que se renueva sola." : access?.currentPeriodEnd ? `Tienes Premium hasta el ${date(access.currentPeriodEnd)}.` : "Ya tienes Premium."}{!choice.renews && !renewing && " Lo que compres se suma al final."}</p>}
            {renewing || (premium && choice.renews) ? access?.source === "stripe" ? <button className="button button-wide" type="button" disabled={busy} onClick={() => void manage()}>Administrar mi suscripción</button> : <p>{access?.source === "apple" ? "La compraste en App Store: se administra desde tu iPhone, en Ajustes, tu nombre, Suscripciones." : "Puedes suscribirte cuando termine, o sumar tiempo ahora con un solo pago."}</p>
              : <button className="button button-wide" type="button" disabled={busy} onClick={() => void pay()}>{busy ? "Abriendo el pago…" : "Ir a pagar"}</button>}
          </>}
        {error && <p className="buy-error" role="alert">{error}</p>}
        <small className="buy-legal">El pago se hace en Stripe; VITAMATE no ve tu tarjeta. Al comprar aceptas los <Link href="/terminos#s7">términos</Link>.</small>
      </aside>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="buy-field"><span>{label}</span>{children}</label>; }

/** Entrar o crear la cuenta. Quien se registra con contraseña confirma su correo con un código, igual que en la app. */
function Identify({ onDone }: { onDone(): Promise<void> }) {
  const [mode, setMode] = useState<"enter" | "create" | "code">("enter");
  const [kind, setKind] = useState<CodeKind>("signup");
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [code, setCode] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const clean = email.trim().toLowerCase();
  async function run(action: () => Promise<void>) { if (busy) return; setBusy(true); setError(""); try { await action(); } catch (reason) { setError(message(reason)); } setBusy(false); }
  const ask = async (path: string, body: object) => { const { verificationType } = await api<{ verificationType: CodeKind }>(path, body, false); setKind(verificationType); setCode(""); setMode("code"); };
  const submit = (event: FormEvent) => { event.preventDefault(); void run(async () => {
    if (mode === "create") return ask("/v1/auth/register", { email: clean, password });
    if (mode === "code") await verifyCode(clean, code, kind); else await signIn(clean, password);
    await onDone();
  }); };
  return (
    <form className="buy-form" onSubmit={submit}>
      <h3>{mode === "create" ? "Crea tu cuenta" : mode === "code" ? "Escribe el código" : "Entra con tu cuenta"}</h3>
      {mode === "code" ? <>
        <p>Si <strong>{clean}</strong> tiene cuenta, recibirá un código en unos segundos. Revisa también el correo no deseado.</p>
        <Field label="Código"><input inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={10} autoFocus value={code} onChange={({ target }) => setCode(target.value.replace(/\D/g, ""))} /></Field>
      </> : <>
        <Field label="Correo"><input type="email" autoComplete="email" required value={email} onChange={({ target }) => setEmail(target.value)} /></Field>
        <Field label="Contraseña"><input type="password" autoComplete={mode === "create" ? "new-password" : "current-password"} required minLength={mode === "create" ? 10 : undefined} value={password} onChange={({ target }) => setPassword(target.value)} /></Field>
        {mode === "create" && <small>Al menos 10 caracteres. Al crear tu cuenta confirmas que tienes 18 años o más y aceptas los <Link href="/terminos">términos</Link> y el <Link href="/privacidad">aviso de privacidad</Link>.</small>}
      </>}
      {error && <p className="buy-error" role="alert">{error}</p>}
      <button className="button button-wide" disabled={busy}>{busy ? "Un momento…" : mode === "create" ? "Crear cuenta" : "Continuar"}</button>
      <div className="buy-links">
        {mode === "enter" && <><button type="button" onClick={() => { setMode("create"); setError(""); }}>No tengo cuenta</button><button type="button" disabled={busy} onClick={() => clean.includes("@") ? void run(() => ask("/v1/auth/request-password-reset", { email: clean })) : setError("Escribe primero tu correo.")}>Entrar con un código</button></>}
        {mode !== "enter" && <button type="button" onClick={() => { setMode("enter"); setError(""); }}>Ya tengo cuenta</button>}
      </div>
    </form>
  );
}
