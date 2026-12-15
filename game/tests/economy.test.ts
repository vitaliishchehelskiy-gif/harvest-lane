import { describe, expect, it } from 'vitest';
import { BALANCE, ItemId, LAYOUT } from '../src/config';
import {
  customerInterval, dailyReward, incomePerSec, itemPrice, lines, offlineEarnings, offlineLimitSec,
  playerStackCap, producerCycle, upgradeCost,
} from '../src/game/economy';
import { deserialize, migrate, newState, serialize } from '../src/game/state';
import { World } from '../src/game/world';
import { claimQuest } from '../src/game/quests';
import { truckReward } from '../src/game/truck';

const HOUR = 3600 * 1000;

describe('upgrades', () => {
  it('cost grows by 1.15 per level', () => {
    expect(upgradeCost(lines.playerStack, 0)).toBe(BALANCE.upgrades.base.playerStack);
    expect(upgradeCost(lines.playerStack, 1)).toBe(Math.round(BALANCE.upgrades.base.playerStack * 1.15));
    expect(upgradeCost(lines.flow, 10)).toBe(Math.round(BALANCE.upgrades.base.flow * Math.pow(1.15, 10)));
  });

  it('effects follow the per-level steps', () => {
    const s = newState();
    s.upgrades = { 'player.stack': 3, 'prod.plot_tomato': 2, 'price.veg': 4 };
    expect(playerStackCap(s)).toBe(BALANCE.player.stack + 6);
    const U = BALANCE.upgrades;
    expect(producerCycle(s, 'plot_tomato')).toBeCloseTo(6 * Math.pow(1 - U.productionStep, 2), 5);
    expect(itemPrice(s, 'tomato')).toBe(Math.round(BALANCE.items.tomato.price * (1 + 4 * U.priceStep)));
  });

  it('flow upgrade and extra stalls bring customers faster', () => {
    const s = newState();
    s.unlocked.push('plot_tomato', 'shelf_tomato');
    const base = customerInterval(s);
    expect(base).toBe(BALANCE.customers.interval);
    s.upgrades['market.flow'] = 1;
    expect(customerInterval(s)).toBeCloseTo(base * 0.94, 5);
    s.unlocked.push('shelf_corn');
    expect(customerInterval(s)).toBeLessThan(base * 0.94);
  });

  it('daily reward clamps to the last day', () => {
    expect(dailyReward(0)).toBe(BALANCE.daily.rewards[0]);
    expect(dailyReward(99)).toBe(BALANCE.daily.rewards[BALANCE.daily.rewards.length - 1]);
  });
});

describe('offline income', () => {
  it('is zero for short absences and when the clock moved back', () => {
    const s = newState(0);
    expect(offlineEarnings(s, 30 * 1000).amount).toBe(0);
    expect(offlineEarnings(s, -HOUR).amount).toBe(0);
  });

  it('pays the configured share of the income rate', () => {
    const s = newState(0);
    s.unlocked.push('plot_tomato', 'shelf_tomato');
    const r = offlineEarnings(s, HOUR);
    expect(r.seconds).toBe(3600);
    expect(r.amount).toBe(Math.floor(3600 * incomePerSec(s) * BALANCE.offline.rate));
    expect(r.amount).toBeGreaterThan(0);
  });

  it('is capped by the offline limit, which the upgrade raises', () => {
    const s = newState(0);
    expect(offlineEarnings(s, 48 * HOUR).seconds).toBe(offlineLimitSec(s));
    expect(offlineLimitSec(s)).toBe(120 * 60);
    s.upgrades['offline.limit'] = 2;
    expect(offlineLimitSec(s)).toBe((120 + 60) * 60);
  });

  it('nothing sells without a stall for it', () => {
    const s = newState(0);
    s.unlocked = ['plot_tomato'];
    expect(incomePerSec(s)).toBe(0);
  });
});

