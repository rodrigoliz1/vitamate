import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const from = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({
  resolve: { alias: {
    '@vitamate/domain/pro': from('../../packages/domain/src/pro/index.ts'), '@vitamate/domain': from('../../packages/domain/src/index.ts'),
    '@vitamate/expediente': from('../../packages/expediente/src/index.ts'),
    // El mismo logotipo de la app, sin copiarlo.
    '@vitamate/brand': from('../app/src/brand/Logo.tsx'),
  }, dedupe: ['react', 'react-dom'] },
  plugins: [react()],
  server: { port: 5299, proxy: { '/v1': 'http://127.0.0.1:3001' } },
});
