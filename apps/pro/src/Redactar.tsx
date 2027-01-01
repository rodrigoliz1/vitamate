import { useState } from 'react';
import { api } from './api';
import { useMe } from './me';
import { Button, Field, Modal, useAction } from './ui';

type Task = Parameters<typeof api.draft>[0]['task'];
const TASK: Record<Task, { title: string; ask: string; hint: string }> = {
  message: { title: 'Ayuda para redactar', ask: '¿Qué quieres decir?', hint: 'Recordarle que anote su cena y felicitar por tres entrenamientos' },
  notes: { title: 'Ayuda para redactar indicaciones', ask: '¿Qué deben incluir?', hint: 'Tomar agua, horarios flexibles, cómo elegir fuera de casa' },
  recipe: { title: 'Ayuda para la preparación', ask: '¿Qué se va a preparar?', hint: 'Pollo con nopales para una persona, 20 minutos' },
  organize: { title: 'Ordenar mis notas', ask: 'Tus notas', hint: 'Pega aquí tus notas sueltas' },
};
/** Propone un texto; nada se guarda ni se manda hasta que el profesional lo revisa y lo usa. */
export function Redactar({ task, onUse }: { task: Task; onUse(text: string): void }) {
  const { me } = useMe();
  const [open, setOpen] = useState(false), [ask, setAsk] = useState(''), [text, setText] = useState(''), { busy, run } = useAction(), { title, ask: label, hint } = TASK[task];
  // El texto del expediente nunca se copia solo: el profesional escribe aquí lo que quiera redactar.
  if (!me.drafts) return null;
  return <><Button tone="quiet" onClick={() => { setAsk(''); setText(''); setOpen(true); }}>{title}</Button>{open && <Modal title={title} onClose={() => setOpen(false)}>
    <Field label={label} hint="No escribas nombres ni datos que identifiquen a alguien. El expediente no se envía."><textarea autoFocus rows={4} maxLength={4000} placeholder={hint} value={ask} onChange={({ target }) => setAsk(target.value)} /></Field>
    {text && <Field label="Borrador" hint="Puede equivocarse. Revísalo y corrígelo: lo que uses queda bajo tu responsabilidad profesional."><textarea rows={9} value={text} onChange={({ target }) => setText(target.value)} /></Field>}
    <footer><Button tone={text ? 'plain' : 'main'} busy={busy} disabled={ask.trim().length < 10} onClick={() => void run(async () => setText((await api.draft({ task, text: ask.trim() })).text))}>{text ? 'Otra propuesta' : 'Proponer texto'}</Button>{text && <Button tone="main" onClick={() => { onUse(text); setOpen(false); }}>Usar este texto</Button>}</footer>
  </Modal>}</>;
}
