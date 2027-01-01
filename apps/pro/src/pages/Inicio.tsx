import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useMe } from '../me';
import { NOTICE } from '../notices';
import { Button, KIND, Loading, dayKey, longDay, plusDays, useAction, useLoad, when } from '../ui';

const start = (day: string) => new Date(`${day}T00:00:00`).toISOString();
export function Inicio() {
  const { me, refresh } = useMe(), today = dayKey(), { run } = useAction();
  const { data, error, reload } = useLoad(async () => { const [board, people, agenda] = await Promise.all([api.dashboard(), api.patients(), api.agenda({ from: start(today), to: start(plusDays(today, 8)) })]); return { board, people: people.patients, agenda: agenda.appointments }; }, [today]);
  useEffect(() => { if (data && me.unseen) void api.seen({ side: 'pro' }).then(refresh).catch(() => undefined); }, [data, me.unseen, refresh]);
  if (!data) return <main className="page"><Loading error={error} retry={reload} /></main>;
  const { board, people, agenda } = data, active = people.filter((one) => one.state === 'active'), asking = people.filter((one) => one.state === 'requested');
  const plans = active.flatMap((one) => one.plans.map((plan) => ({ ...plan, who: one }))), soon = plusDays(today, 7);
  const ending = plans.filter((plan) => plan.state === 'active' && ((plan.ends && plan.ends <= soon) || (plan.reviewOn && plan.reviewOn <= soon))), drafts = plans.filter((plan) => plan.pending), without = active.filter((one) => !one.plans.some((plan) => ['active', 'offered', 'paused'].includes(plan.state)));
  const live = agenda.filter((one) => ['confirmed', 'proposed', 'requested'].includes(one.state)), now = live.filter((one) => dayKey(new Date(one.starts)) === today), hello = me.profile!.card.name;
  const planPath = (plan: typeof plans[number]) => `/${plan.kind === 'nutrition' ? 'nutricion' : 'entrenamiento'}/${plan.who.id}/${plan.id}`;
  const todo = [
    ...asking.map((one) => ({ key: one.id, title: one.name ?? 'Alguien', detail: 'Quiere vincularse contigo', to: '/pacientes' })),
    ...board.messages.map((one) => ({ key: `${one.link}${one.at}`, title: one.name ?? 'Paciente', detail: one.kind === 'help' ? 'Pidió ayuda' : one.kind === 'request' ? 'Pidió un cambio' : 'Mensaje sin leer', to: `/mensajes/${one.link}` })),
    ...board.proposals.map((one) => ({ key: `p${one.link}${one.at}`, title: one.name ?? 'Paciente', detail: `Propuesta de ${KIND[one.kind].toLowerCase()} por revisar`, to: `/pacientes/${one.link}/seguimiento` })),
    ...board.answers.map((one) => ({ key: `a${one.link}${one.at}`, title: one.name ?? 'Paciente', detail: 'Contestó un seguimiento', to: `/pacientes/${one.link}/seguimiento` })),
    ...drafts.map((plan) => ({ key: plan.id, title: plan.who.name ?? 'Paciente', detail: `«${plan.title}» tiene cambios sin publicar`, to: planPath(plan) })),
    ...ending.map((plan) => ({ key: `e${plan.id}`, title: plan.who.name ?? 'Paciente', detail: plan.reviewOn && plan.reviewOn <= soon ? `Revisión el ${longDay(plan.reviewOn)}` : `Plan hasta el ${longDay(plan.ends!)}`, to: planPath(plan) })),
    ...board.missing.map((one) => ({ key: `m${one.link}${one.title}`, title: one.name ?? 'Paciente', detail: `«${one.title}» sin contestar${one.last ? ` desde el ${longDay(one.last)}` : ''}`, to: `/pacientes/${one.link}/seguimiento` })),
    ...without.map((one) => ({ key: `w${one.id}`, title: one.name ?? 'Paciente', detail: 'Todavía sin plan', to: `/pacientes/${one.id}` })),
  ];
  return <main className="page"><header className="head"><div><p>{new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>Hola, {hello}</h1></div><div className="head__actions"><Link className="btn btn--main" to="/pacientes?invitar=1">Invitar</Link><Link className="btn btn--plain" to="/agenda">Agenda</Link></div></header>
    <dl className="numbers"><div><dt>Activos</dt><dd>{active.length}{me.limits?.patients ? <small> de {me.limits.patients}</small> : null}</dd></div><div><dt>Nuevos este mes</dt><dd>{active.filter((one) => one.startedAt && one.startedAt > start(plusDays(today, -30))).length}</dd></div><div><dt>Citas hoy</dt><dd>{now.length}</dd></div><div><dt>Por atender</dt><dd>{todo.length}</dd></div></dl>
    <div className="split"><section><h2>Por atender</h2>{todo.length ? <ul className="rows">{todo.slice(0, 20).map((one) => <li key={one.key}><Link to={one.to}><strong>{one.title}</strong><span>{one.detail}</span></Link></li>)}</ul> : <p className="muted">{active.length ? 'Todo al día.' : 'Invita a tu primera persona para empezar.'}</p>}</section>
      <div><section><h2>Próximas citas</h2>{live.length ? <ul className="rows">{live.slice(0, 8).map((one) => <li key={one.id}><Link to="/agenda"><strong>{one.name ?? 'Sin nombre'}</strong><span>{when(one.starts)} · {one.modality === 'remote' ? 'En línea' : 'Presencial'}{one.state === 'requested' ? ' · por confirmar' : one.state === 'proposed' ? ' · sin respuesta' : ''}</span></Link></li>)}</ul> : <p className="muted">Nada en los próximos siete días.</p>}</section>
        <section><h2>Actividad</h2>{board.notices.length ? <ul className="rows rows--plain">{board.notices.slice(0, 10).map((one) => <li key={one.id}><strong>{NOTICE[one.kind] ?? one.kind}</strong><span>{[one.name, when(one.at)].filter(Boolean).join(' · ')}</span></li>)}</ul> : <p className="muted">Aquí verás lo que pase con tus pacientes.</p>}</section></div></div>
    <Button tone="quiet" onClick={() => void run(reload)}>Actualizar</Button></main>;
}
