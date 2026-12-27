import { levelCost, maxHpFor, maxStaminaFor, STAT_NAMES, upgradeCost, weaponDamage, WEAPONS } from '../../shared/content';
import type { Stats, WeaponId } from '../../shared/types';
import { BELLS } from '../../shared/world';
import { h, count, num } from '../dom';
import { icon } from '../icons';
import { bellName } from '../names';
import type { Ctx } from './ctx';
import type { Screen } from './nav';
import { button, Page, setDenied, tabs } from './widgets';

type Stat = keyof Stats;
const STATS: Stat[] = ['vigor', 'folego', 'forca', 'destreza'];
/** The rules live in sim/; repeated here only to say why a button does nothing. */
const MAX_UPGRADE = 5, MAX_STAT = 60;

/** Everything a rested player can do. Levels are planned first and paid for once, so a wrong button costs nothing. */
export function bellScreen(ctx: Ctx, onClose: () => void): Screen & { refreshGlyphs(): void } {
  const g = () => ctx.game.state.progress;
  const leave = () => { if (ctx.command({ type: 'leaveBell' })) ctx.menus.pop(screen); };
  const page = new Page(bellName(g().lastBell), 'bell', ctx.glyphs, ['{tabs} trocar de aba', '{ok} escolher', '{back} levantar'], leave);
  const purse = h('div', 'purse'); page.side.append(purse);
  const status = h('p', 'opt-done', { role: 'status' });
  const levelP = h('div', 'level'), forgeP = h('div', 'forge'), travelP = h('div', 'travel');
  const plan: Stats = { vigor: 0, folego: 0, forca: 0, destreza: 0 };

  const planned = () => STATS.reduce((n, k) => n + plan[k], 0);
  const cost = (n: number) => { let c = 0; for (let i = 0; i < n; i++) c += levelCost(g().level + i); return c; };
  /** Rebuilding a panel must not drop the focus. */
  const keep = (panel: HTMLElement, build: () => void) => {
    const at = panel.contains(document.activeElement) ? document.activeElement!.getAttribute('data-k') : null;
    build();
    if (at) (panel.querySelector<HTMLElement>(`[data-k="${at}"]`) ?? panel.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  };
  const change = (a: string, b: string, gain = true) => a === b ? [h('span', 'now', null, a)] : [h('span', 'was', null, a), h('span', 'arrow', { 'aria-label': 'passa para' }, '→'), h('span', gain ? 'now up' : 'now', null, b)];

  function drawPurse() { purse.replaceChildren(h('span', '', { 'aria-label': `${num(g().souls)} almas` }, icon('almas'), num(g().souls)), h('span', '', { 'aria-label': `${num(g().bronze)} pedaços de bronze` }, icon('bronze'), num(g().bronze))); }
  const drawLevel = () => keep(levelP, () => {
    const s = g().stats, next = { ...s }, n = planned(), total = cost(n), left = g().souls - total, more = left >= levelCost(g().level + n);
    for (const k of STATS) next[k] += plan[k];
    const w = g().equip.right[g().equip.rightIdx] ?? g().equip.right[0] ?? g().equip.right[1];
    const rows = STATS.map(k => {
      const minus = h('button', 'step', { type: 'button', 'data-k': `${k}-`, 'aria-label': `Tirar um ponto de ${STAT_NAMES[k].name}`, click: () => { if (plan[k]) { plan[k]--; drawLevel(); } } }, '−');
      const full = next[k] >= MAX_STAT;
      const plus = h('button', 'step', { type: 'button', 'data-k': `${k}+`, 'aria-label': `Pôr um ponto em ${STAT_NAMES[k].name}`, click: () => {
        if (full) status.textContent = `${STAT_NAMES[k].name} já está no limite.`;
        else if (more) { plan[k]++; status.textContent = ''; drawLevel(); } else { const miss = levelCost(g().level + n) - left; status.textContent = `${miss === 1 ? 'Falta' : 'Faltam'} ${count(miss, 'alma', 'almas')} para o próximo nível.`; }
      } }, '+');
      setDenied(minus, !plan[k]); setDenied(plus, !more || full);
      return h('div', 'row', null, h('div', 'row-label', null, h('span', '', null, STAT_NAMES[k].name), h('small', '', null, STAT_NAMES[k].desc)), h('div', 'stat-ctl', null, minus, h('span', 'stat-v', { 'aria-live': 'polite' }, ...change(num(s[k]), num(next[k]))), plus));
    });
    const line = (label: string, a: string, b: string, gain = true) => h('div', '', null, h('dt', '', null, label), h('dd', '', null, ...change(a, b, gain)));
    const go = button(n ? `Subir ${n === 1 ? 'um nível' : `${n} níveis`}` : 'Escolha onde pôr o próximo ponto', () => {
      if (!planned()) { status.textContent = more ? 'Use os botões + para escolher.' : `O próximo nível custa ${num(levelCost(g().level))} almas.`; return; }
      let done = 0;
      for (const k of STATS) for (; plan[k] > 0; plan[k]--) if (ctx.command({ type: 'levelUp', stat: k })) done++; else { plan[k] = 0; break; }
      status.textContent = done ? `Você chegou ao nível ${num(g().level)}.` : 'Não foi possível subir de nível agora.';
      drawAll();
    }, 'btn wide', n ? `${num(total)} almas` : `${num(levelCost(g().level))} almas`);
    go.dataset.k = 'go'; setDenied(go, !n);
    levelP.replaceChildren(h('div', 'level-rows', null, ...rows), h('div', 'level-side', null, h('dl', 'facts', null,
      line('Nível', num(g().level), num(g().level + n)), line('Vida', num(maxHpFor(s)), num(maxHpFor(next))), line('Fôlego', num(maxStaminaFor(s)), num(maxStaminaFor(next))),
      ...(w ? [line(`Dano, ${WEAPONS[w].name}`, num(weaponDamage(w, g().weapons[w] ?? 0, s)), num(weaponDamage(w, g().weapons[w] ?? 0, next)))] : []),
      line('Almas', num(g().souls), num(left), false)), go));
  });
  const drawForge = () => keep(forgeP, () => {
    const ids = (Object.keys(WEAPONS) as WeaponId[]).filter(id => g().weapons[id] !== undefined);
    forgeP.replaceChildren(h('p', 'lead', null, 'Bronze e almas deixam a arma mais forte. O reforço fica nela para sempre.'), ...ids.map(id => {
      const lvl = g().weapons[id]!, full = lvl >= MAX_UPGRADE, c = upgradeCost(lvl), ok = !full && g().souls >= c.souls && g().bronze >= c.bronze;
      const b = h('button', 'forge-row', { type: 'button', 'data-k': id, click: () => {
        if (full) { status.textContent = `${WEAPONS[id].name} não tem mais o que ganhar.`; return; }
        if (!ok) { const souls = c.souls - g().souls, bronze = c.bronze - g().bronze, miss = [souls > 0 && count(souls, 'alma', 'almas'), bronze > 0 && count(bronze, 'pedaço de bronze', 'pedaços de bronze')].filter(Boolean); status.textContent = `${miss.length > 1 || Math.max(souls, bronze) > 1 ? 'Faltam' : 'Falta'} ${miss.join(' e ')}.`; return; }
        if (ctx.command({ type: 'upgradeWeapon', id })) { status.textContent = `${WEAPONS[id].name} agora é +${g().weapons[id]}.`; drawAll(); }
      } }, icon(id), h('span', 'forge-name', null, `${WEAPONS[id].name}${lvl ? ` +${lvl}` : ''}`),
      h('span', 'forge-dmg', null, h('small', '', null, 'Dano'), ...change(num(weaponDamage(id, lvl, g().stats)), full ? num(weaponDamage(id, lvl, g().stats)) : num(weaponDamage(id, lvl + 1, g().stats)))),
      h('span', 'forge-cost', null, ...(full ? ['No limite'] : [h('span', g().souls < c.souls ? 'lack' : '', { 'aria-label': `${num(c.souls)} almas` }, icon('almas'), num(c.souls)), h('span', g().bronze < c.bronze ? 'lack' : '', { 'aria-label': `${num(c.bronze)} de bronze` }, icon('bronze'), num(c.bronze))])));
      setDenied(b, !ok);
      return b;
    }));
  });
  const drawTravel = () => keep(travelP, () => {
    travelP.replaceChildren(h('p', 'lead', null, 'Os sinos que voltaram a soar ouvem uns aos outros. Escolha para onde ir.'), ...BELLS.map(b => {
      const lit = g().bells.includes(b.id), here = g().lastBell === b.id;
      const e = button(lit ? b.name : 'Sino calado', () => {
        if (!lit) { status.textContent = 'Este sino ainda não voltou a soar.'; return; }
        if (here) { status.textContent = 'Você já está aqui.'; return; }
        if (ctx.command({ type: 'travel', bell: b.id })) ctx.menus.pop(screen);
      }, 'it', here ? 'Você está aqui' : lit ? '' : 'Ainda não encontrado');
      e.prepend(icon(lit ? 'sino' : 'cadeado')); e.dataset.k = b.id; setDenied(e, !lit || here);
      return e;
    }));
  });
  function drawAll() { drawPurse(); drawLevel(); drawForge(); drawTravel(); }

  const t = tabs([{ label: 'Fortalecer', panel: levelP }, { label: 'Forjar', panel: forgeP }, { label: 'Viajar', panel: travelP }], () => { status.textContent = ''; });
  page.body.append(t.el, status, h('div', 'tab-body', null, levelP, forgeP, travelP), button('Levantar', leave, 'btn leave'));
  drawAll();
  const screen: Screen & { refreshGlyphs(): void } = { root: page.root, first: () => t.current, tab: t.tab, back: leave, onClose, refreshGlyphs: () => page.refreshGlyphs() };
  return screen;
}
