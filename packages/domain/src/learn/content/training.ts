export default `
id: entrenamiento-fundamentos
academy: training
title: Fundamentos del entrenamiento
description: Cuánto moverte, cómo ganar fuerza y resistencia, y cómo recuperarte para seguir.
level: 1
version: 1
status: beta
reviewedOn: 2026-12-31
goal: Planear una semana de actividad realista.
goal: Aplicar progresión y descanso sin lastimarte.
source: OMS, Actividad física (nota descriptiva) | https://www.who.int/news-room/fact-sheets/detail/physical-activity | 2026-12-31
source: American College of Sports Medicine, modelos de progresión en entrenamiento de fuerza (2009) | https://doi.org/10.1249/MSS.0b013e3181915670 | 2026-12-31
source: MedlinePlus, ejercicio y condición física | https://medlineplus.gov/exerciseandphysicalfitness.html | 2026-12-31

%% tr-moverse | Moverse | Para qué, cuánto y con qué intensidad.

@@ tr-beneficios | Actividad, ejercicio y sedentarismo | 3
= Distinguir actividad física de ejercicio.
Actividad física es todo movimiento que gasta energía: caminar al mercado, subir escaleras, barrer.
El ejercicio es la parte planeada, con un objetivo.
- Moverte ayuda al corazón, al azúcar en la sangre, al ánimo y al sueño.
- Pasar muchas horas sentado es un riesgo aparte.
> Poco es mejor que nada. Empezar ya cuenta.
$ actividad | Actividad física | Cualquier movimiento del cuerpo que gasta energía.
$ sedentarismo | Sedentarismo | Pasar mucho tiempo sentado o acostado sin apenas gasto de energía.
?classify actividad ¿Actividad diaria o ejercicio planeado?
[Actividad diaria] Barrer; Caminar al mercado; Subir escaleras
[Ejercicio planeado] Rutina de fuerza; Clase de natación; Plan para correr
: El ejercicio es actividad con estructura y objetivo.
?truefalse actividad Si no vas al gimnasio, no haces actividad física.
& answer false
: Caminar y las tareas de casa también cuentan.
?choice sedentarismo ¿Qué reduce el sedentarismo en la oficina?
+ Levantarse a caminar unos minutos cada cierto tiempo
~ Sentarse más derecho
~ Tomar café sentado
: Interrumpir el tiempo sentado suma movimiento.
?fill actividad Poco movimiento es mejor que ___.
+ nada
~ mucho descanso programado
~ dormir
: La OMS lo resume así: toda actividad cuenta.
?case sedentarismo ¿Qué primer paso es realista?
^ Una persona no se ejercita desde hace años y pasa el día sentada.
+ Caminar diez minutos al día e ir subiendo
~ Correr una hora diaria desde mañana
~ Esperar a tener más tiempo
: Empezar pequeño reduce lesiones y abandono.

@@ tr-cuanto | Cuánto moverse | 4
= Recordar la recomendación semanal para adultos.
# Para adultos, según la OMS
- De 150 a 300 minutos de actividad moderada a la semana, o de 75 a 150 de intensa.
- Fuerza de los grandes grupos musculares al menos 2 días.
- En mayores, además, equilibrio y fuerza variados 3 días o más.
> Son metas de salud, no un examen. Si tienes una enfermedad o síntomas, consulta antes de subir la intensidad.
! Treinta minutos de caminata rápida, cinco días, son 150 minutos.
$ moderada | Intensidad moderada | Se puede hablar, pero cantar cuesta.
$ recomendacion | Recomendación semanal | 150 a 300 minutos moderados y fuerza 2 días o más.
?fill recomendacion En adultos, la base es de ___ minutos moderados a la semana.
+ 150 a 300
~ 10 a 20
~ 900 a 1000
: También puede hacerse la mitad en intensidad alta.
?choice recomendacion ¿Cuántos días de fuerza como mínimo?
+ 2
~ 0
~ 7
: Al menos dos días que trabajen los grandes grupos.
?sim recomendacion Ajusta series, repeticiones y peso hasta llegar a un volumen entre 600 y 800 kg.
& sim volume
& min 600
& max 800
: Volumen = series × repeticiones × peso. Hay muchas combinaciones para el mismo total.
?truefalse moderada Caminar rápido puede ser actividad moderada.
& answer true
: Sube la respiración y todavía permite conversar.
?case recomendacion ¿Cumple la base de actividad aeróbica?
^ Camina rápido 25 minutos, 4 días por semana.
+ No todavía: son 100 minutos
~ Sí, ya pasa de 150
~ No cuenta caminar
: 25 por 4 son 100. Faltan 50 minutos para llegar a 150.

@@ tr-intensidad | Medir la intensidad | 3
= Usar la prueba del habla y el esfuerzo percibido.
No necesitas aparatos.
- Suave: podrías cantar.
- Moderada: puedes hablar, no cantar.
- Intensa: solo dices unas palabras antes de respirar.
También sirve puntuar tu esfuerzo del 0 al 10.
> Dolor en el pecho, desmayo o falta de aire desproporcionada: detente y busca atención.
$ habla | Prueba del habla | Estimar la intensidad según cuánto puedes hablar.
$ esfuerzo | Esfuerzo percibido | Nota del 0 al 10 sobre qué tan duro se siente.
?match habla Une la señal con la intensidad.
Puedes cantar = Suave
Hablas, no cantas = Moderada
Solo unas palabras = Intensa
: La respiración es un buen medidor.
?order habla Ordena de menor a mayor intensidad.
1. Pasear
2. Caminar rápido
3. Correr a ritmo fuerte
: A más exigencia, más cuesta hablar.
?choice esfuerzo En una escala de 0 a 10, ¿dónde suele quedar un esfuerzo moderado?
+ 5 a 6
~ 0 a 1
~ 10
: 10 es el máximo que puedes dar.
?truefalse esfuerzo El dolor en el pecho es parte normal de entrenar duro.
& answer false
: Es motivo para parar y buscar atención.
?fill habla Si solo puedes decir unas palabras, la intensidad es ___.
+ alta
~ suave
~ nula
: La respiración ya no alcanza para frases largas.

%% tr-fuerza | Fuerza | Progresión, series, músculos y técnica.

@@ tr-progresion | Un poco más cada vez | 4
= Explicar la sobrecarga progresiva.
El cuerpo se adapta a lo que le pides. Para seguir mejorando hay que pedir un poco más, poco a poco.
- Más repeticiones con el mismo peso.
- Luego, un poco más de peso.
- O una serie más, o mejor control.
> Cambia una cosa a la vez y deja que la técnica mande.
! De 3×8 a 3×10 con el mismo peso; al lograrlo, sube un poco y vuelve a 3×8.
$ sobrecarga | Sobrecarga progresiva | Aumentar poco a poco la exigencia para seguir adaptándose.
$ volumen | Volumen | Trabajo total: series por repeticiones por peso.
?choice sobrecarga ¿Qué es la sobrecarga progresiva?
+ Aumentar poco a poco la exigencia
~ Levantar siempre lo máximo posible
~ Entrenar sin descansar nunca
: La palabra clave es «progresiva».
?order sobrecarga Ordena esta progresión.
1. 3 series de 8 con buena técnica
2. 3 series de 10 con el mismo peso
3. Un poco más de peso, de vuelta a 8
: Primero repeticiones, luego peso.
?sim volumen Forma un volumen de entre 1000 y 1200 kg.
& sim volume
& min 1000
& max 1200
: Por ejemplo, 3 series de 10 con 35 o 40 kg.
?truefalse sobrecarga Conviene subir peso, series y días todo a la vez.
& answer false
: Cambiar mucho de golpe aumenta el riesgo de molestias.
?fill volumen Series por repeticiones por peso da el ___.
+ volumen
~ pulso
~ descanso
: Es una forma sencilla de seguir tu trabajo.

@@ tr-series | Series, repeticiones y descanso | 4
= Elegir un rango según el objetivo.
- Fuerza máxima: cargas altas, pocas repeticiones y descansos largos.
- Ganar músculo: sirve un rango amplio, cerca del cansancio, con suficientes series por semana.
- Resistencia muscular: cargas ligeras y muchas repeticiones.
Quien empieza mejora con casi cualquier plan constante: de 8 a 12 repeticiones es un buen punto.
> Termina la serie pudiendo hacer todavía una a tres repeticiones con buena forma.
$ repeticion | Repetición y serie | Repetición: un movimiento completo. Serie: varias seguidas.
$ descanso-series | Descanso entre series | Pausa para recuperar; más larga con cargas altas.
?match repeticion Une el objetivo con lo que suele usarse.
Fuerza máxima = Mucha carga, pocas repeticiones
Resistencia muscular = Poca carga, muchas repeticiones
Empezar = De 8 a 12 repeticiones
: Los rangos se traslapan; lo principal es la constancia.
?truefalse descanso-series Con cargas pesadas suele convenir descansar más.
& answer true
: Permite repetir el esfuerzo con calidad.
?choice repeticion ¿Qué es una serie?
+ Un grupo de repeticiones seguidas
~ Un día de entrenamiento
~ El peso de la barra
: Por ejemplo, 10 sentadillas seguidas.
?case repeticion ¿Qué le recomendarías?
^ Hace 12 repeticiones y siente que podría hacer 20 más.
+ Subir un poco la carga o la dificultad
~ No cambiar nada nunca
~ Dejar de entrenar ese ejercicio
: Si sobra demasiado, el estímulo es bajo.
?fill descanso-series Entre series pesadas conviene un descanso más ___.
+ largo
~ corto
~ ruidoso
: Dos minutos o más es común en fuerza.

@@ tr-musculos | Grupos musculares | 4
= Ubicar los grandes grupos y qué movimiento hacen.
- Pecho y tríceps: empujar.
- Espalda y bíceps: jalar.
- Glúteos, cuádriceps e isquiotibiales: levantarse, saltar, caminar.
- Abdomen y espalda baja: estabilizar el tronco.
> Una semana equilibrada empuja, jala, flexiona piernas y estabiliza.
$ grupos-musculares | Grupos musculares | Conjuntos de músculos que trabajan juntos en un movimiento.
$ antagonistas | Músculos opuestos | Uno flexiona y otro extiende, como bíceps y tríceps.
?hotspot grupos-musculares Toca el pectoral.
& figure body-front
+ pectoral
: El pectoral mayor acerca los brazos y participa al empujar.
?hotspot grupos-musculares Toca los glúteos.
& figure body-back
+ glutes
: Los glúteos extienden la cadera: al levantarte y subir escaleras.
?hotspot grupos-musculares Toca los cuádriceps.
& figure body-front
+ quadriceps
: Están al frente del muslo y estiran la rodilla.
?match grupos-musculares Une el músculo con su acción principal.
Bíceps = Doblar el codo
Tríceps = Estirar el codo
Gemelos = Ponerse de puntas
: Cada músculo jala del hueso en una dirección.
?truefalse antagonistas Bíceps y tríceps hacen acciones opuestas en el codo.
& answer true
: Uno flexiona y el otro extiende.

@@ tr-tecnica | Patrones y técnica | 4
= Cuidar los puntos básicos de una sentadilla y una bisagra de cadera.
# Sentadilla
Pies firmes, rodillas en la dirección de los pies, tronco controlado y bajar hasta donde puedas con control.
# Bisagra de cadera
La cadera va hacia atrás, la espalda se mantiene estable y el peso cerca del cuerpo.
> La técnica perfecta no existe igual para todos. Busca control, sin dolor, y pide que alguien te observe.
$ sentadilla | Sentadilla | Patrón de flexionar cadera y rodillas y volver a subir.
$ bisagra | Bisagra de cadera | Patrón de llevar la cadera atrás con el tronco estable, como en el peso muerto.
?order sentadilla Ordena una sentadilla.
1. Colocar los pies firmes
2. Bajar con control, rodillas hacia donde apuntan los pies
3. Subir empujando el piso
: Primero la base, luego el movimiento.
?choice bisagra ¿Qué ejercicio usa bisagra de cadera?
+ Peso muerto
~ Curl de bíceps
~ Elevación de talones
: La cadera es la articulación principal.
?truefalse sentadilla El dolor agudo se debe aguantar para terminar la serie.
& answer false
: Detente; conviene revisar técnica y carga.
?fix bisagra «En el peso muerto alejo la barra del cuerpo». ¿Cuál es la corrección?
+ Mantenerla cerca del cuerpo
~ Alejarla todavía más
~ Levantarla con los brazos doblados
: Cerca del cuerpo, la espalda soporta menos palanca.
?short sentadilla Menciona un punto que cuidarías al hacer sentadilla.
* rodilla
* pie|talon
* espalda|tronco|columna
* control|despacio|lento
& min 1
: Pies firmes, rodillas alineadas, tronco estable y control.

%% tr-resistencia | Resistencia y movilidad | Corazón, rango de movimiento y calentamiento.

@@ tr-aerobico | Ejercicio aeróbico | 3
= Reconocer qué trabaja la resistencia.
El ejercicio aeróbico mueve grandes músculos de forma continua: caminar, nadar, bicicleta, bailar.
- El corazón bombea con más eficiencia.
- Te cansas menos en lo cotidiano.
> Sube primero la duración y después la intensidad.
$ aerobico | Ejercicio aeróbico | Actividad continua que usa sobre todo oxígeno para producir energía.
$ resistencia | Resistencia | Capacidad de sostener un esfuerzo.
?classify aerobico ¿Sobre todo aeróbico o de fuerza?
[Aeróbico] Nadar; Bicicleta suave; Bailar
[Fuerza] Dominadas; Sentadilla con peso; Press de pecho
: Se traslapan, pero el énfasis cambia.
?truefalse resistencia Bailar puede mejorar la resistencia.
& answer true
: Es continuo y usa grandes músculos.
?order resistencia Ordena cómo progresar al empezar a trotar.
1. Alternar caminar y trotar
2. Trotar más tiempo seguido
3. Añadir tramos más rápidos
: Duración antes que intensidad.
?choice aerobico ¿Qué órgano mejora claramente con este trabajo?
+ El corazón
~ El cabello
~ Las uñas
: Bombea más sangre por latido con el entrenamiento.
?sim aerobico Ajusta latidos y sangre por latido hasta un gasto cardiaco de 12 a 16 litros por minuto.
& sim cardiac
& min 12
& max 16
: Gasto cardiaco = latidos por minuto × sangre por latido. Al ejercitarte suben ambos.

@@ tr-movilidad | Movilidad y flexibilidad | 3
= Diferenciar movilidad de flexibilidad.
- Flexibilidad: cuánto se alarga un músculo.
- Movilidad: cuánto puedes mover una articulación con control.
Los estiramientos con movimiento van bien antes; los sostenidos, después o en otro momento.
> Estira hasta sentir tensión, no dolor.
$ movilidad | Movilidad | Rango de movimiento de una articulación que puedes controlar.
$ flexibilidad | Flexibilidad | Capacidad de un músculo para alargarse.
?match movilidad Une cada idea.
Movilidad = Rango con control
Flexibilidad = Alargar el músculo
Estiramiento sostenido = Mantener la posición
: Se relacionan, pero no son lo mismo.
?truefalse flexibilidad Estirar debe doler para servir.
& answer false
: Basta una tensión tolerable.
?choice movilidad ¿Qué conviene antes de entrenar?
+ Movimientos amplios y progresivos
~ Rebotes bruscos en frío
~ Quedarse quieto
: Preparan el rango que vas a usar.
?fill flexibilidad Un estiramiento ___ mantiene la posición varios segundos.
+ estático
~ explosivo
~ aeróbico
: Suele usarse al final.
?case movilidad ¿Qué es razonable?
^ Le cuesta levantar los brazos por encima de la cabeza y no tiene dolor.
+ Practicar movilidad de hombros poco a poco
~ Forzar con mucho peso
~ No mover nunca los brazos
: La práctica gradual mejora el rango.

@@ tr-calentamiento | Calentar y enfriar | 3
= Preparar el cuerpo antes del esfuerzo.
Un buen calentamiento dura unos minutos:
- Movimiento suave que sube la temperatura.
- Movilidad de lo que vas a usar.
- Series ligeras del primer ejercicio.
Al terminar, baja el ritmo poco a poco.
$ calentamiento | Calentamiento | Preparación progresiva antes del esfuerzo principal.
$ vuelta-calma | Vuelta a la calma | Bajar la intensidad poco a poco al terminar.
?order calentamiento Ordena una sesión.
1. Movimiento suave
2. Movilidad
3. Series ligeras
4. Trabajo principal
5. Bajar el ritmo
: De menos a más, y al final de más a menos.
?truefalse calentamiento El calentamiento debe dejarte agotado.
& answer false
: Prepara; no gasta lo que necesitas después.
?choice vuelta-calma ¿Qué es una vuelta a la calma?
+ Reducir gradualmente la intensidad
~ Parar en seco y acostarse
~ Hacer tu serie más pesada
: Permite que respiración y pulso bajen poco a poco.
?fill calentamiento Antes de una serie pesada conviene hacer series ___.
+ ligeras
~ máximas
~ sin control
: Ensayan el movimiento con poca carga.
?case calentamiento Con 30 minutos disponibles, ¿qué harías?
^ Quiere saltarse el calentamiento para hacer más series.
+ Calentar 5 minutos y ajustar las series
~ Empezar con el peso máximo
~ No entrenar
: Unos minutos bastan y vale la pena.

%% tr-recuperar | Recuperar y planear | Descanso, lesiones y una semana realista.

@@ tr-descanso | El descanso también entrena | 3
= Entender cuándo ocurre la adaptación.
El entrenamiento es el estímulo; la mejora ocurre al recuperarte.
- Dormir suficiente.
- Comer bien, con proteína.
- Dejar al menos un día antes de volver a exigir fuerte el mismo músculo.
> El cansancio que no se va, el mal sueño y rendir cada vez menos piden bajar la carga.
$ recuperacion | Recuperación | Tiempo en que el cuerpo repara y se adapta.
$ sobreentreno | Exceso de carga | Entrenar más de lo que se puede recuperar.
?truefalse recuperacion Los músculos mejoran durante la recuperación.
& answer true
: El entrenamiento es la señal; el descanso permite responder.
?classify sobreentreno ¿Señal de alerta o normal?
[Alerta] Cansancio que no se va; Rendir cada vez menos; Dormir mal por semanas
[Normal] Agujetas leves; Sudar; Sed al terminar
: Las señales persistentes piden bajar la carga.
?choice recuperacion ¿Qué ayuda más a recuperarte?
+ Dormir suficiente
~ Entrenar de madrugada sin dormir
~ Saltarte comidas
: El sueño es parte central de la recuperación.
?fill recuperacion La mejora ocurre sobre todo al ___.
+ recuperarte
~ agotarte
~ sudar
: Sin recuperación solo se acumula fatiga.
?case sobreentreno ¿Qué conviene?
^ Lleva tres semanas rindiendo menos, con sueño malo y entrenando fuerte a diario.
+ Bajar la carga, descansar y consultar si sigue
~ Entrenar el doble
~ Tomar más café y seguir igual
: Más carga sobre falta de recuperación empeora.

@@ tr-lesiones | Cuidarte de lesiones | 4
= Reaccionar con criterio ante el dolor.
- Sube la carga poco a poco.
- Las agujetas son normales al empezar algo nuevo y se quitan en unos días.
- Dolor agudo, hinchazón, deformidad o no poder apoyar: detente y busca atención.
> Esta lección enseña a reconocer señales, no a diagnosticar.
$ agujetas | Agujetas | Dolor muscular leve que aparece uno o dos días después.
$ alarma | Señales de alarma | Dolor agudo, hinchazón, deformidad o imposibilidad de apoyar.
?classify alarma ¿Qué harías con cada caso?
[Buscar atención] No poder apoyar el pie; Hombro deformado; Hinchazón rápida
[Observar y seguir suave] Agujetas leves; Cansancio normal; Músculo un poco rígido
: Las señales de alarma no se «trabajan encima».
?truefalse agujetas Si no hay agujetas, el entrenamiento no sirvió.
& answer false
: Se puede progresar sin dolor posterior.
?choice alarma Sientes un dolor agudo en la rodilla durante una serie. ¿Qué haces?
+ Detenerte y valorarlo
~ Aumentar el peso
~ Terminar todas las series
: Continuar puede empeorar el daño.
?order alarma Ordena una reacción prudente.
1. Detener el ejercicio
2. Revisar si puedes mover y apoyar
3. Buscar atención si hay señales de alarma
: Primero parar.
?fill agujetas El dolor leve que llega al día siguiente se conoce como ___.
+ agujetas
~ fractura
~ calambre nocturno
: Suele pasar en pocos días.

@@ tr-semana | Planear tu semana | 4
= Armar una semana que puedas sostener.
Empieza por los días que de verdad tienes.
- Dos días de fuerza para todo el cuerpo.
- Dos o tres de actividad aeróbica.
- Al menos un día ligero.
> El mejor plan es el que repites. Si fallas un día, sigue al siguiente.
! Lunes fuerza, martes caminata, jueves fuerza, sábado bicicleta.
$ plan-semanal | Plan semanal | Reparto de fuerza, resistencia y descanso según tu tiempo.
$ constancia | Constancia | Repetir a lo largo de semanas lo que sí puedes hacer.
?case plan-semanal ¿Qué plan cabe mejor?
^ Solo puede entrenar 3 días de 40 minutos.
+ Dos días de fuerza y uno aeróbico, caminando más en el día
~ Siete días de dos horas
~ Nada, porque no llega al ideal
: Se planea con el tiempo real.
?truefalse constancia Fallar un día arruina el plan.
& answer false
: Lo que cuenta es el conjunto de semanas.
?order plan-semanal Ordena cómo crear tu plan.
1. Contar los días disponibles
2. Colocar la fuerza
3. Añadir actividad aeróbica y descanso
4. Ajustar tras dos semanas
: Primero la realidad, luego el detalle.
?choice plan-semanal ¿Qué conviene entre dos días de fuerza de todo el cuerpo?
+ Separarlos con al menos un día
~ Hacerlos seguidos y sin dormir
~ Juntarlos en una sesión de cuatro horas
: Permite recuperarse.
?short constancia ¿Qué harías si una semana solo puedes entrenar un día?
* un dia|uno|el que pueda|hacer
* caminar|camino|caminata|mover
* siguiente|retom|sigo|continu
& min 1
: Haz lo que quepa, muévete en lo diario y retoma la semana siguiente.
`;
