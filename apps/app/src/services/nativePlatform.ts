import { isSocialPath } from '@vitamate/domain';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Keyboard, KeyboardStyle } from '@capacitor/keyboard';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { captureInvite } from './social';
import { supabase } from './supabase';
import { initializeReminderNotifications } from './reminders';
import { openPath } from './navigate';

export const isNativeIos = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

function clearNativeViewportState(): void {
  const activeElement = document.activeElement;
  if (activeElement instanceof HTMLElement) activeElement.blur();
  document.documentElement.classList.remove('native-keyboard-open');
  document.documentElement.style.removeProperty('--native-keyboard-height');
  window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: 'auto' }));
}

export function dismissNativeKeyboard(): void {
  clearNativeViewportState();
  if (Capacitor.isNativePlatform()) void Keyboard.hide().catch(() => undefined);
}

let currentTheme: 'light' | 'dark' = 'light';
let splashShown = true;

/** Una pantalla oscura en modo claro necesita la hora en blanco mientras se ve. */
let darkScreens = 0;
export function setDarkScreen(on: boolean): void { darkScreens += on ? 1 : -1; paintSystemBars(); }
function paintSystemBars(): void {
  const dark = splashShown || currentTheme === 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101214' : '#F6F7F3');
  // En Capacitor, Style.Light significa texto oscuro sobre fondo claro.
  if (Capacitor.isNativePlatform()) void StatusBar.setStyle({ style: dark || darkScreens > 0 ? Style.Dark : Style.Light }).catch(() => undefined);
}

export function setNativeTheme(theme: 'light' | 'dark'): void {
  currentTheme = theme;
  paintSystemBars();
  if (Capacitor.isNativePlatform()) void Keyboard.setStyle({ style: theme === 'dark' ? KeyboardStyle.Dark : KeyboardStyle.Light }).catch(() => undefined);
}

/** La pantalla de inicio es grafito en ambos temas: la hora va en blanco hasta que se retira. */
export function setSplashShown(shown: boolean): void {
  splashShown = shown;
  document.documentElement.classList.toggle('is-booting', shown);
  paintSystemBars();
}

/** Quita el fondo nativo cuando la animación web ya está pintada en el mismo color. */
export async function hideNativeSplash(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const hidden = SplashScreen.hide({ fadeOutDuration: 0 }).catch(() => undefined);
  await Promise.race([hidden, new Promise((resolve) => window.setTimeout(resolve, 120))]);
}

/** La barra ^ v ✓ tapa el chat; en formularios numéricos sí hace falta su botón Listo. */
export function setKeyboardAccessory(visible: boolean): void {
  if (isNativeIos) void Keyboard.setAccessoryBarVisible({ isVisible: visible }).catch(() => undefined);
}

/** Centra el campo activo dentro de la lista que lo contiene, ya con la altura reducida. */
function revealFocusedField(): void {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !field.matches('input, textarea, select')) return;
  if (field.closest('.coach-composer, .chat-composer, .story-viewer, .live')) return;
  field.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function handleDeepLink(urlString: string): Promise<void> {
  let url: URL;
  try { url = new URL(urlString); } catch { return; }
  if (url.protocol !== 'mx.vitamate:' && !(url.protocol === 'https:' && ['app.vitamate.mx', 'vitamate.mx'].includes(url.hostname))) return;
  const code = url.searchParams.get('code');
  if (code && supabase) await supabase.auth.exchangeCodeForSession(code).catch(() => undefined);
  const rawPath = url.protocol === 'mx.vitamate:'
    ? (url.host === 'auth' ? '/hoy' : `/${url.host}${url.pathname}`)
    : url.pathname;
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
  const allowed = new Set(['/hoy', '/nutricion', '/plan-semanal', '/entrenar', '/coach', '/progreso', '/cuenta', '/recordatorios', '/logros', '/ajustes', '/social', '/habitos', '/calendario', '/juegos']);
  if (path === '/social') captureInvite(url);
  const full = `${path}${path.startsWith('/social') && !url.searchParams.has('sesion') ? url.search : ''}`;
  const destination = isSocialPath(full) ? full : allowed.has(path) || isSocialPath(path) || /^\/(?:social\/u|aprende|habitos\/dejar|social\/tienda\/(?:p|t))\/[\w.-]+$/.test(path) ? path : '/hoy';
  openPath(`${destination}${destination.includes('?') ? '' : url.searchParams.has('checkout') || url.searchParams.has('sesion') ? url.search : ''}`);
}

export async function initializeNativePlatform(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  document.documentElement.classList.add('capacitor-native', `capacitor-${Capacitor.getPlatform()}`);
  await Promise.allSettled([
    StatusBar.setOverlaysWebView({ overlay: true }),
    Keyboard.setAccessoryBarVisible({ isVisible: true }),
    // El documento nunca se desplaza: solo lo hacen las listas internas. Así iOS
    // no empuja la pantalla completa al enfocar un campo.
    Keyboard.setScroll({ isDisabled: true }),
  ]);
  await initializeReminderNotifications().catch(() => undefined);
  const updateNetwork = (connected: boolean) => {
    document.documentElement.classList.toggle('native-offline', !connected);
    window.dispatchEvent(new CustomEvent('vitamate:network', { detail: { connected } }));
  };
  const status = await Network.getStatus().catch(() => null);
  if (status) updateNetwork(status.connected);
  await Network.addListener('networkStatusChange', ({ connected }) => updateNetwork(connected));
  await Keyboard.addListener('keyboardWillShow', ({ keyboardHeight }) => {
    document.documentElement.classList.add('native-keyboard-open');
    document.documentElement.style.setProperty('--native-keyboard-height', `${keyboardHeight}px`);
    window.requestAnimationFrame(() => {
      revealFocusedField();
      window.dispatchEvent(new CustomEvent('vitamate:keyboard'));
    });
  });
  document.addEventListener('focusin', () => {
    if (document.documentElement.classList.contains('native-keyboard-open')) window.requestAnimationFrame(revealFocusedField);
  });
  await Keyboard.addListener('keyboardWillHide', () => {
    document.documentElement.classList.remove('native-keyboard-open');
    document.documentElement.style.removeProperty('--native-keyboard-height');
  });
  await CapacitorApp.addListener('appUrlOpen', ({ url }) => { void handleDeepLink(url); });
  const launchUrl = await CapacitorApp.getLaunchUrl();
  if (launchUrl?.url) await handleDeepLink(launchUrl.url);
  await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      clearNativeViewportState();
      void Keyboard.hide().catch(() => undefined);
      window.dispatchEvent(new CustomEvent('vitamate:native-resume'));
    }
  });
  // Respaldo por si la animación no llegó a montarse.
  window.setTimeout(() => { void hideNativeSplash(); }, 1600);
}
