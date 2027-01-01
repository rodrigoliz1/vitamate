import type { ReportedContent, ReportReason } from '@vitamate/domain';
import { networkApi } from '../services/network';
import { Sheet } from '../social/Sheets';
import { SheetFrame, useSubmit } from '../social/ui';

const REASONS: Record<ReportReason, string> = { spam: 'Es falso, hace trampa o es spam', harassment: 'Acoso u ofensas', violence: 'Peligro o violencia', sexual: 'Contenido sexual', self_harm: 'Alguien podría hacerse daño', other: 'Otra cosa' };
export type Reported = { type: ReportedContent; id: string } | null;
export function ReportSheet({ target, onClose, onDone }: { target: Reported; onClose(): void; onDone(): void }) {
  const { busy, error, submit } = useSubmit();
  return <Sheet open={Boolean(target)} onClose={onClose}>{target && <SheetFrame title="¿Qué está mal?" onClose={onClose}><p>No le diremos a esa persona que fuiste tú.</p>{error && <p className="form-error" role="alert">{error}</p>}<div className="social-options">{(Object.keys(REASONS) as ReportReason[]).map((reason) => <button type="button" key={reason} disabled={busy} onClick={() => void submit(async () => { await networkApi.report(target.type, target.id, reason); onDone(); onClose(); })}>{REASONS[reason]}</button>)}</div></SheetFrame>}</Sheet>;
}
