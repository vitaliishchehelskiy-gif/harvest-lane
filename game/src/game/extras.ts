import { BALANCE, CrystalUp, DecorId, ItemId, LAYOUT, SEASONS, Season, Vec2, Weather } from '../config';
import { Pest, Pet, Producer, distToRect } from './entities';
import * as eco from './economy';
import type { BoardOrder } from './state';
import type { World } from './world';

const WX = BALANCE.weather;
const PS = BALANCE.pests;
const BD = BALANCE.board;

// ---------- seasons and weather ----------

export function seasonAt(playTime: number): Season {
  return SEASONS[Math.floor(playTime / BALANCE.seasons.length) % SEASONS.length];
}

/** Seconds left in the current season. */
export function seasonLeft(playTime: number): number {
  const L = BALANCE.seasons.length;
  return L - (playTime % L);
}

function rollWeather(w: World): Weather {
  const rain = (w.s.crystalUps.rainDance ?? 0) > 0 ? WX.rainDanceChance : WX.rainChance;
  const r = Math.random();
  // Never the same rain twice in a row: spells alternate so sunny days come too.
  if (r < rain && w.weather !== 'rain') return 'rain';
  if (r < rain + WX.cloudChance) return 'cloud';
  return 'sun';
}

export function updateWeather(w: World, dt: number) {
  w.weatherT -= dt;
  if (w.weatherT <= 0) {
    const next = rollWeather(w);
    w.weatherT = WX.minTime + Math.random() * (WX.maxTime - WX.minTime);
    if (next !== w.weather) {
      w.weather = next;
      w.events.push({ type: 'weather', weather: next });
    }
  }
  const season = seasonAt(w.s.playTime);
  if (season !== w.season) {
    w.season = season;
    w.events.push({ type: 'season', season });
  }
}

/** Snow instead of rain in winter: pretty, but plants do not grow faster. */
export function isSnow(w: World) { return w.weather === 'rain' && w.season === 'winter'; }

// ---------- pests ----------

function pestTargets(w: World): Producer[] {
  return [...w.producers.values()].filter((p) => w.isUnlocked(p.id) && p.def.plant && w.growMult(p) > 0 && p.id !== w.pest?.target.id);
}

function pestDelay(w: World) {
  const k = (w.s.crystalUps.scarecrow ?? 0) > 0 ? PS.scarecrowMult : 1;
  return (PS.minInterval + Math.random() * (PS.maxInterval - PS.minInterval)) * k;
}

export function updatePests(w: World, dt: number) {
  if (w.s.zoneIndex < PS.fromZone || w.s.tutorial < 4) return;
  const pest = w.pest;
  if (!pest) {
    w.pestT -= dt;
    if (w.pestT > 0) return;
    w.pestT = pestDelay(w);
    // Prefer a crop with ripe goods on it: that is what the visitor is after.
    const all = pestTargets(w);
    const ripe = all.filter((p) => p.stock > 0);
    const pool = ripe.length ? ripe : all;
    if (!pool.length) return;
    const target = pool[Math.floor(Math.random() * pool.length)];
    const kind = target.id === 'orchard' || Math.random() < 0.55 ? 'crow' : 'rabbit';
    const side = Math.random() < 0.5 ? -1 : 1;
    const from = kind === 'crow'
      ? { x: target.rect.x + side * 9, z: target.rect.z - 6 }
      : { x: target.rect.x + side * 7, z: target.rect.z + 3 };
    w.pest = new Pest(kind, target, from, PS.eatTime);
    w.events.push({ type: 'pestArrive', kind, x: target.rect.x, z: target.rect.z });
    return;
  }
  const speed = pest.kind === 'crow' ? 6 : 4.5;
  if (pest.state === 'fleeing') {
    const away = pest.kind === 'crow' ? { x: pest.tx + 12, z: pest.tz - 10 } : { x: pest.tx - 10, z: pest.tz + 6 };
    const d = Math.hypot(away.x - pest.x, away.z - pest.z);
    if (d < 0.3) { w.pest = null; return; }
    const st = Math.min(d, speed * 1.6 * dt);
    pest.x += ((away.x - pest.x) / d) * st;
    pest.z += ((away.z - pest.z) / d) * st;
    return;
  }
  // The player (or the farmer passing by) chases it off just by coming close.
  const near = (a: Vec2) => Math.hypot(a.x - pest.x, a.z - pest.z) < PS.scareRadius;
  if (near(w.player) || w.helpers.some((h) => h.role === 'farmer' && near(h)) || (w.pet && near(w.pet))) {
    pest.state = 'fleeing';
    w.bumpStat('pests');
    w.events.push({ type: 'pestScared', kind: pest.kind, x: pest.x, z: pest.z });
    return;
  }
  if (pest.state === 'coming') {
    const d = Math.hypot(pest.tx - pest.x, pest.tz - pest.z);
    const st = Math.min(d, speed * dt);
    if (d > 0.01) { pest.x += ((pest.tx - pest.x) / d) * st; pest.z += ((pest.tz - pest.z) / d) * st; }
    if (d - st < 0.05) pest.state = 'eating';
    return;
  }
  pest.t -= dt;
  if (pest.t <= 0) {
    const p = pest.target;
    const lost = p.stock;
    p.stock = 0;
    p.golden = 0;
    p.t = 0;
    pest.state = 'fleeing';
    w.events.push({ type: 'pestAte', kind: pest.kind, x: pest.x, z: pest.z, lost });
  }
}

