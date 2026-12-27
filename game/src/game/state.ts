import { BALANCE, CosmeticSlot, CrystalUp, DecorId, ItemId, Role } from '../config';

export type Quality = 'auto' | 'low' | 'medium' | 'high';
export type ResolvedQuality = Exclude<Quality, 'auto'>;

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  musicOn: boolean;
  sfxOn: boolean;
  quality: Quality;
  autoQuality: ResolvedQuality;
  fps: 30 | 60;
  shadows: boolean;
  particles: 'low' | 'medium' | 'high';
  resolution: number;
  joystick: 'floating' | 'fixed';
  leftHanded: boolean;
  vibration: boolean;
  lang: string | null;
  reduceMotion: boolean;
  largeText: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  master: 80, music: 50, sfx: 80, musicOn: true, sfxOn: true,
  quality: 'auto', autoQuality: 'high', fps: 60, shadows: true, particles: 'medium', resolution: 1,
  joystick: 'floating', leftHanded: false, vibration: true, lang: null,
  reduceMotion: false, largeText: false,
};

export interface ProducerSave { stock: number; t: number; food?: number; golden?: number }
export interface MachineSave { inp: Partial<Record<ItemId, number>>; out: number; t: number }

/** Everything that persists. Positions of NPCs are not saved: helpers respawn at their posts. */
export interface SaveState {
  v: number;
  money: number;
  totalEarned: number;
  /** Best score reported to the platform: lifetime earnings, kept even after a progress reset. */
  bestScore: number;
  unlocked: string[];
  zoneIndex: number;
  upgrades: Record<string, number>;
  helpers: Role[];
  producers: Record<string, ProducerSave>;
  machines: Record<string, MachineSave>;
  stalls: Record<string, ItemId[]>;
  register: number;
  playerStack: ItemId[];
  settings: Settings;
  tutorial: number;
  playTime: number;
  lastSeen: number;
  daily: { streak: number; lastClaimDay: number };
  cooldowns: Record<string, number>;
  active: Record<string, number>;
  firstBonusSeen: boolean;
  analytics: Record<string, number>;
  /** Happy customers in a row; any customer who walks away resets it. */
  combo: number;
  quest: Quest | null;
  questsDone: number;
  /** Money already poured into the current zone; paying can stop and resume. */
  zonePaid: number;
  /** Crystals 💎 from notice-board orders and achievements; survive a move. */
  crystals: number;
  crystalUps: Partial<Record<CrystalUp, number>>;
  /** Shelf items with a refrigerated display. */
  fridges: ItemId[];
  decor: DecorId[];
  /** Moves to a new farm made so far; each raises income for good. */
  prestige: number;
  /** Claimed achievement ids. */
  achievements: string[];
  orders: BoardOrder[];
  /** Rare visitor cards collected; `cardsPaid` once the full set was rewarded. */
  cards: string[];
  cardsPaid: boolean;
  /** Wardrobe: what is worn and what was bought. */
  look: Record<CosmeticSlot, string>;
  owned: string[];
  contest: Contest | null;
  /** Harvest contest cups won. */
  trophies: number;
}

export function bestScore(s: Pick<SaveState, 'bestScore' | 'totalEarned'>): number {
  return Math.max(s.bestScore || 0, Math.floor(s.totalEarned || 0));
}

export interface Contest { item: ItemId; goal: number; progress: number; time: number }

export interface BoardOrder { item: ItemId; qty: number; got: number; time: number; max: number; crystals: number; coins: number }

export type QuestKind = 'sell' | 'harvest' | 'combo' | 'upgrade' | 'fast';
export interface Quest { kind: QuestKind; item?: ItemId; goal: number; progress: number; reward: number }

export function newState(now = Date.now()): SaveState {
  const producers: Record<string, ProducerSave> = {};
  // The first plot starts ripe so the very first move rewards the player.
  producers.plot_tomato = { stock: BALANCE.producers.plot_tomato.cap, t: 0 };
  return {
    v: BALANCE.save.schemaVersion,
    money: BALANCE.startMoney,
    totalEarned: 0,
    bestScore: 0,
    unlocked: [...BALANCE.startUnlocked],
    zoneIndex: 0,
    upgrades: {},
    helpers: [],
    producers,
    machines: {},
    stalls: {},
    register: 0,
    playerStack: [],
    settings: { ...DEFAULT_SETTINGS },
    tutorial: 0,
    playTime: 0,
    lastSeen: now,
    daily: { streak: 0, lastClaimDay: -1 },
    cooldowns: {},
    active: {},
    firstBonusSeen: false,
    analytics: {},
    combo: 0,
    quest: null,
    questsDone: 0,
    zonePaid: 0,
    crystals: 0,
    crystalUps: {},
    fridges: [],
    decor: [],
    prestige: 0,
    achievements: [],
    orders: [],
    cards: [],
    cardsPaid: false,
    look: { hat: 'cap', outfit: 'blue', dog: 'brown' },
    owned: [],
    contest: null,
    trophies: 0,
  };
}

