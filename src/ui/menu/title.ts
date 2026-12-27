import { h, duration, num } from '../dom';
import { areaName } from '../names';
import type { GameState } from '../../shared/types';
import type { Ctx } from './ctx';
import { logo } from './logo';
import type { Screen } from './nav';
import { button } from './widgets';

export const summary = (s: GameState) => `Nível ${num(s.progress.level)}, ${areaName(s.area)}, ${duration(s.progress.playtime)}`;

/** `outdated` says whether the journey changed since this screen was drawn, and draws it again. */
export interface TitleActions { resume(): void; fresh(): void; outdated(): boolean; controls(): void; options(): void; credits(): void; fullscreen: (() => void) | null; download: (() => void) | null; leave: (() => void) | null }

/** `saved` is null when there is nothing to continue. `warning` is shown under the menu. */
export function titleScreen(ctx: Ctx, saved: GameState | null, warning: string, a: TitleActions): Screen & { refreshGlyphs(): void } {
  const foot = h('div', 'title-foot');
  const refreshGlyphs = () => foot.replaceChildren(...(ctx.input.device === 'touch' ? [] : [ctx.glyphs.rich('{ok} escolher')]));
  const start = () => {
    if (a.outdated()) return;
    if (!saved) return a.fresh();
    confirm(ctx, 'Começar de novo?', `A jornada salva (${summary(saved).replace('Nível', 'nível')}) será apagada quando a nova começar.`, 'Manter a jornada', 'Apagar e começar', a.fresh);
  };
  const list = h('nav', 'menu-list', { 'aria-label': 'Menu principal' },
    saved && button('Continuar', a.resume, 'mi big', summary(saved)),
    button('Novo jogo', start, saved ? 'mi' : 'mi big'), button('Controles', a.controls), button('Opções', a.options), button('Créditos e licenças', a.credits),
    a.fullscreen && button('Tela cheia', a.fullscreen), a.download && button('Baixar o jogo', a.download), a.leave && button('Sair do jogo', a.leave));
  refreshGlyphs();
  return {
    root: h('section', 'screen title', { 'aria-label': 'Tela inicial' }, h('div', 'title-main', null, logo(), h('p', 'title-line', null, 'O sino da cidade afogada parou. Desde então, ninguém termina de morrer.')),
      h('div', 'title-side', null, list, warning && h('p', 'title-warn', null, warning)), foot),
    back: () => {}, startGoes: true, refreshGlyphs,
  };
}

/** In-page question. The safe answer has the focus. */
export function confirm(ctx: Ctx, title: string, body: string, safe: string, danger: string, yes: () => void) {
  const no = button(safe, () => ctx.menus.pop(s), 'btn'), go = button(danger, () => { ctx.menus.pop(s); yes(); }, 'btn danger');
  const s: Screen = {
    dialog: true, first: () => no,
    root: h('section', 'screen ask', { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title }, h('div', 'ask-box', null, h('h2', '', null, title), h('p', '', null, body), h('div', 'ask-row', null, no, go))),
  };
  ctx.menus.push(s);
}
