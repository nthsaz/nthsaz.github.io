import { version } from '../../../package.json';
import { h } from '../dom';
import { deviceOf } from '../native';
import type { Ctx } from './ctx';
import type { Screen } from './nav';
import { Page } from './widgets';

const FILES = `https://github.com/nthsaz/nthsaz.github.io/releases/download/v${version}/ultimo-dobre-${version}-`;

/** Only on the site: where to get the apps, with the one for this device first. */
export function downloadScreen(ctx: Ctx): Screen & { refreshGlyphs(): void } {
  const page = new Page('Baixar o jogo', 'download', ctx.glyphs, ['{ok} baixar', '{back} voltar'], () => ctx.menus.back());
  const file = (name: string, label: string) => h('a', 'btn', { href: FILES + name }, label);
  const part = (title: string, text: string, ...files: HTMLElement[]) => h('section', '', null, h('h3', '', null, title), files.length > 0 && h('div', 'files', null, ...files), h('p', '', null, text));
  const parts = {
    windows: part('Windows', 'O arquivo ainda não tem assinatura digital, então o Windows avisa que não conhece o autor. Escolha “Mais informações” e depois “Executar assim mesmo”.', file('windows-instalador.exe', 'Instalador'), file('windows-portatil.exe', 'Sem instalar')),
    android: part('Android', 'Para Android 8 ou mais novo. Abra o arquivo no celular e permita instalar deste local quando ele perguntar.', file('android.apk', 'Aplicativo para Android')),
    apple: part('iPhone, iPad e Mac', 'Aqui o próprio site vira aplicativo. No iPhone e no iPad, toque em Compartilhar e em “Adicionar à Tela de Início”. No Mac, abra o site no Safari e escolha Arquivo e “Adicionar ao Dock”. Assim a jornada fica guardada: o Safari apaga o que os sites salvaram depois de uma semana sem visita.'),
    linux: part('Linux', 'Marque o arquivo como executável antes de abrir.', file('linux.AppImage', 'AppImage')),
  };
  const mine = parts[deviceOf(navigator.userAgent)];
  page.body.append(h('div', 'prose', { tabindex: 0 },
    h('section', '', null, h('p', '', null, 'O aplicativo abre direto, em tela cheia, e funciona sem internet. A jornada feita aqui no site não passa para ele.')),
    mine, ...Object.values(parts).filter(p => p !== mine)));
  return { root: page.root, refreshGlyphs: () => page.refreshGlyphs() };
}
