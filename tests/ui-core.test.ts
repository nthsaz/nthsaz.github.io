import { beforeEach, describe, expect, test } from 'vitest';
import type { GameState } from '../src/shared/types';
import { TICK } from '../src/shared/types';
import { createGame } from '../src/sim';
import { count } from '../src/ui/dom';
import { pointsToEcho } from '../src/ui/hud';
import { Journey } from '../src/ui/journey';
import { Beat, FixedLoop } from '../src/ui/loop';
import { backStep, deviceOf, inPhoneApp, wantsWorker } from '../src/ui/native';
import { firstQuality, readSettings, secondChance } from '../src/ui/settings';
import { Fuse, afterFall, lighter } from '../src/ui/fuse';
import { keepForGood, openStore } from '../src/ui/storage';

describe('laço de 60 Hz', () => {
  test('mesmo tempo, mesmos passos, seja qual for a tela', () => {
    for (const hz of [24, 30, 50, 60, 75, 120, 144, 240]) {
      const l = new FixedLoop(); let n = 0;
      for (let i = 0; i < hz * 10; i++) n += l.advance(1 / hz);
      expect(Math.abs(n - 600), `${hz} Hz`).toBeLessThanOrEqual(1);
    }
  });
  test('alfa fica entre 0 e 1 e avança entre passos', () => {
    const l = new FixedLoop();
    expect(l.advance(TICK / 4)).toBe(0); expect(l.alpha).toBeCloseTo(.25);
    expect(l.advance(TICK / 2)).toBe(0); expect(l.alpha).toBeCloseTo(.75);
    expect(l.advance(TICK / 2)).toBe(1); expect(l.alpha).toBeCloseTo(.25);
  });
  test('depois de uma travada roda no máximo o limite e esquece o resto', () => {
    const l = new FixedLoop(5);
    expect(l.advance(3)).toBe(5); expect(l.advance(TICK)).toBe(1); expect(l.advance(0)).toBe(0);
  });
  test('parada de impacto segura os passos e depois retoma, sem somar', () => {
    const l = new FixedLoop(); l.freeze(.08); l.freeze(.05);
    let frames = 0; while (l.advance(TICK) === 0) frames++;
    expect(frames).toBeGreaterThanOrEqual(4); expect(frames).toBeLessThanOrEqual(5); expect(l.freezing).toBe(false);
  });
});

describe('imagens por segundo', () => {
  /** Times (ms) at which a screen of `hz` gets a new image over `s` seconds, after one second to notice what screen it is. */
  const drawn = (hz: number, calm = true, s = 3, beat = new Beat(), from = 0) => {
    const at: number[] = []; for (let i = 0; i <= hz * (s + 1); i++) { const t = from + 5000 + i * 1000 / hz; if (beat.due(t, calm) && i > hz) at.push(t); }
    return { rate: at.length / s, gaps: at.slice(1).map((t, i) => t - at[i]!) };
  };
  test('a tela de 120 Hz do celular mostra 60, sempre no mesmo passo', () => {
    const { rate, gaps } = drawn(120); expect(rate).toBeCloseTo(60, 0); for (const g of gaps) expect(g).toBeCloseTo(1000 / 60, 3);
  });
  test('telas de 60 e de 90 Hz não perdem nenhuma', () => { expect(drawn(60).rate).toBeCloseTo(60, 0); expect(drawn(90).rate).toBeCloseTo(90, 0); });
  test('144 e 240 Hz ficam perto de 60', () => { expect(drawn(144).rate).toBeCloseTo(72, 0); expect(drawn(240).rate).toBeCloseTo(60, 0); });
  test('quem pede o máximo da tela recebe tudo', () => { expect(drawn(120, false).rate).toBeCloseTo(120, 0); });
  test('a tela que baixa para 60 Hz no meio do jogo continua com 60', () => { const b = new Beat(); drawn(120, true, 2, b); expect(drawn(60, true, 2, b, 5000).rate).toBeCloseTo(60, 0); });
  test('um aparelho lento desenha sempre que pode', () => { expect(drawn(38).rate).toBeCloseTo(38, 0); });
});

