/** Otras tradiciones: qué se lee cada día, oraciones, cierre del día y cuentas. Los textos sagrados vienen de scriptures.ts; lo demás es redacción propia y así se dice. */
import type { Faith } from './faiths';
import { AVOT, DHAMMAPADA, GITA, METTA, QURAN, SUTTAS, TANAKH } from './scriptures';

/** Lectura: original, traducción con licencia (text) o sentido en palabras nuestras (sense). Nunca los dos como si fueran lo mismo. */
export interface Reading { name: string; original?: string; latin?: string; text?: string; notes?: string; sense?: string; reflection: string; question: string }
export interface FaithPrayer { id: string; title: string; original: string; latin?: string; text?: string; notes?: string; sense?: string; source: string }
export interface Count { title: string; about: string; rounds: Array<{ text: string; latin: string; sense: string; many: number }> }
export interface Tradition {
  name: string; about: string; color: string; lang: string; credit: string;
  reading: string; readings: Reading[]; prayers: FaithPrayer[]; night: string; examen: Array<[string, string]>; counts: Count[];
  feastNote: string; sources: string;
}
type Row = [ref: string, reflection: string, question: string];
type SenseRow = [ref: string, sense: string, reflection: string, question: string];

const AVOT_ROWS: Row[] = [
  ['1:2', 'Estudio, oración y bondad: si una falta, las otras dos pesan más.', '¿Cuál de las tres necesita hoy un poco de tu tiempo?'],
  ['1:6', 'Juzgar con generosidad es una decisión, no una ingenuidad.', '¿A quién puedes darle hoy el beneficio de la duda?'],
  ['1:12', 'Dice «correr» tras la paz: a veces no llega sola, hay que ir por ella.', '¿Con quién podrías dar el primer paso?'],
  ['1:14', 'Cuidarte y cuidar a otros no compiten. Y el momento de empezar casi siempre es este.', '¿Qué has estado dejando para después?'],
  ['1:15', 'Hablar poco y hacer mucho. Y una buena cara también es un regalo.', '¿Qué promesa puedes cumplir hoy sin anunciarla?'],
  ['1:18', 'Verdad, justicia y paz se sostienen juntas.', '¿Dónde puedes decir la verdad con más paz?'],
  ['2:4', 'Antes de juzgar, imagina el día completo de la otra persona.', '¿Qué no sabes de alguien a quien juzgaste?'],
  ['2:5', 'Quien teme preguntar se queda sin aprender.', '¿Qué pregunta te has guardado?'],
  ['2:12', 'Lo del otro merece el mismo cuidado que lo tuyo.', '¿Qué puedes cuidar hoy que no es tuyo?'],
  ['2:15', 'El día es corto. No para angustiarse: para elegir.', '¿Qué es lo importante de hoy?'],
  ['2:16', 'No te toca terminarlo todo, pero sí tu parte.', '¿Cuál es tu parte de hoy, sin más?'],
  ['3:12', 'Recibir bien a la gente también se practica.', '¿A quién puedes recibir hoy con alegría?'],
  ['3:15', 'Dentro de lo que no eliges, siempre queda algo que sí.', '¿Qué sí está en tus manos hoy?'],
  ['4:1', 'Sabio, valiente, rico, respetable: aquí ninguna depende de ganarle a alguien.', '¿De quién puedes aprender algo hoy?'],
  ['4:2', 'Una buena acción abre la puerta a la siguiente.', '¿Cuál sería la primera, la más fácil?'],
  ['4:3', 'Nadie sobra y nada está de más.', '¿A quién has pasado por alto?'],
  ['4:12', 'El respeto va en todas direcciones, no sólo hacia arriba.', '¿A quién quieres tratar hoy con más honor?'],
  ['4:15', 'Saludar primero cuesta poco y cambia el día de alguien.', '¿A quién saludarás primero hoy?'],
  ['4:16', 'La vida como antesala: lo que haces aquí importa.', '¿Qué estás preparando con tus días?'],
  ['4:21', 'Envidia, codicia y ambición desgastan por dentro antes que por fuera.', '¿Con quién dejaste de compararte en paz?'],
  ['5:10', 'Dar sin llevar la cuenta, sin dejar de respetar lo ajeno.', '¿Qué puedes compartir hoy?'],
  ['5:17', 'Se puede discutir buscando la verdad y no la victoria.', '¿Qué desacuerdo puedes llevar mejor?'],
];
const QURAN_ROWS: Row[] = [
  ['1:1-7', 'Empezar pidiendo dirección es reconocer que no se camina a solas.', '¿En qué pides guía hoy?'],
  ['2:152-153', 'Recordar y agradecer van juntos, y la paciencia se apoya en la oración.', '¿Qué quieres agradecer antes de pedir?'],
  ['2:186', 'Cerca: no hace falta un gran momento para llamar.', '¿Qué quieres decir con tus propias palabras?'],
  ['2:286', 'Un consuelo para los días que pesan: no se te pide más de lo que puedes.', '¿Qué carga quieres nombrar en tu súplica?'],
  ['3:159', 'La firmeza no está peleada con la suavidad.', '¿Con quién puedes ser más compasivo?'],
  ['3:200', 'Paciencia y perseverancia: resistir un día más también cuenta.', '¿En qué necesitas perseverar?'],
  ['4:36', 'La adoración llega hasta la puerta del vecino.', '¿Qué bien puedes hacer cerca de ti?'],
  ['5:8', 'Ser justo también con quien no te cae bien.', '¿Dónde te cuesta ser imparcial?'],
  ['7:56', 'Invocar con temor y con esperanza, y cuidar lo que ya está en orden.', '¿Qué puedes cuidar hoy en lugar de romper?'],
  ['10:62', 'Una promesa para los días de tristeza.', '¿Qué tristeza quieres entregar?'],
  ['13:28', 'El sosiego llega recordando, no acumulando.', '¿Puedes guardar un minuto para el recuerdo?'],
  ['14:7', 'Agradecer abre los ojos a lo que ya se recibió.', '¿Qué recibiste hoy que no habías notado?'],
  ['16:90', 'Justicia, bien y familia, en la misma frase.', '¿Cuál de las tres te llama hoy?'],
  ['16:97', 'Una vida buena se promete a quien obra bien, sea hombre o mujer.', '¿Qué obra buena está a tu alcance?'],
  ['17:23-24', 'El cariño a los padres se nota en el tono de voz.', '¿Qué puedes decirles o pedir por ellos?'],
  ['20:114', 'Pedir conocimiento es una súplica corta que cabe en cualquier día.', '¿Qué quieres aprender?'],
  ['21:35', 'Lo bueno y lo difícil son prueba los dos.', '¿Qué te está enseñando este momento?'],
  ['25:63', 'Responder con paz es una fuerza tranquila.', '¿A qué provocación puedes contestar con paz?'],
  ['31:17-18', 'Paciencia en lo difícil y sencillez en el trato.', '¿Dónde puedes bajar la guardia?'],
  ['39:10', 'La paciencia tiene recompensa sin límite.', '¿Qué espera te está costando más?'],
  ['39:53', 'Nadie queda demasiado lejos para volver.', '¿Qué perdón necesitas pedir?'],
  ['41:34', 'Un gesto bueno puede cambiar una enemistad.', '¿Con quién quieres probarlo?'],
  ['49:10', 'Reconciliar a otros también es un acto de fe.', '¿Dónde puedes ayudar a que haya paz?'],
  ['49:11', 'La burla hiere y además se equivoca de persona.', '¿Qué palabra puedes cuidar hoy?'],
  ['49:13', 'Pueblos distintos para reconocerse, no para medirse.', '¿De quién distinto a ti puedes aprender?'],
  ['50:16', 'Más cerca que tú mismo: no hay que fingir nada.', '¿Qué puedes decir hoy con total sinceridad?'],
  ['55:60', 'Una pregunta que es también una invitación.', '¿A quién puedes devolverle un bien?'],
  ['93:1-11', 'Para quien se ha sentido abandonado.', '¿Cuándo saliste adelante antes?'],
  ['94:1-8', 'Lo repite dos veces: con la dificultad viene la facilidad.', '¿Qué pequeña facilidad ves ya?'],
  ['103:1-3', 'El tiempo se pierde a solas y se aprovecha acompañándose en la verdad y la paciencia.', '¿En qué quieres que se vaya tu día?'],
];
const DHP_ROWS: SenseRow[] = [
  ['1', 'La mente va por delante de todo: si se habla o se actúa con una mente turbia, el sufrimiento sigue como la rueda al animal que tira del carro.', 'Lo que haces empieza antes de hacerlo.', '¿Con qué mente empiezas hoy?'],
  ['2', 'La mente va por delante de todo: si se habla o se actúa con una mente clara, la felicidad acompaña como la sombra.', 'Una buena intención deja huella en todo lo que toca.', '¿Qué intención quieres llevar contigo?'],
  ['5', 'El odio nunca se apaga con odio en este mundo; se apaga sin odio. Es una ley antigua.', 'Dejar de alimentar un enojo no es perder.', '¿Qué enojo puedes dejar de alimentar?'],
  ['21', 'La atención es el camino hacia lo que no muere; el descuido, el camino de la muerte.', 'Estar presente es una forma de estar vivo.', '¿En qué momento de hoy quieres estar de verdad?'],
  ['25', 'Con esfuerzo, atención, disciplina y dominio propio, quien es sabio se hace una isla que ninguna inundación cubre.', 'Una costumbre pequeña también es tierra firme.', '¿Qué costumbre te sostiene?'],
  ['35', 'La mente es difícil de sujetar, ligera, va a donde quiere; es bueno entrenarla, porque una mente entrenada trae felicidad.', 'Que la mente se vaya no es fallar: volver es la práctica.', '¿Puedes volver a tu respiración ahora?'],
  ['50', 'No mires las faltas ajenas, lo que otros hicieron o dejaron de hacer; mira lo que tú hiciste y lo que no.', 'Mirarse con honestidad ocupa menos espacio que juzgar.', '¿Qué hiciste bien hoy y qué quedó pendiente?'],
  ['80', 'Quien riega conduce el agua, quien hace flechas las endereza, quien trabaja la madera le da forma; quien es sabio se trabaja a sí mismo.', 'Te estás formando un poco cada día.', '¿Qué parte de ti estás trabajando?'],
  ['81', 'Como una roca que el viento no mueve, el sabio no se altera ante la crítica ni el elogio.', 'Ni un aplauso ni un reproche dicen quién eres.', '¿Qué comentario puedes dejar pasar?'],
  ['100', 'Mejor que mil palabras vacías es una sola con sentido que, al oírla, da paz.', 'Una frase a tiempo basta.', '¿Qué palabra con sentido puedes decir hoy?'],
  ['103', 'Más que vencer a miles en batalla vale vencerse a uno mismo.', 'La victoria más útil casi nadie la ve.', '¿Qué impulso quieres observar sin obedecer?'],
  ['122', 'No desprecies el bien pequeño: gota a gota se llena el cántaro.', 'Poco y seguido llega lejos.', '¿Cuál será tu gota de hoy?'],
  ['160', 'Uno es su propio refugio: ¿quién más podría serlo? Con uno mismo bien entrenado se gana un refugio difícil de encontrar.', 'Pedir ayuda y hacerse cargo pueden ir juntos.', '¿Qué está en tus manos hoy?'],
  ['183', 'Evitar el mal, cultivar el bien y purificar la propia mente: esa es la enseñanza de los budas.', 'Tres líneas para toda una vida.', '¿Cuál de las tres te toca hoy?'],
  ['197', 'Qué felices vivimos sin odio entre quienes odian.', 'La calma de una persona también cambia un cuarto.', '¿Dónde puedes llevar calma?'],
  ['201', 'La victoria engendra enemistad y el vencido vive con dolor; quien está en paz duerme feliz, más allá de ganar o perder.', 'No todo necesita un ganador.', '¿Qué discusión puedes soltar?'],
  ['204', 'La salud es la mayor ganancia; la satisfacción, la mayor riqueza; la confianza, el mejor pariente; el nirvana, la mayor felicidad.', 'Quizá ya tienes parte de esa riqueza.', '¿Con qué te sientes satisfecho hoy?'],
  ['223', 'Vence el enojo con calma, la maldad con bondad, la avaricia con generosidad y la mentira con verdad.', 'Se responde mejor con lo contrario que con lo mismo.', '¿Cuál de estas cuatro necesitas?'],
  ['239', 'Poco a poco, momento a momento, quien es sabio limpia sus impurezas como el platero las de la plata.', 'No hay prisa en pulirse.', '¿Qué pequeño ajuste harás hoy?'],
  ['276', 'El esfuerzo te toca a ti: los budas sólo señalan el camino.', 'Nadie puede respirar por ti, y eso también es libertad.', '¿Qué paso es tuyo?'],
  ['354', 'El regalo de la enseñanza supera a todo regalo; su sabor, a todo sabor; su alegría, a toda alegría; y el fin del ansia vence todo sufrimiento.', 'Compartir algo que te hizo bien es un gran regalo.', '¿Qué enseñanza puedes compartir?'],
];
const SUTTA_ROWS: Row[] = [
  ['SN 36.6', 'El dolor es la primera flecha. Pelearse con él suele ser la segunda.', '¿Qué segunda flecha puedes dejar en el suelo?'],
  ['AN 8.6', 'Ganar, perder, gustar, no gustar: todo eso pasa.', '¿Qué está cambiando que quieres retener?'],
  ['AN 2.32', 'La gratitud no es un adorno: es parte de ser buena persona.', '¿A quién no le has dado las gracias?'],
  ['AN 2.33', 'Hay ayudas que nunca se terminan de pagar; se agradecen.', '¿Quién te mostró el mundo?'],
];
const GITA_ROWS: SenseRow[] = [
  ['2:14', 'El frío y el calor, el placer y el dolor llegan y se van; no son permanentes. Krishna le pide a Áryuna soportarlos.', 'Lo que hoy pesa también está de paso.', '¿Qué está de paso en tu vida?'],
  ['2:22', 'Como quien deja la ropa gastada y toma otra nueva, así el ser interior deja un cuerpo y toma otro.', 'Hay algo en ti que no envejece con lo que cambia.', '¿Qué has podido soltar?'],
  ['2:47', 'Tienes derecho a tu acción, no a sus frutos. No actúes sólo por el resultado ni te quedes sin actuar.', 'Haz bien tu parte y suelta el marcador.', '¿Qué harías hoy aunque nadie lo viera?'],
  ['2:48', 'Actúa con firmeza, sin apego, igual en el éxito y en el fracaso: a esa ecuanimidad se le llama yoga.', 'La calma no depende de que salga bien.', '¿Cómo quieres recibir el resultado de hoy?'],
  ['2:56', 'Sabio es quien no se quiebra en la pena ni se ata al placer, y está libre de apego, miedo y enojo.', 'Sentir no es lo mismo que dejarse arrastrar.', '¿Qué emoción puedes mirar sin seguirla?'],
  ['2:70', 'Los ríos entran al mar y el mar no se desborda; así encuentra paz quien recibe los deseos sin ir tras ellos.', 'Un deseo puede entrar y pasar.', '¿Qué deseo puedes dejar pasar hoy?'],
  ['3:19', 'Cumple siempre, sin apego, la acción que te corresponde: así se llega a lo más alto.', 'Lo que te toca, hecho con cuidado.', '¿Qué te toca hacer hoy?'],
  ['3:21', 'Lo que hace quien es ejemplo, los demás lo siguen.', 'Alguien aprende de ti sin decírtelo.', '¿Qué ejemplo quieres dar?'],
  ['3:35', 'Más vale el propio deber, aunque imperfecto, que el ajeno bien hecho.', 'Tu camino no necesita parecerse a otro.', '¿Qué camino ajeno puedes dejar de copiar?'],
  ['4:38', 'Nada purifica en este mundo como el conocimiento; quien madura en el yoga lo encuentra en sí mismo con el tiempo.', 'Entender también limpia.', '¿Qué has entendido últimamente?'],
  ['5:10', 'Quien actúa ofreciendo sus actos y sin apego no se mancha, como la hoja de loto en el agua.', 'Se puede estar en medio de todo sin empaparse de todo.', '¿Qué no es tuyo cargar?'],
  ['6:5', 'Que uno se eleve por sí mismo y no se hunda: uno mismo es su amigo y uno mismo es su enemigo.', 'Háblate como a alguien a quien quieres.', '¿Cómo te has hablado hoy?'],
  ['6:6', 'Para quien se ha dominado, su propio ser es un amigo; para quien no, actúa como enemigo.', 'La amistad contigo se construye.', '¿Qué gesto de amistad te debes?'],
  ['6:16', 'El yoga no es para quien come o duerme demasiado, ni para quien no come o no duerme.', 'El cuidado del cuerpo es parte del camino.', '¿Qué extremo puedes suavizar?'],
  ['6:17', 'Con medida en la comida, el descanso, el trabajo y el sueño, el yoga quita el sufrimiento.', 'La medida también es espiritual.', '¿Dónde te hace falta medida?'],
  ['6:26', 'Cada vez que la mente inquieta se va, hay que traerla de vuelta con dominio.', 'Volver mil veces es meditar mil veces.', '¿Puedes volver ahora, sin regañarte?'],
  ['6:35', 'La mente es inquieta y difícil de dominar, sin duda; pero se logra con práctica y desapego.', 'Hasta Áryuna se quejó de esto. Es normal.', '¿Qué práctica corta puedes sostener?'],
  ['9:22', 'A quienes me adoran con la mente puesta en mí, les doy lo que les falta y cuido lo que tienen, dice Krishna.', 'Confiar descansa.', '¿Qué quieres poner a su cuidado?'],
  ['9:26', 'Una hoja, una flor, un fruto o agua: lo que se ofrece con devoción es aceptado.', 'No hace falta mucho, hace falta cariño.', '¿Qué ofrenda sencilla harás hoy?'],
  ['9:27', 'Lo que hagas, comas, ofrezcas o des, hazlo como ofrenda.', 'Hasta lavar un plato puede ofrecerse.', '¿Qué tarea de hoy vas a ofrecer?'],
  ['10:20', 'Yo soy el ser que vive en el corazón de todos; soy el principio, el medio y el fin, dice Krishna.', 'Lo sagrado también está en la persona de enfrente.', '¿En quién te cuesta verlo?'],
  ['12:13', 'Quien no odia a ningún ser, es amable y compasivo, sin ego, ecuánime y paciente, así comienza el retrato del devoto querido.', 'La devoción se nota en el trato.', '¿Cuál de estas cualidades quieres practicar?'],
  ['12:15', 'Quien no perturba al mundo ni es perturbado por él, libre de euforia, enojo, miedo y ansiedad, es querido por Krishna.', 'Ser descanso para otros es un don.', '¿Para quién puedes ser descanso?'],
  ['17:15', 'Palabras que no hieren, verdaderas, amables y útiles, junto con el estudio: esa es la disciplina del habla.', 'Tres filtros antes de hablar.', '¿Qué frase pasaría los tres filtros?'],
];

