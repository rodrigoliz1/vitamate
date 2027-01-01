/** Camino cristiano. Las oraciones son las tradicionales; las guías son propias. Todo pendiente de revisión antes de publicarse. */
export interface Prayer { id: string; title: string; text: string; source: string }
const tradition = 'Oración tradicional católica';
export const CATHOLIC_PRAYERS: Prayer[] = [
  { id: 'senal', title: 'Señal de la cruz', source: tradition, text: 'Por la señal de la santa cruz, de nuestros enemigos líbranos, Señor, Dios nuestro. En el nombre del Padre, y del Hijo, y del Espíritu Santo. Amén.' },
  { id: 'padre', title: 'Padre nuestro', source: tradition, text: 'Padre nuestro, que estás en el cielo, santificado sea tu Nombre; venga a nosotros tu reino; hágase tu voluntad en la tierra como en el cielo. Danos hoy nuestro pan de cada día; perdona nuestras ofensas, como también nosotros perdonamos a los que nos ofenden; no nos dejes caer en la tentación, y líbranos del mal. Amén.' },
  { id: 'ave', title: 'Ave María', source: tradition, text: 'Dios te salve, María, llena eres de gracia, el Señor es contigo. Bendita tú eres entre todas las mujeres, y bendito es el fruto de tu vientre, Jesús. Santa María, Madre de Dios, ruega por nosotros, pecadores, ahora y en la hora de nuestra muerte. Amén.' },
  { id: 'gloria', title: 'Gloria', source: tradition, text: 'Gloria al Padre, y al Hijo, y al Espíritu Santo. Como era en el principio, ahora y siempre, por los siglos de los siglos. Amén.' },
  { id: 'credo', title: 'Credo de los Apóstoles', source: tradition, text: 'Creo en Dios, Padre todopoderoso, creador del cielo y de la tierra. Creo en Jesucristo, su único Hijo, nuestro Señor, que fue concebido por obra y gracia del Espíritu Santo, nació de santa María Virgen, padeció bajo el poder de Poncio Pilato, fue crucificado, muerto y sepultado, descendió a los infiernos, al tercer día resucitó de entre los muertos, subió a los cielos y está sentado a la derecha de Dios, Padre todopoderoso. Desde allí ha de venir a juzgar a vivos y muertos. Creo en el Espíritu Santo, la santa Iglesia católica, la comunión de los santos, el perdón de los pecados, la resurrección de la carne y la vida eterna. Amén.' },
  { id: 'contricion', title: 'Acto de contrición', source: tradition, text: 'Señor mío Jesucristo, Dios y hombre verdadero, Creador, Padre y Redentor mío; por ser tú quien eres, bondad infinita, y porque te amo sobre todas las cosas, me pesa de todo corazón haberte ofendido. Propongo firmemente nunca más pecar, confesarme y cumplir la penitencia que me fuere impuesta. Amén.' },
  { id: 'angel', title: 'Ángel de mi guarda', source: tradition, text: 'Ángel de mi guarda, dulce compañía, no me desampares ni de noche ni de día. No me dejes solo, que me perdería. Amén.' },
  { id: 'salve', title: 'La Salve', source: tradition, text: 'Dios te salve, Reina y Madre de misericordia, vida, dulzura y esperanza nuestra; Dios te salve. A ti llamamos los desterrados hijos de Eva; a ti suspiramos, gimiendo y llorando en este valle de lágrimas. Ea, pues, Señora, abogada nuestra, vuelve a nosotros esos tus ojos misericordiosos; y después de este destierro, muéstranos a Jesús, fruto bendito de tu vientre. ¡Oh clementísima, oh piadosa, oh dulce Virgen María!' },
];

export interface Mystery { name: string; ref: string | null }
export type MysterySet = 'gozosos' | 'dolorosos' | 'gloriosos' | 'luminosos';
export const MYSTERIES: Record<MysterySet, { name: string; list: Mystery[] }> = {
  gozosos: { name: 'Misterios gozosos', list: [{ name: 'La Anunciación', ref: 'LUK 1:30-31' }, { name: 'La Visitación', ref: 'LUK 1:41-42' }, { name: 'El Nacimiento de Jesús', ref: 'LUK 2:10-11' }, { name: 'La Presentación en el templo', ref: 'LUK 2:22' }, { name: 'El Niño perdido y hallado', ref: 'LUK 2:46-47' }] },
  dolorosos: { name: 'Misterios dolorosos', list: [{ name: 'La oración en el huerto', ref: 'LUK 22:42' }, { name: 'La flagelación', ref: 'JOH 19:1' }, { name: 'La coronación de espinas', ref: 'MAT 27:29' }, { name: 'Jesús con la cruz a cuestas', ref: 'JOH 19:17' }, { name: 'La crucifixión y muerte', ref: 'LUK 23:46' }] },
  gloriosos: { name: 'Misterios gloriosos', list: [{ name: 'La Resurrección', ref: 'MAT 28:5-6' }, { name: 'La Ascensión', ref: 'ACT 1:9' }, { name: 'La venida del Espíritu Santo', ref: 'ACT 2:4' }, { name: 'La Asunción de María', ref: null }, { name: 'La Coronación de María', ref: 'REV 12:1' }] },
  luminosos: { name: 'Misterios luminosos', list: [{ name: 'El Bautismo de Jesús', ref: 'MAT 3:17' }, { name: 'Las bodas de Caná', ref: 'JOH 2:5' }, { name: 'El anuncio del Reino', ref: 'MAR 1:15' }, { name: 'La Transfiguración', ref: 'MAT 17:2' }, { name: 'La institución de la Eucaristía', ref: 'MAT 26:26' }] },
};
/** Costumbre actual: gozosos lunes y sábado, dolorosos martes y viernes, gloriosos miércoles y domingo, luminosos jueves. */
export const mysteriesFor = (weekday: number): MysterySet => (['gloriosos', 'gozosos', 'dolorosos', 'gloriosos', 'luminosos', 'dolorosos', 'gozosos'] as const)[weekday]!;

/** Guías para cerrar el día: cada paso es [título, indicación]. Redacción propia. */
export const EXAMEN: Record<'catolico' | 'cristiano', Array<[string, string]>> = {
  catolico: [
    ['Ponte en presencia de Dios', 'Haz silencio. Recuerda que te mira con amor, no con reproche.'],
    ['Agradece', 'Recorre el día de la mañana a la noche y detente en lo que recibiste.'],
    ['Pide luz', 'Pide al Espíritu Santo ver tu día con verdad y sin miedo.'],
    ['Revisa', '¿Cuándo te acercaste a Dios y a los demás? ¿Cuándo te alejaste?'],
    ['Pide perdón y mira a mañana', 'Entrega lo que no salió bien y elige un propósito pequeño. Puedes terminar con el Acto de contrición.'],
  ],
  cristiano: [
    ['Adora', 'Empieza por quién es Dios, no por lo que necesitas.'],
    ['Confiesa', 'Habla con sinceridad de lo que no estuvo bien hoy.'],
    ['Agradece', 'Nombra tres cosas concretas que recibiste.'],
    ['Pide', 'Presenta tus necesidades y las de alguien más.'],
    ['Descansa', 'Deja el día en sus manos y vete a dormir en paz.'],
  ],
};
export const EVANGELICAL_TEXTS = ['MAT 6:9-13', 'PSA 23:1-6', 'PSA 4:8'];
