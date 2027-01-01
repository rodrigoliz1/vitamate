/** Conjugaciones hechas con reglas y tablas propias: no usan conexión. Lo que no se sabe con certeza no se muestra. */
import type { LingoLang } from './course.js';

export interface LingoTense { es: string; en: string; rows: Array<[person: string, form: string]> }
export interface LingoVerb { verb: string; tenses: LingoTense[] }

const table = (text: string) => new Map(text.trim().split('\n').map((line) => { const [verb, ...cells] = line.trim().split('|'); return [verb, cells] as const; }));
const list = (text: string) => new Set(text.split(' '));
const rows = (people: string[], forms: string[]) => people.map((person, index): [string, string] => [person, forms[index]]);
const tenses = (people: string[], present: string[], past: string[], future: string[]): LingoTense[] => [
  { es: 'Presente', en: 'Present', rows: rows(people, present) }, { es: 'Pasado', en: 'Past', rows: rows(people, past) }, { es: 'Futuro', en: 'Future', rows: rows(people, future) },
];

// ——— Inglés
const EN_PAST = table(`
see|saw
do|did
understand|understood
eat|ate
drink|drank
have|had
go|went
sleep|slept
pay|paid
leave|left
speak|spoke
wear|wore
come|came
think|thought
know|knew
take|took
send|sent
get|got
lose|lost
feel|felt
win|won
spend|spent
become|became
find|found
forget|forgot
give|gave
make|made
steal|stole
meet|met
cut|cut
build|built
grow|grew
cost|cost
keep|kept
buy|bought
hit|hit
say|said
tell|told
read|read
put|put
prefer|preferred
stop|stopped`);
function english(verb: string): LingoTense[] {
  const people = ['I', 'you', 'he / she', 'we', 'they'];
  if (verb === 'be') return tenses(people, ['am', 'are', 'is', 'are', 'are'], ['was', 'were', 'was', 'were', 'were'], people.map(() => 'will be'));
  if (verb === 'can') return tenses(people, people.map(() => 'can'), people.map(() => 'could'), people.map(() => 'will be able to'));
  const third = verb === 'have' ? 'has' : verb.endsWith('y') && !/[aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ies` : /(s|sh|ch|x|z|o)$/.test(verb) ? `${verb}es` : `${verb}s`;
  const past = EN_PAST.get(verb)?.[0] ?? (verb.endsWith('e') ? `${verb}d` : verb.endsWith('y') && !/[aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ied` : `${verb}ed`);
  return tenses(people, [verb, verb, third, verb, verb], people.map(() => past), people.map(() => `will ${verb}`));
}

