import type { BossKind } from '../../shared/types';

/** Original pieces written as text. A bar is one token per step: 'D3' or 'D3+F3' starts a note, '-' holds it, '.' is
 *  silence, 'x' and 'X' are soft and strong hits, 's' and 't' are extra strokes some percussion has.
 *  `form` lists the bars of a part by name; '.' is an empty bar. */
export type Instrument = 'baixo' | 'cordas' | 'coro' | 'orgao' | 'cravo' | 'metais' | 'tremolo' | 'tambor' | 'aro' | 'pa' | 'sino';
export interface Part { inst: Instrument; /** 0 always, 1 from phase 2, 2 when the boss is almost down */ layer: 0 | 1 | 2; g: number; form: string; bars: Record<string, string> }
export interface Score { name: string; /** brings every piece to the same measured loudness, under the sounds of the fight */ level: number; /** seconds */ step: number; steps: number; parts: Part[] }

const repeat = (s: string, n: number) => Array(n).fill(s).join(' ');
const hold = (chord: string, n: number) => [chord, ...Array(n - 1).fill('-')].join(' ');

/** Osório, o Coveiro: a dirge in twelve, at the pace of a man digging. The spade bites, drags and throws in the rhythm section. */
const coveiro: Score = {
  name: 'Mais uma cova', level: .38, step: .252, steps: 12,
  parts: [
    { inst: 'baixo', layer: 0, g: .5, form: 'A B C D A B E F', bars: {
      A: 'D2 - . D2 . Eb2 D2 - . C2 . Eb2', B: 'D2 - . D2 . Eb2 D2 - . F2 . Eb2', C: 'Bb1 - . Bb1 . C2 Bb1 - . A1 . C2',
      D: 'A1 - . A1 . Bb1 A1 - . C#2 . E2', E: 'G1 - . G1 . A1 G1 - . Bb1 . D2', F: 'Eb2 - . Eb2 . D2 A1 - . A1 . A1' } },
    { inst: 'cordas', layer: 0, g: .26, form: 'A B C D G H E F', bars: {
      A: 'D3 - - - - F3 E3 - - D3 - -', B: 'A3 - - - - G3 F3 - - E3 - -', C: 'F3 - - - - D3 Bb3 - - A3 - G3', D: 'E3 - - - - G3 C#4 - - - - -',
      E: 'Bb3 - - - - D4 G3 - - A3 - Bb3', F: 'G3 - - F3 - Eb3 E3 - - - - -', G: 'D4 - - - - C4 A3 - - F3 - -', H: 'E3 - - F3 - G3 A3 - - - - -' } },
    { inst: 'pa', layer: 0, g: .5, form: 'A A A B A A A B', bars: { A: 'X . . . s . X . . t . .', B: 'X . . . s . X . s . t .' } },
    { inst: 'tambor', layer: 0, g: .55, form: 'A A A B A A A B', bars: { A: 'X . . . . . x . . . . .', B: 'X . . . . . x . . x . x' } },
    { inst: 'coro', layer: 1, g: .24, form: 'A A C D A A E F', bars: {
      A: hold('D3+A3+D4+F4', 12), C: hold('Bb2+F3+D4+F4', 12), D: hold('A2+E3+C#4+E4', 12), E: hold('G2+D3+Bb3+D4', 12), F: `${hold('Eb3+Bb3+Eb4+G4', 6)} ${hold('A2+E3+C#4+E4', 6)}` } },
    { inst: 'metais', layer: 1, g: .3, form: 'A A C D A A E F', bars: {
      A: 'D3+A3 . . . . D3+A3 . . Eb3+Bb3 - . .', C: 'Bb2+F3 . . . . Bb2+F3 . . C3+G3 - . .', D: 'A2+E3 . . . . A2+E3 . . C#3+G3 - . .',
      E: 'G2+D3 . . . . G2+D3 . . A2+E3 - . .', F: 'Eb3+Bb3 . . . . Eb3+Bb3 A2+E3 - - A2+E3 . A2+E3' } },
    { inst: 'tambor', layer: 1, g: .5, form: 'A B', bars: { A: '. . x x . x . . x x . x', B: '. . x x . x . . X x x X' } },
    { inst: 'aro', layer: 1, g: .3, form: 'A', bars: { A: '. . x . . x . . x . x x' } },
    { inst: 'tremolo', layer: 2, g: .2, form: 'A A C D A A E F', bars: { A: hold('A4+D5', 12), C: hold('Bb4+D5', 12), D: hold('A4+C#5', 12), E: hold('G4+Bb4', 12), F: `${hold('G4+Eb5', 6)} ${hold('A4+C#5', 6)}` } },
  ],
};

