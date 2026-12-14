import { BALANCE, ItemId, LAYOUT } from '../config';
import { maybeDropCard } from './features';
import { Customer, Stall } from './entities';
import * as eco from './economy';
import { questProgress } from './quests';
import type { World } from './world';

const C = BALANCE.customers;
const SP = BALANCE.special;
const P = LAYOUT.customerPath;
let nextLook = 0;

function slotsUsed(w: World, st: Stall): boolean[] {
  const used = new Array<boolean>(BALANCE.stalls.customerSlots).fill(false);
  for (const c of w.customers) if (c.stall === st && (c.state === 'toSlot' || c.state === 'shopping')) used[c.slot] = true;
  return used;
}

/** 0..1: how full the open stalls are. Full shelves draw a crowd, so keeping them stocked pays. */
function shelfFill(w: World): number {
  let have = 0, cap = 0;
  for (const st of w.stalls.values()) if (w.isUnlocked(st.id)) { have += st.items.length; cap += st.slots; }
  return cap ? have / cap : 0;
}

function pickWant(w: World): ItemId | null {
  const sellable = w.sellableItems();
  if (!sellable.length) return null;
  // Prefer what is on the shelves so the first customers succeed.
  const stocked = sellable.filter((i) => (w.unlockedStall(i)?.count(i) ?? 0) > 0);
  const pool = stocked.length && Math.random() < 0.85 ? stocked : sellable;
  return pool[Math.floor(Math.random() * pool.length)];
}

function trySpawn(w: World): boolean {
  if (w.customers.length >= w.maxCustomers) return false;
  const want = pickWant(w);
  if (!want) return false;
  const st = w.unlockedStall(want)!;
  const used = slotsUsed(w, st);
  const slot = used.indexOf(false);
  if (slot < 0) return false;
  // Shoppers get pickier and buy more as the market grows.
  const zi = w.s.zoneIndex;
  // Refrigerated shelves keep shoppers calm for longer.
  const fridge = eco.hasFridge(w.s, want) ? BALANCE.fridges.patienceMult : 1;
  let patience = Math.max(C.minPatience, C.patience - zi * C.patienceDropPerZone) * fridge;
  const early = (w.s.analytics.sold ?? 0) < 3;
  // Special guests: a gourmet wants a big batch of something pricey, a granny buys one thing and tips well.
  let kind: Customer['kind'] = 'normal';
  if (!early && zi >= SP.fromZone) {
    const r = Math.random();
    if (r < SP.gourmetChance && BALANCE.items[want].price >= SP.minGourmetPrice) kind = 'gourmet';
    else if (r < SP.gourmetChance + SP.grannyChance) kind = 'granny';
  }
  if (kind === 'gourmet') patience *= 1.6;
  if (kind === 'granny') patience *= 1.3;
  const c = new Customer(P.spawn, nextLook++, patience);
  c.want = want;
  c.kind = kind;
  const stock = st.count(want);
  const maxItems = Math.min(C.maxItemsLate, C.maxItems + Math.floor(zi / 6));
  c.count = kind === 'gourmet' ? SP.gourmetCount : kind === 'granny' ? 1 : early
    ? Math.max(1, Math.min(2, stock || 1))
    : C.minItems + Math.floor(Math.random() * (maxItems - C.minItems + 1));
  if (kind !== 'normal') w.events.push({ type: 'special', kind, x: P.entry.x, z: P.entry.z });
  c.stall = st;
  c.slot = slot;
  c.path = [P.entry, { x: st.rect.x + (slot - (BALANCE.stalls.customerSlots - 1) / 2) * P.slotSpacing, z: P.slotZ }];
  w.customers.push(c);
  return true;
}

function leave(w: World, c: Customer, happy: boolean) {
  c.state = 'leaving';
  c.happy = happy;
  // Unhappy shoppers walk out along the aisle; paying customers leave straight from the queue.
  c.path = happy ? [P.exit] : [{ x: c.x, z: P.viaZ }, { x: Math.max(c.x, P.queueStart.x), z: P.viaZ }, { x: P.exit.x - 3, z: P.viaZ }, P.exit];
  w.events.push({ type: 'customerLeft', x: c.x, z: c.z, happy });
  if (!happy && w.s.combo > 0) {
    w.events.push({ type: 'comboLost', combo: w.s.combo, x: c.x, z: c.z });
    w.s.combo = 0;
  }
}

