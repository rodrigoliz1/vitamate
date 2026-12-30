import type { Metadata } from "next";
import { Icon } from "@/components/Icon";
import { PageShell } from "@/components/PageShell";
import { Reveal } from "@/components/Reveal";

export const metadata: Metadata = { title: "Fuentes y metodología", description: "Transparencia sobre las fuentes de datos y límites de las estimaciones de VITAMATE." };

const sources = [
  { tag: "Nutrición", name: "USDA FoodData Central", href: "https://fdc.nal.usda.gov/", text: "Referencia de composición nutricional para alimentos genéricos y productos disponibles en su catálogo." },
  { tag: "Productos", name: "Open Food Facts", href: "https://world.openfoodfacts.org/", text: "Datos colaborativos de productos y códigos de barras. Pueden ser incompletos y siempre deben contrastarse con la etiqueta." },
  { tag: "Precios", name: "PROFECO · Quién es Quién en los Precios", href: "https://datos.profeco.gob.mx/datos_abiertos/qqp.php", text: "Observaciones de precios, establecimientos, presentaciones y localidades para estimar el costo de compra en México." },
  { tag: "Actualización de precios", name: "INEGI · INPC", href: "https://www.inegi.org.mx/app/indicesdeprecios/CalculadoraInflacion.aspx", text: "Nivel absoluto mensual del INPC general para actualizar observaciones antiguas cuando no existe información suficientemente reciente." },
] as const;

const steps = [
  ["Normalizar", "Pasamos cada ingrediente a gramos, mililitros o piezas para comparar presentaciones."],
  ["Priorizar", "Primero tu ciudad, lo más reciente y la coincidencia exacta; después ampliamos la búsqueda."],
  ["Depurar", "Usamos la mediana y descartamos valores fuera de rango. El INPC sólo actualiza datos históricos."],
  ["Comunicar", "Mostramos un rango con su fuente, fecha, muestra y nivel de confianza."],
] as const;

export default function SourcesPage() {
  return (
    <PageShell>
      <section className="subhero shell"><h1>De dónde vienen los datos.</h1><p>Combinamos fuentes oficiales, bases abiertas y lo que tú registras. Una estimación siempre se presenta como estimación.</p></section>
      <section className="sources shell">{sources.map(({ name, tag, href, text }) => <Reveal key={name}><a href={href} target="_blank" rel="noreferrer"><small>{tag}</small><h2>{name}</h2><p>{text}</p><span className="more">Abrir la fuente<Icon name="external" /></span></a></Reveal>)}</section>
      <section className="shell method">
        <Reveal><h2>Cómo se calcula un precio.</h2></Reveal>
        <ol>{steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol>
        <p className="note">Los precios cambian según tienda, marca, presentación, ciudad y fecha. Los datos nutricionales también pueden tener errores o variar con la preparación: ante una alergia, manda la etiqueta.</p>
      </section>
    </PageShell>
  );
}
