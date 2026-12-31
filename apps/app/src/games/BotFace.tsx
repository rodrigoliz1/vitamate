/** La cara de VITAMATE en la mesa: la misma hoja de la marca, con un tono por lugar. */
const TONES = ['#4a6b10', '#2f5b80', '#8f4a26', '#64406a', '#246260', '#7a5a14', '#3d4a8a'];
export const BOT_NAMES = ['Vita', 'Lima', 'Coral', 'Cielo', 'Sol', 'Menta'];
export function BotFace({ seat = 0, size = 44 }: { seat?: number; size?: number }) {
  return <span className="bot-face" style={{ width: size, height: size, background: TONES[seat % TONES.length] }} aria-hidden="true"><svg viewBox="0 0 40 40"><rect x="9" y="12" width="22" height="17" rx="7" /><path d="M20 12V7M20 7a2 2 0 1 0 0-.1" /><circle cx="15.500" cy="20" r="1.900" /><circle cx="24.500" cy="20" r="1.900" /><path d="M16 25c2.500 1.600 5.500 1.600 8 0" /></svg></span>;
}