describe('caminho até o eco', () => {
  const state = (o: Partial<GameState>): GameState => ({ ...createGame(undefined, 1).state, ...o });
  const at = (x: number, z: number) => ({ x, z, y: 0, souls: 100 }) as unknown as GameState['echoMark'];
  const coveiro = { id: 9, kind: 'coveiro', name: 'Coveiro' } as GameState['boss'];
  test('aponta para a marca distante e se cala quando não há marca, perto dela ou fora do jogo', () => {
    expect(pointsToEcho(state({ echoMark: at(0, -30) }))).toBe(true);
    expect(pointsToEcho(state({ echoMark: null }))).toBe(false);
    expect(pointsToEcho(state({ echoMark: at(0, 8) }))).toBe(false); // the hero starts at z = 9
    expect(pointsToEcho(state({ echoMark: at(0, -30), mode: 'dead' }))).toBe(false);
  });
  test('na luta contra um chefe, só quando a marca está na arena dele', () => {
    expect(pointsToEcho(state({ echoMark: at(0, -110), boss: coveiro }))).toBe(true);
    expect(pointsToEcho(state({ echoMark: at(0, -60), boss: coveiro }))).toBe(false); // outside, before the fog
    expect(pointsToEcho(state({ echoMark: at(0, -230), boss: coveiro }))).toBe(false); // another boss's arena
    expect(pointsToEcho(state({ echoMark: at(0, -230), boss: { ...coveiro!, kind: 'abadessa' } }))).toBe(true);
  });
});

describe('qualidade', () => {
  test('é automática até a pessoa escolher, e a escolha fica', () => {
    expect(readSettings(null).autoQuality).toBe(true);
    expect(readSettings({ autoQuality: false, quality: 'alta' })).toMatchObject({ autoQuality: false, quality: 'alta' });
    expect(readSettings({ autoQuality: 'sim', quality: 'ultra' })).toMatchObject({ autoQuality: true, quality: 'alta' });
    expect([readSettings(null).output, readSettings({ output: 'pequeno' }).output, readSettings({ output: 'radio' }).output]).toEqual(['cheio', 'pequeno', 'cheio']);
  });
  test('celulares e máquinas modestas começam com a imagem mais leve', () => {
    expect(firstQuality(false)).toBe('alta'); expect(firstQuality(false, 8)).toBe('alta'); expect(firstQuality(false, 4)).toBe('media');
    expect(firstQuality(true)).toBe('media'); expect(firstQuality(true, 8)).toBe('media'); expect(firstQuality(true, 4)).toBe('baixa'); expect(firstQuality(true, 2)).toBe('baixa');
  });
  test('a qualidade automática que caiu tenta subir de novo dias depois, cada vez mais tarde', () => {
    const DAY = 864e5, now = 1000 * DAY, low = (days: number, more = {}) => ({ ...readSettings(null), quality: 'baixa' as const, judged: now - days * DAY, ...more });
    expect(secondChance(low(1), now, 'alta')).toBeNull();
    expect(secondChance(low(3), now, 'alta')).toEqual({ quality: 'media', judged: now, raised: 1 });
    expect(secondChance(low(3, { raised: 1 }), now, 'alta')).toBeNull(); expect(secondChance(low(5, { raised: 1 }), now, 'media')).toMatchObject({ quality: 'media', raised: 2 });
    expect(secondChance(low(90), now, 'baixa')).toBeNull(); // never above what the device started with
    expect(secondChance(low(90, { autoQuality: false }), now, 'alta')).toBeNull(); // chosen by hand
    expect(secondChance(low(90, { judged: 0 }), now, 'alta')).toBeNull();
  });
});

