/** localStorage that can't fail: sandboxed frames, private windows and full disks fall back to memory. */
export interface Store { readonly persistent: boolean; get(key: string): string | null; set(key: string, value: string): boolean; remove(key: string): void }

const PREFIX = 'ultimo-dobre:';
export function openStore(open: () => Storage = () => window.localStorage): Store {
  const memory = new Map<string, string>();
  let disk: Storage | null = null;
  try {
    const s = open(), probe = PREFIX + 'teste';
    s.setItem(probe, '1'); s.removeItem(probe);
    disk = s;
  } catch { /* blocked: memory only */ }
  return {
    get persistent() { return disk !== null; },
    get(key) {
      if (memory.has(key)) return memory.get(key)!;
      try { return disk?.getItem(PREFIX + key) ?? null; } catch { return null; }
    },
    set(key, value) {
      try { if (disk) { disk.setItem(PREFIX + key, value); memory.delete(key); return true; } } catch { /* full or revoked */ }
      memory.set(key, value);
      return false;
    },
    remove(key) {
      memory.delete(key);
      try { disk?.removeItem(PREFIX + key); } catch { /* nothing left to do */ }
    },
  };
}
