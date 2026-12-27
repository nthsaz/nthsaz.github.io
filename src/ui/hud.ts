import { BOSSES, WEAPONS } from '../shared/content';
import type { Actor, GameEvent, GameState, ItemRef, ShieldId, WeaponId } from '../shared/types';
import { floorAt } from '../shared/world';
import { lockTarget } from './camera';
import { Cell, h, num, replay, text, toggle } from './dom';
import type { Glyphs, HintToken } from './glyphs';
import { icon, itemIcon, type IconName } from './icons';
import { damp, wrapAngle } from './input/analog';
import { lettering } from './lettering';
import { areaName, BOSS_END, itemInfo } from './names';

type Project = (x: number, y: number, z: number) => { x: number; y: number } | null;
const isBoss = (k: string) => k in BOSSES;
const q = (v: number) => Math.round(v * 500) / 500;

/** Fill plus a pale trail that lingers after damage. The trail is a delayed CSS transition, so only real changes touch the page. */
class Bar {
  readonly root: HTMLElement; private fill = h('i', 'bar-fill'); private lag = h('i', 'bar-lag'); private cell: Cell<number>;
  constructor(cls: string, trail = true) {
    this.root = h('div', `bar ${cls}`, null, h('div', 'bar-in', null, trail && this.lag, this.fill));
    this.cell = new Cell(v => { const t = `scaleX(${v})`; this.fill.style.transform = t; this.lag.style.transform = t; });
  }
  set(v: number) { this.cell.set(q(Math.max(0, Math.min(1, v)))); }
  /** Jump without a trail (new target in a recycled bar). */
  jump(v: number) { this.root.classList.add('cut'); this.cell.reset(); this.set(v); void this.root.offsetWidth; this.root.classList.remove('cut'); }
}

/** Where a mark is clear of the touch buttons: with its middle above `top`, or further in than `left` and `right` pixels from the sides. */
export interface Thumbs { top: number; left: number; right: number }
/** A bar over an enemy's head. Recycled between actors. */
class FoeBar {
  id = -1; private bar = new Bar('foe-bar'); private dmg = h('span', 'foe-dmg'); readonly root = h('div', 'foe', null, this.bar.root, this.dmg);
  private x = NaN; private y = NaN; private sum = 0; private sumT = 0; private label = text(this.dmg);
  private shown = toggle(this.root, 'on'); private hot = toggle(this.dmg, 'on');
  claim(a: Actor) { this.id = a.id; this.sum = 0; this.sumT = 0; this.bar.jump(a.hp / a.maxHp); this.hot.set(false); }
  hit(n: number) { this.sum = this.sumT > 0 ? this.sum + n : n; this.sumT = 1.6; this.label.set(num(this.sum)); this.hot.set(true); }
  place(a: Actor, p: { x: number; y: number } | null, dt: number) {
    this.shown.set(p !== null);
    if (p) {
      const x = Math.round(p.x * 2) / 2, y = Math.round(p.y * 2) / 2;
      if (x !== this.x || y !== this.y) { this.x = x; this.y = y; this.root.style.transform = `translate(${x}px,${y}px)`; }
    }
    this.bar.set(a.hp / a.maxHp);
    if (this.sumT > 0 && (this.sumT -= dt) <= 0) this.hot.set(false);
  }
  free() { this.id = -1; this.shown.set(false); }
}

interface Notice { title: string; sub: string; cls: string; time: number }

/** Should the way to the echo be shown? During a boss fight only when it lies in that same arena: no other mark can be reached from there. */
export function pointsToEcho(s: GameState): boolean {
  const m = s.echoMark;
  if (!m || s.mode !== 'playing' || (s.boss && floorAt(m.x, m.z)?.arena !== s.boss.kind)) return false;
  return Math.hypot(m.x - s.player.x, m.z - s.player.z) > 3.5;
}

