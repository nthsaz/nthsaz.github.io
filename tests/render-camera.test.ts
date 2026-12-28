import { describe, expect, test } from 'vitest';
import { Vector3 } from 'three';
import type { CameraRig } from '../src/render/api';
import type { ActorView } from '../src/render/actors/view';
import { FollowCamera } from '../src/render/camera';
import type { GameState } from '../src/shared/types';
import { FLOORS } from '../src/shared/world';

const H = Math.PI / 2, floor = (id: string) => FLOORS.find(f => f.id === id)!;
/** Stands somewhere with the camera behind, for long enough to settle. `foe`: metres ahead and height of a locked foe. */
function stand(x: number, y: number, z: number, yaw: number, foe?: [number, number], aspect = 16 / 9, closedGates: string[] = []) {
  const cam = new FollowCamera(); cam.resize(aspect);
  const at = (d: number, up = 0) => new Vector3(x - Math.sin(yaw) * d, y + up, z - Math.cos(yaw) * d);
  const st = { mode: 'playing', closedGates, player: { action: { kind: 'idle' } } } as unknown as GameState, rig: CameraRig = { yaw, pitch: .24, distance: 5 } as CameraRig;
  const me = { pos: at(0), speed: 0 } as unknown as ActorView, other = foe ? { pos: at(foe[0]), height: foe[1] } as unknown as ActorView : null;
  for (let i = 0; i < 240; i++) cam.update(st, rig, me, other, 1 / 60);
  const seen = (d: number, up: number) => at(d, up).project(cam.cam);
  return { cam, seen, away: Math.hypot(cam.cam.position.x - x, cam.cam.position.z - z) };
}
const ARENAS = [['arena1', 3.6], ['arena2', 3.1]] as const;

describe('the camera with the back to a wall', () => {
  test('keeps its distance, and has the wall behind make way as far as the lens', () => {
    for (const [id] of ARENAS) {
      const f = floor(id), off = 8, spots = [[off, f.z1 - .45, 0], [off, f.z0 + .45, Math.PI], [f.x0 + .45, (f.z0 + f.z1) / 2, -H], [f.x1 - .45, (f.z0 + f.z1) / 2, H]] as const;
      for (const [x, z, yaw] of spots) {
        const { cam, away } = stand(x, f.y0, z, yaw), c = cam.cam.position, s = cam.slab, on = cam.slabOn, why = `${id} ${x} ${z}`;
        expect(away, why).toBeGreaterThan(2.8); expect(cam.veil, why).toBe(0);
        if (yaw === 0 || yaw === Math.PI) { expect(on.y, why).toBe(1); expect([s.z, s.w].some(v => Math.abs(v - c.z) < 1e-6), why).toBe(true); expect(s.w - s.z, why).toBeGreaterThan(2); }
        else { expect(on.x, why).toBe(1); expect([s.x, s.y].some(v => Math.abs(v - c.x) < 1e-6), why).toBe(true); expect(s.y - s.x, why).toBeGreaterThan(2); }
      }
    }
  });
  test('shows the whole foe that is winding up, and the feet of the wanderer', () => {
    for (const [id, tall] of ARENAS) for (const aspect of [16 / 9, 844 / 390, 390 / 844]) {
      const f = floor(id), { seen } = stand(8, f.y0, f.z1 - .45, 0, [3, tall], aspect), head = seen(3, tall), feet = seen(0, .1);
      expect(head.y, `${id} ${aspect}`).toBeLessThan(.97); expect(Math.abs(head.x), `${id} ${aspect}`).toBeLessThan(.6); expect(feet.y, `${id} ${aspect}`).toBeGreaterThan(-1);
    }
  });
  test('leaves everything standing where there is room', () => {
    const f = floor('arena1'), { cam, away } = stand(0, f.y0, (f.z0 + f.z1) / 2, 0);
    expect(away).toBeGreaterThan(4.5); expect(cam.slabOn.x + cam.slabOn.y).toBe(0);
  });
  test('gives the wall back when the wanderer walks away from it', () => {
    const f = floor('arena1'), cam = new FollowCamera(), me = { pos: new Vector3(8, f.y0, f.z1 - .45), speed: 4 } as unknown as ActorView; cam.resize(16 / 9);
    const st = { mode: 'playing', closedGates: [], player: { action: { kind: 'move' } } } as unknown as GameState, rig = { yaw: 0, pitch: .24, distance: 5 } as CameraRig;
    for (let i = 0; i < 60; i++) cam.update(st, rig, me, null, 1 / 60);
    expect(cam.slabOn.y).toBe(1);
    for (let i = 0; i < 120; i++) { me.pos.z -= 4 / 60; cam.update(st, rig, me, null, 1 / 60); }
    for (let i = 0; i < 60; i++) cam.update(st, rig, me, null, 1 / 60);
    expect(cam.slabOn.y).toBe(0);
  });
});