const own = 'Traducción del sentido: VITASOUL';
const quran = (id: string, title: string, ref: string, source: string, latin?: string): FaithPrayer => ({ id, title, original: QURAN[ref]!.original, latin, text: QURAN[ref]!.text, notes: QURAN[ref]!.notes, source });


export const TRADITIONS: Record<Faith, Tradition> = {
  judio: {
    name: 'Judaísmo', about: 'Pirkei Avot, oraciones, Shabat y calendario hebreo', color: '#3c6e9f', lang: 'he', credit: 'Trad. Marcos Edery',
    reading: 'Enseñanza de los sabios', readings: AVOT_ROWS.map(([ref, reflection, question]) => ({ ...AVOT[ref]!, reflection, question })),
    prayers: [
      { id: 'mode', title: 'Modé aní, al despertar', original: 'מוֹדֶה אֲנִי לְפָנֶיךָ מֶלֶךְ חַי וְקַיָּם שֶׁהֶחֱזַרְתָּ בִּי נִשְׁמָתִי בְּחֶמְלָה, רַבָּה אֱמוּנָתֶךָ', latin: 'Modé (ella: modá) aní lefaneja, Mélej jai vekayam, shehejezarta bi nishmatí bejemlá, rabá emunateja.', sense: 'Te doy gracias, Rey vivo y eterno, porque me devolviste el alma con compasión; grande es tu fidelidad.', source: `Oración tradicional. ${own}` },
      { id: 'shema', title: 'Shemá Israel', original: TANAKH.shema, latin: 'Shemá Israel, Adonai Eloheinu, Adonai ejad.', sense: 'Escucha, Israel: Adonai es nuestro Dios, Adonai es uno.', source: `Deuteronomio 6:4. ${own}` },
      { id: 'veahavta', title: 'Veahavtá', original: TANAKH.ahavta, latin: 'Veahavtá et Adonai Eloheja, bejol levavjá uvejol nafshejá uvejol meodeja.', sense: 'Amarás a Adonai, tu Dios, con todo tu corazón, con toda tu alma y con todas tus fuerzas.', source: `Deuteronomio 6:5. ${own}` },
      { id: 'salmo121', title: 'Salmo 121, comienzo', original: TANAKH.salmo121, latin: 'Shir lamaalot. Esá einai el heharim, meayin yavó ezrí. Ezrí meím Adonai, osé shamayim vaáretz.', sense: 'Levanto mis ojos a los montes: ¿de dónde vendrá mi ayuda? Mi ayuda viene de Adonai, que hizo el cielo y la tierra.', source: `Salmo 121:1-2. ${own}` },
      { id: 'velas', title: 'Velas de Shabat', original: 'בָּרוּךְ אַתָּה יְיָ אֱלֹהֵינוּ מֶלֶךְ הָעוֹלָם אֲשֶׁר קִדְּשָׁנוּ בְּמִצְוֹתָיו וְצִוָּנוּ לְהַדְלִיק נֵר שֶׁל שַׁבָּת', latin: 'Baruj Atá Adonai, Eloheinu Mélej haolam, asher kideshanu bemitzvotav vetzivanu lehadlik ner shel Shabat.', sense: 'Bendito eres, Adonai, Dios nuestro, Rey del universo, que nos santificaste con tus preceptos y nos mandaste encender la vela de Shabat.', source: `Bendición tradicional. ${own}` },
      { id: 'hamotzi', title: 'Hamotzí, antes del pan', original: 'בָּרוּךְ אַתָּה יְיָ אֱלֹהֵינוּ מֶלֶךְ הָעוֹלָם הַמּוֹצִיא לֶחֶם מִן הָאָרֶץ', latin: 'Baruj Atá Adonai, Eloheinu Mélej haolam, hamotzí léjem min haáretz.', sense: 'Bendito eres, Adonai, Dios nuestro, Rey del universo, que sacas el pan de la tierra.', source: `Bendición tradicional. ${own}` },
      { id: 'shehejeyanu', title: 'Shehejeyanu, por algo nuevo', original: 'בָּרוּךְ אַתָּה יְיָ אֱלֹהֵינוּ מֶלֶךְ הָעוֹלָם שֶׁהֶחֱיָנוּ וְקִיְּמָנוּ וְהִגִּיעָנוּ לַזְּמַן הַזֶּה', latin: 'Baruj Atá Adonai, Eloheinu Mélej haolam, shehejeyanu vekiyemanu vehiguianu lazmán hazé.', sense: 'Bendito eres, Adonai, Dios nuestro, Rey del universo, que nos diste vida, nos sostuviste y nos hiciste llegar a este momento.', source: `Bendición tradicional. ${own}` },
    ],
    night: 'Balance del alma', examen: [
      ['Detente', 'El jeshbón hanéfesh es la cuenta honesta del alma. Empieza sin prisa.'], ['Mira tus actos', '¿Qué hiciste hoy que te acercó a quien quieres ser? ¿Qué te alejó?'], ['Repara', 'Si heriste a alguien, piensa cómo vas a pedirle perdón a esa persona.'],
      ['Perdona', 'Suelta, si puedes, lo que alguien te hizo hoy.'], ['Shemá', 'Muchas personas cierran el día diciendo el Shemá. Está en tus oraciones.'],
    ],
    counts: [], feastNote: 'Comienzan al anochecer de la víspera. Fechas de la diáspora; las costumbres varían entre comunidades.',
    sources: 'Pirkei Avot: «Ritual de oraciones para todo el año», traducción de Marcos Edery, 1965 (CC-BY), y hebreo de la edición Romm, Vilna 1913, ambos en Sefaria.org. Textos bíblicos: Miqra según la Masora (CC-BY-SA), sin signos de cantilación.',
  },
  islam: {
    name: 'Islam', about: 'Corán, súplicas, tasbih, horas de oración y calendario', color: '#2f7a5f', lang: 'ar', credit: 'Trad. Isa García · QuranEnc.com v1.0.3',
    reading: 'Aleya de hoy', readings: QURAN_ROWS.map(([ref, reflection, question]) => ({ ...QURAN[ref]!, reflection, question })),
    prayers: [
      quran('fatiha', 'Al-Fátiha', '1:1-7', 'Corán 1:1-7', 'Bismi l-lāhi r-raḥmāni r-raḥīm. Al-ḥamdu li-l-lāhi rabbi l-ʿālamīn. Ar-raḥmāni r-raḥīm. Māliki yawmi d-dīn. Iyyāka naʿbudu wa-iyyāka nastaʿīn. Ihdinā ṣ-ṣirāṭa l-mustaqīm. Ṣirāṭa l-laḏīna anʿamta ʿalayhim, ġayri l-maġḍūbi ʿalayhim wa-lā ḍ-ḍāllīn.'),
      quran('kursi', 'Aleya del Trono', '2:255', 'Corán 2:255'), quran('rabbana', 'Súplica por esta vida y la otra', '2:201', 'Corán 2:201', 'Rabbanā ātinā fī d-dunyā ḥasanatan wa-fī l-āḫirati ḥasanatan wa-qinā ʿaḏāba n-nār.'), quran('carga', 'Súplica cuando algo pesa', '2:286', 'Corán 2:286'),
      quran('ijlas', 'Al-Ijlás', '112:1-4', 'Corán 112', 'Qul huwa l-lāhu aḥad. Allāhu ṣ-ṣamad. Lam yalid wa-lam yūlad. Wa-lam yakun lahu kufuwan aḥad.'),
      quran('falaq', 'Al-Fálaq', '113:1-5', 'Corán 113', 'Qul aʿūḏu bi-rabbi l-falaq. Min šarri mā ḫalaq. Wa-min šarri ġāsiqin iḏā waqab. Wa-min šarri n-naffāṯāti fī l-ʿuqad. Wa-min šarri ḥāsidin iḏā ḥasad.'),
      quran('nas', 'An-Nás', '114:1-6', 'Corán 114', 'Qul aʿūḏu bi-rabbi n-nās. Maliki n-nās. Ilāhi n-nās. Min šarri l-waswāsi l-ḫannās. Al-laḏī yuwaswisu fī ṣudūri n-nās. Mina l-ǧinnati wa-n-nās.'),
    ],
    night: 'Antes de dormir', examen: [
      ['Agradece', 'Di al-hamdu lil-lah por lo que recibiste hoy, también por lo que no esperabas.'], ['Muhásaba', 'Pídete cuentas con honestidad: qué hiciste por Dios y por los demás, y qué faltó.'], ['Pide perdón', 'Di astágfiru l-lah y decide qué vas a reparar mañana.'],
      ['Perdona', 'No te lleves a la cama lo que puedas perdonar.'], ['Recita', 'Es costumbre recitar la Aleya del Trono y las tres últimas suras. Están en tus oraciones.'],
    ],
    counts: [{ title: 'Tasbih', about: '33, 33 y 34, como después de la oración (Sahih Muslim 596)', rounds: [
      { text: 'سُبْحَانَ ٱللَّٰه', latin: 'Subhán Al-lah', sense: 'Gloria a Dios', many: 33 }, { text: 'ٱلْحَمْدُ لِلَّٰه', latin: 'Al-hamdu lil-lah', sense: 'Alabado sea Dios', many: 33 }, { text: 'ٱللَّٰهُ أَكْبَر', latin: 'Al-lahu ákbar', sense: 'Dios es el más grande', many: 34 }] },
    { title: 'Istigfar', about: 'Pedir perdón 100 veces', rounds: [{ text: 'أَسْتَغْفِرُ ٱللَّٰه', latin: 'Astágfiru l-lah', sense: 'Pido perdón a Dios', many: 100 }] }],
    feastNote: 'Según el calendario Umm al-Qura. Empiezan al anochecer de la víspera y pueden cambiar un día con el avistamiento de la luna: confirma con tu mezquita. No todas las comunidades celebran las mismas fechas.',
    sources: 'Corán: texto árabe y traducción al español de Isa García, QuranEnc.com, versión 1.0.3, sin cambios. El calendario sigue a Umm al-Qura.',
  },
  budista: {
    name: 'Budismo', about: 'Dhammapada, refugios, metta y mala de 108', color: '#b5752a', lang: 'pi', credit: '',
    reading: 'Enseñanza de hoy', readings: [
      ...SUTTA_ROWS.map(([ref, reflection, question]) => ({ ...SUTTAS[ref]!, name: `${SUTTAS[ref]!.name} · Magga Traducciones`, reflection, question })),
      ...DHP_ROWS.map(([ref, sense, reflection, question]) => ({ name: `Dhammapada ${ref}`, original: DHAMMAPADA[Number(ref)]!, sense, reflection, question })),
    ],
    prayers: [
      { id: 'namo', title: 'Homenaje al Buda', original: 'Namo tassa bhagavato arahato sammāsambuddhassa', sense: 'Homenaje al Bienaventurado, el Digno, el perfectamente Despierto. Se dice tres veces.', source: `Fórmula tradicional en pali. ${own}` },
      { id: 'refugios', title: 'Los tres refugios', original: 'Buddhaṁ saraṇaṁ gacchāmi. Dhammaṁ saraṇaṁ gacchāmi. Saṅghaṁ saraṇaṁ gacchāmi.', sense: 'Voy al Buda como refugio. Voy al Dhamma como refugio. Voy a la Sangha como refugio.', source: `Khuddakapāṭha 1. ${own}` },
      { id: 'preceptos', title: 'Los cinco preceptos', original: 'Pāṇātipātā veramaṇī sikkhāpadaṁ samādiyāmi. Adinnādānā veramaṇī sikkhāpadaṁ samādiyāmi. Kāmesumicchācārā veramaṇī sikkhāpadaṁ samādiyāmi. Musāvādā veramaṇī sikkhāpadaṁ samādiyāmi. Surāmerayamajjapamādaṭṭhānā veramaṇī sikkhāpadaṁ samādiyāmi.', sense: 'Me entreno en no quitar la vida, no tomar lo que no me dan, no tener una conducta sexual que dañe, no mentir y no consumir lo que nubla la mente.', source: `Fórmula tradicional en pali. ${own}` },
      { id: 'metta', title: 'Metta, amor sin medida', original: METTA, sense: 'Como una madre protege con su vida a su único hijo, así cultiva un corazón sin límites hacia todos los seres.', source: `Sutta Nipāta 1.8. ${own}` },
      { id: 'seres', title: 'Que todos los seres sean felices', original: 'Sabbasattā bhavantu sukhitattā', sense: 'Que todos los seres vivan felices.', source: `Sutta Nipāta 1.8. ${own}` },
    ],
    night: 'Revisa y suelta', examen: [
      ['Siéntate un momento', 'Siente tres respiraciones completas, sin cambiarlas.'], ['Mira tus actos', 'De lo que hiciste, dijiste y pensaste hoy: ¿qué ayudó y qué dañó?'], ['Reconoce sin castigarte', 'Ver el error ya es parte de entrenarse. Decide qué harás distinto.'],
      ['Alégrate', 'Recuerda un bien que hiciste o que viste hacer.'], ['Desea el bien', 'Para ti, para alguien querido, para alguien difícil y para todos los seres.'],
    ],
    counts: [
      { title: 'Om mani padme hum', about: 'Mala de 108 · tradición tibetana', rounds: [{ text: 'ༀ་མ་ཎི་པདྨེ་ཧཱུྃ', latin: 'Om mani padme hum', sense: 'Mantra de la compasión, de Avalokiteshvara', many: 108 }] },
      { title: 'Nembutsu', about: 'Mala de 108 · tradición de la Tierra Pura', rounds: [{ text: '南無阿弥陀仏', latin: 'Namu Amida Butsu', sense: 'Me confío al Buda Amida', many: 108 }] },
      { title: 'Metta', about: '108 buenos deseos', rounds: [{ text: 'Sabbasattā bhavantu sukhitattā', latin: '', sense: 'Que todos los seres vivan felices', many: 108 }] },
    ],
    feastNote: 'Las de luna siguen el calendario tailandés de 2027; otros países y escuelas celebran en otra fecha. Confirma con tu centro.',
    sources: 'Dhammapada en pali: edición Mahāsaṅgīti. Suttas en español: Magga Traducciones. Ambos de SuttaCentral.net (CC0). Lo marcado «En nuestras palabras» es el sentido del verso escrito por VITASOUL, no una traducción publicada.',
  },
  hindu: {
    name: 'Hinduismo', about: 'Bhagavad Gita, mantras, japa de 108 y festividades', color: '#b4532f', lang: 'sa', credit: '',
    reading: 'Verso de hoy', readings: GITA_ROWS.map(([ref, sense, reflection, question]) => ({ ...GITA[ref]!, sense, reflection, question })),
    prayers: [
      { id: 'gayatri', title: 'Gayatri', original: 'ॐ भूर्भुवः स्वः । तत्सवितुर्वरेण्यं भर्गो देवस्य धीमहि । धियो यो नः प्रचोदयात् ॥', latin: 'Om bhūr bhuvaḥ svaḥ, tat savitur vareṇyaṁ, bhargo devasya dhīmahi, dhiyo yo naḥ pracodayāt.', sense: 'Meditamos en la luz adorable del divino Savitar; que ella ilumine nuestro entendimiento.', source: `Rig Veda 3.62.10. ${own}` },
      { id: 'asato', title: 'De la oscuridad a la luz', original: 'ॐ असतो मा सद्गमय । तमसो मा ज्योतिर्गमय । मृत्योर्मामृतं गमय ॥', latin: 'Om asato mā sad gamaya, tamaso mā jyotir gamaya, mṛtyor mā amṛtaṁ gamaya.', sense: 'Llévame de lo irreal a lo real, de la oscuridad a la luz, de la muerte a la inmortalidad.', source: `Brihadaranyaka Upanishad 1.3.28. ${own}` },
      { id: 'saha', title: 'Para estudiar o trabajar juntos', original: 'ॐ सह नाववतु । सह नौ भुनक्तु । सह वीर्यं करवावहै । तेजस्वि नावधीतमस्तु मा विद्विषावहै । ॐ शान्तिः शान्तिः शान्तिः ॥', latin: 'Om saha nāv avatu, saha nau bhunaktu, saha vīryaṁ karavāvahai, tejasvi nāv adhītam astu mā vidviṣāvahai. Om śāntiḥ śāntiḥ śāntiḥ.', sense: 'Que nos proteja y nos sostenga a ambos; que trabajemos con vigor, que nuestro estudio dé luz y que no haya enemistad entre nosotros. Paz, paz, paz.', source: `Invocación de paz, Taittiriya Upanishad. ${own}` },
      { id: 'tryambakam', title: 'Maha Mrityunjaya', original: 'ॐ त्र्यम्बकं यजामहे सुगन्धिं पुष्टिवर्धनम् । उर्वारुकमिव बन्धनान्मृत्योर्मुक्षीय माऽमृतात् ॥', latin: 'Om tryambakaṁ yajāmahe sugandhiṁ puṣṭivardhanam, urvārukam iva bandhanān mṛtyor mukṣīya mā’mṛtāt.', sense: 'Adoramos al de tres ojos, fragante, que nutre la vida. Que nos libere de la muerte como el fruto maduro se suelta de su tallo, pero no de la inmortalidad.', source: `Rig Veda 7.59.12. ${own}` },
    ],
    night: 'Ofrece tu día', examen: [
      ['Aquieta', 'Siéntate con la espalda cómoda y deja que la respiración se haga lenta.'], ['Agradece', 'A quien te dio de comer, a quien te enseñó, a quien te acompañó hoy.'], ['Mira con honestidad', '¿Actuaste según tu dharma? ¿Dónde te ganó el apego o el enojo?'],
      ['Ofrece', 'Entrega lo que hiciste y también lo que no salió: ya no es tuyo cargarlo.'], ['Repite un mantra', 'El que te acompañe, en voz baja, hasta que llegue el descanso.'],
    ],
    counts: [
      { title: 'Om', about: 'Japa de 108', rounds: [{ text: 'ॐ', latin: 'Om', sense: 'La sílaba sagrada', many: 108 }] },
      { title: 'Om Namah Shivaya', about: 'Japa de 108 · Shiva', rounds: [{ text: 'ॐ नमः शिवाय', latin: 'Om namaḥ śivāya', sense: 'Reverencia a Shiva', many: 108 }] },
      { title: 'Hare Krishna', about: 'Japa de 108 · Krishna', rounds: [{ text: 'हरे कृष्ण हरे कृष्ण कृष्ण कृष्ण हरे हरे । हरे राम हरे राम राम राम हरे हरे ॥', latin: 'Hare Krishna Hare Krishna, Krishna Krishna Hare Hare, Hare Rama Hare Rama, Rama Rama Hare Hare', sense: 'Canto de los nombres de Dios', many: 108 }] },
    ],
    feastNote: 'Fechas de la India. En América pueden caer un día antes, y cada región y tradición celebra distinto: confirma con tu templo.',
    sources: 'Bhagavad Gita en sánscrito: proyecto gita/gita, dominio público. Mantras de los Vedas y las Upanishads. Lo marcado «En nuestras palabras» es el sentido del verso escrito por VITASOUL, no una traducción publicada.',
  },
};
export const readingFor = (day: string, faith: Faith): Reading => { const list = TRADITIONS[faith].readings; return list[Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % list.length]!; };
