import type { Metadata } from "next";
import { AppEntry } from "@/components/AppEntry";
import { Icon } from "@/components/Icon";
import { PageShell } from "@/components/PageShell";
import { Phone } from "@/components/Phone";
import { Reveal } from "@/components/Reveal";

export const metadata: Metadata = { title: "Funciones", description: "VITACOACH, entrenamiento guiado, plan de comidas, amigos y seguimiento semanal en VITAMATE." };

const functions = [
  { id: "vitacoach", title: "VITACOACH", lead: "Conversación que se convierte en progreso.", text: "Habla por chat o voz sobre lo que comiste, tu entrenamiento, tu cansancio o tus dudas. Con tu permiso guarda lo útil para responderte con continuidad.", items: ["Registra comidas, sueño y actividad desde el chat", "Analiza fotos de alimentos antes de que confirmes", "Llamadas de voz, 15 minutos al mes en Premium", "Chat temporal y borrado de la conversación"], shots: [["coach", "Conversación con VITACOACH"]] },
  { id: "entrenamiento", title: "Entrenamiento", lead: "Una rutina estable que evoluciona contigo.", text: "Elige casa o gimnasio. Registra cada serie, repetición y peso; el historial decide cuándo conviene subir.", items: ["Guía serie por serie con cronómetro de descanso", "Imágenes de técnica en cada ejercicio", "Meta semanal de actividad, no un castigo diario", "Sesión en la pantalla bloqueada en iPhone"], shots: [["entrenar", "Rutina de la semana"], ["guiado", "Entrenamiento guiado"]] },
  { id: "nutricion", title: "Nutrición", lead: "Comidas, macros y súper en un solo plan.", text: "Recibe dos alternativas por comida, adaptadas a tus gustos, restricciones, presupuesto y forma de cocinar.", items: ["Registro por búsqueda, código de barras, foto o texto", "Porciones en gramos y macros calculados", "Variedad diaria o cocinar por lotes", "Lista del súper con costo estimado"], shots: [["plan", "Plan de comidas de la semana"], ["nutricion", "Registro diario de comida"]] },
  { id: "amigos", title: "Amigos", lead: "Lo que se comparte, se sostiene.", text: "Tu gente ve lo que tú decidas mostrar. Las metas se comparan contra el plan de cada quien, así que nadie compite por entrenar de más.", items: ["Historias de foto y video con editor completo", "Publicaciones, comentarios, menciones y mensajes", "Retos en equipo o uno contra uno", "Bloqueo, reportes y perfil privado"], shots: [["social", "Publicación en Amigos"], ["historia", "Historia con encuesta"]] },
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
      <section className="closing"><div className="shell"><h2>Pruébalo con tu próxima comida.</h2><p>Registrar es gratis. Premium suma al coach y los planes.</p><AppEntry>Comenzar</AppEntry></div></section>
    </PageShell>
  );
}