/** Schema migrations: each step upgrades a save by one version. */
const MIGRATIONS: Record<number, (s: any) => any> = { // eslint-disable-line @typescript-eslint/no-explicit-any
  // v1 stored helpers as {role} objects and had no daily streak.
  1: (s) => ({
    ...s,
    v: 2,
    helpers: Array.isArray(s.helpers) ? s.helpers.map((h: { role?: Role } | Role) => (typeof h === 'string' ? h : h.role)).filter(Boolean) : [],
    daily: s.daily ?? { streak: 0, lastClaimDay: -1 },
  }),
  // v3 reordered the zone list (every stall and helper became its own purchase): recompute the position.
  2: (s) => ({ ...s, v: 3, zoneIndex: zoneIndexFor(s), tutorial: Math.max(4, s.tutorial ?? 0) }),
  // v4 made the first tomato plot a purchase too.
  3: (s) => ({ ...s, v: 4, zoneIndex: zoneIndexFor(s) }),
  // v5 split each category stall into small single-product shelves.
  4: (s) => {
    const old: string[] = Array.isArray(s.unlocked) ? s.unlocked : [];
    const cats: Record<string, ItemId[]> = { stall_veg: ['tomato', 'corn', 'truffle'], stall_dairy: ['egg', 'milk', 'cheese'], stall_food: ['juice', 'pie'] };
    const source = (i: ItemId) => [...Object.entries(BALANCE.producers).filter(([, p]) => p.product === i), ...Object.entries(BALANCE.machines).filter(([, m]) => m.output === i)].map(([id]) => id);
    const unlocked = old.filter((u) => !(u in cats));
    const stalls: Record<string, ItemId[]> = {};
    for (const [st, items] of Object.entries(cats)) {
      if (!old.includes(st)) continue;
      // Shelves come with the goods already in production; the rest stay purchases.
      for (const i of items) if (i === 'tomato' || source(i).some((id) => old.includes(id))) unlocked.push(`shelf_${i}`);
      const goods: ItemId[] = Array.isArray(s.stalls?.[st]) ? s.stalls[st] : [];
      for (const i of goods) (stalls[`shelf_${i}`] ??= []).push(i);
    }
    const next = { ...s, v: 5, unlocked, stalls };
    return { ...next, zoneIndex: zoneIndexFor(next) };
  },
  // v6 added new zones (the dog, the notice board, new chains) in the middle of the list.
  5: (s) => ({ ...s, v: 6, zoneIndex: zoneIndexFor(s) }),
  // v7: new garden zones were slotted into the middle of the ladder.
  6: (s) => ({ ...s, v: 7, zoneIndex: zoneIndexFor(s) }),
  // v8: the greenhouse joined the middle of the ladder, the grill the end.
  7: (s) => ({ ...s, v: 8, zoneIndex: zoneIndexFor(s) }),
};

/** Position in the zone list: the first zone whose buildings or helper the save does not have yet. */
function zoneIndexFor(s: { unlocked?: unknown; helpers?: unknown }): number {
  const unlocked: string[] = Array.isArray(s.unlocked) ? s.unlocked : [];
  const helpers: string[] = Array.isArray(s.helpers) ? s.helpers : [];
  const idx = BALANCE.zones.findIndex((z) => (z.unlocks.length ? !z.unlocks.every((u) => unlocked.includes(u)) : !!z.hire && !helpers.includes(z.hire)));
  return idx < 0 ? BALANCE.zones.length : idx;
}

export function migrate(raw: unknown): SaveState | null {
  if (!raw || typeof raw !== 'object') return null;
  let s = raw as { v?: number } & Record<string, unknown>;
  let v = typeof s.v === 'number' ? s.v : 1;
  while (v < BALANCE.save.schemaVersion) {
    const step = MIGRATIONS[v];
    if (!step) return null;
    s = step(s);
    v = s.v as number;
  }
  const base = newState();
  const merged = { ...base, ...s } as SaveState;
  merged.settings = { ...DEFAULT_SETTINGS, ...(s.settings as Partial<Settings> | undefined) };
  if (typeof merged.money !== 'number' || !isFinite(merged.money)) return null;
  return merged;
}

/** Two copies (current and previous) guard against a corrupted write. */
export function serialize(state: SaveState, prev: string | null): string {
  const cur = JSON.stringify(state);
  return JSON.stringify({ cur, prev: prev ?? cur });
}

export function deserialize(blob: string): SaveState | null {
  if (!blob) return null;
  try {
    const outer = JSON.parse(blob);
    if (outer && typeof outer.cur === 'string') {
      for (const key of ['cur', 'prev']) {
        try {
          const st = migrate(JSON.parse(outer[key]));
          if (st) return st;
        } catch { /* try the other slot */ }
      }
      return null;
    }
    return migrate(outer);
  } catch {
    return null;
  }
}

export function dayIndex(ms: number): number {
  const d = new Date(ms);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

/** "Move to a new farm": a fresh start that keeps crystals, achievements, stats and settings, with one more move counted. */
export function prestigeState(s: SaveState, now = Date.now()): SaveState {
  const fresh = newState(now);
  return {
    ...fresh,
    settings: { ...s.settings },
    tutorial: Math.max(4, s.tutorial),
    playTime: s.playTime,
    totalEarned: s.totalEarned,
    bestScore: bestScore(s),
    daily: { ...s.daily },
    cooldowns: { ...s.cooldowns },
    firstBonusSeen: s.firstBonusSeen,
    analytics: { ...s.analytics, prestige: (s.analytics.prestige ?? 0) + 1 },
    questsDone: s.questsDone,
    crystals: s.crystals + BALANCE.prestige.crystals,
    crystalUps: { ...s.crystalUps },
    achievements: [...s.achievements],
    prestige: s.prestige + 1,
    cards: [...s.cards],
    cardsPaid: s.cardsPaid,
    look: { ...s.look },
    owned: [...s.owned],
    trophies: s.trophies,
  };
}