/** Abadessa Inês: an office for one voice. In phase 1 she calls and two bars pass with no answer. In phase 2 something answers. */
const abadessa: Score = {
  name: 'Ofício sem resposta', level: .48, step: .139, steps: 16,
  parts: [
    { inst: 'orgao', layer: 0, g: .2, form: 'A A C A B C D D', bars: { A: hold('E2+E3+G3+B3', 16), B: hold('A1+E3+A3+C4', 16), C: hold('F2+F3+A3+C4', 16), D: hold('B1+D#3+F#3+A3', 16) } },
    { inst: 'cravo', layer: 0, g: .22, form: 'A A C A B C D E', bars: {
      A: 'E4 B3 G4 B3 E4 B3 F#4 B3 E4 B3 G4 B3 A4 G4 F#4 D#4', B: 'E4 C4 A4 C4 E4 C4 G4 C4 E4 C4 A4 C4 B4 A4 G4 E4', C: 'F4 C4 A4 C4 F4 C4 G4 C4 F4 C4 A4 C4 B4 A4 G4 F4',
      D: 'F#4 B3 D#4 B3 F#4 B3 A4 B3 F#4 B3 D#4 B3 C5 B4 A4 F#4', E: 'F#4 B3 D#4 B3 A4 B3 F#4 B3 B4 F#4 A4 D#4 F#4 B3 D#4 B3' } },
    { inst: 'coro', layer: 0, g: .34, form: 'P Q . . R S . .', bars: {
      P: 'B4 - - - - - C5 B4 A4 - - - G4 - - -', Q: 'F#4 - - - G4 - A4 - B4 - - - - - . .', R: 'E5 - - - - - D5 C5 B4 - - - A4 - - -', S: 'A4 - - - B4 - C5 - F4 - - - - - . .' } },
    { inst: 'tambor', layer: 0, g: .4, form: 'A', bars: { A: 'X . . . . . x . . . . . . . . .' } },
    { inst: 'coro', layer: 1, g: .3, form: '. . T U . . V W', bars: {
      T: 'F3+A3 - - - - - G3+B3 F3+A3 C3+F3 - - - A2+E3 - - -', U: 'E3+B3 - - - G3 - F#3 - E3+B3 - - - - - . .', V: 'D#3+F#3 - - - - - E3+G3 F#3+A3 B3 - - - A3 - - -', W: 'F#3+A3 - - - G3 - F#3 - D#3+B3 - - - - - . .' } },
    { inst: 'baixo', layer: 1, g: .42, form: 'A A C A B C D D', bars: {
      A: 'E2 . E2 . E2 . E2 . E2 . F2 . E2 . D2 .', B: 'A1 . A1 . A1 . A1 . A1 . C2 . B1 . A1 .', C: 'F2 . F2 . F2 . F2 . F2 . G2 . F2 . E2 .', D: 'B1 . B1 . B1 . B1 . D#2 . F#2 . D#2 . B1 .' } },
    { inst: 'tambor', layer: 1, g: .5, form: 'A A A B', bars: { A: '. . . x . . . . x . X . . x x .', B: '. . . x . . . . X . x x X . x x' } },
    { inst: 'aro', layer: 1, g: .26, form: 'A', bars: { A: '. x . x . x . X . x . x . X . x' } },
    { inst: 'tremolo', layer: 2, g: .19, form: 'A A C A B C D D', bars: { A: hold('E5+G5', 16), B: hold('E5+A5', 16), C: hold('F5+A5', 16), D: hold('D#5+F#5', 16) } },
  ],
};

