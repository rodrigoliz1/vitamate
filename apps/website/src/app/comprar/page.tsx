import type { Metadata } from "next";
import { Checkout } from "@/components/Checkout";
import { PageShell } from "@/components/PageShell";
import { choices, getConnection, getPlans } from "@/lib";

export const metadata: Metadata = { title: "Comprar Premium", description: "Suscripción o un solo pago. Usa la misma cuenta en la app y en la web.", robots: { index: false } };

export default async function BuyPage() {
  const [plans, connection] = await Promise.all([getPlans(), getConnection()]);
  return <PageShell><section className="subhero is-compact shell"><h1>Elige tu Premium.</h1><p>Queda en tu cuenta de VITAMATE: lo usas en iPhone, Android y computadora.</p></section><section className="shell"><Checkout plans={choices(plans)} open={plans.open} giftDays={plans.giftDays} connection={connection} /></section></PageShell>;
}
