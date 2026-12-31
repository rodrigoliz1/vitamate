import type { GameId } from '@vitamate/domain';

/** Reglas con las que se juega aquí, en pocas líneas. */
export const HOOKS: Record<GameId, string> = {
  chess: 'Piensa dos jugadas adelante', checkers: 'Come, corona y corre', stars: 'Salta de lado a lado', domino: 'Doble seis, con manos o a puntos', cards: 'Quédate sin cartas y grita ¡VITA!', sudoku: 'Nueve números, una solución', crossword: 'Palabras que se cruzan',
};
export const RULES: Record<GameId, string[]> = {
  chess: ['Gana quien le da jaque mate al rey contrario.', 'Puedes enrocar, capturar al paso y convertir un peón al llegar al otro lado.', 'Es empate si alguien se queda sin jugadas sin estar en jaque, si la posición se repite tres veces, si pasan cincuenta jugadas sin avanzar o si no quedan piezas para dar mate.'],
  checkers: ['Las fichas avanzan en diagonal, una casilla a la vez.', 'Comer es obligatorio. Si puedes seguir comiendo con la misma ficha, sigues en el mismo turno.', 'Al llegar a la última fila se convierte en dama y corre por toda la diagonal, hacia adelante y hacia atrás.', 'Gana quien deja al otro lado sin fichas o sin jugadas.'],
  stars: ['Lleva tus diez canicas a la punta de enfrente antes que la otra persona.', 'Mueve una canica a un hueco vecino, o salta sobre otra, tuya o ajena, a un hueco libre.', 'Los saltos se encadenan: puedes dar varios en el mismo turno.', 'Una canica que ya llegó a la meta puede acomodarse, pero no salir.'],
  domino: ['Se juega con las 28 fichas del doble seis. Abre quien tenga la mula más alta.', 'Pon una ficha que coincida con una de las puntas. Si no tienes, roba; si ya no hay, pasas.', 'Gana la mano quien se queda sin fichas, o quien tenga menos puntos si el juego se cierra.', 'Quien gana suma los puntos que les quedaron a los demás. A puntos, se juegan varias manos hasta llegar a la meta.'],
  cards: ['Pon una carta del mismo color, del mismo número o de la misma figura que la de arriba.', 'La pausa le quita el turno al siguiente, la media vuelta cambia el sentido y las de +2 y +4 hacen robar.', 'Los comodines van con todo y tú eliges el color.', 'Al quedarte con una carta toca ¡VITA! Si se te olvida y te cachan, robas dos.', 'Gana quien se queda sin cartas.'],
  sudoku: ['Cada fila, cada columna y cada cuadro lleva los números del 1 al 9, sin repetir.', 'Con «Notas» apuntas candidatos. Con «Errores» se marca lo que no va.', 'El tiempo corre desde que lo abres. Cada pista resta un poco de puntos.'],
  crossword: ['Toca una casilla para escribir. Tócala otra vez para cambiar entre horizontal y vertical.', '«Dar letra» descubre una casilla y resta un poco de puntos.', 'El tiempo corre desde que lo abres.'],
};
export const REASONS: Record<string, string> = { mate: 'Jaque mate', stalemate: 'Rey ahogado', repetition: 'La posición se repitió tres veces', fifty: 'Pasaron cincuenta jugadas sin avanzar', material: 'Ya no hay piezas para dar mate', captured: 'No quedan fichas', blocked: 'Se cerró el juego', home: 'Todas las canicas llegaron a la meta', limit: 'Se llegó al máximo de jugadas', empty: 'Mano vacía', score: 'Llegó a la meta de puntos', resigned: 'Alguien se rindió', timeout: 'Se acabó el tiempo para jugar' };