describe('save', () => {
  it('round-trips through serialize/deserialize', () => {
    const s = newState(123);
    s.money = 777;
    s.helpers = ['farmer'];
    const back = deserialize(serialize(s, null));
    expect(back?.money).toBe(777);
    expect(back?.helpers).toEqual(['farmer']);
  });

  it('falls back to the previous slot when the current one is corrupt', () => {
    const good = newState();
    good.money = 50;
    const blob = JSON.stringify({ cur: '{broken', prev: JSON.stringify(good) });
    expect(deserialize(blob)?.money).toBe(50);
  });

  it('migrates v1 saves', () => {
    const v1 = { v: 1, money: 42, unlocked: ['plot_tomato', 'stall_veg', 'register'], helpers: [{ role: 'seller' }] };
    const s = migrate(v1);
    expect(s?.v).toBe(BALANCE.save.schemaVersion);
    expect(s?.helpers).toEqual(['seller']);
    expect(s?.daily).toEqual({ streak: 0, lastClaimDay: -1 });
    expect(s?.settings.master).toBeDefined();
  });

  it('splits v4 category stalls into product shelves', () => {
    const v4 = {
      v: 4, money: 10, zoneIndex: 7, helpers: ['farmer'],
      unlocked: ['register', 'plot_tomato', 'stall_veg', 'plot_corn', 'coop', 'stall_dairy'],
      stalls: { stall_veg: ['tomato', 'corn', 'tomato'], stall_dairy: ['egg'] },
    };
    const s = migrate(v4)!;
    expect(s.unlocked).toEqual(expect.arrayContaining(['shelf_tomato', 'shelf_corn', 'shelf_egg']));
    expect(s.unlocked).not.toContain('shelf_milk');
    expect(s.stalls.shelf_tomato).toEqual(['tomato', 'tomato']);
    expect(BALANCE.zones[s.zoneIndex].id).toBe('blender');
    const w = new World(s);
    expect(w.stalls.get('corn')!.items).toEqual(['corn']);
  });

  it('rejects garbage', () => {
    expect(deserialize('not json')).toBeNull();
    expect(migrate({ v: 2, money: 'lots' })).toBeNull();
  });
});

describe('start', () => {
  it('gives money for exactly one plot and one stall', () => {
    const s = newState(0);
    expect(s.unlocked).toEqual(['register']);
    expect(BALANCE.zones[0].id).toBe('plot_tomato');
    expect(BALANCE.zones[1].id).toBe('shelf_tomato');
    expect(s.money).toBe(BALANCE.zones[0].cost + BALANCE.zones[1].cost);
  });

  it('pours money into a zone gradually and keeps partial payments', () => {
    const s = newState(0);
    const z = BALANCE.zones[0];
    s.money = Math.floor(z.cost / 2);
    const w = new World(s);
    const r = w.zoneRect(z);
    w.player.x = r.x; w.player.z = r.z;
    for (let i = 0; i < 60 * 3; i++) w.step(1 / 60);
    expect(s.money).toBe(0);
    expect(s.zonePaid).toBe(Math.floor(z.cost / 2));
    expect(s.zoneIndex).toBe(0);
    s.money = 100;
    for (let i = 0; i < 60 * 3; i++) w.step(1 / 60);
    expect(s.zoneIndex).toBe(1);
    expect(s.zonePaid).toBe(0);
    expect(s.money).toBe(100 - (z.cost - Math.floor(z.cost / 2)));
  });
});

describe('animals', () => {
  it('stop producing when hungry and eat crops from the player stack', () => {
    const s = newState(0);
    s.unlocked.push('plot_tomato', 'shelf_tomato', 'plot_corn', 'coop');
    s.producers.coop = { stock: 0, t: 0, food: 0 };
    const w = new World(s);
    const coop = w.producers.get('coop')!;
    w.player.x = -14; w.player.z = 14;
    for (let i = 0; i < 60 * 30; i++) w.step(1 / 60);
    expect(coop.stock).toBe(0);
    // Tomatoes are not chicken food; corn is.
    w.player.stack = ['tomato', 'corn'];
    const tr = w.trough(coop);
    w.player.x = tr.x; w.player.z = tr.z;
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    expect(w.player.stack).toEqual(['tomato']);
    expect(coop.food).toBe(BALANCE.producers.coop.perFeed);
    w.player.x = -14; w.player.z = 14;
    for (let i = 0; i < 60 * 60; i++) w.step(1 / 60);
    expect(coop.stock).toBe(BALANCE.producers.coop.perFeed);
    expect(coop.food).toBe(0);
  });
});

