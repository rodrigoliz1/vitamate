import type { Metadata } from "next";
import { PageShell } from "@/components/PageShell";
import { Reveal } from "@/components/Reveal";

export const metadata: Metadata = { title: "Nosotros", description: "La misión y los principios detrás de VITAMATE." };

const principles = [
  ["Practicidad", "Una recomendación sólo sirve si cabe en tu horario, tu presupuesto y tu cocina."],
  ["Transparencia", "Mostramos fuentes, supuestos y límites. Una estimación se presenta como estimación."],
  ["Autonomía", "Tú corriges, cambias, borras y decides. VITAMATE acompaña; no reemplaza tu criterio."],
  ["Continuidad", "El progreso se mira en semanas y tendencias, no en un momento aislado."],
] as const;

export default function AboutPage() {
  return (
    <PageShell>
      <section className="subhero shell"><h1>Vitalidad con compañía.</h1><p>VITAMATE nació en México de una convicción sencilla: la mejor rutina no es la más rígida, sino la que entiende a la persona que intenta vivirla.</p></section>
      <section className="shell story"><Reveal><h2>Que la información acompañe, no que persiga.</h2></Reveal><Reveal><p>Entrenar, comer y descansar están conectados, pero casi siempre viven en aplicaciones distintas que te piden adaptarte a ellas. Queremos invertir esa relación.</p><p>La tecnología propone, explica y recuerda; la decisión es tuya. Cada registro debe servir para entenderte mejor, nunca para castigarte.</p></Reveal></section>
      <section className="shell principles">{principles.map(([title, text]) => <Reveal key={title}><h3>{title}</h3><p>{text}</p></Reveal>)}</section>
    </PageShell>
  );
}
