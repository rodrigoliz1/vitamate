/**
 * De A1 a C2. Mismo formato que content.ts: es | en | fr | it | pt | de | dibujo.
 * Redactado sin revisión de hablantes nativos: beta.
 */
import type { LingoSource } from './content.js';
import type { LingoLevel } from './course.js';

export const LINGO_ADVANCED: Array<LingoSource & { level: LingoLevel }> = [
  {
    level: 'A1', id: 'casa', title: ['En casa', 'At home'], icon: '🏠',
    words: `
casa|house/home|maison|casa|casa|Haus|🏠
cuarto|room|chambre|camera|quarto|Zimmer|🚪
cama|bed|lit|letto|cama|Bett|🛏️
mesa|table|table|tavolo|mesa|Tisch|🪑
silla|chair|chaise|sedia|cadeira|Stuhl|💺
cocina|kitchen|cuisine|cucina|cozinha|Küche|🍳
baño|bathroom|salle de bain|bagno|banheiro|Bad|🛁
ventana|window|fenêtre|finestra|janela|Fenster|🪟
puerta|door|porte|porta|porta|Tür|🚪
llave|key|clé|chiave|chave|Schlüssel|🔑`,
    phrases: `
Mi casa es pequeña.|My house is small.|Ma maison est petite.|La mia casa è piccola.|Minha casa é pequena.|Mein Haus ist klein.
¿Dónde está el baño?|Where is the bathroom?|Où est la salle de bain ?|Dov'è il bagno?|Onde fica o banheiro?|Wo ist das Bad?
La llave está en la mesa.|The key is on the table.|La clé est sur la table.|La chiave è sul tavolo.|A chave está na mesa.|Der Schlüssel liegt auf dem Tisch.
Abre la ventana, por favor.|Open the window, please.|Ouvre la fenêtre, s'il te plaît.|Apri la finestra, per favore.|Abra a janela, por favor.|Öffne bitte das Fenster.
Estoy en la cocina.|I am in the kitchen./I'm in the kitchen.|Je suis dans la cuisine.|Sono in cucina.|Estou na cozinha.|Ich bin in der Küche.
Mi cuarto tiene una cama grande.|My room has a big bed.|Ma chambre a un grand lit.|La mia camera ha un letto grande.|Meu quarto tem uma cama grande.|Mein Zimmer hat ein großes Bett.`,
    tips: ['«Estar» says where something is; «ser» says what it is.', 'En inglés el adjetivo va antes: «a big bed».', '«Sur» es encima y «dans» es dentro.', 'Las preposiciones se unen al artículo: «su + il = sul».', '«Em + a» forma «na»: «na mesa».', 'En «auf dem Tisch», el lugar fijo usa dativo.'],
  },
  {
    level: 'A1', id: 'numeros', title: ['Números y hora', 'Numbers and time'], icon: '🔢',
    words: `
uno|one|un|uno|um|eins|1️⃣
dos|two|deux|due|dois|zwei|2️⃣
tres|three|trois|tre|três|drei|3️⃣
cinco|five|cinq|cinque|cinco|fünf|5️⃣
diez|ten|dix|dieci|dez|zehn|🔟
hora|hour|heure|ora|hora|Stunde|⏰
día|day|jour|giorno|dia|Tag|📅
semana|week|semaine|settimana|semana|Woche|🗓️
mes|month|mois|mese|mês|Monat|📆
año|year|année|anno|ano|Jahr|🎆`,
    phrases: `
¿Qué hora es?|What time is it?|Quelle heure est-il ?|Che ore sono?|Que horas são?|Wie spät ist es?
Son las tres.|It is three o'clock./It's three o'clock.|Il est trois heures.|Sono le tre.|São três horas.|Es ist drei Uhr.
Hoy es lunes.|Today is Monday.|Aujourd'hui, c'est lundi.|Oggi è lunedì.|Hoje é segunda-feira.|Heute ist Montag.
Tengo dos hermanos.|I have two brothers.|J'ai deux frères.|Ho due fratelli.|Tenho dois irmãos.|Ich habe zwei Brüder.
Nos vemos la próxima semana.|See you next week.|À la semaine prochaine.|Ci vediamo la prossima settimana.|Até a semana que vem.|Bis nächste Woche.
La clase empieza a las diez.|The class starts at ten.|Le cours commence à dix heures.|La lezione comincia alle dieci.|A aula começa às dez.|Der Unterricht beginnt um zehn.`,
    tips: ['Spanish uses «son las» for every hour except «es la una».', 'Para la hora se usa «it is»: «it is three o\'clock».', 'La hora siempre lleva «heures»: «trois heures».', '«Sono le tre», pero «è l\'una».', 'Los días llevan «-feira» de lunes a viernes.', '«Um zehn» es «a las diez».'],
  },
  {
    level: 'A1', id: 'clima', title: ['El tiempo', 'Weather'], icon: '🌤️',
    words: `
sol|sun|soleil|sole|sol|Sonne|☀️
lluvia|rain|pluie|pioggia|chuva|Regen|🌧️
nieve|snow|neige|neve|neve|Schnee|❄️
viento|wind|vent|vento|vento|Wind|💨
nube|cloud|nuage|nuvola|nuvem|Wolke|☁️
calor|heat|chaleur|caldo|calor|Hitze|🥵
frío|cold|froid|freddo|frio|Kälte|🥶
verano|summer|été|estate|verão|Sommer|🏖️
invierno|winter|hiver|inverno|inverno|Winter|⛄
paraguas|umbrella|parapluie|ombrello|guarda-chuva|Regenschirm|☂️`,
    phrases: `
Hoy hace calor.|It is hot today./It's hot today.|Il fait chaud aujourd'hui.|Oggi fa caldo.|Hoje está quente./Hoje está calor.|Heute ist es heiß.
Está lloviendo mucho.|It is raining a lot./It's raining a lot.|Il pleut beaucoup.|Sta piovendo molto.|Está chovendo muito.|Es regnet sehr stark.
En invierno hace frío.|In winter it is cold.|En hiver, il fait froid.|In inverno fa freddo.|No inverno faz frio.|Im Winter ist es kalt.
Necesito un paraguas.|I need an umbrella.|J'ai besoin d'un parapluie.|Ho bisogno di un ombrello.|Preciso de um guarda-chuva.|Ich brauche einen Regenschirm.
Me gusta el verano.|I like summer.|J'aime l'été.|Mi piace l'estate.|Eu gosto do verão.|Ich mag den Sommer.
Mañana va a nevar.|It is going to snow tomorrow./It's going to snow tomorrow.|Demain, il va neiger.|Domani nevicherà.|Amanhã vai nevar.|Morgen wird es schneien.`,
    tips: ['Weather uses «hacer»: «hace calor», «hace frío».', 'El clima usa «it»: «it is raining».', '«Il fait» sirve para casi todo el clima.', '«Fa caldo», «fa freddo»: con «fare».', '«Estar chovendo» es lo que pasa ahora.', 'El clima usa «es»: «es regnet».'],
  },
  {
    level: 'A1', id: 'ropa', title: ['Ropa y colores', 'Clothes and colors'], icon: '👕',
    words: `
camisa|shirt|chemise|camicia|camisa|Hemd|👔
pantalón|trousers/pants|pantalon|pantaloni|calça|Hose|👖
zapatos|shoes|chaussures|scarpe|sapatos|Schuhe|👞
vestido|dress|robe|vestito|vestido|Kleid|👗
chaqueta|jacket|veste|giacca|jaqueta|Jacke|🧥
rojo|red|rouge|rosso|vermelho|rot|🔴
azul|blue|bleu|blu|azul|blau|🔵
verde|green|vert|verde|verde|grün|🟢
negro|black|noir|nero|preto|schwarz|⚫
blanco|white|blanc|bianco|branco|weiß|⚪`,
    phrases: `
Busco una camisa azul.|I am looking for a blue shirt./I'm looking for a blue shirt.|Je cherche une chemise bleue.|Cerco una camicia blu.|Procuro uma camisa azul.|Ich suche ein blaues Hemd.
¿Puedo probármelo?|Can I try it on?|Je peux l'essayer ?|Posso provarlo?|Posso experimentar?|Kann ich es anprobieren?
Los zapatos son negros.|The shoes are black.|Les chaussures sont noires.|Le scarpe sono nere.|Os sapatos são pretos.|Die Schuhe sind schwarz.
Me queda muy grande.|It is too big for me./It's too big for me.|C'est trop grand pour moi.|Mi sta troppo grande.|Fica muito grande em mim.|Es ist mir zu groß.
Llevo un vestido rojo.|I am wearing a red dress./I'm wearing a red dress.|Je porte une robe rouge.|Indosso un vestito rosso.|Estou usando um vestido vermelho.|Ich trage ein rotes Kleid.
Prefiero la chaqueta verde.|I prefer the green jacket.|Je préfère la veste verte.|Preferisco la giacca verde.|Prefiro a jaqueta verde.|Ich bevorzuge die grüne Jacke.`,
    tips: ['Colors agree with the noun: «zapatos negros».', 'Los colores no cambian: «red shoes».', 'El color va después y concuerda: «robe verte».', '«Blu» no cambia; «rosso» sí.', '«Calça» es singular en portugués.', 'El adjetivo cambia de terminación según el género.'],
  },
  {
    level: 'A2', id: 'ayer', title: ['Lo que hice', 'What I did'], icon: '⏪',
    words: `
ayer|yesterday|hier|ieri|ontem|gestern|⏪
anoche|last night|hier soir|ieri sera|ontem à noite|gestern Abend|🌃
antes|before|avant|prima|antes|vorher|⬅️
después|after/later|après|dopo|depois|nachher|➡️
primero|first|d'abord|prima di tutto|primeiro|zuerst|🥇
luego|then|ensuite|poi|em seguida|dann|🔁
pelicula|movie/film|film|film|filme|Film|🎬
fiesta|party|fête|festa|festa|Party|🎉
viaje|trip|voyage|viaggio|viagem|Reise|🧳
fin de semana|weekend|week-end|fine settimana|fim de semana|Wochenende|🛋️`,
    phrases: `
Ayer fui al cine.|Yesterday I went to the cinema./I went to the movies yesterday.|Hier, je suis allé au cinéma.|Ieri sono andato al cinema.|Ontem fui ao cinema.|Gestern bin ich ins Kino gegangen.
¿Qué hiciste el fin de semana?|What did you do on the weekend?|Qu'est-ce que tu as fait ce week-end ?|Che cosa hai fatto nel fine settimana?|O que você fez no fim de semana?|Was hast du am Wochenende gemacht?
Comimos en un restaurante.|We ate at a restaurant.|Nous avons mangé au restaurant.|Abbiamo mangiato al ristorante.|Nós comemos num restaurante.|Wir haben in einem Restaurant gegessen.
No pude dormir anoche.|I could not sleep last night./I couldn't sleep last night.|Je n'ai pas pu dormir hier soir.|Non ho potuto dormire ieri sera.|Não consegui dormir ontem à noite.|Ich konnte gestern Abend nicht schlafen.
Primero trabajé y luego descansé.|First I worked and then I rested.|D'abord, j'ai travaillé et ensuite je me suis reposé.|Prima ho lavorato e poi mi sono riposato.|Primeiro trabalhei e depois descansei.|Zuerst habe ich gearbeitet und dann habe ich mich ausgeruht.
La fiesta estuvo muy divertida.|The party was a lot of fun.|La fête était très amusante.|La festa è stata molto divertente.|A festa foi muito divertida.|Die Party hat viel Spaß gemacht.`,
    tips: ['The preterite («fui», «comí») tells finished events.', 'El pasado simple cuenta hechos terminados: «I went», «we ate».', 'El «passé composé» usa «avoir» o «être» + participio.', 'El «passato prossimo» usa «essere» con verbos de movimiento.', 'El «pretérito perfeito» es el pasado de cada día: «fui», «fez».', 'El «Perfekt» usa «haben» o «sein» y el participio va al final.'],
  },
  {
    level: 'A2', id: 'planes', title: ['Planes', 'Plans'], icon: '🗓️',
    words: `
mañana|tomorrow|demain|domani|amanhã|morgen|🌅
pronto|soon|bientôt|presto|em breve|bald|⏳
vacaciones|holidays/vacation|vacances|vacanze|férias|Urlaub|🏝️
reunión|meeting|réunion|riunione|reunião|Treffen|👥
boleto|ticket|billet|biglietto|passagem/bilhete|Ticket|🎫
playa|beach|plage|spiaggia|praia|Strand|🏖️
montaña|mountain|montagne|montagna|montanha|Berg|⛰️
idea|idea|idée|idea|ideia|Idee|💡
invitación|invitation|invitation|invito|convite|Einladung|💌
quizás|maybe/perhaps|peut-être|forse|talvez|vielleicht|🤔`,
    phrases: `
Voy a viajar en julio.|I am going to travel in July./I'm going to travel in July.|Je vais voyager en juillet.|Viaggerò a luglio.|Vou viajar em julho.|Ich werde im Juli verreisen.
¿Quieres venir con nosotros?|Do you want to come with us?|Tu veux venir avec nous ?|Vuoi venire con noi?|Você quer vir com a gente?|Möchtest du mit uns kommen?
Creo que iré a la playa.|I think I will go to the beach./I think I'll go to the beach.|Je crois que j'irai à la plage.|Penso che andrò in spiaggia.|Acho que vou à praia.|Ich glaube, ich gehe an den Strand.
Todavía no lo sé.|I do not know yet./I don't know yet.|Je ne sais pas encore.|Non lo so ancora.|Ainda não sei.|Ich weiß es noch nicht.
Tengo una reunión mañana temprano.|I have a meeting early tomorrow.|J'ai une réunion tôt demain.|Ho una riunione domani presto.|Tenho uma reunião amanhã cedo.|Ich habe morgen früh ein Treffen.
Gracias por la invitación.|Thanks for the invitation./Thank you for the invitation.|Merci pour l'invitation.|Grazie per l'invito.|Obrigado pelo convite.|Danke für die Einladung.`,
    tips: ['«Voy a» + infinitive is the everyday future.', '«Going to» es para planes; «will» para decisiones del momento.', 'El futuro cercano es «aller» + infinitivo.', 'El futuro simple es muy común: «andrò», «viaggerò».', '«Vou» + infinitivo es el futuro hablado.', 'El presente con una fecha sirve de futuro.'],
  },
  {
    level: 'A2', id: 'salud', title: ['En el médico', 'At the doctor'], icon: '🩺',
    words: `
cabeza|head|tête|testa|cabeça|Kopf|🗣️
estómago|stomach|estomac|stomaco|estômago|Magen|🤰
garganta|throat|gorge|gola|garganta|Hals|🧣
fiebre|fever|fièvre|febbre|febre|Fieber|🤒
dolor|pain|douleur|dolore|dor|Schmerz|🤕
medicina|medicine|médicament|medicina|remédio|Medikament|💊
cita|appointment|rendez-vous|appuntamento|consulta|Termin|📋
farmacia|pharmacy|pharmacie|farmacia|farmácia|Apotheke|🏥
alergia|allergy|allergie|allergia|alergia|Allergie|🤧
receta|prescription|ordonnance|ricetta|receita|Rezept|📝`,
    phrases: `
Me duele la cabeza.|I have a headache./My head hurts.|J'ai mal à la tête.|Mi fa male la testa./Ho mal di testa.|Estou com dor de cabeça.|Ich habe Kopfschmerzen.
Tengo fiebre desde ayer.|I have had a fever since yesterday./I've had a fever since yesterday.|J'ai de la fièvre depuis hier.|Ho la febbre da ieri.|Estou com febre desde ontem.|Ich habe seit gestern Fieber.
Necesito una cita con el médico.|I need a doctor's appointment./I need an appointment with the doctor.|J'ai besoin d'un rendez-vous chez le médecin.|Ho bisogno di un appuntamento dal medico.|Preciso marcar uma consulta médica.|Ich brauche einen Arzttermin.
Soy alérgico a la penicilina.|I am allergic to penicillin./I'm allergic to penicillin.|Je suis allergique à la pénicilline.|Sono allergico alla penicillina.|Sou alérgico a penicilina.|Ich bin gegen Penizillin allergisch.
Tome este medicamento cada ocho horas.|Take this medicine every eight hours.|Prenez ce médicament toutes les huit heures.|Prenda questa medicina ogni otto ore.|Tome este remédio a cada oito horas.|Nehmen Sie dieses Medikament alle acht Stunden.
Llame a una ambulancia.|Call an ambulance.|Appelez une ambulance.|Chiami un'ambulanza.|Chame uma ambulância.|Rufen Sie einen Krankenwagen.`,
    tips: ['«Me duele» + body part; plural: «me duelen los pies».', 'Con «since» se usa «have had»: el dolor sigue.', '«Avoir mal à» + parte del cuerpo.', '«Depuis/da» + tiempo presente para lo que sigue.', '«Estar com» expresa síntomas.', '«-schmerzen» se pega a la parte del cuerpo.'],
  },
  {
    level: 'A2', id: 'trabajo', title: ['El trabajo', 'Work'], icon: '💼',
    words: `
oficina|office|bureau|ufficio|escritório|Büro|🏢
jefe|boss|chef|capo|chefe|Chef|🧑‍💼
colega|colleague|collègue|collega|colega|Kollege|🤝
sueldo|salary|salaire|stipendio|salário|Gehalt|💰
correo|email|courriel/e-mail|email|e-mail|E-Mail|📧
computadora|computer|ordinateur|computer|computador|Computer|💻
horario|schedule|horaire|orario|horário|Zeitplan|🕘
empresa|company|entreprise|azienda|empresa|Firma|🏭
contrato|contract|contrat|contratto|contrato|Vertrag|📄
entrevista|interview|entretien|colloquio|entrevista|Vorstellungsgespräch|🎙️`,
    phrases: `
Trabajo en una empresa pequeña.|I work at a small company.|Je travaille dans une petite entreprise.|Lavoro in una piccola azienda.|Trabalho numa empresa pequena.|Ich arbeite in einer kleinen Firma.
¿A qué te dedicas?|What do you do for a living?/What do you do?|Qu'est-ce que tu fais dans la vie ?|Che lavoro fai?|Com o que você trabalha?|Was machst du beruflich?
Tengo una entrevista el viernes.|I have an interview on Friday.|J'ai un entretien vendredi.|Ho un colloquio venerdì.|Tenho uma entrevista na sexta.|Ich habe am Freitag ein Vorstellungsgespräch.
Te envío el correo esta tarde.|I will send you the email this afternoon./I'll send you the email this afternoon.|Je t'envoie le mail cet après-midi.|Ti mando l'email questo pomeriggio.|Te mando o e-mail hoje à tarde.|Ich schicke dir die E-Mail heute Nachmittag.
Mi jefe está en una junta.|My boss is in a meeting.|Mon chef est en réunion.|Il mio capo è in riunione.|Meu chefe está em uma reunião.|Mein Chef ist in einer Besprechung.
¿Puedes ayudarme con este informe?|Can you help me with this report?|Peux-tu m'aider avec ce rapport ?|Puoi aiutarmi con questo rapporto?|Você pode me ajudar com este relatório?|Kannst du mir bei diesem Bericht helfen?`,
    tips: ['«¿A qué te dedicas?» asks about someone\'s job.', '«Actually» no es «actualmente»: significa «en realidad».', '«Entretien» es entrevista de trabajo.', '«Azienda» es empresa; «colloquio», entrevista.', '«Escritório» es oficina; «trabalho», trabajo.', '«Helfen» pide dativo: «mir».'],
  },
  {
    level: 'A2', id: 'restaurante', title: ['Restaurante', 'Restaurant'], icon: '🍽️',
    words: `
menú|menu|carte|menù|cardápio|Speisekarte|📖
cuenta|bill/check|addition|conto|conta|Rechnung|🧾
mesero|waiter|serveur|cameriere|garçom|Kellner|🧑‍🍳
postre|dessert|dessert|dolce|sobremesa|Nachtisch|🍰
sopa|soup|soupe|zuppa|sopa|Suppe|🍲
ensalada|salad|salade|insalata|salada|Salat|🥗
propina|tip|pourboire|mancia|gorjeta|Trinkgeld|🪙
cuchara|spoon|cuillère|cucchiaio|colher|Löffel|🥄
vino|wine|vin|vino|vinho|Wein|🍷
delicioso|delicious|délicieux|delizioso|delicioso|lecker|😋`,
    phrases: `
Una mesa para dos, por favor.|A table for two, please.|Une table pour deux, s'il vous plaît.|Un tavolo per due, per favore.|Uma mesa para dois, por favor.|Einen Tisch für zwei, bitte.
¿Qué me recomienda?|What do you recommend?|Qu'est-ce que vous me conseillez ?|Cosa mi consiglia?|O que você recomenda?|Was empfehlen Sie mir?
Quisiera una sopa sin carne.|I would like a soup without meat./I'd like a soup without meat.|Je voudrais une soupe sans viande.|Vorrei una zuppa senza carne.|Eu queria uma sopa sem carne.|Ich hätte gern eine Suppe ohne Fleisch.
La cuenta, por favor.|The bill, please./The check, please.|L'addition, s'il vous plaît.|Il conto, per favore.|A conta, por favor.|Die Rechnung, bitte.
Todo estuvo delicioso.|Everything was delicious.|Tout était délicieux.|Era tutto delizioso.|Estava tudo delicioso.|Alles war sehr lecker.
¿Aceptan tarjeta?|Do you accept cards?/Do you take cards?|Vous acceptez la carte ?|Accettate la carta?|Vocês aceitam cartão?|Nehmen Sie Karten?`,
    tips: ['«Quisiera» is a polite way to order.', '«I would like» es la forma cortés de pedir.', '«Je voudrais» suena mucho mejor que «je veux».', '«Vorrei» es el condicional cortés.', '«Eu queria» se usa para pedir con cortesía.', '«Ich hätte gern» es la forma natural de pedir.'],
  },
  {
    level: 'A2', id: 'direcciones', title: ['Cómo llegar', 'Directions'], icon: '🧭',
    words: `
izquierda|left|gauche|sinistra|esquerda|links|⬅️
derecha|right|droite|destra|direita|rechts|➡️
recto|straight ahead|tout droit|dritto|em frente|geradeaus|⬆️
esquina|corner|coin|angolo|esquina|Ecke|📐
puente|bridge|pont|ponte|ponte|Brücke|🌉
parada|stop|arrêt|fermata|ponto|Haltestelle|🚏
mapa|map|carte/plan|mappa|mapa|Karte|🗺️
cerca|near/nearby|près|vicino|perto|nah|📍
lejos|far|loin|lontano|longe|weit|🔭
semáforo|traffic light|feu|semaforo|semáforo|Ampel|🚦`,
    phrases: `
¿Cómo llego a la estación?|How do I get to the station?|Comment aller à la gare ?|Come arrivo alla stazione?|Como chego à estação?|Wie komme ich zum Bahnhof?
Siga recto dos calles.|Go straight ahead for two blocks./Go straight for two blocks.|Continuez tout droit pendant deux rues.|Vada dritto per due strade.|Siga em frente por duas ruas.|Gehen Sie zwei Straßen geradeaus.
Gire a la izquierda en el semáforo.|Turn left at the traffic light.|Tournez à gauche au feu.|Giri a sinistra al semaforo.|Vire à esquerda no semáforo.|Biegen Sie an der Ampel links ab.
Está a cinco minutos a pie.|It is five minutes on foot./It's a five minute walk.|C'est à cinq minutes à pied.|È a cinque minuti a piedi.|Fica a cinco minutos a pé.|Es sind fünf Minuten zu Fuß.
Creo que estoy perdido.|I think I am lost./I think I'm lost.|Je crois que je suis perdu.|Credo di essermi perso.|Acho que estou perdido.|Ich glaube, ich habe mich verlaufen.
¿Este autobús va al centro?|Does this bus go downtown?/Does this bus go to the center?|Ce bus va au centre-ville ?|Questo autobus va in centro?|Este ônibus vai para o centro?|Fährt dieser Bus ins Zentrum?`,
    tips: ['Directions use the formal imperative: «siga», «gire».', 'Las órdenes usan el verbo sin sujeto: «turn left».', 'El imperativo formal termina en «-ez».', 'El imperativo de «Lei»: «vada», «giri».', '«Fica» indica dónde está algo.', 'El verbo «abbiegen» se separa: «biegen ... ab».'],
  },
  {
    level: 'A2', id: 'emociones', title: ['Cómo me siento', 'Feelings'], icon: '💗',
    words: `
feliz|happy|heureux|felice|feliz|glücklich|😊
triste|sad|triste|triste|triste|traurig|😢
cansado|tired|fatigué|stanco|cansado|müde|🥱
enojado|angry|fâché|arrabbiato|bravo/zangado|wütend|😠
nervioso|nervous|nerveux|nervoso|nervoso|nervös|😬
tranquilo|calm|calme|tranquillo|tranquilo|ruhig|😌
sorprendido|surprised|surpris|sorpreso|surpreso|überrascht|😲
orgulloso|proud|fier|orgoglioso|orgulhoso|stolz|🦁
miedo|fear|peur|paura|medo|Angst|😨
cariño|affection|affection|affetto|carinho|Zuneigung|🥰`,
    phrases: `
Hoy me siento muy feliz.|Today I feel very happy./I feel very happy today.|Aujourd'hui, je me sens très heureux.|Oggi mi sento molto felice.|Hoje me sinto muito feliz.|Heute fühle ich mich sehr glücklich.
Estoy preocupado por mi examen.|I am worried about my exam./I'm worried about my exam.|Je suis inquiet pour mon examen.|Sono preoccupato per il mio esame.|Estou preocupado com a minha prova.|Ich mache mir Sorgen wegen meiner Prüfung.
No tengas miedo.|Do not be afraid./Don't be afraid.|N'aie pas peur.|Non avere paura.|Não tenha medo.|Hab keine Angst.
Te extraño mucho.|I miss you a lot./I miss you so much.|Tu me manques beaucoup.|Mi manchi molto.|Sinto muito a sua falta.|Ich vermisse dich sehr.
Estoy orgulloso de ti.|I am proud of you./I'm proud of you.|Je suis fier de toi.|Sono orgoglioso di te.|Estou orgulhoso de você.|Ich bin stolz auf dich.
¿Qué te pasa?|What is wrong?/What's wrong?|Qu'est-ce qui ne va pas ?|Che cos'hai?|O que você tem?|Was ist los mit dir?`,
    tips: ['Use «estar» for moods: «estoy cansado».', '«I feel» + adjetivo, sin «myself».', '«Tu me manques» es «te extraño»: se invierte.', '«Mi manchi»: el sujeto es la persona extrañada.', '«Saudade» es la palabra para la nostalgia.', '«Sich fühlen» es reflexivo.'],
  },
  {
    level: 'A2', id: 'deporte', title: ['Deporte y ocio', 'Sports and hobbies'], icon: '⚽',
    words: `
fútbol|football/soccer|football|calcio|futebol|Fußball|⚽
nadar|to swim|nager|nuotare|nadar|schwimmen|🏊
correr|to run|courir|correre|correr|laufen|🏃
bailar|to dance|danser|ballare|dançar|tanzen|💃
cantar|to sing|chanter|cantare|cantar|singen|🎤
cocinar|to cook|cuisiner|cucinare|cozinhar|kochen|👨‍🍳
leer|to read|lire|leggere|ler|lesen|📖
dibujar|to draw|dessiner|disegnare|desenhar|zeichnen|✏️
equipo|team|équipe|squadra|time|Mannschaft|👕
partido|match/game|match|partita|jogo|Spiel|🏟️`,
    phrases: `
Me gusta jugar fútbol.|I like playing football./I like to play soccer.|J'aime jouer au football.|Mi piace giocare a calcio.|Gosto de jogar futebol.|Ich spiele gern Fußball.
¿Qué haces en tu tiempo libre?|What do you do in your free time?|Qu'est-ce que tu fais pendant ton temps libre ?|Cosa fai nel tempo libero?|O que você faz no seu tempo livre?|Was machst du in deiner Freizeit?
Corro tres veces por semana.|I run three times a week.|Je cours trois fois par semaine.|Corro tre volte alla settimana.|Corro três vezes por semana.|Ich laufe dreimal pro Woche.
No sé nadar muy bien.|I cannot swim very well./I can't swim very well.|Je ne sais pas très bien nager.|Non so nuotare molto bene.|Não sei nadar muito bem.|Ich kann nicht sehr gut schwimmen.
Nuestro equipo ganó el partido.|Our team won the match./Our team won the game.|Notre équipe a gagné le match.|La nostra squadra ha vinto la partita.|Nosso time ganhou o jogo.|Unsere Mannschaft hat das Spiel gewonnen.
Estoy aprendiendo a cocinar.|I am learning to cook./I'm learning to cook.|J'apprends à cuisiner.|Sto imparando a cucinare.|Estou aprendendo a cozinhar.|Ich lerne gerade kochen.`,
    tips: ['«Me gusta» + infinitive for activities.', 'Después de «like» va «-ing» o «to».', '«Jouer à» para deportes, «jouer de» para instrumentos.', '«Giocare a» para deportes, «suonare» para instrumentos.', '«Gostar de» siempre lleva «de».', '«Gern» después del verbo expresa gusto.'],
  },
  {
    level: 'B1', id: 'experiencias', title: ['Experiencias', 'Experiences'], icon: '🌍',
    words: `
experiencia|experience|expérience|esperienza|experiência|Erfahrung|🧠
recuerdo|memory|souvenir|ricordo|lembrança|Erinnerung|📸
infancia|childhood|enfance|infanzia|infância|Kindheit|🧸
extranjero|abroad|étranger|estero|exterior|Ausland|✈️
costumbre|custom/habit|habitude|abitudine|costume|Gewohnheit|🔁
aventura|adventure|aventure|avventura|aventura|Abenteuer|🧗
logro|achievement|réussite|traguardo|conquista|Erfolg|🏆
error|mistake|erreur|errore|erro|Fehler|❗
oportunidad|opportunity|occasion|opportunità|oportunidade|Gelegenheit|🚪
reto|challenge|défi|sfida|desafio|Herausforderung|🎯`,
    phrases: `
Nunca he estado en Japón.|I have never been to Japan./I've never been to Japan.|Je ne suis jamais allé au Japon.|Non sono mai stato in Giappone.|Nunca estive no Japão.|Ich war noch nie in Japan.
Cuando era niño, vivía en un pueblo.|When I was a child, I lived in a village./When I was a child, I used to live in a village.|Quand j'étais enfant, j'habitais dans un village.|Quando ero bambino, vivevo in un paese.|Quando eu era criança, morava numa vila.|Als ich ein Kind war, lebte ich in einem Dorf.
Ha sido la mejor experiencia de mi vida.|It has been the best experience of my life./It's been the best experience of my life.|Ça a été la meilleure expérience de ma vie.|È stata la migliore esperienza della mia vita.|Foi a melhor experiência da minha vida.|Es war die beste Erfahrung meines Lebens.
Llevo tres años estudiando idiomas.|I have been studying languages for three years./I've been studying languages for three years.|J'étudie les langues depuis trois ans.|Studio le lingue da tre anni.|Estudo idiomas há três anos.|Ich lerne seit drei Jahren Sprachen.
De los errores se aprende mucho.|You learn a lot from mistakes.|On apprend beaucoup de ses erreurs.|Si impara molto dagli errori.|Aprende-se muito com os erros.|Aus Fehlern lernt man viel.
Me acostumbré a levantarme temprano.|I got used to getting up early.|Je me suis habitué à me lever tôt.|Mi sono abituato ad alzarmi presto.|Acostumei-me a acordar cedo.|Ich habe mich daran gewöhnt, früh aufzustehen.`,
    tips: ['The imperfect («vivía») describes habits in the past.', '«Present perfect» une el pasado con hoy: «I have been».', 'El «imparfait» describe cómo era; el «passé composé», lo que pasó.', 'El «imperfetto» describe costumbres pasadas.', '«Há três anos» indica cuánto tiempo llevas.', '«Seit» con presente: la acción sigue.'],
  },
  {
    level: 'B1', id: 'opiniones', title: ['Opiniones', 'Opinions'], icon: '💬',
    words: `
opinión|opinion|avis|opinione|opinião|Meinung|🗨️
razón|reason|raison|ragione|razão|Grund|⚖️
ventaja|advantage|avantage|vantaggio|vantagem|Vorteil|👍
desventaja|disadvantage|inconvénient|svantaggio|desvantagem|Nachteil|👎
acuerdo|agreement|accord|accordo|acordo|Einigung|🤝
duda|doubt|doute|dubbio|dúvida|Zweifel|❓
sin embargo|however|cependant|tuttavia|no entanto|jedoch|↔️
además|moreover/besides|de plus|inoltre|além disso|außerdem|➕
aunque|although/even though|bien que|anche se|embora|obwohl|🔀
por lo tanto|therefore|donc|quindi|portanto|deshalb|➡️`,
    phrases: `
En mi opinión, vale la pena.|In my opinion, it is worth it./In my opinion, it's worth it.|À mon avis, ça vaut la peine.|Secondo me, ne vale la pena.|Na minha opinião, vale a pena.|Meiner Meinung nach lohnt es sich.
No estoy del todo de acuerdo.|I do not completely agree./I don't completely agree.|Je ne suis pas tout à fait d'accord.|Non sono del tutto d'accordo.|Não concordo totalmente.|Ich bin nicht ganz einverstanden.
Por un lado es barato; por otro, es lento.|On the one hand it is cheap; on the other, it is slow.|D'un côté, c'est bon marché ; de l'autre, c'est lent.|Da un lato è economico; dall'altro è lento.|Por um lado é barato; por outro, é lento.|Einerseits ist es billig, andererseits ist es langsam.
Creo que tienes razón.|I think you are right./I think you're right.|Je crois que tu as raison.|Credo che tu abbia ragione.|Acho que você tem razão.|Ich glaube, du hast recht.
Dudo que sea tan fácil.|I doubt it is that easy./I doubt that it is so easy.|Je doute que ce soit si facile.|Dubito che sia così facile.|Duvido que seja tão fácil.|Ich bezweifle, dass es so einfach ist.
Aunque es difícil, me encanta.|Although it is difficult, I love it./Although it's hard, I love it.|Bien que ce soit difficile, j'adore ça.|Anche se è difficile, lo adoro.|Embora seja difícil, eu adoro.|Obwohl es schwierig ist, liebe ich es.`,
    tips: ['Doubt triggers the subjunctive: «dudo que sea».', '«I agree», nunca «I am agree».', '«Bien que» y «douter que» piden subjuntivo.', '«Credo che» pide subjuntivo: «tu abbia».', '«Embora» siempre pide subjuntivo.', 'Tras «dass» y «obwohl» el verbo va al final.'],
  },
  {
    level: 'B1', id: 'medios', title: ['Noticias y medios', 'News and media'], icon: '📰',
    words: `
noticia|news|nouvelle|notizia|notícia|Nachricht|📰
periódico|newspaper|journal|giornale|jornal|Zeitung|🗞️
periodista|journalist|journaliste|giornalista|jornalista|Journalist|🎤
programa|show/program|émission|programma|programa|Sendung|📺
anuncio|advertisement|publicité|pubblicità|anúncio|Werbung|📢
redes sociales|social media|réseaux sociaux|social network/social|redes sociais|soziale Medien|📱
fuente|source|source|fonte|fonte|Quelle|🔎
titular|headline|titre|titolo|manchete|Schlagzeile|🔠
público|audience|public|pubblico|público|Publikum|👥
encuesta|survey/poll|sondage|sondaggio|pesquisa|Umfrage|📊`,
    phrases: `
¿Has visto las noticias de hoy?|Have you seen today's news?|Tu as vu les nouvelles d'aujourd'hui ?|Hai visto le notizie di oggi?|Você viu as notícias de hoje?|Hast du die heutigen Nachrichten gesehen?
No te creas todo lo que lees.|Do not believe everything you read./Don't believe everything you read.|Ne crois pas tout ce que tu lis.|Non credere a tutto quello che leggi.|Não acredite em tudo que você lê.|Glaub nicht alles, was du liest.
Según el periódico, subirán los precios.|According to the newspaper, prices will go up.|Selon le journal, les prix vont augmenter.|Secondo il giornale, i prezzi aumenteranno.|Segundo o jornal, os preços vão subir.|Laut der Zeitung werden die Preise steigen.
La película se estrenó la semana pasada.|The film was released last week./The movie came out last week.|Le film est sorti la semaine dernière.|Il film è uscito la settimana scorsa.|O filme estreou na semana passada.|Der Film ist letzte Woche erschienen.
Paso demasiado tiempo en el teléfono.|I spend too much time on my phone.|Je passe trop de temps sur mon téléphone.|Passo troppo tempo al telefono.|Passo tempo demais no celular.|Ich verbringe zu viel Zeit am Handy.
Hay que comprobar la fuente.|You have to check the source.|Il faut vérifier la source.|Bisogna controllare la fonte.|É preciso verificar a fonte.|Man muss die Quelle überprüfen.`,
    tips: ['«Hay que» + infinitive states a general need.', '«News» es singular: «the news is».', '«Il faut» expresa necesidad general.', '«Bisogna» + infinitivo: hay que.', '«É preciso» + infinitivo: hay que.', '«Man» es el sujeto impersonal.'],
  },
  {
    level: 'B1', id: 'ambiente', title: ['Medio ambiente', 'Environment'], icon: '🌱',
    words: `
medio ambiente|environment|environnement|ambiente|meio ambiente|Umwelt|🌍
basura|garbage/trash/rubbish|déchets/poubelle|spazzatura|lixo|Müll|🗑️
reciclaje|recycling|recyclage|riciclaggio|reciclagem|Recycling|♻️
contaminación|pollution|pollution|inquinamento|poluição|Verschmutzung|🏭
bosque|forest|forêt|foresta|floresta|Wald|🌲
río|river|rivière|fiume|rio|Fluss|🏞️
energía|energy|énergie|energia|energia|Energie|⚡
sequía|drought|sécheresse|siccità|seca|Dürre|🏜️
especie|species|espèce|specie|espécie|Art|🦋
cambio climático|climate change|changement climatique|cambiamento climatico|mudança climática|Klimawandel|🌡️`,
    phrases: `
Deberíamos reciclar más.|We should recycle more.|Nous devrions recycler davantage.|Dovremmo riciclare di più.|Deveríamos reciclar mais.|Wir sollten mehr recyceln.
El cambio climático nos afecta a todos.|Climate change affects all of us./Climate change affects everyone.|Le changement climatique nous touche tous.|Il cambiamento climatico riguarda tutti noi.|A mudança climática afeta todos nós.|Der Klimawandel betrifft uns alle.
Si usamos menos el coche, habrá menos humo.|If we use the car less, there will be less smoke.|Si nous utilisons moins la voiture, il y aura moins de fumée.|Se usiamo meno la macchina, ci sarà meno fumo.|Se usarmos menos o carro, haverá menos fumaça.|Wenn wir weniger Auto fahren, gibt es weniger Rauch.
Muchas especies están en peligro.|Many species are in danger./Many species are endangered.|Beaucoup d'espèces sont en danger.|Molte specie sono in pericolo.|Muitas espécies estão em perigo.|Viele Arten sind in Gefahr.
Apaga la luz cuando salgas.|Turn off the light when you leave.|Éteins la lumière quand tu sors.|Spegni la luce quando esci.|Apague a luz quando sair.|Mach das Licht aus, wenn du gehst.
El agua es cada vez más escasa.|Water is becoming scarcer./Water is more and more scarce.|L'eau est de plus en plus rare.|L'acqua è sempre più scarsa.|A água está cada vez mais escassa.|Wasser wird immer knapper.`,
    tips: ['After «cuando» about the future, use the subjunctive: «cuando salgas».', '«Should» aconseja: «we should recycle».', '«Si» + presente, consecuencia en futuro.', '«Sempre più» es «cada vez más».', 'El portugués usa futuro de subjuntivo: «se usarmos».', '«Immer» + comparativo es «cada vez más».'],
  },
  {
    level: 'B1', id: 'estudios', title: ['Estudios', 'Studies'], icon: '🎓',
    words: `
universidad|university|université|università|universidade|Universität|🏛️
carrera|degree|filière|corso di laurea|curso|Studiengang|🎓
beca|scholarship|bourse|borsa di studio|bolsa de estudos|Stipendium|💶
tarea|homework|devoirs|compiti|lição de casa|Hausaufgaben|📝
calificación|grade|note|voto|nota|Note|🅰️
investigación|research|recherche|ricerca|pesquisa|Forschung|🔬
conocimiento|knowledge|connaissance|conoscenza|conhecimento|Wissen|🧠
biblioteca|library|bibliothèque|biblioteca|biblioteca|Bibliothek|📚
horario de clases|timetable|emploi du temps|orario delle lezioni|grade de aulas|Stundenplan|🗓️
apuntes|notes|notes de cours|appunti|anotações|Notizen|🗒️`,
    phrases: `
Estoy estudiando para un examen.|I am studying for an exam./I'm studying for an exam.|Je révise pour un examen.|Sto studiando per un esame.|Estou estudando para uma prova.|Ich lerne für eine Prüfung.
Si apruebo, lo celebraremos.|If I pass, we will celebrate./If I pass, we'll celebrate.|Si je réussis, nous fêterons ça.|Se supero l'esame, festeggeremo.|Se eu passar, vamos comemorar.|Wenn ich bestehe, feiern wir.
¿Podría repetir la pregunta?|Could you repeat the question?|Pourriez-vous répéter la question ?|Potrebbe ripetere la domanda?|Poderia repetir a pergunta?|Könnten Sie die Frage wiederholen?
Me cuesta concentrarme.|I find it hard to concentrate./It is hard for me to concentrate.|J'ai du mal à me concentrer.|Faccio fatica a concentrarmi.|Tenho dificuldade para me concentrar.|Es fällt mir schwer, mich zu konzentrieren.
Quiero solicitar una beca.|I want to apply for a scholarship.|Je veux demander une bourse.|Voglio richiedere una borsa di studio.|Quero me candidatar a uma bolsa.|Ich möchte mich um ein Stipendium bewerben.
Cuanto más leo, más aprendo.|The more I read, the more I learn.|Plus je lis, plus j'apprends.|Più leggo, più imparo.|Quanto mais leio, mais aprendo.|Je mehr ich lese, desto mehr lerne ich.`,
    tips: ['«Cuanto más..., más...» links two changes.', '«The more..., the more...» lleva artículo.', '«Plus..., plus...» sin artículo.', '«Potrebbe» es el condicional de cortesía.', '«Se eu passar» usa futuro de subjuntivo.', '«Je..., desto...» con el verbo al final en la primera parte.'],
  },
  {
    level: 'B1', id: 'tecnologia', title: ['Tecnología', 'Technology'], icon: '💻',
    words: `
pantalla|screen|écran|schermo|tela|Bildschirm|🖥️
contraseña|password|mot de passe|password|senha|Passwort|🔑
archivo|file|fichier|file|arquivo|Datei|📁
aplicación|app/application|application|applicazione/app|aplicativo|App|📲
batería|battery|batterie|batteria|bateria|Akku|🔋
red|network|réseau|rete|rede|Netzwerk|📶
actualización|update|mise à jour|aggiornamento|atualização|Aktualisierung|🔄
usuario|user|utilisateur|utente|usuário|Benutzer|👤
inteligencia artificial|artificial intelligence|intelligence artificielle|intelligenza artificiale|inteligência artificial|künstliche Intelligenz|🤖
privacidad|privacy|confidentialité|privacy|privacidade|Datenschutz|🔒`,
    phrases: `
Olvidé mi contraseña.|I forgot my password.|J'ai oublié mon mot de passe.|Ho dimenticato la password.|Esqueci minha senha.|Ich habe mein Passwort vergessen.
Se me acabó la batería.|My battery died./My battery ran out.|Je n'ai plus de batterie.|Mi si è scaricata la batteria.|Minha bateria acabou.|Mein Akku ist leer.
¿Me puedes mandar el archivo?|Can you send me the file?|Tu peux m'envoyer le fichier ?|Puoi mandarmi il file?|Você pode me mandar o arquivo?|Kannst du mir die Datei schicken?
La aplicación no funciona desde la actualización.|The app has not worked since the update./The app hasn't worked since the update.|L'application ne marche plus depuis la mise à jour.|L'app non funziona dall'aggiornamento.|O aplicativo não funciona desde a atualização.|Die App funktioniert seit dem Update nicht mehr.
Cuida tu privacidad en internet.|Protect your privacy online./Take care of your privacy online.|Protège ta vie privée sur internet.|Proteggi la tua privacy su internet.|Cuide da sua privacidade na internet.|Schütze deine Privatsphäre im Internet.
La tecnología avanza muy rápido.|Technology moves very fast.|La technologie avance très vite.|La tecnologia avanza molto velocemente.|A tecnologia avança muito rápido.|Die Technik entwickelt sich sehr schnell.`,
    tips: ['«Se me acabó» presents it as something that happened to you.', 'Lo general no lleva artículo: «technology moves».', '«Ne... plus» significa «ya no».', '«Mi si è scaricata»: me pasó a mí.', '«Desde» + momento en que empezó.', '«Seit» pide dativo: «dem Update».'],
  },
  {
    level: 'B1', id: 'relaciones', title: ['Relaciones', 'Relationships'], icon: '🫂',
    words: `
pareja|partner|partenaire|partner|parceiro|Partner|💑
boda|wedding|mariage|matrimonio|casamento|Hochzeit|💒
vecino|neighbor/neighbour|voisin|vicino di casa|vizinho|Nachbar|🏘️
confianza|trust|confiance|fiducia|confiança|Vertrauen|🤲
discusión|argument|dispute|litigio|discussão|Streit|💢
consejo|advice|conseil|consiglio|conselho|Rat|🧭
promesa|promise|promesse|promessa|promessa|Versprechen|🤞
apoyo|support|soutien|sostegno|apoio|Unterstützung|🫶
compromiso|commitment|engagement|impegno|compromisso|Verpflichtung|💍
respeto|respect|respect|rispetto|respeito|Respekt|🙇`,
    phrases: `
Nos llevamos muy bien.|We get along very well.|Nous nous entendons très bien.|Andiamo molto d'accordo.|A gente se dá muito bem.|Wir verstehen uns sehr gut.
¿Me das un consejo?|Can you give me some advice?|Tu me donnes un conseil ?|Mi dai un consiglio?|Você me dá um conselho?|Gibst du mir einen Rat?
Si yo fuera tú, hablaría con ella.|If I were you, I would talk to her./If I were you, I'd talk to her.|Si j'étais toi, je lui parlerais.|Se fossi in te, le parlerei.|Se eu fosse você, falaria com ela.|An deiner Stelle würde ich mit ihr reden.
Se van a casar el año que viene.|They are getting married next year.|Ils vont se marier l'année prochaine.|Si sposeranno l'anno prossimo.|Eles vão se casar no ano que vem.|Sie heiraten nächstes Jahr.
Siempre puedes contar conmigo.|You can always count on me.|Tu peux toujours compter sur moi.|Puoi sempre contare su di me.|Você sempre pode contar comigo.|Du kannst immer auf mich zählen.
Hicimos las paces después de discutir.|We made up after arguing.|Nous nous sommes réconciliés après la dispute.|Abbiamo fatto pace dopo aver litigato.|Fizemos as pazes depois de discutir.|Wir haben uns nach dem Streit versöhnt.`,
    tips: ['«Si yo fuera..., hablaría»: imperfect subjunctive plus conditional.', '«Advice» no tiene plural: «some advice».', '«Si» + imparfait, y condicional.', '«Se fossi» + condicional.', '«Se eu fosse» + futuro do pretérito.', '«An deiner Stelle» es «en tu lugar».'],
  },
  {
    level: 'B1', id: 'viajeros', title: ['Imprevistos de viaje', 'Travel trouble'], icon: '🛄',
    words: `
equipaje|luggage/baggage|bagages|bagaglio|bagagem|Gepäck|🧳
vuelo|flight|vol|volo|voo|Flug|✈️
retraso|delay|retard|ritardo|atraso|Verspätung|⏱️
reserva|reservation/booking|réservation|prenotazione|reserva|Reservierung|📑
aduana|customs|douane|dogana|alfândega|Zoll|🛃
alojamiento|accommodation|hébergement|alloggio|hospedagem|Unterkunft|🏨
queja|complaint|réclamation|reclamo|reclamação|Beschwerde|😤
reembolso|refund|remboursement|rimborso|reembolso|Rückerstattung|💸
seguro|insurance|assurance|assicurazione|seguro|Versicherung|🛡️
embajada|embassy|ambassade|ambasciata|embaixada|Botschaft|🏳️`,
    phrases: `
Han perdido mi equipaje.|They have lost my luggage./They've lost my luggage.|Ils ont perdu mes bagages.|Hanno perso il mio bagaglio.|Perderam a minha bagagem.|Mein Gepäck ist verloren gegangen.
El vuelo lleva dos horas de retraso.|The flight is two hours late.|Le vol a deux heures de retard.|Il volo ha due ore di ritardo.|O voo está com duas horas de atraso.|Der Flug hat zwei Stunden Verspätung.
Quisiera presentar una queja.|I would like to make a complaint./I'd like to file a complaint.|Je voudrais faire une réclamation.|Vorrei presentare un reclamo.|Eu gostaria de fazer uma reclamação.|Ich möchte eine Beschwerde einreichen.
¿Me pueden devolver el dinero?|Can I get a refund?/Can you give me my money back?|Pouvez-vous me rembourser ?|Potete rimborsarmi?|Vocês podem me devolver o dinheiro?|Können Sie mir das Geld zurückerstatten?
Tenía una reserva a mi nombre.|I had a reservation under my name.|J'avais une réservation à mon nom.|Avevo una prenotazione a mio nome.|Eu tinha uma reserva no meu nome.|Ich hatte eine Reservierung auf meinen Namen.
Me robaron el pasaporte.|My passport was stolen.|On m'a volé mon passeport.|Mi hanno rubato il passaporto.|Roubaram o meu passaporte.|Mein Pass wurde gestohlen.`,
    tips: ['The third person plural can hide who did it: «me robaron».', 'La voz pasiva: «was stolen».', '«On» + verbo evita decir quién.', 'La 3.ª persona del plural es impersonal.', '«Roubaram» sin sujeto: alguien robó.', 'Pasiva con «werden»: «wurde gestohlen».'],
  },
  {
    level: 'B2', id: 'negocios', title: ['Negocios', 'Business'], icon: '📈',
    words: `
presupuesto|budget|budget|bilancio|orçamento|Budget|💵
ganancia|profit|bénéfice|profitto|lucro|Gewinn|📈
pérdida|loss|perte|perdita|prejuízo|Verlust|📉
inversión|investment|investissement|investimento|investimento|Investition|🌱
plazo|deadline|échéance|scadenza|prazo|Frist|⏰
propuesta|proposal|proposition|proposta|proposta|Vorschlag|📨
negociación|negotiation|négociation|trattativa|negociação|Verhandlung|🤝
rendimiento|performance|rendement|rendimento|desempenho|Leistung|⚙️
proveedor|supplier|fournisseur|fornitore|fornecedor|Lieferant|🚚
mercado|market|marché|mercato|mercado|Markt|🛒`,
    phrases: `
Tenemos que cumplir el plazo.|We have to meet the deadline.|Nous devons respecter l'échéance.|Dobbiamo rispettare la scadenza.|Temos que cumprir o prazo.|Wir müssen die Frist einhalten.
Me gustaría proponer una alternativa.|I would like to suggest an alternative./I'd like to propose an alternative.|J'aimerais proposer une alternative.|Vorrei proporre un'alternativa.|Gostaria de propor uma alternativa.|Ich würde gern eine Alternative vorschlagen.
Las ventas han aumentado un diez por ciento.|Sales have increased by ten percent.|Les ventes ont augmenté de dix pour cent.|Le vendite sono aumentate del dieci per cento.|As vendas aumentaram dez por cento.|Der Umsatz ist um zehn Prozent gestiegen.
Quedo a la espera de su respuesta.|I look forward to your reply.|Dans l'attente de votre réponse.|Resto in attesa di una sua risposta.|Fico no aguardo da sua resposta.|Ich freue mich auf Ihre Antwort.
Habrá que reducir los costos.|We will have to cut costs./Costs will have to be reduced.|Il faudra réduire les coûts.|Bisognerà ridurre i costi.|Será preciso reduzir os custos.|Die Kosten müssen gesenkt werden.
Si hubiéramos invertido antes, habríamos ganado más.|If we had invested earlier, we would have earned more.|Si nous avions investi plus tôt, nous aurions gagné davantage.|Se avessimo investito prima, avremmo guadagnato di più.|Se tivéssemos investido antes, teríamos ganhado mais.|Hätten wir früher investiert, hätten wir mehr verdient.`,
    tips: ['Third conditional: «si hubiéramos..., habríamos...».', '«If + had done, would have done» para lo que no pasó.', '«Si» + plus-que-parfait, y conditionnel passé.', '«Se avessimo..., avremmo...».', '«Se tivéssemos..., teríamos...».', 'Sin «wenn», el verbo abre la frase: «Hätten wir...».'],
  },
  {
    level: 'B2', id: 'sociedad', title: ['Sociedad', 'Society'], icon: '🏙️',
    words: `
desigualdad|inequality|inégalité|disuguaglianza|desigualdade|Ungleichheit|⚖️
vivienda|housing|logement|alloggio|moradia|Wohnraum|🏘️
ciudadano|citizen|citoyen|cittadino|cidadão|Bürger|🧑
derecho|right|droit|diritto|direito|Recht|📜
ley|law|loi|legge|lei|Gesetz|⚖️
gobierno|government|gouvernement|governo|governo|Regierung|🏛️
desempleo|unemployment|chômage|disoccupazione|desemprego|Arbeitslosigkeit|📉
migración|migration|migration|migrazione|migração|Migration|🧳
bienestar|welfare/well-being|bien-être|benessere|bem-estar|Wohlstand|🌿
brecha|gap|fossé|divario|lacuna|Kluft|↔️`,
    phrases: `
Se deberían construir más viviendas.|More housing should be built.|On devrait construire plus de logements.|Si dovrebbero costruire più case.|Deveriam ser construídas mais moradias.|Es sollten mehr Wohnungen gebaut werden.
La brecha entre ricos y pobres ha crecido.|The gap between rich and poor has grown.|Le fossé entre riches et pauvres s'est creusé.|Il divario tra ricchi e poveri è aumentato.|A desigualdade entre ricos e pobres aumentou.|Die Kluft zwischen Arm und Reich ist gewachsen.
Todos tenemos derecho a la educación.|We all have the right to education.|Nous avons tous droit à l'éducation.|Abbiamo tutti diritto all'istruzione.|Todos temos direito à educação.|Wir alle haben ein Recht auf Bildung.
La ley fue aprobada el año pasado.|The law was passed last year.|La loi a été adoptée l'année dernière.|La legge è stata approvata l'anno scorso.|A lei foi aprovada no ano passado.|Das Gesetz wurde letztes Jahr verabschiedet.
No basta con quejarse; hay que actuar.|Complaining is not enough; we have to act.|Il ne suffit pas de se plaindre, il faut agir.|Non basta lamentarsi, bisogna agire.|Não basta reclamar, é preciso agir.|Sich zu beschweren reicht nicht, man muss handeln.
Es necesario que participemos todos.|It is necessary for all of us to take part./We all need to participate.|Il faut que nous participions tous.|È necessario che partecipiamo tutti.|É preciso que todos participemos.|Es ist notwendig, dass wir alle mitmachen.`,
    tips: ['«Es necesario que» + subjunctive.', 'La pasiva es frecuente en temas públicos.', '«Il faut que» pide subjuntivo.', '«È necessario che» pide subjuntivo.', '«É preciso que» pide subjuntivo.', 'Pasiva: «werden» + participio.'],
  },
  {
    level: 'B2', id: 'debate', title: ['Debatir', 'Debating'], icon: '🎤',
    words: `
argumento|argument|argument|argomento|argumento|Argument|🧩
postura|stance/position|position|posizione|posição|Standpunkt|🧍
evidencia|evidence|preuve|prova|evidência|Beweis|🔍
suposición|assumption|supposition|supposizione|suposição|Annahme|💭
contradicción|contradiction|contradiction|contraddizione|contradição|Widerspruch|🔀
conclusión|conclusion|conclusion|conclusione|conclusão|Schlussfolgerung|🏁
matiz|nuance|nuance|sfumatura|nuance|Nuance|🎨
perspectiva|perspective|perspective|prospettiva|perspectiva|Perspektive|👓
polémica|controversy|polémique|polemica|polêmica|Kontroverse|🔥
consenso|consensus|consensus|consenso|consenso|Konsens|🕊️`,
    phrases: `
Entiendo tu punto, pero hay otra forma de verlo.|I see your point, but there is another way of looking at it.|Je comprends ton point de vue, mais il y a une autre façon de voir les choses.|Capisco il tuo punto di vista, ma c'è un altro modo di vederlo.|Entendo o seu ponto, mas há outra forma de ver isso.|Ich verstehe deinen Punkt, aber man kann es auch anders sehen.
Eso no necesariamente se deduce de los datos.|That does not necessarily follow from the data.|Cela ne découle pas forcément des données.|Questo non deriva necessariamente dai dati.|Isso não decorre necessariamente dos dados.|Das folgt nicht unbedingt aus den Daten.
Dicho de otro modo, el problema es el costo.|In other words, the problem is the cost.|Autrement dit, le problème, c'est le coût.|In altre parole, il problema è il costo.|Em outras palavras, o problema é o custo.|Anders gesagt, das Problem sind die Kosten.
A pesar de las críticas, el proyecto siguió adelante.|Despite the criticism, the project went ahead.|Malgré les critiques, le projet a avancé.|Nonostante le critiche, il progetto è andato avanti.|Apesar das críticas, o projeto seguiu em frente.|Trotz der Kritik wurde das Projekt fortgesetzt.
No me has convencido del todo.|You have not quite convinced me./You haven't fully convinced me.|Tu ne m'as pas tout à fait convaincu.|Non mi hai convinto del tutto.|Você não me convenceu totalmente.|Du hast mich nicht ganz überzeugt.
Habría que matizar esa afirmación.|That claim needs some nuance./We should qualify that statement.|Il faudrait nuancer cette affirmation.|Bisognerebbe sfumare questa affermazione.|Seria preciso matizar essa afirmação.|Diese Aussage müsste man differenzieren.`,
    tips: ['Softening with the conditional («habría que») sounds tactful.', '«I see your point, but...» desacuerda con tacto.', 'El condicional suaviza: «il faudrait».', 'El condicional suaviza: «bisognerebbe».', '«Apesar de» + sustantivo o infinitivo.', '«Trotz» pide genitivo.'],
  },
  {
    level: 'B2', id: 'finanzas', title: ['Dinero y finanzas', 'Money and finance'], icon: '🏦',
    words: `
ahorro|savings|épargne|risparmio|poupança|Ersparnisse|🐖
deuda|debt|dette|debito|dívida|Schulden|🧾
préstamo|loan|prêt|prestito|empréstimo|Kredit|🏦
interés|interest|intérêt|interesse|juros|Zinsen|％
impuesto|tax|impôt|tassa|imposto|Steuer|🏛️
ingreso|income|revenu|reddito|renda|Einkommen|💰
gasto|expense|dépense|spesa|despesa|Ausgabe|🛍️
hipoteca|mortgage|hypothèque|mutuo|hipoteca|Hypothek|🏠
inflación|inflation|inflation|inflazione|inflação|Inflation|🎈
riesgo|risk|risque|rischio|risco|Risiko|⚠️`,
    phrases: `
Intento ahorrar una parte de mi sueldo.|I try to save part of my salary.|J'essaie d'épargner une partie de mon salaire.|Cerco di risparmiare una parte del mio stipendio.|Tento poupar uma parte do meu salário.|Ich versuche, einen Teil meines Gehalts zu sparen.
Los precios no dejan de subir.|Prices keep going up.|Les prix ne cessent d'augmenter.|I prezzi non smettono di salire.|Os preços não param de subir.|Die Preise steigen ständig.
Pidieron un préstamo para comprar la casa.|They took out a loan to buy the house.|Ils ont fait un prêt pour acheter la maison.|Hanno chiesto un mutuo per comprare la casa.|Eles fizeram um empréstimo para comprar a casa.|Sie haben einen Kredit aufgenommen, um das Haus zu kaufen.
Cuanto antes pagues, menos intereses tendrás.|The sooner you pay, the less interest you will have.|Plus tôt tu paieras, moins tu auras d'intérêts.|Prima paghi, meno interessi avrai.|Quanto antes você pagar, menos juros terá.|Je früher du zahlst, desto weniger Zinsen hast du.
No me lo puedo permitir.|I cannot afford it./I can't afford it.|Je ne peux pas me le permettre.|Non me lo posso permettere.|Não tenho condições de pagar.|Das kann ich mir nicht leisten.
Conviene comparar antes de firmar.|It is worth comparing before signing.|Il vaut mieux comparer avant de signer.|Conviene confrontare prima di firmare.|Vale a pena comparar antes de assinar.|Man sollte vergleichen, bevor man unterschreibt.`,
    tips: ['«No dejar de» + infinitive: keeps happening.', '«Afford» es «poder pagar».', '«Ne cesser de» no necesita «pas».', '«Mutuo» es el crédito para la casa.', '«Juros» siempre en plural.', '«Sich etwas leisten» es permitírselo.'],
  },
  {
    level: 'B2', id: 'cultura', title: ['Arte y cultura', 'Arts and culture'], icon: '🎭',
    words: `
obra|work|œuvre|opera|obra|Werk|🖼️
pintura|painting|peinture|dipinto|pintura|Gemälde|🎨
novela|novel|roman|romanzo|romance|Roman|📘
trama|plot|intrigue|trama|enredo|Handlung|🧵
personaje|character|personnage|personaggio|personagem|Figur|🎭
escenario|stage|scène|palcoscenico|palco|Bühne|🎪
exposición|exhibition|exposition|mostra|exposição|Ausstellung|🏛️
reseña|review|critique|recensione|resenha|Rezension|✍️
patrimonio|heritage|patrimoine|patrimonio|patrimônio|Erbe|🏰
género|genre|genre|genere|gênero|Genre|🗂️`,
    phrases: `
La novela trata de una familia en guerra.|The novel is about a family at war.|Le roman parle d'une famille en guerre.|Il romanzo parla di una famiglia in guerra.|O romance fala de uma família em guerra.|Der Roman handelt von einer Familie im Krieg.
El final me dejó sin palabras.|The ending left me speechless.|La fin m'a laissé sans voix.|Il finale mi ha lasciato senza parole.|O final me deixou sem palavras.|Das Ende hat mich sprachlos gemacht.
Vale la pena ver la exposición.|The exhibition is worth seeing.|L'exposition vaut la peine d'être vue.|Vale la pena vedere la mostra.|Vale a pena ver a exposição.|Die Ausstellung ist sehenswert.
Lo que más me gustó fue la música.|What I liked most was the music.|Ce que j'ai préféré, c'est la musique.|Quello che mi è piaciuto di più è stata la musica.|O que mais gostei foi da música.|Am besten hat mir die Musik gefallen.
El autor, cuya obra admiro, dará una charla.|The author, whose work I admire, will give a talk.|L'auteur, dont j'admire l'œuvre, donnera une conférence.|L'autore, di cui ammiro l'opera, terrà una conferenza.|O autor, cuja obra admiro, dará uma palestra.|Der Autor, dessen Werk ich bewundere, hält einen Vortrag.
Es como si el tiempo se hubiera detenido.|It is as if time had stopped./It's as if time had stood still.|C'est comme si le temps s'était arrêté.|È come se il tempo si fosse fermato.|É como se o tempo tivesse parado.|Es ist, als ob die Zeit stehen geblieben wäre.`,
    tips: ['«Cuyo» means «whose» and agrees with what follows.', '«Whose» sirve para personas y cosas.', '«Dont» sustituye a «de» + algo.', '«Di cui» es «del cual».', '«Cujo» concuerda con lo poseído.', '«Dessen/deren» es «cuyo».'],
  },
  {
    level: 'B2', id: 'ciencia', title: ['Ciencia', 'Science'], icon: '🔬',
    words: `
hipótesis|hypothesis|hypothèse|ipotesi|hipótese|Hypothese|💡
experimento|experiment|expérience|esperimento|experimento|Experiment|🧪
resultado|result|résultat|risultato|resultado|Ergebnis|📊
muestra|sample|échantillon|campione|amostra|Stichprobe|🧫
hallazgo|finding|découverte|scoperta|descoberta|Erkenntnis|🔎
avance|breakthrough|avancée|svolta|avanço|Durchbruch|🚀
célula|cell|cellule|cellula|célula|Zelle|🦠
universo|universe|univers|universo|universo|Universum|🌌
vacuna|vaccine|vaccin|vaccino|vacina|Impfstoff|💉
ensayo|trial|essai|sperimentazione|ensaio|Studie|📋`,
    phrases: `
Los resultados sugieren que hay una relación.|The results suggest that there is a link.|Les résultats suggèrent qu'il existe un lien.|I risultati suggeriscono che ci sia un legame.|Os resultados sugerem que há uma relação.|Die Ergebnisse deuten darauf hin, dass es einen Zusammenhang gibt.
Una correlación no implica causalidad.|Correlation does not imply causation.|Corrélation ne veut pas dire causalité.|Correlazione non significa causalità.|Correlação não implica causalidade.|Korrelation bedeutet nicht Kausalität.
Todavía se necesitan más estudios.|Further studies are still needed.|D'autres études sont encore nécessaires.|Servono ancora altri studi.|Ainda são necessários mais estudos.|Es sind noch weitere Studien nötig.
El experimento se repitió tres veces.|The experiment was repeated three times.|L'expérience a été répétée trois fois.|L'esperimento è stato ripetuto tre volte.|O experimento foi repetido três vezes.|Das Experiment wurde dreimal wiederholt.
La muestra era demasiado pequeña para sacar conclusiones.|The sample was too small to draw conclusions.|L'échantillon était trop petit pour tirer des conclusions.|Il campione era troppo piccolo per trarre conclusioni.|A amostra era pequena demais para tirar conclusões.|Die Stichprobe war zu klein, um Schlüsse zu ziehen.
Esto podría cambiar lo que sabemos sobre el universo.|This could change what we know about the universe.|Cela pourrait changer ce que nous savons de l'univers.|Questo potrebbe cambiare ciò che sappiamo dell'universo.|Isso poderia mudar o que sabemos sobre o universo.|Das könnte verändern, was wir über das Universum wissen.`,
    tips: ['Cautious claims use «sugieren», «podría».', 'La ciencia suaviza: «suggest», «could».', '«Il existe» es «hay» en registro formal.', '«Che ci sia»: subjuntivo tras «suggerire».', '«Demais» después del adjetivo: demasiado.', '«Um... zu» expresa finalidad.'],
  },
  {
    level: 'C1', id: 'modismos', title: ['Expresiones hechas', 'Idioms'], icon: '🧩',
    words: `
pan comido|a piece of cake|du gâteau|un gioco da ragazzi|moleza|ein Kinderspiel|🍰
tomar el pelo|to pull someone's leg|faire marcher|prendere in giro|zoar|auf den Arm nehmen|😜
meter la pata|to put your foot in it|mettre les pieds dans le plat|fare una gaffe|dar um fora|ins Fettnäpfchen treten|🦶
costar un ojo de la cara|to cost an arm and a leg|coûter les yeux de la tête|costare un occhio della testa|custar os olhos da cara|ein Vermögen kosten|👁️
estar en las nubes|to have your head in the clouds|être dans la lune|avere la testa tra le nuvole|estar no mundo da lua|in den Wolken schweben|☁️
ir al grano|to get to the point|aller droit au but|arrivare al sodo|ir direto ao ponto|zur Sache kommen|🌾
dar en el clavo|to hit the nail on the head|mettre dans le mille|cogliere nel segno|acertar na mosca|den Nagel auf den Kopf treffen|🔨
quedarse en blanco|to draw a blank|avoir un trou de mémoire|avere un vuoto di memoria|dar um branco|einen Blackout haben|⬜
a regañadientes|reluctantly|à contrecœur|a malincuore|a contragosto|widerwillig|😒
de la noche a la mañana|overnight|du jour au lendemain|dall'oggi al domani|da noite para o dia|über Nacht|🌗`,
    phrases: `
El examen fue pan comido.|The exam was a piece of cake.|L'examen, c'était du gâteau.|L'esame è stato un gioco da ragazzi.|A prova foi moleza.|Die Prüfung war ein Kinderspiel.
No me tomes el pelo.|Do not pull my leg./Stop pulling my leg.|Arrête de me faire marcher.|Non prendermi in giro.|Para de me zoar.|Nimm mich nicht auf den Arm.
Ese coche le costó un ojo de la cara.|That car cost him an arm and a leg.|Cette voiture lui a coûté les yeux de la tête.|Quella macchina gli è costata un occhio della testa.|Aquele carro custou os olhos da cara.|Das Auto hat ihn ein Vermögen gekostet.
Vayamos al grano.|Let's get to the point.|Allons droit au but.|Arriviamo al sodo.|Vamos direto ao ponto.|Kommen wir zur Sache.
Las cosas no cambian de la noche a la mañana.|Things do not change overnight./Things don't change overnight.|Les choses ne changent pas du jour au lendemain.|Le cose non cambiano dall'oggi al domani.|As coisas não mudam da noite para o dia.|Die Dinge ändern sich nicht über Nacht.
Con ese comentario diste en el clavo.|You hit the nail on the head with that comment.|Avec cette remarque, tu as mis dans le mille.|Con quel commento hai colto nel segno.|Com esse comentário você acertou na mosca.|Mit dieser Bemerkung hast du den Nagel auf den Kopf getroffen.`,
    tips: ['Idioms rarely translate word by word; learn them whole.', 'Los modismos se aprenden completos: no se traducen palabra por palabra.', 'Muchos modismos franceses usan partes del cuerpo.', 'Aprende cada modismo como una sola palabra.', 'El portugués de Brasil tiene muchos modismos coloquiales.', 'En alemán el verbo del modismo va al final en subordinadas.'],
  },
  {
    level: 'C1', id: 'politica', title: ['Instituciones', 'Institutions'], icon: '🏛️',
    words: `
legislación|legislation|législation|legislazione|legislação|Gesetzgebung|📚
reforma|reform|réforme|riforma|reforma|Reform|🔧
soberanía|sovereignty|souveraineté|sovranità|soberania|Souveränität|👑
sufragio|suffrage|suffrage|suffragio|sufrágio|Wahlrecht|🗳️
tribunal|court|tribunal|tribunale|tribunal|Gericht|⚖️
tratado|treaty|traité|trattato|tratado|Vertrag|📜
rendición de cuentas|accountability|reddition de comptes|responsabilità|prestação de contas|Rechenschaftspflicht|🧾
corrupción|corruption|corruption|corruzione|corrupção|Korruption|🕳️
coalición|coalition|coalition|coalizione|coalizão|Koalition|🤝
enmienda|amendment|amendement|emendamento|emenda|Änderungsantrag|✏️`,
    phrases: `
La reforma, de aprobarse, entraría en vigor en enero.|The reform, if passed, would come into force in January.|La réforme, si elle est adoptée, entrerait en vigueur en janvier.|La riforma, se approvata, entrerebbe in vigore a gennaio.|A reforma, se aprovada, entraria em vigor em janeiro.|Die Reform würde, falls sie verabschiedet wird, im Januar in Kraft treten.
El tribunal dictaminó que la medida era inconstitucional.|The court ruled that the measure was unconstitutional.|Le tribunal a jugé que la mesure était inconstitutionnelle.|Il tribunale ha stabilito che il provvedimento era incostituzionale.|O tribunal decidiu que a medida era inconstitucional.|Das Gericht entschied, dass die Maßnahme verfassungswidrig sei.
Cabe preguntarse a quién beneficia.|One may wonder whom it benefits.|On peut se demander à qui cela profite.|Viene da chiedersi a chi giovi.|Cabe perguntar a quem isso beneficia.|Es stellt sich die Frage, wem das nützt.
Lejos de resolver el problema, lo agravó.|Far from solving the problem, it made it worse.|Loin de résoudre le problème, cela l'a aggravé.|Lungi dal risolvere il problema, lo ha aggravato.|Longe de resolver o problema, agravou-o.|Weit davon entfernt, das Problem zu lösen, hat es dieses verschärft.
No por mucho repetirse algo se vuelve cierto.|Repeating something does not make it true.|Répéter une chose ne la rend pas vraie.|Ripetere una cosa non la rende vera.|Repetir algo não o torna verdadeiro.|Etwas wird nicht dadurch wahr, dass man es wiederholt.
Los portavoces negaron que hubiera un acuerdo.|The spokespeople denied that there was an agreement.|Les porte-parole ont nié qu'il y ait un accord.|I portavoce hanno negato che ci fosse un accordo.|Os porta-vozes negaram que houvesse um acordo.|Die Sprecher bestritten, dass es eine Einigung gebe.`,
    tips: ['«De aprobarse» is a formal way to say «si se aprueba».', 'Registro formal: «if passed», «one may wonder».', '«Nier que» pide subjuntivo.', '«Lungi dal» es formal: lejos de.', '«Cabe perguntar» abre una duda con elegancia.', 'El «Konjunktiv I» reporta lo que otro dijo: «sei», «gebe».'],
  },
  {
    level: 'C1', id: 'matices', title: ['Matices', 'Nuances'], icon: '🎨',
    words: `
sutil|subtle|subtil|sottile|sutil|subtil|🪶
ambiguo|ambiguous|ambigu|ambiguo|ambíguo|zweideutig|🌫️
contundente|forceful|percutant|incisivo|contundente|schlagkräftig|🥊
efímero|fleeting|éphémère|effimero|efêmero|flüchtig|🫧
imprescindible|essential/indispensable|indispensable|indispensabile|imprescindível|unverzichtbar|❗
verosímil|plausible|plausible|verosimile|verossímil|plausibel|🤔
insólito|unheard of|insolite|insolito|insólito|ungewöhnlich|🦄
reticente|reluctant|réticent|riluttante|relutante|zurückhaltend|🙅
exhaustivo|thorough|exhaustif|esauriente|exaustivo|gründlich|🔬
entrañable|endearing|attachant|adorabile|cativante|liebenswert|🧸`,
    phrases: `
Fue una crítica sutil pero contundente.|It was a subtle but forceful criticism.|C'était une critique subtile mais percutante.|È stata una critica sottile ma incisiva.|Foi uma crítica sutil, mas contundente.|Es war eine subtile, aber deutliche Kritik.
Se muestra reticente a dar explicaciones.|He is reluctant to explain./She is reluctant to give explanations.|Il est réticent à donner des explications.|È riluttante a dare spiegazioni.|Ele se mostra relutante em dar explicações.|Er zögert, Erklärungen abzugeben.
Por muy verosímil que parezca, no está demostrado.|However plausible it may seem, it has not been proven.|Si plausible que cela paraisse, ce n'est pas prouvé.|Per quanto verosimile sembri, non è dimostrato.|Por mais verossímil que pareça, não está provado.|So plausibel es auch klingen mag, bewiesen ist es nicht.
Dio a entender que pensaba renunciar.|He implied that he was thinking of resigning./She hinted that she was going to resign.|Il a laissé entendre qu'il comptait démissionner.|Ha lasciato intendere che pensava di dimettersi.|Deu a entender que pensava em pedir demissão.|Er ließ durchblicken, dass er zurücktreten wolle.
De haberlo sabido, habría actuado de otra manera.|Had I known, I would have acted differently.|Si j'avais su, j'aurais agi autrement.|Se l'avessi saputo, avrei agito diversamente.|Se eu soubesse, teria agido de outra forma.|Hätte ich das gewusst, hätte ich anders gehandelt.
La respuesta deja mucho que desear.|The answer leaves a lot to be desired.|La réponse laisse beaucoup à désirer.|La risposta lascia molto a desiderare.|A resposta deixa muito a desejar.|Die Antwort lässt viel zu wünschen übrig.`,
    tips: ['«Por muy... que» + subjunctive concedes a point.', '«Had I known» es la inversión formal de «if I had known».', '«Si... que» + subjuntivo: por muy.', '«Per quanto» + subjuntivo.', '«Por mais que» + subjuntivo.', '«So... auch... mag» concede algo.'],
  },
  {
    level: 'C1', id: 'liderazgo', title: ['Liderar y negociar', 'Leading and negotiating'], icon: '🧭',
    words: `
liderazgo|leadership|direction|leadership|liderança|Führung|🧭
desempeño|performance|performance|prestazione|desempenho|Leistung|📊
retroalimentación|feedback|retour|riscontro|retorno|Rückmeldung|🔁
concesión|concession|concession|concessione|concessão|Zugeständnis|🤲
estrategia|strategy|stratégie|strategia|estratégia|Strategie|♟️
prioridad|priority|priorité|priorità|prioridade|Priorität|🔝
incentivo|incentive|incitation|incentivo|incentivo|Anreiz|🥕
obstáculo|obstacle/hurdle|obstacle|ostacolo|obstáculo|Hindernis|🚧
alcance|scope|portée|portata|escopo|Umfang|📏
compromiso intermedio|compromise|compromis|compromesso|meio-termo|Kompromiss|🤝`,
    phrases: `
Busquemos una solución que convenga a ambas partes.|Let's find a solution that suits both sides.|Cherchons une solution qui convienne aux deux parties.|Cerchiamo una soluzione che convenga a entrambe le parti.|Vamos buscar uma solução que seja boa para ambas as partes.|Suchen wir eine Lösung, die beiden Seiten passt.
Estaríamos dispuestos a ceder en el precio.|We would be willing to give way on price.|Nous serions prêts à céder sur le prix.|Saremmo disposti a cedere sul prezzo.|Estaríamos dispostos a ceder no preço.|Wir wären bereit, beim Preis nachzugeben.
Antes de seguir, aclaremos las prioridades.|Before going on, let's clarify the priorities.|Avant de continuer, clarifions les priorités.|Prima di continuare, chiariamo le priorità.|Antes de continuar, vamos esclarecer as prioridades.|Bevor wir weitermachen, sollten wir die Prioritäten klären.
Agradezco que lo planteen con tanta franqueza.|I appreciate your raising it so frankly.|J'apprécie que vous l'abordiez avec autant de franchise.|Apprezzo che lo poniate con tanta franchezza.|Agradeço que coloquem isso com tanta franqueza.|Ich schätze es, dass Sie das so offen ansprechen.
No estamos en condiciones de asumir ese riesgo.|We are not in a position to take on that risk.|Nous ne sommes pas en mesure de prendre ce risque.|Non siamo in grado di assumerci questo rischio.|Não temos condições de assumir esse risco.|Wir sind nicht in der Lage, dieses Risiko einzugehen.
Siempre y cuando se respeten los plazos, aceptamos.|As long as deadlines are met, we accept.|Pourvu que les délais soient respectés, nous acceptons.|Purché si rispettino le scadenze, accettiamo.|Desde que os prazos sejam cumpridos, aceitamos.|Sofern die Fristen eingehalten werden, sind wir einverstanden.`,
    tips: ['«Siempre y cuando» + subjunctive sets a condition.', '«As long as» pone una condición.', '«Pourvu que» + subjuntivo.', '«Purché» + subjuntivo.', '«Desde que» + subjuntivo significa «siempre que».', '«Sofern» es «siempre que», formal.'],
  },
  {
    level: 'C2', id: 'registro', title: ['Registro culto', 'Formal register'], icon: '🖋️',
    words: `
no obstante|nevertheless|néanmoins|nondimeno|não obstante|nichtsdestotrotz|↔️
en virtud de|by virtue of|en vertu de|in virtù di|em virtude de|kraft|📜
a tenor de|in light of|au vu de|alla luce di|à luz de|angesichts|💡
asimismo|likewise|de même|parimenti|outrossim|desgleichen|➕
otorgar|to grant|octroyer|conferire|outorgar|gewähren|🏅
menoscabar|to undermine|porter atteinte à|ledere|prejudicar|beeinträchtigen|🪓
dilucidar|to elucidate|élucider|delucidare|elucidar|erläutern|🔦
subyacente|underlying|sous-jacent|sottostante|subjacente|zugrunde liegend|🧱
fehaciente|irrefutable|irréfutable|inconfutabile|irrefutável|unwiderlegbar|🔒
perentorio|peremptory|péremptoire|perentorio|peremptório|dringend|⏰`,
    phrases: `
No obstante lo anterior, se concede una prórroga.|Notwithstanding the above, an extension is granted.|Nonobstant ce qui précède, un délai supplémentaire est accordé.|Ciò nonostante, viene concessa una proroga.|Não obstante o exposto, concede-se uma prorrogação.|Ungeachtet dessen wird eine Verlängerung gewährt.
Sea como fuere, los hechos hablan por sí solos.|Be that as it may, the facts speak for themselves.|Quoi qu'il en soit, les faits parlent d'eux-mêmes.|Comunque sia, i fatti parlano da soli.|Seja como for, os fatos falam por si.|Wie dem auch sei, die Fakten sprechen für sich.
Huelga decir que la decisión es definitiva.|Needless to say, the decision is final.|Inutile de dire que la décision est définitive.|Inutile dire che la decisione è definitiva.|Escusado será dizer que a decisão é definitiva.|Es versteht sich von selbst, dass die Entscheidung endgültig ist.
El informe pone de manifiesto las carencias del sistema.|The report highlights the shortcomings of the system.|Le rapport met en évidence les lacunes du système.|La relazione mette in luce le carenze del sistema.|O relatório evidencia as falhas do sistema.|Der Bericht macht die Mängel des Systems deutlich.
Rogamos tengan a bien confirmar su asistencia.|Kindly confirm your attendance.|Nous vous prions de bien vouloir confirmer votre présence.|Vi preghiamo di voler confermare la vostra presenza.|Solicitamos a gentileza de confirmar sua presença.|Wir bitten Sie, Ihre Teilnahme zu bestätigen.
Por más que se insista, la premisa sigue siendo falsa.|However much one insists, the premise remains false.|On a beau insister, la prémisse reste fausse.|Per quanto si insista, la premessa resta falsa.|Por mais que se insista, a premissa continua falsa.|Sosehr man auch darauf beharrt, die Prämisse bleibt falsch.`,
    tips: ['Legal and academic Spanish keeps fixed formulas like «sea como fuere».', 'El inglés formal usa «notwithstanding» y «be that as it may».', '«Avoir beau» + infinitivo: por más que.', 'El italiano formal usa «ciò nonostante» y «viene concessa».', 'El portugués formal usa «não obstante» y «outrossim».', 'El alemán formal prefiere sustantivos y pasivas.'],
  },
  {
    level: 'C2', id: 'retorica', title: ['Estilo y retórica', 'Style and rhetoric'], icon: '🪶',
    words: `
metáfora|metaphor|métaphore|metafora|metáfora|Metapher|🌹
ironía|irony|ironie|ironia|ironia|Ironie|🙃
hipérbole|hyperbole|hyperbole|iperbole|hipérbole|Übertreibung|🎈
eufemismo|euphemism|euphémisme|eufemismo|eufemismo|Euphemismus|🕊️
paradoja|paradox|paradoxe|paradosso|paradoxo|Paradoxon|♾️
elocuencia|eloquence|éloquence|eloquenza|eloquência|Redegewandtheit|🗣️
sarcasmo|sarcasm|sarcasme|sarcasmo|sarcasmo|Sarkasmus|😏
alusión|allusion|allusion|allusione|alusão|Anspielung|👉
prosa|prose|prose|prosa|prosa|Prosa|📄
cadencia|cadence|cadence|cadenza|cadência|Kadenz|🎼`,
    phrases: `
Su silencio fue más elocuente que cualquier discurso.|His silence was more eloquent than any speech./Her silence was more eloquent than any speech.|Son silence fut plus éloquent que n'importe quel discours.|Il suo silenzio fu più eloquente di qualsiasi discorso.|O seu silêncio foi mais eloquente do que qualquer discurso.|Sein Schweigen war beredter als jede Rede.
Lo dijo con una ironía que pocos captaron.|He said it with an irony that few picked up./She said it with an irony few noticed.|Il l'a dit avec une ironie que peu ont saisie.|Lo disse con un'ironia che pochi colsero.|Disse isso com uma ironia que poucos perceberam.|Er sagte es mit einer Ironie, die nur wenige bemerkten.
Nada es tan permanente como lo provisional.|Nothing is as permanent as the temporary.|Rien n'est plus durable que le provisoire.|Niente è più definitivo del provvisorio.|Nada é tão permanente quanto o provisório.|Nichts ist so dauerhaft wie das Provisorium.
Más que convencer, el texto pretende conmover.|Rather than persuade, the text aims to move.|Plus que convaincre, le texte cherche à émouvoir.|Più che convincere, il testo vuole commuovere.|Mais do que convencer, o texto pretende comover.|Der Text will weniger überzeugen als vielmehr berühren.
Cada palabra está medida al milímetro.|Every word is measured to the millimeter.|Chaque mot est pesé avec une précision extrême.|Ogni parola è calibrata al millimetro.|Cada palavra é medida com precisão.|Jedes Wort ist genau abgewogen.
Quien mucho abarca poco aprieta.|Grasp all, lose all./Do not bite off more than you can chew.|Qui trop embrasse mal étreint.|Chi troppo vuole nulla stringe.|Quem tudo quer, tudo perde.|Wer zu viel will, bekommt am Ende nichts.`,
    tips: ['Proverbs keep old structures: «quien mucho abarca...».', 'Los proverbios ingleses suelen omitir el sujeto.', 'El «passé simple» aparece en textos literarios: «fut».', 'El «passato remoto» narra en literatura: «disse», «colsero».', 'La prosa culta usa «mais do que» y «quanto».', 'La literatura alemana juega con el orden de las palabras.'],
  },
];
