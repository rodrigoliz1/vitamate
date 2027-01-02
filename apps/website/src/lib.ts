/** Mientras no haya enlace de App Store, el sitio dice «Próximamente» y manda a /descargar. Para abrirlo basta esta variable. */
export const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL || null;
export const WEB_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://app.vitamate.mx";
export const PRO_URL = process.env.NEXT_PUBLIC_PRO_URL || "https://pro.vitamate.mx";
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api.vitamate.mx";

export type PlanId = "month" | "year" | "license_3" | "license_6" | "license_12";
export interface Plans {
  /** Si ya se puede pagar de verdad. */
  open: boolean;
  /** Días de Premium de regalo para cuentas nuevas. */
  giftDays: number;
  offers: Array<{ interval: "month" | "year"; amount: number; currency: string }>;
  licenses: Array<{ id: PlanId; months: number; amount: number; currency: string }>;
}
/** Lo que se muestra si el servidor no contesta. Con `open` en falso nadie puede pagar un precio viejo. */
const FALLBACK: Plans = {
  open: false, giftDays: 0,
  offers: [{ interval: "month", amount: 34900, currency: "mxn" }, { interval: "year", amount: 299900, currency: "mxn" }],
  licenses: [{ id: "license_3", months: 3, amount: 99900, currency: "mxn" }, { id: "license_6", months: 6, amount: 179900, currency: "mxn" }, { id: "license_12", months: 12, amount: 329900, currency: "mxn" }],
};
export async function getPlans(): Promise<Plans> {
  try {
    const answer = await fetch(`${API_URL}/v1/billing/plans`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(6000) });
    if (!answer.ok) return FALLBACK;
    const plans = await answer.json() as Plans;
    return { ...plans, offers: plans.offers.length ? plans.offers : FALLBACK.offers };
  } catch { return FALLBACK; }
}
/** Dónde inicia sesión la cuenta de VITAMATE. Lo publica la app web con cada versión. */
export interface Connection { url: string; key: string }
export async function getConnection(): Promise<Connection | null> {
  try {
    const answer = await fetch(`${WEB_APP_URL}/web-config.json`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(6000) });
    const { url, key } = await answer.json() as Partial<Connection>;
    return answer.ok && url && key ? { url, key } : null;
  } catch { return null; }
}
export const money = (cents: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(cents / 100);

export interface Choice { id: PlanId; name: string; amount: number; months: number; renews: boolean }
export function choices({ offers, licenses }: Plans): Choice[] {
  return [
    ...[...offers].reverse().map(({ interval, amount }) => ({ id: interval, name: interval === "year" ? "Anual" : "Mensual", amount, months: interval === "year" ? 12 : 1, renews: true })),
    ...licenses.map(({ id, months, amount }) => ({ id, name: `${months} meses`, amount, months, renews: false })),
  ];
}
