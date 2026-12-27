import { describe, expect, it } from 'vitest';
import { Pace } from '../src/ui/pace';

/** Plays `seconds` on a device that needs `cost(scale)` seconds per frame. Returns the scales it went through. */
function play(pace: Pace, seconds: number, cost: (scale: number) => number): number[] {
  const seen = [pace.scale];
  for (let t = 0; t < seconds;) { const dt = cost(pace.scale); t += dt; if (pace.frame(dt)) seen.push(pace.scale); }
  return seen;
}
/** A screen that shows a new image 60 times a second: a frame lasts a whole number of refreshes. */
const screen = (work: number) => Math.ceil(work * 60 - 1e-6) / 60;

describe('drawing resolution follows the device', () => {
  it('a fast device always draws everything', () => {
    const p = new Pace();
    expect(play(p, 120, () => 1 / 60)).toEqual([1]);
    expect(p.stuck).toBe(false);
  });
  it('a slow device settles where it is fluid, within ten seconds, and stays there', () => {
    const p = new Pace(), cost = (k: number) => screen(.004 + .026 * k * k);
    play(p, 10, cost);
    expect(cost(p.scale)).toBeCloseTo(1 / 60);
    expect(p.scale).toBeGreaterThan(.5);
    expect(play(p, 600, cost).length).toBeLessThan(12); // it tries again now and then, ever more rarely
    expect(p.stuck).toBe(false);
  });
  it('gives the image back when the slowness was in the computing', () => {
    const p = new Pace();
    for (let t = 0; t < 12; t += 1 / 30) p.frame(1 / 30, .028);
    expect([p.scale, p.stuck, p.capped]).toEqual([1, true, false]);
  });
  it('leaves everything as it was when the screen itself is limited to 30 images', () => {
    const p = new Pace();
    for (let t = 0; t < 60; t += 1 / 30) p.frame(1 / 30, .008);
    expect([p.scale, p.stuck, p.capped]).toEqual([1, false, true]);
  });
  it('keeps the lower resolution when it helps but is not enough', () => {
    const p = new Pace();
    play(p, 20, k => .02 + .05 * k * k);
    expect(p.scale).toBe(.5);
    expect(p.stuck).toBe(true);
  });
  it('recovers when the device cools down', () => {
    const p = new Pace();
    play(p, 10, k => screen(.004 + .03 * k * k));
    expect(p.scale).toBeLessThan(1);
    play(p, 120, () => 1 / 60);
    expect(p.scale).toBe(1);
  });
  it('ignores hitches and time spent away', () => {
    const p = new Pace();
    for (let i = 0; i < 4000; i++) p.frame(i % 40 === 0 ? .12 : i % 500 === 0 ? 5 : 1 / 60);
    expect(p.scale).toBe(1);
  });
  it('goes straight to the lightest image on a device that crawls', () => {
    const p = new Pace();
    for (let i = 0; i < 5; i++) p.frame(1.2, .1);
    expect([p.scale, p.stuck, p.crawling]).toEqual([.5, true, true]);
  });
  it('starts over with a new quality level', () => {
    const p = new Pace();
    play(p, 20, k => .02 + .05 * k * k);
    p.reset();
    expect([p.scale, p.stuck]).toEqual([1, false]);
  });
});