describe('trash and truck', () => {
  it('throws goods away only while standing at the bin', () => {
    const w = new World(newState(0));
    w.player.stack = ['tomato', 'corn'];
    w.player.x = LAYOUT.trash.x + 0.7; w.player.z = LAYOUT.trash.z;
    for (let i = 0; i < 60 * 2; i++) w.step(1 / 60);
    expect(w.player.stack).toEqual([]);
  });

  it('arrives, takes a bulk order and pays a premium', () => {
    const s = newState(0);
    s.unlocked.push('plot_tomato', 'shelf_tomato', 'plot_corn', 'coop');
    s.tutorial = 4;
    s.zoneIndex = BALANCE.truck.firstAfterZone;
    const w = new World(s);
    w.truckT = 0;
    w.player.x = -14; w.player.z = 14;
    for (let i = 0; i < 60 * 5; i++) w.step(1 / 60);
    const tk = w.truck!;
    expect(tk.state).toBe('waiting');
    const before = s.money;
    const need: ItemId[] = tk.items.flatMap((i) => Array(tk.order[i]).fill(i));
    w.player.x = tk.x; w.player.z = tk.z + LAYOUT.truck.d / 2 + 0.5;
    for (const item of need) { w.player.stack = [item]; for (let i = 0; i < 20; i++) w.step(1 / 60); }
    expect(tk.done).toBe(true);
    expect(s.money).toBe(before + truckReward(w, tk));
    expect(truckReward(w, tk)).toBeGreaterThan(need.reduce((n, i) => n + BALANCE.items[i].price, 0));
  });
});

describe('quests', () => {
  it('start after onboarding, track progress and pay once on claim', () => {
    const s = newState(0);
    s.unlocked.push('plot_tomato', 'shelf_tomato');
    const w = new World(s);
    w.step(1 / 60);
    expect(s.quest).toBeNull();
    s.tutorial = 4;
    s.zoneIndex = BALANCE.quests.firstAfterZone;
    w.step(1 / 60);
    expect(s.quest).not.toBeNull();
    s.quest = { kind: 'upgrade', goal: 1, progress: 0, reward: 50 };
    expect(claimQuest(w)).toBe(0);
    s.money = 1000;
    w.buyUpgrade(lines.playerStack);
    const before = s.money;
    expect(claimQuest(w)).toBe(50);
    expect(s.money).toBe(before + 50);
    expect(s.questsDone).toBe(1);
    expect(s.quest).not.toBeNull();
  });
});

