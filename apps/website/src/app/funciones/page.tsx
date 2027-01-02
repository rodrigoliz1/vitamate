import type { Metadata } from "next";
import { GetApp } from "@/components/GetApp";
import { Icon } from "@/components/Icon";
import { PageShell } from "@/components/PageShell";
import { Phone } from "@/components/Phone";
import { Reveal } from "@/components/Reveal";

export const metadata: Metadata = { title: "Funciones", description: "VITACOACH, entrenamiento guiado, plan de comidas, VITARUN, idiomas, lecturas, comunidad y seguimiento semanal en VITAMATE." };

const functions = [
  { id: "vitacoach", title: "VITACOACH", lead: "Conversación que se convierte en progreso.", text: "Habla por chat o voz sobre lo que comiste, tu entrenamiento, tu cansancio o tus dudas. Con tu permiso guarda lo útil para responderte con continuidad.", items: ["Registra comidas, sueño y actividad desde el chat", "Analiza fotos de alimentos antes de que confirmes", "Llamadas de voz, 15 minutos al mes en Premium", "Chat temporal y borrado de la conversación"], shots: [["coach", "Conversación con VITACOACH"]] },
  { id: "entrenamiento", title: "Entrenamiento", lead: "Una rutina estable que evoluciona contigo.", text: "Elige casa o gimnasio. Registra cada serie, repetición y peso; el historial decide cuándo conviene subir.", items: ["Guía serie por serie con cronómetro de descanso", "Imágenes de técnica en cada ejercicio", "Meta semanal de actividad, no un castigo diario", "Sesión en la pantalla bloqueada del iPhone y en tu Apple Watch"], shots: [["entrenar", "Rutina de la semana"], ["guiado", "Entrenamiento guiado"]] },
  { id: "nutricion", title: "Nutrición", lead: "Comidas, macros y súper en un solo plan.", text: "Recibe dos alternativas por comida, adaptadas a tus gustos, restricciones, presupuesto y forma de cocinar.", items: ["Registro por búsqueda, código de barras, foto o texto", "Porciones en gramos y macros calculados", "Variedad diaria o cocinar por lotes", "Lista del súper con costo estimado"], shots: [["plan", "Plan de comidas de la semana"], ["nutricion", "Registro diario de comida"]] },
  { id: "aprende", title: "Aprende", lead: "Ideas buenas, en dos minutos.", text: "Elige un tema y sigue una ruta corta. Son síntesis nuestras, con sus fuentes a la vista; no sustituyen al libro ni a una persona profesional.", items: ["Nutrición, entrenamiento, sueño, hábitos, dinero, negocios, comunicación y derecho", "Versión en audio, también con la pantalla bloqueada en iPhone", "Una pregunta para fijar la idea y tu propia nota", "Ajedrez, damas, dominó, VitaCards, Cuatro en línea, sudoku y crucigramas, contra VITAMATE o tus amistades"], shots: [["aprende", "Temas y lectura de hoy"], ["lectura", "Lectura con audio"]] },
  { id: "social", title: "Social", lead: "Lo que se comparte, se sostiene.", text: "Tu gente ve lo que tú decidas mostrar. Las metas se comparan contra el plan de cada quien, así que nadie compite por entrenar de más.", items: ["Momentos: una captura al día, a la misma hora que tus amigos", "Historias destacadas y reels de hasta 3 minutos", "Buscador de cuentas, publicaciones, reels y hashtags", "Transmisiones en vivo desde cualquier cuenta, con productos en pantalla si tienes tienda", "Mensajes cifrados con entrega y lectura, stickers propios, grupos y llamadas", "Retos en equipo o uno contra uno", "VITASHOP: un mercado para comprar y vender bienestar", "Bloqueo, reportes, perfil privado y borrado definitivo"], shots: [["momentos", "Momentos del día"], ["social", "Publicación en Social"]] },
  { id: "vitarun", title: "VITARUN", lead: "Tu ruta, tu ritmo.", text: "Graba corridas, caminatas y rodadas con GPS. Ves tu mapa, tus tiempos por kilómetro y cómo te sentiste.", items: ["Planes que se aligeran si te duele algo o te cuesta de más", "Tus récords en cada distancia", "Comparte tu ubicación en vivo sólo con quien elijas", "El inicio y el final de tu ruta se ocultan al publicar"], shots: [["vitarun", "Actividad de VITARUN con mapa"]] },
  { id: "vitalingo", title: "VitaLingo", lead: "Un idioma, unos minutos al día.", text: "Once idiomas, desde el que tú hablas. Escuchas, armas frases, escribes y hablas; lo que fallas vuelve hasta que te sale.", items: ["Repaso de tus errores y tus palabras", "Examen de ubicación si ya sabes algo", "Funciona sin internet", "Conjugador y diccionario de cada palabra"], shots: [["vitalingo", "Camino de lecciones de VitaLingo"]] },
  { id: "vitasoul", title: "VITASOUL", lead: "Un momento para parar.", text: "Respiración, sonidos para dormir y un diario que sólo ves tú. Si quieres, también acompaña tu fe.", items: ["Diez ambientes que puedes mezclar", "Tu diario y tus creencias se guardan cifrados en tu teléfono", "Sin rachas ni puntos"], shots: [["vitasoul", "VITASOUL, pantalla de calma"]] },
  { id: "progreso", title: "Progreso", lead: "Datos para decidir, no para juzgar.", text: "Mira tu tendencia, entiende los excesos y los faltantes, y cambia tus metas cuando cambie tu vida.", items: ["Balance semanal flexible", "Historial de peso, comida, sueño y actividad", "Rachas con comodines, niveles y trofeos", "Respaldo en la nube y uso sin conexión"], shots: [["progreso", "Peso actual y mediciones recientes"], ["logros", "Racha, nivel y metas de la semana"]] },
] as const;

export default function FunctionsPage() {
  return (
    <PageShell>
      <section className="subhero shell"><h1>Todo en el mismo lugar, hablando entre sí.</h1><p>Lo que comes, cómo entrenas y cómo duermes comparten contexto. Por eso el siguiente paso tiene sentido.</p>
        <nav className="jump" aria-label="Funciones">{functions.map(({ id, title }) => <a key={id} href={`#${id}`}>{title}</a>)}</nav></section>
      <div className="function-list shell">
        {functions.map(({ id, title, lead, text, items, shots }) => (
          <section id={id} key={id}>
            <Reveal className="copy"><h2>{title}</h2><p className="lead">{lead}</p><p>{text}</p><ul className="ticks">{items.map((item) => <li key={item}><Icon name="check" />{item}</li>)}</ul></Reveal>
            <Reveal className={`stage is-${id}${shots.length > 1 ? " has-two" : ""}`}>{shots.map(([shot, alt]) => <Phone key={shot} shot={shot} alt={alt} />)}</Reveal>
          </section>
        ))}
      </div>
      <section className="closing"><div className="shell"><h2>Pruébalo con tu próxima comida.</h2><p>Registrar es gratis. Premium suma al coach y los planes.</p><GetApp /></div></section>
    </PageShell>
  );
}