// ——— Español
const ES_PEOPLE = ['yo', 'tú', 'él / ella', 'nosotros', 'ustedes'];
const ES_PRESENT = table(`
ser|soy eres es somos son
estar|estoy estás está estamos están
ir|voy vas va vamos van
haber|he has ha hemos han
tener|tengo tienes tiene tenemos tienen
detener|detengo detienes detiene detenemos detienen
venir|vengo vienes viene venimos vienen
convenir|convengo convienes conviene convenimos convienen
decir|digo dices dice decimos dicen
seguir|sigo sigues sigue seguimos siguen
construir|construyo construyes construye construimos construyen
enviar|envío envías envía enviamos envían
actuar|actúo actúas actúa actuamos actúan
ver|veo ves ve vemos ven`);
const ES_YO = table(`
salir|salgo
hacer|hago
valer|valgo
poner|pongo
proponer|propongo
caber|quepo
saber|sé
dar|doy
crecer|crezco
parecer|parezco
agradecer|agradezco
reducir|reduzco
deducir|deduzco
convencer|convenzo`);
const ES_SHIFT: Array<[Set<string>, RegExp, string]> = [
  [list('entender querer empezar preferir sentir recomendar pensar negar apretar invertir sugerir'), /e(?=[^e]*$)/, 'ie'],
  [list('dormir costar poder probar doler comprobar aprobar contar devolver resolver volver demostrar rogar conmover'), /o(?=[^o]*$)/, 'ue'],
  [list('jugar'), /u/, 'ue'], [list('repetir pedir'), /e(?=[^e]*$)/, 'i'],
];
const ES_PAST = table(`
ser|fui fuiste fue fuimos fueron
ir|fui fuiste fue fuimos fueron
dar|di diste dio dimos dieron
ver|vi viste vio vimos vieron
decir|dije dijiste dijo dijimos dijeron
reducir|reduje redujiste redujo redujimos redujeron
deducir|deduje dedujiste dedujo dedujimos dedujeron
hacer|hice hiciste hizo hicimos hicieron
creer|creí creíste creyó creímos creyeron
leer|leí leíste leyó leímos leyeron
construir|construí construiste construyó construimos construyeron
dormir|dormí dormiste durmió dormimos durmieron
preferir|preferí preferiste prefirió preferimos prefirieron
sentir|sentí sentiste sintió sentimos sintieron
invertir|invertí invertiste invirtió invertimos invirtieron
sugerir|sugerí sugeriste sugirió sugerimos sugirieron
seguir|seguí seguiste siguió seguimos siguieron
repetir|repetí repetiste repitió repetimos repitieron
pedir|pedí pediste pidió pedimos pidieron`);
const ES_STRONG = table(`
tener|tuv
detener|detuv
estar|estuv
poder|pud
poner|pus
proponer|propus
saber|sup
caber|cup
venir|vin
convenir|convin
querer|quis
haber|hub`);
const ES_FUTURE = table(`
tener|tendr
detener|detendr
poder|podr
poner|pondr
proponer|propondr
saber|sabr
caber|cabr
venir|vendr
convenir|convendr
hacer|har
querer|querr
decir|dir
haber|habr
salir|saldr
valer|valdr`);
function spanish(verb: string): LingoTense[] | null {
  if (['llover', 'nevar', 'holgar'].includes(verb)) return null;
  const stem = verb.slice(0, -2), kind = verb.slice(-2);
  const ends = kind === 'ar' ? ['o', 'as', 'a', 'amos', 'an'] : kind === 'er' ? ['o', 'es', 'e', 'emos', 'en'] : ['o', 'es', 'e', 'imos', 'en'];
  const shift = ES_SHIFT.find(([verbs]) => verbs.has(verb));
  const present = ES_PRESENT.get(verb)?.[0].split(' ') ?? ends.map((end, index) => (index === 0 && ES_YO.get(verb)?.[0]) || (shift && index !== 3 ? stem.replace(shift[1], shift[2]) : stem) + end);
  const strong = ES_STRONG.get(verb)?.[0];
  const first = kind === 'ar' ? stem.replace(/c$/, 'qu').replace(/g$/, 'gu').replace(/z$/, 'c') : stem;
  const past = ES_PAST.get(verb)?.[0].split(' ') ?? (strong ? ['e', 'iste', 'o', 'imos', 'ieron'].map((end) => strong + end)
    : kind === 'ar' ? [`${first}é`, ...['aste', 'ó', 'amos', 'aron'].map((end) => stem + end)] : ['í', 'iste', 'ió', 'imos', 'ieron'].map((end) => stem + end));
  const future = ES_FUTURE.get(verb)?.[0] ?? verb;
  return tenses(ES_PEOPLE, present, past, ['é', 'ás', 'á', 'emos', 'án'].map((end) => future + end));
}

