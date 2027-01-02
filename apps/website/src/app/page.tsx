import Image from "next/image";
import Link from "next/link";
import { GetApp } from "@/components/GetApp";
import { Icon } from "@/components/Icon";
import { PageShell } from "@/components/PageShell";
import { Phone } from "@/components/Phone";
import { Reveal } from "@/components/Reveal";
import { APP_STORE_URL } from "@/lib";

export default function Home() {
  return (
    <PageShell>
      <section className="hero">
        <div className="shell hero-grid">
          <div className="hero-copy">
            <h1>La vida fit que se adapta a tu vida.</h1>
            <p>Entrenamiento, comida y un coach que recuerda cómo va tu semana. Tú vives; VITAMATE acomoda el plan.</p>
            <div className="actions"><GetApp /><Link className="button button-ghost" href="/funciones">Ver qué hace</Link></div>
            <small>{APP_STORE_URL ? "Gratis para empezar, en el App Store." : "Muy pronto en el App Store. Empezar es gratis."}</small>
          </div>
          <div className="hero-phones">
            <Phone shot="coach" alt="Conversación con VITACOACH sobre comida, descanso y entrenamiento" className="is-back" priority sizes="(max-width: 760px) 46vw, 290px" />
            <Phone shot="hoy" alt="Pantalla Hoy: racha, calorías disponibles y macronutrientes" className="is-front" priority sizes="(max-width: 760px) 56vw, 330px" />
          </div>
        </div>
      </section>

      <section className="band">
        <div className="shell split">
          <Reveal className="copy">
            <h2>Cuéntale tu día y olvídate de las cuentas.</h2>
            <p>Escríbele a VITACOACH lo que comiste, mándale una foto o háblale por voz. Prepara el registro, tú lo confirmas y tu semana se ajusta.</p>
            <ul className="ticks">
              <li><Icon name="check" />Recuerda tus gustos, tus horarios y lo que te funciona</li>
              <li><Icon name="check" />Nada se guarda sin que lo apruebes</li>
              <li><Icon name="check" />Chats temporales cuando no quieres dejar rastro</li>
            </ul>
            <Link className="more" href="/funciones#vitacoach">Conocer a VITACOACH<Icon name="arrow" /></Link>
          </Reveal>
          <Reveal className="stage is-lime"><Phone shot="coach" alt="VITACOACH registra un desayuno y recomienda qué cenar" /></Reveal>
        </div>
      </section>

      <section className="band is-tight">
        <div className="shell">
          <Reveal className="heading"><h2>Come lo que sí comes.</h2><p>Pozole, tacos o lo que había en casa. Todo se registra en segundos y la meta se mide por semana, no por día perfecto.</p></Reveal>
          <div className="bento">
            <Reveal className="tile is-tall is-food"><div><h3>Un menú para toda la semana</h3><p>Dos opciones por comida según tus gustos, tu presupuesto y el tiempo que tienes para cocinar.</p></div><Phone shot="plan" alt="Plan semanal con desayuno y comida de cada día" /></Reveal>
            <Reveal className="tile is-photo"><Image src="/app/tacos.webp" alt="" fill sizes="(max-width: 900px) 100vw, 620px" /><div><h3>Foto, código, voz o texto</h3><p>Apunta la cámara al plato o al empaque. VITAMATE estima porciones y macros, y tú corriges lo que haga falta.</p></div></Reveal>
            <Reveal className="tile is-graphite"><div><h3>La lista del súper, ya sumada</h3><p>Los ingredientes de tus comidas en una sola lista, con un costo estimado a partir de precios públicos en México.</p></div><Link className="more" href="/fuentes">De dónde salen los precios<Icon name="arrow" /></Link></Reveal>
          </div>
        </div>
      </section>

      <section className="band is-graphite">
        <div className="shell split is-reversed">
          <Reveal className="copy">
            <h2>Entrena serie por serie, sin pensar en el celular.</h2>
            <p>Rutinas para casa o gimnasio con técnica ilustrada, cronómetro de descanso y la carga sugerida según tu última sesión.</p>
            <ul className="ticks">
              <li><Icon name="check" />Sube repeticiones o peso cuando de verdad toca</li>
              <li><Icon name="check" />En iPhone, tu sesión sigue en la pantalla bloqueada</li>
              <li><Icon name="check" />Se conecta con Apple Health si tú quieres</li>
            </ul>
            <Link className="more" href="/funciones#entrenamiento">Ver el entrenamiento<Icon name="arrow" /></Link>
          </Reveal>
          <Reveal className="duo"><Phone shot="entrenar" alt="Rutina de gimnasio de la semana" /><Phone shot="guiado" alt="Entrenamiento guiado con repeticiones y carga sugerida" /></Reveal>
        </div>
      </section>

      <section className="band">
        <div className="shell">
          <Reveal className="heading"><h2>Con amigos se vuelve costumbre.</h2><p>Comparte cómo va tu día, mándense ánimo y armen retos en los que gana quien cumple su propio plan.</p></Reveal>
        </div>
        <div className="rail" role="list" aria-label="Pantallas de Social" tabIndex={0}>
          <figure role="listitem"><Phone shot="momentos" alt="Momentos: una captura al día y los de tus amigos" /><figcaption>Un momento al día: lo que tienes enfrente y tu cara, sin filtros</figcaption></figure>
          <figure role="listitem"><Phone shot="social" alt="Publicación de una amiga con foto y comentarios" /><figcaption>Publicaciones con fotos, menciones y respuestas</figcaption></figure>
          <figure role="listitem"><Phone shot="historia" alt="Historia con una encuesta" /><figcaption>Historias con video, encuestas y filtros, que luego quedan en tu archivo</figcaption></figure>
          <figure role="listitem"><Phone shot="retos" alt="Podio y reto de minutos de ejercicio entre amigos" /><figcaption>Retos en equipo o uno contra uno</figcaption></figure>
          <figure role="listitem"><Phone shot="trofeo" alt="Trofeo por catorce días de constancia" /><figcaption>Rachas y trofeos que se ganan con hábitos</figcaption></figure>
        </div>
      </section>

      <section className="band is-tight">
        <div className="shell split">
          <Reveal className="stage is-aprende has-two"><Phone shot="aprende" alt="Aprende: la lectura de hoy, rutas y temas" /><Phone shot="lectura" alt="Una lectura abierta con el botón para escucharla" /></Reveal>
          <Reveal className="copy">
            <h2>Dos minutos que sí te dejan algo.</h2>
            <p>Lecturas breves sobre nutrición, sueño, dinero, negocios, derecho y más. Las preparamos a partir de libros, estudios y leyes, y cada una dice de dónde sale.</p>
            <ul className="ticks">
              <li><Icon name="check" />Léelas o escúchalas mientras caminas</li>
              <li><Icon name="check" />Una pregunta y algo que hacer hoy mismo</li>
              <li><Icon name="check" />Rutas cortas para avanzar en un tema</li>
            </ul>
            <Link className="more" href="/funciones#aprende">Ver qué puedes aprender<Icon name="arrow" /></Link>
          </Reveal>
        </div>
      </section>

      <section className="band is-tight" id="mas">
        <div className="shell">
          <Reveal className="heading"><h2>Y el resto de tu día también.</h2><p>Todo con la misma cuenta. Abre lo que te sirva y deja lo demás para después.</p></Reveal>
          <div className="more-grid">
            <Reveal className="tile is-run"><div><h3>VITARUN</h3><p>Corre, camina o rueda con GPS. Mapa, tiempos y planes, en privado hasta que tú lo compartas.</p></div><Phone shot="vitarun" alt="VITARUN: actividad con mapa, distancia y ritmo" /></Reveal>
            <Reveal className="tile is-lingo"><div><h3>VitaLingo</h3><p>Once idiomas en lecciones cortas, con pronunciación y repaso de tus errores.</p></div><Phone shot="vitalingo" alt="VitaLingo: camino de lecciones de un idioma" /></Reveal>
            <Reveal className="tile is-soul"><div><h3>VITASOUL</h3><p>Respira, duerme con sonidos y escribe tu diario. Lo que escribes se queda en tu teléfono.</p></div><Phone shot="vitasoul" alt="VITASOUL: respiración, sonidos y diario" /></Reveal>
          </div>
        </div>
      </section>

      <section className="band is-graphite">
        <div className="shell split pros">
          <Reveal className="copy"><h2>¿Eres nutriólogo o entrenador?</h2><p>VITAMATE PRO une tu consulta con la vida diaria de quien atiendes: expedientes, planes, rutinas, agenda y mensajes en un portal hecho para ti.</p><Link className="button is-light" href="/profesionales">Conocer VITAMATE PRO</Link></Reveal>
          <Reveal><ul className="ticks"><li><Icon name="check" />Tu plan aparece dentro de la app de cada persona</li><li><Icon name="check" />Ves su avance sólo con su permiso</li><li><Icon name="check" />Expedientes cifrados que puedes exportar</li><li><Icon name="check" />Cuentas verificadas con cédula o certificación</li></ul></Reveal>
        </div>
      </section>

      <section className="band">
        <div className="shell week">
          <Reveal><h2>Tu semana cuenta más que un martes imperfecto.</h2></Reveal>
          <Reveal><p>Un antojo no cancela nada. VITAMATE reparte lo que falta entre los días que quedan y te muestra la tendencia completa, para que decidas con calma.</p><Link className="more" href="/como-funciona">Así se adapta tu plan<Icon name="arrow" /></Link></Reveal>
        </div>
      </section>

      <section className="closing">
        <Reveal className="shell"><h2>Empieza con la semana que tienes.</h2><p>Unas preguntas, cinco minutos y tu primer plan queda listo.</p><GetApp /></Reveal>
      </section>
    </PageShell>
  );
}
