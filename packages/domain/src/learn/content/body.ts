export default `
id: cuerpo-basico
academy: body
title: El cuerpo humano, lo esencial
description: Huesos, músculos, corazón, pulmones, digestión y los sistemas que coordinan todo.
level: 1
version: 1
status: beta
reviewedOn: 2026-12-31
goal: Ubicar los principales órganos y estructuras.
goal: Explicar cómo colaboran los sistemas al moverte y al comer.
source: OpenStax, Anatomy and Physiology 2e | https://openstax.org/details/books/anatomy-and-physiology-2e | 2026-12-31
source: NHLBI, el corazón | https://www.nhlbi.nih.gov/health/heart | 2026-12-31
source: NHLBI, los pulmones | https://www.nhlbi.nih.gov/health/lungs | 2026-12-31
source: NIDDK, el aparato digestivo y su funcionamiento | https://www.niddk.nih.gov/health-information/digestive-diseases/digestive-system-how-it-works | 2026-12-31

%% bo-estructura | La estructura | Niveles de organización, huesos y articulaciones.

@@ bo-niveles | De la célula al cuerpo | 3
= Ordenar los niveles de organización.
La célula es la unidad básica de la vida. Células parecidas forman tejidos; varios tejidos forman un órgano; órganos que colaboran forman un sistema.
- Cuatro tejidos básicos: epitelial, conectivo, muscular y nervioso.
> Ningún sistema trabaja solo.
$ celula | Célula | Unidad básica de los seres vivos.
$ organo | Órgano | Estructura de varios tejidos con una función.
?order celula Ordena de lo más pequeño a lo más grande.
1. Célula
2. Tejido
3. Órgano
4. Sistema
: Cada nivel está formado por el anterior.
?choice organo ¿Cuál es un órgano?
+ El estómago
~ Una neurona
~ El sistema digestivo
: La neurona es una célula y el sistema reúne varios órganos.
?classify organo Clasifica.
[Tejido] Muscular; Nervioso; Conectivo
[Órgano] Corazón; Riñón; Pulmón
: El corazón contiene varios tejidos.
?truefalse celula Todas las células del cuerpo tienen la misma forma y función.
& answer false
: Se especializan.
?fill celula La unidad básica de la vida es la ___.
+ célula
~ molécula de agua
~ uña
: Todo tejido está hecho de células.

@@ bo-huesos | El esqueleto | 4
= Ubicar huesos principales y sus funciones.
El esqueleto adulto tiene alrededor de 206 huesos.
- Sostiene y da forma.
- Protege órganos: el cráneo al cerebro, las costillas a corazón y pulmones.
- Guarda calcio y en la médula se producen células de la sangre.
> El hueso es un tejido vivo: se renueva y responde a la carga.
$ esqueleto | Esqueleto | Conjunto de huesos que sostiene, protege y permite moverse.
$ medula-osea | Médula ósea | Tejido dentro de algunos huesos que produce células sanguíneas.
?hotspot esqueleto Toca el fémur.
& figure skeleton
+ femur
: El fémur es el hueso del muslo y el más largo del cuerpo.
?hotspot esqueleto Toca el cráneo.
& figure skeleton
+ skull
: Protege al cerebro.
?hotspot esqueleto Toca el húmero.
& figure skeleton
+ humerus
: Es el hueso del brazo, entre hombro y codo.
?match esqueleto Une el hueso con lo que protege o forma.
Costillas = Corazón y pulmones
Cráneo = Cerebro
Columna = Médula espinal
: Proteger es una función central.
?truefalse medula-osea Los huesos son tejido muerto.
& answer false
: Tienen células, sangre y se remodelan.

@@ bo-articulaciones | Articulaciones | 3
= Reconocer cómo se unen y mueven los huesos.
Una articulación es donde se unen dos o más huesos.
- Bisagra: codo; dobla y estira.
- Esfera: hombro y cadera; se mueven en muchas direcciones.
- El cartílago reduce el roce; los ligamentos unen hueso con hueso; los tendones unen músculo con hueso.
$ articulacion | Articulación | Unión entre huesos, muchas veces móvil.
$ tendon-ligamento | Tendón y ligamento | El tendón une músculo a hueso; el ligamento, hueso a hueso.
?match tendon-ligamento Une cada estructura con su función.
Tendón = Une músculo y hueso
Ligamento = Une hueso y hueso
Cartílago = Reduce el roce
: Son tejidos conectivos con tareas distintas.
?choice articulacion ¿Qué articulación funciona como bisagra?
+ El codo
~ El hombro
~ La cadera
: Hombro y cadera son de esfera.
?classify articulacion Clasifica.
[Muy amplia] Hombro; Cadera
[Tipo bisagra] Codo; Articulaciones de los dedos
: La forma del hueso decide el movimiento.
?truefalse tendon-ligamento El ligamento une un músculo con un hueso.
& answer false
: Eso lo hace el tendón.
?fill articulacion El ___ cubre los extremos de los huesos y reduce el roce.
+ cartílago
~ cabello
~ nervio
: Es liso y resistente.

%% bo-musculos | Los músculos | Tipos, contracción y trabajo en equipo.

@@ bo-tipos | Tres tipos de músculo | 3
= Distinguir músculo esquelético, cardiaco y liso.
- Esquelético: mueve los huesos y lo controlas a voluntad.
- Cardiaco: forma el corazón y late sin que lo pienses.
- Liso: en intestino, vasos y vejiga; también es involuntario.
$ musculo-esqueletico | Músculo esquelético | Músculo voluntario unido a los huesos.
$ musculo-involuntario | Músculo involuntario | Cardiaco y liso: trabajan sin control consciente.
?classify musculo-involuntario ¿Voluntario o involuntario?
[Voluntario] Bíceps; Cuádriceps; Músculos de la mano
[Involuntario] Corazón; Intestino; Pared de las arterias
: El esquelético obedece órdenes conscientes.
?choice musculo-involuntario ¿Qué músculo forma el corazón?
+ Cardiaco
~ Esquelético
~ Liso
: Solo está en el corazón.
?hotspot musculo-esqueletico Toca el bíceps.
& figure body-front
+ biceps
: Está al frente del brazo y dobla el codo.
?hotspot musculo-esqueletico Toca el dorsal ancho.
& figure body-back
+ lats
: Es el gran músculo de los lados de la espalda; participa al jalar.
?truefalse musculo-esqueletico El músculo liso se controla a voluntad.
& answer false
: Lo regula el sistema nervioso autónomo y las hormonas.

@@ bo-contraccion | Cómo se contrae | 4
= Explicar de forma sencilla la contracción.
El cerebro envía una señal por un nervio. En la fibra muscular, dos filamentos, actina y miosina, se deslizan uno sobre otro y el músculo se acorta o genera tensión.
- Ese trabajo usa ATP, la moneda de energía de la célula.
> Un músculo solo jala; nunca empuja.
$ actina-miosina | Actina y miosina | Filamentos que al deslizarse producen la contracción.
$ atp | ATP | Molécula que entrega la energía que usan las células.
?order actina-miosina Ordena lo que pasa al mover un brazo.
1. El cerebro decide moverlo
2. La señal viaja por el nervio
3. Los filamentos se deslizan
4. El músculo jala del hueso
: De la intención al movimiento.
?truefalse actina-miosina Un músculo puede empujar un hueso.
& answer false
: Solo jala; para volver actúa el músculo opuesto.
?choice atp ¿Qué entrega la energía inmediata para contraer?
+ El ATP
~ El oxígeno sin más
~ El agua
: Los alimentos se usan para regenerar ATP.
?fill actina-miosina Los filamentos que se deslizan son actina y ___.
+ miosina
~ insulina
~ queratina
: Juntas forman las unidades que se acortan.
?short actina-miosina Explica con tus palabras cómo pasa la orden del cerebro al músculo.
* nervio|neurona|señal|impulso
* contra|acorta|jala|desliz|tension
& min 2
: El cerebro envía una señal por los nervios y el músculo se contrae.

@@ bo-parejas | Músculos en equipo | 3
= Reconocer agonistas y antagonistas.
Al doblar el codo, el bíceps hace el trabajo principal (agonista) y el tríceps se relaja o frena (antagonista). Al estirarlo, cambian de papel.
- Los sinergistas ayudan.
- Los estabilizadores sostienen una parte para que otra se mueva.
$ agonista | Agonista | Músculo que hace el movimiento principal.
$ estabilizador | Estabilizador | Músculo que sujeta una parte mientras otra se mueve.
?choice agonista Al estirar el codo contra resistencia, ¿cuál es el agonista?
+ El tríceps
~ El bíceps
~ El gemelo
: El tríceps extiende el codo.
?match agonista Une cada papel.
Agonista = Hace el movimiento
Antagonista = Hace la acción opuesta
Estabilizador = Sujeta otra parte
: Los papeles cambian según el movimiento.
?hotspot agonista Toca el tríceps.
& figure body-back
+ triceps
: Está en la parte trasera del brazo.
?truefalse estabilizador El abdomen puede estabilizar el tronco mientras levantas los brazos.
& answer true
: Mantiene la base firme.
?case agonista ¿Qué músculos trabajan sobre todo?
^ Subes una escalera: se estiran la cadera y la rodilla.
+ Glúteos y cuádriceps
~ Bíceps y trapecio
~ Solo los gemelos
: Extender cadera y rodilla es su tarea principal.

%% bo-corazon | Corazón y pulmones | Cómo llega el oxígeno.

@@ bo-corazon-bomba | El corazón, una doble bomba | 4
= Seguir el camino de la sangre.
El corazón tiene cuatro cavidades: dos aurículas reciben y dos ventrículos impulsan.
- El lado derecho envía la sangre a los pulmones.
- El lado izquierdo la envía, ya oxigenada, al resto del cuerpo.
> Las arterias salen del corazón; las venas regresan a él.
$ circulacion | Circulación | Recorrido de la sangre por pulmones y cuerpo.
$ gasto-cardiaco | Gasto cardiaco | Litros que bombea el corazón por minuto.
?order circulacion Ordena desde que la sangre vuelve del cuerpo.
1. Aurícula derecha
2. Ventrículo derecho
3. Pulmones
4. Aurícula izquierda
5. Ventrículo izquierdo
: Derecha, pulmones, izquierda y de ahí al cuerpo.
?hotspot circulacion Toca el corazón.
& figure organs
+ heart
: Está en el pecho, entre los pulmones, algo hacia la izquierda.
?sim gasto-cardiaco En reposo el corazón mueve cerca de 5 litros por minuto. Encuentra una combinación entre 4.5 y 5.5.
& sim cardiac
& min 4.5
& max 5.5
: Por ejemplo, 70 latidos por 70 ml son 4.9 litros.
?truefalse circulacion Todas las venas llevan sangre pobre en oxígeno.
& answer false
: Las venas pulmonares regresan sangre rica en oxígeno.
?choice circulacion ¿Cuántas cavidades tiene el corazón?
+ Cuatro
~ Dos
~ Seis
: Dos aurículas y dos ventrículos.

@@ bo-sangre | Vasos y sangre | 3
= Relacionar cada componente de la sangre con su tarea.
- Glóbulos rojos: llevan oxígeno con la hemoglobina.
- Glóbulos blancos: defienden.
- Plaquetas: ayudan a coagular.
- Plasma: el líquido que transporta todo.
El intercambio con los tejidos ocurre en los capilares, vasos muy finos.
$ sangre | Componentes de la sangre | Glóbulos rojos, blancos, plaquetas y plasma.
$ capilares | Capilares | Vasos muy finos donde se intercambian oxígeno y nutrientes.
?match sangre Une cada componente.
Glóbulos rojos = Transportan oxígeno
Glóbulos blancos = Defienden
Plaquetas = Coagulan
Plasma = Lleva lo disuelto
: Cada parte cumple una tarea.
?choice capilares ¿Dónde se intercambia oxígeno con los tejidos?
+ En los capilares
~ En la aorta
~ En la vena cava
: Sus paredes son finísimas.
?truefalse sangre La hemoglobina contiene hierro.
& answer true
: El hierro permite unir oxígeno.
?fill capilares Los vasos más finos son los ___.
+ capilares
~ ventrículos
~ tendones
: Unen arterias pequeñas con venas pequeñas.
?chart sangre Según este ejemplo, ¿qué componente ocupa más volumen?
& unit % del volumen de la sangre
| Plasma = 55
| Glóbulos rojos = 44
| Blancos y plaquetas = 1
+ El plasma
~ Los glóbulos rojos
~ Las plaquetas
: Valores aproximados en un adulto; varían entre personas.

@@ bo-respirar | Respirar | 4
= Explicar el intercambio de gases.
El aire entra por nariz o boca, pasa por la tráquea y los bronquios, y llega a los alvéolos.
- Ahí el oxígeno pasa a la sangre y el dióxido de carbono sale.
- El diafragma baja al inspirar y agranda el pecho.
$ alveolos | Alvéolos | Saquitos del pulmón donde se intercambian oxígeno y dióxido de carbono.
$ diafragma | Diafragma | Principal músculo de la respiración.
?order alveolos Ordena el camino del aire.
1. Nariz o boca
2. Tráquea
3. Bronquios
4. Alvéolos
: Las vías se hacen cada vez más pequeñas.
?choice diafragma Al inspirar, el diafragma…
+ Se contrae y baja
~ Sube y empuja el aire hacia dentro
~ No se mueve
: Al bajar aumenta el espacio y entra el aire.
?hotspot alveolos Toca los pulmones.
& figure organs
+ lungs
: Ocupan casi todo el tórax.
?truefalse alveolos En los alvéolos sale dióxido de carbono de la sangre.
& answer true
: Y entra oxígeno.
?case diafragma ¿Por qué respira más rápido?
^ Alguien sube corriendo tres pisos.
+ Sus músculos usan más oxígeno y producen más dióxido de carbono
~ Sus pulmones se hicieron más pequeños
~ El corazón dejó de trabajar
: Respiración y pulso suben para responder a la demanda.

%% bo-control | Energía y control | Digestión, metabolismo, nervios y hormonas.

@@ bo-digestion | La digestión | 4
= Seguir el camino de la comida.
- Boca: se mastica y empieza la digestión del almidón.
- Esófago: empuja hacia el estómago.
- Estómago: ácido y enzimas, sobre todo para proteínas.
- Intestino delgado: se absorbe la mayoría de los nutrientes.
- Intestino grueso: recupera agua y aloja muchas bacterias.
El hígado produce bilis, que ayuda con las grasas; la vesícula la guarda.
$ absorcion | Absorción | Paso de los nutrientes del intestino a la sangre o la linfa.
$ bilis | Bilis | Líquido del hígado que ayuda a digerir grasas.
?order absorcion Ordena el recorrido.
1. Boca
2. Esófago
3. Estómago
4. Intestino delgado
5. Intestino grueso
: La comida avanza por contracciones musculares.
?choice absorcion ¿Dónde se absorbe la mayoría de los nutrientes?
+ Intestino delgado
~ Estómago
~ Esófago
: Tiene una superficie enorme.
?hotspot bilis Toca el hígado.
& figure organs
+ liver
: Está arriba a la derecha del abdomen.
?truefalse bilis La vesícula produce la bilis.
& answer false
: La produce el hígado; la vesícula la almacena.
?match absorcion Une cada parte.
Estómago = Mezcla con ácido
Intestino grueso = Recupera agua
Esófago = Lleva la comida al estómago
: Cada tramo tiene una tarea.

@@ bo-metabolismo | Metabolismo | 3
= Describir en qué se gasta la energía.
El metabolismo es el conjunto de reacciones que mantienen la vida.
- La mayor parte del gasto suele ser el de reposo: mantener órganos, temperatura y células.
- Luego el movimiento, muy variable.
- Una parte menor, digerir.
> Las estimaciones de gasto son aproximadas; no midas tu valor por un número.
$ metabolismo | Metabolismo | Reacciones que transforman materia y energía en el cuerpo.
$ gasto-reposo | Gasto en reposo | Energía para mantener las funciones vitales sin actividad.
?chart gasto-reposo En este ejemplo, ¿qué parte del gasto es mayor?
& unit % del gasto diario
| Reposo = 65
| Movimiento = 25
| Digestión = 10
+ Reposo
~ Movimiento
~ Digestión
: Son proporciones ilustrativas: el movimiento es lo que más cambia entre personas.
?choice gasto-reposo ¿Qué parte puedes modificar más en el día a día?
+ El movimiento
~ El latido del corazón en reposo a voluntad
~ El funcionamiento de los riñones
: Caminar y entrenar cambian ese gasto.
?truefalse metabolismo En reposo el cuerpo no gasta energía.
& answer false
: Respirar, pensar y mantener la temperatura cuestan energía.
?fill metabolismo El conjunto de reacciones del cuerpo se llama ___.
+ metabolismo
~ digestión
~ articulación
: Incluye construir y descomponer.
?case gasto-reposo ¿Cómo interpretarías el dato?
^ Un reloj dice que quemó exactamente 512 kilocalorías.
+ Como una estimación con margen de error
~ Como una medida exacta
~ Como permiso u obligación para comer cierta cantidad
: Los dispositivos estiman a partir de sensores y fórmulas.

@@ bo-nervios | El sistema nervioso | 4
= Distinguir sus partes y el papel del sistema autónomo.
- Central: cerebro y médula espinal.
- Periférico: los nervios que llevan y traen señales.
- Autónomo: regula lo que no piensas. La rama simpática te activa; la parasimpática favorece descansar y digerir.
$ neurona | Neurona | Célula que transmite señales.
$ autonomo | Sistema autónomo | Regula funciones involuntarias con las ramas simpática y parasimpática.
?classify autonomo ¿Qué rama predomina?
[Simpática] Susto; Correr por el autobús; Antes de competir
[Parasimpática] Digerir en calma; Relajarse; Antes de dormir
: Ambas trabajan siempre; cambia cuál pesa más.
?choice neurona ¿Qué forma el sistema nervioso central?
+ Cerebro y médula espinal
~ Corazón y pulmones
~ Los nervios de las manos
: Los nervios del resto del cuerpo son periféricos.
?hotspot neurona Toca el cerebro.
& figure organs
+ brain
: Coordina percepción, movimiento, memoria y decisiones.
?truefalse autonomo Tienes que pensar cada latido.
& answer false
: El corazón tiene su propio marcapasos y el sistema autónomo lo regula.
?fill neurona La célula que transmite señales es la ___.
+ neurona
~ plaqueta
~ fibra de colágeno
: Se comunica con otras en las sinapsis.

@@ bo-hormonas | Las hormonas | 4
= Explicar cómo insulina y glucagón equilibran el azúcar.
Las glándulas liberan hormonas a la sangre: mensajes que llegan lejos.
- Insulina (páncreas): tras comer, ayuda a que la glucosa entre a las células y baje en sangre.
- Glucagón (páncreas): entre comidas, hace que el hígado libere glucosa.
- Adrenalina: prepara para actuar.
- Melatonina: avisa que es de noche.
$ hormona | Hormona | Mensajero químico que viaja por la sangre.
$ glucosa | Regulación de la glucosa | Insulina y glucagón mantienen estable el azúcar en la sangre.
?match hormona Une cada hormona.
Insulina = Baja la glucosa en sangre
Glucagón = Sube la glucosa en sangre
Melatonina = Señala la noche
Adrenalina = Prepara para actuar
: Cada mensaje tiene órganos que lo reciben.
?order glucosa Ordena lo que pasa después de comer.
1. Sube la glucosa en la sangre
2. El páncreas libera insulina
3. Las células captan glucosa
4. La glucosa vuelve a bajar
: Es un ciclo de regulación.
?choice glucosa ¿Qué órgano produce insulina?
+ El páncreas
~ El estómago
~ El pulmón
: Lo hacen células especializadas del páncreas.
?truefalse hormona Las hormonas actúan solo donde se producen.
& answer false
: Viajan por la sangre a otros órganos.
?fill glucosa Entre comidas, el ___ ayuda a subir la glucosa.
+ glucagón
~ plasma
~ cartílago
: El hígado libera sus reservas.
`;
