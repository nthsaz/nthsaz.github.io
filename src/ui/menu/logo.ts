import { TITLE } from '../../shared/content';
import { h, markup } from '../dom';
import { letterPath } from '../lettering';

/** The title as one cast plate: two lines of the same width between mouldings, and the O of DOBRE is a cracked bell seen from below. */
export function logo(): HTMLElement {
  const top = letterPath('O Último', 47), d = letterPath('D', 0), rest = letterPath('BRE', 16);
  const gap = 15, r = 51, ox = d.w + gap + r, bx = ox + r + gap, w = bx + rest.w, k = w / top.w;
  const crack = `M${ox + 20} -4 L${ox + 25} 9 L${ox + 17} 17 L${ox + 23} 28`;
  return h('h1', 'logo', null, h('span', 'sr', null, TITLE), markup(`<svg viewBox="-6 -52 ${(w + 12).toFixed(0)} 236" aria-hidden="true" focusable="false">
    <defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f3e6"/><stop offset="1" stop-color="#b4beb4"/></linearGradient>
    <radialGradient id="lr"><stop offset="0" stop-color="#ffd58a" stop-opacity=".85"/><stop offset=".45" stop-color="#ffb04e" stop-opacity=".25"/><stop offset="1" stop-color="#ffb04e" stop-opacity="0"/></radialGradient></defs>
    <g class="logo-shade"><path transform="scale(${k.toFixed(4)})" d="${top.d}"/><g transform="translate(0 66)"><path d="${d.d}"/><path transform="translate(${bx.toFixed(1)})" d="${rest.d}"/><circle cx="${ox}" cy="50" r="${r - 5}"/></g></g>
    <path fill="url(#lg)" transform="scale(${k.toFixed(4)})" d="${top.d}"/>
    <g transform="translate(0 66)">
      <path fill="url(#lg)" d="${d.d}"/><path fill="url(#lg)" transform="translate(${bx.toFixed(1)})" d="${rest.d}"/>
      <circle class="logo-glow" cx="${ox}" cy="50" r="${r + 8}" fill="url(#lr)"/>
      <circle cx="${ox}" cy="50" r="${r - 5}" fill="none" stroke="#c9d0c4" stroke-width="9.5"/>
      <circle cx="${ox}" cy="50" r="${r - 16}" fill="none" stroke="#8fa79d" stroke-width="2"/>
      <circle class="logo-clapper" cx="${ox}" cy="50" r="10" fill="#ffc46b"/>
      <path d="${crack}" fill="none" stroke="#0a1012" stroke-width="3.4" stroke-linejoin="bevel"/>
    </g>
    <g fill="#b98f55"><rect x="0" y="-46" width="${w.toFixed(1)}" height="3"/><rect x="0" y="-39.5" width="${w.toFixed(1)}" height="1.1"/><rect x="0" y="176" width="${w.toFixed(1)}" height="1.1"/><rect x="0" y="180.5" width="${w.toFixed(1)}" height="3"/></g>
  </svg>`));
}
