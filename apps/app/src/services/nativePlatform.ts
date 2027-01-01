import { isSocialPath } from '@vitamate/domain';
import { App as CapacitorApp } from '@capacitor/app';
import { keepInvite, readInvite } from '../pro/invite';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Keyboard, KeyboardStyle } from '@capacitor/keyboard';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { captureInvite } from './social';
import { supabase } from './supabase';
import { initializeReminderNotifications } from './reminders';
import { openPath, visit } from './navigate';

export const isNativeIos = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

function clearNativeViewportState(): void {
  const activeElement = document.activeElement;
  if (activeElement instanceof HTMLElement) activeElement.blur();
  closeKeyboardSpace();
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
  // Las esquinas del teclado dejan ver el fondo: que sea del color de la pantalla.
  document.documentElement.classList.toggle('is-dark-screen', dark);
  // En Capacitor, Style.Light significa texto oscuro sobre fondo claro.
  if (Capacitor.isNativePlatform()) void StatusBar.setStyle({ style: dark || darkScreens > 0 ? Style.Dark : Style.Light }).catch(() => undefined);
}

export function setNativeTheme(theme: 'light' | 'dark'): void {
  currentTheme = theme;
  paintSystemBars();
  if (Capacitor.isNativePlatform()) void Keyboard.setStyle({ style: theme === 'dark' ? KeyboardStyle.Dark : KeyboardStyle.Light }).catch(() => undefined);
}

/** Mientras algo claro cubre una pantalla oscura, la hora y el teclado van con el tema de la app. Regresa cómo dejarlo como estaba. */
export function borrowNativeTheme(): () => void {
  const before = currentTheme;
  setNativeTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  return () => setNativeTheme(before);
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
  if (!isNativeIos) return;
  void Keyboard.setAccessoryBarVisible({ isVisible: visible }).catch(() => undefined);
  // En los mismos chats, el teclado baja pegado al dedo.
  void KeyboardFollow.set({ on: !visible }).catch(() => undefined);
}
const KeyboardFollow = registerPlugin<{ set(options: { on: boolean }): Promise<void> }>('KeyboardFollow');

/** Lo que el campo ya queda separado de la orilla sin teclado: la barra de pestañas y el borde seguro. */
let floor = 0;
let following = false;
/** Ya lo soltaron: termina de cerrarse con la misma curva que el teclado. */
let landing = false;
const appBox = () => document.querySelector<HTMLElement>('ion-app');
function closeKeyboardSpace(): void {
  const box = appBox(), still = following || landing;
  following = false; landing = false;
  // Lo que bajó con el dedo ya está en su lugar: cerrar no se anima otra vez.
  if (still) box?.style.setProperty('transition', 'none');
  document.documentElement.classList.remove('native-keyboard-open');
  document.documentElement.style.removeProperty('--native-keyboard-height');
  box?.style.removeProperty('height');
  if (still) void box?.offsetHeight;
  box?.style.removeProperty('transition');
}
/** iOS avisa en cada cuadro cuánto mide el teclado mientras el dedo lo baja. Negativo: volvió a subir completo. */
function followKeyboard(event: Event): void {
  if (landing) return;
  const height = (event as CustomEvent<number>).detail;
  if (height < 0) { following = false; appBox()?.style.removeProperty('height'); appBox()?.style.removeProperty('transition'); return; }
  following = true;
  if (height <= floor) { closeKeyboardSpace(); following = height > 0; return; }
  document.documentElement.classList.add('native-keyboard-open');
  appBox()?.style.setProperty('transition', 'none');
  appBox()?.style.setProperty('height', `calc(100% - ${height}px)`);
}

/** Al abrir el teclado, iOS puede recorrer por dentro una pantalla que no se desliza y dejarla corrida. Se regresa a su sitio. */
function keepStill(event: Event): void {
  const box = event.target;
  if (!(box instanceof HTMLElement) || (!box.scrollTop && !box.scrollLeft) || box === document.activeElement || !box.contains(document.activeElement)) return;
  if (document.activeElement === document.body || !document.documentElement.classList.contains('native-keyboard-open')) return;
  const { overflowY, overflowX } = getComputedStyle(box);
  if (overflowY === 'hidden' && box.scrollTop) box.scrollTop = 0;
  if (overflowX === 'hidden' && box.scrollLeft) box.scrollLeft = 0;
}

