/** Textos propios sin religión. Cada par es [español, inglés]. */
export type Pair = [string, string];

/** Reflexión del día: idea y pregunta. */
export const REFLECTIONS: Array<[Pair, Pair]> = [
  [['No necesitas resolver todo hoy. Basta con dar el siguiente paso.', 'You don’t have to solve everything today. The next step is enough.'], ['¿Cuál es tu siguiente paso?', 'What is your next step?']],
  [['El descanso no es un premio por terminar: es parte del camino.', 'Rest is not a prize for finishing: it is part of the way.'], ['¿Dónde puedes descansar un poco hoy?', 'Where can you rest a little today?']],
  [['Lo que agradeces deja de pasar desapercibido.', 'What you are grateful for stops going unnoticed.'], ['¿Qué cosa pequeña hizo mejor tu día de ayer?', 'What small thing made yesterday better?']],
  [['Hay cosas que dependen de ti y cosas que no. La calma empieza al distinguirlas.', 'Some things depend on you and some don’t. Calm begins by telling them apart.'], ['¿Qué preocupación de hoy puedes soltar porque no está en tus manos?', 'Which worry can you let go of because it is not in your hands?']],
  [['Escuchar sin preparar la respuesta es una forma de regalo.', 'Listening without preparing your answer is a kind of gift.'], ['¿A quién puedes escuchar con atención hoy?', 'Who can you really listen to today?']],
  [['Equivocarte te da información, no una sentencia.', 'A mistake gives you information, not a verdict.'], ['¿Qué te enseñó un error reciente?', 'What did a recent mistake teach you?']],
  [['Háblate como le hablarías a alguien que quieres.', 'Speak to yourself as you would to someone you love.'], ['¿Qué te dirías hoy con amabilidad?', 'What kind thing would you tell yourself today?']],
  [['La paciencia no es quedarse quieto: es avanzar sin maltratarte.', 'Patience is not standing still: it is moving forward without hurting yourself.'], ['¿En qué necesitas darte más tiempo?', 'Where do you need to give yourself more time?']],
  [['Una conversación pendiente suele pesar más que tenerla.', 'A conversation you are avoiding usually weighs more than having it.'], ['¿Con quién te falta hablar?', 'Who do you still need to talk to?']],
  [['Lo que haces todos los días te forma más que lo que haces una vez.', 'What you do every day shapes you more than what you do once.'], ['¿Qué hábito pequeño quieres cuidar?', 'Which small habit do you want to look after?']],
  [['Pedir ayuda también es una forma de fortaleza.', 'Asking for help is also a form of strength.'], ['¿En qué te vendría bien una mano?', 'Where could you use a hand?']],
  [['No todo momento libre necesita llenarse.', 'Not every free moment needs filling.'], ['¿Puedes dejar cinco minutos sin pantalla?', 'Can you leave five minutes without a screen?']],
  [['Compararte con el día bueno de otra persona siempre sale mal.', 'Comparing yourself to someone else’s good day never ends well.'], ['¿En qué has avanzado respecto a ti?', 'Where have you grown compared with yourself?']],
  [['Perdonar no borra lo ocurrido; te quita el peso de cargarlo a diario.', 'Forgiving doesn’t erase what happened; it takes away the weight of carrying it daily.'], ['¿Qué carga quisieras aligerar?', 'Which load would you like to lighten?']],
  [['Hacer una sola cosa a la vez es un descanso en sí mismo.', 'Doing one thing at a time is a rest in itself.'], ['¿Qué merece hoy toda tu atención?', 'What deserves your full attention today?']],
  [['El cuerpo avisa antes que las palabras.', 'The body speaks before words do.'], ['¿Dónde notas tensión ahora mismo?', 'Where do you feel tension right now?']],
  [['Decir que no a tiempo cuida los sí que de verdad importan.', 'Saying no in time protects the yeses that matter.'], ['¿A qué conviene decir que no?', 'What is worth saying no to?']],
  [['Un día difícil no define una vida difícil.', 'A hard day does not make a hard life.'], ['¿Qué sigue en pie a pesar de todo?', 'What is still standing despite everything?']],
  [['La alegría también se practica: notándola cuando llega.', 'Joy can be practised too: by noticing it when it comes.'], ['¿Qué te hizo sonreír hace poco?', 'What made you smile recently?']],
  [['Lo que das sin que te lo pidan suele quedarse más.', 'What you give without being asked tends to last.'], ['¿Qué pequeño gesto puedes hacer hoy?', 'What small gesture can you make today?']],
  [['Tus razones importan más que tu prisa.', 'Your reasons matter more than your hurry.'], ['¿Para qué haces lo que vas a hacer hoy?', 'What are today’s tasks for?']],
  [['Terminar algo imperfecto enseña más que planear algo perfecto.', 'Finishing something imperfect teaches more than planning something perfect.'], ['¿Qué puedes dar por terminado?', 'What can you call done?']],
];