describe('farm life', () => {
  it('a golden unit is cashed in at ten times its price', () => {
    const s = newState(0);
    s.unlocked.push('plot_tomato', 'shelf_tomato');
    s.producers.plot_tomato = { stock: 1, t: 0, golden: 1 };
    const w = new World(s);
    const p = w.producers.get('plot_tomato')!;
    const before = s.money;
    w.player.x = p.rect.x; w.player.z = p.rect.z + p.rect.d / 2 + 0.3;
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    expect(p.golden).toBe(0);
    expect(s.money - before).toBe(BALANCE.items.tomato.price * BALANCE.golden.mult);
    expect(s.analytics.golden).toBe(1);
  });

  it('rain speeds up crops, and seasonal crops rest out of season', () => {
    const w = new World(newState(0));
    const plot = w.producers.get('plot_tomato')!;
    const coop = w.producers.get('coop')!;
    w.weather = 'rain'; w.season = 'summer';
    expect(w.growMult(plot)).toBe(BALANCE.weather.rainGrow);
    expect(w.growMult(coop)).toBe(1);
    w.season = 'winter';
    expect(w.growMult(plot)).toBe(1); // snow does not water
    const patch = w.producers.get('patch')!;
    expect(w.growMult(patch)).toBe(0);
    w.season = 'autumn';
    expect(w.growMult(patch)).toBeGreaterThan(0);
    w.season = 'summer';
    expect(w.machineActive(w.machines.get('gingerhouse')!)).toBe(false);
  });

  it('a pest eats the crop unless chased away', () => {
    const s = newState(0);
    s.unlocked.push('plot_tomato', 'shelf_tomato');
    s.tutorial = 4; s.zoneIndex = BALANCE.pests.fromZone;
    s.producers.plot_tomato = { stock: 3, t: 0 };
    const w = new World(s);
    w.player.x = 14; w.player.z = 14;
    w.pestT = 0;
    w.step(1 / 60);
    expect(w.pest).not.toBeNull();
    for (let i = 0; i < 60 * (BALANCE.pests.eatTime + 6); i++) w.step(1 / 60);
    expect(w.producers.get('plot_tomato')!.stock).toBeLessThan(3);
    // Next one is chased off.
    w.pest = null; w.pestT = 0;
    w.producers.get('plot_tomato')!.stock = 3;
    w.step(1 / 60);
    const pest = w.pest!;
    w.player.x = pest.tx; w.player.z = pest.tz;
    for (let i = 0; i < 60 * 4; i++) w.step(1 / 60);
    expect(pest.state).toBe('fleeing');
    expect(s.analytics.pests).toBe(1);
  });

  it('board orders pay crystals when filled', () => {
    const s = newState(0);
    s.unlocked.push('plot_tomato', 'shelf_tomato', 'board');
    s.orders = [{ item: 'tomato', qty: 2, got: 0, time: 100, max: 100, crystals: 2, coins: 30 }];
    const w = new World(s);
    const b = LAYOUT.entities.board;
    w.player.x = b.x; w.player.z = b.z + b.d / 2 + 0.4;
    w.player.stack = ['tomato', 'tomato'];
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(s.orders.find((o) => o.item === 'tomato')).toBeUndefined();
    expect(s.crystals).toBe(2);
    expect(s.analytics.orders).toBe(1);
  });

  it('fridges, the fair and decor raise prices and the flow', async () => {
    const { buyDecor, buyFridge } = await import('../src/game/extras');
    const s = newState(0);
    s.unlocked.push('plot_tomato', 'shelf_tomato', 'shelf_milk');
    s.zoneIndex = 8;
    s.money = 1e6;
    const w = new World(s);
    const base = itemPrice(s, 'milk');
    expect(buyFridge(w, 'milk')).toBe(true);
    expect(itemPrice(s, 'milk')).toBe(Math.round(BALANCE.items.milk.price * BALANCE.fridges.priceMult));
    expect(itemPrice(s, 'milk')).toBeGreaterThan(base);
    const flow = customerInterval(s);
    expect(buyDecor(w, 'fountain')).toBe(true);
    expect(customerInterval(s)).toBeLessThan(flow);
    s.crystalUps.fair = 1;
    expect(itemPrice(s, 'tomato')).toBe(Math.round(BALANCE.items.tomato.price * (1 + BALANCE.crystalShop.fairStep)));
  });

  it('moving to a new farm keeps crystals and raises income for good', async () => {
    const { prestigeState } = await import('../src/game/state');
    const s = newState(0);
    s.money = 99999; s.crystals = 7; s.zoneIndex = 30; s.achievements = ['first_golden'];
    const n = prestigeState(s);
    expect(n.money).toBe(newState(0).money);
    expect(n.zoneIndex).toBe(0);
    expect(n.prestige).toBe(1);
    expect(n.crystals).toBe(7 + BALANCE.prestige.crystals);
    expect(n.achievements).toEqual(['first_golden']);
    n.unlocked.push('plot_tomato', 'shelf_tomato');
    const fresh = newState(0); fresh.unlocked.push('plot_tomato', 'shelf_tomato');
    expect(incomePerSec(n)).toBeCloseTo(incomePerSec(fresh) * (1 + BALANCE.prestige.step), 5);
  });

  it('migrates v5 saves to the latest version with the new fields', () => {
    const v5 = { v: 5, money: 666, zoneIndex: 12, unlocked: ['register', 'plot_tomato', 'shelf_tomato'], helpers: [] };
    const s = migrate(v5)!;
    expect(s.v).toBe(BALANCE.save.schemaVersion);
    expect(s.cards).toEqual([]);
    expect(s.look.hat).toBe("cap");
    expect(s.crystals).toBe(0);
    expect(s.orders).toEqual([]);
    expect(s.fridges).toEqual([]);
    expect(BALANCE.zones[s.zoneIndex]).toBeDefined();
  });
});