// ——— Francés: presente, participio («+» con être) y raíz del futuro.
const FR_PEOPLE = ['je', 'tu', 'il / elle', 'nous', 'vous', 'ils / elles'];
const FR = table(`
être|suis es est sommes êtes sont|été|ser
avoir|ai as a avons avez ont|eu|aur
aller|vais vas va allons allez vont|+allé|ir
faire|fais fais fait faisons faites font|fait|fer
comprendre|comprends comprends comprend comprenons comprenez comprennent|compris|comprendr
prendre|prends prends prend prenons prenez prennent|pris|prendr
apprendre|apprends apprends apprend apprenons apprenez apprennent|appris|apprendr
venir|viens viens vient venons venez viennent|+venu|viendr
convenir|conviens conviens convient convenons convenez conviennent|convenu|conviendr
vouloir|veux veux veut voulons voulez veulent|voulu|voudr
pouvoir|peux peux peut pouvons pouvez peuvent|pu|pourr
devoir|dois dois doit devons devez doivent|dû|devr
savoir|sais sais sait savons savez savent|su|saur
voir|vois vois voit voyons voyez voient|vu|verr
croire|crois crois croit croyons croyez croient|cru|croir
boire|bois bois boit buvons buvez boivent|bu|boir
lire|lis lis lit lisons lisez lisent|lu|lir
dire|dis dis dit disons dites disent|dit|dir
plaire|plais plais plaît plaisons plaisez plaisent|plu|plair
dormir|dors dors dort dormons dormez dorment|dormi|dormir
courir|cours cours court courons courez courent|couru|courr
finir|finis finis finit finissons finissez finissent|fini|finir
vivre|vis vis vit vivons vivez vivent|vécu|vivr
répondre|réponds réponds répond répondons répondez répondent|répondu|répondr
partir|pars pars part partons partez partent|+parti|partir
sortir|sors sors sort sortons sortez sortent|+sorti|sortir
sentir|sens sens sent sentons sentez sentent|senti|sentir
ouvrir|ouvre ouvres ouvre ouvrons ouvrez ouvrent|ouvert|ouvrir
perdre|perds perds perd perdons perdez perdent|perdu|perdr
entendre|entends entends entend entendons entendez entendent|entendu|entendr
rendre|rends rends rend rendons rendez rendent|rendu|rendr
valoir|vaux vaux vaut valons valez valent|valu|vaudr
éteindre|éteins éteins éteint éteignons éteignez éteignent|éteint|éteindr
plaindre|plains plains plaint plaignons plaignez plaignent|plaint|plaindr
étreindre|étreins étreins étreint étreignons étreignez étreignent|étreint|étreindr
réduire|réduis réduis réduit réduisons réduisez réduisent|réduit|réduir
construire|construis construis construit construisons construisez construisent|construit|construir
suffire|suffis suffis suffit suffisons suffisez suffisent|suffi|suffir
convaincre|convaincs convaincs convainc convainquons convainquez convainquent|convaincu|convaincr
permettre|permets permets permet permettons permettez permettent|permis|permettr
mettre|mets mets met mettons mettez mettent|mis|mettr
résoudre|résous résous résout résolvons résolvez résolvent|résolu|résoudr
paraître|parais parais paraît paraissons paraissez paraissent|paru|paraîtr
émouvoir|émeus émeus émeut émouvons émouvez émeuvent|ému|émouvr
réussir|réussis réussis réussit réussissons réussissez réussissent|réussi|réussir
investir|investis investis investit investissons investissez investissent|investi|investir
agir|agis agis agit agissons agissez agissent|agi|agir
saisir|saisis saisis saisit saisissons saisissez saisissent|saisi|saisir
envoyer|envoie envoies envoie envoyons envoyez envoient|envoyé|enverr
essayer|essaie essaies essaie essayons essayez essaient|essayé|essaier
payer|paie paies paie payons payez paient|payé|paier
appeler|appelle appelles appelle appelons appelez appellent|appelé|appeller
acheter|achète achètes achète achetons achetez achètent|acheté|achèter
lever|lève lèves lève levons levez lèvent|levé|lèver
peser|pèse pèses pèse pesons pesez pèsent|pesé|pèser`);
const avoir = ['ai', 'as', 'a', 'avons', 'avez', 'ont'], etre = ['suis', 'es', 'est', 'sommes', 'êtes', 'sont'];
function french(verb: string): LingoTense[] | null {
  const own = FR.get(verb);
  if (!own && (!verb.endsWith('er') || verb === 'neiger')) return null;
  const stem = verb.slice(0, -2);
  // «préférer» abre la é cuando la terminación no suena.
  const open = /é[^aeiouyé]+$/.test(stem) ? stem.replace(/é([^é]*)$/, 'è$1') : stem;
  const nous = stem.replace(/g$/, 'ge').replace(/c$/, 'ç');
  const present = own?.[0].split(' ') ?? [`${open}e`, `${open}es`, `${open}e`, `${nous}ons`, `${stem}ez`, `${open}ent`];
  const raw = own?.[1] ?? (['rester', 'entrer'].includes(verb) ? '+' : '') + `${stem}é`;
  const moves = raw.startsWith('+'), part = raw.replace('+', '');
  return tenses(FR_PEOPLE, present, (moves ? etre : avoir).map((aux, index) => `${aux} ${part}${moves && index > 2 ? 's' : ''}`), ['ai', 'as', 'a', 'ons', 'ez', 'ont'].map((end) => (own?.[2] ?? verb) + end));
}

