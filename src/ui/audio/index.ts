import { BOSSES, WEAPONS } from '../../shared/content';
import type { Actor, BossKind, EnemyKind, GameEvent, GameState } from '../../shared/types';
import type { AreaId } from '../../shared/world';
import { lockTarget } from '../camera';
import type { UiSound } from '../menu/nav';
import type { Bus, Output, Settings } from '../settings';
import { Ambience, ROOMS } from './ambience';
import { Music } from './music';
import { SCORES } from './scores';
import { HAZARD_SFX, SFX, type SfxName, type Shape, type Sound } from './sfx';
import { Synth } from './synth';

const MAX_VOICES = 28, HEAR = 42;
/** Low notes in, their overtones out. Lopsided, so that the even ones come too. */
const OVERTONES = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1; return Math.tanh(2.6 * x + .7) - Math.tanh(.7); });
interface Voice { out: GainNode; end: number; rank: number; born: number; sources: AudioScheduledSourceNode[] }
/** Weight of what each fighter swings, 0..1. */
const FOE_WEIGHT: Record<EnemyKind | BossKind, number> = { penitente: .35, lanceiro: .4, arqueiro: .2, guardiao: 1, coveiro: .9, abadessa: .55, rei_badalo: 1 };
const METAL = new Set(['lanceiro', 'guardiao', 'rei_badalo']);
const CADENCE: Record<BossKind, string> = { coveiro: 'D2+A2+D3+F#3', abadessa: 'E2+B2+E3+G#3', rei_badalo: 'D2+A2+D3+A3+D4' };

/** All sound. Nothing exists until the first gesture, and every call before that is a no-op. */
export class GameAudio {
  ctx: AudioContext | null = null;
  private s!: Synth; private music!: Music; private ambience!: Ambience;
  private bus!: Record<Bus, GainNode>; private room!: ConvolverNode; private wet!: GainNode; private send!: GainNode;
  private voices: Voice[] = []; private rooms = new Map<AreaId, AudioBuffer>();
  private area: AreaId | null = null; private volume: Settings['volume'] | null = null;
  private title = false; private quiet = false; private lastStep = 0; private low = 0; private boss: BossKind | null = null;
  private blocked = false;
  private exit!: GainNode; private limiter!: DynamicsCompressorNode; private output: Output = 'cheio'; private wired: Output | null = null;

  /** Call from any input handler. Creates the context the first time, wakes it up afterwards. */
  unlock() {
    if (this.blocked) return;
    if (!this.ctx) {
      try { this.build(new AudioContext({ latencyHint: 'interactive' })); } catch { this.blocked = true; return; }
      if (this.title) this.setTitle(true);
      if (this.area) { const a = this.area; this.area = null; this.enter(a); }
    }
    if (!this.quiet && this.ctx!.state === 'suspended') this.ctx!.resume().catch(() => {});
  }
  get running() { return this.ctx?.state === 'running'; }

  private build(ctx: AudioContext) {
    this.ctx = ctx;
    const s = this.s = new Synth(ctx), limiter = this.limiter = ctx.createDynamicsCompressor(), exit = this.exit = ctx.createGain(), master = s.gain(1, exit);
    limiter.threshold.value = -6; limiter.knee.value = 4; limiter.ratio.value = 16; limiter.attack.value = .001; limiter.release.value = .12;
    limiter.connect(ctx.destination); this.setOutput(this.output);
    this.bus = { geral: master, musica: s.gain(1, master), efeitos: s.gain(1, master), ambiente: s.gain(1, master) };
    this.wet = s.gain(.2, master); this.room = ctx.createConvolver(); this.room.connect(this.wet); this.send = s.gain(1, this.room);
    this.music = new Music(s, this.bus.musica, s.gain(1, this.send)); this.ambience = new Ambience(s, this.bus.ambiente, this.send);
    this.room.buffer = this.impulse('adro');
    if (this.volume) this.setVolume(this.volume);
  }
  private impulse(a: AreaId): AudioBuffer {
    let b = this.rooms.get(a);
    if (!b) { const [sec, dark, early] = ROOMS[a]; b = this.s.room(sec, dark, early); this.rooms.set(a, b); }
    return b;
  }