// ---------- the dog ----------

export function updatePet(w: World, dt: number) {
  if (!w.isUnlocked('pet')) return;
  if (!w.pet) {
    const k = LAYOUT.entities.pet;
    w.pet = new Pet({ x: k.x + 0.8, z: k.z });
  }
  const pet = w.pet;
  const pl = w.player;
  pet.px = pet.x; pet.pz = pet.z;
  const speed = BALANCE.pet.speed * w.speedMult;
  const reg = w.register;
  pet.rest = Math.max(0, pet.rest - dt);
  if (pet.state === 'follow') {
    // Heel behind the player, a little to the side.
    const tx = pl.x - pl.dirX * 0.9 + pl.dirZ * 0.5, tz = pl.z - pl.dirZ * 0.9 - pl.dirX * 0.5;
    if (Math.hypot(tx - pet.x, tz - pet.z) > 0.5) pet.moveTo(tx, tz, speed * (Math.hypot(pl.x - pet.x, pl.z - pet.z) > 3 ? 1 : 0.7), dt, 0.3);
    else { pet.moving = false; pet.dirX = pl.dirX; pet.dirZ = pl.dirZ; }
    const far = distToRect(pl.x, pl.z, reg.rect) > BALANCE.pet.fetchDistance;
    if (reg.pile > 0 && far && pet.rest <= 0) pet.state = 'fetch';
  } else if (pet.state === 'fetch') {
    const spot = { x: reg.rect.x, z: reg.rect.z + reg.rect.d / 2 + 0.45 };
    if (reg.pile <= 0) { pet.state = 'follow'; return; }
    if (pet.moveTo(spot.x, spot.z, speed, dt, 0.25)) {
      pet.carry += reg.pile;
      reg.pile = 0;
      pet.state = 'return';
      w.events.push({ type: 'petGrab', x: spot.x, z: spot.z });
    }
  } else {
    if (pet.moveTo(pl.x, pl.z, speed, dt, 0.7)) {
      const amount = pet.carry;
      pet.carry = 0;
      pet.state = 'follow';
      pet.rest = 1.5;
      if (amount > 0) {
        w.addMoney(amount);
        w.bumpStat('pet');
        w.events.push({ type: 'cash', amount, x: pl.x, z: pl.z, fromPet: true });
      }
    }
  }
}

// ---------- notice board ----------

/** Goods the board may ask for: things the farm makes right now that have a shelf. */
function orderPool(w: World): ItemId[] {
  const out = new Set<ItemId>();
  for (const p of w.producers.values()) if (w.isUnlocked(p.id) && w.growMult(p) > 0 && w.stalls.has(p.def.product)) out.add(p.def.product);
  for (const m of w.machines.values()) if (w.isUnlocked(m.id) && w.machineActive(m) && w.stalls.has(m.def.output)) out.add(m.def.output);
  return [...out];
}

export function makeBoardOrder(w: World): BoardOrder | null {
  const taken = new Set(w.s.orders.map((o) => o.item));
  const pool = orderPool(w).filter((i) => !taken.has(i));
  if (!pool.length) return null;
  const item = pool[Math.floor(Math.random() * pool.length)];
  const price = BALANCE.items[item].price;
  const pricey = price >= 30 ? 0.5 : price >= 15 ? 0.75 : 1;
  const qty = Math.max(2, Math.round((BD.minQty + Math.random() * (BD.maxQty - BD.minQty)) * pricey));
  const time = Math.round(BD.minTime + Math.random() * (BD.maxTime - BD.minTime));
  const crystals = qty * price >= 200 ? 3 : qty * price >= 60 ? 2 : 1;
  const coins = Math.round(eco.itemPrice(w.s, item) * qty * BD.coinShare);
  return { item, qty, got: 0, time, max: time, crystals, coins };
}

export function updateBoard(w: World, dt: number) {
  if (!w.isUnlocked('board')) return;
  const orders = w.s.orders;
  for (let i = orders.length - 1; i >= 0; i--) {
    const o = orders[i];
    o.time -= dt;
    if (o.time <= 0) {
      orders.splice(i, 1);
      w.events.push({ type: 'orderExpired', item: o.item });
    }
  }
  if (orders.length < BD.slots) {
    w.boardT -= dt;
    if (w.boardT <= 0) {
      w.boardT = BD.refill;
      const o = makeBoardOrder(w);
      if (o) { orders.push(o); w.events.push({ type: 'orderNew' }); }
    }
  }
}