// ——— Italiano: presente, participio («+» con essere) y raíz del futuro.
const IT_PEOPLE = ['io', 'tu', 'lui / lei', 'noi', 'voi', 'loro'];
const IT = table(`
essere|sono sei è siamo siete sono|+stato|sar
avere|ho hai ha abbiamo avete hanno|avuto|avr
stare|sto stai sta stiamo state stanno|+stato|star
andare|vado vai va andiamo andate vanno|+andato|andr
fare|faccio fai fa facciamo fate fanno|fatto|far
dare|do dai dà diamo date danno|dato|dar
volere|voglio vuoi vuole vogliamo volete vogliono|voluto|vorr
potere|posso puoi può possiamo potete possono|potuto|potr
dovere|devo devi deve dobbiamo dovete devono|dovuto|dovr
sapere|so sai sa sappiamo sapete sanno|saputo|sapr
bere|bevo bevi beve beviamo bevete bevono|bevuto|berr
venire|vengo vieni viene veniamo venite vengono|+venuto|verr
uscire|esco esci esce usciamo uscite escono|+uscito|uscir
dire|dico dici dice diciamo dite dicono|detto|dir
capire|capisco capisci capisce capiamo capite capiscono|capito|capir
preferire|preferisco preferisci preferisce preferiamo preferite preferiscono|preferito|preferir
costruire|costruisco costruisci costruisce costruiamo costruite costruiscono|costruito|costruir
finire|finisco finisci finisce finiamo finite finiscono|finito|finir
agire|agisco agisci agisce agiamo agite agiscono|agito|agir
suggerire|suggerisco suggerisci suggerisce suggeriamo suggerite suggeriscono|suggerito|suggerir
stabilire|stabilisco stabilisci stabilisce stabiliamo stabilite stabiliscono|stabilito|stabilir
chiarire|chiarisco chiarisci chiarisce chiariamo chiarite chiariscono|chiarito|chiarir
piacere|piaccio piaci piace piacciamo piacete piacciono|+piaciuto|piacer
valere|valgo vali vale valiamo valete valgono|+valso|varr
spegnere|spengo spegni spegne spegniamo spegnete spengono|spento|spegner
cogliere|colgo cogli coglie cogliamo cogliete colgono|colto|coglier
vivere|vivo vivi vive viviamo vivete vivono|vissuto|vivr
vedere|vedo vedi vede vediamo vedete vedono|visto|vedr
dormire||dormito|dormir
partire||+partito|partir
aprire||aperto|aprir
sentire||sentito|sentir
servire||servito|servir
investire||investito|investir
leggere||letto|legger
correre||corso|correr
prendere||preso|prender
credere||creduto|creder
perdere||perso|perder
vincere||vinto|vincer
ripetere||ripetuto|ripeter
richiedere||richiesto|richieder
chiedere||chiesto|chieder
proteggere||protetto|protegger
convincere||convinto|convincer
smettere||smesso|smetter
mettere||messo|metter
permettere||permesso|permetter
dimettere||dimesso|dimetter
risolvere||risolto|risolver
rendere||reso|render
intendere||inteso|intender
cedere||ceduto|ceder
concedere||concesso|conceder
assumere||assunto|assumer
insistere||insistito|insister
commuovere||commosso|commuover
stringere||stretto|stringer`);
const avere = ['ho', 'hai', 'ha', 'abbiamo', 'avete', 'hanno'], essere = ['sono', 'sei', 'è', 'siamo', 'siete', 'sono'];
const IT_MOVES = list('arrivare restare entrare costare sembrare bastare mancare');
function italian(verb: string): LingoTense[] | null {
  const own = IT.get(verb), stem = verb.slice(0, -3), kind = verb.slice(-3);
  if (!own && (kind !== 'are' || verb === 'nevicare')) return null;
  const hard = /[cg]$/.test(stem) ? `${stem}h` : stem, soft = stem.replace(/i$/, '');
  const present = own?.[0] ? own[0].split(' ') : kind === 'are' ? [`${stem}o`, `${stem.endsWith('i') ? soft : hard}i`, `${stem}a`, `${stem.endsWith('i') ? soft : hard}iamo`, `${stem}ate`, `${stem}ano`]
    : ['o', 'i', 'e', 'iamo', kind === 'ere' ? 'ete' : 'ite', 'ono'].map((end) => stem + end);
  const raw = own?.[1] ?? (IT_MOVES.has(verb) ? '+' : '') + `${stem}ato`;
  const moves = raw.startsWith('+'), part = raw.replace('+', '');
  const future = own?.[2] ?? `${/[cg]i$/.test(stem) ? soft : hard}er`;
  return tenses(IT_PEOPLE, present, (moves ? essere : avere).map((aux, index) => `${aux} ${moves && index > 2 ? part.replace(/o$/, 'i') : part}`), ['ò', 'ai', 'à', 'emo', 'ete', 'anno'].map((end) => future + end));
}

