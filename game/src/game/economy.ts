import { BALANCE, Category, ItemId, MachineType, ProducerType, Role } from '../config';
import type { SaveState } from './state';

const U = BALANCE.upgrades;

export type UpgradeBase = keyof typeof U.base;

/** Every upgrade line: key in the save, cost base, and where it lives in the UI. */
export interface UpgradeLine {
  key: string; base: UpgradeBase; kind: 'stack' | 'speed' | 'production' | 'price' | 'flow' | 'offline';
  /** Optional per-line cost scale, cost growth and level cap (defaults: 1, costGrowth, maxLevel). */
  scale?: number; growth?: number; max?: number;
}

export const lines = {
  playerStack: { key: 'player.stack', base: 'playerStack', kind: 'stack' } as UpgradeLine,
  playerSpeed: { key: 'player.speed', base: 'playerSpeed', kind: 'speed' } as UpgradeLine,
  helperSpeed: (r: Role): UpgradeLine => ({ key: `helper.${r}.speed`, base: 'helperSpeed', kind: 'speed' }),
  helperStack: (r: Role): UpgradeLine => ({ key: `helper.${r}.stack`, base: 'helperStack', kind: 'stack' }),
  production: (p: ProducerType): UpgradeLine => ({ key: `prod.${p}`, base: 'production', kind: 'production' }),
  machine: (m: MachineType): UpgradeLine => ({ key: `machine.${m}`, base: 'machineSpeed', kind: 'production' }),
  machineCap: (m: MachineType): UpgradeLine => ({ key: `mcap.${m}`, base: 'machineCap', kind: 'stack' }),
  stallCap: (shelfId: string): UpgradeLine => {
    // Later shelves cost more to extend.
    const zoneCost = BALANCE.zones.find((z) => z.id === shelfId)?.cost ?? 0;
    return { key: `scap.${shelfId}`, base: 'stallCap', kind: 'stack', scale: Math.max(1, Math.round(Math.sqrt(zoneCost / 400) * 10) / 10), growth: BALANCE.stalls.capGrowth, max: BALANCE.stalls.capMaxLevel };
  },
  price: (c: Category): UpgradeLine => ({ key: `price.${c}`, base: 'price', kind: 'price' }),
  flow: { key: 'market.flow', base: 'flow', kind: 'flow' } as UpgradeLine,
  offline: { key: 'offline.limit', base: 'offline', kind: 'offline' } as UpgradeLine,
};

export function level(s: SaveState, key: string): number {
  return s.upgrades[key] ?? 0;
}

/** cost_n = base * 1.15^n */
export function upgradeCost(line: UpgradeLine, lvl: number): number {
  return Math.round(U.base[line.base] * (line.scale ?? 1) * Math.pow(line.growth ?? U.costGrowth, lvl));
}

export function isMaxed(lvl: number, line?: UpgradeLine) { return lvl >= (line?.max ?? U.maxLevel); }

/** Shelf places: base slots plus capStep per capacity level. */
export function stallSlots(s: SaveState, shelfId: string) { return BALANCE.stalls.slots + BALANCE.stalls.capStep * level(s, `scap.${shelfId}`); }

export function playerStackCap(s: SaveState) { return BALANCE.player.stack + U.stackStep * level(s, 'player.stack'); }
export function playerSpeed(s: SaveState) { return BALANCE.player.speed * (1 + U.speedStep * level(s, 'player.speed')); }
export function helperStackCap(s: SaveState, r: Role) { return BALANCE.helpers.stack + U.stackStep * level(s, `helper.${r}.stack`); }
export function helperSpeed(s: SaveState, r: Role) { return BALANCE.helpers.speed * (1 + U.speedStep * level(s, `helper.${r}.speed`)); }

