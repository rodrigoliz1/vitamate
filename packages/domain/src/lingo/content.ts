/**
 * Lecciones de VitaLingo. Cada renglón dice lo mismo en los seis idiomas, así un solo
 * temario sirve para aprender cinco idiomas desde español y español desde inglés.
 * Columnas: es | en | fr | it | pt | de | dibujo (sólo palabras). «/» separa respuestas válidas;
 * la primera es la que se muestra. Redactado sin revisión de hablantes nativos: beta.
 */
export interface LingoSource { id: string; title: [es: string, en: string]; icon: string; words: string; phrases: string; tips: [es: string, en: string, fr: string, it: string, pt: string, de: string] }

export const LINGO_UNITS: LingoSource[] = [
  {
    id: 'saludos', title: ['Saludos', 'Greetings'], icon: '👋',
    words: `
hola|hello/hi|bonjour|ciao|olá/oi|hallo|👋
adiós|goodbye/bye|au revoir|arrivederci|tchau|tschüss|🚪
gracias|thank you/thanks|merci|grazie|obrigado/obrigada|danke|🙏
por favor|please|s'il vous plaît|per favore|por favor|bitte|🤲
sí|yes|oui|sì|sim|ja|✅
no|no|non|no|não|nein|❌
buenos días|good morning|bonjour|buongiorno|bom dia|guten Morgen|🌅
buenas noches|good night|bonne nuit|buonanotte|boa noite|gute Nacht|🌙
perdón|sorry|pardon|scusa|desculpa|Entschuldigung|😔
amigo|friend|ami|amico|amigo|Freund|🤝`,
    phrases: `
Hola, ¿cómo estás?|Hello, how are you?|Bonjour, comment vas-tu ?|Ciao, come stai?|Olá, como você está?|Hallo, wie geht es dir?
Muy bien, gracias.|Very well, thank you.|Très bien, merci.|Molto bene, grazie.|Muito bem, obrigado.|Sehr gut, danke.
Buenos días, amigo.|Good morning, friend.|Bonjour, mon ami.|Buongiorno, amico.|Bom dia, amigo.|Guten Morgen, mein Freund.
Adiós, hasta mañana.|Goodbye, see you tomorrow.|Au revoir, à demain.|Arrivederci, a domani.|Tchau, até amanhã.|Tschüss, bis morgen.
¿Y tú?|And you?|Et toi ?|E tu?|E você?|Und du?
Perdón, no entiendo.|Sorry, I do not understand./Sorry, I don't understand.|Pardon, je ne comprends pas.|Scusa, non capisco.|Desculpa, não entendo.|Entschuldigung, ich verstehe nicht.`,
    tips: ['In Spanish, questions and exclamations also open with ¿ and ¡. «Buenos días» is used until noon.', 'En inglés «you» vale para tú, usted y ustedes. «Hello» es neutro y «hi» es informal.', 'En francés «vous» es el trato de usted y el plural; «tu» es de confianza. La última consonante casi nunca suena.', '«Ciao» sirve para llegar y para irse, pero sólo con confianza. «Lei» es el trato de usted.', '«Obrigado» lo dice un hombre y «obrigada» una mujer. «Você» es el «tú» más usado en Brasil.', 'En alemán todos los sustantivos se escriben con mayúscula. «Du» es tú y «Sie» es usted.'],
  },
  {
    id: 'yo', title: ['Preséntate', 'About you'], icon: '🙂',
    words: `
yo|I|je|io|eu|ich|🙋
tú|you|tu/toi|tu|você/tu|du|👉
nombre|name|nom|nome|nome|Name|🏷️
hombre|man|homme|uomo|homem|Mann|👨
mujer|woman|femme|donna|mulher|Frau|👩
niño|boy|garçon|ragazzo/bambino|menino|Junge|👦
niña|girl|fille|ragazza/bambina|menina|Mädchen|👧
estudiante|student|étudiant|studente|estudante|Student|🎓
médico|doctor|médecin|medico|médico|Arzt|🩺
maestro|teacher|professeur|insegnante/maestro|professor|Lehrer|🧑‍🏫`,
    phrases: `
Me llamo Ana.|My name is Ana.|Je m'appelle Ana.|Mi chiamo Ana.|Meu nome é Ana./Eu me chamo Ana.|Ich heiße Ana.
¿Cómo te llamas?|What is your name?/What's your name?|Comment tu t'appelles ?|Come ti chiami?|Como você se chama?/Qual é o seu nome?|Wie heißt du?
Soy de México.|I am from Mexico./I'm from Mexico.|Je viens du Mexique.|Sono del Messico./Vengo dal Messico.|Eu sou do México.|Ich komme aus Mexiko.
Yo soy estudiante.|I am a student./I'm a student.|Je suis étudiant.|Io sono uno studente./Sono uno studente.|Eu sou estudante.|Ich bin Student.
Ella es médica.|She is a doctor./She's a doctor.|Elle est médecin.|Lei è un medico./Lei è una dottoressa.|Ela é médica.|Sie ist Ärztin.
Tengo veinte años.|I am twenty years old./I'm twenty years old.|J'ai vingt ans.|Ho vent'anni.|Eu tenho vinte anos.|Ich bin zwanzig Jahre alt.`,
    tips: ['Spanish often drops the subject: «soy» already means «I am». Ser is for what you are, estar for how you are.', 'En inglés la edad va con «to be»: «I am twenty». El sujeto nunca se omite.', 'En francés la edad va con «avoir» (tener): «J’ai vingt ans». «Je» se une a vocal: «j’ai».', 'En italiano el sujeto suele omitirse. La edad va con «avere»: «ho vent’anni».', 'En portugués «ser» y «estar» funcionan casi como en español. «Meu nome é…» es lo más común.', 'En alemán el verbo va en segundo lugar. La profesión cambia con el género: «Arzt», «Ärztin».'],
  },
  {
    id: 'comida', title: ['Comida', 'Food'], icon: '🍎',
    words: `
agua|water|eau|acqua|água|Wasser|💧
pan|bread|pain|pane|pão|Brot|🍞
leche|milk|lait|latte|leite|Milch|🥛
manzana|apple|pomme|mela|maçã|Apfel|🍎
café|coffee|café|caffè|café|Kaffee|☕
huevo|egg|œuf|uovo|ovo|Ei|🥚
arroz|rice|riz|riso|arroz|Reis|🍚
pollo|chicken|poulet|pollo|frango|Hähnchen|🍗
queso|cheese|fromage|formaggio|queijo|Käse|🧀
pescado|fish|poisson|pesce|peixe|Fisch|🐟`,
    phrases: `
Quiero agua, por favor.|I want water, please.|Je veux de l'eau, s'il vous plaît.|Voglio dell'acqua, per favore./Voglio acqua, per favore.|Eu quero água, por favor.|Ich möchte Wasser, bitte.
Yo como una manzana.|I eat an apple./I am eating an apple.|Je mange une pomme.|Io mangio una mela./Mangio una mela.|Eu como uma maçã.|Ich esse einen Apfel.
Ella bebe leche.|She drinks milk./She is drinking milk.|Elle boit du lait.|Lei beve latte./Lei beve il latte.|Ela bebe leite.|Sie trinkt Milch.
El café está caliente.|The coffee is hot.|Le café est chaud.|Il caffè è caldo.|O café está quente.|Der Kaffee ist heiß.
¿Quieres pan con queso?|Do you want bread with cheese?|Tu veux du pain avec du fromage ?|Vuoi del pane con il formaggio?/Vuoi pane con formaggio?|Você quer pão com queijo?|Möchtest du Brot mit Käse?
La comida está muy rica.|The food is very good./The food is delicious.|La nourriture est très bonne.|Il cibo è molto buono.|A comida está muito gostosa.|Das Essen ist sehr lecker.`,
    tips: ['Spanish nouns have gender: «el pan», «la leche». Use «un» or «una» to match.', '«A» va antes de consonante y «an» antes de vocal: «a banana», «an apple».', 'El francés usa partitivos para cantidades sin contar: «du pain», «de l’eau», «de la viande».', 'Los artículos cambian según el inicio de la palabra: «il pane», «lo zucchero», «l’acqua».', '«Frango» es el pollo que se come. «Gostoso» se usa para lo sabroso.', 'Hay tres géneros: «der», «die», «das». Tras «ich esse», «ein Apfel» cambia a «einen Apfel».'],
  },
  {
    id: 'familia', title: ['Familia', 'Family'], icon: '👨‍👩‍👧',
    words: `
madre|mother/mom|mère|madre|mãe|Mutter|👩
padre|father/dad|père|padre|pai|Vater|👨
hermano|brother|frère|fratello|irmão|Bruder|👦
hermana|sister|sœur|sorella|irmã|Schwester|👧
hijo|son|fils|figlio|filho|Sohn|🧒
hija|daughter|fille|figlia|filha|Tochter|👧
abuelo|grandfather/grandpa|grand-père|nonno|avô|Großvater/Opa|👴
abuela|grandmother/grandma|grand-mère|nonna|avó|Großmutter/Oma|👵
perro|dog|chien|cane|cachorro/cão|Hund|🐶
gato|cat|chat|gatto|gato|Katze|🐱`,
    phrases: `
Mi madre es maestra.|My mother is a teacher.|Ma mère est professeure.|Mia madre è un'insegnante.|Minha mãe é professora.|Meine Mutter ist Lehrerin.
Tengo dos hermanos.|I have two brothers.|J'ai deux frères.|Ho due fratelli.|Eu tenho dois irmãos.|Ich habe zwei Brüder.
Su hija es pequeña.|His daughter is little./Her daughter is little.|Sa fille est petite.|Sua figlia è piccola.|A filha dele é pequena./Sua filha é pequena.|Seine Tochter ist klein.
El perro es grande.|The dog is big.|Le chien est grand.|Il cane è grande.|O cachorro é grande.|Der Hund ist groß.
¿Dónde está tu padre?|Where is your father?/Where is your dad?|Où est ton père ?|Dov'è tuo padre?|Onde está o seu pai?|Wo ist dein Vater?
Mis abuelos viven aquí.|My grandparents live here.|Mes grands-parents habitent ici.|I miei nonni vivono qui.|Meus avós moram aqui.|Meine Großeltern wohnen hier.`,
    tips: ['«Mi/mis», «tu/tus», «su/sus» agree in number with what is owned, not with the owner.', 'El posesivo depende del dueño: «his» (de él), «her» (de ella). El plural suele llevar «s».', 'El posesivo concuerda con lo poseído: «mon père», «ma mère», «mes parents».', 'Con familiares en singular no se usa artículo: «mia madre», pero «i miei nonni».', 'El posesivo suele llevar artículo en Brasil: «a minha mãe», «o seu pai».', '«Mein/meine» cambia según el género y el caso: «mein Vater», «meine Mutter».'],
  },
  {
    id: 'ciudad', title: ['En la ciudad', 'Around town'], icon: '🏙️',
    words: `
casa|house/home|maison|casa|casa|Haus|🏠
escuela|school|école|scuola|escola|Schule|🏫
calle|street|rue|strada/via|rua|Straße|🛣️
tienda|store/shop|magasin|negozio|loja|Geschäft/Laden|🏬
hospital|hospital|hôpital|ospedale|hospital|Krankenhaus|🏥
parque|park|parc|parco|parque|Park|🌳
baño|bathroom|toilettes|bagno|banheiro|Toilette|🚻
coche|car|voiture|macchina|carro|Auto|🚗
autobús|bus|bus|autobus|ônibus|Bus|🚌
banco|bank|banque|banca|banco|Bank|🏦`,
    phrases: `
¿Dónde está el baño?|Where is the bathroom?|Où sont les toilettes ?|Dov'è il bagno?|Onde fica o banheiro?|Wo ist die Toilette?
La escuela está cerca.|The school is near./The school is close.|L'école est près d'ici.|La scuola è vicina.|A escola fica perto.|Die Schule ist in der Nähe.
El parque es bonito.|The park is pretty./The park is beautiful.|Le parc est joli.|Il parco è bello.|O parque é bonito.|Der Park ist schön.
Yo voy a la tienda.|I go to the store./I am going to the store.|Je vais au magasin.|Vado al negozio./Io vado al negozio.|Eu vou à loja.|Ich gehe zum Geschäft.
El banco está a la derecha.|The bank is on the right.|La banque est à droite.|La banca è a destra.|O banco fica à direita.|Die Bank ist rechts.
El hospital está a la izquierda.|The hospital is on the left.|L'hôpital est à gauche.|L'ospedale è a sinistra.|O hospital fica à esquerda.|Das Krankenhaus ist links.`,
    tips: ['«Estar» tells where something is. «Ir a» takes «al» before masculine nouns: «voy al parque».', '«Where is…?» pide un lugar. «On the right» y «on the left» indican el lado.', '«À» se une al artículo: «à + le = au». «Toilettes» se usa en plural.', '«A» se une al artículo: «al», «alla». «Dov’è» es «dove è».', 'Para ubicar lugares se usa mucho «ficar»: «Onde fica…?».', '«Zum» es «zu + dem». «Rechts» y «links» indican derecha e izquierda.'],
  },
  {
    id: 'rutina', title: ['Tu día', 'Your day'], icon: '⏰',
    words: `
hoy|today|aujourd'hui|oggi|hoje|heute|📅
mañana|tomorrow|demain|domani|amanhã|morgen|🔜
ayer|yesterday|hier|ieri|ontem|gestern|🔙
trabajo|work/job|travail|lavoro|trabalho|Arbeit|💼
libro|book|livre|libro|livro|Buch|📖
cama|bed|lit|letto|cama|Bett|🛏️
noche|night|nuit|notte|noite|Nacht|🌃
día|day|jour|giorno|dia|Tag|☀️
semana|week|semaine|settimana|semana|Woche|🗓️
tiempo|time|temps|tempo|tempo|Zeit|⏳`,
    phrases: `
Hoy trabajo mucho.|Today I work a lot./I work a lot today.|Aujourd'hui je travaille beaucoup.|Oggi lavoro molto.|Hoje eu trabalho muito.|Heute arbeite ich viel.
Yo leo un libro.|I read a book./I am reading a book.|Je lis un livre.|Leggo un libro./Io leggo un libro.|Eu leio um livro.|Ich lese ein Buch.
Duermo ocho horas.|I sleep eight hours.|Je dors huit heures.|Dormo otto ore.|Eu durmo oito horas.|Ich schlafe acht Stunden.
¿Qué hora es?|What time is it?|Quelle heure est-il ?|Che ore sono?/Che ora è?|Que horas são?|Wie spät ist es?
Mañana no tengo clase.|Tomorrow I do not have class./I don't have class tomorrow.|Demain je n'ai pas cours.|Domani non ho lezione.|Amanhã não tenho aula.|Morgen habe ich keinen Unterricht.
Corro por la mañana.|I run in the morning.|Je cours le matin.|Corro la mattina./Corro di mattina.|Eu corro de manhã.|Ich laufe am Morgen.`,
    tips: ['«Mañana» means both tomorrow and morning: «por la mañana» is in the morning.', 'La negación usa «do not» (don’t): «I do not have class».', 'La negación rodea al verbo: «je n’ai pas». Al hablar muchas veces se oye sólo «pas».', 'Para negar basta «non» antes del verbo. Las horas van en plural: «che ore sono».', '«Não» va antes del verbo. «De manhã» es por la mañana.', 'Si la frase empieza con otra cosa, el verbo sigue segundo: «Heute arbeite ich».'],
  },
  {
    id: 'compras', title: ['Compras', 'Shopping'], icon: '🛍️',
    words: `
dinero|money|argent|soldi/denaro|dinheiro|Geld|💵
precio|price|prix|prezzo|preço|Preis|🏷️
camisa|shirt|chemise|camicia|camisa|Hemd|👔
zapatos|shoes|chaussures|scarpe|sapatos|Schuhe|👞
rojo|red|rouge|rosso|vermelho|rot|🔴
azul|blue|bleu|blu|azul|blau|🔵
verde|green|vert|verde|verde|grün|🟢
grande|big|grand|grande|grande|groß|🐘
pequeño|small/little|petit|piccolo|pequeno|klein|🐜
barato|cheap|bon marché|economico|barato|billig/günstig|🪙`,
    phrases: `
¿Cuánto cuesta?|How much is it?/How much does it cost?|Combien ça coûte ?|Quanto costa?|Quanto custa?|Wie viel kostet das?
Es muy caro.|It is very expensive./It's very expensive.|C'est très cher.|È molto caro.|É muito caro.|Das ist sehr teuer.
Quiero la camisa azul.|I want the blue shirt.|Je veux la chemise bleue.|Voglio la camicia blu.|Eu quero a camisa azul.|Ich möchte das blaue Hemd.
Los zapatos son negros.|The shoes are black.|Les chaussures sont noires.|Le scarpe sono nere.|Os sapatos são pretos.|Die Schuhe sind schwarz.
No tengo dinero.|I do not have money./I don't have money.|Je n'ai pas d'argent.|Non ho soldi.|Não tenho dinheiro.|Ich habe kein Geld.
¿Puedo pagar con tarjeta?|Can I pay by card?/Can I pay with a card?|Je peux payer par carte ?|Posso pagare con la carta?|Posso pagar com cartão?|Kann ich mit Karte bezahlen?`,
    tips: ['Adjectives usually go after the noun and agree: «camisas rojas».', 'El adjetivo va antes del sustantivo y no cambia en plural: «red shoes».', 'La mayoría de los colores van después y concuerdan: «la chemise bleue».', '«Blu» no cambia; «nero», «nera», «neri», «nere» sí concuerdan.', '«Preto» es negro. «Posso» pide permiso o posibilidad.', 'El adjetivo antes del sustantivo cambia de terminación: «das blaue Hemd».'],
  },
  {
    id: 'viajes', title: ['Viajes', 'Travel'], icon: '✈️',
    words: `
avión|plane/airplane|avion|aereo|avião|Flugzeug|✈️
aeropuerto|airport|aéroport|aeroporto|aeroporto|Flughafen|🛫
boleto|ticket|billet|biglietto|passagem/bilhete|Ticket/Fahrkarte|🎫
maleta|suitcase|valise|valigia|mala|Koffer|🧳
hotel|hotel|hôtel|albergo/hotel|hotel|Hotel|🏨
playa|beach|plage|spiaggia|praia|Strand|🏖️
mapa|map|carte/plan|mappa|mapa|Karte/Stadtplan|🗺️
llave|key|clé|chiave|chave|Schlüssel|🔑
pasaporte|passport|passeport|passaporto|passaporte|Reisepass/Pass|🛂
ayuda|help|aide|aiuto|ajuda|Hilfe|🆘`,
    phrases: `
Necesito ayuda, por favor.|I need help, please.|J'ai besoin d'aide, s'il vous plaît.|Ho bisogno di aiuto, per favore.|Preciso de ajuda, por favor.|Ich brauche Hilfe, bitte.
Tengo una reservación.|I have a reservation./I have a booking.|J'ai une réservation.|Ho una prenotazione.|Tenho uma reserva.|Ich habe eine Reservierung.
El avión sale a las tres.|The plane leaves at three.|L'avion part à trois heures.|L'aereo parte alle tre.|O avião sai às três.|Das Flugzeug fliegt um drei Uhr ab.
¿Habla usted inglés?|Do you speak English?|Parlez-vous anglais ?|Parla inglese?|Você fala inglês?|Sprechen Sie Englisch?
Mi maleta no está aquí.|My suitcase is not here./My suitcase isn't here.|Ma valise n'est pas ici.|La mia valigia non è qui.|Minha mala não está aqui.|Mein Koffer ist nicht hier.
Vamos a la playa mañana.|We are going to the beach tomorrow./Let's go to the beach tomorrow.|Nous allons à la plage demain.|Domani andiamo in spiaggia.|Vamos à praia amanhã.|Wir gehen morgen zum Strand.`,
    tips: ['«A las tres» tells the time of an event. «Usted» is the formal «you».', 'Para horas se usa «at»: «at three». «Do you speak…?» sirve para preguntar.', '«Avoir besoin de» es necesitar. «Parlez-vous» es la forma cortés.', '«Ho bisogno di» es necesito. Con usted se usa la tercera persona: «Parla inglese?».', '«Preciso de» es necesito. «Às três» indica la hora.', 'En verbos separables la partícula va al final: «Das Flugzeug fliegt … ab».'],
  },
];
