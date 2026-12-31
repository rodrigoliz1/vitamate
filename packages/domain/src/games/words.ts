/** Banco propio de palabras y pistas para los crucigramas. Una por renglón: PALABRA|pista. */
const ES = `
AGUA|Sin ella no hay vida ni buen entrenamiento
AGUACATE|Con él se hace el guacamole
AJEDREZ|Juego de reyes, peones y paciencia
AJO|Da sabor y ahuyenta vampiros
ALMA|Lo que se pone en lo que uno ama
ALMENDRA|Semilla con la que se hace una bebida vegetal
AMISTAD|Vínculo que se cuida todos los días
AMOR|Mueve montañas y corazones
ANDAR|Mover los pies sin prisa
ANILLO|Joya que rodea un dedo
ARENA|Está en la playa y en los relojes antiguos
ARROZ|Grano blanco del sushi
ARTE|Lo que llena los museos
ATLETA|Persona que compite en pruebas físicas
ATUN|Pescado que suele venir en lata
AVENA|Cereal clásico del desayuno
AVION|Cruza el cielo con pasajeros
AYUNO|Tiempo sin probar alimento
AZUCAR|Endulza el café
BAILE|Ejercicio con música
BALANZA|Sirve para pesar
BALON|Se patea en la cancha
BARCO|Navega
BARRA|En ella se cargan los discos
BICEPS|Músculo que se presume al doblar el brazo
BICICLETA|Dos ruedas y dos pedales
BOCA|Por ella entra la comida
BOSQUE|Muchos árboles juntos
BRAZO|Une el hombro con la mano
BRINCO|Salto pequeño
CACAO|De su semilla sale el chocolate
CADERA|Articulación entre el tronco y la pierna
CAFE|Despierta a media humanidad
CALCIO|Mineral de huesos y leche
CALOR|Lo que sobra en verano
CALMA|Lo que llega después de respirar hondo
CAMA|Mueble para descansar
CAMINO|Se hace al andar
CAMPO|Fuera de la ciudad
CANCHA|Donde se juega el partido
CANELA|Especia en rama
CARDIO|Entrenamiento que acelera el pulso
CARRERA|Competencia de velocidad
CASA|Hogar
CEBOLLA|Hace llorar a quien la corta
CEREBRO|Órgano que piensa
CIELO|Azul de día y estrellado de noche
CINTA|Banda para correr sin avanzar
CIUDAD|Muchas calles y mucha gente
COCINA|Donde nacen los guisos
CODO|Dobla el brazo
COLOR|Rojo, verde o azul
CORAZON|Late sin descansar
CORRER|Ir más rápido que trotando
COSTA|Donde termina la tierra y empieza el mar
CUELLO|Sostiene la cabeza
CUERDA|Se salta y hace sudar
CUERPO|Tu único hogar de por vida
DADO|Cubo con puntos
DAMA|Ficha coronada del tablero
DEDO|Hay cinco en cada mano
DESCANSO|También es parte del entrenamiento
DIENTE|Se cepilla tres veces al día
DIETA|Lo que se come habitualmente
DISCO|Peso redondo que se pone en la barra
DORMIR|Lo que hacemos un tercio de la vida
DUCHA|Baño rápido
EMPATE|Nadie gana y nadie pierde
ENERGIA|Lo que dan los alimentos
EQUIPO|Grupo que juega del mismo lado
ESCALERA|Evita el elevador
ESPALDA|La parte que no ves de tu cuerpo
ESPINACA|Hoja verde de un marinero famoso
ESTRELLA|Brilla de noche
FAMA|La tiene quien todos conocen
FIBRA|Ayuda a la digestión
FLOR|Regalo con pétalos
FRESA|Fruta roja con semillas por fuera
FRIJOL|Acompaña al arroz en México
FRUTA|Postre natural
FUEGO|Calienta y quema
FUERZA|Lo que ganas al levantar pesas
GANAR|Llegar en primer lugar
GATO|Mascota que ronronea
GLUTEO|Músculo sobre el que te sientas
GOL|Grito del estadio
GRASA|Nutriente que aporta nueve calorías por gramo
HABITO|Lo que haces sin pensarlo
HAMBRE|Se quita comiendo
HIELO|Agua que se congeló
HIERRO|Mineral que abunda en las lentejas
HIGADO|Órgano que filtra la sangre
HOJA|Cae en otoño
HOMBRO|Articulación que gira el brazo
HORA|Sesenta minutos
HUESO|Forma el esqueleto
HUEVO|Lo pone la gallina
ISLA|Tierra rodeada de agua
JUEGO|Diversión con reglas
JUGO|Se exprime de la naranja
KILO|Mil gramos
LAGO|Agua dulce rodeada de tierra
LECHE|Bebida blanca
LECTURA|Ejercicio de la mente
LENTEJA|Legumbre que según el dicho se toma o se deja
LIBRO|Se lee página a página
LIMON|Cítrico verde y ácido
LLUVIA|Agua del cielo
LUNA|Satélite de la Tierra
LUZ|Vence a la oscuridad
MADERA|Sale de los árboles
MAIZ|De él nace la tortilla
MANGO|Fruta tropical, dulce y amarilla
MANO|Con ella saludas
MANZANA|Fruta que cayó sobre un científico
MAR|Salado e inmenso
MARATON|Son 42 kilómetros y pico
MENTE|Se entrena leyendo y descansando
MESA|Tiene patas y no camina
META|Final de la carrera
MIEL|La fabrican las abejas
MONTE|Más chico que una montaña
MUJER|La mitad de la humanidad
MUNDO|Nuestro planeta
MUSCULO|Crece cuando lo entrenas y lo alimentas
MUSICA|Acompaña el entrenamiento
NADAR|Avanzar en la alberca
NARANJA|Fruta que comparte nombre con su color
NARIZ|Por ella respiras
NIEVE|Cae blanca en invierno
NOCHE|Cuando sale la luna
NUBE|Algodón del cielo
NUEZ|Fruto seco con forma de cerebro
NUTRICION|Ciencia de lo que comemos
OCEANO|Pacífico o Atlántico
OIDO|Sentido para la música
OJO|Con él lees esto
OLIVO|Árbol de la aceituna
ORO|Metal del primer lugar
OSO|Duerme todo el invierno
OXIGENO|Lo que tomamos del aire
PAN|Sale del horno por la mañana
PAPA|Tubérculo que se fríe
PASO|Diez mil al día, dicen
PAUSA|Descanso breve
PAZ|Lo contrario de la guerra
PECHO|Se trabaja con lagartijas
PEDAL|Se empuja en la bicicleta
PEPINO|Fresco, verde y casi pura agua
PERA|Fruta con forma de foco
PERRO|Mejor amigo que mueve la cola
PESA|Se levanta en el gimnasio
PEZ|Respira bajo el agua
PIE|Calza zapato
PIERNA|No te saltes su día
PIEL|El órgano más grande del cuerpo
PILATES|Disciplina que fortalece el centro del cuerpo
PLANTA|Se riega y crece
PLATANO|Fruta amarilla con mucho potasio
PLATO|En él se sirve la comida
PLAYA|Arena, sol y mar
POLLO|Pechuga, pierna y muslo
POTASIO|Mineral famoso del plátano
PROTEINA|Repara los músculos
PULMON|Se llena de aire
PULSO|Se mide en la muñeca
QUESO|Leche que maduró
RELOJ|Da la hora
REMO|Mueve la lancha
RETO|Desafío entre amistades
RIO|Corre pero no tiene piernas
RITMO|Lo marca el tambor
RODILLA|Se dobla en la sentadilla
RUTINA|Plan de cada día en el gimnasio
SAL|Se pone con moderación
SALTO|Despegar los pies del suelo
SALUD|Se desea al brindar
SANDIA|Fruta enorme, verde y roja
SED|Se quita con agua
SELVA|Bosque tropical
SEMILLA|De ella nace una planta
SENTADILLA|Reina de los ejercicios de pierna
SERIE|Grupo de repeticiones
SILLA|Mueble con respaldo
SOL|Da vitamina D
SOMBRA|Te sigue cuando hay luz
SONRISA|Se contagia
SOPA|Se toma con cuchara
SUDOR|Moja la playera al entrenar
SUEÑO|Lo que llega de noche y a veces se cumple
TAZA|Para el café
TECHO|Cubre la casa
TENIS|Calzado deportivo y también deporte
TIEMPO|Vuela cuando te diviertes
TIERRA|Tercer planeta
TOMATE|Rojo de la ensalada
TREN|Va sobre rieles
TRIGO|Grano del pan
TRIUNFO|Sabe mejor con esfuerzo
TROTE|Más rápido que caminar
UVA|Doce en Año Nuevo
VASO|Medio lleno o medio vacío
VERANO|Estación de calor
VERDE|Color de las hojas
VERDURA|La mitad de tu plato debería serlo
VIAJE|Se hace con maleta
VIDA|La mejor aventura
VIENTO|Aire que se mueve
VITAMINA|La hay A, B, C y D
YOGA|Posturas y respiración
YOGUR|Lácteo con bacterias buenas
ZANAHORIA|La favorita del conejo
ZAPATO|Va en el pie
`;
const EN = `
ACHE|What sore muscles do
AIR|You breathe it
ALMOND|Nut behind a popular plant milk
ANKLE|Joint above the foot
APPLE|One a day, they say
ARENA|Where big games are played
ARM|It ends in a hand
ART|It fills museums
ATHLETE|Someone who competes in sports
AVOCADO|Star of guacamole
BACK|Hard to scratch part of you
BALANCE|What a yoga pose tests
BALL|You kick it or throw it
BANANA|Yellow fruit rich in potassium
BAR|Plates go on both ends of it
BEACH|Sand and waves
BEAN|It pairs with rice
BED|Best place to recover
BENCH|Lie on it to press
BICEPS|Muscle you flex to show off
BIKE|Two wheels and pedals
BLOOD|It carries oxygen
BOAT|It floats and moves
BODY|Your only lifelong home
BONE|Part of the skeleton
BOOK|It is read page by page
BRAIN|The thinking organ
BREAD|It rises before it bakes
BREAK|Short rest
BREATH|Take a deep one
BRIDGE|It crosses a river
CALCIUM|Mineral for strong bones
CALM|What a slow breath brings
CALORIE|Unit of food energy
CARDIO|It gets your heart rate up
CARROT|A rabbit's favorite
CAT|Pet that purrs
CHAIR|It has legs but cannot walk
CHEESE|Aged milk
CHESS|Game of kings and pawns
CHEST|Push-ups work it
CITY|Many streets, many people
CLIMB|Go up a mountain
CLOUD|It brings the rain
COACH|Person who guides your training
COFFEE|Morning wake-up drink
COLOR|Red, green or blue
CORE|Planks strengthen it
CORN|Grain of the tortilla
COURT|Where basketball is played
CYCLE|Ride on two wheels
DANCE|Exercise with music
DAWN|Early runners see it
DESERT|Dry land with little rain
DIET|What you usually eat
DOG|Pet that wags its tail
DOMINO|Tile with pips
DREAM|It comes while you sleep
DRUM|It keeps the beat
EAR|Sense organ for music
EARTH|Third planet
EGG|It comes from a hen
ELBOW|It bends the arm
ENERGY|What food gives you
EYE|You read this with it
FAST|Go without food for a while
FIBER|It helps digestion
FIELD|Where soccer is played
FINGER|There are five on each hand
FIRE|It warms and burns
FISH|It breathes under water
FLOWER|Gift with petals
FOOD|Fuel for your body
FOOT|It wears a shoe
FOREST|Lots of trees together
FRIEND|Someone who cheers you on
FRUIT|Nature's dessert
GAME|Fun with rules
GARLIC|It keeps vampires away
GLASS|Half full or half empty
GOAL|Something to aim for
GOLD|First place metal
GRAIN|Rice or wheat
GRAPE|It becomes wine or a raisin
GREEN|Color of leaves
GYM|Where the weights live
HABIT|What you do without thinking
HAND|You wave with it
HEALTH|The first wealth
HEART|It beats all day long
HIKE|Long walk in the hills
HIP|Joint above the thigh
HONEY|Bees make it
HOUR|Sixty minutes
HOUSE|Place to live
HUNGER|It goes away when you eat
ICE|Frozen water
IRON|Mineral in lentils
ISLAND|Land with water all around
JOG|Slow run
JOINT|Knee or elbow
JOY|Great happiness
JUICE|Squeezed from an orange
JUMP|Leave the ground
KNEE|It bends when you squat
LAKE|Fresh water with land around it
LEAF|It falls in autumn
LEG|Never skip its day
LEMON|Sour yellow fruit
LENTIL|Small legume for soup
LIGHT|It beats the darkness
LIVER|Organ that filters blood
LUNCH|Midday meal
LUNG|It fills with air
MANGO|Sweet tropical fruit
MARATHON|A little over 26 miles
MEDAL|Winners wear it on the neck
MILK|White drink
MIND|Reading trains it
MINERAL|Zinc or iron
MOON|It lights the night
MOUNTAIN|Higher than a hill
MOUTH|Food goes in here
MUSCLE|It grows when you train and feed it
MUSIC|A good workout companion
NECK|It holds up the head
NIGHT|When the moon comes out
NOSE|You breathe through it
NUT|Snack with a shell
OAT|Breakfast grain
OCEAN|Pacific or Atlantic
OLIVE|Source of a healthy oil
ONION|It makes cooks cry
ORANGE|Fruit named like its color
OXYGEN|What we take from the air
PACE|Speed of a runner
PARK|Green place in the city
PATH|You follow it
PEACE|Opposite of war
PEAR|Fruit shaped like a light bulb
PEDAL|You push it on a bike
PLANK|Hold it to work your core
PLANT|Water it and it grows
PLATE|Dinner is served on it
POOL|Where you swim laps
POTATO|It becomes fries
PROTEIN|It repairs muscles
PULSE|You can feel it at the wrist
RACE|Contest of speed
RAIN|Water from the sky
REST|Also part of training
RHYTHM|A dancer follows it
RICE|Grain in sushi
RIVER|It runs but has no legs
ROPE|Skip it and sweat
ROUTINE|Your plan at the gym
ROW|Move a boat with oars
RUN|Faster than a walk
SALAD|Bowl of leaves
SALT|Use just a pinch
SAND|It fills old clocks
SEA|Salty and immense
SEED|A plant starts here
SHADOW|It follows you in the light
SHOE|It has laces
SHOULDER|Joint that spins the arm
SKIN|The largest organ
SKY|Blue by day
SLEEP|We do it a third of our lives
SMILE|It is contagious
SNOW|It falls white
SOUP|You eat it with a spoon
SPINACH|A famous sailor's green
SPORT|Tennis or soccer
SQUAT|King of leg exercises
STAIRS|Skip the elevator and take these
STAR|It shines at night
STEP|Ten thousand a day, they say
STRENGTH|What lifting builds
STRETCH|Do it after a workout
SUGAR|It sweetens coffee
SUMMER|The hot season
SUN|It gives you vitamin D
SWEAT|It soaks your shirt
SWIM|Move through water
TABLE|Dinner happens around it
TEA|Drink made from leaves
TEAM|Group on the same side
TENNIS|Sport with a net and rackets
THIRST|Water takes it away
TIE|Nobody wins
TIME|It flies when you have fun
TOE|There are ten on your feet
TOMATO|Red fruit in the salad
TOOTH|Brush it twice a day
TRAIL|Runner's dirt road
TRAIN|It goes on rails
TREE|It gives shade and air
TROPHY|Prize on a shelf
TUNA|Fish often sold in cans
VEGETABLE|Half your plate should be this
VITAMIN|A, B, C or D
WALK|One foot after another
WALNUT|Nut shaped like a brain
WATER|Life needs it
WEIGHT|You lift it at the gym
WHEAT|Grain for bread
WIN|Come in first
WIND|Moving air
WORLD|Our planet
WRIST|A watch goes here
YOGA|Poses and breathing
YOGURT|Dairy with good bacteria
ZINC|Mineral with symbol Zn
`;
export interface Clued { word: string; clue: string }
const parse = (text: string): Clued[] => text.trim().split('\n').map((line) => { const at = line.indexOf('|'); return { word: line.slice(0, at), clue: line.slice(at + 1) }; });
export const CLUES: { es: Clued[]; en: Clued[] } = { es: parse(ES), en: parse(EN) };
