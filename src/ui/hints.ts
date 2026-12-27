import { levelCost } from '../shared/content';
import type { Actor, GameEvent, GameState } from '../shared/types';
import { h } from './dom';
import type { Glyphs } from './glyphs';
import { wrapAngle } from './input/analog';
import type { Input } from './input/input';
import type { Store } from './storage';

/** What a hint can look at. Distances and times are gathered while playing. */
interface Now {
  s: GameState; input: Input; touch: boolean;
  /** metres walked, radians turned, seconds played since loading */
  walked: number; turned: number; t: number;
  /** nearest living foe and its distance */
  foe: Actor | null; dist: number; foes: number;
  /** event types and named moments seen since loading, with how many times */
  n: Record<string, number>;
}
interface Hint {
  id: string;
  /** {token} becomes the picture of that button on the device in use. */
  text: string | ((n: Now) => string);
  when(n: Now): boolean;
  /** The player did it: no need to say it (again). */
  done?(n: Now): boolean;
  /** Seconds on screen after which it counts as read. */
  read: number;
}
const near = (n: Now, d: number) => n.foe !== null && n.dist < d;

/** In order of urgency: the first one that applies wins, and the first URGENT ones don't wait for a quieter one to be read. */
const URGENT = 4;
const HINTS: Hint[] = [
  { id: 'eco-lute', read: 7, text: 'Seu eco repete o que você fez antes de cair. Lute ao lado dele.', when: n => n.n.echoSummoned > 0 },
  { id: 'cura', read: 9, text: '{heal} beber do frasco', when: n => n.s.player.hp < n.s.player.maxHp * .5 && n.s.progress.flasks > 0 && n.s.player.hp > 0, done: n => n.n.heal > 0 },
  { id: 'eco-marca', read: 12, text: '{interact} na marca pálida: suas almas voltam e o eco luta com você', when: n => !!n.s.echoMark && Math.hypot(n.s.echoMark.x - n.s.player.x, n.s.echoMark.z - n.s.player.z) < 7, done: n => n.n.echoSummoned > 0 },
  { id: 'eco-volte', read: 12, text: 'Suas almas ficaram com o eco, onde você caiu. Siga a marca pálida.', when: n => !!n.s.echoMark && n.s.progress.deaths > 0 && n.n.respawned > 0, done: n => n.n.echoSummoned > 0 },
  { id: 'mouse', read: 8, text: 'Arraste com o mouse para olhar. Um clique sem arrastar golpeia.', when: n => n.input.device === 'keys' && n.input.dragLook },
  { id: 'andar', read: 14, text: n => n.touch ? 'Encoste o polegar no lado esquerdo e arraste para andar' : '{move} andar', when: () => true, done: n => n.walked > 3 },
  { id: 'olhar', read: 12, text: n => n.touch ? 'Arraste no lado direito para olhar em volta' : '{camera} olhar em volta', when: n => n.walked > 1, done: n => n.turned > .8 },
  { id: 'mira', read: 10, text: '{lock} travar a mira no inimigo mais próximo', when: n => near(n, 13), done: n => n.n.lockOn > 0 },
  { id: 'golpe', read: 12, text: '{light} golpe leve. {heavy} golpe pesado, segure para carregar', when: n => near(n, 7), done: n => n.n.mySwing > 2 },
  { id: 'bloqueio', read: 9, text: 'Segure {block} atrás do escudo. Cada pancada custa fôlego', when: n => near(n, 7) && n.n.mySwing > 1 && !!n.s.player.shield, done: n => n.n.blocked > 0 },
  { id: 'folego', read: 6, text: 'Sem fôlego não há golpe nem esquiva. Recue e espere a barra verde.', when: n => n.s.stamina < n.s.maxStamina * .08 || n.n.noStamina > 0 },
  { id: 'aparo', read: 9, text: '{parry} no instante do golpe abre a guarda do inimigo', when: n => n.n.kills > 1 && near(n, 6) && !!n.s.player.shield && !n.s.player.twoHand, done: n => n.n.parried > 0 },
  { id: 'alvo', read: 7, text: '{flick} mudar de alvo', when: n => n.s.lockId !== null && n.foes > 1, done: n => n.n.lockSwitch > 0 },
  { id: 'correr', read: 9, text: '{dodge} toque para esquivar, segure para correr', when: n => n.walked > 14, done: n => n.n.dodge > 0 && n.n.sprint > 0 },
  { id: 'sino', read: 10, text: 'Sinos curam, enchem os frascos e guardam a jornada. Os mortos também se levantam de novo.', when: n => n.s.prompt?.kind === 'bell', done: n => n.n.rest > 0 },
  { id: 'nevoa', read: 9, text: 'Há alguém forte depois da névoa. Só se sai de lá quando um dos dois cair.', when: n => n.s.prompt?.kind === 'gate' && !n.s.boss && n.s.closedGates.some(g => g.startsWith('nevoa')) && /névoa/i.test(n.s.prompt.text) },
  { id: 'equipar', read: 10, text: '{equipment} ver e trocar o que você achou', when: n => n.n.gear > 0 && !near(n, 9), done: n => n.n.equipment > 0 },
  { id: 'trocar', read: 9, text: '{swapWeapon} passar para a outra arma', when: n => n.s.progress.equip.right[0] !== null && n.s.progress.equip.right[1] !== null, done: n => n.n.swapped > 0 },
  { id: 'nivel', read: 8, text: 'Você já tem almas para ficar mais forte. Descanse num sino.', when: n => n.s.progress.souls >= levelCost(n.s.progress.level) && n.s.progress.level === 1 && !near(n, 10), done: n => n.n.levelUp > 0 },
  { id: 'maos', read: 9, text: '{twoHand} as duas mãos na arma: bate mais forte, sem escudo', when: n => n.n.kills > 3 && !near(n, 9), done: n => n.n.gripped > 0 },
];

