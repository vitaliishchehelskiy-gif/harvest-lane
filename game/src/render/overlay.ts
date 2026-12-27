import { BALANCE, ItemId, LAYOUT, Vec2 } from '../config';
import { Customer } from '../game/entities';
import type { World } from '../game/world';
import type { Renderer } from './renderer';
import { fmt, t } from '../services/i18n';
import { playerStackCap } from '../game/economy';
import { rich, setText } from '../ui/icons';

export const ICON: Record<ItemId, string> = {
  tomato: '🍅', corn: '🌽', egg: '🥚', milk: '🥛', truffle: '🍄', juice: '🧃', cheese: '🧀', pie: '🥧',
  honey: '🍯', apple: '🍎', cider: '🍾', icecream: '🍦', wheat: '🌾', flour: '🥡', bread: '🍞',
  pumpkin: '🎃', gingerbread: '🍪', fish: '🐟', smoked: '🍢',
  carrot: '🥕', potato: '🥔', chips: '🍟', cucumber: '🥒', pickles: '🫙', strawberry: '🍓', jam: '🥫', cabbage: '🥬', salad: '🥗', burger: '🍔',
};

interface Floater { el: HTMLDivElement; x: number; y: number; z: number; life: number }

/**
 * HTML bubbles projected over the 3D scene: crisp at any DPI and easy to translate.
 * Elements are pooled by key and only rewritten when their text changes.
 */
export class Overlay {
  private pool = new Map<string, { el: HTMLDivElement; html: string; used: boolean }>();
  private floaters: Floater[] = [];
  private p = { x: 0, y: 0 };
  private hand: HTMLDivElement;

  constructor(private root: HTMLElement, private world: World, private r: Renderer) {
    this.hand = document.createElement('div');
    this.hand.className = 'tut-hand';
    setText(this.hand, '👆');
    root.appendChild(this.hand);
  }

  private bubble(key: string, cls: string, html: string, x: number, y: number, z: number, dy = 0) {
    let b = this.pool.get(key);
    if (!b) {
      const el = document.createElement('div');
      this.root.appendChild(el);
      b = { el, html: '', used: true };
      this.pool.set(key, b);
    }
    b.used = true;
    if (b.html !== html + cls) { b.el.className = `bubble ${cls}`; b.el.innerHTML = rich(html); b.html = html + cls; }
    this.r.project(x, y, z, this.p);
    b.el.style.transform = `translate(${this.p.x.toFixed(1)}px, ${(this.p.y + dy).toFixed(1)}px) translate(-50%, -100%)`;
    b.el.style.display = '';
  }

  floatText(text: string, x: number, y: number, z: number, cls = 'float-money') {
    const el = document.createElement('div');
    el.className = `floater ${cls}`;
    setText(el, text);
    this.root.appendChild(el);
    this.floaters.push({ el, x, y, z, life: 0 });
  }