describe('new farm features', () => {
  const unlockAll = (w: World) => { for (const z of BALANCE.zones) for (const u of z.unlocks) if (!w.s.unlocked.includes(u)) w.s.unlocked.push(u); w.s.zoneIndex = BALANCE.zones.length; w.s.tutorial = 4; };

  it('market day doubles the price of one category', () => {
    const s = newState(0);
    const base = itemPrice(s, 'tomato');
    s.active.bazaar_veg = 30;
    expect(itemPrice(s, 'tomato')).toBe(base * BALANCE.bazaar.mult);
    expect(itemPrice(s, 'egg')).toBe(Math.round(BALANCE.items.egg.price));
  });

  it('greenhouse grows pumpkins out of season; bees speed up strawberries', () => {
    const w = new World(newState(0));
    unlockAll(w);
    w.season = 'spring';
    w.weather = 'sun';
    const patch = w.producers.get('patch')!;
    expect(w.growMult(patch)).toBeCloseTo(BALANCE.greenhouse.offSeason * BALANCE.greenhouse.growMult, 5);
    expect(w.growMult(w.producers.get('plot_strawberry')!)).toBeCloseTo(BALANCE.greenhouse.growMult * BALANCE.bees.mult, 5);
    w.s.unlocked = w.s.unlocked.filter((u) => u !== 'greenhouse');
    expect(w.growMult(patch)).toBe(0);
  });

  it('capacity upgrade lets a workshop take more input', () => {
    const w = new World(newState(0));
    unlockAll(w);
    w.s.upgrades['mcap.fryer'] = 2;
    w.step(1 / 60);
    const m = w.machines.get('fryer')!;
    expect(m.inCap).toBe(BALANCE.machines.fryer.inputCap + 4);
    expect(m.outCap).toBe(BALANCE.machines.fryer.outputCap + 4);
  });

  it('a harvest contest pays crystals and a cup', () => {
    const w = new World(newState(0));
    unlockAll(w);
    w.s.contest = { item: 'tomato', goal: 2, progress: 1, time: 100 };
    const p = w.producers.get('plot_tomato')!;
    p.stock = 3; p.golden = 0;
    w.player.x = p.rect.x; w.player.z = p.rect.z;
    for (let i = 0; i < 30 && w.s.contest; i++) w.step(1 / 60);
    expect(w.s.contest).toBeNull();
    expect(w.s.trophies).toBe(1);
    expect(w.s.crystals).toBe(BALANCE.contest.crystals);
  });

  it('every other visit after the threshold is a courier with a mixed order and a bigger premium', () => {
    const w = new World(newState(0));
    unlockAll(w);
    w.truckT = 0;
    w.truckVisits = BALANCE.courier.every - 1;
    w.step(1 / 60);
    const tk = w.truck!;
    expect(tk.courier).toBe(true);
    expect(tk.items.length).toBeGreaterThanOrEqual(2);
    const plain = tk.items.reduce((n, i) => n + itemPrice(w.s, i) * tk.order[i]!, 0);
    expect(truckReward(w, tk)).toBe(Math.round(plain * BALANCE.courier.bonus * w.incomeMult));
  });

  it('wardrobe buys with crystals and wears', async () => {
    const { useCosmetic } = await import('../src/game/features');
    const w = new World(newState(0));
    expect(useCosmetic(w, 'hat', 'crown')).toBe(false);
    w.s.crystals = 20;
    expect(useCosmetic(w, 'hat', 'crown')).toBe(true);
    expect(w.s.crystals).toBe(20 - BALANCE.cosmetics.hat.crown);
    expect(w.s.look.hat).toBe('crown');
    expect(useCosmetic(w, 'hat', 'cap')).toBe(true);
    expect(useCosmetic(w, 'hat', 'crown')).toBe(true);
    expect(w.s.crystals).toBe(20 - BALANCE.cosmetics.hat.crown);
  });
});

describe('shelf capacity', () => {
  it('each level adds places, stops at the cap, and later shelves cost more', () => {
    const w = new World(newState(0));
    w.s.unlocked.push('plot_tomato', 'shelf_tomato');
    w.s.money = 1e9;
    const line = lines.stallCap('shelf_tomato');
    const st = w.stalls.get('tomato')!;
    expect(st.slots).toBe(BALANCE.stalls.slots);
    for (let i = 0; i < BALANCE.stalls.capMaxLevel; i++) expect(w.buyUpgrade(line)).toBe(true);
    expect(w.buyUpgrade(line)).toBe(false);
    w.step(1 / 60);
    expect(st.slots).toBe(BALANCE.stalls.slots + BALANCE.stalls.capStep * BALANCE.stalls.capMaxLevel);
    expect(st.accepts('tomato')).toBe(true);
    expect(upgradeCost(lines.stallCap('shelf_burger'), 0)).toBeGreaterThan(upgradeCost(line, 0));
  });
});

describe('helper paths', () => {
  it('the operator gets out of the gap between the oven and the bakery', () => {
    const w = new World(newState(0));
    for (const z of BALANCE.zones) for (const u of z.unlocks) if (!w.s.unlocked.includes(u)) w.s.unlocked.push(u);
    w.s.zoneIndex = BALANCE.zones.length; w.s.tutorial = 4;
    w.spawnHelper('operator', true);
    const op = w.helpers.find((h) => h.role === 'operator')!;
    const bakery = w.machines.get('bakery')!;
    bakery.out = 4;
    // Where it used to get stuck: between the two machines, west of the bakery tray.
    op.x = -13.4; op.z = 9.2;
    let reached = false;
    for (let i = 0; i < 60 * 20 && !reached; i++) {
      w.step(1 / 60);
      w.events.length = 0;
      if (Math.hypot(op.x - bakery.tray.x, op.z - bakery.tray.z) < 1.2 || op.stack.length) reached = true;
    }
    expect(reached).toBe(true);
  });
});
