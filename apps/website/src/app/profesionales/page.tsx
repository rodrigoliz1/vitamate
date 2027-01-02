import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { PageShell } from "@/components/PageShell";
import { Reveal } from "@/components/Reveal";
import { PRO_URL } from "@/lib";

export const metadata: Metadata = { title: "Nutriólogos y entrenadores", description: "VITAMATE PRO: expedientes, planes, agenda y mensajes para nutriólogos y entrenadores, conectados con la app de quien atiendes." };

const tools = [
  ["Expedientes", "Consultas, mediciones y notas en un solo lugar. Expórtalos en PDF o guarda un respaldo que puedes restaurar."],
  ["Planes de alimentación", "Arma el plan con alimentos, porciones y opciones para cada comida. Si choca con una alergia registrada, te pide confirmarlo."],
  ["Rutinas", "Asigna entrenamientos y mira lo que de verdad se hizo, no sólo lo que se planeó."],
  ["Seguimiento", "Comidas, actividad y avance, sólo de las categorías que cada persona te autorice."],
  ["Agenda y mensajes", "Citas con recordatorio, cuestionarios y conversación directa con cada persona."],
  ["Equipo", "Para clínicas y gimnasios: cada quien ve a quien tiene asignado. La recepción ve la agenda, no los expedientes."],
] as const;
const steps = [
  ["Crea tu cuenta", "Es la misma cuenta de VITAMATE. La usas en el portal y en tu teléfono."],
  ["Verifica tu profesión", "Subes tu cédula, título o certificación. Una persona revisa los documentos antes de activar tu cuenta."],
  ["Invita a quien atiendes", "Recibe tu invitación, decide qué comparte contigo y ve tu plan dentro de su app."],
] as const;
const faqs = [
  ["¿Cuánto cuesta?", "Hoy el portal no tiene costo. Si eso cambia, te avisaremos antes y tú decides si continúas."],
  ["¿Quién ve los expedientes?", "Sólo tú y el equipo que asignes. Se guardan cifrados, entrar pide un segundo paso de seguridad y cada consulta queda registrada."],
  ["¿Mis pacientes necesitan Premium?", "No. Con una cuenta Gratis pueden aceptar tu invitación, ver tu plan y escribirte."],
  ["¿Puedo llevarme mi información?", "Sí. Exportas un PDF por persona o todos juntos, con un respaldo para restaurarlos. Cuidar y conservar los expedientes es responsabilidad tuya."],
] as const;

export default function ProfessionalsPage() {
  return (
    <PageShell>
      <section className="subhero shell"><h1>¿Eres nutriólogo o entrenador?</h1><p>VITAMATE PRO une tu consulta con la vida diaria de quien atiendes. Tú haces el plan; la app le ayuda a seguirlo.</p>
        <div className="actions"><a className="button" href={PRO_URL}>Entrar a VITAMATE PRO</a><a className="button button-ghost" href="#empezar">Cómo empezar</a></div></section>
      <section className="shell tools">{tools.map(([title, text]) => <Reveal key={title}><h2>{title}</h2><p>{text}</p></Reveal>)}</section>
      <section className="band is-graphite" id="empezar">
        <div className="shell"><Reveal className="heading"><h2>Tres pasos y empiezas a atender.</h2></Reveal>
          <ol className="pro-steps">{steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol></div>
      </section>
      <section className="band"><div className="shell week">
        <Reveal><h2>La persona decide qué compartes.</h2></Reveal>
        <Reveal><p>Cada quien autoriza por categoría lo que puedes ver y lo cambia cuando quiera. Tu plan se pone encima del suyo sin borrar nada, y si la relación termina, el suyo regresa.</p><Link className="more" href="/privacidad#s9">Cómo cuidamos los expedientes<Icon name="arrow" /></Link></Reveal>
      </div></section>
      <section className="faq shell"><h2>Antes de empezar</h2><div>{faqs.map(([question, answer]) => <details key={question}><summary>{question}<Icon name="plus" /></summary><p>{answer}</p></details>)}</div></section>
      <section className="closing"><div className="shell"><h2>Tu consulta, también entre consultas.</h2><p>El portal se usa mejor en computadora.</p><a className="button" href={PRO_URL}>Abrir el portal</a></div></section>
    </PageShell>
  );
}
