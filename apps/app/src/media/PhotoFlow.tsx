import { errorText } from '../services/errorText';
import { useState } from 'react';
import { PhotoSourceSheet } from '../social/ui';
import type { NativePhotoSource } from '../services/nativeCamera';
import { PhotoEditor, type Edited, type EditorMode, type EditorStart } from './PhotoEditor';
import { pickMedia } from './pick';

/** Elegir o tomar una foto, encuadrarla y editarla: el mismo camino en toda la app. */
export function PhotoFlow({ open, onClose, limit = 1, mode, action, editing, onEditingEnd, extend, onDone, onError }: {
  open: boolean; onClose(): void; limit?: number; mode: EditorMode; action?: string;
  /** Volver a abrir lo que ya se había editado. */
  editing?: EditorStart | null; onEditingEnd?(): void;
  /** Lo nuevo se edita junto con lo que ya estaba. */
  extend?(sources: string[]): EditorStart;
  onDone(edited: Edited): Promise<unknown> | void; onError(text: string): void;
}) {
  const [start, setStart] = useState<EditorStart | null>(null);
  const pick = async (source: NativePhotoSource) => {
    try {
      const sources = (await pickMedia({ source, limit })).map(({ url }) => url);
      if (sources.length) setStart(extend ? extend(sources) : { sources });
    } catch (reason) { onError(errorText(reason, 'No pudimos abrir la fotografía seleccionada.')); }
  };
  const end = () => { setStart(null); onEditingEnd?.(); };
  return <><PhotoSourceSheet isOpen={open} onClose={onClose} onPick={(source) => void pick(source)} />
    <PhotoEditor start={start ?? editing ?? null} mode={mode} action={action} onClose={end} onDone={async (edited) => { await onDone(edited); end(); }} /></>;
}