/** Centra el campo activo dentro de la lista que lo contiene, ya con la altura reducida. */
function revealFocusedField(): void {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !field.matches('input, textarea, select')) return;
  if (field.closest('.coach-composer, .chat-composer, .story-viewer, .live, .chat-studio')) return;
  field.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function handleDeepLink(urlString: string): Promise<void> {
  let url: URL;
  try { url = new URL(urlString); } catch { return; }
  if (url.protocol !== 'mx.vitamate:' && !(url.protocol === 'https:' && ['app.vitamate.mx', 'vitamate.mx', 'www.vitamate.mx'].includes(url.hostname))) return;
  // Lo que se compartió desde Fotos ya espera en el teléfono.
  if (url.protocol === 'mx.vitamate:' && url.host === 'compartir') { window.dispatchEvent(new CustomEvent('vitamate:shared')); return; }
  const code = url.searchParams.get('code');
  if (code && supabase) await supabase.auth.exchangeCodeForSession(code).catch(() => undefined);
  // La llave de la invitación se guarda y no viaja en la dirección de ninguna pantalla.
  const invite = readInvite(url.searchParams);
  if (invite) keepInvite(invite);
  const rawPath = url.protocol === 'mx.vitamate:'
    ? (url.host === 'auth' ? '/hoy' : `/${url.host}${url.pathname}`)
    : url.pathname;
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;
  const allowed = new Set(['/hoy', '/nutricion', '/plan-semanal', '/entrenar', '/coach', '/progreso', '/cuenta', '/recordatorios', '/logros', '/ajustes', '/social', '/habitos', '/calendario', '/juegos', '/ajedrez', '/vitacoins', '/vitasoul', '/vitalingo', '/vitalearn', '/vitarun', '/mis-profesionales', '/pro']);
  if (path === '/social') captureInvite(url);
  const full = `${path}${path.startsWith('/social') && !url.searchParams.has('sesion') ? url.search : ''}`;
  const destination = isSocialPath(full) ? full : allowed.has(path) || isSocialPath(path) || /^\/vitarun\/(?:en-vivo|iniciar|(?:actividad|rutas|segmentos|clubes|live)\/[0-9a-f-]{36})$/.test(path) || /^\/(?:social\/u|aprende|habitos\/dejar|social\/tienda\/(?:p|t))\/[\w.-]+$/.test(path) ? path : '/hoy';
  // Al volver de pagar, la hoja que inició el pago sigue ahí.
  const paying = url.searchParams.has('checkout') || url.searchParams.has('sesion');
  (paying ? openPath : visit)(`${destination}${destination.includes('?') ? '' : paying ? url.search : ''}`);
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
  let settled = 0;
  window.addEventListener('keyboardFollow', followKeyboard);
  await Keyboard.addListener('keyboardWillShow', ({ keyboardHeight }) => {
    const root = document.documentElement, field = document.activeElement;
    const before = !root.classList.contains('native-keyboard-open') && field instanceof HTMLElement ? field.getBoundingClientRect().bottom : null;
    const box = appBox();
    following = false; landing = false;
    box?.style.removeProperty('height');
    root.classList.add('native-keyboard-open');
    // Se mide sin animación dónde queda el campo arriba y luego se deja subir como siempre.
    if (before !== null && field instanceof HTMLElement) {
      box?.style.setProperty('transition', 'none');
      const open = field.getBoundingClientRect().bottom;
      floor = Math.max(0, Math.min(160, open - before));
    }
    box?.style.removeProperty('transition');
    root.style.setProperty('--native-keyboard-height', `${keyboardHeight}px`);
    window.dispatchEvent(new CustomEvent('vitamate:keyboard'));
    // Cuando la pantalla ya tiene su nueva altura, el campo se acomoda.
    window.clearTimeout(settled);
    settled = window.setTimeout(() => { revealFocusedField(); window.dispatchEvent(new CustomEvent('vitamate:keyboard')); }, 260);
  });
  document.addEventListener('scroll', keepStill, true);
  document.addEventListener('focusin', () => {
    if (document.documentElement.classList.contains('native-keyboard-open')) window.requestAnimationFrame(revealFocusedField);
  });
  await Keyboard.addListener('keyboardWillHide', () => {
    window.clearTimeout(settled);
    if (!following || !document.documentElement.classList.contains('native-keyboard-open')) { closeKeyboardSpace(); return; }
    landing = true;
    const box = appBox();
    box?.style.setProperty('transition', 'height 250ms cubic-bezier(.38,.7,.125,1)');
    box?.style.setProperty('height', `calc(100% - ${floor}px)`);
    settled = window.setTimeout(closeKeyboardSpace, 260);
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
