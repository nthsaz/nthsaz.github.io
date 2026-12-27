import { h } from '../dom';
import apache from './apache-2.0.txt?raw';
import type { Ctx } from './ctx';
import type { Screen } from './nav';
import { Page } from './widgets';

const MIT = `The MIT License

three.js: Copyright © 2010-2026 three.js authors
Capacitor: Copyright (c) 2017-present Drifty Co.
Electron: Copyright (c) Electron contributors, Copyright (c) 2013-2020 GitHub Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** The official file, with its paragraphs on one line each so that they fit any screen. */
const APACHE = apache.trim().split(/\n\s*\n/).map(p => p.trim().replace(/\s*\n\s*/g, ' ')).join('\n\n');

export function creditsScreen(ctx: Ctx): Screen & { refreshGlyphs(): void } {
  const page = new Page('Créditos e licenças', 'credits', ctx.glyphs, ['{back} voltar'], () => ctx.menus.back());
  const part = (title: string, ...text: string[]) => h('section', '', null, h('h3', '', null, title), ...text.map(t => h('p', '', null, t)));
  page.body.append(h('div', 'prose', { tabindex: 0 },
    part('O jogo', 'O Último Dobre é uma obra original. A história, os nomes, os modelos, as texturas, as letras dos títulos, os ícones, os sons e a música foram feitos para ele e nascem do próprio código enquanto você joga. Não há imagens, fontes nem gravações de terceiros.'),
    part('Privacidade', 'O jogo não envia nada a ninguém. A jornada e as opções ficam salvas só neste aparelho, e apagar os dados do site ou do aplicativo apaga as duas.'),
    part('Bibliotecas de terceiros', 'O desenho em 3D usa a three.js. O aplicativo para Android usa também Capacitor, AndroidX, Kotlin e kotlinx.coroutines. Os de Windows e Linux usam Electron, e os avisos do Chromium vão junto com o programa.',
      'Todas permitem uso comercial. three.js, Capacitor e Electron seguem a licença MIT; AndroidX, Kotlin e kotlinx.coroutines, a Apache 2.0. Os textos estão abaixo, como as licenças pedem.'),
    h('pre', '', { lang: 'en' }, MIT), h('pre', '', { lang: 'en' }, APACHE)));
  return { root: page.root, refreshGlyphs: () => page.refreshGlyphs() };
}
