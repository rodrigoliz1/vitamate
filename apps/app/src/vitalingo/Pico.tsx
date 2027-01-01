/** Pico, el colibrí de VitaLingo. Con `fire` vuela envuelto en llamas. */
export type Mood = 'idle' | 'happy' | 'sad' | 'cheer';
export function Pico({ mood = 'idle', size = 96, fire = false }: { mood?: Mood; size?: number; fire?: boolean }) {
  const glad = mood === 'happy' || mood === 'cheer';
  return <svg className={`pico is-${mood}${fire ? ' is-fire' : ''}`} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
    {fire && <g className="pico-flames"><path d="M62 124 C22 124 -8 98 -4 62 C-2 44 8 36 6 14 C18 24 24 34 24 44 C32 30 36 12 30 -12 C48 0 54 14 56 28 C64 12 68 -8 62 -30 C86 -14 92 8 92 26 C98 18 102 8 100 -6 C118 12 130 40 128 66 C126 100 102 124 62 124 Z" fill="#ff7a1f" /><path d="M62 118 C32 118 10 98 14 70 C16 56 24 50 24 36 C34 44 38 50 40 58 C46 44 48 30 44 14 C58 24 64 36 66 48 C74 36 76 20 72 2 C92 18 98 36 96 52 C102 48 104 40 104 30 C114 46 116 60 112 76 C106 104 88 118 62 118 Z" fill="#ffc23d" /></g>}
    <g className="pico-body">
    <path className="pico-tail" d="M38 74 L10 104 L32 98 L34 112 L52 82 Z" fill="#177e72" />
    <g className="pico-back"><path d="M54 56 C38 28 22 20 8 22 C18 34 24 56 50 68 Z" fill="#0f9f8f" /></g>
    <ellipse cx="62" cy="68" rx="27" ry="30" transform="rotate(28 62 68)" fill="#14b8a6" />
    <ellipse cx="68" cy="78" rx="16" ry="19" transform="rotate(30 68 78)" fill="#d9fbef" />
    <circle cx="76" cy="42" r="22" fill="#14b8a6" />
    {mood === 'cheer' ? <><path d="M93 36 L119 22 L97 44 Z" fill="#26313a" /><path d="M95 44 L116 46 L93 52 Z" fill="#3b4953" /></> : <path d="M94 40 L119 33 L95 50 Z" fill="#26313a" />}
    <path d="M62 52 C70 62 84 62 92 52 C86 66 68 68 62 52 Z" fill="#ff5d73" />
    {glad
      ? <><path d="M73 39 q6 -8 12 0" fill="none" stroke="#10242a" strokeWidth="4" strokeLinecap="round" /><circle cx="71" cy="47" r="4" fill="#ff8fa0" opacity=".7" /></>
      : <><circle cx="80" cy="39" r="6.5" fill="#fff" /><circle className="pico-eye" cx="81.5" cy={mood === 'sad' ? 41.5 : 39.5} r="4" fill="#10242a" /></>}
    {mood === 'sad' && <><path d="M72 29 L86 33" stroke="#10242a" strokeWidth="3" strokeLinecap="round" /><path className="pico-tear" d="M72 46 q-4 7 0 9 q4 -2 0 -9" fill="#7cc7ff" /></>}
    <g className="pico-front"><path d="M60 68 C48 46 32 40 20 46 C30 54 36 76 60 80 Z" fill="#c8f250" /></g>
    </g>
  </svg>;
}
