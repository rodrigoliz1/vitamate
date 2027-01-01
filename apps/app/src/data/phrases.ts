/** Frases del día: refranes populares y frases propias. Sin autores, para no atribuir nada a quien no lo dijo. */
const LINES = `
Roma no se construyó en un día.|Rome wasn't built in a day.
Lo que siembres hoy, cosecharás mañana.|What you plant today, you harvest tomorrow.
Tu resultado es la mezcla de tu esfuerzo y tu constancia.|Your result is effort mixed with consistency.
Todo lo bueno toma tiempo.|Good things take time.
Poco a poco se llega lejos.|Little by little, you go far.
Un paso hoy vale más que diez planes para mañana.|One step today beats ten plans for tomorrow.
Gota a gota, el agua perfora la piedra.|Drop by drop, water wears through stone.
No tienes que hacerlo perfecto. Tienes que hacerlo.|It doesn't have to be perfect. It has to be done.
La disciplina te lleva cuando la motivación se queda dormida.|Discipline carries you when motivation sleeps in.
El que persevera, alcanza.|Those who persevere, succeed.
Descansar también es avanzar.|Resting is progress too.
Hoy es un buen día para empezar de nuevo.|Today is a good day to start again.
Compárate con quien eras ayer.|Compare yourself with who you were yesterday.
Cada repetición cuenta, también la que nadie ve.|Every rep counts, even the one nobody sees.
Despacio, que llevo prisa.|Slow down, I'm in a hurry.
Después de la tormenta siempre llega la calma.|After the storm comes the calm.
Lo difícil de hoy será tu calentamiento de mañana.|What is hard today will be your warm-up tomorrow.
Un mal día no borra un buen camino.|One bad day doesn't erase a good path.
El mejor momento para empezar fue ayer; el segundo mejor es hoy.|The best time to start was yesterday; the second best is today.
Grano a grano, la gallina llena el buche.|Grain by grain, the hen fills her belly.
Si te cansas, aprende a descansar, no a rendirte.|If you get tired, learn to rest, not to quit.
Las raíces crecen en silencio antes de que se vea el árbol.|Roots grow quietly long before the tree shows.
Haz hoy algo que tu yo de mañana agradezca.|Do something today that tomorrow's you will thank you for.
Más vale paso que dure y no trote que canse.|A steady walk beats a tiring trot.
No cuentes los días; haz que los días cuenten.|Don't count the days; make the days count.
Querer es poder.|Where there's a will, there's a way.
El progreso casi nunca hace ruido.|Progress rarely makes noise.
La constancia le gana al talento que no practica.|Consistency beats talent that doesn't practice.
Cae siete veces, levántate ocho.|Fall seven times, stand up eight.
Cuida tu cuerpo: es la casa donde vives siempre.|Look after your body: it's the home you never move out of.
Un hábito pequeño, repetido, cambia una vida.|A small habit, repeated, changes a life.
No hay atajo que lleve a un lugar que valga la pena.|No shortcut leads to a place worth reaching.
Respira. Una cosa a la vez.|Breathe. One thing at a time.
Al mal tiempo, buena cara.|Put on a brave face in bad weather.
Quien tiene un porqué encuentra el cómo.|Know your why and the how will show up.
Tu ritmo también es un buen ritmo.|Your pace is a good pace too.
La cima se alcanza mirando el siguiente paso.|You reach the top by watching the next step.
Lo que haces cada día pesa más que lo que haces de vez en cuando.|What you do daily outweighs what you do now and then.
Nunca es tarde para aprender.|It's never too late to learn.
Empieza con lo que tienes, donde estás.|Start with what you have, where you are.
No se trata de llegar primero, sino de no dejar de caminar.|It's not about arriving first, it's about not stopping.
A quien madruga, el día le rinde.|The early riser gets more out of the day.
Un vaso de agua, un paseo, una buena noche: así empieza todo.|A glass of water, a walk, a good night: that's how it starts.
Lo que no se empieza, no se termina.|What never starts never finishes.
El esfuerzo de hoy es la confianza de mañana.|Today's effort is tomorrow's confidence.
No esperes sentirte con ganas: las ganas llegan en el camino.|Don't wait to feel ready; that feeling joins you on the way.
Hasta el viaje más largo empieza con un paso.|Even the longest journey starts with one step.
Sé amable contigo: también estás aprendiendo.|Be kind to yourself: you're learning too.
La práctica hace al maestro.|Practice makes perfect.
Una semana mala no es una vida mala.|A bad week is not a bad life.
Si caíste ayer, levántate hoy.|If you fell yesterday, get up today.
Más vale tarde que nunca.|Better late than never.
Lo que riegas, crece.|What you water, grows.
No todo lo que cuenta se ve en la báscula.|Not everything that counts shows on the scale.
El secreto es volver, una y otra vez.|The secret is coming back, again and again.
Quien no arriesga, no gana.|Nothing ventured, nothing gained.
Hoy no tienes que poder con todo. Sólo con hoy.|You don't have to handle everything today. Just today.
Los grandes cambios empiezan en días normales.|Big changes start on ordinary days.
Mientras haya ganas, hay camino.|As long as there's desire, there's a way.
El orden de hoy es la calma de mañana.|Today's order is tomorrow's calm.
Cuando no puedas correr, camina. Cuando no puedas caminar, descansa y vuelve.|When you can't run, walk. When you can't walk, rest and come back.
Nadie se arrepiente de haberlo intentado.|Nobody regrets having tried.
La paciencia también es una fuerza.|Patience is a strength too.
Tus límites de hoy no son los de siempre.|Today's limits aren't forever.
Piedra sobre piedra se levanta una casa.|Stone upon stone, a house goes up.
Lo sencillo, hecho siempre, se vuelve extraordinario.|Simple things, done always, become extraordinary.
Mejor hecho que perfecto.|Done is better than perfect.
Agradece lo que tu cuerpo ya hace por ti.|Be grateful for what your body already does for you.
Un tropiezo no es una caída.|A stumble is not a fall.
El tiempo va a pasar de todos modos: úsalo a tu favor.|Time will pass anyway: put it to work for you.
Quien camina acompañado llega más lejos.|Those who walk together go further.
Hoy, un poco mejor que ayer. Con eso basta.|A little better than yesterday. That's enough.
No hay viento favorable para quien no sabe a dónde va.|No wind is fair for those who don't know where they're going.
Sonríe: ya empezaste.|Smile: you've already started.
La suerte suele encontrarte trabajando.|Luck tends to find you working.
Elige tu próximo paso, no toda la escalera.|Choose your next step, not the whole staircase.
Las mañanas también se entrenan.|Mornings take training too.
Lo que hoy te cuesta, mañana te sostiene.|What costs you today will hold you up tomorrow.
Poquito, pero diario.|A little, but daily.
No abandones por un mal capítulo: la historia sigue.|Don't quit over one bad chapter: the story goes on.
El camino se hace más corto cuando lo disfrutas.|The road feels shorter when you enjoy it.
Cada quien florece a su tiempo.|Everyone blooms in their own time.
Ya superaste días que creías imposibles.|You've already made it through days you thought impossible.
Dormir bien también es parte del plan.|Sleeping well is part of the plan too.
Una decisión buena jala a la siguiente.|One good choice pulls the next one along.
Si quieres llegar a la meta, no te detengas a mirar el reloj.|If you want to reach the finish, stop watching the clock.
Hoy puedes ser la razón por la que alguien más empiece.|Today you could be the reason someone else starts.
La fuerza no siempre grita; a veces dice «mañana lo intento otra vez».|Strength doesn't always shout; sometimes it says “I'll try again tomorrow”.
Barco parado no gana flete.|A docked ship earns no cargo.
Lo lograste antes. Lo vas a lograr otra vez.|You've done it before. You'll do it again.`.trim().split('\n').map((line) => line.split('|') as [string, string]);

export const PHRASES: ReadonlyArray<{ es: string; en: string }> = LINES.map(([es, en]) => ({ es, en }));
/** Una distinta cada día; no se repite hasta haberlas dicho todas. */
export function phraseFor(day: string): { es: string; en: string; index: number } {
  const count = PHRASES.length, step = [37, 41, 43].find((value) => count % value)!;
  const index = (Math.round(Date.parse(`${day}T12:00:00Z`) / 86_400_000) * step) % count;
  return { ...PHRASES[index], index };
}
