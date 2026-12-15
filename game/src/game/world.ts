import {
  BALANCE, ItemId, LAYOUT, MACHINE_TYPES, MachineType, PRODUCER_TYPES, ProducerType, Role, Season, Vec2, Weather, ZoneDef,
} from '../config';
import { Actor, Customer, CustomerKind, Helper, Machine, Pest, Pet, Producer, Rect, Register, Stall, distToRect } from './entities';
import { checkAchievements, deliverToBoard, isSnow, seasonAt, updateBoard, updatePests, updatePet, updateWeather } from './extras';
import * as eco from './economy';
import { SaveState } from './state';
import { updateCustomers } from './customers';
import { updateHelpers } from './helpers';
import { ensureQuest, questProgress } from './quests';
import { contestProgress, updateBazaar, updateContest } from './features';
import { Truck, updateTruck } from './truck';

export type GameEvent =
  | { type: 'collect'; item: ItemId; x: number; z: number; stack: number; actor: Actor }
  | { type: 'fly'; item: ItemId; from: Vec2; to: Vec2; fromY: number; toY: number }
  | { type: 'sale'; amount: number; tip: number; combo: number; x: number; z: number; kind: CustomerKind }
  | { type: 'comboLost'; combo: number; x: number; z: number }
  | { type: 'questReady' }
  | { type: 'questClaim'; amount: number }
  | { type: 'cash'; amount: number; x: number; z: number; fromPet?: boolean }
  | { type: 'zone'; id: string; x: number; z: number }
  | { type: 'hire'; role: Role }
  | { type: 'upgrade'; key: string }
  | { type: 'customerLeft'; x: number; z: number; happy: boolean }
  | { type: 'craft'; machine: MachineType }
  | { type: 'feed'; producer: ProducerType; item: ItemId }
  | { type: 'drop'; target: 'stall' | 'machine' | 'truck' | 'board'; actor: Actor; n: number }
  | { type: 'trash'; item: ItemId; x: number; z: number }
  | { type: 'hungry'; producer: ProducerType }
  | { type: 'truckArrive'; courier: boolean }
  | { type: 'truckDone'; amount: number; x: number; z: number; courier: boolean; crystals: number }
  | { type: 'truckLeft'; x: number; z: number; courier: boolean }
  | { type: 'bazaar'; cat: import('../config').Category }
  | { type: 'contestStart'; item: ItemId; goal: number }
  | { type: 'contestWin'; item: ItemId; crystals: number }
  | { type: 'contestLost'; item: ItemId }
  | { type: 'card'; id: string; icon: string; x: number; z: number; crystals: number }
  | { type: 'look' }
  | { type: 'golden'; item: ItemId; amount: number; x: number; z: number; actor: Actor }
  | { type: 'goldenGrown'; producer: ProducerType }
  | { type: 'weather'; weather: Weather }
  | { type: 'season'; season: Season }
  | { type: 'pestArrive'; kind: 'crow' | 'rabbit'; x: number; z: number }
  | { type: 'pestScared'; kind: 'crow' | 'rabbit'; x: number; z: number }
  | { type: 'pestAte'; kind: 'crow' | 'rabbit'; x: number; z: number; lost: number }
  | { type: 'petGrab'; x: number; z: number }
  | { type: 'orderNew' }
  | { type: 'orderExpired'; item: ItemId }
  | { type: 'orderDone'; crystals: number; coins: number; x: number; z: number }
  | { type: 'achievement'; id: string }
  | { type: 'achievementReady'; id: string }
  | { type: 'special'; kind: CustomerKind; x: number; z: number };

const SOLID_KINDS = new Set(['stall', 'machine', 'register']);