export function producerCycle(s: SaveState, p: ProducerType) {
  return BALANCE.producers[p].cycle * Math.pow(1 - U.productionStep, level(s, `prod.${p}`));
}
export function machineCycle(s: SaveState, m: MachineType) {
  return BALANCE.machines[m].cycle * Math.pow(1 - U.productionStep, level(s, `machine.${m}`));
}
/** Capacity upgrade: each level adds one more batch of inputs and two output spots. */
export function machineInputCap(s: SaveState, m: MachineType) {
  const def = BALANCE.machines[m];
  const batch = Math.max(...Object.values(def.inputs).map((n) => n ?? 1));
  return def.inputCap + batch * level(s, `mcap.${m}`);
}
export function machineOutputCap(s: SaveState, m: MachineType) { return BALANCE.machines[m].outputCap + 2 * level(s, `mcap.${m}`); }
/** Market day: the category on sale right now, if any. */
export function bazaarMult(s: SaveState, c: Category) { return (s.active[`bazaar_${c}`] ?? 0) > 0 ? BALANCE.bazaar.mult : 1; }
/** A category's price upgrade opens once any of its shelves is built. */
export function categoryOpen(s: SaveState, c: Category) {
  return (Object.keys(BALANCE.items) as ItemId[]).some((i) => BALANCE.items[i].category === c && s.unlocked.includes(`shelf_${i}`));
}
export function priceMult(s: SaveState, c: Category) { return 1 + U.priceStep * level(s, `price.${c}`); }
/** The crystal "fair" raises every price. */
export function fairMult(s: SaveState) { return 1 + BALANCE.crystalShop.fairStep * (s.crystalUps?.fair ?? 0); }
export function hasFridge(s: SaveState, item: ItemId) { return !!s.fridges?.includes(item); }
export function itemPrice(s: SaveState, item: ItemId) {
  const def = BALANCE.items[item];
  const fridge = hasFridge(s, item) ? BALANCE.fridges.priceMult : 1;
  return Math.round(def.price * priceMult(s, def.category) * fairMult(s) * fridge * bazaarMult(s, def.category));
}
/** Every move to a new farm raises income for good. */
export function prestigeMult(s: SaveState) { return 1 + BALANCE.prestige.step * (s.prestige ?? 0); }
/** Market decor: total attractiveness bonus, 0.08 = shoppers come 8% faster. */
export function attractiveness(s: SaveState) {
  return (s.decor ?? []).reduce((n, d) => n + (BALANCE.decor[d]?.attract ?? 0), 0);
}
/** Seconds between customers: faster with the flow upgrade and with every extra stall. */
export function customerInterval(s: SaveState) {
  const stalls = s.unlocked.filter((id) => id.startsWith('shelf_')).length;
  const demand = 1 + BALANCE.customers.stallDemandBonus * Math.max(0, stalls - 1);
  return (BALANCE.customers.interval * Math.pow(1 - U.flowStep, level(s, 'market.flow'))) / demand / (1 + attractiveness(s));
}
export function offlineLimitSec(s: SaveState) {
  return (BALANCE.offline.baseLimitMinutes + U.offlineStepMinutes * level(s, 'offline.limit')) * 60;
}

/**
 * Estimated income per second at full operation: raw output of unlocked producers at shelf price,
 * capped by customer demand. Used for offline income and the debug panel.
 */
export function incomePerSec(s: SaveState): number {
  let supply = 0;
  let units = 0;
  for (const p of Object.keys(BALANCE.producers) as ProducerType[]) {
    if (!s.unlocked.includes(p)) continue;
    // A hungry animal makes nothing, offline too.
    if (BALANCE.producers[p].feed && (s.producers[p]?.food ?? 1) <= 0) continue;
    const item = BALANCE.producers[p].product;
    if (!s.unlocked.includes(`shelf_${item}`)) continue;
    const perSec = 1 / producerCycle(s, p);
    supply += perSec * itemPrice(s, item);
    units += perSec;
  }
  if (units === 0) return 0;
  const avgPrice = supply / units;
  const avgItemsPerCustomer = (BALANCE.customers.minItems + BALANCE.customers.maxItems) / 2;
  const demand = (avgItemsPerCustomer / customerInterval(s)) * avgPrice;
  return Math.min(supply, demand) * prestigeMult(s);
}

/** Offline income by formula, not by simulation. Clock moved back or short absence gives nothing. */
export function offlineEarnings(s: SaveState, now: number): { seconds: number; amount: number } {
  const elapsed = (now - s.lastSeen) / 1000;
  if (!isFinite(elapsed) || elapsed < BALANCE.offline.minSeconds) return { seconds: Math.max(0, elapsed || 0), amount: 0 };
  const seconds = Math.min(elapsed, offlineLimitSec(s));
  return { seconds, amount: Math.floor(seconds * incomePerSec(s) * BALANCE.offline.rate) };
}

export function dailyCrystals(streakDay: number): number {
  const r = BALANCE.daily.crystals;
  return r[Math.min(streakDay, r.length - 1)] ?? 0;
}

export function dailyReward(streakDay: number): number {
  const r = BALANCE.daily.rewards;
  return r[Math.min(streakDay, r.length - 1)];
}
