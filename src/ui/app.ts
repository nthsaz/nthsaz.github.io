import type { CreateRenderer, Renderer } from '../render/api';
import type { Command, Game, GameEvent } from '../shared/types';
import { GameAudio } from './audio';
import { CameraController } from './camera';
import { Cell, h, text, toggle } from './dom';
import { Glyphs, learnKey, learnLayout } from './glyphs';
import { Hints } from './hints';
import { Hud, loadoutIcon, type Thumbs } from './hud';
import { icon } from './icons';
import { SHIFT } from './input/bindings';
import { type Device, Input } from './input/input';
import { TouchControls } from './input/touch';
import { Journey } from './journey';
import { Beat, FixedLoop } from './loop';
import { bellScreen } from './menu/bell';
import { controlsScreen } from './menu/controls';
import { creditsScreen } from './menu/credits';
import type { Ctx, LiveScreen } from './menu/ctx';
import { downloadScreen } from './menu/download';
import { deathScreen, overtakenScreen, victoryScreen } from './menu/ending';
import { equipmentScreen } from './menu/equipment';
import { logo } from './menu/logo';
import { focus, Menus, type Screen, type UiSound } from './menu/nav';
import { optionsScreen } from './menu/options';
import { pauseScreen } from './menu/pause';
import { titleScreen } from './menu/title';
import { backStep, inPhoneApp, wantsWorker } from './native';
import { Pace } from './pace';
import { type Settings, SettingsStore } from './settings';
import { keepForGood, openStore } from './storage';
import { Fuse, afterFall, lighter } from './fuse';

export interface Parts { createGame(save?: string, seed?: number): Game; createRenderer: CreateRenderer }

const AUTOSAVE = 20, /** ms the graphics card may take to get ready before the game goes on anyway */ PATIENCE = 90000, /** ms the picture takes to go dark, as in base.css */ DUSK = 350;
const hasWebGL = () => {
  try { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; } catch { return false; }
};
const seed = () => (Math.random() * 0x7fffffff) | 0;
/** Resolves when the graphics card has really done everything asked so far. Many only build their programs at the first drawing, long after the page moved on. */
const drawn = (gl: WebGL2RenderingContext | null) => new Promise<void>(go => {
  const mark = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), end = Date.now() + PATIENCE;
  if (!gl || !mark) return go();
  gl.flush();
  const ask = () => { if (gl.clientWaitSync(mark, 0, 0) === gl.TIMEOUT_EXPIRED && !gl.isContextLost() && Date.now() < end) setTimeout(ask, 25); else { gl.deleteSync(mark); go(); } };
  setTimeout(ask);
});

/** Ties the rules, the picture and everything the player touches together, and owns the clock. */
export class App implements Ctx {
  readonly settings: SettingsStore; readonly glyphs: Glyphs; readonly input: Input; readonly menus: Menus;
  game!: Game; renderer: Renderer | null = null;
  private store = openStore(); private journey = new Journey(this.store); private fuse = new Fuse(this.store); private root = document.documentElement;
  private surface = document.getElementById('surface')!; private canvas!: HTMLCanvasElement;
  private hud: Hud; private touch: TouchControls; private hints: Hints; private audio = new GameAudio();
  private camera = new CameraController(); private loop = new FixedLoop(); private beat = new Beat(); private pace = new Pace(); /** seconds the last frame took to compute */ private spent = 0;
  private scene: 'title' | 'play' = 'title';
  /** The bell, the fall and the ending: menus under which the world keeps moving. */
  private overlay: Screen | null = null;
  /** Another tab went on with the journey: this one stands still and says so, instead of saving an older day over it. */
  private stopped = false; private halt: Screen | null = null;
  private timers: { t: number; fn(): void }[] = [];
  private last = 0; private clock = 0; /** the first title screen was reached */ private up = false; /** the graphics card is ready: until then nothing is drawn and the world waits */ private lit = false; /** which attempt at lighting it counts */ private kindling = 0; private looping = false; private w = 1; private h = 1; private portrait = false; private dirty = 3;
  private saveT = 0; private told = new Set<string>(); private fatalEl: HTMLElement | null = null; private quality = ''; private grabT = 0;
  private litAt = 0; private losses = 0;
  private toastEl = h('div', 'toast', { role: 'status' }); private toastT = 0; private toastText = text(this.toastEl); private toastOn = toggle(this.toastEl, 'on');
  /** The level the player had chosen could not open the game. */
  private overruled = false; private weighed = false;
  private grabOn: Cell<boolean>; private playing = toggle(this.root, 'playing');
  /** What the stick and the buttons cover on a screen lying down: see `Thumbs`. */
  private thumbs: Thumbs = { top: 0, left: 0, right: 0 };
  private rotateOn: Cell<boolean>; private rotateT = 0; private upright = false;
  private project = (x: number, y: number, z: number) => this.renderer?.project(x, y, z) ?? null;
  private wake: { release(): Promise<void> } | null = null;

