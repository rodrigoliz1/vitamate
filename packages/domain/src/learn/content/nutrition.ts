export default `
id: nutricion-fundamentos
academy: nutrition
title: Fundamentos de nutrición
description: Qué hay en la comida, cómo armar un plato y cómo leer lo que compras, sin dietas ni culpas.
level: 1
version: 1
status: beta
reviewedOn: 2026-12-31
goal: Reconocer los grupos de alimentos y para qué sirve cada nutriente.
goal: Leer una etiqueta y preparar comida de forma segura.
source: OMS, Alimentación sana (nota descriptiva) | https://www.who.int/news-room/fact-sheets/detail/healthy-diet | 2026-12-31
source: Harvard T.H. Chan School of Public Health, El plato para comer saludable | https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/ | 2026-12-31
source: FDA, cómo entender la etiqueta nutricional | https://www.fda.gov/food/nutrition-facts-label/how-understand-and-use-nutrition-facts-label | 2026-12-31
source: MedlinePlus, seguridad de los alimentos | https://medlineplus.gov/foodsafety.html | 2026-12-31

%% nu-bases | Las bases | Energía, grupos de alimentos y un plato sencillo.

@@ nu-energia | La comida es energía y materiales | 4
= Distinguir entre los nutrientes que dan energía y los que no.
Tu cuerpo usa la comida para dos cosas: obtener energía y conseguir materiales para construirse y repararse.
# Quién da energía
- Carbohidratos: 4 kilocalorías por gramo.
- Proteínas: 4 kilocalorías por gramo.
- Grasas: 9 kilocalorías por gramo.
Las vitaminas, los minerales y el agua no dan energía, pero sin ellos nada funciona.
> Una caloría no dice si un alimento es bueno o malo. Dice cuánta energía aporta.
! Un puño de nueces y un refresco pueden aportar energía parecida y materiales muy distintos.
$ macronutrientes | Macronutrientes | Carbohidratos, proteínas y grasas: se necesitan en gramos y dan energía.
$ micronutrientes | Micronutrientes | Vitaminas y minerales: se necesitan en poca cantidad y no dan energía.
?choice macronutrientes ¿Cuál aporta más energía por gramo?
+ La grasa
~ La proteína
~ El carbohidrato
: La grasa aporta 9 kilocalorías por gramo; proteína y carbohidrato, 4.
?truefalse micronutrientes Las vitaminas te dan energía directamente.
& answer false
: Ayudan a que el cuerpo use la energía, pero no la aportan.
?classify macronutrientes Separa según den energía o no.
[Dan energía] Proteínas; Grasas; Carbohidratos
[No dan energía] Agua; Calcio; Vitamina C
: Solo los macronutrientes (y el alcohol) aportan energía.
?fill micronutrientes Las vitaminas y los minerales se llaman ___ porque se necesitan en poca cantidad.
+ micronutrientes
~ macronutrientes
~ antinutrientes
: «Micro» habla de la cantidad que se necesita, no de su importancia.
?case macronutrientes ¿Qué respuesta describe mejor lo que pasa?
^ Una persona dice que dejó la grasa por completo porque «engorda».
+ La grasa da más energía por gramo, pero el cuerpo la necesita
~ Hace bien: la grasa no cumple ninguna función
~ Da igual, la grasa no aporta energía
: Las grasas permiten absorber vitaminas y forman parte de las células. Se trata de cantidad y tipo, no de eliminarlas.

@@ nu-grupos | Grupos de alimentos | 4
= Ubicar alimentos en su grupo y saber qué aporta cada uno.
Agrupar alimentos ayuda a variar sin contar nada.
- Verduras y frutas: fibra, vitaminas y minerales.
- Cereales y tubérculos: sobre todo carbohidratos.
- Leguminosas: proteína y fibra.
- Alimentos de origen animal: proteína, hierro, calcio o vitamina B12, según cuál.
- Grasas y aceites: energía y vitaminas liposolubles.
> La OMS recomienda a las personas adultas al menos 400 gramos de fruta y verdura al día.
! Unos frijoles con tortilla juntan leguminosa y cereal: una pareja que se complementa.
$ grupos | Grupos de alimentos | Familias de alimentos que aportan nutrientes parecidos.
$ leguminosas | Leguminosas | Frijoles, lentejas, garbanzos y habas: proteína y fibra.
?match grupos Une cada alimento con su grupo.
Lenteja = Leguminosas
Avena = Cereales
Guayaba = Frutas
Aguacate = Grasas
: El aguacate es fruto, pero por lo que aporta se cuenta con las grasas.
?choice leguminosas ¿Cuál es una leguminosa?
+ Garbanzo
~ Arroz
~ Papa
: El arroz es cereal y la papa es tubérculo.
?truefalse grupos Comer siempre la misma verdura es igual que variar.
& answer false
: Cada verdura aporta vitaminas y minerales distintos.
?fill grupos La OMS sugiere al menos ___ gramos de fruta y verdura al día en adultos.
+ 400
~ 100
~ 40
: Son unas cinco porciones repartidas en el día.
?short leguminosas Nombra dos leguminosas que podrías comer esta semana.
* frijol
* lenteja
* garbanzo
* haba|alubia
* soya|soja|edamame|chicharo
& min 2
: Sirven frijoles, lentejas, garbanzos, habas, alubias, soya o chícharos.

@@ nu-plato | Un plato que no necesita báscula | 4
= Armar una comida completa a ojo.
Una guía visual sencilla: llena el plato por partes.
- La mitad: verduras y algo de fruta.
- Un cuarto: cereales, mejor integrales.
- Un cuarto: proteína (leguminosas, huevo, pescado, pollo, carne o lácteos).
- Para beber: agua simple.
> Es un punto de partida. Tu hambre, tu actividad y tu salud cambian las cantidades.
! Tacos de pollo con nopales y salsa, frijoles al lado y agua.
$ plato | Plato equilibrado | Mitad verduras y fruta, un cuarto cereal, un cuarto proteína y agua.
$ integral | Cereal integral | El que conserva el salvado y el germen del grano.
?order plato Ordena las partes del plato de la más grande a la más pequeña.
1. Verduras y fruta, la mitad
2. Cereal y proteína, un cuarto cada uno
3. Aceite, una cantidad pequeña
: La mitad del plato es para verduras y fruta.
?sim plato Acomoda las partes hasta que las verduras y la fruta sean cerca de la mitad del plato.
& sim plate
& min 45
& max 55
: La mitad del plato para verduras y fruta deja espacio suficiente para cereal y proteína.
?choice integral ¿Qué conserva un grano integral que el refinado pierde?
+ El salvado y el germen
~ El gluten
~ El agua
: En el salvado y el germen está buena parte de la fibra y de las vitaminas.
?case plato ¿Qué cambiarías primero?
^ Una comida: un plato grande de pasta, pan y un refresco.
+ Sumar verduras y una fuente de proteína, y beber agua
~ Saltarse la comida siguiente
~ Quitar la pasta para siempre
: Sumar lo que falta funciona mejor que prohibir.
?truefalse plato El plato es una regla exacta que todos deben seguir igual.
& answer false
: Es una guía. Las necesidades cambian entre personas.

%% nu-macros | Macronutrientes | Carbohidratos, proteínas, grasas y fibra.

@@ nu-carbos | Carbohidratos sin miedo | 4
= Reconocer distintos carbohidratos y el papel de los azúcares libres.
Los carbohidratos son la fuente de energía más usada por el cerebro y por los músculos al esforzarse.
- En alimentos enteros (fruta, avena, frijol) llegan con fibra.
- Los azúcares libres son los que se añaden, más los de jugos, miel y jarabes.
> La OMS recomienda que los azúcares libres sean menos del 10 % de la energía del día.
! Una naranja entera trae fibra; el jugo de tres naranjas, casi solo su azúcar.
$ azucares-libres | Azúcares libres | Los añadidos a alimentos y bebidas, y los de miel, jarabes y jugos.
$ almidon | Almidón | Carbohidrato de cadenas largas presente en cereales, tubérculos y leguminosas.
?choice azucares-libres ¿Cuál cuenta como azúcar libre?
+ El del jugo de fruta
~ El de una manzana entera
~ El de la leche sola
: Al exprimir la fruta, el azúcar queda libre y la fibra se pierde en buena parte.
?classify azucares-libres ¿Dónde hay azúcar libre?
[Con azúcar libre] Refresco; Miel en el té; Jugo de caja
[Sin azúcar libre] Pera entera; Avena sola; Frijoles
: La fruta entera no cuenta como azúcar libre.
?truefalse almidon El cerebro puede usar carbohidratos como energía.
& answer true
: La glucosa es su combustible principal en condiciones normales.
?chart azucares-libres Según la gráfica de ejemplo, ¿qué bebida tiene más azúcar?
& unit g de azúcar en 600 ml
| Agua simple = 0
| Jugo de caja = 60
| Refresco = 63
| Té sin azúcar = 0
+ Refresco
~ Jugo de caja
~ Té sin azúcar
: Son cifras de ejemplo, pero muestran que un jugo puede quedar muy cerca de un refresco.
?fill azucares-libres La OMS sugiere que los azúcares libres sean menos del ___ de la energía diaria.
+ 10 %
~ 40 %
~ 75 %
: Bajar de 5 % trae beneficios adicionales, según la misma guía.

@@ nu-proteina | Proteínas: las piezas | 4
= Saber para qué sirven las proteínas y dónde encontrarlas.
Las proteínas están hechas de aminoácidos. El cuerpo las desarma y arma las suyas: músculo, piel, enzimas, defensas.
- Nueve aminoácidos son esenciales: hay que comerlos.
- Los alimentos de origen animal los traen todos.
- Combinar leguminosas y cereales a lo largo del día también los cubre.
> Repartir proteína entre las comidas suele ser práctico y suficiente.
! Huevo en el desayuno, lentejas en la comida, queso o frijol en la cena.
$ aminoacidos | Aminoácidos | Las piezas que forman las proteínas.
$ esenciales | Aminoácidos esenciales | Los que el cuerpo no fabrica y debe obtener de la comida.
?choice esenciales ¿Qué significa que un aminoácido sea esencial?
+ Que hay que obtenerlo de la comida
~ Que el cuerpo lo fabrica solo
~ Que solo sirve para los músculos
: El cuerpo no puede producirlo en cantidad suficiente.
?truefalse esenciales Una dieta vegetariana variada puede aportar todos los aminoácidos esenciales.
& answer true
: Leguminosas, cereales, semillas y lácteos o huevo, repartidos en el día, los cubren.
?match aminoacidos Une cada parte del cuerpo con lo que la proteína hace ahí.
Músculo = Permite contraerse
Enzimas = Aceleran reacciones
Anticuerpos = Defienden de infecciones
: Las proteínas hacen mucho más que músculo.
?classify aminoacidos Elige las fuentes principales de proteína.
[Fuente de proteína] Lentejas; Huevo; Pescado
[Aporta muy poca] Aceite; Azúcar; Lechuga
: El aceite es grasa y el azúcar, carbohidrato.
?fix esenciales «Solo la carne tiene proteína». ¿Cuál es la corrección?
+ También la tienen leguminosas, lácteos, huevo y pescado
~ La carne tampoco tiene proteína
~ Solo la tienen los suplementos
: Hay muchas fuentes; los suplementos no son obligatorios.

@@ nu-grasas | Grasas: cuáles y cuánto | 4
= Diferenciar grasas insaturadas, saturadas y trans.
Las grasas forman membranas, permiten absorber las vitaminas A, D, E y K y dan energía.
- Insaturadas: aceites vegetales, aguacate, nueces, pescado. Son las preferibles.
- Saturadas: mantequilla, manteca, cortes grasos. Conviene moderarlas.
- Trans industriales: algunas margarinas y productos con grasa parcialmente hidrogenada. Lo mejor es evitarlas.
> La OMS sugiere menos del 10 % de la energía en grasas saturadas y menos del 1 % en trans.
! Cambiar parte de la manteca por aceite vegetal es un paso concreto.
$ insaturadas | Grasas insaturadas | Las de aceites vegetales, frutos secos, aguacate y pescado.
$ trans | Grasas trans | Grasas que elevan el riesgo cardiovascular; las industriales conviene evitarlas.
?classify insaturadas ¿Predominan las insaturadas o las saturadas?
[Insaturadas] Aceite de oliva; Nueces; Sardina
[Saturadas] Mantequilla; Manteca; Tocino
: La mayoría de las grasas vegetales son insaturadas, con excepciones como la de coco.
?choice trans ¿Qué frase de los ingredientes sugiere grasas trans?
+ Grasa parcialmente hidrogenada
~ Aceite de girasol
~ Lecitina de soya
: La hidrogenación parcial produce grasas trans.
?truefalse insaturadas Para absorber la vitamina A hace falta algo de grasa.
& answer true
: Es liposoluble: viaja con las grasas.
?fill trans Las grasas ___ industriales son las que más conviene evitar.
+ trans
~ insaturadas
~ omega 3
: Suben el colesterol LDL y bajan el HDL.
?case insaturadas ¿Qué opción es una mejora realista?
^ Alguien cocina todo con manteca y quiere cuidar su corazón.
+ Usar aceite vegetal para la mayoría de sus guisos
~ Eliminar toda la grasa
~ Tomar aceite a cucharadas además de la manteca
: Se trata de sustituir, no de sumar.

@@ nu-fibra | Fibra: lo que no digieres sí importa | 3
= Explicar qué hace la fibra y dónde está.
La fibra es la parte de los alimentos vegetales que no digerimos del todo.
- Ayuda al tránsito intestinal.
- Alimenta bacterias del intestino.
- Da más saciedad y suaviza la subida de azúcar en la sangre.
> La referencia para adultos es de unos 25 gramos al día. Súbela poco a poco y bebe agua.
$ fibra | Fibra | Parte de los vegetales que no se digiere por completo.
?choice fibra ¿Dónde NO hay fibra?
+ En el huevo
~ En el frijol
~ En la manzana
: La fibra solo está en alimentos de origen vegetal.
?truefalse fibra Conviene subir la fibra de golpe.
& answer false
: De golpe suele causar gases y molestias.
?order fibra Ordena una forma sensata de comer más fibra.
1. Ver cuánta comes hoy
2. Sumar una porción de verdura o leguminosa
3. Mantenerlo unos días y beber agua
4. Sumar otra porción
: Los cambios graduales se toleran y se sostienen mejor.
?classify fibra ¿Cuál tiene más fibra?
[Con más fibra] Pan integral; Lentejas; Pera con cáscara
[Con menos fibra] Pan blanco; Jugo colado; Queso
: Refinar y colar quita fibra.
?fill fibra La referencia de fibra para adultos es de unos ___ al día.
+ 25 g
~ 2 g
~ 250 g
: Verduras, frutas, leguminosas y cereales integrales la suman.

%% nu-micro | Micronutrientes e hidratación | Vitaminas, minerales y lo que bebes.

@@ nu-vitaminas | Vitaminas | 4
= Distinguir vitaminas liposolubles e hidrosolubles.
Las vitaminas se agrupan según cómo se disuelven.
- Liposolubles: A, D, E y K. Se guardan en el cuerpo, así que el exceso en suplementos puede dañar.
- Hidrosolubles: C y las del grupo B. Se guardan menos (la B12 es la excepción).
> Más no es mejor. Un suplemento tiene sentido cuando alguien calificado identifica una necesidad.
! Quien no come alimentos animales necesita asegurar vitamina B12 con alimentos fortificados o suplemento.
$ liposolubles | Vitaminas liposolubles | A, D, E y K: se absorben con grasa y se almacenan.
$ b12 | Vitamina B12 | Necesaria para nervios y sangre; está en alimentos animales y fortificados.
?classify liposolubles Clasifica las vitaminas.
[Liposolubles] A; D; K
[Hidrosolubles] C; B1; Folato
: A, D, E y K se disuelven en grasa.
?truefalse liposolubles Un suplemento de vitaminas nunca puede hacer daño.
& answer false
: Algunas se acumulan y en exceso son tóxicas.
?choice b12 ¿Quién debe cuidar especialmente la vitamina B12?
+ Quien sigue una alimentación vegana
~ Quien come pescado a diario
~ Quien toma mucha agua
: Los vegetales no la aportan de forma confiable.
?fill liposolubles Las vitaminas A, D, E y K son ___.
+ liposolubles
~ hidrosolubles
~ minerales
: Se absorben junto con las grasas.
?case b12 ¿Qué conviene hacer?
^ Una persona lleva un año sin comer nada animal y no toma suplementos.
+ Consultar a una profesional y asegurar una fuente de B12
~ Esperar a sentirse muy mal
~ Comer más lechuga
: La falta de B12 puede tardar en notarse y afecta nervios y sangre.

@@ nu-minerales | Minerales clave | 4
= Relacionar hierro, calcio y sodio con su función.
- Hierro: parte de la hemoglobina, que lleva oxígeno. Está en carnes, leguminosas y hojas verdes. La vitamina C mejora la absorción del hierro vegetal.
- Calcio: huesos, dientes y contracción muscular. Lácteos, tortilla nixtamalizada, sardina.
- Sodio: necesario, pero suele sobrar.
> La OMS sugiere menos de 5 gramos de sal al día, contando la que ya traen los productos.
$ hierro | Hierro | Mineral que forma parte de la hemoglobina y transporta oxígeno.
$ sodio | Sodio | Mineral de la sal; en exceso sube el riesgo de presión alta.
?match hierro Une el mineral con su función.
Hierro = Transporta oxígeno
Calcio = Forma huesos y dientes
Sodio = Regula líquidos
: Cada mineral tiene tareas propias.
?choice hierro ¿Qué ayuda a absorber el hierro de unas lentejas?
+ Limón o jitomate en la misma comida
~ Un café al terminar
~ Más sal
: La vitamina C ayuda; el café y el té lo dificultan.
?truefalse sodio Gran parte del sodio viene de productos ya preparados.
& answer true
: Embutidos, botanas, sopas instantáneas y salsas suman mucho.
?fill sodio La OMS sugiere menos de ___ de sal al día.
+ 5 g
~ 50 g
~ 15 g
: Es poco menos de una cucharadita.
?chart sodio ¿Qué aporta más sodio en este ejemplo?
& unit mg por porción
| Fruta = 2
| Sopa instantánea = 1400
| Frijoles caseros = 250
| Verduras = 40
+ La sopa instantánea
~ Los frijoles caseros
~ Las verduras
: Cifras de ejemplo: los productos instantáneos suelen concentrar sodio.

@@ nu-agua | Hidratación | 3
= Reconocer señales sencillas de hidratación.
El agua regula la temperatura, transporta nutrientes y elimina desechos.
- La sed y el color de la orina son guías útiles: amarillo claro suele ir bien.
- Con calor o ejercicio necesitas más.
> No hay una cifra única de litros para todo el mundo. Algunas enfermedades piden limitar líquidos: en ese caso manda tu médico.
$ hidratacion | Hidratación | Equilibrio entre el agua que entra y la que sale.
?choice hidratacion ¿Qué señal sugiere que conviene beber más?
+ Orina oscura
~ Orina amarillo claro
~ No tener calor
: La orina concentrada suele indicar poca agua.
?truefalse hidratacion Todas las personas necesitan exactamente dos litros al día.
& answer false
: Depende del tamaño, el clima, la actividad y la salud.
?classify hidratacion ¿Qué aumenta la necesidad de agua?
[La aumenta] Calor; Ejercicio; Diarrea
[No la aumenta] Leer sentado; Día fresco; Dormir una siesta
: Se pierde más agua con sudor y enfermedad digestiva.
?fill hidratacion Con calor y ejercicio se pierde agua sobre todo por el ___.
+ sudor
~ cabello
~ parpadeo
: El sudor enfría el cuerpo al evaporarse.
?case hidratacion ¿Qué es lo prudente?
^ A una persona con enfermedad renal le indicaron limitar líquidos y leyó que hay que beber mucha agua.
+ Seguir la indicación médica y preguntar antes de cambiar
~ Beber el doble por si acaso
~ Dejar de beber
: Las recomendaciones generales no sustituyen una indicación personal.

@@ nu-bebidas | Lo que bebes | 3
= Comparar bebidas por su azúcar.
Las bebidas azucaradas sacian poco y suman mucha azúcar libre.
- Agua simple como primera opción.
- Aguas de fruta: mejor con poca o nada de azúcar.
- El alcohol aporta 7 kilocalorías por gramo y no es necesario para la salud.
$ bebidas | Bebidas azucaradas | Refrescos, jugos y aguas endulzadas: fuente importante de azúcar libre.
?order bebidas Ordena de menos a más azúcar.
1. Agua simple
2. Agua de fruta con poca azúcar
3. Refresco
: El refresco concentra mucha azúcar libre.
?truefalse bebidas El alcohol es necesario para una dieta sana.
& answer false
: No es necesario, y menos alcohol significa menos riesgo.
?choice bebidas ¿Qué cambio reduce más el azúcar del día?
+ Cambiar el refresco diario por agua
~ Cambiar de marca de refresco
~ Beberlo más frío
: El agua no tiene azúcar.
?fill bebidas El alcohol aporta ___ kilocalorías por gramo.
+ 7
~ 0
~ 4
: Casi tantas como la grasa.
?case bebidas ¿Cuál es un primer paso sostenible?
^ Alguien toma un litro de refresco al día y quiere reducirlo.
+ Cambiar una parte por agua cada semana
~ Prohibírselo todo de golpe y culparse si falla
~ Cambiarlo por jugo
: Reducir poco a poco suele sostenerse; el jugo también tiene azúcar libre.

%% nu-real | Decidir en la vida real | Etiquetas, seguridad y mitos.

@@ nu-etiqueta | Leer una etiqueta | 4
= Comparar productos con sellos, porción e ingredientes.
# Tres miradas
- Sellos del frente: avisan de exceso de calorías, azúcares, grasas saturadas, grasas trans o sodio.
- Ingredientes: van de mayor a menor cantidad.
- Tabla: revisa si las cifras son por porción o por 100 gramos.
> Compara siempre la misma cantidad de dos productos.
! Si el azúcar es el primer ingrediente, es lo que más tiene.
$ porcion | Porción | Cantidad a la que se refieren las cifras de la etiqueta.
$ ingredientes | Lista de ingredientes | Ordenada de mayor a menor cantidad.
?choice ingredientes ¿Qué indica el primer ingrediente?
+ Que es el que está en mayor cantidad
~ Que es el más sano
~ Que es el más caro
: La lista va de mayor a menor.
?truefalse porcion El paquete siempre contiene una sola porción.
& answer false
: Muchos traen varias; hay que multiplicar.
?chart porcion ¿Qué galleta tiene menos azúcar por la misma cantidad?
& unit g de azúcar por 100 g
| Galleta A = 32
| Galleta B = 14
| Galleta C = 25
+ Galleta B
~ Galleta A
~ Galleta C
: Comparar por 100 g evita que porciones distintas confundan.
?order porcion Ordena cómo revisar un producto.
1. Mirar los sellos
2. Leer los primeros ingredientes
3. Revisar la tabla para la misma cantidad
: De lo rápido a lo detallado.
?case porcion ¿Cuántas kilocalorías comerá?
^ Una bolsa dice 120 kcal por porción y contiene 3 porciones. La persona se la termina.
+ 360 kcal
~ 120 kcal
~ 40 kcal
: 120 por 3 porciones.

@@ nu-seguridad | Comida segura | 4
= Evitar enfermedades al preparar y guardar alimentos.
# Cinco claves
- Limpieza de manos y utensilios.
- Separar crudo de cocido.
- Cocinar por completo.
- Guardar a temperaturas seguras.
- Usar agua y materias primas seguras.
> Lo cocinado no debe pasar más de dos horas a temperatura ambiente; con mucho calor, menos.
$ cruzada | Contaminación cruzada | Paso de microbios de un alimento crudo a otro listo para comer.
$ cadena-frio | Cadena de frío | Mantener fríos los alimentos desde que se compran hasta que se usan.
?choice cruzada ¿Qué causa contaminación cruzada?
+ Cortar fruta en la tabla donde hubo pollo crudo
~ Lavarse las manos
~ Refrigerar las sobras
: Los microbios del pollo crudo pasan a la fruta.
?truefalse cadena-frio Las sobras pueden quedarse toda la noche fuera del refrigerador.
& answer false
: Los microbios se multiplican a temperatura ambiente.
?order cruzada Ordena para preparar ensalada y pollo.
1. Lavarse las manos
2. Preparar primero la ensalada
3. Cortar el pollo crudo
4. Lavar tabla, cuchillo y manos
: Lo que se come crudo va primero, y después se limpia todo.
?classify cadena-frio ¿Refrigerador o despensa?
[Refrigerador] Leche abierta; Pollo crudo; Sobras de guisado
[Despensa] Arroz seco; Lata cerrada; Aceite
: Lo perecedero necesita frío.
?fix cadena-frio «Descongelo la carne sobre la mesa todo el día». ¿Cuál es la corrección?
+ Descongelarla en el refrigerador
~ Descongelarla al sol
~ Dejarla dos días en la mesa
: En el refrigerador se mantiene fuera de la zona de riesgo.

@@ nu-mitos | Mitos y desinformación | 4
= Reconocer señales de una promesa sin sustento.
# Señales de alerta
- Promete resultados rápidos o milagrosos.
- Prohíbe grupos enteros sin una razón médica.
- Vende el producto que «resuelve» el problema.
- Se apoya en testimonios y no en estudios.
> Si algo suena demasiado bueno, pregunta quién lo dice, con qué pruebas y qué gana.
! «Jugo detox»: el hígado y los riñones ya se encargan de eliminar desechos.
$ evidencia | Evidencia | Resultados de estudios bien hechos, no experiencias sueltas.
$ detox | Dieta «detox» | Promesa de limpiar toxinas sin sustento; hígado y riñones hacen ese trabajo.
?classify evidencia ¿Señal de alerta o buena señal?
[Alerta] Resultados en tres días; Testimonios como prueba; Venden el remedio
[Buena señal] Cita guías oficiales; Reconoce límites; Sin promesas mágicas
: Las fuentes serias explican lo que se sabe y lo que no.
?truefalse detox Un jugo limpia las toxinas del cuerpo.
& answer false
: No hay pruebas; el hígado y los riñones realizan esa función.
?choice evidencia ¿Qué fuente es más confiable?
+ Una guía de una autoridad sanitaria
~ Un testimonio en redes
~ Un anuncio del producto
: Las guías revisan muchos estudios.
?short evidencia Ante un consejo viral, ¿qué dos cosas preguntarías?
* quien|fuente|autor
* prueba|estudio|evidencia
* gana|vende|interes|dinero
& min 2
: Quién lo dice, con qué pruebas y qué gana con ello.
?case detox ¿Qué es lo más prudente?
^ Un anuncio ofrece perder mucho peso en una semana tomando solo jugos.
+ Desconfiar y no sustituir comidas; consultar si hay dudas
~ Probar el doble de tiempo
~ Recomendarlo a amistades
: Restringir así puede ser inseguro y no enseña hábitos.
`;