/** The player hands goods to the board; returns true if one item was taken. */
export function deliverToBoard(w: World): boolean {
  if (!w.isUnlocked('board')) return false;
  const a = w.player;
  const b = LAYOUT.entities.board;
  if (!a.stack.length || distToRect(a.x, a.z, b) > BALANCE.player.pickupRadius) return false;
  const idx = a.topIndexOf((i) => w.s.orders.some((o) => o.item === i && o.got < o.qty));
  if (idx < 0) return false;
  const item = a.stack.splice(idx, 1)[0];
  const k = w.s.orders.findIndex((o) => o.item === item && o.got < o.qty);
  const o = w.s.orders[k];
  o.got++;
  w.fly(item, a, 1.0 + a.stack.length * 0.22, { x: b.x, z: b.z }, 1.3);
  w.events.push({ type: 'drop', target: 'board', actor: a, n: o.got });
  if (o.got >= o.qty) {
    w.s.orders.splice(k, 1);
    w.s.crystals += o.crystals;
    w.addMoney(o.coins);
    w.bumpStat('orders');
    w.events.push({ type: 'orderDone', crystals: o.crystals, coins: o.coins, x: b.x, z: b.z });
  }
  return true;
}

// ---------- achievements ----------

export function achievementProgress(w: World, id: string): { have: number; goal: number; done: boolean; claimed: boolean } {
  const a = BALANCE.achievements.find((x) => x.id === id)!;
  const have = Math.min(a.goal, Math.floor(w.s.analytics[a.stat] ?? 0));
  return { have, goal: a.goal, done: have >= a.goal, claimed: w.s.achievements.includes(id) };
}

/** Achievements reached but not yet claimed: the HUD shows a dot. */
export function achievementsReady(w: World): number {
  return BALANCE.achievements.filter((a) => { const p = achievementProgress(w, a.id); return p.done && !p.claimed; }).length;
}

export function claimAchievement(w: World, id: string): boolean {
  const p = achievementProgress(w, id);
  if (!p.done || p.claimed) return false;
  const a = BALANCE.achievements.find((x) => x.id === id)!;
  w.s.achievements.push(id);
  w.s.crystals += a.crystals;
  w.events.push({ type: 'achievement', id });
  return true;
}

/** Fires once per achievement when it is reached, for a toast. */
export function checkAchievements(w: World) {
  for (const a of BALANCE.achievements) {
    if (w.announced.has(a.id)) continue;
    if ((w.s.analytics[a.stat] ?? 0) >= a.goal) {
      w.announced.add(a.id);
      if (!w.s.achievements.includes(a.id)) w.events.push({ type: 'achievementReady', id: a.id });
    }
  }
}

// ---------- purchases: crystals, fridges, decor, the move ----------

export function crystalCost(w: World, up: CrystalUp): number | null {
  const C = BALANCE.crystalShop;
  const lvl = w.s.crystalUps[up] ?? 0;
  if (up === 'fair') return lvl < C.fair.length ? C.fair[lvl] : null;
  return lvl > 0 ? null : C[up];
}

export function buyCrystalUp(w: World, up: CrystalUp): boolean {
  const cost = crystalCost(w, up);
  if (cost === null || w.s.crystals < cost) return false;
  w.s.crystals -= cost;
  w.s.crystalUps[up] = (w.s.crystalUps[up] ?? 0) + 1;
  w.events.push({ type: 'upgrade', key: `crystal.${up}` });
  return true;
}

/** A fridge can go on a built shelf of a chilled product. */
export function fridgeAvailable(w: World, item: ItemId): boolean {
  return BALANCE.fridges.cost[item] !== undefined && w.isUnlocked(`shelf_${item}`) && !w.s.fridges.includes(item);
}

export function buyFridge(w: World, item: ItemId): boolean {
  const cost = BALANCE.fridges.cost[item];
  if (cost === undefined || !fridgeAvailable(w, item) || w.s.money < cost) return false;
  w.s.money -= cost;
  w.s.fridges.push(item);
  w.sinceLastPurchase = 0;
  const st = w.stalls.get(item)!;
  w.events.push({ type: 'zone', id: `fridge_${item}`, x: st.rect.x, z: st.rect.z });
  return true;
}

/** Decor opens once the market has a few shelves. */
export function decorOpen(w: World) { return w.s.zoneIndex >= 6; }

export function buyDecor(w: World, d: DecorId): boolean {
  const cost = BALANCE.decor[d].cost;
  if (!decorOpen(w) || w.s.decor.includes(d) || w.s.money < cost) return false;
  w.s.money -= cost;
  w.s.decor.push(d);
  w.sinceLastPurchase = 0;
  w.appearAt[`decor_${d}`] = w.time;
  const spot = LAYOUT.decor[d][0];
  w.events.push({ type: 'zone', id: `decor_${d}`, x: spot.x, z: spot.z });
  return true;
}

export function prestigeReady(w: World): boolean {
  const idx = BALANCE.zones.findIndex((z) => z.id === BALANCE.prestige.afterZone);
  return w.s.zoneIndex > idx;
}
