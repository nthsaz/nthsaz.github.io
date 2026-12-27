import type { ArmorId, CharmId, ItemRef, ShieldId, WeaponId } from '../shared/types';
import { markup } from './dom';

/** Line icons on a 32 grid, drawn for this game. "F:" paths are filled, the rest are stroked. */
const P = {
  // weapons
  espada: 'M26.5 5.5 25 11 14.5 21.5 10.5 17.5 21 7ZM7.5 16.5l8 8M10.5 21.5 6 26M21 11l-7.5 7.5',
  espadao: 'M19.5 3.5 28.5 12.5 16 25 7 16ZM12 20.5 5.5 27M17.5 9.5l5 5M14.5 12.5l5 5',
  lamina: 'M27.5 4.5C26.5 14 20.5 20 13.5 21.5l-3-3C17 16.5 22.5 11.5 27.5 4.5ZM7.5 17.5l7 7M10.5 21.5 6 26',
  lanca: 'M4.5 27.5 19 13M17 10 28 4 22 15ZM14 14.5l3.5 3.5M10 18.5l3.5 3.5',
  martelo: 'M5 27 15 17M20 6.5a5.8 5.8 0 1 1-.01 0ZM24.5 7.5 28 4M18.5 9l2.5 2.5-2 2 2.5 2.5',
  foice: 'M8.5 28.5 21.5 5.5M21.5 5.5C14 2.5 7 5 4 12.5c5-4 9.5-4.5 14.5-2.5M12 17l5 3',
  // shields
  broquel: 'M25.5 11.5a10.5 10.5 0 1 1-4.3-4.6M16 12a4 4 0 1 1-.01 0ZM21.2 6.9l-1.7 4.1 3.5 1-1 3 3.5-3.5|F:M9.5 8.7a1.1 1.1 0 1 1-.01 0ZM9.5 21a1.1 1.1 0 1 1-.01 0ZM22.5 21a1.1 1.1 0 1 1-.01 0Z',
  escudo_torre: 'M7.5 5h17v18.5L16 28l-8.5-4.5ZM7.5 12.5h17M7.5 19h17M16 5v23',
  // armor
  trapos: 'M11 5c2 3 8 3 10 0l5.5 5-3.5 4.5V28l-2.5-2.5L18 28l-2-2.5L14 28l-2.5-2.5L9 28V14.5L5.5 10ZM12 14c2.5 1.5 5.5 1.5 8 0M12 19c2.5 1.5 5.5 1.5 8 0',
  peregrino: 'M16 4c-4 0-6 3.5-6 7.5L5.5 27.5h21L22 11.5C22 7.5 20 4 16 4ZM12.5 12.5c0-3.5 1.5-5 3.5-5s3.5 1.5 3.5 5c-2 1.5-5 1.5-7 0ZM16 15v12.5',
  cavaleiro: 'M9.5 5.5 13 8c2 1.2 4 1.2 6 0l3.5-2.5 5 5.5-3.5 4v9c-2 3.5-14 3.5-16 0v-9l-3.5-4ZM16 9v17M8.5 18.5c4 2.5 11 2.5 15 0',
  sineiro: 'M16 4c-4.5 0-6 4-6.5 9.5S8.5 22 5.5 25.5h21C23.5 22 23 19 22.5 13.5S20.5 4 16 4ZM9.3 15h13.4M8.3 20.5h15.4M14 28h4',
  // charms
  dente: 'M10 6c2.5-2 4 .5 6 .5s3.5-2.5 6-.5c2.8 2.3 1.3 7 .3 10.5S21.5 27 19.5 27s-1.7-7-3.5-7-1.5 7-3.5 7-1.8-7-2.8-10.5S7.2 8.3 10 6Z',
  badalo: 'M16 3a2 2 0 1 1-.01 0ZM14.7 6.9 13.5 16M17.3 6.9 18.5 16M16 15.5a5.3 5.3 0 1 1-.01 0ZM13.5 27.5h5M16 26v1.5',
  vela: 'M12 14.5h8V27h-8ZM16 3.5c2.5 3 3 4.3 3 5.8a3 3 0 0 1-6 0c0-1.5.5-2.8 3-5.8ZM8 27h16M14 14.5v3',
  raiz: 'M16 4v8c0 5-6 4-7 9-.5 2.5-1.5 4-4 5.5M16 12c0 5 6 4 7 9 .5 2.5 1.5 4 4 5.5M16 13c-1.5 5 1.5 9 0 15M11.5 17c-2-.5-4 .2-5.5 1.8M20.5 17c2-.5 4 .2 5.5 1.8',
  // things
  frasco: 'M12.5 4h7M14 4v6.5L8 22c-1.3 2.8.3 5.5 3.3 5.5h9.4c3 0 4.6-2.7 3.3-5.5L18 10.5V4M11 17.5h10',
  bronze: 'M5 20.5 10.5 11h11l5.5 9.5-3.5 5h-15ZM10.5 11l3 9.5h5l3-9.5M5 20.5h22',
  almas: 'M16.5 3.5c5 5 7.5 9 7.5 14a8 8 0 0 1-16 0c0-3 1.2-5.3 3-7 .2 2.3 1 3.5 2.5 4.2-.3-4.2.5-8 3-11.2ZM16 26c-2 0-3.5-1.5-3.5-3.5 0-1.7 1.5-2.7 2.5-4.5 2.5 1.5 4.5 2.8 4.5 4.8A3.4 3.4 0 0 1 16 26Z',
  sino: 'M16 5c-5 0-6.5 4.5-7 9.5-.4 4.2-1.2 6.5-3.5 9h21c-2.3-2.5-3.1-4.8-3.5-9C22.5 9.5 21 5 16 5ZM16 5V2.5M13 26.5a3 3 0 0 0 6 0M8.6 18h14.8',
  marca: 'M16 4 22 16 16 28 10 16ZM16 11.5V20',
  // actions
  golpe: 'F:M27 4.5C26.5 17 18 25.5 5 27.5 15.5 22 22 14.5 27 4.5Z',
  pesado: 'F:M25 3.5C26 14.5 19.5 21 9.5 22 17 17 21.5 11.5 25 3.5Z|M4.5 28h23M7.5 24 5.5 20.5',
  bloquear: 'M16 3.5 26 7v8c0 6.5-4.5 10.5-10 13.5C10.5 25.5 6 21.5 6 15V7ZM16 9v13M11 13.5h10',
  aparar: 'M13 8.5 21 11.5V17c0 5-3.5 8.5-8 10.5C8.5 25.5 5 22 5 17v-5.5ZM22 7.5 25 4M25.5 11l4-1.5M18.5 5l.5-4',
  esquivar: 'M4.5 21.5C7 12 17 8 24 14.5M24.5 7.5V15H17M7 27h7M18 27h4',
  mira: 'M16 8a8 8 0 1 1-.01 0ZM16 3v6M16 23v6M3 16h6M23 16h6|F:M16 14.3a1.7 1.7 0 1 1-.01 0Z',
  trocar: 'M6 11.5h19L20 6.5M26 20.5H7l5 5',
  duasMaos: 'M16 3 18 6v11h-4V6ZM10 17h12M16 17v11.5M12.5 21h7M12.5 25h7',
  equipamento: 'M7 14.5C7 8 11 4 16 4s9 4 9 10.5V23l-4.5 5h-9L7 23ZM10.5 15.5h11M16 11v4.5M16 19v9M12 20.5v3M20 20.5v3',
  pausar: 'M11.5 8v16M20.5 8v16',
  toque: 'M16 5.5a10.5 10.5 0 1 1-.01 0ZM16 11.5a4.5 4.5 0 1 1-.01 0Z',
  correr: 'M8 20l8-8 8 8M8 27l8-8 8 8M8 13l8-8 8 8',
  girar: 'M10 9h12v18H10ZM4 14C4 7.5 8 4 14 4M11.5 1.5 14 4l-2.5 2.5M28 18c0 6.5-4 10-10 10M20.5 30.5 18 28l2.5-2.5',
  certo: 'M6 17l7 7L27 8', cadeado: 'M8 14h16v13H8ZM11.5 14c0-10 9-10 9 0M16 19v3.5',
  telaCheia: 'M5 12V5h7M20 5h7v7M27 20v7h-7M12 27H5v-7',
} as const;
export type IconName = keyof typeof P;

export function icon(name: IconName, cls = ''): SVGSVGElement {
  const parts = P[name].split('|').map(d => d.startsWith('F:') ? `<path class="fill" d="${d.slice(2)}"/>` : `<path d="${d}"/>`).join('');
  return markup(`<svg class="ico ${cls}" viewBox="0 0 32 32" aria-hidden="true" focusable="false">${parts}</svg>`);
}

export type ItemId = WeaponId | ShieldId | ArmorId | CharmId;
export const itemIcon = (i: ItemRef): IconName => i.type === 'bronze' ? 'bronze' : i.type === 'flask' ? 'frasco' : i.id;