/** Teaches one thing at a time, only when it is useful, and never twice. */
export class Hints {
  readonly root = h('div', 'hint', { role: 'status' });
  private seen: Set<string>; private at: Hint | null = null; private shownT = 0; private rest = 1; private tick = 0;
  private now: Now | null = null; private n: Record<string, number> = {};
  private px = NaN; private pz = NaN; private yaw = NaN; private lock: number | null = null; private grip = false; private hand = 0;
  constructor(parent: HTMLElement, private store: Store, private glyphs: Glyphs, private enabled: () => boolean) {
    let ids: unknown = [];
    try { ids = JSON.parse(store.get('dicas') ?? '[]'); } catch { /* start over */ }
    this.seen = new Set(Array.isArray(ids) ? ids.filter(i => typeof i === 'string') : []);
    parent.append(this.root); this.reset();
  }
  /** Another game was loaded: counters start again, what was learned stays. */
  reset() {
    this.n = new Proxy({} as Record<string, number>, { get: (o, k: string) => o[k] ?? 0 });
    this.now = null; this.px = NaN; this.yaw = NaN; this.hide(); this.rest = 1.2;
  }
  replay() { this.seen.clear(); this.store.set('dicas', '[]'); this.reset(); }
  refreshGlyphs() { delete this.root.dataset.k; }
  mark(what: string) { this.n[what]++; }

  onEvents(events: readonly GameEvent[], s: GameState) {
    for (const e of events) {
      if (e.type === 'swing') { if (e.actorId === s.player.id) this.n.mySwing++; }
      else if (e.type === 'death') { if (e.kind !== 'player' && e.kind !== 'echo') this.n.kills++; }
      else if (e.type === 'pickup') { this.n.pickup++; if (e.item.type !== 'bronze' && e.item.type !== 'flask') this.n.gear++; }
      else if (e.type === 'blocked') { if (e.targetId === s.player.id) this.n.blocked++; }
      else this.n[e.type]++;
    }
  }

  /** `hold`: something else is being announced there, so this one steps aside and waits. */
  update(s: GameState, input: Input, camYaw: number, dt: number, playing: boolean, hold: boolean) {
    this.root.classList.toggle('away', !playing || hold);
    if (!playing || !this.enabled()) { if (!this.enabled()) this.hide(); return; }
    const p = s.player, now = this.now ??= { s, input, touch: false, walked: 0, turned: 0, t: 0, foe: null, dist: 0, foes: 0, n: this.n };
    now.s = s; now.touch = input.device === 'touch'; now.t += dt;
    if (!Number.isNaN(this.px)) { const d = Math.hypot(p.x - this.px, p.z - this.pz); if (d < 2) now.walked += d; }
    if (!Number.isNaN(this.yaw)) now.turned += s.lockId === null ? Math.abs(wrapAngle(camYaw - this.yaw)) : 0;
    this.px = p.x; this.pz = p.z; this.yaw = camYaw;
    if (s.lockId !== this.lock) { if (s.lockId !== null && this.lock !== null) this.n.lockSwitch++; this.lock = s.lockId; }
    if (p.twoHand !== this.grip) { this.n.gripped++; this.grip = p.twoHand; }
    if (s.progress.equip.rightIdx !== this.hand) { this.n.swapped++; this.hand = s.progress.equip.rightIdx; }
    if (p.action.kind === 'sprint') this.n.sprint++;
    if (!this.at) this.rest -= dt; else if (!hold) this.shownT += dt;
    if (++this.tick % 8) return; // a few looks per second are enough

    now.foe = null; now.dist = 1e9; now.foes = 0;
    for (const a of s.actors) {
      if (a.kind === 'echo' || a.action.kind === 'dead' || a.hp <= 0) continue;
      const d = Math.hypot(a.x - p.x, a.z - p.z);
      if (d < 14) now.foes++;
      if (d < now.dist) { now.dist = d; now.foe = a; }
    }
    if (this.at) {
      const over = this.at.done?.(now) ?? false;
      if (over || this.shownT > this.at.read) { this.learn(this.at.id); this.hide(); this.rest = over ? .8 : 2; } else if (this.shownT > 2 && !this.at.when(now)) { this.hide(); this.rest = 1; } else this.write(now);
    }
    if (hold) return;
    const until = this.at ? Math.min(URGENT, HINTS.indexOf(this.at)) : HINTS.length;
    for (let i = 0; i < until; i++) {
      const x = HINTS[i];
      if (this.seen.has(x.id)) continue;
      if (x.done?.(now)) { this.learn(x.id); continue; }
      if ((!this.at && this.rest > 0) || !x.when(now)) continue;
      this.at = x; this.shownT = 0; this.write(now); this.root.classList.add('on');
      return;
    }
  }
  private write(now: Now) {
    const t = typeof this.at!.text === 'string' ? this.at!.text : this.at!.text(now), key = `${this.glyphs.device}|${t}`;
    if (this.root.dataset.k === key) return;
    this.root.dataset.k = key; this.root.replaceChildren(this.glyphs.rich(t));
  }
  private learn(id: string) { this.seen.add(id); this.store.set('dicas', JSON.stringify([...this.seen])); }
  private hide() { this.at = null; this.root.classList.remove('on'); delete this.root.dataset.k; }
}