export class World {
  readonly producers = new Map<ProducerType, Producer>();
  readonly machines = new Map<MachineType, Machine>();
  readonly stalls = new Map<ItemId, Stall>();
  readonly register: Register;
  readonly player: Actor;
  customers: Customer[] = [];
  helpers: Helper[] = [];
  events: GameEvent[] = [];
  /** Sim time when each entity id was built, for the pop-in animation. */
  appearAt: Record<string, number> = {};
  time = 0;
  spawnT: number;
  zoneDwell = 0;
  /** True while money is being poured from the player into the current zone. */
  paying = false;
  private payCarry = 0;
  truck: Truck | null = null;
  truckT: number = BALANCE.truck.firstDelay;
  private trashT = 0;
  weather: Weather = 'sun';
  weatherT = 40;
  season: Season;
  pest: Pest | null = null;
  pestT: number = BALANCE.pests.minInterval * 0.6;
  pet: Pet | null = null;
  boardT = 2;
  bazaarT: number = BALANCE.bazaar.firstDelay;
  contestT: number = BALANCE.contest.firstDelay;
  /** Wholesale visits so far; every few is a bike courier. */
  truckVisits = 0;
  /** Coins earned per second over the last 30 s, for the HUD. */
  private earnBuckets: number[] = new Array(30).fill(0);
  private earnSec = 0;
  /** Achievements already announced this session. */
  announced = new Set<string>();
  input = { x: 0, z: 0 };
  sinceLastPurchase = 0;
  lastSaleAt = -999;
  maxCustomers: number = BALANCE.customers.maxOnScreen;

  constructor(public s: SaveState) {
    for (const p of PRODUCER_TYPES) {
      const pr = new Producer(p, LAYOUT.entities[p]);
      const sv = s.producers[p];
      if (sv) { pr.stock = sv.stock; pr.t = sv.t; pr.food = sv.food ?? (pr.isAnimal ? pr.def.perFeed! * 2 : 0); pr.golden = Math.min(pr.stock, sv.golden ?? 0); }
      this.producers.set(p, pr);
    }
    for (const m of MACHINE_TYPES) {
      const mc = new Machine(m, LAYOUT.entities[m]);
      const sv = s.machines[m];
      if (sv) { mc.inp = { ...sv.inp }; mc.out = sv.out; mc.t = sv.t; }
      this.machines.set(m, mc);
    }
    for (const id of Object.keys(LAYOUT.entities)) {
      const l = LAYOUT.entities[id];
      if (l.kind !== 'stall') continue;
      const st = new Stall(id, l.item!, l);
      st.slots = eco.stallSlots(s, id);
      st.items = (s.stalls[id] ?? []).filter((i) => i === l.item).slice(0, st.slots);
      this.stalls.set(l.item!, st);
    }
    // Zones whose buildings a save already owns (e.g. after a layout change) are skipped.
    while (this.currentZone && this.currentZone.unlocks.length && this.currentZone.unlocks.every((u) => this.isUnlocked(u))) s.zoneIndex++;
    this.register = new Register(LAYOUT.entities.register);
    this.register.pile = s.register;
    this.player = new Actor(LAYOUT.playerStart);
    this.player.stack = [...s.playerStack];
    for (const r of s.helpers) this.spawnHelper(r, false);
    this.spawnT = BALANCE.customers.firstDelay;
    this.season = seasonAt(s.playTime);
    // Achievements reached before this session are not announced again.
    for (const a of BALANCE.achievements) if ((s.analytics[a.stat] ?? 0) >= a.goal) this.announced.add(a.id);
  }

