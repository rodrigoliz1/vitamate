// Las pistas de VITAMATE. Cada una declara su escala: si una nota se sale, la compilación falla.
import { Song } from './synth.mjs';

const each = (n, run) => { for (let i = 0; i < n; i += 1) run(i); };
/** Patrón de 16 pasos: "x" fuerte, "o" suave, "." silencio. */
const hits = (pattern, run) => [...pattern].forEach((mark, step) => { if (mark !== '.') run(step, mark === 'x' ? 1 : .5); });
/** Melodía: "paso:nota:duración" separados por espacio, en dieciseisavos. */
const line = (text) => text.trim().split(/\s+/).map((item) => item.split(':').map(Number));
const human = (s, amount = .006) => (s.rnd() - .5) * amount;

export const TRACKS = [
  { id: 'primer-paso', title: 'Primer paso', mood: 'energia', bpm: 122, bars: 30, hook: 8, scale: [0, 2, 4, 5, 7, 9, 10], // Fa mayor · house
    play(s, B) {
      const chords = [[53, 57, 60, 64], [50, 57, 60, 65], [46, 58, 62, 65], [48, 58, 60, 64]]; const roots = [41, 38, 34, 36];
      const tune = [line('0:72:3 3:69:3 6:72:2 8:76:4 14:74:2'), line('0:72:3 3:69:3 6:65:4 12:67:2 14:69:2'), line('0:70:3 3:74:3 6:77:2 8:74:6'), line('0:72:3 3:70:3 6:67:4 12:64:2 14:67:2')];
      each(B, (b) => { const c = b % 4; const full = b >= 8 && !(b >= 16 && b < 18); const drop = b >= 8 && b < 16 || b >= 18 && b < 28;
        if (b < 28) hits(full ? 'x...x...x...x...' : b >= 4 && b < 8 ? 'x...x...x...x...' : '', (p) => s.kick(s.at(b, p), 1));
        if (b >= 4 && b < 28) { hits('....x.......x...', (p) => s.clap(s.at(b, p), .9)); hits('..x...x...x...x.', (p) => s.hat(s.at(b, p), .85, { open: true, tau: .07 })); }
        if (drop) hits('xoxoxoxoxoxoxoxo', (p, v) => s.shaker(s.at(b, p), v * .8));
        // Acordes de piano house, sincopados.
        hits(b < 28 ? 'x..x..x...x..x..' : 'x...............', (p, v) => chords[c].forEach((n, i) => s.fm('keys', s.at(b, p) + i * .003, n + 12, b < 28 ? s.beat * .42 : s.beat * 4, .5 * v + .2, { ratio: 2, index: 1.2, indexTau: .12, tau: .7, pan: (i - 1.5) * .25 })));
        if (b >= 4 && b < 28) hits('..x..x....x..xx.', (p) => s.saw('bass', s.at(b, p), roots[c] + (p === 13 ? 12 : 0), s.beat * .3, .95, { cut: 380, env: 1_500, decay: .09, q: 1.3, square: true }));
        s.pad('pads', s.at(b), chords[c], s.beat * 4, drop ? .3 : .42, { cut: b < 8 ? 500 + b * 170 : 1_500 });
        if (drop) tune[c].forEach(([p, n, d]) => s.saw('lead', s.at(b, p), n, d * s.beat / 4 * .85, .5, { voices: 4, spread: .1, cut: 2_600, env: 2_600, decay: .2, width: .5 }));
      });
      s.riser(s.at(6), s.beat * 8); s.crash(s.at(8)); s.riser(s.at(16), s.beat * 8, .8); s.crash(s.at(18)); s.crash(s.at(28), .7);
      s.sidechain(['keys', 'bass', 'pads'], .62); s.echo('lead', 3, .4, .35); s.reverb({ keys: .35, lead: .35, pads: .3, drums: .05 }, { size: .82 });
      return { drums: .95, bass: .8, keys: .75, pads: .8, lead: .55, space: .8 };
    } },

  { id: 'sin-excusas', title: 'Sin excusas', mood: 'energia', bpm: 142, bars: 36, hook: 8, scale: [0, 2, 3, 5, 7, 8, 10, 11], // Do menor · trap con cencerro
    play(s, B) {
      const roots = [36, 36, 32, 31]; const chords = [[60, 63, 67], [60, 63, 67], [56, 60, 63], [55, 59, 62]];
      const bell = [line('0:72:3 3:75:3 6:79:2 8:77:3 11:75:3 14:74:2'), line('0:72:3 3:75:3 6:72:2 8:67:6'), line('0:72:3 3:75:3 6:80:2 8:79:3 11:75:3 14:72:2'), line('0:71:3 3:74:3 6:79:2 8:77:3 11:74:3 14:71:2')];
      each(B, (b) => { const c = b % 4; const on = b >= 8 && b < 20 || b >= 24 && b < 34;
        bell[c].forEach(([p, n, d]) => { s.fm('lead', s.at(b, p), n, d * s.beat / 4, .8, { ratio: 1.51, index: 1.1, indexTau: .06, tau: .28, pan: p % 2 ? .3 : -.3 }); if (on) s.fm('lead', s.at(b, p), n - 12, d * s.beat / 4, .5, { ratio: 1.51, index: 1, tau: .22 }); });
        if (on) {
          hits(c % 2 ? 'x.....x...x..x..' : 'x.....x.x.......', (p) => s.kick(s.at(b, p), 1, { tau: .12, tone: 52, click: .4 }));
          hits(c % 2 ? 'x.....x...x..x..' : 'x.....x.x.......', (p, _v) => s.sub(s.at(b, p), roots[c] + (p === 13 ? 12 : 0), s.beat * (p === 0 ? 1.4 : p === 13 ? .6 : 1), 1, { drive: 3.2, glide: p === 13 ? roots[c] : 0, tau: .9 }));
          s.clap(s.at(b, 8), 1); s.snare(s.at(b, 8), .7, { tau: .13 });
          each(16, (p) => { const roll = (b % 4 === 1 && p >= 12) || (b % 4 === 3 && p >= 4 && p < 8); if (roll) each(3, (k) => s.hat(s.at(b, p) + k * s.beat / 12, .45 + k * .14, { pan: (p - 8) / 12 })); else if (p % 2 === 0) s.hat(s.at(b, p), p % 4 ? .6 : .9); });
          if (c === 3) s.hat(s.at(b, 14), .9, { open: true });
        } else if (b >= 4) { hits('x...x...x...x...', (p) => s.hat(s.at(b, p), .5)); s.rim(s.at(b, 8), .6); }
        s.pad('pads', s.at(b), chords[c], s.beat * 4, .36, { cut: on ? 900 : 600, voices: 4 });
      });
      s.riser(s.at(6), s.beat * 8); s.crash(s.at(8)); s.riser(s.at(22), s.beat * 8, .8); s.crash(s.at(24)); s.crash(s.at(34), .7);
      s.sidechain(['pads'], .5); s.echo('lead', 3, .38, .3); s.reverb({ lead: .4, pads: .4, drums: .06 }, { size: .86 });
      return { drums: 1, bass: .82, lead: .62, pads: .7, space: .75 };
    } },

  { id: 'kilometro-cinco', title: 'Kilómetro cinco', mood: 'energia', bpm: 112, bars: 28, hook: 8, scale: [9, 11, 0, 2, 4, 5, 7], // La menor · synthwave
    play(s, B) {
      const chords = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]]; const roots = [33, 29, 36, 31];
      const tune = [line('0:76:6 6:74:2 8:72:4 12:71:2 14:72:2'), line('0:69:8 10:72:2 12:74:4'), line('0:76:6 6:79:2 8:76:4 12:74:2 14:72:2'), line('0:74:10 12:71:2 14:74:2')];
      each(B, (b) => { const c = b % 4; const beat = b >= 4 && b < 26; const lead = b >= 8 && b < 16 || b >= 20 && b < 26;
        if (beat) { hits('x...x...x...x...', (p) => s.kick(s.at(b, p), .95, { tau: .15 })); hits('....x.......x...', (p) => { s.snare(s.at(b, p), 1, { tau: .2, tone: 170 }); s.send('drums', 'verb', s.at(b, p), .3, .5); }); hits('x.xox.xox.xox.xo', (p, v) => s.hat(s.at(b, p), v * .7)); }
        if (b === 7 || b === 19) hits('........xxxxxxxx', (p) => s.conga(s.at(b, p), 57 - Math.floor((p - 8) / 2) * 5, .9, (p - 12) / 6));
        each(16, (p) => s.saw('bass', s.at(b, p), roots[c] + (p % 4 === 2 ? 12 : 0), s.beat * .2, b >= 26 ? .4 : .85, { cut: 420 + (beat ? 250 : 0), env: 900, decay: .08, q: 1.1 }));
        each(16, (p) => { const n = [0, 1, 2, 1][p % 4]; s.saw('arp', s.at(b, p), chords[c][n] + 12 + (p % 8 >= 4 ? 12 : 0), s.beat * .17, .42, { square: true, cut: 900 + Math.min(b, 12) * 130, env: 900, decay: .07, pan: Math.sin(p) * .6 }); });
        s.pad('pads', s.at(b), chords[c].map((n) => n + 0), s.beat * 4, .5, { cut: 1_100, voices: 6, spread: .2 });
        if (lead) tune[c].forEach(([p, n, d]) => s.saw('lead', s.at(b, p), n, d * s.beat / 4, .6, { voices: 2, spread: .12, cut: 2_300, env: 1_000, vibrato: .005, release: .2, width: .35 }));
      });
      s.crash(s.at(4), .8); s.crash(s.at(8)); s.riser(s.at(18), s.beat * 8, .7); s.crash(s.at(20)); s.crash(s.at(26), .8);
      s.sidechain(['bass', 'pads', 'arp'], .5, .16); s.echo('lead', 3, .42, .4); s.echo('arp', 3, .3, .25); s.reverb({ lead: .4, pads: .35, arp: .2, verb: .7 }, { size: .87 });
      return { drums: .95, bass: .7, arp: .45, pads: .75, lead: .6, verb: 0, space: .85 };
    } },

  { id: 'vuelta-olimpica', title: 'Vuelta olímpica', mood: 'energia', bpm: 172, bars: 44, hook: 16, scale: [2, 4, 6, 7, 9, 11, 1], // Re mayor · drum and bass melódico
    play(s, B) {
      const chords = [[59, 62, 66, 69], [55, 62, 66, 71], [50, 57, 66, 69], [57, 61, 64, 69]]; const roots = [35, 31, 38, 33];
      const tune = [line('0:78:4 4:76:4 8:74:6'), line('0:78:4 4:81:4 8:78:4 12:76:4'), line('0:74:6 8:76:4 12:78:4'), line('0:76:8 10:73:3 13:69:3')];
      each(B, (b) => { const c = Math.floor(b / 2) % 4; const on = b >= 16 && b < 40; const build = b >= 8 && b < 16;
        if (on) { hits('x.........x.....', (p) => s.kick(s.at(b, p), 1, { tau: .1, tone: 56, click: .5 })); hits('....x.......x...', (p) => s.snare(s.at(b, p), 1.05, { tone: 205, tau: .1 })); if (b % 2) hits('.......o.o......', (p) => s.snare(s.at(b, p), .3, { tau: .05 })); hits('xoxoxoxoxoxoxoxo', (p, v) => s.hat(s.at(b, p), v * .75)); hits('..x...x...x...x.', (p) => s.shaker(s.at(b, p), .5)); }
        if (build) hits(b < 12 ? 'x.......x.......' : b < 14 ? 'x...x...x...x...' : 'x.x.x.x.xxxxxxxx', (p) => s.snare(s.at(b, p), .35 + (b - 8) * .06, { tau: .07 }));
        if (b % 2 === 0) { s.pad('pads', s.at(b), chords[c], s.beat * 8, .5, { cut: on ? 1_700 : 500 + b * 90, attack: .3 }); if (on) { s.sub(s.at(b), roots[c], s.beat * 5.5, .9, { drive: 1.6 }); s.sub(s.at(b + 1, 8), roots[c] + 12, s.beat * 1.6, .7, { drive: 1.8 }); } }
        hits(b < 40 ? 'x..x..x..x..x.x.' : 'x...............', (p, v) => s.fm('keys', s.at(b, p), chords[c][(p * 3 + b) % 4] + 12, s.beat * .7, .55 * v + .15, { ratio: 3, index: .8, indexTau: .1, tau: .5, pan: Math.sin(p * 1.7) * .6 }));
        if (on && b >= 24 || b < 8 && b >= 4) tune[b % 4].forEach(([p, n, d]) => s.fm('lead', s.at(b, p), n, d * s.beat / 4, .7, { ratio: 1, index: 1.6, indexTau: .5, tau: 1.2, release: .25 }));
      });
      s.riser(s.at(12), s.beat * 16); s.crash(s.at(16)); s.crash(s.at(24), .8); s.crash(s.at(32), .8); s.crash(s.at(40), .7);
      s.sidechain(['pads', 'keys'], .45, .13); s.echo('keys', 3, .4, .35); s.echo('lead', 6, .35, .3); s.reverb({ keys: .4, lead: .4, pads: .4 }, { size: .88 });
      return { drums: .95, bass: .85, pads: .8, keys: .6, lead: .7, space: .9 };
    } },

  { id: 'calor-de-barrio', title: 'Calor de barrio', mood: 'fiesta', bpm: 94, bars: 24, hook: 4, scale: [9, 11, 0, 2, 4, 5, 7, 8], // La menor · reguetón
    play(s, B) {
      const chords = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]]; const roots = [33, 29, 36, 31];
      const tune = [line('0:76:2 3:76:2 6:74:2 8:72:3 11:74:2 14:76:2'), line('0:72:3 3:69:3 8:69:2 10:72:2 12:74:3'), line('0:76:2 3:76:2 6:79:2 8:76:3 11:74:2 14:72:2'), line('0:74:3 3:71:3 8:74:2 11:72:2 14:71:2')];
      each(B, (b) => { const c = b % 4; const on = b >= 4 && b < 12 || b >= 14 && b < 23;
        if (on) { hits('x...x...x...x...', (p) => s.kick(s.at(b, p), 1, { tau: .14 })); hits('...x..x....x..x.', (p) => { s.snare(s.at(b, p), p % 8 === 3 ? .8 : .95, { tone: 230, tau: .07 }); s.rim(s.at(b, p), .5); }); hits('x.x.x.x.x.x.x.x.', (p) => s.hat(s.at(b, p), .6)); hits('.o.o.o.o.o.o.oxx', (p, v) => s.shaker(s.at(b, p), v * .7));
          hits('x..x..x.x..x..x.', (p) => s.sub(s.at(b, p), roots[c] + (p === 14 ? 7 : 0) * (c === 3 ? 0 : 1), s.beat * .6, .95, { drive: 2, tau: .6 })); }
        if (b >= 2) hits('..x...x...x...x.', (p) => chords[c].forEach((n, i) => s.pluck('keys', s.at(b, p) + i * .004, n + 12, s.beat * .3, .6, { bright: .5, damp: .985, pan: (i - 1) * .35 })));
        s.pad('pads', s.at(b), chords[c], s.beat * 4, .34, { cut: 800, voices: 4 });
        if (b >= 4 && b < 12 || b >= 14) tune[c].forEach(([p, n, d]) => s.fm('lead', s.at(b, p) + human(s), n, d * s.beat / 4, .85, { ratio: 4, index: .9, indexTau: .07, tau: .5, ring: .25 }));
        else tune[c].forEach(([p, n, d]) => s.pluck('lead', s.at(b, p), n - 12, d * s.beat / 4 + .1, .9, { bright: .35 }));
      });
      s.riser(s.at(2), s.beat * 8, .8); s.crash(s.at(4), .8); s.riser(s.at(12), s.beat * 8, .8); s.crash(s.at(14), .8); s.crash(s.at(23), .5);
      s.sidechain(['pads', 'keys'], .4); s.echo('lead', 3, .35, .3); s.reverb({ lead: .3, keys: .3, pads: .3, drums: .04 }, { size: .8 });
      return { drums: .95, bass: .85, keys: .6, lead: .7, pads: .7, space: .7 };
    } },

  { id: 'cumbia-del-super', title: 'Cumbia del súper', mood: 'fiesta', bpm: 98, bars: 25, hook: 4, scale: [2, 4, 5, 7, 9, 10, 0, 1], // Re menor · cumbia electrónica
    play(s, B) {
      const chords = [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 61, 64]]; const roots = [38, 34, 36, 33];
      const tune = [line('0:81:2 2:81:2 4:77:2 6:74:4 10:77:2 12:81:2 14:82:2'), line('0:82:2 2:81:2 4:77:2 6:74:6 12:77:2 14:79:2'), line('0:79:2 2:79:2 4:76:2 6:72:4 10:76:2 12:79:2 14:81:2'), line('0:81:2 2:79:2 4:76:2 6:73:6 12:69:2 14:73:2')];
      each(B, (b) => { const c = b % 4; const end = b === B - 1; const ch = end ? 0 : c; const on = b >= 2 && !end; const lead = b >= 4 && b < 12 || b >= 16;
        if (on) { hits('x.......x.......', (p) => s.kick(s.at(b, p), .9)); hits('....x.......x...', (p) => s.rim(s.at(b, p), .9)); [0, 4, 8, 12].forEach((p) => { s.guiro(s.at(b, p), s.beat * .46, 1); s.guiro(s.at(b, p + 2), s.beat * .16, .7); s.guiro(s.at(b, p + 3), s.beat * .16, .6); });
          hits('..o...xx..o...xx', (p, v) => s.conga(s.at(b, p), p % 8 === 7 ? 55 : 60, v)); if (b >= 12 && b < 16) hits('x.x.x.x.x.x.x.x.', (p) => s.hat(s.at(b, p), .5));
          [[0, 0, 3], [8, 0, 1.7], [12, 7, 1.7]].forEach(([p, up, d]) => s.sub(s.at(b, p), roots[c] + (c === 1 ? up && 7 : up), s.beat * d * .5, .95, { drive: 1.8, tau: 1 })); }
        if (!end) hits('..x...x...x...x.', (p) => chords[ch].forEach((n, i) => s.saw('keys', s.at(b, p), n, s.beat * .28, .5, { square: true, cut: 1_500, env: 700, decay: .06, pan: (i - 1) * .4 })));
        if (lead && !end) tune[c].forEach(([p, n, d]) => { s.saw('lead', s.at(b, p), n - 12, d * s.beat / 4 * .85, .55, { voices: 2, spread: .16, cut: 2_600, vibrato: .006, width: .3 }); s.saw('lead', s.at(b, p), n, d * s.beat / 4 * .85, .22, { square: true, cut: 3_000, width: 0 }); });
        if (b >= 12 && b < 16) each(8, (p) => s.fm('lead', s.at(b, p * 2), chords[c][p % 3] + 12, s.beat * .4, .6, { ratio: 4, index: .7, indexTau: .05, tau: .35, pan: p % 2 ? .5 : -.5 }));
        if (end) { chords[0].forEach((n) => s.saw('keys', s.at(b), n, s.beat * 1.5, .5, { square: true, cut: 1_500 })); s.sub(s.at(b), 38, s.beat * 1.5, .9); s.kick(s.at(b)); s.crash(s.at(b), .6); }
      });
      s.crash(s.at(4), .6); s.crash(s.at(16), .6);
      s.echo('lead', 3, .3, .22); s.reverb({ lead: .25, keys: .25, drums: .05 }, { size: .76 });
      return { drums: .95, bass: .85, keys: .5, lead: .75, space: .7 };
    } },

  { id: 'azotea', title: 'Azotea', mood: 'fiesta', bpm: 106, bars: 26, hook: 4, scale: [4, 6, 7, 9, 11, 1, 2], swing: .12, // Mi menor · afro
    play(s, B) {
      const chords = [[59, 62, 66, 67], [57, 61, 64, 66], [55, 59, 62, 66], [57, 61, 64, 69]]; const roots = [40, 42, 43, 45];
      const tune = [line('0:79:3 3:78:3 6:74:4 11:71:2 13:74:3'), line('0:73:4 6:69:3 9:73:3 12:76:4'), line('0:78:3 3:74:3 6:71:4 11:74:2 13:78:3'), line('0:76:4 4:73:3 8:69:6')];
      each(B, (b) => { const c = b % 4; const on = b >= 4 && b < 24 && b !== 15; const lead = b >= 8 && b < 15 || b >= 16 && b < 24;
        if (on) { hits('x.....x...x.....', (p) => s.kick(s.at(b, p), .95)); hits('...x..x...x.....', (p) => s.rim(s.at(b, p), .8)); hits('....x.......x...', (p) => s.clap(s.at(b, p), .55)); hits('xoxoxoxoxoxoxoxo', (p, v) => s.shaker(s.at(b, p) + human(s), v)); hits('..o..x.o..o..x.x', (p, v) => s.conga(s.at(b, p), p === 5 || p === 13 ? 62 : 57, v * .9, .35));
          hits('x..x..x...x..x..', (p) => s.sub(s.at(b, p), roots[c] - (p === 10 ? 12 : 0), s.beat * .5, .9, { drive: 1.7, tau: .7 })); }
        hits(b >= 24 ? 'x...............' : 'x..x...x..x...x.', (p, v) => chords[c].forEach((n, i) => s.fm('keys', s.at(b, p) + i * .006 + human(s), n, s.beat * (b >= 24 ? 4 : .55), .55 * v, { ratio: 1, index: 1.3, tau: .8, pan: (i - 1.5) * .3, tremolo: .15 })));
        if (lead || b < 4) tune[c].forEach(([p, n, d]) => s.pluck('lead', s.at(b, p) + human(s), n - (b < 4 ? 12 : 0), d * s.beat / 4 + .12, .9, { bright: .55, damp: .993 }));
        if (lead) s.pad('pads', s.at(b), chords[c].slice(1), s.beat * 4, .3, { cut: 1_200 });
      });
      s.crash(s.at(4), .5); s.crash(s.at(16), .6); s.riser(s.at(14), s.beat * 8, .6);
      s.sidechain(['pads'], .4); s.echo('lead', 3, .4, .32); s.reverb({ lead: .35, keys: .3, pads: .4, drums: .05 }, { size: .82 });
      return { drums: .9, bass: .85, keys: .85, lead: .75, pads: .7, space: .8 };
    } },

  { id: 'avena-con-lluvia', title: 'Avena con lluvia', mood: 'enfoque', bpm: 78, bars: 20, hook: 4, scale: [10, 0, 2, 3, 5, 7, 9], swing: .3, // Si bemol mayor · lo-fi
    play(s, B) {
      const chords = [[51, 58, 62, 65, 67], [50, 57, 60, 65], [48, 58, 62, 63, 67], [53, 57, 60, 63, 67]]; const roots = [39, 38, 36, 41];
      const tune = [line('2:74:2 4:77:3 8:74:2 11:72:3'), line('0:69:6 10:70:2 12:72:4'), line('2:74:2 4:79:3 8:77:2 11:74:3'), line('0:72:5 6:69:2 10:67:5')];
      each(B, (b) => { const c = b % 4; const on = b >= 2 && b < 19;
        if (on) { hits('x......x..x.....', (p, v) => s.kick(s.at(b, p) + .004, v * .85, { tau: .11, punch: 110, click: .1 })); hits('....x.......x...', (p) => s.snare(s.at(b, p) + .014, .75, { tone: 175, tau: .08, bright: 3_200 })); hits('x.x.x.x.x.x.x.xo', (p, v) => s.hat(s.at(b, p) + human(s, .012), v * (p % 4 ? .5 : .7), { tau: .025 })); }
        chords[c].forEach((n, i) => { s.fm('keys', s.at(b) + i * .018, n, s.beat * 2.4, .62, { ratio: 1, index: 1.1, indexTau: .5, tau: 1.6, tremolo: .3, pan: (i - 2) * .16, ring: .06 }); if (i > 0) s.fm('keys', s.at(b, 10) + i * .012, n, s.beat * 1.3, .4, { ratio: 1, index: .9, tau: 1.2, tremolo: .3, pan: (i - 2) * .16 }); });
        if (b >= 2) { s.sub(s.at(b), roots[c] - (roots[c] > 40 ? 12 : 0), s.beat * 1.6, .85, { tau: 1.4 }); s.sub(s.at(b, 10), roots[c] - (roots[c] > 40 ? 12 : 0), s.beat * 1.1, .7, { tau: 1 }); }
        if (b >= 4 && b < 12 || b >= 14 && b < 19) tune[c].forEach(([p, n, d]) => s.pluck('lead', s.at(b, p) + human(s, .02), n, d * s.beat / 4 + .3, .7, { bright: .22, damp: .994, pan: .15 }));
      });
      s.crackle(1.1); s.wow(['keys', 'lead'], .0017); s.lowpass(['keys'], 2_600); s.lowpass(['drums'], 7_200);
      s.sidechain(['keys'], .25, .14); s.echo('lead', 3, .35, .25); s.reverb({ keys: .22, lead: .4, drums: .05 }, { size: .8, damp: .5 });
      return { drums: .85, bass: .8, keys: .95, lead: .8, fx: .7, space: .75 };
    } },

  { id: 'domingo-lento', title: 'Domingo lento', mood: 'enfoque', bpm: 86, bars: 22, hook: 4, scale: [7, 9, 11, 0, 2, 4, 6], swing: .24, // Sol mayor · soul suave
    play(s, B) {
      const chords = [[55, 59, 62, 66, 69], [52, 59, 62, 67], [48, 59, 64, 67], [50, 60, 64, 66]]; const roots = [31, 40, 36, 38];
      const tune = [line('0:74:3 3:76:2 6:78:4 12:74:3'), line('0:71:6 8:69:2 10:71:2 12:74:4'), line('0:76:3 3:74:2 6:71:4 11:67:4'), line('0:69:4 6:72:2 8:71:3 12:69:4')];
      each(B, (b) => { const c = b % 4; const on = b >= 2 && b < 21;
        if (on) { hits('x.....x...x.....', (p, v) => s.kick(s.at(b, p), v * .85, { tau: .12, click: .12 })); hits('....x.......x...', (p) => { s.snare(s.at(b, p) + .01, .55, { tau: .07, bright: 4_000 }); s.clap(s.at(b, p) + .01, .35); }); hits('x.xox.x.x.xox.x.', (p, v) => s.hat(s.at(b, p) + human(s, .01), v * .6)); hits('.......o.......o', (p) => s.hat(s.at(b, p), .5, { open: true, tau: .06 })); }
        hits('x.....x...x.....', (p, v) => chords[c].forEach((n, i) => s.pluck('keys', s.at(b, p) + i * .013, n, s.beat * (p ? .8 : 1.4), .52 * v + .1, { bright: .3, damp: .995, pan: (i - 2) * .22 })));
        chords[c].slice(1).forEach((n, i) => s.fm('pads', s.at(b) + i * .01, n + 12, s.beat * 3.6, .3, { ratio: 1, index: .7, indexTau: 1, tau: 2.4, attack: .06, tremolo: .35, pan: (i - 1) * .5 }));
        if (b >= 2) { s.sub(s.at(b), roots[c], s.beat * 1.3, .85, { tau: 1.2 }); s.sub(s.at(b, 6), roots[c], s.beat * .6, .6, { tau: .8 }); s.sub(s.at(b, 10), roots[c] + (c === 0 ? 7 : 0), s.beat * 1.1, .75, { tau: 1 }); }
        if (b >= 4 && b < 12 || b >= 14 && b < 21) tune[c].forEach(([p, n, d]) => s.fm('lead', s.at(b, p) + human(s, .015), n, d * s.beat / 4, .55, { ratio: 1, index: .5, indexTau: 1, tau: 2, attack: .03, release: .3 }));
      });
      s.crackle(.4); s.wow(['keys', 'pads'], .0011); s.echo('lead', 3, .35, .28); s.reverb({ keys: .3, lead: .45, pads: .35, drums: .05 }, { size: .83, damp: .45 });
      return { drums: .85, bass: .8, keys: .95, pads: .7, lead: .8, fx: .5, space: .8 };
    } },

  { id: 'luces-bajas', title: 'Luces bajas', mood: 'enfoque', bpm: 118, bars: 30, hook: 8, scale: [6, 8, 9, 11, 1, 2, 4], // Fa sostenido menor · deep house
    play(s, B) {
      const chords = [[54, 61, 64, 68, 69], [54, 61, 64, 68, 69], [50, 57, 61, 64, 66], [52, 59, 62, 66, 68]]; const roots = [30, 30, 38, 28];
      each(B, (b) => { const c = Math.floor(b / 2) % 4; const on = b >= 4 && b < 28; const more = b >= 8 && b < 16 || b >= 18 && b < 28;
        if (on && !(b >= 16 && b < 18)) hits('x...x...x...x...', (p) => s.kick(s.at(b, p), .95, { tau: .17, tone: 47, click: .12 }));
        if (on) { hits('..x...x...x...x.', (p) => s.hat(s.at(b, p), .7, { open: true, tau: .055 })); if (more) { hits('....x.......x...', (p) => s.clap(s.at(b, p), .6)); hits('.o.o.o.o.o.o.o.o', (p, v) => s.shaker(s.at(b, p), v)); hits('.......x..x.....', (p) => s.rim(s.at(b, p), .55, -.4)); } }
        hits(b % 2 ? '...x......x.....' : 'x.....x.........', (p, v) => chords[c].slice(1).forEach((n, i) => s.saw('keys', s.at(b, p), n, s.beat * .35, .55 * v, { voices: 2, spread: .08, cut: 700 + Math.min(b, 14) * 70, env: 1_500, decay: .13, release: .22, pan: (i - 1.5) * .25, width: .3 })));
        if (b >= 4) hits('..x..x.x..x..x.x', (p) => s.sub(s.at(b, p), roots[c] + (p === 13 ? 12 : 0), s.beat * .3, .95, { drive: 2.2, tau: .5 }));
        s.pad('pads', s.at(b), chords[c].slice(1), s.beat * 4, .3, { cut: 850 });
        if (more) line(b % 4 === 1 ? '6:73:3 10:76:4' : b % 4 === 3 ? '2:80:3 6:78:3 10:73:5' : '8:69:4').forEach(([p, n, d]) => s.fm('lead', s.at(b, p), n, d * s.beat / 4, .6, { ratio: 2, index: .8, indexTau: .2, tau: .9, release: .3 }));
      });
      s.riser(s.at(6), s.beat * 8, .5); s.riser(s.at(16), s.beat * 8, .6); s.crash(s.at(8), .5); s.crash(s.at(18), .6);
      s.sidechain(['keys', 'pads', 'bass'], .55); s.echo('keys', 3, .5, .42); s.echo('lead', 3, .5, .4); s.reverb({ keys: .4, lead: .5, pads: .4, drums: .03 }, { size: .87 });
      return { drums: .9, bass: .85, keys: .75, lead: .6, pads: .75, space: .85 };
    } },

  { id: 'amanecer-contigo', title: 'Amanecer contigo', mood: 'calma', bpm: 84, bars: 21, hook: 4, scale: [0, 2, 4, 5, 7, 9, 11], // Do mayor · guitarra y cuerdas
    play(s, B) {
      const chords = [[48, 55, 60, 64, 67], [43, 55, 59, 62, 67], [45, 52, 60, 64, 69], [41, 53, 60, 64, 69]];
      const tune = [line('0:76:6 6:79:2 8:76:6'), line('0:74:6 8:71:2 10:74:6'), line('0:72:6 6:76:2 8:72:6'), line('0:69:4 4:72:4 8:76:7')];
      const order = [0, 2, 3, 4, 3, 2, 4, 3];
      each(B, (b) => { const end = b === B - 1; const c = end ? 0 : b % 4;
        if (end) { chords[0].forEach((n, i) => s.pluck('keys', s.at(b) + i * .04, n, s.beat * 4, .8, { bright: .35, pan: (i - 2) * .2 })); return; }
        order.forEach((k, i) => s.pluck('keys', s.at(b, i * 2) + human(s, .012), chords[c][k], s.beat * (k === 0 ? 3 : 1.6), i === 0 ? .95 : .62 + s.rnd() * .12, { bright: .38, damp: .9965, pan: (k - 2) * .24 }));
        if (b >= 4) { s.pad('pads', s.at(b), chords[c].slice(1, 4).map((n) => n + 12), s.beat * 4.2, .34 + Math.min(b, 14) * .01, { cut: 1_300, spread: .1, vibrato: .003 }); s.sub(s.at(b), chords[c][0] - (chords[c][0] > 45 ? 12 : 0), s.beat * 3.4, .5, { tau: 2.5, drive: .8 }); }
        if (b >= 8) { hits('x.......x.......', (p) => s.kick(s.at(b, p), .5, { tau: .13, click: .05 })); hits('..o...o...o...o.', (p, v) => s.shaker(s.at(b, p), v * .8)); if (b >= 12) hits('....x.......x...', (p) => s.rim(s.at(b, p), .4)); }
        if (b >= 4) tune[c].forEach(([p, n, d]) => s.fm('lead', s.at(b, p) + human(s, .01), n, d * s.beat / 4 + .2, .6, { ratio: 2, index: .55, indexTau: .3, tau: 1.6, ring: .08, release: .4 }));
      });
      s.echo('lead', 4, .3, .22); s.reverb({ keys: .3, lead: .5, pads: .45, drums: .1 }, { size: .87, damp: .4 });
      return { drums: .7, bass: .7, keys: 1, pads: .75, lead: .7, space: .95 };
    } },

  { id: 'respira', title: 'Respira', mood: 'calma', bpm: 60, bars: 15, hook: 2, scale: [2, 4, 6, 7, 9, 11, 1], // Re mayor · ambiente
    play(s, B) {
      const chords = [[50, 57, 62, 66, 69], [47, 54, 62, 66, 73], [43, 55, 62, 66, 71], [45, 57, 61, 64, 69]];
      const drops = [line('2:81:4 7:78:4 12:86:4'), line('3:85:4 10:78:5'), line('1:83:4 6:81:4 13:78:3'), line('4:76:4 9:81:6')];
      each(B, (b) => { const c = b === B - 1 ? 0 : b % 4;
        s.pad('pads', s.at(b), chords[c], s.beat * 4.6, .7, { cut: 700 + 260 * Math.sin(b * .7), attack: 1.5, release: 2.2, spread: .12, width: .45 });
        s.sub(s.at(b), chords[c][0] - 12, s.beat * 4, .42, { tau: 6, drive: .7 });
        if (b >= 1 && b < B - 1) drops[c].forEach(([p, n, d]) => s.fm('lead', s.at(b, p) + human(s, .05), n, d * s.beat / 4 + .6, .38 + s.rnd() * .16, { ratio: 3.5, index: .42, indexTau: .3, tau: 1.8, release: .8, pan: (s.rnd() - .5) * 1.3 }));
        if (b >= 4 && b < B - 1) [0, 6, 11].forEach((p, i) => s.pluck('keys', s.at(b, p) + human(s, .03), chords[c][[1, 3, 2][i]] + 12, s.beat * 2, .5, { bright: .16, damp: .997, pan: (i - 1) * .5 }));
      });
      s.echo('lead', 3, .55, .5); s.echo('keys', 6, .45, .4); s.reverb({ pads: .5, lead: .8, keys: .7 }, { size: .925, damp: .4 });
      return { pads: .9, bass: .6, lead: .65, keys: .8, space: 1.2 };
    } },
];

export function render(track) {
  const { bpm, bars, swing = 0, id } = track;
  const song = new Song({ bpm, seconds: bars * 240 / bpm + .8, seed: [...id].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0) | 0, 7), swing });
  const known = new Set(track.scale);
  for (const name of ['saw', 'fm', 'pluck']) { const play = song[name]; song[name] = function check(bus, t, midi, ...rest) { if (!known.has(((midi % 12) + 12) % 12)) throw new Error(`${id}: la nota ${midi} se sale de la escala`); return play.call(this, bus, t, midi, ...rest); }; }
  const sub = song.sub; song.sub = function check(t, midi, ...rest) { if (!known.has(midi % 12)) throw new Error(`${id}: el bajo ${midi} se sale de la escala`); return sub.call(this, t, midi, ...rest); };
  const levels = track.play(song, bars);
  return { sides: song.master({ ...levels }), seconds: song.seconds, hook: track.hook * 240 / bpm };
}