export const PROMPTS: Record<'gratitud' | 'intencion' | 'reflexion' | 'oracion' | 'libre', Pair[]> = {
  gratitud: [['¿Qué agradeces hoy?', 'What are you grateful for today?'], ['¿Quién te ayudó hace poco?', 'Who helped you recently?'], ['¿Qué parte de tu cuerpo te sirvió bien hoy?', 'Which part of your body served you well today?'], ['¿Qué comodidad sueles dar por hecha?', 'Which comfort do you take for granted?'], ['¿Qué quieres recordar de hoy?', 'What do you want to remember about today?']],
  intencion: [['¿Cuál es tu intención para hoy?', 'What is your intention for today?'], ['¿Cómo quieres tratar a la gente hoy?', 'How do you want to treat people today?'], ['¿Qué sería suficiente para mañana?', 'What would be enough for tomorrow?'], ['¿Qué necesitas para descansar mejor?', 'What do you need to rest better?'], ['¿Qué quieres cuidar esta semana?', 'What do you want to look after this week?']],
  reflexion: [['¿Qué aprendiste hoy?', 'What did you learn today?'], ['¿Qué te quitó energía y qué te la dio?', 'What drained you and what energised you?'], ['¿Qué harías distinto?', 'What would you do differently?'], ['¿Qué te preocupa y qué puedes hacer al respecto?', 'What worries you and what can you do about it?'], ['¿De qué te sientes en paz?', 'What are you at peace with?']],
  oracion: [['¿Por quién quieres pedir?', 'Who do you want to pray for?'], ['¿Qué quieres agradecer en tu oración?', 'What do you want to give thanks for?'], ['¿Qué quieres poner en manos de Dios?', 'What do you want to place in God’s hands?'], ['¿De qué quieres pedir perdón?', 'What would you like to ask forgiveness for?'], ['¿Qué escuchaste hoy en silencio?', 'What did you hear in silence today?']],
  libre: [['Escribe lo que quieras.', 'Write whatever you like.']],
};

/** Guías cortas de pausa: cada paso es [segundos, texto]. */
export const PAUSES: Array<{ id: string; title: Pair; steps: Array<[number, Pair]> }> = [
  { id: 'escaneo', title: ['Recorrer el cuerpo', 'Body scan'], steps: [
    [20, ['Acomódate y deja que tus ojos descansen.', 'Settle in and let your eyes rest.']],
    [30, ['Nota tus pies y tus piernas. No hace falta cambiar nada.', 'Notice your feet and legs. Nothing needs to change.']],
    [30, ['Sube al abdomen y al pecho. Siente cómo se mueven al respirar.', 'Move up to your belly and chest. Feel them move as you breathe.']],
    [30, ['Deja caer los hombros. Afloja las manos.', 'Let your shoulders drop. Soften your hands.']],
    [30, ['Relaja la mandíbula, la frente y los ojos.', 'Relax your jaw, forehead and eyes.']],
    [20, ['Quédate un momento así y vuelve cuando quieras.', 'Stay like this for a moment and come back when you like.']],
  ] },
  { id: 'sentidos', title: ['Volver al presente', 'Back to the present'], steps: [
    [25, ['Mira cinco cosas a tu alrededor.', 'Look at five things around you.']],
    [25, ['Toca cuatro cosas y nota su textura.', 'Touch four things and notice their texture.']],
    [25, ['Escucha tres sonidos distintos.', 'Listen for three different sounds.']],
    [20, ['Busca dos olores, aunque sean muy leves.', 'Find two smells, however faint.']],
    [20, ['Nota un sabor. Ya estás aquí.', 'Notice one taste. You are here.']],
  ] },
  { id: 'amable', title: ['Buenos deseos', 'Kind wishes'], steps: [
    [20, ['Respira a tu ritmo.', 'Breathe at your own pace.']],
    [35, ['Piensa en alguien que quieres. Deséale paz y salud.', 'Think of someone you love. Wish them peace and health.']],
    [35, ['Ahora deséate lo mismo, sin condiciones.', 'Now wish the same for yourself, without conditions.']],
    [35, ['Piensa en alguien que ves poco. Deséale que esté bien.', 'Think of someone you rarely see. Wish them well.']],
    [25, ['Extiende ese deseo a quien lo necesite hoy.', 'Extend that wish to whoever needs it today.']],
  ] },
];

/** Respiración cómoda: [inhalar, sostener, soltar, pausa] en segundos. Sin retenciones largas ni ritmos forzados. */
export const BREATHS: Array<{ id: string; title: Pair; about: Pair; beat: [number, number, number, number] }> = [
  { id: 'suave', title: ['Suave', 'Gentle'], about: ['Inhala 4, suelta 4', 'In 4, out 4'], beat: [4, 0, 4, 0] },
  { id: 'calma', title: ['Calma', 'Calm'], about: ['Inhala 4, suelta 6', 'In 4, out 6'], beat: [4, 0, 6, 0] },
  { id: 'cuadro', title: ['Cuadrada', 'Box breathing'], about: ['Cuatro tiempos de 3', 'Four counts of 3'], beat: [3, 3, 3, 3] },
  { id: 'lenta', title: ['Lenta', 'Slow'], about: ['Inhala 5, suelta 7', 'In 5, out 7'], beat: [5, 0, 7, 0] },
];