  // ---------- queries ----------
  isUnlocked(id: string) { return this.s.unlocked.includes(id); }
  get speedMult() { return (this.s.active.superSpeed ?? 0) > 0 ? BALANCE.bonuses.superSpeed.mult : 1; }
  get incomeMult() { return ((this.s.active.income2x ?? 0) > 0 ? 2 : 1) * eco.prestigeMult(this.s); }
  /** The meadow up north opens with the fishing pier. */
  get bounds() {
    const b = LAYOUT.bounds;
    return this.isUnlocked('pier') ? { ...b, maxZ: LAYOUT.northMaxZ } : b;
  }
  /** Sunny days bring shoppers faster. */
  get flowMult() { return this.weather === 'sun' ? BALANCE.weather.sunFlow : 1; }
  /** Growth speed: rain helps crops; seasonal crops grow only in their season. */
  growMult(p: Producer): number {
    const gh = this.isUnlocked('greenhouse');
    let m = 1;
    // The greenhouse keeps seasonal crops going year-round, only slower.
    if (p.def.season && p.def.season !== this.season) { if (!gh || !p.def.plant) return 0; m = BALANCE.greenhouse.offSeason; }
    if (p.def.plant && this.weather === 'rain' && !isSnow(this)) m *= BALANCE.weather.rainGrow;
    if (p.def.plant && gh) m *= BALANCE.greenhouse.growMult;
    if (this.isUnlocked('apiary') && BALANCE.bees.pollinates.includes(p.id)) m *= BALANCE.bees.mult;
    return m;
  }
  machineActive(m: Machine): boolean { return !m.def.season || m.def.season === this.season; }
  /** Seasonal goods are wanted only in season, or while some are still on the shelf. */
  inSeason(item: ItemId): boolean {
    for (const p of this.producers.values()) if (p.def.product === item && p.def.season) return p.def.season === this.season || (p.def.plant === true && this.isUnlocked('greenhouse'));
    for (const m of this.machines.values()) if (m.def.output === item && m.def.season) return m.def.season === this.season;
    return true;
  }
  get currentZone(): ZoneDef | null { return BALANCE.zones[this.s.zoneIndex] ?? null; }
  /** What is still owed on the current zone after partial payments. */
  get zoneLeft(): number { const z = this.currentZone; return z ? Math.max(0, z.cost - this.s.zonePaid) : 0; }
  get nextZone(): ZoneDef | null { return BALANCE.zones[this.s.zoneIndex + 1] ?? null; }
  hasRole(r: Role) { return this.helpers.some((h) => h.role === r && !h.temp); }

  zoneRect(z: ZoneDef): Rect {
    const f = LAYOUT.zoneFrames[z.id];
    if (f) return f;
    const e = LAYOUT.entities[z.unlocks[0]];
    return { x: e.x, z: e.z, w: e.w + 0.3, d: e.d + 0.3 };
  }

  /** Items the market can currently sell: a source and a stall are both built. */
  sellableItems(): ItemId[] {
    const out: ItemId[] = [];
    const ok = (item: ItemId) => { const st = this.unlockedStall(item); return !!st && (this.inSeason(item) || st.items.length > 0); };
    for (const p of this.producers.values()) if (this.isUnlocked(p.id) && ok(p.def.product)) out.push(p.def.product);
    for (const m of this.machines.values()) if (this.isUnlocked(m.id) && ok(m.def.output)) out.push(m.def.output);
    return out;
  }

  hasOutlet(item: ItemId): boolean {
    if (this.unlockedStall(item)) return true;
    for (const m of this.machines.values()) if (this.isUnlocked(m.id) && m.def.inputs[item] !== undefined) return true;
    for (const p of this.producers.values()) if (this.isUnlocked(p.id) && p.def.feed?.includes(item)) return true;
    // A waiting wholesale truck and the notice board take goods the market cannot sell yet.
    if (this.truck?.wants(item)) return true;
    if (this.isUnlocked('board') && this.s.orders.some((o) => o.item === item && o.got < o.qty)) return true;
    return false;
  }

  unlockedStall(item: ItemId): Stall | null {
    const st = this.stalls.get(item);
    return st && this.isUnlocked(st.id) ? st : null;
  }

