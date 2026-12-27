import { describe, expect, test } from 'vitest';
import { TICK } from '../src/shared/types';
import { FixedLoop } from '../src/ui/loop';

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
