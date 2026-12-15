import { BALANCE, EntityLayout, ItemId, MachineDef, MachineType, ProducerDef, ProducerType, Role, Vec2 } from '../config';

export interface Rect { x: number; z: number; w: number; d: number }

export function distToRect(x: number, z: number, r: Rect): number {
  const dx = Math.max(Math.abs(x - r.x) - r.w / 2, 0);
  const dz = Math.max(Math.abs(z - r.z) - r.d / 2, 0);
  return Math.hypot(dx, dz);
}

export function closestOnRect(x: number, z: number, r: Rect, pad: number): Vec2 {
  const hx = r.w / 2 + pad;
  const hz = r.d / 2 + pad;
  let cx = Math.min(Math.max(x, r.x - hx), r.x + hx);
  let cz = Math.min(Math.max(z, r.z - hz), r.z + hz);
  // When inside, snap to the nearest edge so the point is reachable from outside.
  if (Math.abs(cx - r.x) < hx && Math.abs(cz - r.z) < hz) {
    const ex = hx - Math.abs(cx - r.x);
    const ez = hz - Math.abs(cz - r.z);
    if (ex < ez) cx = r.x + Math.sign(cx - r.x || 1) * hx;
    else cz = r.z + Math.sign(cz - r.z || 1) * hz;
  }
  return { x: cx, z: cz };
}

export class Actor {
  x: number; z: number;
  px: number; pz: number;
  dirX = 0; dirZ = 1;
  moving = false;
  stack: ItemId[] = [];
  transferT = 0;
  bob = 0;
  constructor(pos: Vec2) { this.x = this.px = pos.x; this.z = this.pz = pos.z; }

  /** Moves toward a point; returns true on arrival. */
  moveTo(tx: number, tz: number, speed: number, dt: number, arrive = 0.12): boolean {
    const dx = tx - this.x;
    const dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d <= arrive) { this.moving = false; return true; }
    const step = Math.min(d, speed * dt);
    this.x += (dx / d) * step;
    this.z += (dz / d) * step;
    this.dirX = dx / d; this.dirZ = dz / d;
    this.moving = true;
    return d - step <= arrive;
  }

  topIndexOf(pred: (i: ItemId) => boolean): number {
    for (let i = this.stack.length - 1; i >= 0; i--) if (pred(this.stack[i])) return i;
    return -1;
  }
}

export class Producer {
  readonly def: ProducerDef;
  stock = 0;
  t = 0;
  reservedBy: object | null = null;
  /** Products left to make from eaten feed; only animals use it. */
  food = 0;
  /** How many of the ripe units are golden; they are always harvested first. */
  golden = 0;
  constructor(readonly id: ProducerType, readonly rect: EntityLayout) {
    this.def = BALANCE.producers[id];
  }
  get isAnimal(): boolean { return !!this.def.feed?.length; }
  get hungry(): boolean { return this.isAnimal && this.food <= 0; }
  /** Feed units shown as troughs filled, 0..feedCap. */
  get troughs(): number { return this.isAnimal ? Math.ceil(this.food / this.def.perFeed!) : 0; }
  eats(item: ItemId): boolean {
    return this.isAnimal && this.def.feed!.includes(item) && this.food <= (this.def.feedCap! - 1) * this.def.perFeed!;
  }
}

