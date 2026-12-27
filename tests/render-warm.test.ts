import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Step, fence, resting, walk } from '../src/render/core/warm';

const now = async (ready: () => boolean): Promise<void> => { ready(); };
const calm = (): (() => boolean) => () => true;
const always = (): boolean => true;

describe('getting ready in small steps', () => {
  it('takes the steps in order and reports every one, up to the whole', async () => {
    const log: string[] = [], told: [number, number][] = [];
    const steps: Step[] = [{ k: 3, go: () => { log.push('a'); }, ready: always, end: () => { log.push('a end'); } }, { k: 1, go: () => { log.push('b'); } }, { k: 2, go: () => { log.push('c'); }, end: () => { log.push('c end'); } }];
    await walk(steps, always, now, calm, (d, n) => told.push([d, n]));
    expect(log).toEqual(['a', 'a end', 'b', 'c', 'c end']);
    expect(told).toEqual([[0, 6], [3, 6], [4, 6], [6, 6]]);
  });

  it('pauses after every step, and between the two halves of one', async () => {
    let rests = 0; const seen: number[] = [];
    const steps: Step[] = [{ k: 1, go: () => { seen.push(rests); }, end: () => { seen.push(rests); } }, { k: 1, go: () => { seen.push(rests); } }];
    await walk(steps, always, async () => { rests++; }, calm);
    expect(seen).toEqual([0, 1, 2]); expect(rests).toBe(3);
  });

  it('leaves a failing step behind and goes on', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), log: string[] = [], told: number[] = [];
    const bad = (): void => { throw new Error('no'); };
    await walk([{ k: 1, go: bad, end: () => { log.push('end of the bad one'); } }, { k: 1, go: () => { log.push('good'); }, end: bad }, { k: 1, go: () => { log.push('last'); } }], always, now, calm, d => told.push(d));
    expect(log).toEqual(['end of the bad one', 'good', 'last']); expect(told).toEqual([0, 1, 2, 3]); expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('never rejects because of whoever listens', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(walk([{ k: 1, go: () => {} }], always, now, calm, () => { throw new Error('listener'); })).resolves.toBeUndefined();
    warn.mockRestore();
  });

  it('drops the rest as soon as it is no longer wanted', async () => {
    const log: number[] = []; let on = true;
    const step = (n: number): Step => ({ k: 1, go: () => { log.push(n); if (n === 2) on = false; }, end: () => { log.push(-n); } });
    await walk([1, 2, 3].map(step), () => on, now, calm);
    expect(log).toEqual([1, -1, 2]);
  });

  it('has nothing to say about an empty list but that it is done', async () => {
    const told: [number, number][] = []; await walk([], always, now, calm, (d, n) => told.push([d, n])); expect(told).toEqual([[0, 0]]);
  });
});

describe('waiting without holding up the page', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const frames = (every: number | null): void => { vi.stubGlobal('requestAnimationFrame', (f: () => void) => (every === null ? 0 : setTimeout(f, every))); vi.stubGlobal('cancelAnimationFrame', (n: number) => clearTimeout(n)); };

  it('comes back once it is ready', async () => {
    frames(16); let polls = 0, over = false; void resting(always)(() => ++polls >= 3).then(() => { over = true; });
    await vi.advanceTimersByTimeAsync(200); expect(over).toBe(true); expect(polls).toBe(3);
  });
  it('goes on in a hidden page, where no frame ever comes', async () => {
    frames(null); let over = false; void resting(always)(always).then(() => { over = true; });
    await vi.advanceTimersByTimeAsync(500); expect(over).toBe(true);
  });
  it('gives up after a while on something that never gets ready', async () => {
    frames(16); let over = false; void resting(always, 3000)(() => false).then(() => { over = true; });
    await vi.advanceTimersByTimeAsync(2000); expect(over).toBe(false); await vi.advanceTimersByTimeAsync(2000); expect(over).toBe(true);
  });
  it('stops waiting when it is no longer wanted', async () => {
    frames(16); let on = true, over = false; void resting(() => on)(() => false).then(() => { over = true; });
    await vi.advanceTimersByTimeAsync(300); expect(over).toBe(false); on = false; await vi.advanceTimersByTimeAsync(100); expect(over).toBe(true);
  });
});

describe('asking the graphics card whether it is done', () => {
  const card = (sync: object | null, state: () => number): { gl: WebGL2RenderingContext; deleted: () => number } => { let n = 0; return { gl: { SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3, fenceSync: () => sync, flush: () => {}, getSyncParameter: () => state(), deleteSync: () => { n++; } } as unknown as WebGL2RenderingContext, deleted: () => n }; };
  it('says no until the mark is passed, then yes for good, and leaves nothing behind', () => {
    let s = 0; const { gl, deleted } = card({}, () => s), done = fence(gl);
    expect(done()).toBe(false); s = 3; expect(done()).toBe(true); s = 0; expect(done()).toBe(true); expect(deleted()).toBe(1);
  });
  it('does not wait on a lost context, which gives no mark', () => { expect(fence(card(null, () => 0).gl)()).toBe(true); });
});