// ——— Portugués de Brasil
const PT_PEOPLE = ['eu', 'você / ele', 'nós', 'vocês / eles'];
const PT = table(`
ser|sou é somos são|fui foi fomos foram
ir|vou vai vamos vão|fui foi fomos foram
estar|estou está estamos estão|estive esteve estivemos estiveram
ter|tenho tem temos têm|tive teve tivemos tiveram
querer|quero quer queremos querem|quis quis quisemos quiseram
poder|posso pode podemos podem|pude pôde pudemos puderam
fazer|faço faz fazemos fazem|fiz fez fizemos fizeram
dizer|digo diz dizemos dizem|disse disse dissemos disseram
vir|venho vem vimos vêm|vim veio viemos vieram
ver|vejo vê vemos veem|vi viu vimos viram
dar|dou dá damos dão|dei deu demos deram
saber|sei sabe sabemos sabem|soube soube soubemos souberam
ler|leio lê lemos leem|li leu lemos leram
haver|hei há havemos hão|houve houve houvemos houveram
sair|saio sai saímos saem|saí saiu saímos saíram
dormir|durmo dorme dormimos dormem|
preferir|prefiro prefere preferimos preferem|
sentir|sinto sente sentimos sentem|
seguir|sigo segue seguimos seguem|
conseguir|consigo consegue conseguimos conseguem|
repetir|repito repete repetimos repetem|
sugerir|sugiro sugere sugerimos sugerem|
investir|invisto investe investimos investem|
subir|subo sobe subimos sobem|
valer|valho vale valemos valem|
perder|perco perde perdemos perdem|
agir|ajo age agimos agem|
convencer|convenço convence convencemos convencem|
esquecer|esqueço esquece esquecemos esquecem|
parecer|pareço parece parecemos parecem|
agradecer|agradeço agradece agradecemos agradecem|
esclarecer|esclareço esclarece esclarecemos esclarecem|
estrear|estreio estreia estreamos estreiam|`);
function portuguese(verb: string): LingoTense[] | null {
  if (['chover', 'nevar'].includes(verb)) return null;
  const own = PT.get(verb), stem = verb.slice(0, -2), kind = verb.slice(-2);
  const first = kind === 'ar' ? stem.replace(/c$/, 'qu').replace(/g$/, 'gu').replace(/ç$/, 'c') : stem;
  const present = own?.[0].split(' ') ?? (kind === 'ar' ? ['o', 'a', 'amos', 'am'] : kind === 'er' ? ['o', 'e', 'emos', 'em'] : ['o', 'e', 'imos', 'em']).map((end) => stem + end);
  const past = own?.[1] ? own[1].split(' ') : kind === 'ar' ? [`${first}ei`, `${stem}ou`, `${stem}amos`, `${stem}aram`] : kind === 'er' ? ['i', 'eu', 'emos', 'eram'].map((end) => stem + end) : ['i', 'iu', 'imos', 'iram'].map((end) => stem + end);
  return tenses(PT_PEOPLE, present, past, ['vou', 'vai', 'vamos', 'vão'].map((aux) => `${aux} ${verb}`));
}