export class Machine {
  readonly def: MachineDef;
  inp: Partial<Record<ItemId, number>> = {};
  out = 0;
  t = 0;
  working = false;
  trayReservedBy: object | null = null;
  /** Current capacities, raised by the capacity upgrade; the world keeps them in sync. */
  inCap: number;
  outCap: number;
  constructor(readonly id: MachineType, readonly rect: EntityLayout) {
    this.def = BALANCE.machines[id];
    this.inCap = this.def.inputCap;
    this.outCap = this.def.outputCap;
  }
  get tray(): Vec2 { return { x: this.rect.trayX!, z: this.rect.trayZ! }; }
  get inputPoint(): Vec2 { return { x: this.rect.x, z: this.rect.z + this.rect.d / 2 + 0.45 }; }
  needs(item: ItemId): boolean {
    const need = this.def.inputs[item];
    return need !== undefined && (this.inp[item] ?? 0) < this.inCap;
  }
  canWork(): boolean {
    if (this.out >= this.outCap) return false;
    for (const k in this.def.inputs) {
      const item = k as ItemId;
      if ((this.inp[item] ?? 0) < this.def.inputs[item]!) return false;
    }
    return true;
  }
}

export class Stall {
  items: ItemId[] = [];
  slots: number;
  reservedBy: object | null = null;
  constructor(readonly id: string, readonly item: ItemId, readonly rect: EntityLayout) {
    this.slots = BALANCE.stalls.slots;
  }
  accepts(item: ItemId) { return item === this.item && this.items.length < this.slots; }
  get front(): Vec2 { return { x: this.rect.x, z: this.rect.z + this.rect.d / 2 + 0.55 }; }
  count(item: ItemId) { let n = 0; for (const i of this.items) if (i === item) n++; return n; }
}

export class Register {
  pile = 0;
  queue: object[] = [];
  constructor(readonly rect: EntityLayout) {}
}

export type HelperState = 'idle' | 'toSource' | 'toDest' | 'leaving';

export class Helper extends Actor {
  state: HelperState = 'idle';
  source: Producer | Machine | null = null;
  sourceItem: ItemId | null = null;
  dest: Vec2 | null = null;
  /** Anti-jam: where we were a moment ago, and a sidestep target while unjamming. */
  jamX = 0; jamZ = 0; jamT = 0;
  detour: Vec2 | null = null;
  detourT = 0;
  /** Corner of an obstacle being walked around; kept until reached so the choice does not flip every frame. */
  corner: Vec2 | null = null;
  cornerT = 0;
  wait = 0;
  wave = 0;
  constructor(readonly role: Role, pos: Vec2, readonly temp = false) { super(pos); }
}

export type CustomerKind = 'normal' | 'gourmet' | 'granny';

export type CustomerState = 'toSlot' | 'shopping' | 'toQueue' | 'queue' | 'leaving';

export class Customer extends Actor {
  state: CustomerState = 'toSlot';
  path: Vec2[] = [];
  stall: Stall | null = null;
  slot = 0;
  want: ItemId = 'tomato';
  count = 1;
  got = 0;
  patience: number;
  maxPatience: number;
  /** Got everything while still patient enough to tip. */
  fast = false;
  takeT = 0;
  checkoutT = 0;
  happy = true;
  kind: CustomerKind = 'normal';
  readonly look: number;
  constructor(pos: Vec2, look: number, patience = BALANCE.customers.patience) {
    super(pos);
    this.patience = this.maxPatience = patience;
    this.look = look;
  }
}

/** A crow or a rabbit after a crop: it eats the ripe goods unless chased off in time. */
export class Pest {
  state: 'coming' | 'eating' | 'fleeing' = 'coming';
  x: number; z: number;
  t: number;
  /** Where on the plot it sits. */
  readonly tx: number; readonly tz: number;
  constructor(readonly kind: 'crow' | 'rabbit', readonly target: Producer, from: Vec2, eatTime: number) {
    this.x = from.x; this.z = from.z;
    this.t = eatTime;
    this.tx = target.rect.x + (Math.random() - 0.5) * target.rect.w * 0.5;
    this.tz = target.rect.z + (Math.random() - 0.5) * target.rect.d * 0.4;
  }
}

/** The farm dog: follows the player and fetches the money from the register. */
export class Pet extends Actor {
  state: 'follow' | 'fetch' | 'return' = 'follow';
  carry = 0;
  /** Short pause after a delivery, so it does not shuttle frantically. */
  rest = 0;
}
