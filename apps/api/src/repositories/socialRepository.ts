import type { NewChallenge, SocialActivityUpdate, SocialOverview, SocialPerson, SocialRequestCard } from '@vitamate/domain';
import { requireSupabase } from '../services/supabase.js';

/** Las reglas viven en la base (migración 0019); aquí sólo se nombran sus errores. */
const ERRORS: Record<string, [status: number, message: string]> = {
  USERNAME_REQUIRED: [409, 'Primero elige tu username.'],
  USERNAME_INVALID: [400, 'Ese username no se puede usar. Prueba con otro.'],
  USERNAME_TAKEN: [409, 'Ese username ya está ocupado.'],
  USERNAME_COOLDOWN: [429, 'Puedes cambiar tu username una vez cada 14 días.'],
  ACTIVITY_INVALID: [400, 'Revisa los datos enviados.'],
  FRIEND_SELF: [400, 'Ese es tu propio username.'],
  FRIEND_NOT_FOUND: [404, 'No encontramos a esa persona. Revisa el username.'],
  FRIEND_LIMIT: [409, 'Llegaste al máximo de 100 amigos.'],
  REQUEST_LIMIT: [409, 'Tienes muchas solicitudes pendientes. Espera a que respondan.'],
  REQUEST_NOT_FOUND: [404, 'Esa solicitud ya no está disponible.'],
  CHEER_LIMIT: [429, 'Ya le mandaste varios ánimos hoy. Mañana puedes mandar más.'],
  CHALLENGE_INVALID: [400, 'Elige de 1 a 9 amigos para el reto.'],
  CHALLENGE_LIMIT: [409, 'Puedes tener hasta 10 retos a la vez.'],
  PROFILE_PRIVATE: [403, 'Este perfil es privado. Mándale una solicitud de amistad.'],
  FOLLOW_ONLY: [409, 'A esta cuenta sólo se le puede seguir.'],
  VERIFICATION_CLOSED: [403, 'Por ahora no puedes pedir la verificación.'],
  FOLLOW_LIMIT: [409, 'Llegaste al máximo de personas que puedes seguir.'],
  POST_NOT_FOUND: [404, 'Esto ya no está disponible.'],
  PIN_LIMIT: [409, 'Puedes fijar hasta tres comentarios. Quita uno para fijar otro.'],
  COMMENT_NOT_FOUND: [404, 'Ese comentario ya no está disponible.'],
  TRACK_NOT_FOUND: [404, 'Esa pista ya no está disponible. Elige otra.'],
  POST_LIMIT: [429, 'Publicaste mucho hoy. Mañana puedes seguir.'],
  HIGHLIGHT_LIMIT: [409, 'Puedes tener hasta 50 destacadas.'],
  STORY_NOT_FOUND: [404, 'Esa historia ya no está disponible.'],
  MOMENT_NOT_FOUND: [404, 'Ese momento ya no está disponible.'],
  MOMENT_DONE: [409, 'Ya compartiste tu momento de hoy.'],
  MOMENT_DAY: [400, 'Revisa la fecha de tu iPhone e inténtalo de nuevo.'],
  CHAT_CLOSED: [403, 'Esta persona no recibe mensajes de quien no es su amigo.'],
  CHAT_WAIT: [409, 'Ya le mandaste varios mensajes. Espera a que acepte tu solicitud.'],
  CHAT_TEXT: [403, 'Mientras no acepte tu solicitud, sólo puedes mandarle texto.'],
  CHAT_REQUESTS: [429, 'Mandaste muchas solicitudes de mensaje hoy. Mañana puedes mandar más.'],
  SEAL_REQUIRED: [426, 'Actualiza VITAMATE para escribir: los chats ahora van cifrados de extremo a extremo.'],
  PEER_NO_KEY: [409, 'Esta persona todavía no abre la versión nueva de VITAMATE. En cuanto la abra podrán escribirse con cifrado.'],
  KEYS_CHANGED: [409, 'Las llaves del chat cambiaron. Inténtalo de nuevo.'],
  KEY_EXISTS: [409, 'Tu cuenta ya tiene una llave en otro dispositivo.'],
  SUSPENDED: [403, 'Tu cuenta está suspendida: puedes leer y borrar lo tuyo, pero no publicar ni escribir. Escríbenos a soporte si crees que es un error.'],
  STAFF_ONLY: [403, 'Esta sección es sólo para quien modera.'],
  STAFF_TARGET: [409, 'Esa cuenta no se puede suspender.'],
  ORDER_OWN: [409, 'Es tu propio pedido: lo debe revisar otra persona del equipo.'],
  EDIT_CLOSED: [409, 'Sólo puedes editar un mensaje durante los primeros 15 minutos.'],
  ONCE_OPENED: [410, 'Esta foto ya se abrió.'],
  GROUP_PEOPLE: [400, 'Elige de 1 a 49 amigos para el grupo.'],
  GROUP_LIMIT: [429, 'Creaste muchos grupos hoy. Mañana puedes seguir.'],
  GROUP_FULL: [409, 'El grupo ya tiene 50 personas.'],
  GROUP_ADMIN: [403, 'Sólo quien administra el grupo puede hacer esto.'],
  GROUP_NOT_FOUND: [404, 'Ya no estás en este grupo.'],
  MEET_ADULTS: [403, 'Esta sección es sólo para mayores de 18 años.'],
  MEET_ZONE: [429, 'Ya cambiaste tu zona varias veces hoy. Mañana puedes volver a hacerlo.'],
  MEET_OFF: [409, 'Primero activa tu perfil para conocer gente.'],
  RUN_GONE: [404, 'Esto ya no está disponible.'],
  RUN_LIMIT: [409, 'Llegaste al límite. Borra algo que ya no uses o inténtalo mañana.'],
  RUN_TWICE: [409, 'Ya contaste otra actividad a esa misma hora.'],
  RUN_CLUB_ADMIN: [403, 'Sólo quien administra el club puede hacer esto.'],
  WORKOUT_NOT_FOUND: [404, 'Ese ejercicio ya no está disponible.'],
  PRIVATE_ADULTS: [403, 'Esta sección es sólo para mayores de 18 años.'],
  // Un solo mensaje para cualquier motivo: no se dice si es por edad, por decisión de la persona o por otra causa.
  PRIVATE_UNAVAILABLE: [409, 'Con esta persona no está disponible.'],
  PRIVATE_PENDING: [409, 'Ya le mandaste una solicitud. Espera su respuesta.'],
  PRIVATE_SOON: [409, 'Hoy ya le mandaste una solicitud. Puedes intentarlo mañana.'],
  PRIVATE_WAIT: [409, 'Esta persona ya respondió que no. Por ahora no se puede volver a enviar.'],
  PRIVATE_GONE: [404, 'Esa solicitud ya no está disponible.'],
  PROGRESS_ADULTS: [403, 'Las fotos de progreso son sólo para mayores de 18 años.'],
  PROGRESS_LIMIT: [409, 'Llegaste a 500 fotos. Borra alguna para agregar otra.'],
  STORY_REPOST: [403, 'Esta historia no se puede compartir en la tuya.'],
  STORY_POST: [403, 'Sólo se pueden agregar a tu historia publicaciones de perfiles abiertos o tuyas.'],
  SHOP_ADULT: [403, 'Para comprar, vender o anunciar necesitas ser mayor de edad. Revisa tu fecha de nacimiento en tu perfil.'],
  SHOP_SELLER: [409, 'Primero completa tu registro como vendedor.'],
  LIVE_NOT_FOUND: [404, 'Esta transmisión no está disponible.'],
  LIVE_OVER: [410, 'Esta transmisión ya terminó.'],
  LIVE_FULL: [409, 'La transmisión está llena. Inténtalo en un momento.'],
  LIVE_ADULT: [403, 'Para transmitir en vivo necesitas ser mayor de edad. Revisa tu fecha de nacimiento en tu perfil.'],
  LIVE_LIMIT: [429, 'Llegaste al máximo por ahora. Inténtalo más tarde.'],
  LIVE_SLOW: [429, 'Vas muy rápido. Espera un momento para comentar.'],
  LIVE_PRODUCTS: [409, 'Sólo puedes mostrar productos tuyos que estén a la venta.'],
  ADDRESS_LIMIT: [409, 'Puedes guardar hasta 10 direcciones. Quita alguna para agregar otra.'],
  ADDRESS_NOT_FOUND: [404, 'Esa dirección ya no existe.'],
  SHOP_STORE: [409, 'Primero crea tu tienda.'],
  SHOP_LIMIT: [429, 'Llegaste al máximo por ahora. Inténtalo más tarde.'],
  SHOP_STOCK: [409, 'Ya no queda suficiente de uno de los productos.'],
  SHOP_PRICE: [409, 'El precio cambió. Revisa tu carrito antes de seguir.'],
  SHOP_DELIVERY: [409, 'Uno de los productos no tiene ese tipo de entrega.'],
  SHOP_NO_CARD: [409, 'Esta tienda todavía no recibe pagos con tarjeta.'],
  PRODUCT_NOT_FOUND: [404, 'Ese producto ya no está disponible.'],
  ORDER_NOT_FOUND: [404, 'No encontramos ese pedido.'],
  ORDER_STEP: [409, 'El pedido cambió. Actualiza para ver cómo va.'],
  AD_NOT_FOUND: [404, 'Ese anuncio ya no está disponible.'],
  AD_POST: [409, 'Sólo puedes anunciar publicaciones tuyas que sean para todas las personas.'],
  GAME_NOT_FOUND: [404, 'Esa partida ya no está disponible.'],
  GAME_PEOPLE: [400, 'Revisa a quién invitas: tienen que ser tus amistades y caber en la mesa.'],
  GAME_FULL: [409, 'La sala ya está llena.'],
  GAME_CODE: [404, 'No encontramos una sala abierta con ese código.'],
  GAME_TOKEN: [409, 'Alguien ya eligió esa ficha. Prueba con otra.'],
  GAME_HOST: [403, 'Eso lo decide quien abrió la sala.'],
  GAME_ADULTS: [403, 'Las mesas con fichas y las apuestas de VITACOINS son sólo para mayores de 18 años. Revisa tu fecha de nacimiento en tu perfil.'],
  GAME_GUEST: [400, 'Alguien de tu lista no puede entrar a juegos con fichas. Prueben con un juego simple.'],
  COINS_SHORT: [409, 'No te alcanzan las VITACOINS para esta mesa.'],
  COINS_TABLES: [429, 'Ya abriste diez mesas con VITACOINS hoy. Mañana hay más, o juega de prueba.'],
  GAME_LIMIT: [429, 'Abriste muchas partidas hoy. Termina alguna o vuelve mañana.'],
  CALL_FRIENDS: [403, 'Sólo puedes llamar a tus amistades.'],
  CALL_ONGOING: [409, 'Ya estás en una llamada.'],
  CALL_LIMIT: [429, 'Llamaste muchas veces seguidas. Espera unos minutos.'],
  CALL_GONE: [410, 'La llamada ya terminó.'],
  MESSAGE_NOT_FOUND: [404, 'Ese mensaje ya no está disponible.'],
  CHALLENGE_NOT_FOUND: [404, 'Ese reto ya no está disponible.'],
};

