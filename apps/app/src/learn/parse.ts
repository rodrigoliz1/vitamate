import { uiLanguage } from '@vitamate/domain';

export type Block = { kind: 'title' | 'text' | 'idea'; text: string } | { kind: 'list'; items: string[] };
export interface LessonText { blocks: Block[]; question: string; answers: Array<{ text: string; right: boolean }>; practice: string }

/** `#` título, `-` lista, `>` idea, `?` pregunta con `+` correcta y `~` otras, `!` práctica. */
export function parseLesson(source: string): LessonText {
  const result: LessonText = { blocks: [], question: '', answers: [], practice: '' };
  for (const line of source.split('\n')) {
    const text = line.slice(2).trim();
    const last = result.blocks[result.blocks.length - 1];
    if (line.startsWith('# ')) result.blocks.push({ kind: 'title', text });
    else if (line.startsWith('> ')) result.blocks.push({ kind: 'idea', text });
    else if (line.startsWith('- ')) { if (last?.kind === 'list') last.items.push(text); else result.blocks.push({ kind: 'list', items: [text] }); }
    else if (line.startsWith('? ')) result.question = text;
    else if (line.startsWith('+ ') || line.startsWith('~ ')) result.answers.push({ text, right: line.startsWith('+') });
    else if (line.startsWith('! ')) result.practice = text;
    else if (line.trim()) result.blocks.push({ kind: 'text', text: line.trim() });
  }
  return result;
}

const FILES = import.meta.glob<string>('./content/*.md', { query: '?raw', import: 'default' });
export async function loadLesson(id: string): Promise<LessonText> {
  const source = await FILES[`./content/${id}.md`]();
  const [es, en] = source.split('\n%%\n');
  const text = parseLesson(uiLanguage() === 'en' ? en : es);
  // La respuesta correcta no siempre en el mismo lugar, pero sí igual cada vez que se abre.
  const turn = id.length % text.answers.length;
  return { ...text, answers: [...text.answers.slice(turn), ...text.answers.slice(0, turn)] };
}
