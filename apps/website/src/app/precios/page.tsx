import type { Metadata } from "next";
import Link from "next/link";
import { GetApp } from "@/components/GetApp";
import { Icon } from "@/components/Icon";
import { PageShell } from "@/components/PageShell";
import { choices, getPlans, money } from "@/lib";

export const metadata: Metadata = { title: "Planes", description: "VITAMATE Gratis y Premium: suscripción mensual o anual, o licencias de 3, 6 y 12 meses de un solo pago." };

const premium = ["VITACOACH por chat, foto y voz", "15 minutos de llamada al mes", "Plan de comidas semanal con recetas", "Lista del súper con costo estimado", "Registro de comida con una foto", "Progreso, tendencias y ajustes de tu plan", "Vidas infinitas en VitaLingo"];
const free = ["Registro de calorías y macros", "Búsqueda y código de barras", "Entrenamientos guiados y VITARUN", "VitaLingo, VITALEARN y VITASOUL", "Social, mensajes, juegos y retos", "El plan de tu nutriólogo o entrenador"];

export default async function PricingPage() {
  const plans = await getPlans(), all = choices(plans), year = all.find(({ id }) => id === "year")!, month = all.find(({ id }) => id === "month")!;
  const saving = Math.round((1 - year.amount / (month.amount * 12)) * 100);
  const faqs = [
    ...(plans.giftDays ? [["¿Hay una prueba?", `Sí. Una cuenta nueva puede activar ${plans.giftDays} días de Premium de regalo, una sola vez. No pide tarjeta y no se cobra nada al terminar.`]] : []),
    ["¿Suscripción o un solo pago?", "La suscripción anual es la más barata y se renueva sola. Con un solo pago compras 3, 6 o 12 meses; al terminar no hay otro cobro. Lo que incluyen es lo mismo."],
    ["¿Puedo comprar más tiempo antes de que termine?", "Sí, con las licencias de un solo pago. Los meses nuevos empiezan cuando acaban los que ya tienes, así que no pierdes días."],
    ["¿Es lo mismo que en el App Store?", "Sí, es el mismo Premium en la misma cuenta. Lo que compras en el App Store lo cobra y administra Apple; lo que compras aquí, Stripe. Las licencias de un solo pago sólo se venden aquí."],
    ["¿Puedo cancelar?", "Sí, desde tu cuenta y sin llamadas. Conservas Premium hasta que termine el periodo que ya pagaste."],
    ["¿Qué pasa cuando termina?", "Tu cuenta vuelve a Gratis y tus datos se conservan. Puedes reactivarlo cuando quieras."],
    ["¿Necesito Premium para mi nutriólogo?", "No. Si te atiende un profesional con VITAMATE PRO, ves su plan con una cuenta Gratis."],
  ];
  return (
    <PageShell>
      <section className="subhero shell"><h1>Empieza gratis. Suma al coach cuando quieras.</h1><p>{plans.giftDays ? `Tu cuenta nueva incluye ${plans.giftDays} días de Premium de regalo, sin tarjeta.` : "Sin tarjeta para empezar."}</p></section>
      <section className="plans shell">
        <article className="plan is-premium">
          <h2>Premium</h2>
          <div className="plan-prices">
            <div><small>Anual{saving > 0 ? `, ahorras ${saving}%` : ""}</small><strong>{money(year.amount)}</strong><span>MXN al año, unos {money(Math.round(year.amount / 12))} al mes</span></div>
            <div><small>Mensual</small><strong>{money(month.amount)}</strong><span>MXN al mes</span></div>
          </div>
          <ul className="ticks">{premium.map((item) => <li key={item}><Icon name="check" />{item}</li>)}</ul>
          <div className="actions"><Link className="button" href="/comprar?plan=year">{plans.open ? "Suscribirme" : "Ver opciones"}</Link></div>
          <small className="plan-note">{plans.open ? "Se renueva hasta que canceles. Precios con IVA incluido." : "Los pagos en la web abren muy pronto. Precios con IVA incluido."}</small>
        </article>
        <article className="plan">
          <h2>Gratis</h2>
          <div className="plan-prices"><div><strong>$0</strong><span>Sin tarjeta</span></div></div>
          <ul className="ticks">{free.map((item) => <li key={item}><Icon name="check" />{item}</li>)}</ul>
          <GetApp className="button button-ghost" />
        </article>
      </section>
      <section className="shell licenses" id="licencias">
        <div><h2>¿Prefieres un solo pago?</h2><p>Compra el tiempo que quieres. El mismo Premium, sin renovación.</p></div>
        <ul>{all.filter(({ renews }) => !renews).map(({ id, name, amount, months }) => <li key={id}><Link href={`/comprar?plan=${id}`}><span>{name}</span><strong>{money(amount)}</strong><small>{money(Math.round(amount / months))} por mes</small><Icon name="arrow" /></Link></li>)}</ul>
      </section>
      <section className="faq shell"><h2>Antes de elegir</h2><div>{faqs.map(([question, answer]) => <details key={question}><summary>{question}<Icon name="plus" /></summary><p>{answer}</p></details>)}</div></section>
    </PageShell>
  );
}
