import { h, count, duration, num } from '../dom';
import { lettering } from '../lettering';
import type { Ctx } from './ctx';
import type { Screen } from './nav';
import { button } from './widgets';

/** After dying. The first time it explains the echo, because the player is about to need it. */
export function deathScreen(ctx: Ctx, first: boolean, rise: () => void): Screen {
  const m = ctx.game.state.echoMark, souls = m?.souls ?? 0;
  return {
    dialog: true, back: rise, startGoes: true,
    root: h('section', 'screen end death', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Você caiu' },
      lettering('Ainda não', 'end-title', 26),
      h('p', 'end-line', null, m ? souls ? `Seu eco ficou onde você caiu, com ${count(souls, 'alma', 'almas')}.` : 'Seu eco ficou onde você caiu.' : 'O sino mais próximo chama você de volta.'),
      first && m && h('p', 'end-help', null, 'Volte até a marca pálida e desperte seu eco. As almas voltam para você, e ele repete seus últimos 20 segundos, golpe por golpe, contra quem estiver à frente.'),
      button('Levantar', rise, 'btn')),
  };
}

export function victoryScreen(ctx: Ctx, stay: () => void, title: () => void): Screen {
  const g = ctx.game.state.progress, fact = (k: string, v: string) => h('div', '', null, h('dt', '', null, k), h('dd', '', null, v));
  return {
    dialog: true, back: stay, startGoes: true,
    root: h('section', 'screen end victory', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'O último dobre soou' },
      lettering('O último dobre soou', 'end-title', 22),
      h('p', 'end-line', null, 'A nota desceu a escadaria, atravessou a nave e chegou ao adro. Um por um, os que esperavam puderam ir.'),
      h('dl', 'facts row-facts', null, fact('Tempo', duration(g.playtime)), fact('Mortes', num(g.deaths)), fact('Nível', num(g.level))),
      h('div', 'ask-row', null, button('Ficar mais um pouco', stay, 'btn'), button('Voltar ao título', title, 'btn'))),
  };
}

/** This tab stopped because the journey went on somewhere else. */
export function overtakenScreen(here: () => void, title: () => void): Screen {
  const go = button('Continuar aqui', here, 'btn');
  return {
    dialog: true, back: title, first: () => go,
    root: h('section', 'screen ask', { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'A jornada seguiu em outra aba' }, h('div', 'ask-box', null, h('h2', '', null, 'A jornada seguiu em outra aba'),
      h('p', '', null, 'Você continuou o jogo em outra aba ou janela. Para não apagar o que fez lá, esta aqui parou.'),
      h('p', '', null, 'Continuar aqui traz a jornada para esta aba, do último ponto salvo na outra.'), h('div', 'ask-row', null, go, button('Voltar ao título', title, 'btn')))),
  };
}
