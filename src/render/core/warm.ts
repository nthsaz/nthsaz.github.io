/** One piece of getting ready. `k`: how long it takes compared with the others. */
export interface Step { k: number; /** starts it */ go(): void; /** whether it can be finished without waiting */ ready?(): boolean; /** the rest of it, once ready */ end?(): void }

/**
 * Takes the steps one at a time and lets the page breathe after each. It always comes to an end: a step that fails is left behind, one that
 * never gets ready is not waited for forever, and as soon as `on` says no the rest is dropped.
 */
export async function walk(steps: Step[], on: () => boolean, rest: (ready: () => boolean) => Promise<void>, done: () => () => boolean, tell?: (done: number, total: number) => void): Promise<void> {
  const all = steps.reduce((n, s) => n + s.k, 0); let sum = 0;
  const attempt = (f?: () => void): void => { try { f?.(); } catch (e) { console.warn('render: a step of getting ready failed', e); } }, say = (): void => attempt(() => tell?.(sum, all));
  say();
  for (const s of steps) {
    if (!on()) return;
    attempt(() => s.go());
    if (s.end) { await rest(s.ready ?? done()); if (!on()) return; attempt(() => s.end!()); }
    await rest(done()); sum += s.k; say();
  }
}

/** The next frame, or a moment later where there are no frames because nobody is looking. */
const beat = (): Promise<void> => new Promise(go => { let t = 0, r = 0; const end = (): void => { clearTimeout(t); cancelAnimationFrame(r); go(); }; t = setTimeout(end, 80) as unknown as number; r = requestAnimationFrame(() => { clearTimeout(t); t = setTimeout(end, 0) as unknown as number; }); });

/** Waits at least a frame, and until `ready` agrees, without holding up the page. */
export const resting = (on: () => boolean, limit = 25000) => async (ready: () => boolean): Promise<void> => { const end = Date.now() + limit; do await beat(); while (on() && Date.now() < end && !ready()); };

/** Tells whether the graphics card has finished everything it was given so far. */
export function fence(gl: WebGL2RenderingContext): () => boolean {
  const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); let over = !f;
  return () => { if (!over && gl.getSyncParameter(f!, gl.SYNC_STATUS) === gl.SIGNALED) { over = true; gl.deleteSync(f); } return over; };
}
