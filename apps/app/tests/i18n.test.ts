import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import { english } from '../src/i18n/en.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
// Texto para el modelo de IA, errores internos o consultas CSS: nunca se muestran.
const INTERNAL = /^(Analiza la imagen antes|Descripción modificada|Totales ajustados|mealType|activityType|difficulty|Token efímero|Voz inesperada|This is the opening|VC$|Enter$|PROFECO$|Notification$|input, textarea|\(prefers|transform |camarón tilapia|tilapia salmón|maíz tostada)|<|px |rgba/;
const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? (entry.name === 'i18n' ? [] : files(`${folder}/${entry.name}`)) : /\.tsx?$/.test(entry.name) && !/\.d\.ts$| 2\./.test(entry.name) ? [`${folder}/${entry.name}`] : []);

// Alimentos, recetas y palabras de crucigrama traen su inglés al lado y se revisan en las pruebas de dominio.
/** Una frase nueva sin traducir dejaría español en la app en inglés. */
test('todo texto visible tiene traducción al inglés', () => {
  const missing: string[] = [];
  for (const file of [...files(`${root}src`).filter((name) => !name.endsWith('data/phrases.ts')), ...files(`${root}../../packages/domain/src`).filter((name) => !/(i18n|games\/words|meals\/(foods|recipes)|learn\/parse|run\/live)\.ts$|learn\/content\/|lingo\/(content|advanced|tips|scenes|conjugate|pronounce|sounds-en|langs\/\w+|glossary\/\w+)\.ts$|soul\/(content|sound|path|liturgy|bible|passages|faiths|traditions|scriptures|sun)\.ts$/.test(name))]) {
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const check = (raw: string) => {
      const text = raw.replace(/\s+/g, ' ').trim();
      // Los ingredientes con cantidad se traducen como «{0} g de …».
      const pattern = text.replace(/^\d+ (?=(?:g|ml) de )/, '{0} ');
      if (!INTERNAL.test(text) && !Object.hasOwn(english, text) && !Object.hasOwn(english, pattern) && text !== 'Acompaña con la fruta.') missing.push(`${file.split('/').pop()}: ${text}`);
    };
    const visit = (node: ts.Node): void => {
      // Títulos de las lecciones: [español, inglés] uno junto al otro.
      if (/learn\/catalog\.ts$|games\/chess-lessons\.ts$/.test(file) && ts.isArrayLiteralExpression(node) && node.elements.length === 2 && node.elements.every(ts.isStringLiteralLike)) return;
      if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
      if (ts.isConditionalExpression(node) && /english$|locale/i.test(node.condition.getText())) return;
      if (ts.isCallExpression(node) && /^console\./.test(node.expression.getText())) return;
      if (ts.isJsxText(node)) { if (/\p{L}{2}/u.test(node.text)) check(node.text); }
      else if (ts.isStringLiteralLike(node)) { if (/[áéíóúñ¿¡]/i.test(node.text) && /\p{L}\S*\s+\S*\p{L}/u.test(node.text)) check(node.text); }
      else if (ts.isTaggedTemplateExpression(node) && node.tag.getText() === 't' && ts.isTemplateExpression(node.template)) {
        check(node.template.head.text + node.template.templateSpans.map((span, index) => `{${index}}${span.literal.text}`).join(''));
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.deepEqual([...new Set(missing)], []);
});

test('cada traducción conserva sus variables', () => {
  const variables = (text: string) => (text.match(/\{\d\}/g) ?? []).sort().join();
  assert.deepEqual(Object.entries(english).filter(([key, value]) => variables(key) !== variables(value)).map(([key]) => key), []);
});
