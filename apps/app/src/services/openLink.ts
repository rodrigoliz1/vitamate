import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

/** Páginas de fuera: en el iPhone se abren encima de la app; en la web, en otra pestaña. */
export const openLink = (url: string): void => { if (Capacitor.isNativePlatform()) void Browser.open({ url }).catch(() => undefined); else window.open(url, '_blank', 'noopener,noreferrer'); };
