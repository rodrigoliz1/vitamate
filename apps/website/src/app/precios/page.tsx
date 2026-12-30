import type { Metadata } from "next";
import { AppEntry } from "@/components/AppEntry";
import { Icon } from "@/components/Icon";
import { PageShell } from "@/components/PageShell";

export const metadata: Metadata = { title: "Planes", description: "VITAMATE Gratis y Premium mensual o anual con siete días de prueba para cuentas elegibles." };

const premium = ["VITACOACH por chat, foto y voz", "15 minutos de llamada al mes", "Rutinas que se ajustan a tu progreso", "Plan de comidas semanal con recetas", "Lista del súper con costo estimado"];
const free = ["Registro de calorías y macros", "Búsqueda y código de barras", "Tus propios alimentos guardados", "Rachas, trofeos, Social y Aprende"];

const faqs = [
  ["¿Cómo funciona la prueba?", "Las cuentas elegibles reciben siete días Premium una sola vez. Antes de confirmar verás la fecha y el importe de la primera renovación."],
  ["¿Puedo cancelar?", "Sí. Desde tu cuenta en la app, sin llamadas ni formularios. El acceso permanece hasta terminar el periodo vigente."],
  ["¿Qué ocurre si termina mi suscripción?", "Tu cuenta vuelve automáticamente al plan Gratis. Tus datos se conservan y puedes reactivar Premium desde tu perfil."],
  ["¿VITAMATE reemplaza a un profesional?", "No. Es una herramienta de orientación y seguimiento de bienestar; no diagnostica ni sustituye atención médica, psicológica o nutricional profesional."],
  ["¿Los precios pueden cambiar?", "Si cambian, te avisamos antes de tu siguiente renovación. El importe siempre se confirma antes de cobrar."],
];

const monthlyPrice = Number(process.env.NEXT_PUBLIC_PREMIUM_MONTHLY_MXN ?? 349);
const annualPrice = Number(process.env.NEXT_PUBLIC_PREMIUM_ANNUAL_MXN ?? 2999);
const money = (value: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(value);

export default function PricingPage() {
  const monthly = money(monthlyPrice);
  const saving = Math.round((1 - annualPrice / (monthlyPrice * 12)) * 100);
  return (
    <PageShell>
      <section className="subhero shell"><h1>Empieza gratis. Suma al coach cuando quieras.</h1><p>Siete días de Premium sin costo, una vez por cuenta elegible.</p></section>
      <section className="plans shell">
        <article className="plan is-premium">
          <h2>Premium</h2>
          <div className="plan-prices">
            <div><small>Anual{saving > 0 ? `, ahorras ${saving}%` : ""}</small><strong>{money(annualPrice)}</strong><span>MXN al año, unos {money(Math.round(annualPrice / 12))} al mes</span></div>
            <div><small>Mensual</small><strong>{monthly}</strong><span>MXN al mes</span></div>
          </div>
          <ul className="ticks">{premium.map((item) => <li key={item}><Icon name="check" />{item}</li>)}</ul>
          <AppEntry>Probar 7 días gratis</AppEntry>
          <small className="plan-note">Verás la fecha y el importe del primer cobro antes de confirmar. Cancela cuando quieras.</small>
        </article>
        <article className="plan">
          <h2>Gratis</h2>
          <div className="plan-prices"><div><strong>$0</strong><span>Sin tarjeta</span></div></div>
          <ul className="ticks">{free.map((item) => <li key={item}><Icon name="check" />{item}</li>)}</ul>
          <AppEntry className="button button-ghost">Crear cuenta</AppEntry>
        </article>
      </section>
      <section className="faq shell"><h2>Antes de elegir</h2><div>{faqs.map(([question, answer]) => <details key={question}><summary>{question}<Icon name="plus" /></summary><p>{answer}</p></details>)}</div></section>
    </PageShell>
  );
}