  // ---------- simulation ----------
  step(dt: number) {
    this.time += dt;
    this.s.playTime += dt;
    this.sinceLastPurchase += dt;
    for (const k of Object.keys(this.s.active)) {
      this.s.active[k] -= dt;
      if (this.s.active[k] <= 0) delete this.s.active[k];
    }
    this.updateProducers(dt);
    this.updateMachines(dt);
    this.updatePlayer(dt);
    updateCustomers(this, dt);
    updateHelpers(this, dt);
    this.separate();
    this.updateZone(dt);
    updateTruck(this, dt);
    updateWeather(this, dt);
    updatePests(this, dt);
    updatePet(this, dt);
    updateBoard(this, dt);
    updateBazaar(this, dt);
    updateContest(this, dt);
    this.earnSec += dt;
    if (this.earnSec >= 1) { this.earnSec -= 1; this.earnBuckets.unshift(0); this.earnBuckets.length = 30; }
    ensureQuest(this);
    checkAchievements(this);
  }

  private updateProducers(dt: number) {
    for (const p of this.producers.values()) {
      if (!this.isUnlocked(p.id) || p.stock >= p.def.cap) { if (p.stock >= p.def.cap) p.t = 0; continue; }
      // Hungry animals stop producing until someone fills their trough.
      if (p.hungry) continue;
      const grow = this.growMult(p);
      if (grow <= 0) continue;
      p.t += dt * grow;
      const cycle = eco.producerCycle(this.s, p.id);
      if (p.t >= cycle) {
        p.t -= cycle;
        p.stock++;
        const gold = (this.s.crystalUps.goldTouch ?? 0) > 0 ? BALANCE.golden.goldTouchChance : BALANCE.golden.chance;
        if (Math.random() < gold) { p.golden++; this.events.push({ type: 'goldenGrown', producer: p.id }); }
        if (p.isAnimal && --p.food <= 0) this.events.push({ type: 'hungry', producer: p.id });
      }
    }
  }

  private updateMachines(dt: number) {
    for (const st of this.stalls.values()) st.slots = eco.stallSlots(this.s, st.id);
    for (const m of this.machines.values()) {
      if (!this.isUnlocked(m.id)) continue;
      m.inCap = eco.machineInputCap(this.s, m.id);
      m.outCap = eco.machineOutputCap(this.s, m.id);
      m.working = m.canWork() && this.machineActive(m);
      if (!m.working) { m.t = 0; continue; }
      m.t += dt;
      if (m.t >= eco.machineCycle(this.s, m.id)) {
        m.t = 0;
        for (const k in m.def.inputs) {
          const item = k as ItemId;
          m.inp[item] = (m.inp[item] ?? 0) - m.def.inputs[item]!;
        }
        m.out++;
        this.events.push({ type: 'craft', machine: m.id });
      }
    }
  }

  private updatePlayer(dt: number) {
    const p = this.player;
    p.px = p.x; p.pz = p.z;
    const len = Math.hypot(this.input.x, this.input.z);
    if (len > 0.05) {
      const speed = eco.playerSpeed(this.s) * this.speedMult * Math.min(1.45, len);
      p.x += (this.input.x / len) * speed * dt;
      p.z += (this.input.z / len) * speed * dt;
      p.dirX = this.input.x / len; p.dirZ = this.input.z / len;
      p.moving = true;
    } else {
      p.moving = false;
    }
    this.transfer(p, eco.playerStackCap(this.s), dt, null);
    if (p.transferT >= BALANCE.player.transferInterval / this.speedMult && deliverToBoard(this)) p.transferT = 0;
    // Money on the register flies to the player.
    if (this.register.pile > 0 && distToRect(p.x, p.z, this.register.rect) < 1.1) this.collectCash(p);
    this.updateTrash(dt);
  }

  /** Standing still at the bin throws goods away one by one, top of the stack first. */
  private updateTrash(dt: number) {
    const p = this.player;
    const near = distToRect(p.x, p.z, LAYOUT.trash) < BALANCE.player.pickupRadius;
    if (!near || p.moving || !p.stack.length) { this.trashT = 0; return; }
    this.trashT += dt;
    if (this.trashT < BALANCE.trashDwell) return;
    this.trashT = BALANCE.trashDwell - BALANCE.player.transferInterval * 1.5;
    const item = p.stack.pop()!;
    this.fly(item, p, 1.0 + p.stack.length * 0.22, LAYOUT.trash, 0.7);
    this.events.push({ type: 'trash', item, x: LAYOUT.trash.x, z: LAYOUT.trash.z });
    this.bumpStat('trash');
  }