  constructor(private parts: Parts) {
    const ui = document.getElementById('ui')!;
    this.settings = new SettingsStore(this.store);
    const s = this.settings.value, touchFirst = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.glyphs = new Glyphs(s);
    this.glyphs.device = touchFirst ? 'touch' : 'keys';
    this.root.dataset.device = this.glyphs.device;
    window.addEventListener('keydown', learnKey, true); learnLayout(); // before the controls, which may be waiting for this very key
    this.input = new Input(this.surface, s, {
      onAction: a => this.open(a), onDevice: d => this.device(d),
      onNav: (n, repeat) => { if (!this.fatalEl) this.menus.nav(n, repeat); else if (n === 'ok') this.fatalEl.querySelector('button')!.click(); }, onScroll: dy => this.menus.scroll(dy),
      onMenuKey: e => { if (!this.fatalEl) this.menus.key(e, this.actionOf(e)); }, onGesture: () => this.gesture(),
    }, touchFirst);

    this.hud = new Hud(ui, this.glyphs, () => s.reducedMotion);
    this.touch = new TouchControls(ui, this.input, s);
    this.hints = new Hints(ui, this.store, this.glyphs, () => s.hints);
    const grab = h('div', 'toast grab', null, 'Clique na tela para olhar com o mouse');
    this.grabOn = toggle(grab, 'on');
    const rotate = h('div', 'rotate', null, icon('girar'), h('span', '', null, 'Deitado, o aparelho mostra mais do caminho.'), h('button', '', { type: 'button', click: () => { this.upright = true; } }, 'Jogar assim'));
    this.rotateOn = toggle(rotate, 'on');
    const host = h('div', 'menus');
    ui.append(rotate, grab, host, this.toastEl);
    this.menus = new Menus(host, { change: open => this.menuChange(open), sound: n => this.sound(n) });

    document.addEventListener('visibilitychange', () => this.visible(!document.hidden));
    window.addEventListener('pagehide', () => { this.fuse.rest(); this.save(false); });
    window.addEventListener('storage', () => { if (this.scene === 'play') this.stopped ||= this.journey.overtaken; }); // written by another tab
    window.addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus() && this.input.device !== 'touch') this.open('pause'); }, 400));
    new ResizeObserver(() => this.resize()).observe(this.surface);
    this.settings.on(v => this.apply(v));
  }

  /** Builds the picture and shows the title. Separate from the constructor so a failure can be explained on screen. */
  start() {
    const found = this.load();
    this.game = found.game;
    if (!this.looping) { this.looping = true; this.last = performance.now(); requestAnimationFrame(this.frame); }
    if (this.fuse.blown && !this.weighed) { this.weighed = true; void this.fuse.company().then(other => { if (!other) this.unburden(); this.light(found); }); } else this.light(found);
  }
  /** The last visits fell: comes back lighter. */
  private unburden() {
    const less = afterFall(this.settings.value, this.fuse.blown, Date.now());
    if (less) { this.settings.set(less); this.overruled = !!less.autoQuality; }
  }
  private light(found: ReturnType<App['load']>) {
    if (this.buildRenderer()) void this.kindle(() => {
      this.toTitle(found); this.up = true;
      if (this.overruled) { this.overruled = false; this.toast('A página fechou duas vezes ao acender a imagem. A qualidade voltou para o automático.', 8); }
    });
  }

  // ---- the picture ----
  private putOut() { try { this.renderer?.dispose(); } catch { /* its context is gone anyway */ } this.renderer = null; }
  private buildRenderer(): boolean {
    this.putOut();
    if (!hasWebGL()) {
      this.fatal('Este navegador não consegue desenhar o jogo', ['O Último Dobre precisa de WebGL 2, e ele está desligado ou não existe aqui.',
        'Atualize o navegador, ligue a aceleração de hardware nas configurações dele ou abra o jogo em outro aparelho.'], 'Tentar de novo');
      return false;
    }
    const canvas = document.createElement('canvas');
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (canvas === this.canvas) this.lost(); });
    this.surface.replaceChildren(canvas); this.canvas = canvas;
    try {
      this.renderer = this.parts.createRenderer(canvas, this.settings.value.quality);
    } catch (e) {
      return this.unbuilt(e);
    }
    this.quality = this.settings.value.quality;
    this.renderer.setReducedMotion(this.settings.value.reducedMotion);
    this.renderer.setTitleMode(this.scene === 'title'); this.renderer.setScale(this.pace.scale);
    this.resize();
    return true;
  }
  private unbuilt(e: unknown): false {
    console.error(e);
    this.fatal('O jogo não conseguiu montar a cidade', ['Algo falhou ao preparar a imagem. Fechar outras abas pesadas costuma ajudar.'], 'Tentar de novo', String((e as Error)?.message ?? e));
    return false;
  }
  /** Lets the graphics card prepare without freezing the page, draws the first picture and only then goes on. A picture already on screen goes dark before it changes. */
  private async kindle(then?: () => void, change?: (r: Renderer) => void) {
    const r = this.renderer!, turn = ++this.kindling, mine = () => turn === this.kindling && r === this.renderer && !this.fatalEl; // not lost, replaced or asked again meanwhile
    this.lit = false; this.fuse.arm(); this.surface.classList.toggle('dark', this.up);
    if (change) {
      await new Promise(go => setTimeout(go, DUSK)); if (!mine()) return;
      try { change(r); } catch (e) { this.unbuilt(e); return; }
    }
    let wait = 0;
    const late = new Promise<void>(go => { wait = window.setTimeout(go, PATIENCE); });
    try { await Promise.race([r.prepare(this.up ? undefined : this.bootStep), late]); } catch (e) { console.error(e); }
    clearTimeout(wait);
    if (then && mine()) try { r.render(this.game.state, this.camera.rig, 1, 0); await drawn(this.canvas.getContext('webgl2')); } catch (e) { this.unbuilt(e); }
    if (!mine()) return;
    this.lit = true; this.dirty = 3; this.last = this.litAt = performance.now(); this.surface.classList.remove('dark');
    then?.();
  }
  private bootStep = (done: number, total: number) => { document.getElementById('boot')?.style.setProperty('--done', String(total ? done / total : 0)); };
  /** The system took the graphics card away (sleep, too many tabs, driver reset). The rules are safe, only the picture is gone. */
  private lost() {
    this.fuse.rest(); this.save(false);
    if (this.scene === 'play' && !this.menus.open) this.open('pause');
    // Gone again, or soon after it was lit: too heavy for this device as it is.
    const less = this.losses++ > 0 || !this.lit || performance.now() - this.litAt < 120e3 ? lighter(this.settings.value, Date.now()) : null;
    this.fatal('A imagem se apagou', ['O sistema interrompeu os gráficos. Sua jornada está salva.', ...(less ? ['Ela volta mais leve, para não apagar outra vez.'] : [])], 'Acender de novo', '', () => {
      this.putOut(); // nothing in it can be changed any more
      if (less) this.settings.set(less);
    });
  }
  private fatal(title: string, lines: string[], action: string, detail = '', before?: () => void) {
    this.fatalEl?.remove();
    const go = h('button', 'btn', { type: 'button', click: () => {
      el.remove(); this.fatalEl = null; this.menus.host.inert = false; before?.();
      if (!this.up) this.start(); else if (this.buildRenderer()) { void this.kindle(); this.input.setMode(this.menus.open ? 'menu' : 'play'); this.menus.refocus(); }
    } }, action);
    const el = this.fatalEl = h('section', 'fatal', { role: 'alertdialog', 'aria-label': title }, h('div', 'fatal-box', null, logo(), h('h2', '', null, title), ...lines.map(l => h('p', '', null, l)), detail && h('pre', '', null, detail), go));
    document.getElementById('ui')!.append(el); this.menus.host.inert = true; this.input.setMode('menu');
    document.getElementById('boot')?.remove();
    focus(go);
  }
  private resize() {
    this.w = this.surface.clientWidth || innerWidth; this.h = this.surface.clientHeight || innerHeight;
    if (this.portrait !== this.h > this.w) { this.portrait = !this.portrait; this.rotateT = 0; this.root.classList.toggle('portrait', this.portrait); }
    this.fitTouch(); this.renderer?.resize(this.w, this.h); this.dirty = 3;
  }

  /** Touch buttons as large as asked for, while the stick and the buttons still fit side by side. */
  private fitTouch() {
    const inset = parseFloat(getComputedStyle(this.root).getPropertyValue('--sb')) || 0;
    const k = Math.max(.7, Math.min(this.settings.value.touchScale, (this.w - 4) / 388, (this.h - inset - 6) / 294));
    this.root.style.setProperty('--tk', k.toFixed(3)); this.touch.scale = k;
    const room = 28 * this.settings.value.textScale;
    this.thumbs = { top: this.portrait ? this.h : this.h - inset - 232 * k - room, left: 172 * k + 44, right: 238 * k + 44 };
  }

  // ---- settings and devices ----
  private apply(v: Settings) {
    const st = this.root.style;
    st.setProperty('--ts', String(v.textScale)); st.setProperty('--move', v.reducedMotion ? '0' : '1');
    this.root.classList.toggle('calm', v.reducedMotion); this.root.classList.toggle('big-text', v.textScale > 1.25);
    this.fitTouch();
    this.audio.setVolume(v.volume); this.audio.setOutput(v.output);
    if (this.renderer) {
      if (v.quality !== this.quality) { this.quality = v.quality; this.pace.reset(); void this.kindle(undefined, r => { r.setQuality(this.settings.value.quality); r.setScale(1); }); }
      else if (!v.autoQuality) { this.pace.reset(); this.renderer.setScale(1); }
      this.renderer.setReducedMotion(v.reducedMotion); this.dirty = 3;
    }
    if (this.menus) this.refreshGlyphs();
  }
  private device(d: Device) {
    this.root.dataset.device = this.glyphs.device = d; this.glyphs.padId = this.input.padId;
    this.showTouch(); this.refreshGlyphs();
  }
  private refreshGlyphs() { this.hud.refreshGlyphs(); this.hints.refreshGlyphs(); for (const s of this.menus.all) (s as Screen & LiveScreen).refreshGlyphs?.(); }
  private showTouch() { this.touch.show(this.scene === 'play' && !this.menus.open && this.input.device === 'touch'); }
  private actionOf(e: KeyboardEvent) { const k = this.settings.value.keys; const on = (keys: string[]) => keys.includes(e.code) || (e.shiftKey && keys.includes(SHIFT + e.code)); return on(k.equipment) ? 'equipment' : on(k.pause) ? 'pause' : undefined; }
  private gesture() {
    this.audio.unlock();
    // Browsers don't count gamepad buttons as permission to play sound.
    if (this.input.device === 'pad' && !this.told.has('som')) setTimeout(() => { if (!this.audio.running && !this.told.has('som') && this.input.device === 'pad') { this.told.add('som'); this.toast('Para ligar o som, clique na página ou aperte uma tecla.', 7); } }, 700);
  }
  private fullscreen = window.desktop ? {
    get: () => innerWidth >= screen.width && innerHeight >= screen.height,
    set: () => window.desktop!.toggleFullscreen(),
  } : document.fullscreenEnabled && !inPhoneApp(location) ? {
    get: () => !!document.fullscreenElement,
    set: (on: boolean) => {
      if (!on) { document.exitFullscreen().catch(() => {}); return; }
      this.root.requestFullscreen({ navigationUI: 'hide' }).then(() => {
        (navigator as any).keyboard?.lock?.(['Escape'])?.catch(() => {}); // Esc pauses and stays in full screen; holding it still leaves
        return (screen.orientation as any)?.lock?.('landscape'); // only allowed on phones
      }).catch(() => {});
    },
  } : null;

  /** In a tab of the site itself: neither an app, nor installed from the browser, nor inside another page. */
  private onSite = wantsWorker(location, window.top !== window.self, !!window.desktop) && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && !(navigator as { standalone?: boolean }).standalone;
  /** Only the desktop app has a window to close. */
  private leave = window.desktop ? () => { this.save(false); window.desktop!.quit(); } : null;
  /** The back button of the phone itself: does what Esc or B would do, without pretending to be a keyboard. */
  systemBack(): boolean {
    const step = backStep({ broken: this.fatalEl !== null || !this.game, listening: this.input.capturing, title: this.scene === 'title', depth: this.menus.all.length });
    if (step === 'cancel') this.input.endCapture(null); else if (step === 'close') this.menus.back(); else if (step === 'pause') this.open('pause'); // refused while falling or sitting down, like Esc
    return step !== 'leave';
  }

  // ---- Ctx ----
  sound(s: UiSound) { this.audio.ui(s); }
  command(c: Command): boolean {
    const ok = this.game.command(c);
    if (!ok) { this.sound('denied'); return false; }
    if (c.type === 'travel') this.arrive();
    this.pump();
    this.save(c.type === 'travel');
    return true;
  }

  // ---- saving ----
  private load(): { game: Game; saved: boolean; warning: string } {
    const raw = this.journey.read(), game = this.parts.createGame(raw ?? undefined, seed());
    let saved = false;
    if (raw) {
      // A save that can't be read quietly becomes a new game: compare to find out.
      try { const a = JSON.parse(raw).progress, b = game.state.progress; saved = a.playtime === b.playtime && a.level === b.level && a.souls === b.souls; } catch { /* not even JSON */ }
      if (!saved) this.journey.setAside(raw);
    }
    const warning = raw && !saved ? 'A jornada salva não pôde ser lida. Uma cópia dela continua no navegador, mas será preciso começar outra.'
      : this.store.persistent ? '' : 'Este navegador não deixa o jogo salvar nada aqui. A jornada dura até você fechar a página.';
    return { game, saved, warning };
  }
  private save(show = true) {
    if (this.scene !== 'play' || !this.game || this.stopped) return;
    this.saveT = 0;
    let how: ReturnType<Journey['write']> = 'refused';
    try { how = this.journey.write(this.game.serialize()); } catch (e) { console.error(e); }
    if (how === 'saved') { if (show) this.hud.flashSaved(); return; }
    if (how === 'overtaken') { this.stopped = true; return; }
    // When nothing can ever be kept the title said so already; this is for a full disk or permission taken away.
    if (this.store.persistent && !this.told.has('salvar')) { this.told.add('salvar'); this.toast('O navegador não deixou salvar a jornada. Ela dura até você fechar a página.', 7); }
  }

  /** Go on with the journey as it is saved now, wherever that was done. */
  private goOn() { const found = this.load(); if (found.saved) this.play(found.game); else this.toTitle(found); }
  /** The title offers what is saved now, not what was there when it was drawn. */
  private freshTitle(): boolean { if (this.scene !== 'title' || !this.journey.overtaken) return false; this.toTitle(); return true; }

  // ---- scenes ----
  private toTitle(found = this.load()) {
    this.scene = 'title'; this.stopped = false; this.playing.set(false); this.timers.length = 0; this.overlay = null;
    this.menus.clear();
    this.game = found.game;
    this.renderer?.setTitleMode(true); this.audio.settle(this.game.state); this.audio.setTitle(true); this.stay(false);
    const fs = this.fullscreen;
    this.menus.push(titleScreen(this, found.saved ? this.game.state : null, found.warning, {
      resume: () => { if (this.journey.overtaken) this.goOn(); else this.play(this.game); }, outdated: () => this.freshTitle(),
      fresh: () => { this.journey.read(); this.play(this.parts.createGame(undefined, seed())); },
      controls: () => this.menus.push(controlsScreen(this)), options: () => this.options(), credits: () => this.menus.push(creditsScreen(this)),
      fullscreen: fs && (() => fs.set(!fs.get())), download: this.onSite ? () => this.menus.push(downloadScreen(this)) : null, leave: this.leave,
    }));
    const boot = document.getElementById('boot'); // the picture comes out of the dark
    if (boot) { boot.id = ''; boot.classList.add('gone'); setTimeout(() => boot.remove(), 900); }
  }
  private play(game: Game) {
    this.game = game; this.scene = 'play'; this.stopped = false; this.timers.length = 0; this.playing.set(true); keepForGood();
    this.renderer?.setTitleMode(false); this.audio.setTitle(false); this.audio.settle(game.state);
    this.loop.reset(); this.hints.reset(); this.arrive(); this.grabT = 0;
    this.menus.clear();
    this.save(false); this.stay(true);
  }
  /** The player is somewhere else all at once. */
  private arrive() { this.camera.snap(this.game.state.player.yaw); this.hud.reset(this.game.state); }
  private menuChange(open: boolean) {
    this.menus.host.classList.toggle('open', open); this.root.classList.toggle('in-menu', open);
    this.input.setMode(open ? 'menu' : 'play');
    this.showTouch(); this.audio.duck(open && this.scene === 'play' && !this.overlay); this.dirty = 3;
    if (open && this.scene === 'play') setTimeout(() => this.lighten(), 80); // once the menu is on screen
    if (!open && this.scene === 'play') { this.overlay = null; this.last = performance.now(); if (this.input.device === 'keys') this.input.lockPointer(); }
  }
  /** Slow even with a smaller image. Building a lighter city takes a moment, so it waits for one when nobody is fighting. */
  private lighten() {
    const less = this.pace.stuck && this.renderer && !this.fatalEl ? lighter(this.settings.value, Date.now(), this.pace.crawling ? 'baixa' : undefined) : null;
    if (!less) return;
    this.settings.set(less);
    this.toast('A imagem ficou mais leve, para o jogo rodar liso. Dá para mudar em Opções.', 6);
  }
  /** Equipment or pause, from any device, and only when the player is free to stop. */
  private open(what: 'equipment' | 'pause') {
    const m = this.game?.state.mode;
    if (this.scene !== 'play' || this.menus.open || (m !== 'playing' && m !== 'victory')) return;
    this.sound('ok');
    if (what === 'equipment') return this.equipment();
    this.save(false);
    this.menus.push(pauseScreen(this, { equipment: () => this.equipment(), controls: () => this.menus.push(controlsScreen(this)), options: () => this.options(), quit: () => { this.save(false); this.toTitle(); }, leave: this.leave }, () => {}));
  }
  private equipment() { this.hints.mark('equipment'); this.menus.push(equipmentScreen(this, () => {})); }
  private options() { this.menus.push(optionsScreen(this, { fullscreen: this.fullscreen, replayHints: () => this.hints.replay() })); }
  private over(s: Screen) { this.overlay = s; this.menus.push(s); }
  private after(t: number, fn: () => void) { this.timers.push({ t, fn }); }

  // ---- what happens in the world ----
  private pump() { const ev = this.game.drainEvents(); if (ev.length) this.onEvents(ev); }
  private onEvents(ev: GameEvent[]) {
    const st = this.game.state, me = st.player.id, yaw = this.camera.rig.yaw, { input } = this;
    // These only tell what happened. A fault in one is reported, and must not cost the player the bell, the fall or the save below.
    for (const tell of [() => this.renderer?.onEvents(ev, st), () => this.hud.onEvents(ev, st, yaw), () => this.audio.onEvents(ev, st, yaw), () => this.hints.onEvents(ev, st)]) try { tell(); } catch (e) { console.error(e); }
    let stop = 0, keep = false;
    for (const e of ev) switch (e.type) {
      case 'hit':
        if (e.targetId === me) { stop = Math.max(stop, .05); input.rumble(e.heavy ? 1 : .75, .5, e.heavy ? 260 : 170); } else if (e.sourceId === me) {
          stop = Math.max(stop, e.crit ? .12 : e.heavy ? .075 : 0); input.rumble(e.crit ? .9 : e.heavy ? .6 : .12, e.crit ? .8 : e.heavy ? .5 : .4, e.crit ? 220 : e.heavy ? 120 : 45);
        }
        break;
      case 'blocked': if (e.targetId === me) input.rumble(.35, .6, 110); break;
      case 'parried': stop = Math.max(stop, .1); input.rumble(.6, 1, 150); break;
      case 'guardBreak': if (e.targetId === me) input.rumble(1, .7, 340); break;
      case 'hazardLive': if (e.kind === 'shockwave') { const d = Math.hypot(e.x - st.player.x, e.z - st.player.z); if (d < 16) input.rumble(.8 * (1 - d / 16), .2, 220); } break;
      case 'bossStart': input.rumble(.5, .3, 500); break;
      case 'bossPhase': input.rumble(.9, .5, 600); break;
      case 'bossDead': stop = Math.max(stop, .2); keep = true; input.rumble(1, .6, 500); break;
      case 'pickup': case 'levelUp': case 'weaponUpgraded': case 'bellLit': case 'leverPulled': case 'echoSummoned': keep = true; break;
      case 'rest': keep = true; this.after(1.1, () => { if (this.game.state.mode === 'resting') this.over(bellScreen(this, () => {})); }); break;
      case 'playerDied': keep = true; input.rumble(.9, .4, 700); this.after(2.1, () => this.fallen()); break;
      case 'respawned': this.arrive(); keep = true; break;
      case 'victory': keep = true; this.after(4.5, () => this.won()); break;
    }
    if (stop) this.loop.freeze(this.settings.value.reducedMotion ? stop / 2 : stop);
    if (keep) this.save();
  }
  private fallen() {
    if (this.game.state.mode !== 'dead') return;
    const s = deathScreen(this, this.game.state.progress.deaths === 1, () => { if (this.command({ type: 'respawn' })) this.menus.pop(s); });
    this.over(s);
  }
  private won() {
    if (this.game.state.mode !== 'victory') return;
    if (this.menus.open) return this.after(1, () => this.won());
    const s = victoryScreen(this, () => { this.command({ type: 'leaveBell' }); this.menus.pop(s); }, () => { this.command({ type: 'leaveBell' }); this.toTitle(); });
    this.over(s);
  }

  // ---- clock ----
  private get running() { return this.scene === 'play' && this.lit && !this.stopped && !this.fatalEl && !document.hidden && (!this.menus.open || this.overlay !== null); }
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    if (!this.beat.due(now, this.settings.value.rate === '60')) return;
    const real = (now - this.last) / 1000, dt = Math.min(.25, Math.max(0, real)), from = performance.now();
    this.last = now; this.clock += dt;
    if (document.hidden) return;
    if (this.lit) this.fuse.burn(dt);
    this.input.update(dt);
    if (this.fatalEl || !this.renderer || !this.up) return;
    if (this.stopped && this.menus.top !== this.halt) this.menus.push(this.halt = overtakenScreen(() => this.goOn(), () => this.toTitle()));
    const running = this.running, set = this.settings.value, { camera, input, loop } = this;
    if (running) {
      const n = loop.advance(dt);
      for (let i = 0; i < n; i++) this.tick();
      if (n) this.pump();
      for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; if ((t.t -= dt) <= 0) { this.timers.splice(i, 1); t.fn(); } }
      if ((this.saveT += dt) > AUTOSAVE) this.save();
    }
    const st = this.game.state, alpha = loop.alpha, yaw = camera.rig.yaw;
    if (running) camera.update(st, input, set, alpha, dt, this.portrait);
    // Under a full page nothing moves, so nothing is drawn again.
    const title = this.scene === 'title', steady = this.lit && (running || title);
    if (steady && set.autoQuality && this.pace.frame(real, this.spent)) this.renderer.setScale(this.pace.scale);
    if (steady || (this.lit && this.dirty > 0)) { this.dirty--; this.renderer.render(st, camera.rig, alpha, dt); }
    if (running) {
      const free = !this.menus.open, thumbs = input.device === 'touch';
      this.hud.update(st, this.project, alpha, dt, this.w, this.h, yaw, thumbs ? this.thumbs : null);
      const e = st.progress.equip;
      if (thumbs) { this.touch.setPrompt(this.hud.promptText); this.touch.setState(st.progress.flasks, loadoutIcon(e.right[e.rightIdx]), st.lockId !== null, st.player.twoHand); }
      this.hints.update(st, input, yaw, dt, free && st.mode === 'playing', this.hud.busy || (thumbs && this.hud.showsItem));
      const loose = free && input.device === 'keys' && !input.pointerLocked && !input.dragLook;
      this.grabT = loose ? this.grabT + dt : 0; this.grabOn.set(this.grabT > .35 && this.grabT < 7);
      // Playing upright works, so this only suggests, and gives way to anything that matters more.
      const ask = thumbs && free && this.portrait && !this.upright && !st.boss && !this.hud.showsItem && this.rotateT < 12;
      if (ask) this.rotateT += dt;
      this.rotateOn.set(ask);
    } else { this.grabOn.set(false); this.rotateOn.set(false); }
    this.audio.update(st, dt, running);
    for (const s of this.menus.all) if (s === this.menus.top) (s as Screen & LiveScreen).frame?.(this.clock, dt);
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toastOn.set(false);
    if (title) this.lighten();
    this.spent = (performance.now() - from) / 1000;
  };
  private tick() {
    const st = this.game.state, yaw = this.camera.rig.yaw, free = !this.menus.open && (st.mode === 'playing' || st.mode === 'victory');
    const f = free ? this.input.sample(yaw) : this.input.idle(yaw), had = st.lockId;
    this.game.step(f);
    if (f.lock && had === null && st.lockId === null) this.camera.recenter(st.player.yaw); // nobody to aim at: look ahead instead
  }

  // ---- page ----
  toast(t: string, seconds = 5) { this.toastText.set(t); this.toastOn.set(true); this.toastT = seconds; }
  /** The game left the front of the screen, or came back: a hidden tab, or another app over ours. */
  visible(on: boolean) {
    if (!on) { this.fuse.rest(); this.open('pause'); this.save(false); } else { this.last = performance.now(); if (this.scene === 'play') { this.stay(true); this.stopped ||= this.journey.overtaken; } else if (this.up && this.menus.all.length === 1) this.freshTitle(); }
    this.audio.pause(!on);
  }
  /** Keeps the screen on while playing with thumbs or a gamepad, which the system doesn't count as activity. */
  private stay(on: boolean) {
    if (!on) { this.wake?.release().catch(() => {}); this.wake = null; return; }
    if (window.top !== window.self) return; // never allowed inside another page
    try { (navigator as any).wakeLock?.request('screen').then((l: any) => { if (this.scene === 'play') this.wake = l; else l.release(); }).catch(() => {}); } catch { /* not allowed here */ }
  }
}

/** Offline play. Nothing depends on it. */
function offline() {
  try {
    if (!wantsWorker(location, window.top !== window.self, !!window.desktop) || !('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {}); });
  } catch { /* storage or workers blocked */ }
}

export function startApp(parts: Parts) {
  const app = new App(parts);
  (window as any).__game = { get game() { return app.game; }, get renderer() { return app.renderer; }, input: app.input, app };
  window.systemBack = () => app.systemBack();
  window.systemActive = on => app.visible(on);
  offline();
  // Two frames, so the loading line is on screen before the heavy work starts.
  requestAnimationFrame(() => requestAnimationFrame(() => app.start()));
  return app;
}
