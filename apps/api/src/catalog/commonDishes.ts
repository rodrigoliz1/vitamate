/**
 * Platillos y bebidas que la gente registra por porción ("dos platos de
 * pozole"), no por gramos. Cada fila describe UNA porción habitual servida en
 * México. Son promedios de recetas caseras/fonda: siempre se muestran como
 * estimación editable, nunca como dato exacto.
 *
 * `pattern` se evalúa anclado contra el texto normalizado (sin acentos, sin
 * cantidad ni unidad). Si el usuario agrega algo que la fila no contempla, no
 * debe coincidir: es preferible estimarlo aparte que registrar otra comida.
 */
export interface CommonDish {
  id: string;
  name: string;
  pattern: RegExp;
  unit: string;
  grams: number;
  calories: number;
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
  /** Piezas que trae una "orden" cuando la porción base es una pieza. */
  piecesPerOrder?: number;
}

const dish = (
  id: string, name: string, pattern: string, unit: string, grams: number,
  calories: number, proteinG: number, carbohydratesG: number, fatG: number, piecesPerOrder?: number,
): CommonDish => ({ id, name, pattern: new RegExp(`^(?:${pattern})$`), unit, grams, calories, proteinG, carbohydratesG, fatG, piecesPerOrder });

const MEAT = '(?: (?:de )?(?:pollo|res|puerco|cerdo|carne|bistec|pastor|asada|carnitas|barbacoa|birria|chorizo|suadero|tripa|cochinita|cabeza|lengua|maciza|arrachera|longaniza|campechan[oa]s?))?';