  collectCash(by: Actor) {
    const amount = this.register.pile;
    if (amount <= 0) return;
    this.register.pile = 0;
    this.addMoney(amount);
    this.events.push({ type: 'cash', amount, x: by.x, z: by.z });
    if (this.s.tutorial === 3) this.s.tutorial = 4;
  }

  addMoney(n: number) {
    this.s.money += n;
    this.s.totalEarned += n;
    this.earnBuckets[0] += n;
  }

  /** Real income over the last 30 seconds. */
  get incomeRate(): number {
    const secs = Math.min(30, Math.max(5, this.time));
    return this.earnBuckets.reduce((a, b) => a + b, 0) / secs;
  }

  /**
   * Automatic contact transfers shared by the player and helpers.
   * `allowed` limits what a helper does; null means everything (the player).
   */
  transfer(a: Actor, cap: number, dt: number, allowed: { stalls?: boolean; machines?: boolean; trays?: boolean; producers?: boolean; feed?: boolean; only?: ItemId | null } | null) {
    a.transferT += dt;
    const interval = BALANCE.player.transferInterval / this.speedMult;
    if (a.transferT < interval) return;
    const r = BALANCE.player.pickupRadius;
    const can = (k: 'stalls' | 'machines' | 'trays' | 'producers' | 'feed') => !allowed || allowed[k];

    // Feed animals from the stack: crops go into the trough of a pen the actor touches.
    if (can('feed') && a.stack.length) {
      for (const p of this.producers.values()) {
        if (!this.isUnlocked(p.id) || !p.isAnimal || distToRect(a.x, a.z, p.rect) > r) continue;
        const idx = a.topIndexOf((i) => p.eats(i));
        if (idx < 0) continue;
        const item = a.stack.splice(idx, 1)[0];
        p.food += p.def.perFeed!;
        a.transferT = 0;
        this.fly(item, a, 1.0 + a.stack.length * 0.22, this.trough(p), 0.35);
        this.events.push({ type: 'feed', producer: p.id, item });
        if (a === this.player) this.bumpStat('feed');
        this.bumpStat(`feed_${p.id}`);
        return;
      }
    }

    // Drop onto stalls.
    if (can('stalls') && a.stack.length) {
      for (const st of this.stalls.values()) {
        if (!this.isUnlocked(st.id) || distToRect(a.x, a.z, st.rect) > r) continue;
        const idx = a.topIndexOf((i) => st.accepts(i));
        if (idx < 0) continue;
        const item = a.stack.splice(idx, 1)[0];
        st.items.push(item);
        a.transferT = 0;
        this.fly(item, a, 1.0 + a.stack.length * 0.22, { x: st.rect.x, z: st.rect.z }, 1.0);
        this.events.push({ type: 'drop', target: 'stall', actor: a, n: st.items.length });
        if (this.s.tutorial === 2 && a === this.player) this.s.tutorial = 3;
        this.bumpStat('drop');
        return;
      }
    }
    // Load machines.
    if (can('machines') && a.stack.length) {
      for (const m of this.machines.values()) {
        if (!this.isUnlocked(m.id) || distToRect(a.x, a.z, m.rect) > r) continue;
        const idx = a.topIndexOf((i) => m.needs(i));
        if (idx < 0) continue;
        const item = a.stack.splice(idx, 1)[0];
        m.inp[item] = (m.inp[item] ?? 0) + 1;
        a.transferT = 0;
        this.fly(item, a, 1.0 + a.stack.length * 0.22, m.rect, 1.4);
        this.events.push({ type: 'drop', target: 'machine', actor: a, n: m.inp[item]! });
        return;
      }
    }
    // Load the wholesale truck (the player only).
    const tk = this.truck;
    if (!allowed && tk && tk.state === 'waiting' && a.stack.length && distToRect(a.x, a.z, tk.rect) < r) {
      const idx = a.topIndexOf((i) => tk.wants(i));
      if (idx >= 0) {
        const item = a.stack.splice(idx, 1)[0];
        tk.got[item] = (tk.got[item] ?? 0) + 1;
        tk.loaded.push(item);
        a.transferT = 0;
        this.fly(item, a, 1.0 + a.stack.length * 0.22, { x: tk.x + 0.5, z: tk.z }, 1.1);
        this.events.push({ type: 'drop', target: 'truck', actor: a, n: tk.loaded.length });
        return;
      }
    }
    if (a.stack.length >= cap) return;
    // Take finished goods from machine trays.
    if (can('trays')) {
      for (const m of this.machines.values()) {
        if (!this.isUnlocked(m.id) || m.out <= 0) continue;
        const tr = m.tray;
        if (Math.hypot(a.x - tr.x, a.z - tr.z) > r + 0.35) continue;
        if (allowed?.only && allowed.only !== m.def.output) continue;
        m.out--;
        a.stack.push(m.def.output);
        a.transferT = 0;
        this.fly(m.def.output, tr, 0.7, a, 1.0 + a.stack.length * 0.22);
        this.events.push({ type: 'collect', item: m.def.output, x: a.x, z: a.z, stack: a.stack.length, actor: a });
        return;
      }
    }
    // Harvest producers.
    if (can('producers')) {
      for (const p of this.producers.values()) {
        if (!this.isUnlocked(p.id) || p.stock <= 0 || distToRect(a.x, a.z, p.rect) > r * 0.6) continue;
        if (allowed?.only && allowed.only !== p.def.product) continue;
        // A golden unit is cashed in on the spot: ten times its price, straight to the wallet.
        if (p.golden > 0) {
          p.golden--;
          p.stock--;
          a.transferT = 0;
          const amount = Math.round(eco.itemPrice(this.s, p.def.product) * BALANCE.golden.mult * this.incomeMult);
          this.addMoney(amount);
          this.bumpStat('golden');
          contestProgress(this, p.def.product);
          this.events.push({ type: 'golden', item: p.def.product, amount, x: p.rect.x, z: p.rect.z, actor: a });
          return;
        }
        // Goods nobody can sell or process yet stay on the farm instead of clogging the stack.
        if (!this.hasOutlet(p.def.product)) continue;
        p.stock--;
        a.stack.push(p.def.product);
        a.transferT = 0;
        this.fly(p.def.product, p.rect, 0.6, a, 1.0 + a.stack.length * 0.22);
        this.events.push({ type: 'collect', item: p.def.product, x: a.x, z: a.z, stack: a.stack.length, actor: a });
        contestProgress(this, p.def.product);
        if (a === this.player) {
          this.bumpStat('collect');
          questProgress(this, 'harvest', 1, p.def.product);
          if (this.s.tutorial === 1) this.s.tutorial = 2;
        }
        return;
      }
    }
  }