export function updateCustomers(w: World, dt: number) {
  // Nobody comes before the first goods are on a shelf; then a steady flow.
  const anyStock = [...w.stalls.values()].some((s) => s.items.length > 0);
  if (w.s.tutorial >= 3 || anyStock) {
    w.spawnT -= dt;
    if (w.spawnT <= 0) w.spawnT = trySpawn(w) ? eco.customerInterval(w.s) / (1 + shelfFill(w) * C.fullShelfBonus) / w.flowMult : 1;
  }

  const reg = w.register;
  for (let i = w.customers.length - 1; i >= 0; i--) {
    const c = w.customers[i];
    c.px = c.x; c.pz = c.z;
    switch (c.state) {
      case 'toSlot':
      case 'leaving': {
        const target = c.path[0];
        if (!target) break;
        // The exit is off-screen and crowded: anywhere near it counts, or leavers jostle there forever.
        const lastLeg = c.state === 'leaving' && c.path.length === 1;
        if (c.moveTo(target.x, target.z, C.speed, dt, lastLeg ? 0.9 : 0.08)) {
          c.path.shift();
          if (!c.path.length) {
            if (c.state === 'toSlot') { c.state = 'shopping'; c.dirX = 0; c.dirZ = -1; c.moving = false; }
            else { w.customers.splice(i, 1); continue; }
          }
        }
        break;
      }
      case 'shopping': {
        const st = c.stall!;
        c.patience -= dt;
        c.takeT += dt;
        if (c.takeT >= 0.3) {
          c.takeT = 0;
          const idx = st.items.lastIndexOf(c.want);
          if (idx >= 0) {
            st.items.splice(idx, 1);
            c.got++;
            w.fly(c.want, st.rect, 1.0, c, 1.6);
          }
        }
        if (c.got >= c.count) {
          c.fast = c.patience >= c.maxPatience * C.fastShare;
          c.state = 'toQueue';
          reg.queue.push(c);
        } else if (c.patience <= 0) {
          for (let k = 0; k < c.got && st.items.length < st.slots; k++) st.items.push(c.want);
          c.got = 0;
          leave(w, c, false);
        }
        break;
      }
      case 'toQueue':
      case 'queue': {
        const qi = reg.queue.indexOf(c);
        const tx = P.queueStart.x + P.queueStep.x * qi;
        const tz = P.queueStart.z + P.queueStep.z * qi;
        // Walk along the aisle in front of the shelves (below the register and the cashier),
        // and turn up to the queue only once level with our spot.
        if (c.state === 'toQueue' && c.x < tx - 0.4) {
          c.moveTo(tx, P.viaZ, C.speed, dt);
          break;
        }
        const arrived = c.moveTo(tx, tz, C.speed, dt, 0.08);
        if (arrived) { c.state = 'queue'; c.dirX = -1; c.dirZ = 0; }
        if (qi === 0 && arrived) {
          c.checkoutT += dt;
          const need = w.hasRole('cashier') ? C.checkoutTimeCashier : C.checkoutTime;
          if (c.checkoutT >= need) {
            // A streak of happy customers raises every sale; quick service earns a tip on top.
            w.s.combo = Math.min(C.comboMax, w.s.combo + 1);
            const unit = eco.itemPrice(w.s, c.want) * w.incomeMult;
            const base = unit * c.got * (c.kind === 'gourmet' ? SP.gourmetMult : 1);
            let tip = c.fast ? Math.max(1, Math.round(base * C.tipShare)) : 0;
            if (c.kind === 'granny') tip += Math.round(unit * SP.grannyTip);
            const amount = Math.round(base * (1 + (w.s.combo - 1) * C.comboStep)) + tip;
            reg.pile += amount;
            reg.queue.shift();
            w.lastSaleAt = w.time;
            w.s.analytics.sold = (w.s.analytics.sold ?? 0) + c.got;
            w.s.analytics[`sold_${c.want}`] = (w.s.analytics[`sold_${c.want}`] ?? 0) + c.got;
            if (c.kind !== 'normal') w.bumpStat(c.kind);
            w.events.push({ type: 'sale', amount, tip, combo: w.s.combo, x: c.x, z: c.z, kind: c.kind });
            maybeDropCard(w, c.kind, c.x, c.z);
            questProgress(w, 'sell', c.got, c.want);
            if (c.fast) questProgress(w, 'fast');
            questProgress(w, 'combo', w.s.combo);
            leave(w, c, true);
          }
        }
        break;
      }
    }
  }
}
