import { h, duration, num } from '../dom';
import { areaName } from '../names';
import type { Ctx } from './ctx';
import type { Screen } from './nav';
import { button, Page } from './widgets';

export interface PauseActions { equipment(): void; controls(): void; options(): void; quit(): void; leave: (() => void) | null }

export function pauseScreen(ctx: Ctx, a: PauseActions, onClose: () => void): Screen & { refreshGlyphs(): void } {
  const page = new Page('Pausa', 'pause', ctx.glyphs, ['{ok} escolher', '{back} voltar ao jogo'], () => ctx.menus.back());
  const { progress: g, area } = ctx.game.state;
  const fact = (k: string, v: string) => h('div', '', null, h('dt', '', null, k), h('dd', '', null, v));
  page.body.append(
    h('nav', 'menu-list', { 'aria-label': 'Pausa' }, button('Voltar ao jogo', () => ctx.menus.pop(), 'mi big'), button('Equipamento', a.equipment), button('Controles', a.controls), button('Opções', a.options),
      button('Sair para o título', a.quit, 'mi', 'A jornada é salva antes'), a.leave && button('Sair do jogo', a.leave, 'mi', 'Salva e fecha a janela')),
    h('dl', 'facts', null, fact('Lugar', areaName(area)), fact('Nível', num(g.level)), fact('Almas', num(g.souls)), fact('Mortes', num(g.deaths)), fact('Tempo', duration(g.playtime))));
  return { root: page.root, closeOn: 'pause', onClose, refreshGlyphs: () => page.refreshGlyphs() };
}
