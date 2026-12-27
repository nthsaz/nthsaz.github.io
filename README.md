# O Último Dobre

Souls-like original em 3D para celular e computador. O grande sino de uma cidade afogada parou, e desde então ninguém termina de morrer. Você sobe do adro ao campanário para dar o último dobre.

**Jogar no navegador:** https://nthsaz.github.io
**Baixar para Windows, Android ou Linux:** [versões publicadas](https://github.com/nthsaz/nthsaz.github.io/releases)

## O jogo

- **O Eco:** seus últimos 20 segundos de vida ficam gravados no lugar da queda. Volte até lá, recupere as almas e o eco se levanta para lutar ao seu lado, repetindo o que você fez.
- 3 bosses com duas fases, 4 tipos de inimigo, 4 áreas ligadas.
- 6 armas com golpes próprios e melhoria até +5, 2 escudos, 4 armaduras e 4 amuletos.
- Esquiva com invencibilidade, bloqueio, aparo, golpe crítico, golpe pelas costas, duas mãos, carga e quebra de postura.

## Comandos

| Ação | Teclado e mouse | Controle |
|---|---|---|
| Andar, olhar | WASD, mouse ou setas | direcional esquerdo, direito |
| Golpe leve | clique esquerdo ou J | RB |
| Golpe pesado (segure para carregar) | Shift + clique ou K | RT |
| Bloquear, aparar | clique direito ou L, F | LB, LT |
| Esquivar (toque), correr (segure) | Espaço | B |
| Beber do frasco | R | X |
| Interagir | E | A |
| Travar a mira, trocar de alvo | Q ou clique do meio, Z e C | R3, girar o direcional direito |
| Trocar de arma, duas mãos | Tab ou 1, G | direita no direcional digital, Y |
| Equipamento, pausa | I, Esc | Back, Start |

No celular há botões na tela. Teclado e controle podem ser remapeados em **Controles**.

## Desenvolvimento

Requer Node 24.

```sh
npm ci
npm run dev            # abre o jogo em modo de desenvolvimento
npm test               # regras, balanceamento e comandos
npm run build          # gera dist/index.html, um arquivo só
npm run desktop        # abre como aplicativo de computador
npm run desktop:build  # gera o instalador deste sistema em release/
npm run android        # copia o jogo para o projeto em android/
npm run site           # gera e copia o jogo para a raiz, que é a página publicada
```

| Pasta | O que tem |
|---|---|
| `src/shared` | tipos, números de armas e inimigos, mapa |
| `src/sim` | regras do jogo, sem tela nem som, com os robôs de teste em `testkit` |
| `src/render` | modelos, animações, cenários e efeitos em three.js |
| `src/ui` | comandos, HUD, menus, som |
| `web` | página de entrada, ícones e modo sem internet |
| `desktop`, `android` | aplicativos |

Mudar a versão em `package.json` e enviar ao GitHub gera os instaladores de novo.

A página publicada (`index.html`, `sw.js` e ícones na raiz) é gerada por `npm run site`. Não edite esses arquivos à mão.

Direitos e licenças: [LICENCAS.md](LICENCAS.md).
