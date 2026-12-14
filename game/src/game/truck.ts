import { BALANCE, ItemId, LAYOUT } from '../config';
import * as eco from './economy';
import type { World } from './world';

const T = BALANCE.truck;
const CR = BALANCE.courier;
const L = LAYOUT.truck;

/** A wholesale buyer: drives in, waits for a bulk order, pays a premium and leaves. */
export class Truck {
  state: 'arriving' | 'waiting' | 'leaving' = 'arriving';
  x = L.fromX;
  readonly z = L.z;
  timeLeft: number;
  got: Partial<Record<ItemId, number>> = {};
  /** Items in the order of loading, for drawing the cargo bed. */
  loaded: ItemId[] = [];
  done = false;
  /** A bike courier: small mixed order, shorter wait, bigger premium and a crystal. */
  constructor(readonly order: Partial<Record<ItemId, number>>, readonly courier = false) {
    this.timeLeft = this.waitTime;
  }
  get waitTime() { return this.courier ? CR.waitTime : T.waitTime; }

  get items(): ItemId[] { return Object.keys(this.order) as ItemId[]; }
  wants(item: ItemId): boolean { return this.state === 'waiting' && (this.got[item] ?? 0) < (this.order[item] ?? 0); }
  get complete(): boolean { return this.items.every((i) => (this.got[i] ?? 0) >= this.order[i]!); }
  get total(): number { return this.items.reduce((n, i) => n + this.order[i]!, 0); }
  get rect() { return this.courier ? { x: this.x, z: this.z, w: 1.5, d: 0.8 } : { x: this.x, z: this.z, w: L.w, d: L.d }; }
}

/** Goods the farm can make right now: unlocked producers with an outlet, and unlocked machines. */
function makeable(w: World): ItemId[] {
  const out = new Set<ItemId>();
  for (const p of w.producers.values()) if (w.isUnlocked(p.id) && w.growMult(p) > 0 && w.stalls.has(p.def.product)) out.add(p.def.product);
  for (const m of w.machines.values()) if (w.isUnlocked(m.id) && w.machineActive(m) && w.stalls.has(m.def.output)) out.add(m.def.output);
  return [...out];
}

export function makeOrder(w: World): Partial<Record<ItemId, number>> {
  const pool = makeable(w);
  const kinds = Math.min(pool.length, 1 + Math.floor(Math.random() * T.maxKinds));
  const order: Partial<Record<ItemId, number>> = {};
  const extra = Math.floor(w.s.zoneIndex * T.qtyPerZone);
  for (let k = 0; k < kinds; k++) {
    const item = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    // Slow goods come in smaller batches so every order fits in the waiting time.
    const prod = [...w.producers.values()].find((p) => p.def.product === item);
    const pace = prod ? Math.min(1, Math.max(0.45, 8 / prod.def.cycle)) : 0.55;
    order[item] = Math.max(2, Math.round((T.minQty + extra + Math.random() * (T.maxQty - T.minQty)) * pace));
  }
  return order;
}

/** Courier order: several different goods, one or two of each, processed goods welcome. */
export function makeCourierOrder(w: World): Partial<Record<ItemId, number>> {
  const pool = makeable(w);
  const kinds = Math.min(pool.length, CR.minKinds + Math.floor(Math.random() * (CR.maxKinds - CR.minKinds + 1)));
  const order: Partial<Record<ItemId, number>> = {};
  for (let k = 0; k < kinds; k++) {
    const item = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    order[item] = 1 + Math.floor(Math.random() * CR.maxQty);
  }
  return order;
}

export function truckReward(w: World, t: Truck): number {
  return Math.round(t.items.reduce((sum, i) => sum + eco.itemPrice(w.s, i) * t.order[i]!, 0) * (t.courier ? CR.bonus : T.bonus) * w.incomeMult);
}

export function updateTruck(w: World, dt: number) {
  if (w.s.zoneIndex < T.firstAfterZone || w.s.tutorial < 4) return;
  const t = w.truck;
  if (!t) {
    w.truckT -= dt;
    if (w.truckT <= 0) {
      w.truckVisits++;
      const courier = w.s.zoneIndex >= CR.firstAfterZone && w.truckVisits % CR.every === 0;
      const order = courier ? makeCourierOrder(w) : makeOrder(w);
      if (!Object.keys(order).length) return;
      w.truck = new Truck(order, courier && Object.keys(order).length >= 2);
      w.events.push({ type: 'truckArrive', courier: w.truck.courier });
    }
    return;
  }
  if (t.state === 'arriving') {
    t.x = Math.max(L.x, t.x - T.speed * dt * Math.min(1, (t.x - L.x) / 3 + 0.25));
    if (t.x - L.x < 0.01) { t.x = L.x; t.state = 'waiting'; }
  } else if (t.state === 'waiting') {
    t.timeLeft -= dt;
    if (t.complete) {
      const amount = truckReward(w, t);
      w.addMoney(amount);
      t.done = true;
      t.state = 'leaving';
      const crystals = t.courier ? CR.crystals : 0;
      w.s.crystals += crystals;
      w.bumpStat(t.courier ? 'courier' : 'truck');
      w.events.push({ type: 'truckDone', amount, x: t.x, z: t.z, courier: t.courier, crystals });
    } else if (t.timeLeft <= 0) {
      t.state = 'leaving';
      w.events.push({ type: 'truckLeft', x: t.x, z: t.z, courier: t.courier });
    }
  } else {
    t.x += T.speed * dt * Math.min(1, (t.x - L.x) / 2 + 0.2);
    if (t.x >= L.fromX) {
      w.truck = null;
      w.truckT = T.interval * (0.85 + Math.random() * 0.3);
    }
  }
}