export function socialError(error: { code?: string; message?: string }): Error {
  const known = ERRORS[error.message ?? ''];
  if (known) return Object.assign(new Error(known[1]), { statusCode: known[0], code: error.message });
  // La función todavía no existe: falta aplicar la migración.
  if (error.code === 'PGRST202') return Object.assign(new Error('La parte social estará disponible pronto.'), { statusCode: 503, code: 'SOCIAL_NOT_READY', exposeMessage: true });
  return Object.assign(new Error(error.message ?? 'Error de base de datos'), { cause: error });
}

export async function callSocial<T = null>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().rpc(name, args);
  if (error) throw socialError(error);
  return data as T;
}

const call = callSocial;

export const socialRepository = {
  available: (username: string) => call<boolean>('social_username_available', { p_username: username }),
  setUsername: (user: string, username: string) => call('social_set_username', { p_user: user, p_username: username }),
  setSharing: (user: string, sharing: boolean) => call('social_set_sharing', { p_user: user, p_sharing: sharing }),
  publish: (user: string, activity: SocialActivityUpdate) => call('social_publish', { p_user: user, p_activity: activity }),
  setEmailNotices: (user: string, enabled: boolean) => call('social_set_email_notices', { p_user: user, p_enabled: enabled }),
  async overview(user: string, today: string): Promise<SocialOverview> {
    const [overview, preference] = await Promise.all([
      call<SocialOverview>('social_overview', { p_user: user, p_today: today }),
      requireSupabase().from('social_profiles').select('email_notices').eq('user_id', user).maybeSingle(),
    ]);
    // Sin la migración 0020 la app simplemente no muestra ese ajuste.
    const emailNotices = (preference.data as { email_notices?: boolean } | null)?.email_notices;
    return overview.me && emailNotices !== undefined ? { ...overview, me: { ...overview.me, emailNotices } } : overview;
  },
  requestCard: (user: string, other: string, today: string) => call<SocialRequestCard>('social_request_card', { p_user: user, p_other: other, p_today: today }),
  claimRequestEmail: (sender: string, recipient: string) => call<{ email: string; locale: string | null; sender: SocialPerson; recipient: SocialPerson } | null>('social_claim_request_email', { p_sender: sender, p_recipient: recipient }),
  request: (user: string, username: string) => call<{ status: 'pending' | 'accepted'; userId: string; isNew: boolean }>('social_request_friend', { p_user: user, p_username: username }),
  accept: (user: string, other: string) => call('social_accept_friend', { p_user: user, p_other: other }),
  remove: (user: string, other: string) => call('social_remove_friend', { p_user: user, p_other: other }),
  block: (user: string, other: string, reason: string | null) => call('social_block', { p_user: user, p_other: other, p_reason: reason }),
  unblock: (user: string, other: string) => call('social_unblock', { p_user: user, p_other: other }),
  cheer: (user: string, other: string, kind: string) => call('social_cheer', { p_user: user, p_other: other, p_kind: kind }),
  readCheers: (user: string) => call('social_read_cheers', { p_user: user }),
  createChallenge: (user: string, challenge: NewChallenge, today: string) => call<string>('social_create_challenge', { p_user: user, p_challenge: challenge, p_today: today }),
  joinChallenge: (user: string, challenge: string, today: string) => call('social_join_challenge', { p_user: user, p_challenge: challenge, p_today: today }),
  leaveChallenge: (user: string, challenge: string) => call('social_leave_challenge', { p_user: user, p_challenge: challenge }),
};
