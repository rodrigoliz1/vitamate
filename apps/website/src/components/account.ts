import { API_URL, type Connection } from "@/lib";

/** La misma cuenta de la app. La sesión vive sólo en esta pestaña: alcanza para ir a pagar y volver. */
let connection: Connection | null = null;
export const connect = (next: Connection | null) => { connection = next; };
const STORE = "vitamate-comprar";
export interface Session { token: string; refresh: string; email: string; expires: number }
export interface Access { plan: "free" | "premium"; status: string; source: "none" | "stripe" | "apple" | "license"; billingInterval: "month" | "year" | null; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; licenseUntil: string | null }
export type CodeKind = "signup" | "email" | "recovery";

export class Trouble extends Error { constructor(message: string, readonly code = "", readonly status = 0) { super(message); } }
const OFFLINE = "No hay conexión con VITAMATE. Revisa tu internet e inténtalo de nuevo.";

export function savedSession(): Session | null { try { return JSON.parse(window.sessionStorage.getItem(STORE) ?? "null") as Session | null; } catch { return null; } }
export function forgetSession() { try { window.sessionStorage.removeItem(STORE); } catch { /* Sin almacenamiento no hay nada que borrar. */ } }

async function auth(path: string, body: object): Promise<Session> {
  if (!connection) throw new Trouble("No pudimos entrar. Inténtalo de nuevo en unos minutos.");
  const answer = await fetch(`${connection.url}/auth/v1/${path}`, { method: "POST", headers: { apikey: connection.key, "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => { throw new Trouble(OFFLINE); });
  const data = await answer.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; user?: { email?: string } };
  if (!answer.ok || !data.access_token || !data.refresh_token) throw new Trouble("", "AUTH", answer.status);
  const session = { token: data.access_token, refresh: data.refresh_token, email: data.user?.email ?? "", expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
  try { window.sessionStorage.setItem(STORE, JSON.stringify(session)); } catch { /* Navegación privada: la sesión dura lo que dure la página. */ }
  return session;
}
const explain = (reason: unknown, wrong: string) => { if (reason instanceof Trouble && reason.code === "AUTH") throw new Trouble(reason.status === 429 ? "Demasiados intentos. Espera unos minutos." : reason.status >= 500 ? "No pudimos entrar. Inténtalo de nuevo en un momento." : wrong); throw reason; };
export const signIn = (email: string, password: string) => auth("token?grant_type=password", { email, password }).catch((reason) => explain(reason, "El correo o la contraseña no coinciden."));
export const verifyCode = (email: string, token: string, type: CodeKind) => auth("verify", { email, token, type }).catch((reason) => explain(reason, "Ese código no coincide o ya venció. Usa el más reciente."));

/** La renovación se comparte: dos llamadas a la vez no gastan dos veces la misma llave. */
let renewing: Promise<Session> | null = null;
async function current(): Promise<Session> {
  const session = savedSession();
  if (!session) throw new Trouble("Inicia sesión para continuar.", "AUTH_REQUIRED", 401);
  if (session.expires > Date.now() + 60_000) return session;
  renewing ??= auth("token?grant_type=refresh_token", { refresh_token: session.refresh }).finally(() => { renewing = null; });
  return renewing.catch((reason: Trouble) => { if (reason.code !== "AUTH") throw reason; forgetSession(); throw new Trouble("Tu sesión terminó. Entra otra vez.", "AUTH_REQUIRED", 401); });
}
export async function api<T>(path: string, body?: object, withSession = true): Promise<T> {
  const headers: Record<string, string> = body ? { "content-type": "application/json" } : {};
  if (withSession) headers.authorization = `Bearer ${(await current()).token}`;
  const answer = await fetch(`${API_URL}${path}`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined }).catch(() => { throw new Trouble(OFFLINE); });
  const data = await answer.json().catch(() => ({})) as T & { message?: string; code?: string };
  if (answer.status === 401) { forgetSession(); throw new Trouble("Tu sesión terminó. Entra otra vez.", "AUTH_REQUIRED", 401); }
  if (!answer.ok) throw new Trouble(data.message ?? "No pudimos completarlo. Inténtalo de nuevo.", data.code, answer.status);
  return data;
}
