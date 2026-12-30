import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { languageReady } from './state/language';
import App from './App';
import { initializeNativePlatform } from './services/nativePlatform';
import './index.css';

void initializeNativePlatform().catch(() => console.warn('No fue posible preparar todas las funciones del dispositivo.'));
if (import.meta.env.PROD && !Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.warn('No se pudo registrar el service worker.', error);
    });
  }, { once: true });
}

// Una pestaña abierta desde antes pide archivos de una versión que ya no existe: se recarga una vez.
window.addEventListener('vite:preloadError', (event) => {
  if (Date.now() - Number(window.sessionStorage.getItem('vitamate.reloaded') ?? 0) < 60_000) return;
  event.preventDefault();
  window.sessionStorage.setItem('vitamate.reloaded', String(Date.now()));
  window.location.reload();
});

// La interfaz no se acerca; las fotos sí, con su propio gesto.
for (const name of ['gesturestart', 'gesturechange']) document.addEventListener(name, (event) => event.preventDefault(), { passive: false });
document.addEventListener('touchmove', (event) => { if (event.touches.length > 1 && event.cancelable) event.preventDefault(); }, { passive: false });
void languageReady.then(() => ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
));