// ——— Alemán: du y er cuando cambian, y participio («+» con sein).
const DE_PEOPLE = ['ich', 'du', 'er / sie', 'wir', 'ihr', 'sie / Sie'];
const DE = table(`
sein|bin bist ist sind seid sind|+gewesen
haben|habe hast hat haben habt haben|gehabt
werden|werde wirst wird werden werdet werden|+geworden
können|kann kannst kann können könnt können|gekonnt
müssen|muss musst muss müssen müsst müssen|gemusst
wollen|will willst will wollen wollt wollen|gewollt
sollen|soll sollst soll sollen sollt sollen|gesollt
mögen|mag magst mag mögen mögt mögen|gemocht
wissen|weiß weißt weiß wissen wisst wissen|gewusst
gehen||+gegangen
kommen||+gekommen
verstehen||verstanden
stehen||gestanden
bestehen||bestanden
heißen|heiße heißt heißt heißen heißt heißen|geheißen
trinken||getrunken
essen|esse isst isst essen esst essen|gegessen
lesen|lese liest liest lesen lest lesen|gelesen
schlafen|schlafe schläfst schläft schlafen schlaft schlafen|geschlafen
laufen|laufe läufst läuft laufen lauft laufen|+gelaufen
fliegen||+geflogen
sprechen|spreche sprichst spricht sprechen sprecht sprechen|gesprochen
liegen||gelegen
beginnen||begonnen
tragen|trage trägst trägt tragen tragt tragen|getragen
nehmen|nehme nimmst nimmt nehmen nehmt nehmen|genommen
rufen||gerufen
helfen|helfe hilfst hilft helfen helft helfen|geholfen
biegen||gebogen
fahren|fahre fährst fährt fahren fahrt fahren|+gefahren
gewinnen||gewonnen
sehen|sehe siehst sieht sehen seht sehen|gesehen
steigen||+gestiegen
verbringen||verbracht
geben|gebe gibst gibt geben gebt geben|gegeben
fallen|falle fällst fällt fallen fallt fallen|+gefallen
vergessen|vergesse vergisst vergisst vergessen vergesst vergessen|vergessen
verlieren||verloren
stehlen|stehle stiehlst stiehlt stehlen stehlt stehlen|gestohlen
wachsen|wachse wächst wächst wachsen wachst wachsen|+gewachsen
vergleichen||verglichen
halten|halte hältst hält halten haltet halten|gehalten
bleiben||+geblieben
ziehen||gezogen
treffen|treffe triffst trifft treffen trefft treffen|getroffen
treten|trete trittst tritt treten tretet treten|+getreten
klingen||geklungen
lassen|lasse lässt lässt lassen lasst lassen|gelassen
bitten||gebeten
schweigen||geschwiegen
bekommen||bekommen
bezweifeln|bezweifle bezweifelst bezweifelt bezweifeln bezweifelt bezweifeln|bezweifelt
entwickeln|entwickle entwickelst entwickelt entwickeln entwickelt entwickeln|entwickelt
ändern|ändere änderst ändert ändern ändert ändern|geändert
verändern|verändere veränderst verändert verändern verändert verändern|verändert
bewundern|bewundere bewunderst bewundert bewundern bewundert bewundern|bewundert
feiern|feiere feierst feiert feiern feiert feiern|gefeiert
zögern|zögere zögerst zögert zögern zögert zögern|gezögert
öffnen|öffne öffnest öffnet öffnen öffnet öffnen|geöffnet`);
function german(verb: string): LingoTense[] | null {
  if (['regnen', 'schneien'].includes(verb)) return null;
  const own = DE.get(verb), stem = verb.slice(0, -2), e = /[dt]$/.test(stem) ? 'e' : '';
  if (!verb.endsWith('en') && !own) return null;
  const s = /(s|ß|z|x)$/.test(stem) ? '' : 's';
  const present = own?.[0] ? own[0].split(' ') : [`${stem}e`, `${stem}${e}${s}t`, `${stem}${e}t`, verb, `${stem}${e}t`, verb];
  // Sin «ge-»: los prefijos que no se separan y los verbos en -ieren.
  const raw = own?.[1] ?? (/^(be|ver|er|ent|über|wieder|ge)/.test(verb) || verb.endsWith('ieren') ? `${stem}${e}t` : `ge${stem}${e}t`);
  const moves = raw.startsWith('+'), part = raw.replace('+', '');
  const aux = DE.get(moves ? 'sein' : 'haben')![0].split(' ');
  return tenses(DE_PEOPLE, present, aux.map((word) => `${word} ${part}`), DE.get('werden')![0].split(' ').map((word) => `${word} ${verb}`));
}

