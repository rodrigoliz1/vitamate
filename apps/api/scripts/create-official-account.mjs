// Crea la cuenta oficial de VITAMATE en Amigos, una sola vez. Repetirlo no la duplica.
// Requiere la migración 0024. No muestra llaves ni guarda la contraseña: nadie entra con ella.
//   node --env-file=.env.render scripts/create-official-account.mjs avatar.jpg [username_por_verificar]
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const [avatarFile, verify] = process.argv.slice(2);
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!avatarFile || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('Falta el avatar o la conexión con Supabase.');
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const must = async (what, request) => { const { data, error } = await request; if (error) throw new Error(`${what}: ${error.message}`); return data; };

const photo = await readFile(avatarFile);
if (photo[0] !== 0xff || photo[1] !== 0xd8) throw new Error('El avatar debe ser JPEG.');
const taken = await must('username', db.from('social_profiles').select('user_id, official').eq('username', 'vitamate').maybeSingle());
if (taken && !taken.official) throw new Error('Alguien ya usa @vitamate. No se cambió nada.');
if (taken) console.log('La cuenta ya existía.');
else {
  const { user } = await must('cuenta', db.auth.admin.createUser({ email: 'social@vitamate.mx', password: randomBytes(36).toString('base64url'), email_confirm: true }));
  try {
    await must('nombre', db.from('profiles').upsert({ id: user.id, preferred_name: 'VITAMATE' }));
    const path = `${user.id}/${randomUUID()}.jpg`;
    await must('avatar', db.storage.from('social-media').upload(path, photo, { contentType: 'image/jpeg', cacheControl: '31536000' }));
    await must('perfil', db.rpc('social_make_official', { p_user: user.id, p_username: 'vitamate', p_bio: 'Entrena, come y descansa a tu ritmo. Una idea nueva cada día.', p_avatar: path }));
  } catch (error) { await db.auth.admin.deleteUser(user.id); throw error; }
  console.log('Cuenta creada.');
}
if (verify) console.log(`Verificar @${verify}:`, await must('verificación', db.rpc('social_verify', { p_username: verify, p_on: true })));
console.log('Publicado hoy:', await must('contenido', db.rpc('social_official_daily')));
