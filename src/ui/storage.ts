/** localStorage that can't fail: sandboxed frames, private windows and full disks fall back to memory. */
export interface Store { readonly persistent: boolean; get(key: string): string | null; set(key: string, value: string): boolean; remove(key: string): void }

const PREFIX = 'ultimo-dobre:';
export function openStore(open: () => Storage = () => window.localStorage): Store {
  const memory = new Map<string, string>();
  let disk: Storage | null = null, room = false;
  try {
    const s = open(), probe = PREFIX + 'teste';
    s.getItem(probe); disk = s;
    s.setItem(probe, '1'); s.removeItem(probe); room = true;
  } catch { /* blocked: memory only. Full: what is there can still be read, and there may be room later */ }
  return {
    get persistent() { return room; },
    get(key) {
      if (memory.has(key)) return memory.get(key)!;
      try { return disk?.getItem(PREFIX + key) ?? null; } catch { return null; }
    },
    set(key, value) {
      try { if (disk) { disk.setItem(PREFIX + key, value); memory.delete(key); return room = true; } } catch { /* full or revoked */ }
      memory.set(key, value);
      return false;
    },
    remove(key) {
      memory.delete(key);
      try { disk?.removeItem(PREFIX + key); } catch { /* nothing left to do */ }
    },
  };
}

/** Asks the browser not to throw the journey away when the disk fills up. Firefox would stop the player with a question about it. */
export function keepForGood(nav: Pick<Navigator, 'userAgent' | 'storage'> = navigator) {
  try { if (!/firefox/i.test(nav.userAgent)) nav.storage?.persist?.().catch(() => {}); } catch { /* not offered here */ }
}
