import { h, pct } from '../dom';
import { defaults, RANGES, type Bus, type Settings } from '../settings';
import type { Ctx } from './ctx';
import type { Screen } from './nav';
import { button, choice, Page, slider, toggleRow, type Widget } from './widgets';

const dec = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function optionsScreen(ctx: Ctx, extra: { fullscreen: { get(): boolean; set(on: boolean): void } | null; replayHints(): void }): Screen & { refreshGlyphs(): void } {
  const page = new Page('Opções', 'options', ctx.glyphs, ['{ok} mudar', '{back} voltar'], () => ctx.menus.back());
  const s = ctx.settings, v = s.value, all: Widget[] = [];
  const add = (w: Widget) => { all.push(w); return w.el; };
  const range = (label: string, key: 'mouseSens' | 'padSens' | 'touchSens' | 'deadLeft' | 'deadRight' | 'camDistance' | 'textScale' | 'touchScale', show: (n: number) => string, note = '') =>
    add(slider(label, RANGES[key], () => v[key], n => s.set({ [key]: n } as Partial<Settings>), show, note));
  const flag = (label: string, key: 'invertY' | 'autoCamera' | 'vibration' | 'reducedMotion' | 'hints', note = '') =>
    add(toggleRow(label, () => v[key], on => s.set({ [key]: on } as Partial<Settings>), note));
  const volume = (label: string, bus: Bus) => add(slider(label, RANGES.volume, () => v.volume[bus], n => s.set({ volume: { ...v.volume, [bus]: n } }), pct));
  const part = (title: string, ...rows: (HTMLElement | null)[]) => h('section', 'opt', null, h('h3', '', null, title), ...rows);

  // Entering and leaving full screen takes a moment, and F11 does it too: the switch follows the window.
  const fs = extra.fullscreen, full = fs && toggleRow('Tela cheia', fs.get, fs.set), follow = () => full?.refresh();
  window.addEventListener('resize', follow); document.addEventListener('fullscreenchange', follow);
  page.body.append(h('div', 'opts', null,
    part('Imagem',
      add(choice('Qualidade', [['auto', 'Automática'], ['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']] as const, () => v.autoQuality ? 'auto' : v.quality,
        q => { if (q !== 'auto') s.set({ autoQuality: false, quality: q }); else if (!v.autoQuality) s.set({ autoQuality: true, quality: defaults().quality, judged: 0, raised: 0 }); }, 'Automática deixa a imagem mais leve se o jogo engasgar')),
      add(choice('Imagens por segundo', [['60', 'Poupar bateria'], ['tela', 'Máximo da tela']] as const, () => v.rate, r => s.set({ rate: r }), 'Mais imagens gastam mais bateria e esquentam o celular')),
      full && add(full),
      range('Tamanho do texto', 'textScale', pct), range('Distância da câmera', 'camDistance', n => `${dec(n)} m`),
      flag('Menos movimento', 'reducedMotion', 'Reduz tremor de câmera e animações')),
    part('Som', volume('Geral', 'geral'), volume('Música', 'musica'), volume('Efeitos', 'efeitos'), volume('Ambiente', 'ambiente'),
      add(choice('Onde você ouve', [['cheio', 'Fones ou caixas'], ['pequeno', 'Celular sem fones']] as const, () => v.output, o => s.set({ output: o }), 'O alto-falante do celular não toca graves: o jogo compensa'))),
    part('Câmera e controles',
      range('Sensibilidade do mouse', 'mouseSens', dec), range('Sensibilidade do controle', 'padSens', dec), range('Sensibilidade do toque', 'touchSens', dec),
      flag('Inverter câmera na vertical', 'invertY'), flag('Câmera acompanha', 'autoCamera', 'No controle e no toque, ela gira com quem anda de lado'),
      flag('Vibração', 'vibration'), range('Botões na tela', 'touchScale', pct, 'Tamanho dos botões de toque'),
      range('Zona morta esquerda', 'deadLeft', pct, 'Aumente se o personagem andar sozinho'), range('Zona morta direita', 'deadRight', pct, 'Aumente se a câmera girar sozinha'),
      add(choice('Desenho dos botões', [['auto', 'Automático'], ['letras', 'Letras'], ['posicao', 'Posição']] as const, () => v.padGlyphs, g => s.set({ padGlyphs: g }), 'Como o jogo mostra os botões do controle'))),
    part('Ajuda', flag('Dicas durante o jogo', 'hints'),
      h('div', 'row', null, h('div', 'row-label', null, h('span', '', null, 'Primeiros passos')), button('Mostrar as dicas de novo', () => { extra.replayHints(); done.textContent = 'As dicas voltam a aparecer.'; }, 'btn small')),
      h('div', 'row', null, h('div', 'row-label', null, h('span', '', null, 'Opções originais')), button('Restaurar', () => { s.reset(); for (const w of all) w.refresh(); done.textContent = 'Opções restauradas. Os botões que você trocou continuam como estão.'; }, 'btn small')))));
  const done = h('p', 'opt-done', { role: 'status' });
  page.body.append(done);
  return { root: page.root, refreshGlyphs: () => page.refreshGlyphs(), onClose: () => { window.removeEventListener('resize', follow); document.removeEventListener('fullscreenchange', follow); } };
}