// ——— Neerlandés: ik, jij/hij y participio («+» con zijn).
const NL = table(`
gaan|ga gaat|+gegaan
begrijpen|begrijp begrijpt|begrepen
heten|heet heet|geheten
komen|kom komt|+gekomen
willen|wil wilt|gewild
eten|eet eet|gegeten
drinken|drink drinkt|gedronken
wonen|woon woont|gewoond
lezen|lees leest|gelezen
slapen|slaap slaapt|geslapen
kosten|kost kost|gekost
betalen|betaal betaalt|betaald
vertrekken|vertrek vertrekt|+vertrokken
spreken|spreek spreekt|gesproken
liggen|lig ligt|gelegen
doen|doe doet|gedaan
beginnen|begin begint|+begonnen
houden|houd houdt|gehouden
zoeken|zoek zoekt|gezocht
passen|pas past|gepast
dragen|draag draagt|gedragen
werken|werk werkt|gewerkt
rusten|rust rust|gerust
denken|denk denkt|gedacht
weten|weet weet|geweten
nemen|neem neemt|genomen
bellen|bel belt|gebeld
sturen|stuur stuurt|gestuurd
helpen|help helpt|geholpen
lopen|loop loopt|gelopen
maken|maak maakt|gemaakt
missen|mis mist|gemist
winnen|win wint|gewonnen
leren|leer leert|geleerd
studeren|studeer studeert|gestudeerd
staan|sta staat|gestaan
betwijfelen|betwijfel betwijfelt|betwijfeld
vinden|vind vindt|gevonden
zien|zie ziet|gezien
geloven|geloof gelooft|geloofd
stijgen|stijg stijgt|+gestegen
zitten|zit zit|gezeten
moeten|moet moet|gemoeten
controleren|controleer controleert|gecontroleerd
raken|raak raakt|geraakt
worden|word wordt|+geworden
slagen|slaag slaagt|+geslaagd
vieren|vier viert|gevierd
herhalen|herhaal herhaalt|herhaald
concentreren|concentreer concentreert|geconcentreerd
vergeten|vergeet vergeet|vergeten
beschermen|bescherm beschermt|beschermd
geven|geef geeft|gegeven
praten|praat praat|gepraat
trouwen|trouw trouwt|+getrouwd
rekenen|reken rekent|gerekend
boeken|boek boekt|geboekt
stelen|steel steelt|gestolen
halen|haal haalt|gehaald
verlagen|verlaag verlaagt|verlaagd
investeren|investeer investeert|geïnvesteerd
verdienen|verdien verdient|verdiend
bouwen|bouw bouwt|gebouwd
groeien|groei groeit|+gegroeid
klagen|klaag klaagt|geklaagd
kijken|kijk kijkt|gekeken
volgen|volg volgt|gevolgd
overtuigen|overtuig overtuigt|overtuigd
vragen|vraag vraagt|gevraagd
proberen|probeer probeert|geprobeerd
leven|leef leeft|geleefd
vertellen|vertel vertelt|verteld
lachen|lach lacht|gelachen
wachten|wacht wacht|gewacht
verduidelijken|verduidelijk verduidelijkt|verduidelijkt
sparen|spaar spaart|gespaard
blijven|blijf blijft|+gebleven
lenen|leen leent|geleend
kopen|koop koopt|gekocht
vergelijken|vergelijk vergelijkt|vergeleken
tekenen|teken tekent|getekend
bewonderen|bewonder bewondert|bewonderd
wijzen|wijs wijst|gewezen
betekenen|beteken betekent|betekend
trekken|trek trekt|getrokken
veranderen|verander verandert|+veranderd
slaan|sla slaat|geslagen
oordelen|oordeel oordeelt|geoordeeld
profiteren|profiteer profiteert|geprofiteerd
lossen|los lost|gelost
ontkennen|ontken ontkent|ontkend
leggen|leg legt|gelegd
lijken|lijk lijkt|geleken
handelen|handel handelt|gehandeld
wensen|wens wenst|gewenst
zeggen|zeg zegt|gezegd
bevestigen|bevestig bevestigt|bevestigd
ontroeren|ontroer ontroert|ontroerd
wegen|weeg weegt|gewogen
jagen|jaag jaagt|gejaagd
vangen|vang vangt|gevangen`);
function dutch(verb: string): LingoTense[] | null {
  const people = ['ik', 'jij', 'hij / zij', 'wij / jullie / zij'];
  const fixed: Record<string, [string[], string, boolean]> = {
    zijn: [['ben', 'bent', 'is', 'zijn'], 'geweest', true], hebben: [['heb', 'hebt', 'heeft', 'hebben'], 'gehad', false],
    kunnen: [['kan', 'kunt', 'kan', 'kunnen'], 'gekund', false], mogen: [['mag', 'mag', 'mag', 'mogen'], 'gemogen', false], willen: [['wil', 'wilt', 'wil', 'willen'], 'gewild', false],
  };
  const own = NL.get(verb);
  if (!fixed[verb] && !own) return null;
  const [ik, other] = own?.[0].split(' ') ?? [];
  const present = fixed[verb]?.[0] ?? [ik, other, other, verb];
  const moves = fixed[verb]?.[2] ?? own![1].startsWith('+'), part = fixed[verb]?.[1] ?? own![1].replace('+', '');
  const aux = moves ? ['ben', 'bent', 'is', 'zijn'] : ['heb', 'hebt', 'heeft', 'hebben'];
  return tenses(people, present, aux.map((word) => `${word} ${part}`), ['zal', 'zult', 'zal', 'zullen'].map((word) => `${word} ${verb}`));
}

/** El japonés cortés es regular: la raíz de «-masu» da las cuatro formas. */
const japanese = (word: string): LingoTense[] | null => {
  const stem = word.match(/^(.+?)(ます|ました|ません)$/)?.[1];
  return stem ? [{ es: 'Forma cortés', en: 'Polite form', rows: [['+', `${stem}ます`], ['−', `${stem}ません`]] }, { es: 'Pasado', en: 'Past', rows: [['+', `${stem}ました`], ['−', `${stem}ませんでした`]] }] : null;
};

export function lingoConjugate(lang: LingoLang, verb: string): LingoVerb | null {
  const found = lang === 'en' ? english(verb) : lang === 'es' ? spanish(verb) : lang === 'fr' ? french(verb) : lang === 'it' ? italian(verb) : lang === 'pt' ? portuguese(verb) : lang === 'de' ? german(verb) : lang === 'nl' ? dutch(verb) : lang === 'ja' ? japanese(verb) : null;
  return found ? { verb, tenses: found } : null;
}
