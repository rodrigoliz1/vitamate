import { useState } from 'react';
import { t } from '@vitamate/domain';
import type { CaseRow } from '@vitamate/domain/pro';
import { exportCase, exportCases, type Ready } from '@vitamate/expediente';
import { shareBytes } from '../services/share';
import { useSubmit } from '../social/ui';
import { proApi } from './api';
import { SecondStep } from './Work';

const hand = async (ready: Ready) => { await shareBytes(ready.name, ready.bytes, ready.type); return ready.missing.length; };
/** El expediente se arma en el teléfono y se entrega con la hoja de compartir de iOS. */
export function ExportCase({ id, name, onDone }: { id: string; name: string | null; onDone(text: string): void }) {
  const { busy, error, submit } = useSubmit();
  return <><button type="button" className="pill-button" disabled={busy} onClick={() => void submit(async () => { await hand(await exportCase(proApi, { id, name })); onDone('Expediente listo.'); })}>{busy ? 'Preparando…' : 'Expediente en PDF'}</button>{error && <p className="form-error" role="alert">{error}</p>}</>;
}
/** Antes de borrar la cuenta de un profesional: llevarse los expedientes, o decidir que no. */
export default function Exit({ secure, onContinue }: { secure: boolean; onContinue(): void }) {
  const [ready, setReady] = useState(secure), [asking, setAsking] = useState(false), [saved, setSaved] = useState(false), [missing, setMissing] = useState(0), [step, setStep] = useState(''), { busy, error, submit } = useSubmit();
  const go = () => submit(async () => {
    const { cases }: { cases: CaseRow[] } = await proApi.cases();
    try { setMissing(await hand(await exportCases(proApi, cases, { backup: true, step: (done, total, what) => setStep(`${Math.min(done + 1, total)}/${total} ${what}`) }))); setSaved(true); } finally { setStep(''); }
  });
  if (asking && !ready) return <SecondStep onDone={() => { setReady(true); setAsking(false); void go(); }} />;
  return <><h2>¿Quieres llevarte tus expedientes?</h2><p>Al borrar tu cuenta se borran los expedientes de todas las personas que atiendes.</p><p>Te damos un ZIP con un PDF por persona, sus documentos y un respaldo de VITAMATE para restaurarlos después en una cuenta nueva.</p>
    {step && <p role="status" translate="no">{step}</p>}{saved && <p role="status">{missing ? t`Listo, pero faltan ${missing} documentos: están anotados en LEEME.txt.` : 'Listo. Comprueba que lo guardaste antes de seguir.'}</p>}{error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className="pill-button is-primary is-wide" disabled={busy} onClick={() => { if (ready) void go(); else setAsking(true); }}>{busy ? 'Preparando…' : saved ? 'Exportar otra vez' : 'Exportar todo'}</button><button type="button" className="text-button is-danger" disabled={busy} onClick={onContinue}>{saved ? 'Continuar' : 'Continuar sin exportar'}</button></>;
}