describe('aplicativos', () => {
  test('cada aparelho vê primeiro o seu', () => {
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140')).toBe('windows');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 15; Pixel 8) Chrome/140 Mobile')).toBe('android');
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari')).toBe('apple');
    expect(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari')).toBe('apple');
    expect(deviceOf('Mozilla/5.0 (X11; Linux x86_64) Firefox/143')).toBe('linux');
  });
  const now = { broken: false, listening: false, title: false, depth: 0 };
  test('botão voltar do celular: fecha o que está aberto, pausa o jogo e só sai da tela inicial', () => {
    expect(backStep(now)).toBe('pause');
    expect(backStep({ ...now, depth: 1 })).toBe('close');
    expect(backStep({ ...now, depth: 3, listening: true })).toBe('cancel'); // choosing a new key: give up on that first
    expect(backStep({ ...now, title: true, depth: 2 })).toBe('close');
    expect(backStep({ ...now, title: true, depth: 1 })).toBe('leave');
    expect(backStep({ ...now, title: true, depth: 0 })).toBe('leave'); // still loading
    expect(backStep({ ...now, broken: true, depth: 1 })).toBe('leave');
  });
  test('o modo offline é só do site', () => {
    const site = { protocol: 'https:', hostname: 'exemplo.github.io' }, phone = { protocol: 'https:', hostname: 'localhost' };
    expect(wantsWorker(site, false, false)).toBe(true);
    expect(wantsWorker(site, true, false)).toBe(false); expect(wantsWorker(site, false, true)).toBe(false);
    expect(wantsWorker(phone, false, false)).toBe(false); expect(inPhoneApp(phone)).toBe(true); expect(inPhoneApp(site)).toBe(false);
    expect(wantsWorker({ protocol: 'http:', hostname: 'localhost' }, false, false)).toBe(false); expect(wantsWorker({ protocol: 'file:', hostname: '' }, false, false)).toBe(false);
  });
});

describe('jornada em duas abas', () => {
  const disk = new Map<string, string>(), tab = () => new Journey(openStore(() => ({ getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } }) as unknown as Storage));
  const stored = () => disk.get('ultimo-dobre:jornada');
  beforeEach(() => disk.clear());
  test('a aba esquecida não apaga o que foi feito na outra', () => {
    const a = tab(); expect(a.read()).toBeNull(); expect(a.write('100 almas')).toBe('saved'); expect(a.write('120 almas')).toBe('saved');
    const b = tab(); expect(b.read()).toBe('120 almas'); expect(b.write('9999 almas')).toBe('saved');
    expect(a.overtaken).toBe(true); expect(a.write('121 almas')).toBe('overtaken'); expect(stored()).toBe('9999 almas');
  });
  test('quem lê de novo assume a jornada, e a outra para', () => {
    const a = tab(), b = tab(); a.read(); a.write('1'); b.read(); b.write('2');
    expect(a.read()).toBe('2'); expect(a.write('3')).toBe('saved'); expect(b.write('2 e pouco')).toBe('overtaken'); expect(stored()).toBe('3');
  });
  test('a mesma jornada lida pelas duas ainda não é conflito, e uma jornada apagada pode ser escrita outra vez', () => {
    const a = tab(), b = tab(); a.read(); a.write('1'); b.read(); expect(a.overtaken).toBe(false); expect(b.overtaken).toBe(false);
    disk.clear(); expect(a.overtaken).toBe(false); expect(a.write('1')).toBe('saved');
  });
  test('sem onde salvar, a aba segue com a própria jornada', () => {
    const a = new Journey(openStore(() => { throw new Error('SecurityError'); }));
    expect(a.write('1')).toBe('refused'); expect(a.write('2')).toBe('refused'); expect(a.read()).toBe('2');
  });
});

test('número e palavra concordam', () => {
  expect([count(0, 'alma', 'almas'), count(1, 'alma', 'almas'), count(1200, 'alma', 'almas')]).toEqual(['0 almas', '1 alma', '1.200 almas']);
});