export class Hud {
  readonly root = h('div', 'hud');
  private hp = new Bar('bar-hp'); private st = new Bar('bar-st', false);
  private vitals: HTMLElement; private size: Cell<string>; private low: Cell<boolean>; private winded: Cell<boolean>;
  private flask: Cell<number>; private flaskEmpty: Cell<boolean>; private weapon: Cell<string>; private shield: Cell<string>; private twoHand: Cell<boolean>;
  private soulsShown = 0; private souls: Cell<string | number>; private gain = h('span', 'souls-gain'); private gainSum = 0; private gainT = 0;
  private boss = h('div', 'boss'); private bossName = h('div', 'boss-name'); private bossBar = new Bar('bar-boss'); private bossDmg = h('span', 'boss-dmg');
  private bossId: Cell<number>; private bossPhase: Cell<boolean>; private bossSum = 0; private bossSumT = 0;
  private promptEl = h('div', 'prompt'); private prompt: Cell<string>;
  private marks = h('div', 'marks'); private foes: FoeBar[] = [];
  private lockEl = h('div', 'lock-mark', null, h('i'), h('i')); private lockOn: Cell<boolean>; private lx = NaN; private ly = NaN;
  private echoEl: HTMLElement; private echoOn: Cell<boolean>; private echoDist: Cell<string | number>; private ex = NaN; private ey = NaN;
  private hurts: HTMLElement[] = []; private hurtNext = 0;
  private noticeEl = h('div', 'notice'); private noticeOn = false; private fade = .7; private queue: Notice[] = []; private noticeT = 0;
  private items = h('div', 'items'); private found: ItemRef[] = []; private live = h('div', 'sr', { 'aria-live': 'polite' }); private alert = h('div', 'sr', { 'aria-live': 'assertive' });
  private saved = h('div', 'saved', null, icon('sino'));
  /** Set by main: the touch layer shows the prompt as a button instead. */
  promptText: string | null = null;

  constructor(parent: HTMLElement, private glyphs: Glyphs, private reduced: () => boolean) {
    this.vitals = h('div', 'vitals', null, this.hp.root, this.st.root);
    this.size = new Cell(v => { this.vitals.style.setProperty('--hp', v.split('|')[0]); this.vitals.style.setProperty('--st-max', v.split('|')[1]); });
    this.low = toggle(this.root, 'low'); this.winded = toggle(this.vitals, 'winded');

    const wName = h('span', 'load-name'), wIcon = h('span', 'load-ico'), sIcon = h('span', 'load-ico small'), fCount = h('b'), grip = h('span', 'load-grip', null, 'Duas mãos');
    const load = h('div', 'load', null,
      h('div', 'load-flask', null, icon('frasco'), fCount),
      h('div', 'load-gear', null, wIcon, sIcon), h('div', 'load-text', null, wName, grip));
    this.flask = text(fCount) as Cell<number>; this.flaskEmpty = toggle(load, 'dry'); this.twoHand = toggle(load, 'both');
    this.weapon = new Cell(v => { // the name shows after a change and then leaves the corner to the picture
      const [id, lvl] = v.split('+'); wIcon.replaceChildren(id ? icon(id as IconName) : ''); wName.textContent = id ? WEAPONS[id as WeaponId].name + (+lvl ? ` +${lvl}` : '') : 'Mãos vazias'; replay(load, 'fresh');
    });
    this.shield = new Cell(v => sIcon.replaceChildren(v ? icon(v as IconName) : ''));

    const soulsN = h('b'); this.souls = text(soulsN);
    const souls = h('div', 'souls', null, this.gain, icon('almas'), soulsN);

    this.boss.append(this.bossName, this.bossBar.root, this.bossDmg);
    this.bossId = new Cell(() => {}); this.bossPhase = toggle(this.boss, 'enraged');
    this.prompt = new Cell(v => { this.promptEl.classList.toggle('on', v !== ''); if (v) { const [token, ...t] = v.split('|'); this.promptEl.replaceChildren(this.glyphs.of(token as HintToken), h('span', '', null, t.join('|'))); } });

    this.lockOn = toggle(this.lockEl, 'on');
    const dist = h('span'); this.echoEl = h('div', 'echo-mark', null, icon('marca'), dist);
    this.echoOn = toggle(this.echoEl, 'on'); this.echoDist = text(dist);
    for (let i = 0; i < 12; i++) { const f = new FoeBar(); this.foes.push(f); this.marks.append(f.root); }
    this.marks.append(this.echoEl, this.lockEl);
    const hurt = h('div', 'hurts');
    for (let i = 0; i < 4; i++) { const e = h('div', 'hurt'); this.hurts.push(e); hurt.append(e); }

    this.root.append(this.marks, hurt, h('div', 'veil'), this.vitals, load, souls, this.saved, this.boss, this.promptEl, this.items, this.noticeEl, this.live, this.alert);
    parent.append(this.root);
  }