  update(dt: number, time: number, handTarget: Vec2 | null) {
    const w = this.world;
    for (const b of this.pool.values()) b.used = false;

    // Customers: what they want, how much they have, how patient they are.
    for (const c of w.customers) {
      const k = `c${c.look}`;
      if (c.state === 'leaving') {
        if (!c.happy) this.bubble(k, 'mood', '😕', c.x, 2.0, c.z);
        continue;
      }
      const pat = c.state === 'shopping' ? `<i class="pat" style="width:${Math.max(0, (c.patience / c.maxPatience) * 100).toFixed(0)}%"></i>` : '';
      const done = c.got >= c.count ? ' done' : '';
      const who = c.kind === 'gourmet' ? '🎩' : c.kind === 'granny' ? '👵' : '';
      this.bubble(k, `want${done}${who ? ' special' : ''}`, `${who}<span class="ic">${ICON[c.want]}</span>${c.got}/${c.count}${pat}`, c.x, 1.85, c.z);
    }

    // Producers with goods ready.
    for (const p of w.producers.values()) {
      if (!w.isUnlocked(p.id)) continue;
      const full = p.stock >= p.def.cap ? ' full' : '';
      const gold = p.golden > 0 ? ` <b class="gold">⭐${p.golden > 1 ? p.golden : ''}</b>` : '';
      if (p.stock > 0) this.bubble(p.id, `stock${full}${gold ? ' golden' : ''}`, `<span class="ic">${ICON[p.def.product]}</span>${p.stock}/${p.def.cap}${gold}`, p.rect.x, 1.2, p.rect.z - p.rect.d / 2);
      else if (w.growMult(p) <= 0) this.bubble(p.id, 'closed', `💤 ${t(`season.${p.def.season}`)}`, p.rect.x, 1.2, p.rect.z);
    }

    // Wholesale truck: the order with progress and a countdown.
    const tk = w.truck;
    if (tk && tk.state !== 'leaving') {
      const rows = tk.items.map((i) => {
        const got = tk.got[i] ?? 0, need = tk.order[i]!;
        return `<span class="row${got >= need ? ' ok' : ''}"><span class="ic">${ICON[i]}</span>${got}/${need}</span>`;
      }).join('');
      const timer = tk.state === 'waiting' ? `<i class="pat" style="width:${Math.max(0, (tk.timeLeft / tk.waitTime) * 100).toFixed(0)}%"></i>` : '';
      this.bubble('truck', 'truck', `<small>${tk.courier ? `🚲 ${t('ui.courier')}` : `🚚 ${t('ui.truck')}`}</small>${rows}${timer}`, tk.x, 2.4, tk.z);
    }
    // A pest on a plot: a countdown until the crop is lost.
    const pe = w.pest;
    if (pe && pe.state !== 'fleeing') {
      const bar = pe.state === 'eating' ? `<i class="pat" style="width:${Math.max(0, (pe.t / BALANCE.pests.eatTime) * 100).toFixed(0)}%"></i>` : '';
      this.bubble('pest', 'pest', `${pe.kind === 'crow' ? '🐦‍⬛' : '🐇'} ${t('ui.shoo')}${bar}`, pe.x, 1.3, pe.z);
    }
    // Notice board orders.
    if (w.isUnlocked('board') && w.s.orders.length) {
      const b = LAYOUT.entities.board;
      const rows = w.s.orders.map((o) => {
        const ok = o.got >= o.qty ? ' ok' : '';
        const m = Math.max(0, Math.ceil(o.time / 60));
        return `<span class="row${ok}"><span class="ic">${ICON[o.item]}</span>${o.got}/${o.qty} <small>💎${o.crystals} · ${m}${t('ui.min')}</small></span>`;
      }).join('');
      this.bubble('board', 'board', `<small>📋 ${t('ui.orders')}</small>${rows}`, b.x, 2.1, b.z);
    }
    // The bin, labelled while the player carries something.
    if (w.player.stack.length) this.bubble('trash', 'trash', `🗑️`, LAYOUT.trash.x, 1.25, LAYOUT.trash.z);

    // Animals: what they eat and how full the trough is.
    for (const p of w.producers.values()) {
      if (!w.isUnlocked(p.id) || !p.isAnimal) continue;
      const tr = w.trough(p);
      const food = p.def.feed!.map((i) => `<span class="ic">${ICON[i]}</span>`).join('');
      if (p.hungry) this.bubble(`feed_${p.id}`, 'hungry', `${t('ui.hungry')} ${food}`, tr.x, 1.35, tr.z);
      else if (p.troughs <= 1) this.bubble(`feed_${p.id}`, 'feed low', `${food}${p.troughs}/${p.def.feedCap}`, tr.x, 1.2, tr.z);
    }

    // Machines: missing inputs and progress.
    for (const m of w.machines.values()) {
      if (!w.isUnlocked(m.id)) continue;
      let html = '';
      for (const key in m.def.inputs) {
        const item = key as ItemId;
        const have = m.inp[item] ?? 0;
        html += `<span class="ic">${ICON[item]}</span>${have}/${m.def.inputs[item]} `;
      }
      html += `→ <span class="ic">${ICON[m.def.output]}</span>`;
      if (!w.machineActive(m)) { this.bubble(m.id, 'closed', `💤 ${t(`season.${m.def.season}`)} <span class="ic">${ICON[m.def.output]}</span>`, m.rect.x, 2.3, m.rect.z); continue; }
      if (m.working) html += `<i class="prog" style="width:${Math.min(100, (m.t / BALANCE.machines[m.id].cycle) * 100).toFixed(0)}%"></i>`;
      this.bubble(m.id, 'machine', html, m.rect.x, 2.3, m.rect.z);
    }

    // Empty stalls show which goods belong there.
    for (const st of w.stalls.values()) {
      if (!w.isUnlocked(st.id) || st.items.length > 0) continue;
      if (w.sellableItems().includes(st.item)) this.bubble(st.id, 'empty', ICON[st.item], st.rect.x, 1.3, st.rect.z);
    }

    if (w.register.pile > 0) {
      const r = LAYOUT.entities.register;
      this.bubble('reg', 'cash', `<span class="coin"></span>${fmt(w.register.pile)}`, r.x, 1.9, r.z);
    }

    // Next zone price and the "???" silhouette after it.
    const z = w.currentZone;
    if (z) {
      const r = w.zoneRect(z);
      const left = w.zoneLeft;
      const ok = w.s.money >= left ? ' ok' : '';
      this.bubble('zone', `price${ok}${w.paying ? ' paying' : ''}`, `<span class="coin"></span>${fmt(left)}`, r.x, 0.6, r.z);
    }
    const nz = w.nextZone;
    if (nz) {
      const e = nz.unlocks.length ? LAYOUT.entities[nz.unlocks[0]] : w.zoneRect(nz);
      this.bubble('next', 'mystery', '???', e.x, 1.9, e.z);
    }

    const cap = playerStackCap(w.s);
    if (w.player.stack.length >= cap) {
      this.bubble('you', 'you max', t('ui.full'), w.player.x, 0.75 + cap * 0.22, w.player.z);
    } else {
      this.bubble('you', 'you', t('ui.you'), w.player.x, 1.55, w.player.z);
    }

    for (const [k, b] of this.pool) {
      if (!b.used) {
        if (k.startsWith('c')) { b.el.remove(); this.pool.delete(k); } else b.el.style.display = 'none';
      }
    }

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life += dt;
      if (f.life > 1.1) { f.el.remove(); this.floaters.splice(i, 1); continue; }
      this.r.project(f.x, f.y + f.life * 1.4, f.z, this.p);
      f.el.style.transform = `translate(${this.p.x.toFixed(1)}px, ${this.p.y.toFixed(1)}px) translate(-50%, -50%) scale(${(1 + Math.max(0, 0.3 - f.life)).toFixed(2)})`;
      f.el.style.opacity = String(Math.min(1, (1.1 - f.life) * 3));
    }

    if (handTarget) {
      this.r.project(handTarget.x, 0.9, handTarget.z, this.p);
      const bob = Math.abs(Math.sin(time * 4)) * 14;
      this.hand.style.display = '';
      this.hand.style.transform = `translate(${this.p.x.toFixed(1)}px, ${(this.p.y + bob).toFixed(1)}px) translate(-50%, 0)`;
    } else {
      this.hand.style.display = 'none';
    }
  }

  isCustomer(o: unknown): o is Customer { return o instanceof Customer; }
}
