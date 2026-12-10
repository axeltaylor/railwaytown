import { isLayout, starterLayout, type Layout } from './layout';

const key = 'railwaytown.playroom.v1';
const legacyKey = 'tinytrain.playroom.v1';
const historyLimit = 32;
export const townSlots = [1, 2, 3] as const;
export type TownSlot = (typeof townSlots)[number];
type TownStorage = Pick<Storage, 'getItem' | 'setItem'>;

function slotKey(slot: TownSlot) {
  return slot === 1 ? key : key + '.slot' + slot;
}

function readRecord(storage: TownStorage | undefined, slot: TownSlot) {
  try {
    const raw = storage?.getItem(slotKey(slot)) ?? null;
    if (slot === 1 && raw === null)
      return { raw: storage?.getItem(legacyKey) ?? null, legacy: true };
    return { raw, legacy: false };
  } catch {
    return { raw: null, legacy: false };
  }
}

export function readTown(storage: TownStorage | undefined, slot: TownSlot) {
  const record = readRecord(storage, slot);
  let town: { current: Layout; past: Layout[] } | undefined;
  try {
    const saved = JSON.parse(record.raw ?? 'null');
    if (isLayout(saved?.current)) {
      town = {
        current: saved.current,
        past: Array.isArray(saved.past) ? saved.past.slice(-historyLimit).filter(isLayout) : [],
      };
    }
  } catch {
    /* An unreadable slot can be reused. */
  }
  return { ...record, town };
}

export function openPlayroom(
  storage?: TownStorage,
  source: 'saved' | 'new' = 'saved',
  slot: TownSlot = 1,
  christmas = false,
) {
  const record = readTown(storage, slot);
  const saved = source === 'saved' ? record.town : undefined;
  let revision = record.raw;
  let current = saved?.current ?? starterLayout(source === 'new' && christmas);
  let persisted = !!saved;
  const past = saved?.past ?? [];

  // Switch autosave destinations only after the entire snapshot has been written.
  function saveAs(destination: TownSlot, expected: string | null) {
    try {
      if (!storage || readRecord(storage, destination).raw !== expected) return false;
      const snapshot = JSON.stringify({ current, past });
      storage.setItem(slotKey(destination), snapshot);
      slot = destination;
      revision = snapshot;
      persisted = true;
      return true;
    } catch {
      return false;
    }
  }

  function save() {
    return saveAs(slot, revision);
  }

  if (saved && record.legacy) save();

  return {
    get slot() {
      return slot;
    },
    get persisted() {
      return persisted;
    },
    get layout() {
      return current;
    },
    get canUndo() {
      return past.length > 0;
    },
    save,
    saveAs,
    edit(next: Layout) {
      past.push(current);
      if (past.length > historyLimit) past.shift();
      current = next;
      persisted = false;
      return save();
    },
    undo() {
      const previous = past.pop();
      if (!previous) return false;
      current = previous;
      persisted = false;
      return save();
    },
  };
}

export type TownHistory = ReturnType<typeof openPlayroom>;
