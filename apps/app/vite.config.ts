import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { build, defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

let connection: { url?: string; key?: string } = {};

export default defineConfig({
  resolve: {
    alias: {
      '@vitamate/i18n/jsx-runtime': fileURLToPath(new URL('./src/i18n/jsx-runtime.ts', import.meta.url)),
      '@vitamate/i18n/jsx-dev-runtime': fileURLToPath(new URL('./src/i18n/jsx-dev-runtime.ts', import.meta.url)),
      // Va antes: el alias de abajo también atraparía esta ruta.
      '@vitamate/domain/learn-content': fileURLToPath(new URL('../../packages/domain/src/learn/content/index.ts', import.meta.url)),
      '@vitamate/domain/lingo': fileURLToPath(new URL('../../packages/domain/src/lingo/index.ts', import.meta.url)),
      '@vitamate/domain/soul': fileURLToPath(new URL('../../packages/domain/src/soul/index.ts', import.meta.url)),
      '@vitamate/domain/pro': fileURLToPath(new URL('../../packages/domain/src/pro/index.ts', import.meta.url)),
      '@vitamate/expediente': fileURLToPath(new URL('../../packages/expediente/src/index.ts', import.meta.url)),
      '@vitamate/domain/run': fileURLToPath(new URL('../../packages/domain/src/run/index.ts', import.meta.url)),
      '@vitamate/domain': fileURLToPath(new URL('../../packages/domain/src/index.ts', import.meta.url)),
    },
  },
  plugins: [
    // Traduce los textos al dibujar; ver src/i18n/runtime.ts.
    react({ jsxImportSource: '@vitamate/i18n' }),
    {
      // Si Vite lo empaqueta aparte en desarrollo, el traductor queda con otra copia del idioma.
      name: 'vitamate-i18n-single-instance',
      config(config) {
        config.optimizeDeps = {
          ...config.optimizeDeps,
          include: [...(config.optimizeDeps?.include ?? []).filter((name) => !name.startsWith('@vitamate/i18n')), 'react/jsx-dev-runtime'],
          exclude: [...(config.optimizeDeps?.exclude ?? []), '@vitamate/i18n/jsx-runtime', '@vitamate/i18n/jsx-dev-runtime'],
        };
      },
    },
    {
      // El motor de VITARUN, aparte: el iPhone lo corre fuera de la página para seguir con la pantalla bloqueada.
      name: 'vitamate-run-engine',
      apply: 'build',
      async generateBundle() {
        const result = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: true, target: 'es2020', lib: { entry: fileURLToPath(new URL('../../packages/domain/src/run/native.ts', import.meta.url)), formats: ['iife'], name: 'VitaRunBundle' } } });
        const [{ output }] = Array.isArray(result) ? result : [result as { output: Array<{ type: string; code?: string }> }];
        this.emitFile({ type: 'asset', fileName: 'run-engine.js', source: (output.find(({ type }) => type === 'chunk') as { code: string }).code });
      },
    },
    {
      // Lo que vitamate.mx necesita para iniciar sesión. Son los mismos datos públicos que ya lleva esta app, así nunca se desfasan.
      name: 'vitamate-web-config',
      apply: 'build',
      configResolved({ env }) { connection = { url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_PUBLISHABLE_KEY }; },
      generateBundle() { this.emitFile({ type: 'asset', fileName: 'web-config.json', source: JSON.stringify(connection) }); },
    },
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'offline.html', 'media/**/*.webp'],
      manifest: {
        name: 'VITAMATE',
        short_name: 'VITAMATE',
        description: 'Tu coach personal de entrenamiento y nutrición.',
        theme_color: '#101214',
        background_color: '#101214',
        display: 'standalone',
        orientation: 'portrait-primary',
        lang: 'es-MX',
        categories: ['health', 'fitness', 'lifestyle'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp}'],
        // Sólo lo usa la app de iPhone.
        globIgnores: ['**/run-engine.js'],
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'ui-vendor': ['react', 'react-dom', 'react-router-dom', '@ionic/react', '@ionic/react-router'],
          'icons-vendor': ['ionicons/icons'],
          'supabase-vendor': ['@supabase/supabase-js'],
        },
      },
    },
  },
  // Expone Vite en la red local para probar la PWA desde el iPhone. Cuando
  // se abre mediante un túnel HTTPS, /v1 se reenvía localmente a la API para
  // que WebRTC mantenga un origen seguro sin publicar el puerto 3001.
  server: {
    port: 5173,
    host: '0.0.0.0',
    allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app'],
    proxy: {
      '/v1': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        // The browser's HTTPS tunnel Origin is not a public CORS origin for
        // the API. Vite is the same trusted local development process, so it
        // forwards as its local origin instead.
        headers: { origin: 'http://localhost:5173' },
      },
    },
  },
});
