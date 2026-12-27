import { describe, expect, test } from 'vitest';
import type { GameState } from '../src/shared/types';
import { TICK } from '../src/shared/types';
import { createGame } from '../src/sim';
import { pointsToEcho } from '../src/ui/hud';
import { FixedLoop } from '../src/ui/loop';
import { backStep, deviceOf, inPhoneApp, wantsWorker } from '../src/ui/native';
import { firstQuality, readSettings, secondChance } from '../src/ui/settings';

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
