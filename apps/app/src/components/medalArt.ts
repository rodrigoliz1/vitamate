/** Dibujo de medallas y flama como texto SVG: sirve igual en pantalla y en la imagen para compartir. */
interface Metal { light: string; base: string; dark: string; ink: string }

const METALS: Metal[] = [
  { light: '#EFC7A6', base: '#CE8F66', dark: '#8E5736', ink: '#FFFFFF' },
  { light: '#E3EAE4', base: '#A9B8AD', dark: '#6A7A70', ink: '#23272B' },
  { light: '#FFE08A', base: '#E2AE3A', dark: '#9A6C12', ink: '#4A3205' },
  { light: '#DDF0A6', base: '#AFD83A', dark: '#5A7A16', ink: '#101214' },
  { light: '#A9CCF0', base: '#4B7FB5', dark: '#1F4470', ink: '#FFFFFF' },
  { light: '#E5B9DE', base: '#A05F9A', dark: '#5E2F5C', ink: '#FFFFFF' },
  { light: '#4A5158', base: '#1C2024', dark: '#0B0D0E', ink: '#C6E372' },
];
const LOCKED: Metal = { light: '#C9D0CA', base: '#A3ADA5', dark: '#7C877F', ink: '#EEF1EE' };

const stroke = (path: string) => `<path d="${path}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
const FLAME_PATH = 'M12.4 2.2c.5 3.4-1.1 4.9-2.7 6.7C8 10.800 6 12.700 6 16a6.300 6.300 0 0 0 12.600.2c0-2.600-1.100-4.300-2.100-5.800-.4 1.200-1 1.900-1.900 2.400.4-3.900-.3-7.900-2.200-10.600Z';
const ICONS: Record<string, string> = {
  streak: `<path d="${FLAME_PATH}" fill="currentColor"/>`,
  workouts: stroke('M3.500 9.500v5M6.500 7v10M17.500 7v10M20.500 9.500v5M6.500 12h11'),
  weeks: stroke('M5 6.500h14v13H5zM5 10.500h14M8.500 4v3.500M15.500 4v3.500M9 15l2.200 2.200L15.200 13.200'),
  meals: stroke('M4 11.500h16a8 8 0 0 1-5.500 7.600h-5A8 8 0 0 1 4 11.500ZM9 8c-1-1.300 1-2.200 0-3.700M13.500 8c-1-1.300 1-2.200 0-3.700'),
  records: stroke('M4 17.500l5-5.500 3.500 3 7-8.500M14.500 6.500h5v5'),
  volume: stroke('M8 9.500a4 4 0 1 1 8 0M6.700 9.500h10.600l2 10H4.700z'),
  protein: stroke('M12 3.500c3.300 0 6 5 6 9.200a6 6 0 0 1-12 0c0-4.200 2.700-9.200 6-9.200ZM9.200 13.500a3 3 0 0 0 2.300 2.600'),
  comeback: stroke('M8.500 5 4.500 9l4 4M4.500 9h9.500a5.500 5.500 0 0 1 0 11H9'),
  goal: stroke('M6.500 21V4M6.500 5h11l-2.500 3.700 2.500 3.800h-11'),
  level: '<path d="m12 3 2.700 5.600 6.100.8-4.500 4.200 1.100 6.100L12 16.700l-5.400 3 1.100-6.100-4.500-4.200 6.100-.8z" fill="currentColor"/>',
};

/** Borde ondulado de doce puntas, trazado una sola vez. */
const SEAL = (() => {
  const points: string[] = [];
  for (let index = 0; index <= 96; index += 1) {
    const angle = (index / 96) * Math.PI * 2;
    const radius = 54 + Math.cos(angle * 12) * 2.6;
    points.push(`${(60 + Math.sin(angle) * radius).toFixed(2)} ${(60 - Math.cos(angle) * radius).toFixed(2)}`);
  }
  return `M${points.join('L')}Z`;
})();

let sequence = 0;
export function medalSvg(icon: string, tier: number, size = 120): string {
  const metal = tier > 0 ? METALS[(tier - 1) % METALS.length] : LOCKED;
  const id = `medal${(sequence += 1)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${metal.light}"/><stop offset="1" stop-color="${metal.dark}"/></linearGradient>
      <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${metal.light}"/><stop offset=".45" stop-color="${metal.base}"/><stop offset="1" stop-color="${metal.dark}"/></linearGradient>
      <clipPath id="${id}c"><circle cx="60" cy="60" r="43"/></clipPath>
    </defs>
    <path d="${SEAL}" fill="url(#${id}a)"/>
    <circle cx="60" cy="60" r="46" fill="${metal.dark}" opacity=".45"/>
    <circle cx="60" cy="60" r="43" fill="url(#${id}b)"/>
    <g clip-path="url(#${id}c)"><path d="M8 62 62 8h20L8 82Z" fill="#fff" opacity=".2"/><path d="M8 96 96 8h7L8 103Z" fill="#fff" opacity=".14"/></g>
    <g transform="translate(33 33) scale(2.25)" color="${metal.ink}">${ICONS[icon] ?? ICONS.level}</g>
  </svg>`;
}

/** Tres capas independientes para que cada una se mueva a su propio ritmo. */
export function flameSvg(lit: boolean, size = 96): string {
  const [outer, middle, core] = lit ? ['#E2703A', '#F5A340', '#FFE08A'] : ['#A9B4AB', '#C2CBC4', '#DDE3DE'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 1 16.600 22" width="${size}" height="${size}" aria-hidden="true" focusable="false">
    <g class="flame-outer"><path d="${FLAME_PATH}" fill="${outer}"/></g>
    <g class="flame-middle"><path transform="translate(3.700 6.700) scale(.69)" d="${FLAME_PATH}" fill="${middle}"/></g>
    <g class="flame-core"><path transform="translate(7.100 12.200) scale(.42)" d="${FLAME_PATH}" fill="${core}"/></g>
  </svg>`;
}
