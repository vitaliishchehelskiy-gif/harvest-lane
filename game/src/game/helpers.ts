import { BALANCE, ItemId, LAYOUT, Role, Vec2 } from '../config';
import { Helper, Machine, Producer, Rect, Stall, closestOnRect, distToRect } from './entities';
import * as eco from './economy';
import type { World } from './world';

const H = BALANCE.helpers;

interface Dest { point: Vec2; stall?: Stall; machine?: Machine; feeder?: Producer }

/** A built animal that eats this crop and is running low on feed. */
function hungryFor(w: World, item: ItemId): Producer | null {
  let best: Producer | null = null;
  for (const p of w.producers.values()) {
    if (!w.isUnlocked(p.id) || !p.eats(item) || p.food > p.def.perFeed!) continue;
    if (!best || p.food < best.food) best = p;
  }
  return best;
}

function stackCap(w: World, h: Helper) { return eco.helperStackCap(w.s, h.role); }

/** Does the segment a→b pass through the rect grown by `m` on every side? (slab test) */
function segHitsRect(ax: number, az: number, bx: number, bz: number, r: Rect, m: number): boolean {
  const minX = r.x - r.w / 2 - m, maxX = r.x + r.w / 2 + m, minZ = r.z - r.d / 2 - m, maxZ = r.z + r.d / 2 + m;
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, d, lo, hi] of [[ax, dx, minX, maxX], [az, dz, minZ, maxZ]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let ta = (lo - p) / d, tb = (hi - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * Walk towards a point, stepping around stalls, machines and other furniture:
 * if the straight line is blocked, head for the best free corner of the first blocker.
 */
function walk(w: World, h: Helper, tx: number, tz: number, speed: number, dt: number, arrive?: number): boolean {
  // Jammed between customers, the cashier and furniture: sidestep for a moment.
  if (h.detour) {
    h.detourT -= dt;
    if (h.moveTo(h.detour.x, h.detour.z, speed, dt, 0.1) || h.detourT <= 0) h.detour = null;
    return false;
  }
  h.jamT += dt;
  if (h.jamT >= 1.2) {
    const moved = Math.hypot(h.x - h.jamX, h.z - h.jamZ);
    const far = Math.hypot(tx - h.x, tz - h.z) > (arrive ?? 0.12) + 0.3;
    if (moved < 0.35 && far) {
      // Step sideways to the path, on a random side.
      const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz) || 1, s = Math.random() < 0.5 ? -1 : 1;
      h.detour = { x: h.x + (-dz / d) * s * 1.4 - (dx / d) * 0.4, z: h.z + (dx / d) * s * 1.4 - (dz / d) * 0.4 };
      h.detourT = 0.9;
      h.corner = null;
    }
    h.jamT = 0; h.jamX = h.x; h.jamZ = h.z;
  }
  if (h.corner) {
    h.cornerT -= dt;
    if (h.moveTo(h.corner.x, h.corner.z, speed, dt, 0.05) || h.cornerT <= 0) h.corner = null;
    return false;
  }
  const solids = w.solidRects();
  let best: Rect | null = null, bestD = Infinity, bestMg = 0.3;
  for (const r of solids) {
    // A target right next to this rect is reached by contact, not around it.
    if (distToRect(tx, tz, r) < 0.45) continue;
    // Shrink the margin when already hugging the rect, or every path would count as blocked.
    const mg = Math.min(0.3, distToRect(h.x, h.z, r) - 0.03);
    if (mg <= 0 || !segHitsRect(h.x, h.z, tx, tz, r, mg)) continue;
    const d = Math.hypot(r.x - h.x, r.z - h.z);
    if (d < bestD) { bestD = d; best = r; bestMg = mg; }
  }
  if (best) {
    const m = 0.55;
    let cx = tx, cz = tz, score = Infinity;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = best.x + sx * (best.w / 2 + m), z = best.z + sz * (best.d / 2 + m);
      // Skip the corner we are standing on, and corners hidden behind the rect.
      if (Math.hypot(x - h.x, z - h.z) < 0.2 || segHitsRect(h.x, h.z, x, z, best, bestMg)) continue;
      const sc = Math.hypot(x - h.x, z - h.z) + Math.hypot(tx - x, tz - z);
      if (sc < score) { score = sc; cx = x; cz = z; }
    }
    if (score < Infinity) {
      h.corner = { x: cx, z: cz };
      h.cornerT = Math.hypot(cx - h.x, cz - h.z) / Math.max(speed, 0.1) + 0.5;
      h.moveTo(cx, cz, speed, dt, 0.05);
      return false;
    }
  }
  return h.moveTo(tx, tz, speed, dt, arrive);
}