  /** Glyphs changed (another device or binding): redraw what shows one. */
  refreshGlyphs() { this.prompt.reset(); }
  /** After loading another game: no stale trails, counters or notices. */
  reset(state: GameState) {
    this.hp.jump(state.player.hp / state.player.maxHp); this.soulsShown = state.progress.souls;
    this.queue.length = 0; this.noticeT = 0; this.noticeOn = false; this.noticeEl.classList.remove('on'); this.items.replaceChildren(); this.found.length = 0;
    for (const f of this.foes) f.free();
    this.bossId.reset(); this.boss.classList.remove('on'); this.gainT = 0; this.gain.classList.remove('on');
  }
  say(t: string, urgent = false) { (urgent ? this.alert : this.live).textContent = t; }
  flashSaved() { replay(this.saved, 'on'); }
  /** Something is being announced in the middle of the screen. */
  get busy() { return this.noticeT > 0 || this.queue.length > 0; }
  /** What was just picked up is on screen, or about to be. */
  get showsItem() { return this.items.childElementCount > 0 || this.found.length > 0; }

  notice(title: string, sub = '', cls = '', time = 3.6) {
    this.queue.push({ title, sub, cls, time }); this.say(sub ? `${title}. ${sub}` : title);
  }
  item(i: ItemRef) { this.found.push(i); this.say(`Você pegou: ${itemInfo(i).name}`); }
  private showItem(i: ItemRef) {
    const { name, desc } = itemInfo(i), e = h('div', 'item', null, icon(itemIcon(i)), h('div', '', null, h('b', '', null, name), h('span', '', null, desc)));
    e.addEventListener('animationend', () => e.remove());
    this.items.append(e);
    while (this.items.children.length > 3) this.items.firstElementChild!.remove();
  }

  onEvents(events: readonly GameEvent[], s: GameState, camYaw: number) {
    for (const e of events) switch (e.type) {
      case 'hit': {
        if (e.targetId === s.player.id) { this.hurtFrom(e.sourceId, e.x, e.z, s, camYaw); break; }
        if (s.boss?.id === e.targetId) { this.bossSum = this.bossSumT > 0 ? this.bossSum + e.dmg : e.dmg; this.bossSumT = 1.8; this.bossDmg.textContent = num(this.bossSum); this.bossDmg.classList.add('on'); break; }
        const a = s.actors.find(o => o.id === e.targetId);
        if (a && a.kind !== 'player' && a.kind !== 'echo') this.foeBar(a)?.hit(e.dmg);
        break;
      }
      case 'souls': if (e.amount > 0) { this.gainSum = this.gainT > 0 ? this.gainSum + e.amount : e.amount; this.gainT = 2.2; this.gain.textContent = `+${num(this.gainSum)}`; this.gain.classList.add('on'); } break;
      case 'noStamina': replay(this.vitals, 'denied'); break;
      case 'pickup': this.item(e.item); break;
      case 'areaEnter': this.queue = this.queue.filter(n => n.cls !== 'area'); this.notice(areaName(e.name), '', 'area', 3.8); break;
      case 'bellLit': this.notice(e.name, 'voltou a soar', 'bell', 3.8); break;
      case 'bossDead': this.notice(e.name, BOSS_END[e.kind], 'boss-end', 5); break;
      case 'echoSummoned': this.say('Seu eco se levantou e luta ao seu lado.'); break;
      case 'leverPulled': this.notice('A grade se abriu', '', 'small', 2.8); break;
    }
  }

