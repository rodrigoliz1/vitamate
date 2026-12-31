import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Un error al dibujar vaciaría la app entera. Aquí se explica y se puede seguir: los registros ya están guardados. */
export class Recover extends Component<{ children: ReactNode; onFail(): void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { this.props.onFail(); console.error('La pantalla falló', error, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="recover" role="alert">
      <h1>Algo falló en esta pantalla</h1>
      <p>Lo que registraste está guardado.</p>
      <button type="button" className="pill-button is-primary" onClick={() => window.location.assign('/hoy')}>Volver a Hoy</button>
      <button type="button" className="text-button" onClick={() => window.location.reload()}>Intentar de nuevo</button>
    </main>;
  }
}