function release(h: Helper) {
  const src = h.source;
  if (src instanceof Producer && src.reservedBy === h) src.reservedBy = null;
  if (src instanceof Machine && src.trayReservedBy === h) src.trayReservedBy = null;
  h.source = null;
  h.sourceItem = null;
}

function releaseStalls(w: World, h: Helper) {
  for (const st of w.stalls.values()) if (st.reservedBy === h) st.reservedBy = null;
}

function stallFor(w: World, item: ItemId): Stall | null {
  const st = w.unlockedStall(item);
  return st && st.items.length < st.slots ? st : null;
}

function machineFor(w: World, item: ItemId): Machine | null {
  for (const m of w.machines.values()) if (w.isUnlocked(m.id) && m.needs(item)) return m;
  return null;
}

/** Where to bring one item, by role. */
function destFor(w: World, role: Role, item: ItemId): Dest | null {
  // Farmers keep the animals fed first: no feed means no eggs, milk or truffles.
  if (role === 'farmer') {
    const an = hungryFor(w, item);
    if (an) return { point: w.trough(an), feeder: an };
  }
  const st = stallFor(w, item);
  const mc = role === 'seller' ? null : machineFor(w, item);
  const stallLow = st ? st.items.length < st.slots * 0.5 : false;
  const order: (Stall | Machine | null)[] =
    role === 'operator' ? [mc, st] : role === 'farmer' && !stallLow ? [mc, st] : [st, mc];
  for (const o of order) {
    if (o instanceof Stall) return { point: o.front, stall: o };
    if (o instanceof Machine) return { point: o.inputPoint, machine: o };
  }
  return null;
}

function hasOutlet(w: World, role: Role, item: ItemId) { return destFor(w, role, item) !== null; }