  private foeBar(a: Actor): FoeBar | null {
    let free: FoeBar | null = null;
    for (const f of this.foes) { if (f.id === a.id) return f; if (f.id === -1) free ??= f; }
    free?.claim(a);
    return free;
  }
  private hurtFrom(sourceId: number, x: number, z: number, s: GameState, camYaw: number) {
    for (const a of s.actors) if (a.id === sourceId) { x = a.x; z = a.z; break; }
    const dx = x - s.player.x, dz = z - s.player.z;
    if (dx * dx + dz * dz < .01) return;
    const e = this.hurts[this.hurtNext++ % this.hurts.length];
    // yaw grows to the left, the screen turns to the right
    e.style.setProperty('--a', `${(-wrapAngle(Math.atan2(-dx, -dz) - camYaw)).toFixed(2)}rad`);
    replay(e, 'on');
  }

  update(s: GameState, project: Project, alpha: number, dt: number, w: number, hgt: number, camYaw: number, thumbs: Thumbs | null) {
    const p = s.player, g = s.progress;
    this.hp.set(p.hp / p.maxHp); this.st.set(s.stamina / s.maxStamina);
    this.size.set(`${Math.round(p.maxHp)}|${Math.round(s.maxStamina)}`);
    this.low.set(p.hp > 0 && p.hp < p.maxHp * .28); this.winded.set(s.stamina < s.maxStamina * .12);
    this.flask.set(g.flasks); this.flaskEmpty.set(g.flasks === 0);
    this.weapon.set(p.weapon ? `${p.weapon}+${g.weapons[p.weapon] ?? 0}` : ''); this.shield.set(p.twoHand ? '' : p.shield ?? ''); this.twoHand.set(p.twoHand);

    const gap = g.souls - this.soulsShown;
    if (gap) this.soulsShown = Math.abs(gap) < 1 ? g.souls : this.soulsShown + gap * damp(9, dt);
    this.souls.set(num(this.soulsShown));
    if (this.gainT > 0 && (this.gainT -= dt) <= 0) this.gain.classList.remove('on');

    // prompt
    this.promptText = s.prompt && s.mode === 'playing' ? s.prompt.text : null;
    this.prompt.set(this.promptText === null || thumbs ? '' : `${s.prompt!.kind === 'riposte' ? 'light' : 'interact'}|${this.promptText}`);

    // boss
    const b = s.boss, foe = b && s.actors.find(a => a.id === b.id);
    if (b && foe) {
      this.boss.classList.add('on');
      this.bossId.set(b.id);
      if (this.bossName.dataset.k !== b.kind) { this.bossName.dataset.k = b.kind; this.bossName.replaceChildren(lettering(b.name, '', 22, 1.08)); this.bossBar.jump(foe.hp / foe.maxHp); }
      this.bossBar.set(foe.hp / foe.maxHp); this.bossPhase.set(foe.phase > 1);
    } else if (this.boss.classList.contains('on')) { this.boss.classList.remove('on'); delete this.bossName.dataset.k; }
    if (this.bossSumT > 0 && (this.bossSumT -= dt) <= 0) this.bossDmg.classList.remove('on');

    // over the world
    const target = lockTarget(s);
    for (const a of s.actors) {
      if (a.kind === 'player' || a.kind === 'echo' || isBoss(a.kind)) continue;
      if ((a.hitT < 4 && a.hp < a.maxHp) || a === target) { if (a.action.kind !== 'dead' || a.action.t < 1.2) this.foeBar(a); }
    }
    for (const f of this.foes) {
      if (f.id === -1) continue;
      let a: Actor | undefined; for (const o of s.actors) if (o.id === f.id) { a = o; break; }
      if (!a || (a.action.kind === 'dead' && a.action.t > 1.2) || (a !== target && !(a.hitT < 4))) { f.free(); continue; }
      f.place(a, project(a.px + (a.x - a.px) * alpha, a.py + (a.y - a.py) * alpha + a.height + .3, a.pz + (a.z - a.pz) * alpha), dt);
    }
    const lp = target && project(target.px + (target.x - target.px) * alpha, target.py + (target.y - target.py) * alpha + target.height * .58, target.pz + (target.z - target.pz) * alpha);
    this.lockOn.set(!!lp);
    if (lp) { const x = Math.round(lp.x), y = Math.round(lp.y); if (x !== this.lx || y !== this.ly) { this.lx = x; this.ly = y; this.lockEl.style.transform = `translate(${x}px,${y}px)`; } }
    this.placeEcho(s, project, w, hgt, camYaw, thumbs);
    this.announce(dt, hgt <= 560 || hgt > w);
  }

