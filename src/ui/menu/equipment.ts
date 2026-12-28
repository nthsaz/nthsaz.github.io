import { ARMORS, CHARMS, SHIELDS, WEAPONS, weaponDamage } from '../../shared/content';
import type { ArmorId, CharmId, Command, ShieldId, WeaponId } from '../../shared/types';
import { h, num, pct } from '../dom';
import { icon, type IconName } from '../icons';
import { weightClass } from '../names';
import type { Ctx, LiveScreen } from './ctx';
import type { Screen } from './nav';
import { button, Page } from './widgets';

type SlotId = 'w0' | 'w1' | 'shield' | 'armor' | 'c0' | 'c1';
type Any = WeaponId | ShieldId | ArmorId | CharmId;
const SLOTS: [SlotId, string][] = [['w0', 'Primeira arma'], ['w1', 'Segunda arma'], ['shield', 'Escudo'], ['armor', 'Corpo'], ['c0', 'Primeiro amuleto'], ['c1', 'Segundo amuleto']];
const kindOf = (s: SlotId) => s[0] === 'w' ? 'weapon' : s[0] === 'c' ? 'charm' : s as 'shield' | 'armor';
const defOf = (s: SlotId, id: Any) => s[0] === 'w' ? WEAPONS[id as WeaponId] : s[0] === 'c' ? CHARMS[id as CharmId] : s === 'shield' ? SHIELDS[id as ShieldId] : ARMORS[id as ArmorId];

/** One line of the comparison: value, how to print it, and whether less is better. */
interface Stat { label: string; v: number; show: (n: number) => string; less?: boolean }
const secs = (n: number) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`;
const metres = (n: number) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m`;