function pickSource(w: World, h: Helper): { src: Producer | Machine; item: ItemId } | null {
  const role = h.role;
  const freeProducer = (filter: (p: Producer) => boolean) => {
    let best: Producer | null = null;
    let bestScore = -Infinity;
    for (const p of w.producers.values()) {
      if (!w.isUnlocked(p.id) || p.stock <= 0 || (p.reservedBy && p.reservedBy !== h) || !filter(p)) continue;
      const score = p.stock * 10 - Math.hypot(p.rect.x - h.x, p.rect.z - h.z);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  };
  const freeTray = (filter: (m: Machine) => boolean) => {
    for (const m of w.machines.values()) {
      if (w.isUnlocked(m.id) && m.out > 0 && (!m.trayReservedBy || m.trayReservedBy === h) && filter(m)) return m;
    }
    return null;
  };

  if (role === 'seller') {
    // Priority: the emptiest stall below the refill threshold.
    const low = [...w.stalls.values()]
      .filter((s) => w.isUnlocked(s.id) && (!s.reservedBy || s.reservedBy === h) && s.items.length < s.slots * Math.max(H.refillThreshold, 0.5))
      .sort((a, b) => a.items.length / a.slots - b.items.length / b.slots);
    for (const st of low) {
      const m = freeTray((m) => m.def.output === st.item);
      const p = m ? null : freeProducer((p) => p.def.product === st.item);
      const src = m ?? p;
      if (src) {
        st.reservedBy = h;
        return { src, item: src instanceof Machine ? src.def.output : src.def.product };
      }
    }
    const m = freeTray((m) => stallFor(w, m.def.output) !== null);
    return m ? { src: m, item: m.def.output } : null;
  }

  if (role === 'operator') {
    const m = freeTray((m) => stallFor(w, m.def.output) !== null);
    if (m) return { src: m, item: m.def.output };
    // Then feed the machine that is closest to a full batch.
    for (const mc of w.machines.values()) {
      if (!w.isUnlocked(mc.id)) continue;
      for (const k in mc.def.inputs) {
        const item = k as ItemId;
        if (!mc.needs(item)) continue;
        const p = freeProducer((p) => p.def.product === item);
        if (p) return { src: p, item };
      }
    }
    return null;
  }

  // Farmer (and the temporary helper): a hungry animal first, then whatever has an outlet.
  for (const an of w.producers.values()) {
    if (!w.isUnlocked(an.id) || !an.isAnimal || an.food > an.def.perFeed!) continue;
    const crop = freeProducer((p) => an.def.feed!.includes(p.def.product));
    if (crop) return { src: crop, item: crop.def.product };
  }
  const p = freeProducer((p) => hasOutlet(w, role, p.def.product));
  if (p) return { src: p, item: p.def.product };
  const m = freeTray((m) => stallFor(w, m.def.output) !== null);
  return m ? { src: m, item: m.def.output } : null;
}

function sourcePoint(h: Helper, src: Producer | Machine): Vec2 {
  if (src instanceof Machine) return src.tray;
  return closestOnRect(h.x, h.z, src.rect, 0.15);
}

function plan(w: World, h: Helper) {
  h.corner = null;
  if (h.stack.length) {
    const item = h.stack[h.stack.length - 1];
    const d = destFor(w, h.role, item) ?? h.stack.map((i) => destFor(w, h.role, i)).find(Boolean) ?? null;
    if (d) { h.dest = d.point; h.state = 'toDest'; return; }
  }
  if (h.stack.length < stackCap(w, h)) {
    const s = pickSource(w, h);
    if (s) {
      h.source = s.src;
      h.sourceItem = s.item;
      if (s.src instanceof Producer) s.src.reservedBy = h; else s.src.trayReservedBy = h;
      h.dest = sourcePoint(h, s.src);
      h.state = 'toSource';
      return;
    }
  }
  h.state = 'idle';
  h.wait = 0.6;
}

export function updateHelpers(w: World, dt: number) {
  // Temporary bonus helper: arrives when the bonus starts, waves and leaves when it ends.
  const tempActive = (w.s.active.tempHelper ?? 0) > 0;
  const temp = w.helpers.find((x) => x.temp);
  if (tempActive && !temp && w.helpers.length < H.maxOnScreen) w.spawnHelper('farmer', false, true, true);
  if (!tempActive && temp && temp.state !== 'leaving') {
    release(temp);
    temp.state = 'leaving';
    temp.wave = 1.2;
    temp.stack = [];
  }

  for (let i = w.helpers.length - 1; i >= 0; i--) {
    const h = w.helpers[i];
    h.px = h.x; h.pz = h.z;
    const speed = eco.helperSpeed(w.s, h.role) * w.speedMult;

    if (h.state === 'leaving') {
      if (h.wave > 0) { h.wave -= dt; h.moving = false; continue; }
      if (h.moveTo(LAYOUT.customerPath.exit.x, LAYOUT.customerPath.exit.z, speed, dt, 0.9)) w.helpers.splice(i, 1);
      continue;
    }

    if (h.role === 'cashier') {
      const post = LAYOUT.helperIdle.cashier;
      if (walk(w, h, post.x, post.z, speed, dt)) {
        h.dirX = 0; h.dirZ = 1;
        h.wait -= dt;
        if (w.register.pile > 0 && h.wait <= 0) { w.collectCash(h); h.wait = 0.5; }
      }
      continue;
    }

    switch (h.state) {
      case 'idle': {
        h.wait -= dt;
        const idle = LAYOUT.helperIdle[h.role];
        if (h.wait <= 0) plan(w, h);
        else walk(w, h, idle.x, idle.z, speed * 0.6, dt, 0.3);
        break;
      }
      case 'toSource': {
        const src = h.source!;
        const near = src instanceof Machine
          ? Math.hypot(h.x - src.tray.x, h.z - src.tray.z) < BALANCE.player.pickupRadius
          : distToRect(h.x, h.z, src.rect) < BALANCE.player.pickupRadius * 0.55;
        if (!near) { walk(w, h, h.dest!.x, h.dest!.z, speed, dt, 0.05); break; }
        h.moving = false;
        w.transfer(h, stackCap(w, h), dt, { producers: true, trays: true, only: h.sourceItem });
        const empty = src instanceof Machine ? src.out <= 0 : src.stock <= 0;
        if (h.stack.length >= stackCap(w, h) || empty) { release(h); plan(w, h); }
        break;
      }
      case 'toDest': {
        const arrived = walk(w, h, h.dest!.x, h.dest!.z, speed, dt, 0.25);
        if (!arrived) break;
        h.moving = false;
        const before = h.stack.length;
        w.transfer(h, stackCap(w, h), dt, { stalls: true, machines: h.role !== 'seller', feed: h.role === 'farmer' });
        if (h.stack.length === before && h.transferT === 0) break;
        if (!h.stack.length) { releaseStalls(w, h); plan(w, h); break; }
        // Nothing more fits here: find the next destination for what is left.
        if (h.transferT > BALANCE.player.transferInterval * 3) {
          releaseStalls(w, h);
          plan(w, h);
          if (h.state === 'toDest' && Math.hypot(h.dest!.x - h.x, h.dest!.z - h.z) < 0.3) { h.state = 'idle'; h.wait = 1; }
        }
        break;
      }
    }
  }
}