  /** The way back to the echo: on the spot when in view, on the edge of the screen otherwise. */
  private placeEcho(s: GameState, project: Project, w: number, hgt: number, camYaw: number, thumbs: Thumbs | null) {
    const m = s.echoMark, on = pointsToEcho(s);
    this.echoOn.set(on);
    if (!on || !m) return;
    const dx = m.x - s.player.x, dz = m.z - s.player.z;
    this.echoDist.set(`${Math.round(Math.hypot(dx, dz))} m`);
    const p = project(m.x, m.y + 1.5, m.z), side = -wrapAngle(Math.atan2(-dx, -dz) - camYaw), pad = 44;
    let x: number, y: number;
    if (p && Math.abs(side) < 1.2 && p.x > pad && p.x < w - pad) { x = p.x; y = Math.max(hgt * .2, Math.min(hgt * .72, p.y)); } else { x = side < 0 ? pad : w - pad; y = hgt * .42; }
    if (thumbs && y > thumbs.top && (x < thumbs.left || x > w - thumbs.right)) { // over the thumbs when there is room there, beside them otherwise
      if (thumbs.top > 90) y = thumbs.top; else x = x < w / 2 ? thumbs.left : w - thumbs.right;
    }
    x = Math.round(x); y = Math.round(y);
    if (x !== this.ex || y !== this.ey) { this.ex = x; this.ey = y; this.echoEl.style.transform = `translate(${x}px,${y}px)`; }
  }
  /** Titles and found things. On a small screen they share one spot and take turns: something found goes ahead of the name of a
   *  place, even one already showing, but the fall of a boss goes ahead of what it left behind. */
  private announce(dt: number, small: boolean) {
    const el = this.noticeEl, next = this.queue[0], ahead = this.found.length > 0 && (!small || !next || next.cls === 'area');
    this.noticeT -= dt;
    if (this.noticeOn && (this.noticeT <= 0 || (small && ahead && el.classList.contains('area')))) {
      this.noticeOn = false; this.noticeT = 0; this.fade = small && this.found.length ? .2 : .7; // quickly when something waits for the spot
      el.style.transitionDuration = `${this.fade}s`; el.classList.remove('on');
    }
    if (ahead && (!small || this.noticeT < -this.fade)) { for (const i of this.found) this.showItem(i); this.found.length = 0; }
    if (!next || this.noticeT > -.7 || (small && this.items.childElementCount > 0)) return;
    this.queue.shift();
    el.className = `notice ${next.cls}`; el.style.transitionDuration = '';
    el.replaceChildren(h('div', 'band'), lettering(next.title, 'notice-title', 20, 1), next.sub ? h('p', '', null, next.sub) : '', h('div', 'band low'));
    void el.offsetWidth;
    el.classList.add('on'); this.noticeOn = true; this.noticeT = this.reduced() ? next.time + .6 : next.time;
  }
}
export const loadoutIcon = (w: WeaponId | null): IconName => w ?? 'trocar';
export type { ShieldId };