export const commonDishes: CommonDish[] = [
  // Caldos y guisos
  dish('dish-pozole', 'Pozole', 'pozoles?(?: (?:rojo|verde|blanco))?(?: de (?:pollo|puerco|cerdo|res))?', 'plato', 500, 460, 30, 45, 17),
  dish('dish-menudo', 'Menudo', 'menudos?(?: (?:rojo|blanco))?|pancita', 'plato', 500, 350, 32, 24, 14),
  dish('dish-birria', 'Birria con consomé', 'birria(?: de (?:res|chivo|borrego))?', 'plato', 400, 480, 42, 8, 31),
  dish('dish-barbacoa', 'Barbacoa', 'barbacoa(?: de (?:res|borrego))?', 'porcion', 150, 330, 36, 1, 20),
  dish('dish-carnitas', 'Carnitas', 'carnitas', 'porcion', 150, 420, 36, 0, 30),
  dish('dish-caldo-pollo', 'Caldo de pollo con verduras', '(?:caldo|consome|sopa) de pollo(?: con verduras?)?|caldo tlalpeno', 'plato', 450, 280, 26, 24, 9),
  dish('dish-caldo-res', 'Caldo de res con verduras', '(?:caldo|cocido) de res|mole de olla|puchero', 'plato', 500, 360, 30, 28, 14),
  dish('dish-caldo-camaron', 'Caldo de camarón', '(?:caldo|sopa) de (?:camaron|mariscos)', 'plato', 450, 260, 28, 18, 8),
  dish('dish-sopa-tortilla', 'Sopa de tortilla', 'sopa (?:de tortilla|azteca)', 'plato', 350, 340, 10, 32, 19),
  dish('dish-sopa-pasta', 'Sopa de pasta', 'sopa(?: (?:de (?:pasta|fideos?|letras|municion|codito)|aguada))?|fideos?', 'plato', 300, 220, 6, 34, 7),
  dish('dish-sopa-verduras', 'Sopa de verduras', 'sopa de verduras?', 'plato', 300, 120, 4, 20, 3),
  dish('dish-sopa-lentejas', 'Sopa de lentejas', '(?:sopa de )?lentejas', 'plato', 300, 260, 16, 40, 4),
  dish('dish-mole', 'Pollo con mole', 'mole(?: (?:poblano|rojo|negro|verde))?(?: con pollo)?|(?:pollo|enmolado) (?:con|en) mole', 'plato', 300, 480, 36, 24, 27),
  dish('dish-chile-relleno', 'Chile relleno', 'chiles? rellenos?(?: de (?:queso|picadillo|carne))?', 'pieza', 200, 360, 16, 16, 26),
  dish('dish-chile-nogada', 'Chile en nogada', 'chiles? en nogada', 'pieza', 350, 650, 24, 48, 41),
  dish('dish-picadillo', 'Picadillo', 'picadillo(?: de res)?', 'porcion', 200, 320, 24, 16, 18),
  dish('dish-tinga', 'Tinga de pollo', 'tinga(?: de pollo)?', 'porcion', 180, 260, 26, 10, 13),
  dish('dish-cochinita', 'Cochinita pibil', 'cochinita(?: pibil)?', 'porcion', 150, 310, 30, 6, 18),
  dish('dish-milanesa', 'Milanesa empanizada', 'milanesas?(?: de (?:res|pollo|puerco|cerdo))?(?: empanizadas?)?', 'pieza', 150, 390, 32, 18, 21),
  dish('dish-arroz-pollo', 'Arroz con pollo', 'arroz con pollo', 'plato', 350, 520, 32, 60, 16),
  dish('dish-arroz-rojo', 'Arroz a la mexicana', 'arroz (?:rojo|a la mexicana|mexicano)', 'porcion', 150, 230, 4, 42, 5),
  dish('dish-frijoles-refritos', 'Frijoles refritos', 'frijoles refritos', 'porcion', 120, 200, 9, 25, 7),

  // Antojitos
  dish('dish-taco', 'Taco', `tac(?:o|os)${MEAT}(?: al pastor)?`, 'pieza', 100, 210, 12, 18, 10, 4),
  dish('dish-taco-canasta', 'Taco de canasta', 'tacos? (?:de canasta|sudados?)', 'pieza', 80, 180, 5, 20, 9, 4),
  dish('dish-taco-pescado', 'Taco de pescado', 'tacos? (?:de )?(?:pescado|camaron|baja|ensenada)', 'pieza', 140, 290, 12, 26, 15, 3),
  dish('dish-flauta', 'Taco dorado', '(?:flautas?|tacos? dorados?|taquitos?(?: dorados?)?)(?: de (?:pollo|res|papa|carne))?', 'pieza', 75, 180, 8, 16, 9, 4),
  dish('dish-gringa', 'Gringa', 'gringas?(?: (?:de|al) pastor)?', 'pieza', 200, 520, 26, 40, 28),
  dish('dish-volcan', 'Volcán', `volcan(?:es)?${MEAT}`, 'pieza', 120, 300, 17, 20, 17),
  dish('dish-enchilada', 'Enchilada', '(?:enchiladas?|enfrijoladas?|enmoladas?|entomatadas?)(?: (?:rojas?|verdes?|suizas?|potosinas?))?(?: de (?:pollo|queso|res))?', 'pieza', 110, 210, 10, 18, 11, 4),
  dish('dish-chilaquiles-verdes', 'Chilaquiles', 'chilaquiles(?: (?:verdes|rojos))?', 'plato', 300, 540, 18, 66, 24),
  dish('dish-quesadilla', 'Quesadilla', 'quesadillas?(?: de (?:queso|maiz|harina|flor de calabaza|huitlacoche|champinones|hongos|tinga|chicharron|pollo))?', 'pieza', 110, 270, 12, 24, 14, 3),
  dish('dish-sope', 'Sope', `sopes?${MEAT}`, 'pieza', 130, 280, 11, 32, 12, 3),
  dish('dish-gordita', 'Gordita', `gorditas?${MEAT}(?: de chicharron)?`, 'pieza', 150, 340, 13, 36, 16, 3),
  dish('dish-huarache', 'Huarache', `huaraches?${MEAT}`, 'pieza', 280, 560, 24, 62, 24),
  dish('dish-tlacoyo', 'Tlacoyo', 'tlacoyos?(?: de (?:frijol|haba|requeson))?', 'pieza', 160, 270, 10, 42, 7),
  dish('dish-tlayuda', 'Tlayuda', `tlayudas?${MEAT}`, 'pieza', 400, 900, 38, 92, 42),
  dish('dish-tostada', 'Tostada preparada', 'tostadas? de (?:pollo|tinga|res|carne|pata|atun|ceviche|camaron|picadillo)', 'pieza', 130, 230, 13, 19, 11, 3),
  dish('dish-tamal', 'Tamal', 'tamal(?:es)?(?: (?:de )?(?:pollo|puerco|cerdo|rajas|mole|dulces?|verdes?|rojos?|elote|queso|oaxaquenos?))?', 'pieza', 170, 370, 9, 40, 19),
  dish('dish-guajolota', 'Torta de tamal', 'guajolotas?|tortas? de tamal', 'pieza', 270, 640, 17, 88, 24),
  dish('dish-torta', 'Torta', 'tortas?(?: de (?:jamon|milanesa|pierna|pollo|carnitas|pastor|chorizo|huevo|salchicha|queso))?|tortas? cubanas?', 'pieza', 300, 640, 30, 62, 30),
  dish('dish-torta-ahogada', 'Torta ahogada', 'tortas? ahogadas?', 'pieza', 400, 720, 36, 74, 30),
  dish('dish-pambazo', 'Pambazo', 'pambazos?', 'pieza', 250, 570, 18, 62, 28),
  dish('dish-molletes', 'Mollete', 'molletes?', 'pieza', 130, 300, 13, 36, 12, 2),
  dish('dish-burrito', 'Burrito', `burritos?${MEAT}(?: de (?:frijol(?:es)?|machaca|huevo))?`, 'pieza', 220, 490, 22, 55, 20),
  dish('dish-elote', 'Elote preparado', 'elotes?(?: preparados?)?|esquites?', 'pieza', 200, 310, 8, 38, 15),
  dish('dish-nachos', 'Nachos con queso', 'nachos(?: con queso)?', 'orden', 200, 560, 13, 58, 31),
  dish('dish-guacamole', 'Guacamole', 'guacamole', 'porcion', 100, 150, 2, 9, 13),
  dish('dish-aguachile', 'Aguachile', 'aguachiles?(?: (?:verde|negro|rojo))?(?: de camaron)?', 'plato', 300, 230, 34, 14, 4),
  dish('dish-ceviche', 'Ceviche', 'ceviche(?: de (?:pescado|camaron|atun))?', 'plato', 250, 220, 30, 14, 4),
  dish('dish-coctel-camaron', 'Coctel de camarón', 'coctel(?:es)? de camaron(?:es)?', 'vaso', 350, 280, 28, 32, 5),

  // Desayunos
  dish('dish-huevos-revueltos', 'Huevo revuelto o estrellado', 'huevos? (?:revueltos?|estrellados?|fritos?)', 'pieza', 60, 100, 6.5, 0.7, 7.8),
  dish('dish-huevos-rancheros', 'Huevos rancheros', 'huevos (?:rancheros|divorciados)', 'plato', 300, 430, 19, 34, 24),
  dish('dish-huevos-mexicana', 'Huevos a la mexicana', 'huevos? a la mexicana', 'plato', 180, 260, 14, 6, 20),
  dish('dish-omelette', 'Omelette', 'omelett?e?s?(?: de (?:queso|jamon|espinacas|champinones|verduras?))?', 'pieza', 180, 330, 21, 4, 25),
  dish('dish-hotcake', 'Hot cake', '(?:hot ?cakes?|pancakes?|panques?ques?)', 'pieza', 60, 150, 4, 24, 4, 3),
  dish('dish-waffle', 'Waffle', 'waffles?', 'pieza', 75, 220, 6, 25, 11),
  dish('dish-cereal-leche', 'Cereal con leche', 'cereal(?: con leche)?', 'plato', 270, 280, 10, 46, 6),
  dish('dish-licuado', 'Licuado de fruta con leche', '(?:licuados?|batidos?|malteadas? caseras?)(?: de (?:platano|fresa|papaya|mango|chocolate|manzana))?(?: con leche)?', 'vaso', 350, 270, 11, 42, 7),

  // Panadería y botanas
  dish('dish-pan-dulce', 'Pan dulce', '(?:pan(?:es)? dulces?|conchas?|orejas?|cuernitos?|mantecadas?)', 'pieza', 80, 320, 6, 46, 13),
  dish('dish-dona', 'Dona', 'donas?(?: (?:de|glaseada) ?(?:chocolate|azucar)?)?', 'pieza', 60, 260, 3, 30, 14),
  dish('dish-bolillo', 'Bolillo', 'bolillos?|teleras?', 'pieza', 70, 190, 6, 38, 1.5),
  dish('dish-pan-caja', 'Pan de caja', 'pan(?: (?:de caja|tostado|integral|blanco))?', 'rebanada', 28, 75, 2.7, 14, 1),
  dish('dish-papitas', 'Papas de bolsa', '(?:papitas|sabritas|frituras|doritos|cheetos|takis)', 'bolsa', 45, 240, 3, 25, 15),
  dish('dish-palomitas', 'Palomitas', 'palomitas', 'porcion', 40, 200, 4, 25, 10),
  dish('dish-nuez', 'Nueces o almendras', '(?:almendras|nueces|cacahuates)', 'punado', 30, 180, 6, 6, 16),
  dish('dish-ensalada', 'Ensalada verde con aderezo', 'ensaladas?(?: (?:verde|mixta))?', 'plato', 200, 140, 3, 12, 9),
  dish('dish-ensalada-pollo', 'Ensalada con pollo', 'ensaladas? (?:de|con) pollo|ensaladas? cesar(?: con pollo)?', 'plato', 320, 410, 32, 16, 24),
  dish('dish-fruta', 'Fruta picada', 'frutas?(?: picada)?', 'taza', 160, 90, 1, 22, 0.4),

  // Comida rápida e internacional
  dish('dish-hamburguesa', 'Hamburguesa con queso', 'hamburguesas?(?: (?:sencillas?|con queso|de (?:res|carne)))?', 'pieza', 220, 540, 28, 40, 29),
  dish('dish-hamburguesa-pollo', 'Hamburguesa de pollo', 'hamburguesas? de pollo', 'pieza', 210, 500, 26, 48, 23),
  dish('dish-hot-dog', 'Hot dog', '(?:hot ?dogs?|jochos?|perros? calientes?)', 'pieza', 130, 340, 12, 28, 20),
  dish('dish-pizza', 'Pizza', 'pizzas?(?: (?:de|con) (?:queso|jamon|peperoni|champinones)| hawaiana| mexicana)?', 'rebanada', 110, 295, 13, 34, 12),
  dish('dish-sushi', 'Rollo de sushi', '(?:sushis?|rollos? de sushi|makis?)', 'rollo', 220, 420, 14, 58, 14),
  dish('dish-ramen', 'Ramen', 'ramen', 'plato', 550, 560, 26, 66, 20),
  dish('dish-maruchan', 'Sopa instantánea', 'maruchan(?:es)?|sopas? instantaneas?', 'vaso', 330, 290, 7, 38, 12),
  dish('dish-pasta-carbonara', 'Pasta carbonara', '(?:pasta|espagueti|spaghetti)(?: a la)? carbonara', 'plato', 330, 680, 26, 70, 32),
  dish('dish-pasta-bolonesa', 'Pasta boloñesa', '(?:pasta|espagueti|spaghetti)(?: a la)? bolonesa|espagueti con carne', 'plato', 350, 560, 28, 70, 18),
  dish('dish-pasta', 'Pasta con salsa', '(?:pasta|espagueti|spaghetti)(?: (?:rojo|blanco|con (?:salsa|tomate|crema)))?', 'plato', 280, 420, 13, 66, 11),
  dish('dish-lasana', 'Lasaña', 'lasana(?: de (?:carne|res))?', 'porcion', 300, 480, 27, 40, 24),
  dish('dish-sandwich', 'Sándwich de jamón y queso', 'sand?wich(?:es)?(?: de jamon(?: (?:y|con) queso)?| de pollo)?', 'pieza', 150, 340, 18, 33, 15),
  dish('dish-nuggets', 'Nuggets de pollo', 'nuggets?(?: de pollo)?', 'pieza', 17, 50, 2.6, 3, 3, 6),
  dish('dish-alitas', 'Alitas', 'alitas?(?: (?:de pollo|bbq|bufalo))?', 'pieza', 45, 110, 8, 3, 7.5, 8),
  dish('dish-pollo-asado', 'Pollo rostizado', 'pollo (?:rostizado|asado|al carbon)', 'porcion', 170, 360, 42, 0, 20),

  // Postres y bebidas
  dish('dish-pastel', 'Pastel', 'pastel(?:es)?(?: de (?:chocolate|vainilla|tres leches|zanahoria))?', 'rebanada', 120, 400, 5, 54, 18),
  dish('dish-helado', 'Helado', '(?:helados?|nieves?)(?: de \\w+)?', 'bola', 70, 145, 2.5, 17, 7.5),
  dish('dish-flan', 'Flan', 'flan(?:es)?(?: napolitano)?', 'pieza', 130, 260, 7, 38, 9),
  dish('dish-gelatina', 'Gelatina', 'gelatinas?(?: de agua)?', 'vaso', 150, 95, 2, 22, 0),
  dish('dish-arroz-leche', 'Arroz con leche', 'arroz con leche', 'vaso', 220, 290, 7, 52, 6),
  dish('dish-churro', 'Churro', 'churros?', 'pieza', 50, 200, 2.5, 24, 11, 3),
  dish('dish-galleta', 'Galleta', 'galletas?(?: (?:marias?|de (?:avena|chocolate|chispas)))?', 'pieza', 12, 55, 0.7, 8, 2.3),
  dish('dish-chocolate', 'Chocolate', 'chocolates?(?: con leche)?', 'pieza', 40, 215, 3, 24, 12),
  dish('dish-refresco', 'Refresco', '(?:refrescos?|cocas?(?: ?cola)?|sodas?|pepsis?|sprites?|fantas?)', 'lata', 355, 140, 0, 38, 0),
  dish('dish-refresco-light', 'Refresco sin azúcar', '(?:refrescos?|cocas?(?: ?cola)?|sodas?|pepsis?) (?:light|zero|cero|sin azucar)', 'lata', 355, 1, 0, 0, 0),
  dish('dish-cerveza', 'Cerveza', '(?:cervezas?|chelas?|caguamitas?)', 'botella', 355, 150, 1.5, 13, 0),
  dish('dish-michelada', 'Michelada', 'micheladas?|cheladas?', 'vaso', 450, 190, 2, 20, 0),
  dish('dish-vino', 'Vino', 'vinos?(?: (?:tinto|blanco|rosado))?', 'copa', 150, 125, 0.1, 4, 0),
  dish('dish-tequila', 'Tequila o mezcal', '(?:tequilas?|mezcal(?:es)?)', 'caballito', 45, 100, 0, 0, 0),
  dish('dish-margarita', 'Margarita', 'margaritas?', 'copa', 240, 280, 0.2, 30, 0),
  dish('dish-agua-fresca', 'Agua fresca', 'aguas? (?:fresca|de (?:jamaica|tamarindo|limon|melon|sandia|fresa|pepino|pina))|limonadas?|naranjadas?', 'vaso', 355, 130, 0.3, 32, 0),
  dish('dish-jugo', 'Jugo de naranja', 'jugos?(?: (?:de naranja|verde|de zanahoria))?', 'vaso', 250, 112, 1.7, 26, 0.5),
  dish('dish-atole', 'Atole', '(?:atoles?|champurrados?)(?: de \\w+)?', 'vaso', 300, 240, 6, 42, 5),
  dish('dish-chocolate-caliente', 'Chocolate caliente', 'chocolates? calientes?', 'taza', 250, 200, 8, 27, 7),
  dish('dish-cafe-leche', 'Café con leche', 'cafes? con leche|lattes?|capp?uc+h?inos?', 'taza', 240, 110, 6, 10, 5),
  dish('dish-frappe', 'Frappé', 'frapp?(?:e|es|uc+h?ino)(?: de \\w+)?', 'vaso', 470, 380, 5, 58, 15),
  dish('dish-yakult', 'Lácteo fermentado', 'yakults?', 'pieza', 80, 50, 1, 12, 0),
  dish('dish-proteina', 'Batido de proteína en agua', '(?:scoops? de )?proteina(?: en polvo)?|batidos? de proteina', 'scoop', 30, 120, 24, 3, 1.5),
];

export function findCommonDish(query: string): CommonDish | null {
  return commonDishes.find((candidate) => candidate.pattern.test(query)) ?? null;
}
