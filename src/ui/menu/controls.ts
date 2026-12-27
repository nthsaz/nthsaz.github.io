import { h } from '../dom';
import { keyGlyph, keyName, padGlyph, padName, TOUCH_ICONS } from '../glyphs';
import { icon } from '../icons';
import { ACTION_NAMES, ACTION_NOTES, ACTIONS, type Action, DEFAULT_KEYS, DEFAULT_PAD, PAD_ACTIONS, type PadAction } from '../input/actions';
import { bindKey, bindPad, clearKey, copyKeys, copyPad, keyConflict, padConflict, unboundKeys } from '../input/bindings';
import type { Captured } from '../input/input';
import type { Ctx } from './ctx';
import type { Screen } from './nav';
import { confirm } from './title';
import { button, Page, tabs } from './widgets';

const TOUCH_HELP: [Action | 'move' | 'look' | 'swipe', string, string][] = [
  ['move', 'Andar', 'Encoste o polegar no lado esquerdo e arraste. Empurre bem para a frente para correr.'],
  ['look', 'Câmera', 'Arraste no lado direito. Também funciona a partir dos botões de golpe.'],
  ['swipe', 'Trocar de alvo', 'Com a mira travada, deslize para um dos lados na metade direita da tela.'],
  ['light', 'Golpe leve', 'Toque.'], ['heavy', 'Golpe pesado', 'Toque, ou segure para carregar.'], ['block', 'Bloquear', 'Segure.'], ['parry', 'Aparar', 'Toque no instante do golpe.'],
  ['dodge', 'Esquivar e correr', 'Toque para esquivar, segure para correr.'], ['heal', 'Beber do frasco', 'O número é quantos restam.'], ['lock', 'Travar a mira', 'Toque de novo para soltar.'],
  ['swapWeapon', 'Trocar de arma', ''], ['twoHand', 'Empunhar com as duas mãos', ''], ['equipment', 'Equipamento', ''], ['pause', 'Pausar', ''],
];