  setVolume(v: Settings['volume']) {
    this.volume = v;
    if (!this.ctx) return;
    for (const b of Object.keys(v) as Bus[]) this.bus[b].gain.setTargetAtTime(v[b] ** 1.6, this.ctx.currentTime, .03); // closer to how loudness is heard
  }
  /** The loudspeaker of a phone has no bass and little strength. It gets more of what it can play, and the bass as overtones, from which the ear still hears it. */
  setOutput(o: Output) {
    this.output = o;
    if (!this.ctx || this.wired === o) return;
    const { ctx, s, exit, limiter } = this;
    this.wired = o; exit.disconnect();
    if (o === 'cheio') { exit.connect(limiter); return; }
    const voice = s.filter('peaking', 1200, .6, s.gain(2.4, limiter)), bend = ctx.createWaveShaper();
    voice.gain.value = 3; exit.connect(s.filter('highpass', 130, .7, voice));
    bend.curve = OVERTONES; bend.connect(s.filter('highpass', 260, .7, s.gain(.7, limiter))); exit.connect(s.filter('lowpass', 200, .7, s.gain(3, bend)));
  }
  /** Page hidden: silence and no work. */
  pause(on: boolean) { this.quiet = on; if (!this.ctx) return; (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }
  /** Menus over the game: music and ambience step back. */
  duck(on: boolean) { if (!this.ctx || !this.volume) return; const t = this.ctx.currentTime, k = on ? .35 : 1; this.bus.musica.gain.setTargetAtTime(this.volume.musica ** 1.6 * k, t, .2); this.bus.ambiente.gain.setTargetAtTime(this.volume.ambiente ** 1.6 * (on ? .6 : 1), t, .2); }
  setTitle(on: boolean) {
    this.title = on;
    if (!this.ctx) return;
    if (on) { this.boss = null; this.music.start(SCORES.titulo, 2.5, .6); } else if (!this.boss) this.music.stop(2.5);
  }
  private enter(id: string) {
    const area = id as AreaId;
    if (area === this.area || !ROOMS[area]) return;
    this.area = area;
    if (!this.ctx) return;
    this.ambience.enter(area);
    const t = this.ctx.currentTime, g = this.wet.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .08);
    setTimeout(() => { if (this.area !== area) return; this.room.buffer = this.impulse(area); g.setTargetAtTime(ROOMS[area][3], this.ctx!.currentTime, .15); }, 420); // swap the room while it is silent
  }