export function equipmentScreen(ctx: Ctx, onClose: () => void): Screen & Required<LiveScreen> {
  const page = new Page('Equipamento', 'equip', ctx.glyphs, ['{ok} equipar', '{back} voltar'], () => { ctx.sound('back'); ctx.menus.pop(); });
  const slotsEl = h('div', 'slots-col', { role: 'group', 'aria-label': 'Espaços', 'data-rest': '' }), listEl = h('div', 'list-col', { role: 'group' }), detail = h('div', 'detail-col');
  const canvas = h('canvas', 'preview', { width: 360, height: 360, 'aria-hidden': 'true' }), big = h('div', 'preview big-ico');
  const totals = h('div', 'totals');
  let slot: SlotId = 'w0', shown: Any | null = null;
  /** By touch there is no way to look without choosing: the first tap shows how it compares, and this is what a second one puts on. */
  let eyed: Any | null | undefined;

  const g = () => ctx.game.state.progress;
  const equipped = (s: SlotId): Any | null => { const e = g().equip; return s === 'w0' ? e.right[0] : s === 'w1' ? e.right[1] : s === 'shield' ? e.shield : s === 'armor' ? e.armor : e.charms[s === 'c0' ? 0 : 1]; };
  const owned = (s: SlotId): Any[] => s[0] === 'w' ? Object.keys(WEAPONS).filter(id => g().weapons[id as WeaponId] !== undefined) as WeaponId[] : s === 'shield' ? g().shields : s === 'armor' ? g().armors : g().charms;
  const command = (s: SlotId, id: Any | null): Command | null =>
    s[0] === 'w' ? { type: 'equipWeapon', slot: s === 'w0' ? 0 : 1, id: id as WeaponId | null } : s === 'shield' ? { type: 'equipShield', id: id as ShieldId | null }
    : s === 'armor' ? id && { type: 'equipArmor', id: id as ArmorId } : { type: 'equipCharm', slot: s === 'c0' ? 0 : 1, id: id as CharmId | null };
  const label = (s: SlotId, id: Any) => { const n = defOf(s, id).name, lvl = s[0] === 'w' ? g().weapons[id as WeaponId] ?? 0 : 0; return lvl ? `${n} +${lvl}` : n; };

  function stats(s: SlotId, id: Any | null): Stat[] {
    if (s[0] === 'c') return [];
    if (s[0] === 'w') {
      const w = id && WEAPONS[id as WeaponId], l = w ? w.light[0] : null;
      return [
        { label: 'Dano', v: w ? weaponDamage(w.id, g().weapons[w.id] ?? 0, g().stats) : 0, show: num }, { label: 'Impacto', v: l?.poise ?? 0, show: num },
        { label: 'Alcance', v: l?.range ?? 0, show: metres }, { label: 'Tempo até acertar', v: l?.windup ?? 0, show: secs, less: true },
        { label: 'Fôlego por golpe', v: l?.stamina ?? 0, show: num, less: true }, { label: 'Golpe crítico', v: w ? w.critical : 0, show: n => `×${n.toLocaleString('pt-BR')}` }];
    }
    if (s === 'shield') { const d = id && SHIELDS[id as ShieldId]; return [{ label: 'Dano bloqueado', v: d ? d.block : 0, show: pct }, { label: 'Fôlego poupado', v: d ? d.stability : 0, show: pct }, { label: 'Tempo para aparar', v: d ? d.parry : 0, show: secs }, { label: 'Peso', v: d ? d.weight : 0, show: num, less: true }]; }
    const d = id && ARMORS[id as ArmorId];
    return [{ label: 'Defesa', v: d ? d.defense : 0, show: pct }, { label: 'Equilíbrio', v: d ? d.poise : 0, show: num }, { label: 'Peso', v: d ? d.weight : 0, show: num, less: true }];
  }

  function show(s: SlotId, id: Any | null) {
    shown = id;
    const was = equipped(s), now = stats(s, id), old = stats(s, was), same = id === was, d = id && defOf(s, id);
    const kind = kindOf(s), visual = id !== null && kind !== 'charm' && !!ctx.renderer;
    big.replaceChildren(id ? icon(id as IconName) : '');
    canvas.hidden = !visual; big.hidden = visual;
    if (visual) canvas.getContext('2d', { willReadFrequently: true })?.clearRect(0, 0, canvas.width, canvas.height);
    detail.replaceChildren(h('div', 'preview-box', null, canvas, big), h('div', 'detail-text', null,
      h('h3', '', null, id ? label(s, id) : 'Nada aqui'), h('p', 'desc', null, d ? d.desc : s[0] === 'w' ? 'Sem arma, resta o que você já tinha: as mãos.' : 'Este espaço está vazio.'),
      now.length > 0 && (id || was) && h('table', 'stats', null, h('caption', 'sr', null, same ? 'Atributos' : 'Comparação com o que está equipado'), h('tbody', '', null, ...now.map((n, i) => {
        const diff = n.v - old[i].v, better = n.less ? diff < 0 : diff > 0, moved = !same && Math.abs(diff) > 1e-6;
        return h('tr', moved ? better ? 'up' : 'down' : '', null, h('th', '', { scope: 'row' }, n.label), h('td', 'was', null, moved ? n === now[0] && was === null ? '' : old[i].show(old[i].v) : ''),
          h('td', 'arrow', { 'aria-label': moved ? better ? 'melhora para' : 'piora para' : null }, moved ? better ? '▲' : '▼' : ''), h('td', 'now', null, n.show(n.v)));
      })))));
  }

  function list(s: SlotId) {
    slot = s;
    const now = equipped(s), ids: (Any | null)[] = [...owned(s)];
    const spare = s[0] !== 'w' || equipped(s === 'w0' ? 'w1' : 'w0') !== null; // the last weapon in hand can't be put away
    if (s !== 'armor' && spare) ids.push(null);
    listEl.setAttribute('aria-label', SLOTS.find(x => x[0] === s)![1]);
    listEl.replaceChildren(h('h3', '', null, SLOTS.find(x => x[0] === s)![1]), ...ids.map(id => {
      const on = id === now, elsewhere = id && !on && SLOTS.some(([o]) => o !== s && kindOf(o) === kindOf(s) && equipped(o) === id);
      const b = button(id ? label(s, id) : 'Deixar vazio', () => { if (ctx.glyphs.device === 'touch' && !on && eyed !== id) eye(s, id); else pick(s, id); }, `it${on ? ' on' : ''}`, on ? 'Em uso' : eyed === id ? 'Toque de novo para equipar' : elsewhere ? 'No outro espaço' : '');
      b.dataset.id = id ?? ''; if (on) b.setAttribute('aria-current', 'true');
      b.prepend(id ? icon(id as IconName) : h('span', 'ico'));
      b.addEventListener('focus', () => show(s, id));
      return b;
    }));
    for (const b of slotsEl.querySelectorAll<HTMLElement>('.slot')) b.classList.toggle('open', b.dataset.slot === s);
  }
  const openSlot = () => slotsEl.querySelector<HTMLElement>(`[data-slot="${slot}"]`), inUse = () => listEl.querySelector<HTMLElement>('.it.on') ?? listEl.querySelector<HTMLElement>('.it');
  const reach = (id: Any | null) => listEl.querySelector<HTMLElement>(`[data-id="${id ?? ''}"]`)?.focus({ preventScroll: true });
  function eye(s: SlotId, id: Any | null) { eyed = id; list(s); reach(id); show(s, id); }
  function pick(s: SlotId, id: Any | null) {
    eyed = undefined;
    const c = command(s, id);
    if (id === equipped(s) || !c || !ctx.command(c)) { slotsEl.querySelector<HTMLElement>(`[data-slot="${s}"]`)?.focus({ preventScroll: true }); return; }
    draw(); list(s); reach(id); show(s, id);
  }
  function draw() {
    slotsEl.replaceChildren(...SLOTS.map(([s, name]) => {
      const id = equipped(s), b = button(id ? label(s, id) : 'Vazio', () => { eyed = undefined; list(s); inUse()?.focus({ preventScroll: true }); }, `slot${id ? '' : ' empty'}`);
      b.dataset.slot = s; b.prepend(id ? icon(id as IconName) : h('span', 'ico')); b.querySelector('.mi-label')!.prepend(h('small', '', null, name));
      b.addEventListener('focus', () => { eyed = undefined; list(s); show(s, id); });
      return b;
    }));
    const st = ctx.game.state, armor = ARMORS[g().equip.armor], shield = g().equip.shield ? SHIELDS[g().equip.shield!] : null, w = armor.weight + (shield?.weight ?? 0), cls = weightClass(w);
    const fact = (k: string, v: string, note = '') => h('div', '', null, h('dt', '', null, k), h('dd', '', null, v, note && h('small', '', null, note)));
    totals.replaceChildren(h('dl', 'facts', null, fact('Nível', num(g().level)), fact('Vida', num(st.player.maxHp)), fact('Fôlego', num(st.maxStamina)), fact('Defesa', pct(armor.defense)), fact('Peso', `${num(w)}, ${cls.name.toLowerCase()}`, cls.desc)));
  }

  page.body.append(h('div', 'left-col', null, slotsEl, totals), listEl, detail);
  draw(); list('w0'); show('w0', equipped('w0'));
  let next = 0;
  return {
    root: page.root, closeOn: 'equipment', onClose, first: () => slotsEl.querySelector<HTMLElement>('.slot'),
    back: () => { if (listEl.contains(document.activeElement)) openSlot()?.focus({ preventScroll: true }); else ctx.menus.pop(); },
    aside: (from, dir) => dir === 'left' && listEl.contains(from) ? openSlot() : dir === 'right' && slotsEl.contains(from) ? inUse() : null,
    refreshGlyphs: () => page.refreshGlyphs(),
    frame(time) {
      if (canvas.hidden || !shown || time < next) return;
      next = time + 1 / 30; // the preview is a second scene: half rate is plenty
      const k = kindOf(slot);
      ctx.renderer?.drawItemPreview(canvas, k === 'weapon' ? { weapon: shown as WeaponId } : k === 'shield' ? { shield: shown as ShieldId } : { armor: shown as ArmorId }, time);
    },
  };
}
