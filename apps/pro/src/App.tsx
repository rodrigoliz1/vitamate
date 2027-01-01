import { useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Redirect, Route, Switch, useHistory, useLocation } from 'react-router-dom';
import { Isotype } from '@vitamate/brand';
import type { PatientRow } from '@vitamate/domain/pro';
import { api, auth } from './api';
import { Gate } from './auth';
import { MeContext, useMe } from './me';
import { Button, Loading, Messages, Modal, useLoad } from './ui';
import { Agenda } from './pages/Agenda';
import { Configuracion } from './pages/Configuracion';
import { Equipo } from './pages/Equipo';
import { Inicio } from './pages/Inicio';
import { Mensajes } from './pages/Mensajes';
import { Paciente } from './pages/Paciente';
import { Pacientes } from './pages/Pacientes';
import { PlanNutricion } from './pages/PlanNutricion';
import { PlanEntrenamiento } from './pages/PlanEntrenamiento';
import { Plantillas } from './pages/Plantillas';
import { Reportes } from './pages/Reportes';
import { Revision } from './pages/Revision';
import { Planes } from './pages/Planes';

export const App = () => <Messages><BrowserRouter><Gate><Portal /></Gate></BrowserRouter></Messages>;

function Portal() {
  const { data: me, error, reload, set } = useLoad(() => api.me(), []);
  const location = useLocation(), [find, setFind] = useState(false), [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [location.pathname]);
  useEffect(() => { const keys = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setFind(true); } }; window.addEventListener('keydown', keys); return () => window.removeEventListener('keydown', keys); }, []);
  if (!me) return <main className="page"><Loading error={error} retry={reload} /></main>;
  const verified = me.profile?.state === 'verified', kinds = verified ? me.profile!.approved : [], desk = me.orgs.some((org) => org.state === 'active' && org.role !== 'professional');
  const nutrition = kinds.includes('nutrition'), people = nutrition ? 'Pacientes' : 'Clientes';
  const links: Array<[string, string, boolean]> = [['/', 'Inicio', verified], ['/pacientes', people, verified], ['/agenda', 'Agenda', verified || desk], ['/nutricion', 'Nutrición', nutrition], ['/entrenamiento', 'Entrenamiento', kinds.includes('training')], ['/plantillas', 'Plantillas', verified], ['/mensajes', 'Mensajes', verified], ['/reportes', 'Reportes', verified], ['/equipo', 'Mi equipo', verified || me.orgs.length > 0], ['/verificaciones', 'Verificaciones', me.owner], ['/configuracion', 'Configuración', true]];
  const home = verified ? null : desk ? '/agenda' : me.owner && !me.profile ? '/verificaciones' : '/configuracion';
  return <MeContext.Provider value={{ me, refresh: reload, set }}><div className="shell" data-menu={menu}>
    <a className="skip" href="#contenido">Ir al contenido</a>
    <header className="bar"><Button tone="quiet" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>☰ Menú</Button><Isotype /><b>PRO</b></header>
    <nav id="menu" className="side" aria-label="Principal"><div className="side__brand"><Isotype /><b>VITAMATE</b><i>PRO</i></div>{verified && <button type="button" className="side__find" onClick={() => setFind(true)}>Buscar <kbd>⌘K</kbd></button>}<ul>{links.filter(([, , show]) => show).map(([to, label]) => <li key={to}><NavLink exact={to === '/'} to={to}>{label}</NavLink></li>)}</ul><div className="side__me"><strong>{me.profile?.card.name ?? 'Tu cuenta'}</strong><button type="button" onClick={() => void auth.signOut()}>Cerrar sesión</button></div></nav>
    <div className="main" id="contenido" tabIndex={-1}><Switch>
      <Route path="/configuracion" component={Configuracion} />
      {me.owner && <Route path="/verificaciones" component={Revision} />}
      {(verified || desk) && <Route path="/agenda" component={Agenda} />}
      {(verified || me.orgs.length > 0) && <Route path="/equipo" component={Equipo} />}
      {verified && <Route exact path="/" component={Inicio} />}
      {verified && <Route exact path="/pacientes" component={Pacientes} />}
      {verified && <Route path="/pacientes/:id/:tab?" component={Paciente} />}
      {nutrition && <Route exact path="/nutricion" render={() => <Planes kind="nutrition" />} />}
      {nutrition && <Route path="/nutricion/:link/:plan" component={PlanNutricion} />}
      {kinds.includes('training') && <Route exact path="/entrenamiento" render={() => <Planes kind="training" />} />}
      {kinds.includes('training') && <Route path="/entrenamiento/:link/:plan" component={PlanEntrenamiento} />}
      {verified && <Route path="/plantillas" component={Plantillas} />}
      {verified && <Route path="/mensajes/:id?" component={Mensajes} />}
      {verified && <Route path="/reportes" component={Reportes} />}
      <Redirect to={home ?? '/'} />
    </Switch></div>
    {find && verified && <Finder onClose={() => setFind(false)} />}
  </div></MeContext.Provider>;
}
function Finder({ onClose }: { onClose(): void }) {
  const [query, setQuery] = useState(''), { data } = useLoad(() => api.patients(), []), history = useHistory(), { me } = useMe();
  const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const found = (data?.patients ?? []).filter((one: PatientRow) => one.state === 'active' && plain(one.name ?? '').includes(plain(query))).slice(0, 8), go = (path: string) => { onClose(); history.push(path); };
  return <Modal title={me.profile?.approved.includes('nutrition') ? 'Buscar paciente' : 'Buscar cliente'} onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); if (found[0]) go(`/pacientes/${found[0].id}`); }}><input autoFocus type="search" aria-label="Nombre" placeholder="Nombre" value={query} onChange={({ target }) => setQuery(target.value)} /></form><ul className="rows">{found.map((one) => <li key={one.id}><button type="button" onClick={() => go(`/pacientes/${one.id}`)}><strong>{one.name ?? 'Sin nombre'}</strong></button></li>)}</ul>{data && !found.length && <p className="muted">Nadie coincide.</p>}</Modal>;
}
