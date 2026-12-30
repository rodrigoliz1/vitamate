// Sube las pistas de music/out al almacén «music». Requiere la migración 0025 y haber corrido `node music/build.mjs`.
// Repetirlo reemplaza los mismos archivos. No muestra llaves.
//   node --env-file=.env.render scripts/upload-music.mjs
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('Falta la conexión con Supabase.');
const music = new URL('../../../music/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('catalog.json', music), 'utf8'));
const store = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }).storage.from('music');
await Promise.all(catalog.map(async ({ id }) => {
  const name = `${id}-1.m4a`;
  const bytes = await readFile(new URL(`out/${id}.m4a`, music));
  const { error } = await store.upload(name, bytes, { contentType: 'audio/mp4', cacheControl: '31536000', upsert: true });
  if (error) throw new Error(`${name}: ${error.message}`);
  const response = await fetch(store.getPublicUrl(name).data.publicUrl, { headers: { Range: 'bytes=0-15' } });
  console.log(name, bytes.length, response.status === 206 ? 'listo' : `revisar: ${response.status}`);
}));
