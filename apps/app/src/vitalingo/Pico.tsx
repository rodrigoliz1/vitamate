/** Pico, el colibrí de VitaLingo. */
export type Mood = 'idle' | 'happy' | 'sad' | 'cheer';
export function Pico({ mood = 'idle', size = 96 }: { mood?: Mood; size?: number }) {
  return <svg className={`pico is-${mood}`} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
    <path className="pico-tail" d="M38 74 L10 104 L32 98 L34 112 L52 82 Z" fill="#177e72" />
    <g className="pico-back"><path d="M54 56 C38 28 22 20 8 22 C18 34 24 56 50 68 Z" fill="#0f9f8f" /></g>
    <ellipse cx="62" cy="68" rx="27" ry="30" transform="rotate(28 62 68)" fill="#14b8a6" />
    <ellipse cx="68" cy="78" rx="16" ry="19" transform="rotate(30 68 78)" fill="#d9fbef" />
    <circle cx="76" cy="42" r="22" fill="#14b8a6" />
    <path d="M94 40 L119 33 L95 50 Z" fill="#26313a" />
    <path d="M62 52 C70 62 84 62 92 52 C86 66 68 68 62 52 Z" fill="#ff5d73" />
    {mood === 'happy' || mood === 'cheer'
      ? <path d="M73 39 q6 -8 12 0" fill="none" stroke="#10242a" strokeWidth="4" strokeLinecap="round" />
      : <><circle cx="80" cy="39" r="6.5" fill="#fff" /><circle cx="81.5" cy={mood === 'sad' ? 41.5 : 39.5} r="4" fill="#10242a" /></>}
    {mood === 'sad' && <><path d="M72 29 L86 33" stroke="#10242a" strokeWidth="3" strokeLinecap="round" /><path d="M72 46 q-4 7 0 9 q4 -2 0 -9" fill="#7cc7ff" /></>}
    <g className="pico-front"><path d="M60 68 C48 46 32 40 20 46 C30 54 36 76 60 80 Z" fill="#c8f250" /></g>
  </svg>;
}