  /** Built furniture that blocks walking, as plain rects (without the actor margin). */
  solidRects(): Rect[] {
    const out: Rect[] = [];
    for (const id of Object.keys(LAYOUT.entities)) {
      const e = LAYOUT.entities[id];
      if (SOLID_KINDS.has(e.kind) && this.isUnlocked(id)) out.push(e);
    }
    out.push(...this.extraSolids());
    return out;
  }

  /** The bin, a parked truck and solid decor (the fountain). */
  extraSolids(): Rect[] {
    const out: Rect[] = [{ ...LAYOUT.trash, w: LAYOUT.trash.w * 0.6, d: LAYOUT.trash.d * 0.6 }];
    if (this.truck) out.push(this.truck.rect);
    for (const d of this.s.decor) for (const r of LAYOUT.decor[d]) if (r.solid) out.push(r);
    return out;
  }

  /** Trough position: along the right fence near the front of the pen. */
  trough(p: Producer): Vec2 { return { x: p.rect.x + p.rect.w / 2 - 0.3, z: p.rect.z + p.rect.d / 2 - 0.6 }; }

  /** Some unlocked animal eats this crop and still has room for it. */
  animalWants(item: ItemId): Producer | null {
    for (const p of this.producers.values()) if (this.isUnlocked(p.id) && p.eats(item)) return p;
    return null;
  }