/** O Rei sem Badalo: five beats, and the first eighth of every bar is a hole where a bell should be. In phase 2 it strikes. */
const rei: Score = {
  name: 'A nota que falta', level: .38, step: .187, steps: 10,
  parts: [
    { inst: 'baixo', layer: 0, g: .48, form: 'A A B D A A C E B B C D A E D D', bars: {
      A: '. D2 D2 . D2 . D2 C2 D2 F2', B: '. Bb1 Bb1 . Bb1 . Bb1 A1 Bb1 D2', C: '. G1 G1 . G1 . G1 A1 Bb1 D2', D: '. A1 A1 . A1 . C#2 E2 G2 E2', E: '. Eb2 Eb2 . Eb2 . G2 Eb2 Bb1 Eb2' } },
    { inst: 'metais', layer: 0, g: .3, form: 'A B C D E F G H I J K L M N O P', bars: {
      A: '. D4 - - - - F4 - E4 -', B: '. D4 - - - A3 - - - -', C: '. F4 - - - - G4 - F4 -', D: '. E4 - - - C#4 - - - -', E: '. A4 - - - - G4 - F4 -', F: '. E4 - - - F4 - D4 - -',
      G: '. G4 - - - - Bb4 - A4 -', H: '. G4 - - - Eb4 - - - -', I: '. D5 - - - - C5 - Bb4 -', J: '. Bb4 - - - A4 - F4 - -', K: '. Bb4 - - - - A4 - G4 -', L: '. A4 - - - G4 - E4 - C#4',
      M: '. D4 - F4 - A4 - - - -', N: '. G4 - - - F4 - Eb4 - -', O: '. E4 - - - - F4 - G4 -', P: '. A4 - - - - - - - -' } },
    { inst: 'cordas', layer: 0, g: .17, form: 'A A B D A A C E B B C D A E D D', bars: {
      A: `. ${hold('D3+A3+F4', 9)}`, B: `. ${hold('Bb2+F3+D4', 9)}`, C: `. ${hold('G2+D3+Bb3', 9)}`, D: `. ${hold('A2+E3+C#4', 9)}`, E: `. ${hold('Eb3+Bb3+G3', 9)}` } },
    { inst: 'tambor', layer: 0, g: .55, form: 'A A A B', bars: { A: '. X . . X . . x . .', B: '. X . . X . x x x x' } },
    { inst: 'sino', layer: 1, g: .5, form: 'A .', bars: { A: 'X . . . . . . . . .' } },
    { inst: 'tambor', layer: 1, g: .75, form: 'A', bars: { A: 'X . x . . x . . x .' } },
    { inst: 'coro', layer: 1, g: .26, form: 'A A B D A A C E B B C D A E D D', bars: {
      A: hold('D3+A3+D4+F4', 10), B: hold('Bb2+F3+D4+F4', 10), C: hold('G2+D3+Bb3+D4', 10), D: hold('A2+E3+A3+C#4', 10), E: hold('Eb3+Bb3+Eb4+G4', 10) } },
    { inst: 'cravo', layer: 1, g: .2, form: 'A A B D A A C E B B C D A E D D', bars: {
      A: 'D5 A4 F4 A4 D5 A4 F4 A4 E5 A4', B: 'D5 Bb4 F4 Bb4 D5 Bb4 F4 Bb4 C5 Bb4', C: 'D5 Bb4 G4 Bb4 D5 Bb4 G4 Bb4 A4 Bb4', D: 'E5 C#5 A4 C#5 E5 C#5 A4 C#5 G5 E5', E: 'Eb5 Bb4 G4 Bb4 Eb5 Bb4 G4 Bb4 F5 Eb5' } },
    { inst: 'aro', layer: 1, g: .28, form: 'A A A B', bars: { A: '. x x . x x . x x .', B: '. x x X x x X x X X' } },
    { inst: 'tremolo', layer: 2, g: .2, form: 'A A B D A A C E B B C D A E D D', bars: { A: hold('A5+D5', 10), B: hold('Bb5+D5', 10), C: hold('G5+D5', 10), D: hold('A5+C#5', 10), E: hold('G5+Eb5', 10) } },
  ],
};

/** Title screen: the tune that never reaches its last note. */
const titulo: Score = {
  name: 'Adro do Silêncio', level: 2.5, step: .235, steps: 16,
  parts: [
    { inst: 'cordas', layer: 0, g: .1, form: 'A . C . E . G .', bars: {
      A: hold('D3+A3', 16), C: hold('Bb2+F3', 16), E: hold('G2+D3', 16), G: `${hold('Eb3+Bb3', 8)} ${hold('A2+E3', 8)}` } },
    { inst: 'cravo', layer: 0, g: .2, form: 'A B C D E F G H', bars: {
      A: 'D4 . . . A4 . . . F4 . E4 . D4 . . .', B: '. . . . . . . . A3 . . . . . . .', C: 'D4 . . . F4 . . . Bb4 . A4 . F4 . . .', D: '. . . . . . . . C4 . . . . . . .',
      E: 'Bb3 . . . D4 . . . G4 . F4 . D4 . . .', F: '. . . . . . . . A3 . . . . . . .', G: 'G4 . . . Eb4 . . . C#4 . . . E4 . . .', H: repeat('.', 16) } },
  ],
};

export const SCORES: Record<BossKind | 'titulo', Score> = { coveiro, abadessa, rei_badalo: rei, titulo };

export interface Note { at: number; len: number; hz: string[]; hit: string }
/** One bar of text -> notes. Exported for the tests. */
export function readBar(text: string, steps: number): Note[] {
  const tokens = text.trim().split(/\s+/), out: Note[] = [];
  if (tokens.length !== steps) throw new Error(`compasso com ${tokens.length} de ${steps} tempos: ${text}`);
  tokens.forEach((k, at) => {
    if (k === '.') return;
    if (k === '-') { const last = out[out.length - 1]; if (!last || last.at + last.len !== at) throw new Error(`ligadura solta: ${text}`); last.len++; return; }
    out.push(/^[xXst]$/.test(k) ? { at, len: 1, hz: [], hit: k } : { at, len: 1, hz: k.split('+'), hit: '' });
  });
  return out;
}