export function controlsScreen(ctx: Ctx): Screen & { refreshGlyphs(): void } {
  const page = new Page('Controles', 'controls', ctx.glyphs, ['{tabs} trocar de aba', '{ok} mudar', '{back} voltar'], () => ctx.menus.back());
  const s = ctx.settings, status = h('p', 'opt-done', { role: 'status' });
  const keysPanel = h('div', 'binds'), padPanel = h('div', 'binds pad'), touchPanel = h('div', 'binds touch-help', { tabindex: 0 });

  const apply = (msg: string) => { ctx.input.applyBindings(); draw(); status.textContent = msg; };
  const listen = (kind: 'key' | 'pad', a: Action, done: (c: NonNullable<Captured>) => void) => {
    const box = h('section', 'screen ask', { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'Escolher botão' }, h('div', 'ask-box', { tabindex: 0 },
      h('h2', '', null, ACTION_NAMES[a]),
      h('p', '', null, kind === 'key' ? 'Aperte a tecla ou o botão do mouse que você quer usar. Shift pode entrar na combinação.' : 'Aperte o botão do controle que você quer usar.'),
      h('p', 'dim', null, kind === 'key' ? 'Esc cancela.' : 'Esc ou um toque na tela cancela. Sem resposta, volta sozinho.')));
    const screen: Screen = { dialog: true, root: box, back: () => {} };
    ctx.menus.push(screen);
    const timer = setTimeout(() => ctx.input.capturing && ctx.input.endCapture(null), kind === 'pad' ? 6000 : 15000);
    ctx.input.startCapture(kind, c => {
      clearTimeout(timer); ctx.menus.pop(screen);
      if (!c) { status.textContent = 'Nada mudou.'; return; }
      if ('refused' in c) { status.textContent = `${keyName(c.refused)} não pode ser usada: o navegador ou o sistema também reage a ela.`; ctx.sound('denied'); return; }
      done(c);
    });
  };
  const ask = (name: string, other: Action, yes: () => void) =>
    confirm(ctx, `${name} já tem função`, `Hoje serve para “${ACTION_NAMES[other]}”. Se você continuar, as duas ações trocam de lugar.`, 'Deixar como está', 'Trocar as duas', yes);

  const setKey = (a: Action, slot: 0 | 1) => listen('key', a, c => {
    if (!('key' in c)) return;
    const other = keyConflict(s.value.keys, a, c.key), next = bindKey(s.value.keys, a, slot, c.key);
    if (!next) return;
    const save = () => { s.set({ keys: next }); apply(`${ACTION_NAMES[a]}: ${keyName(c.key)}.${other ? ` ${ACTION_NAMES[other.action]} trocou de tecla.` : ''}`); };
    if (other) ask(keyName(c.key), other.action, save); else save();
  });
  const setPad = (a: PadAction) => listen('pad', a, c => {
    if (!('button' in c)) return;
    const other = padConflict(s.value.pad, a, c.button), next = bindPad(s.value.pad, a, c.button), name = padName(c.button, s.value, ctx.input.padId);
    if (!next) return;
    const save = () => { s.set({ pad: next }); apply(`${ACTION_NAMES[a]}: ${name}.${other ? ` ${ACTION_NAMES[other]} trocou de botão.` : ''}`); };
    if (other) ask(name, other, save); else save();
  });

  function label(a: Action) { const note = ACTION_NOTES[a]; return h('div', 'row-label', null, h('span', '', null, ACTION_NAMES[a]), note && h('small', '', null, note)); }
  function draw() {
    const { keys, pad } = s.value, empty = unboundKeys(keys), at = document.activeElement?.getAttribute('data-bind');
    keysPanel.replaceChildren(
      ...ACTIONS.map(a => h('div', `row${empty.includes(a) ? ' missing' : ''}`, null, label(a), h('div', 'slots', null, ...([0, 1] as const).map(slot => {
        const fixed = a === 'pause' && slot === 0, k = keys[a][slot];
        const b = h('button', 'bind', { type: 'button', 'data-bind': `${a}${slot}`, 'aria-label': `${ACTION_NAMES[a]}, ${slot ? 'segunda' : 'primeira'} tecla: ${k ? keyName(k) : 'nenhuma'}`, 'aria-disabled': fixed && 'true',
          click: () => { if (fixed) status.textContent = 'Esc sempre pausa: é a saída garantida.'; else setKey(a, slot); },
          keydown: (e: KeyboardEvent) => { if ((e.code === 'Delete' || e.code === 'Backspace') && k && !fixed) { e.preventDefault(); s.set({ keys: clearKey(keys, a, slot) }); apply(`${ACTION_NAMES[a]}: tecla removida.`); } } },
        k ? keyGlyph(k) : h('span', 'none', null, slot ? '+' : 'sem tecla'));
        return b;
      })))),
      h('div', 'row', null, h('small', 'row-label', null, 'Del apaga a tecla selecionada. A câmera também segue o mouse.'), button('Restaurar teclado e mouse', () => { s.set({ keys: copyKeys(DEFAULT_KEYS) }); apply('Teclado e mouse como no começo.'); }, 'btn small')));
    padPanel.replaceChildren(
      h('div', 'row fixed', null, h('div', 'row-label', null, h('span', '', null, 'Andar')), h('span', 'gl gl-stick', { role: 'img', 'aria-label': 'analógico esquerdo' }, 'L')),
      h('div', 'row fixed', null, h('div', 'row-label', null, h('span', '', null, 'Câmera'), h('small', '', null, 'Com a mira travada, um toque para o lado troca de alvo')), h('span', 'gl gl-stick', { role: 'img', 'aria-label': 'analógico direito' }, 'R')),
      ...PAD_ACTIONS.map(a => h('div', 'row', null, label(a), h('button', 'bind', { type: 'button', 'data-bind': `pad-${a}`, 'aria-label': `${ACTION_NAMES[a]}: ${padName(pad[a], s.value, ctx.input.padId)}`, click: () => setPad(a) }, padGlyph(pad[a], s.value, ctx.input.padId)))),
      h('div', 'row', null, h('small', 'row-label', null, 'Conecte o controle e aperte qualquer botão para o jogo reconhecer.'), button('Restaurar controle', () => { s.set({ pad: copyPad(DEFAULT_PAD) }); apply('Controle como no começo.'); }, 'btn small')));
    if (at) page.body.querySelector<HTMLElement>(`[data-bind="${at}"]`)?.focus({ preventScroll: true });
  }
  touchPanel.append(...TOUCH_HELP.map(([a, name, how]) => h('div', 'row fixed', null, h('span', 'gl gl-pic', null, icon(a === 'move' || a === 'look' || a === 'swipe' ? 'toque' : TOUCH_ICONS[a]!)), h('div', 'row-label', null, h('span', '', null, name), how && h('small', '', null, how)))));

  const t = tabs([{ label: 'Teclado e mouse', panel: keysPanel }, { label: 'Controle', panel: padPanel }, { label: 'Toque', panel: touchPanel }], () => { status.textContent = ''; });
  draw();
  page.body.append(t.el, status, h('div', 'tab-body', null, keysPanel, padPanel, touchPanel));
  t.select(ctx.input.device === 'pad' ? 1 : ctx.input.device === 'touch' ? 2 : 0);
  return { root: page.root, first: () => t.current, tab: t.tab, refreshGlyphs: () => { page.refreshGlyphs(); if (!ctx.input.capturing) draw(); } };
}
