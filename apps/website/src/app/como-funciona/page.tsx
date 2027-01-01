import type { Metadata } from "next";
import { AppEntry } from "@/components/AppEntry";
import { PageShell } from "@/components/PageShell";
import { Phone } from "@/components/Phone";
import { Reveal } from "@/components/Reveal";

export const metadata: Metadata = { title: "Cómo funciona", description: "De unas preguntas a un plan que se ajusta cada semana." };

const steps = [
  ["Cuéntanos cómo vives", "Objetivo, experiencia, horarios, gustos, restricciones, presupuesto y dónde prefieres entrenar. Toma unos cinco minutos y se puede cambiar cuando quieras."],
  ["Recibe una semana posible", "Entrenamientos y comidas alrededor de tu disponibilidad. Cambia cualquier propuesta con un toque."],
  ["Registra como te salga", "Texto, voz, foto, búsqueda o código de barras. Si algo es una estimación, te lo decimos y lo confirmas."],
  ["Ajusta y sigue", "El balance semanal y tu esfuerzo percibido definen el siguiente paso, sin borrar lo avanzado por un día distinto."],
] as const;

export default function HowItWorksPage() {
  return (
    <PageShell>
      <section className="subhero shell"><h1>Cinco minutos de preguntas. Una semana lista.</h1><p>Después, cada registro hace que el plan se parezca más a ti.</p></section>
      <section className="steps shell">
        <div className="steps-phone"><Phone shot="hoy" alt="Pantalla Hoy con racha y nutrición del día" /></div>
        <ol>{steps.map(([title, text]) => <li key={title}><Reveal><h2>{title}</h2><p>{text}</p></Reveal></li>)}</ol>
      </section>
      <section className="shell pair">
        <Reveal className="tile is-dark"><div><h3>Una meta semanal, siete oportunidades</h3><p>Calorías, macros y actividad se miran juntas. Lo que falta hoy se reparte en los días que quedan.</p></div></Reveal>
        <Reveal className="tile is-lime"><div><h3>VITAMATE propone, tú decides</h3><p>Una foto de comida no es una verdad absoluta. Corrige cantidades, rechaza opciones y edita tus datos cuando quieras.</p></div></Reveal>
      </section>
      <section className="closing"><div className="shell"><h2>No necesitas tener todo resuelto.</h2><p>Empieza con lo que comiste hoy.</p><AppEntry>Crear mi perfil</AppEntry></div></section>
    </PageShell>
  );
}
