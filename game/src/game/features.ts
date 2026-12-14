import { BALANCE, CATEGORIES, Category, CosmeticSlot, ItemId } from '../config';
import type { CustomerKind } from './entities';
import type { World } from './world';

const BZ = BALANCE.bazaar;
const CT = BALANCE.contest;
const CD = BALANCE.cards;

/** The category on sale right now, with seconds left. */
export function activeBazaar(w: World): { cat: Category; left: number } | null {
  for (const c of CATEGORIES) {
    const left = w.s.active[`bazaar_${c}`] ?? 0;
    if (left > 0) return { cat: c, left };
  }
  return null;
}

/** Market day: now and then one category with goods on the shelves sells at double price for a minute. */
export function updateBazaar(w: World, dt: number) {
  if (w.s.zoneIndex < BZ.fromZone || w.s.tutorial < 4 || activeBazaar(w)) return;
  w.bazaarT -= dt;
  if (w.bazaarT > 0) return;
  w.bazaarT = BZ.minInterval + Math.random() * (BZ.maxInterval - BZ.minInterval);
  const cats = [...new Set(w.sellableItems().map((i) => BALANCE.items[i].category))];
  if (!cats.length) return;
  const cat = cats[Math.floor(Math.random() * cats.length)];
  w.s.active[`bazaar_${cat}`] = BZ.duration;
  w.events.push({ type: 'bazaar', cat });
}

/** Harvest contest: a timed goal for one crop the farm grows. */
export function updateContest(w: World, dt: number) {
  const s = w.s;
  if (s.zoneIndex < CT.fromZone || s.tutorial < 4) return;
  const c = s.contest;
  if (c) {
    c.time -= dt;
    if (c.time <= 0) {
      s.contest = null;
      w.contestT = CT.interval;
      w.events.push({ type: 'contestLost', item: c.item });
    }
    return;
  }
  w.contestT -= dt;
  if (w.contestT > 0) return;
  w.contestT = CT.interval;
  const crops = [...w.producers.values()].filter((p) => w.isUnlocked(p.id) && w.growMult(p) > 0 && w.hasOutlet(p.def.product)).map((p) => p.def.product);
  if (!crops.length) return;
  const item = crops[Math.floor(Math.random() * crops.length)];
  // Slow crops get a smaller goal so every contest can be won in time.
  const prod = [...w.producers.values()].find((p) => p.def.product === item)!;
  const pace = Math.min(1, 8 / prod.def.cycle);
  const goal = Math.round(Math.min(CT.goalMax, CT.goalMin + s.zoneIndex * CT.goalPerZone) * pace);
  s.contest = { item, goal: Math.max(6, goal), progress: 0, time: CT.duration };
  w.events.push({ type: 'contestStart', item, goal: s.contest.goal });
}

/** Any harvest of the contest crop counts, by the player or a helper. */
export function contestProgress(w: World, item: ItemId) {
  const c = w.s.contest;
  if (!c || c.item !== item) return;
  c.progress++;
  if (c.progress < c.goal) return;
  w.s.contest = null;
  w.contestT = CT.interval;
  w.s.crystals += CT.crystals;
  w.s.trophies++;
  w.bumpStat('contests');
  w.events.push({ type: 'contestWin', item, crystals: CT.crystals });
}

/** A served customer sometimes leaves a rare visitor card; special guests are more generous. */
export function maybeDropCard(w: World, kind: CustomerKind, x: number, z: number) {
  const s = w.s;
  if (s.zoneIndex < 6) return;
  if (Math.random() >= (kind === 'normal' ? CD.chance : CD.specialChance)) return;
  const missing = CD.set.filter((c) => !s.cards.includes(c.id));
  if (!missing.length) return;
  const card = missing[Math.floor(Math.random() * missing.length)];
  s.cards.push(card.id);
  let crystals = 0;
  if (s.cards.length >= CD.set.length && !s.cardsPaid) {
    s.cardsPaid = true;
    crystals = CD.setCrystals;
    s.crystals += crystals;
  }
  w.events.push({ type: 'card', id: card.id, icon: card.icon, x, z, crystals });
}

// ---------- wardrobe ----------
export function cosmeticPrice(slot: CosmeticSlot, id: string): number { return BALANCE.cosmetics[slot][id] ?? 0; }
export function ownsCosmetic(w: World, slot: CosmeticSlot, id: string): boolean {
  return cosmeticPrice(slot, id) === 0 || w.s.owned.includes(`${slot}.${id}`);
}
/** Wears an owned piece or buys it with crystals and wears it. */
export function useCosmetic(w: World, slot: CosmeticSlot, id: string): boolean {
  const s = w.s;
  if (!ownsCosmetic(w, slot, id)) {
    const cost = cosmeticPrice(slot, id);
    if (s.crystals < cost) return false;
    s.crystals -= cost;
    s.owned.push(`${slot}.${id}`);
  }
  s.look[slot] = id;
  w.events.push({ type: 'look' });
  return true;
}