  fly(item: ItemId, from: Vec2, fromY: number, to: Vec2, toY: number) {
    this.events.push({ type: 'fly', item, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, fromY, toY });
  }

  /** Simple push-apart between characters and out of solid furniture; no path finding. */
  private separate() {
    const all: Actor[] = [this.player, ...this.helpers, ...this.customers];
    const R = 0.42;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= R * R || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = (R - d) * 0.5;
        const nx = dx / d, nz = dz / d;
        // The player is not pushed by NPCs, so controls never feel blocked.
        if (a !== this.player) { a.x -= nx * push; a.z -= nz * push; }
        if (b !== this.player) { b.x += nx * push; b.z += nz * push; }
      }
    }
    const b = this.bounds;
    const solids = this.extraSolids();
    for (const a of all) {
      for (const id of Object.keys(LAYOUT.entities)) {
        const e = LAYOUT.entities[id];
        if (!SOLID_KINDS.has(e.kind) || !this.isUnlocked(id)) continue;
        const hx = e.w / 2 + 0.25, hz = e.d / 2 + 0.25;
        const dx = a.x - e.x, dz = a.z - e.z;
        if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
          const ox = hx - Math.abs(dx), oz = hz - Math.abs(dz);
          if (ox < oz) a.x = e.x + Math.sign(dx || 1) * hx; else a.z = e.z + Math.sign(dz || 1) * hz;
        }
      }
      // The bin, a parked truck and the fountain are solid too.
      for (const e of solids) {
        const hx = e.w / 2 + 0.25, hz = e.d / 2 + 0.25;
        const dx = a.x - e.x, dz = a.z - e.z;
        if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
          const ox = hx - Math.abs(dx), oz = hz - Math.abs(dz);
          if (ox < oz) a.x = e.x + Math.sign(dx || 1) * hx; else a.z = e.z + Math.sign(dz || 1) * hz;
        }
      }
      if (a === this.player || a instanceof Helper) {
        a.x = Math.min(Math.max(a.x, b.minX), b.maxX);
        a.z = Math.min(Math.max(a.z, b.minZ), b.maxZ);
      }
    }
  }

  // ---------- zones, hiring, upgrades ----------
  private updateZone(dt: number) {
    const z = this.currentZone;
    if (!z) return;
    this.paying = false;
    const inside = distToRect(this.player.x, this.player.z, this.zoneRect(z)) < 0.2;
    if (!inside) { this.zoneDwell = 0; this.payCarry = 0; return; }
    this.zoneDwell += dt;
    if (this.zoneDwell < BALANCE.zoneDwell) return;
    // Money pours from the player into the zone a bit at a time; partial payments are kept.
    const left = z.cost - this.s.zonePaid;
    const wallet = Math.floor(this.s.money);
    if (left > 0 && wallet > 0) {
      this.payCarry += Math.max(z.cost / BALANCE.zonePayTime, 6) * dt;
      const pay = Math.min(left, wallet, Math.floor(this.payCarry));
      if (pay > 0) {
        this.payCarry -= pay;
        this.s.money -= pay;
        this.s.zonePaid += pay;
      }
      this.paying = true;
    } else {
      this.payCarry = 0;
    }
    if (this.s.zonePaid >= z.cost) this.buyZone(z);
  }

  private buyZone(z: ZoneDef) {
    this.zoneDwell = 0;
    this.payCarry = 0;
    this.paying = false;
    this.s.zonePaid = 0;
    for (const id of z.unlocks) {
      if (!this.s.unlocked.includes(id)) this.s.unlocked.push(id);
      // A new animal arrives with a little feed so it starts producing right away.
      const pr = this.producers.get(id as ProducerType);
      if (pr?.isAnimal) pr.food = Math.max(pr.food, pr.def.perFeed! * 2);
      this.appearAt[id] = this.time;
    }
    if (z.hire) this.spawnHelper(z.hire, true, true);
    this.s.zoneIndex++;
    this.sinceLastPurchase = 0;
    // Onboarding moves on once the first plot and the first stall are both built.
    if (this.s.tutorial === 0 && z.id === 'shelf_tomato') this.s.tutorial = 1;
    const r = this.zoneRect(z);
    this.events.push({ type: 'zone', id: z.id, x: r.x, z: r.z });
    this.bumpStat('zones');
  }

  roleUnlocked(r: Role): boolean {
    const after = BALANCE.helpers.roles[r].unlockAfterZone;
    const idx = BALANCE.zones.findIndex((z) => z.id === after);
    return idx >= 0 && this.s.zoneIndex > idx;
  }

  /** Every helper is hired through its own frame on the map, in zone order. */
  canHire(r: Role) {
    return this.roleUnlocked(r) && !this.hasRole(r) && !BALANCE.zones.some((z) => z.hire === r) && this.s.money >= BALANCE.helpers.roles[r].hireCost;
  }

  hire(r: Role): boolean {
    if (!this.canHire(r)) return false;
    this.s.money -= BALANCE.helpers.roles[r].hireCost;
    this.spawnHelper(r, true, true);
    this.sinceLastPurchase = 0;
    return true;
  }

  spawnHelper(r: Role, persist: boolean, announce = false, temp = false): Helper {
    const idle = LAYOUT.helperIdle[r];
    const h = new Helper(r, temp ? { x: LAYOUT.customerPath.exit.x - 2, z: LAYOUT.customerPath.exit.z } : idle, temp);
    this.helpers.push(h);
    if (persist && !this.s.helpers.includes(r)) this.s.helpers.push(r);
    if (announce) this.events.push({ type: 'hire', role: r });
    return h;
  }

  buyUpgrade(line: eco.UpgradeLine): boolean {
    const lvl = eco.level(this.s, line.key);
    if (eco.isMaxed(lvl, line)) return false;
    const cost = eco.upgradeCost(line, lvl);
    if (this.s.money < cost) return false;
    this.s.money -= cost;
    this.s.upgrades[line.key] = lvl + 1;
    this.sinceLastPurchase = 0;
    this.events.push({ type: 'upgrade', key: line.key });
    this.bumpStat('upgrades');
    questProgress(this, 'upgrade');
    return true;
  }

  bumpStat(k: string) { this.s.analytics[k] = (this.s.analytics[k] ?? 0) + 1; }

  /** Writes the live entity state back into the save object. */
  snapshot(): SaveState {
    const s = this.s;
    for (const p of this.producers.values()) s.producers[p.id] = { stock: p.stock, t: Math.round(p.t * 100) / 100, food: p.food, golden: p.golden };
    for (const m of this.machines.values()) {
      if (this.isUnlocked(m.id)) s.machines[m.id] = { inp: { ...m.inp }, out: m.out, t: Math.round(m.t * 100) / 100 };
    }
    for (const st of this.stalls.values()) s.stalls[st.id] = [...st.items];
    s.register = this.register.pile;
    s.playerStack = [...this.player.stack];
    return s;
  }

  /** Offline: producers refill by timestamps (no simulation). */
  applyOfflineProduction(seconds: number) {
    for (const p of this.producers.values()) {
      if (!this.isUnlocked(p.id) || this.growMult(p) <= 0) continue;
      let add = Math.floor((p.t + seconds) / eco.producerCycle(this.s, p.id));
      add = Math.min(add, p.def.cap - p.stock);
      if (p.isAnimal) { add = Math.max(0, Math.min(add, p.food)); p.food -= add; }
      p.stock = Math.min(p.def.cap, p.stock + add);
    }
  }
}