  // ---- voices ----
  private play(make: Sound, o: Shape & { gain?: number; pan?: number; far?: number; wet?: number; rank?: number; delay?: number }) {
    const { ctx, s } = this;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + .004 + (o.delay ?? 0), rank = o.rank ?? 1, far = o.far ?? 0;
    this.voices = this.voices.filter(v => { if (v.end > t) return true; v.out.disconnect(); return false; });
    if (this.voices.length >= MAX_VOICES) { // the least important, then the oldest, gives up its place
      const v = this.voices.reduce((a, b) => (b.rank < a.rank || (b.rank === a.rank && b.born < a.born) ? b : a));
      if (v.rank > rank) return;
      v.out.gain.setTargetAtTime(0, t, .008);
      for (const n of v.sources) try { n.stop(t + .05); } catch { /* already over */ }
      this.voices.splice(this.voices.indexOf(v), 1); setTimeout(() => v.out.disconnect(), 90);
    }
    const out = ctx.createGain(); out.gain.value = o.gain ?? 1;
    let tail: AudioNode = out;
    if (far > 6) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(900, 15000 / (1 + far / 9)); tail = tail.connect(lp); }
    if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; tail = tail.connect(p); }
    tail.connect(this.bus.efeitos); tail.connect(s.gain(o.wet ?? .5, this.send));
    s.started = []; s.until = 0;
    make(s, out, t, o);
    this.voices.push({ out, end: s.until + .1, rank, born: t, sources: s.started });
    s.started = [];
  }
  private at(make: Sound, w: number, x: number, z: number, st: GameState, camYaw: number, gain = 1, rank = 1, wet = .5) {
    const dx = x - st.player.x, dz = z - st.player.z, d = Math.hypot(dx, dz);
    if (d > HEAR) return;
    const side = (dx * Math.cos(camYaw) - dz * Math.sin(camYaw)) / Math.max(1, d);
    this.play(make, { w, area: this.area ?? 'adro', pan: side * Math.min(1, d / 4) * .8, gain: gain / (1 + (d / 9) ** 2), far: d, rank, wet: wet * (1 + d / 20) });
  }
  ui(name: UiSound) { this.play(SFX[name === 'move' ? 'move' : name], { w: 0, gain: .7, wet: .05, rank: 3 }); }
  sfx(name: SfxName, gain = 1) { this.play(SFX[name], { w: .5, gain, rank: 3 }); }

  // ---- the game ----
  onEvents(events: readonly GameEvent[], st: GameState, camYaw: number) {
    const me = st.player, find = (id: number): Actor | undefined => id === me.id ? me : st.actors.find(a => a.id === id);
    const mass = (a: Actor | undefined): number => !a ? .4 : a.kind === 'player' || a.kind === 'echo' ? Math.min(1, ((a.weapon ? WEAPONS[a.weapon].light[0].windup : .2) - .1) * 2.8) : FOE_WEIGHT[a.kind];
    for (const e of events) switch (e.type) {
      case 'swing': { const a = find(e.actorId); this.at(SFX.swing, Math.min(1, mass(a) + (e.heavy ? .3 : 0)), e.x, e.z, st, camYaw, a === me ? .8 : 1.45, a === me ? 1 : 2); break; } // the enemy's is a warning
      case 'hit': {
        const to = find(e.targetId), w = Math.min(1, mass(find(e.sourceId)) + (e.heavy ? .3 : 0));
        if (e.targetId === me.id) this.at(SFX.hurt, w, e.x, e.z, st, camYaw, 1, 3);
        this.at(e.crit ? SFX.crit : to && (METAL.has(to.kind) || to.armor === 'cavaleiro') ? SFX.hitArmor : SFX.hit, w, e.x, e.z, st, camYaw, 1, 2);
        break;
      }
      case 'blocked': this.at(SFX.blocked, me.shield === 'escudo_torre' ? .9 : .25, e.x, e.z, st, camYaw, 1, 2); break;
      case 'parried': this.at(SFX.parried, 0, e.x, e.z, st, camYaw, 1, 3, .9); break;
      case 'guardBreak': this.at(SFX.guardBreak, 0, e.x, e.z, st, camYaw, .95, 3); break;
      case 'death': if (e.kind === 'echo') this.at(SFX.echoGone, 0, e.x, e.z, st, camYaw, 1, 2, .9); else if (e.kind !== 'player') this.at(SFX.fall, e.kind in BOSSES ? 1 : FOE_WEIGHT[e.kind as EnemyKind], e.x, e.z, st, camYaw, 1, 2); break;
      case 'step': { const t = performance.now(); if (t - this.lastStep > 120) { this.lastStep = t; this.at(SFX.step, me.armor === 'cavaleiro' ? .9 : me.armor === 'sineiro' ? .55 : .2, e.x, e.z, st, camYaw, me.action.kind === 'sprint' ? 1 : .72, 0, .35); } break; }
      case 'dodge': this.at(SFX.dodge, .3, e.x, e.z, st, camYaw, 1, 1); break;
      case 'heal': this.sfx('heal'); break;
      case 'noStamina': this.sfx('winded', .8); break;
      case 'uiDenied': this.sfx('noFlask'); break;
      case 'hazardLive': this.at(HAZARD_SFX[e.kind], Math.min(1, e.radius / 6), e.x, e.z, st, camYaw, e.kind === 'shockwave' ? 1 : .8, e.kind === 'shockwave' ? 2 : 1); break;
      case 'bossStart': this.boss = e.kind; if (this.ctx) this.music.start(SCORES[e.kind], .05, 1.1); this.sfx('roar'); break;
      case 'bossPhase': this.music?.layer(1, true); break;
      case 'bossDead': this.boss = null; this.music?.resolve(CADENCE[e.kind]); this.play(SFX.toll, { w: 1, gain: .9, delay: 1.1, wet: 1, rank: 4 }); break;
      case 'pickup': this.sfx('pickup'); break;
      case 'souls': this.play(SFX.souls, { w: 0, gain: .8, rank: 1 }); break;
      case 'bellLit': this.play(SFX.toll, { w: 1, wet: .9, rank: 4 }); break;
      case 'rest': this.play(SFX.tollSoft, { w: 1, wet: .9, rank: 4 }); break;
      case 'areaEnter': this.enter(st.area); break;
      case 'echoSummoned': this.play(SFX.echo, { w: 0, wet: 1, rank: 4 }); break;
      case 'leverPulled': this.sfx('lever'); break;
      case 'levelUp': this.sfx('levelUp', .8); break;
      case 'weaponUpgraded': this.sfx('forged'); break;
      case 'playerDied': this.boss = null; this.music?.stop(2.6, true); this.play(SFX.death, { w: 1, wet: .9, rank: 4 }); break;
      case 'respawned': this.play(SFX.rise, { w: 0, wet: .8, rank: 4 }); break;
      case 'lockOn': this.sfx('lockOn', .8); break;
      case 'victory': for (let i = 0; i < 3; i++) this.play(SFX.toll, { w: 1, delay: .4 + i * 3.4, wet: 1, rank: 4 }); break;
    }
  }
  /** A new or loaded game: no music left over, the right place around the player. */
  settle(st: GameState) { this.boss = null; this.music?.stop(.6); this.enter(st.area); }

  update(st: GameState, dt: number, playing: boolean) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.music.schedule(this.ctx.currentTime + .4);
    this.ambience.update(dt);
    if (!playing) return;
    if (st.boss) { const b = st.actors.find(a => a.id === st.boss!.id); if (b) this.music.layer(2, b.hp < b.maxHp * .25); }
    // A heartbeat when one more blow would do it.
    const p = st.player;
    if (p.hp > 0 && p.hp < p.maxHp * .28 && (lockTarget(st) || st.boss)) { if ((this.low -= dt) <= 0) { this.low = .95; this.play((s, out, t) => { s.tone(out, t, { f: 62, to: 40, a: .01, d: .13, g: .5 }); s.tone(out, t, { f: 190, to: 120, type: 'triangle', a: .01, d: .1, g: .2 }); return s.tone(out, t + .2, { f: 160, to: 100, type: 'triangle', a: .01, d: .13, g: .15 }); }, { w: 0, gain: .7, wet: .1, rank: 2 }); } } else this.low = 0;
  }
}