test('pede ao navegador para guardar a jornada, menos onde isso vira pergunta', () => {
  let asked = 0; const nav = (userAgent: string, persist?: () => Promise<boolean>) => ({ userAgent, storage: persist ? { persist } : undefined }) as unknown as Navigator;
  keepForGood(nav('Chrome/150', () => { asked++; return Promise.reject(new Error('no')); })); expect(asked).toBe(1);
  keepForGood(nav('Firefox/150', () => { asked++; return Promise.resolve(true); })); expect(asked).toBe(1);
  keepForGood(nav('Safari/600')); keepForGood(nav('x', () => { throw new Error('SecurityError'); }));
});

describe('a page the system closed', () => {
  const disk = new Map<string, string>(), visit = (locks?: LockManager) => new Fuse(openStore(() => ({ getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); }, removeItem: (k: string) => { disk.delete(k); } }) as unknown as Storage), locks);
  test('is noticed the next time, once', () => {
    disk.clear(); const a = visit(); expect(a.blown).toBe(0); a.arm(); a.burn(20); // and here the page dies
    expect(visit().blown).toBe(1); expect(visit().blown).toBe(0);
  });
  test('is not mistaken for somebody leaving, nor for one closed after the picture had proved itself', () => {
    disk.clear(); const a = visit(); a.arm(); a.rest(); expect(visit().blown).toBe(0);
    const b = visit(); b.arm(); b.burn(59); expect(disk.size).toBe(1); b.burn(2); expect(disk.size).toBe(0); expect(visit().blown).toBe(0);
  });
  test('is counted while it goes on, and forgotten once the picture has proved itself', () => {
    disk.clear(); for (let i = 0; i < 3; i++) { const a = visit(); expect(a.blown).toBe(i); a.arm(); }
    const b = visit(); expect(b.blown).toBe(3); b.arm(); b.burn(61); b.arm(); expect(visit().blown).toBe(1);
  });
  test('is not mistaken for another page of the game that is open and well', async () => {
    const held: { name: string }[] = [], locks = { query: async () => ({ held: [...held] }), request: (name: string) => { held.push({ name }); return new Promise(() => {}); } } as unknown as LockManager;
    disk.clear(); const a = visit(locks); expect(await a.company()).toBe(false); a.arm(); a.arm(); expect(held.length).toBe(1);
    const b = visit(locks); expect(b.blown).toBe(1); expect(await b.company()).toBe(true); b.arm(); // the first page is alive: nothing fell
    held.length = 0; expect(visit(locks).blown).toBe(1); // both died: only the last visit counts
    const c = visit(); expect(await c.company()).toBe(false); // a browser that cannot tell
    const d = visit({ query: async () => { throw new Error('SecurityError'); }, request: () => { throw new Error('SecurityError'); } } as unknown as LockManager); expect(await d.company()).toBe(false); d.arm();
  });
  test('comes back one level lighter, unless the player chose the level or there is none', () => {
    const s = readSettings(null), at = (quality: 'baixa' | 'media' | 'alta', autoQuality = true) => ({ ...s, quality, autoQuality });
    expect(lighter(at('alta'), 5)).toEqual({ quality: 'media', judged: 5 }); expect(lighter(at('media'), 5)).toEqual({ quality: 'baixa', judged: 5 });
    expect(lighter(at('alta'), 5, 'baixa')).toEqual({ quality: 'baixa', judged: 5 }); expect(lighter(at('baixa'), 5)).toBe(null); expect(lighter(at('alta', false), 5)).toBe(null);
  });
  test('gives up the level the player chose when nothing else opens the game', () => {
    const s = readSettings(null), at = (quality: 'baixa' | 'media' | 'alta', autoQuality = false) => ({ ...s, quality, autoQuality });
    expect(afterFall(at('alta'), 0, 5)).toBe(null); expect(afterFall(at('alta'), 1, 5)).toBe(null); expect(afterFall(at('alta', true), 1, 5)).toEqual({ quality: 'media', judged: 5 });
    expect(afterFall(at('alta'), 2, 5)).toEqual({ quality: 'media', judged: 5, autoQuality: true }); expect(afterFall(at('baixa'), 9, 5)).toBe(null);
  });
});
