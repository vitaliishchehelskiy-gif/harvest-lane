import type { Vec2 } from '../config';

export type Device = 'keyboard' | 'touch';

/**
 * One input layer over Pointer Events and the keyboard.
 * Output is a screen-space direction (x right, y down), magnitude 0..1,
 * or a ground target while the mouse button is held.
 */
export class Input {
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
  joystickMode: 'floating' | 'fixed' = 'floating';
  leftHanded = false;
  enabled = true;
  /** Set once the player has moved at all (onboarding metric). */
  moved = false;
  mouseTarget: Vec2 | null = null;

  private keys = new Set<string>();
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private stickVec = { x: 0, y: 0 };
  private mouseId: number | null = null;
  private mouseScreen = { x: 0, y: 0 };
  private base: HTMLDivElement;
  private knob: HTMLDivElement;
  private readonly radius = 56;
  private listeners: { key: string; cb: () => void }[] = [];
  private deviceListeners: (() => void)[] = [];

  /** `fixed`: the host has named the device, so the control scheme never switches on its own. */
  constructor(surface: HTMLElement, private toGround: (sx: number, sy: number) => Vec2 | null, private fixed?: Device) {
    if (fixed) this.device = fixed;
    this.base = document.createElement('div');
    this.base.className = 'joy-base';
    this.knob = document.createElement('div');
    this.knob.className = 'joy-knob';
    this.base.appendChild(this.knob);
    document.getElementById('app')!.appendChild(this.base);

    surface.style.touchAction = 'none';
    surface.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    this.updateFixedStick();
  }

  on(key: string, cb: () => void) { this.listeners.push({ key, cb }); }
  onDeviceChange(cb: () => void) { this.deviceListeners.push(cb); }

  private setDevice(d: Device) {
    if (this.device === d || this.fixed) return;
    this.device = d;
    this.updateFixedStick();
    this.deviceListeners.forEach((l) => l());
  }

  /** Fixed joystick lives in a bottom corner; left-handed players get it on the right. */
  updateFixedStick() {
    const fixed = this.joystickMode === 'fixed' && this.device === 'touch';
    this.base.classList.toggle('fixed', fixed);
    this.base.classList.toggle('right', fixed && this.leftHanded);
    this.base.style.display = fixed ? 'block' : this.stickId !== null ? 'block' : 'none';
    if (fixed) { this.base.style.left = ''; this.base.style.top = ''; this.knob.style.transform = ''; }
  }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    window.dispatchEvent(new Event('user-gesture'));
    if (this.fixed ? this.fixed === 'keyboard' : e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      this.setDevice('keyboard');
      this.mouseId = e.pointerId;
      this.mouseScreen = { x: e.clientX, y: e.clientY };
      return;
    }
    this.setDevice('touch');
    if (this.stickId !== null) return; // a second finger never steals the stick
    e.preventDefault();
    this.stickId = e.pointerId;
    if (this.joystickMode === 'fixed') {
      const r = this.base.getBoundingClientRect();
      this.stickOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    } else {
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.base.style.left = `${e.clientX}px`;
      this.base.style.top = `${e.clientY}px`;
      this.base.style.display = 'block';
    }
    this.stickVec = { x: 0, y: 0 };
    this.moveStick(e.clientX, e.clientY);
  };

  private moveStick(x: number, y: number) {
    let dx = x - this.stickOrigin.x;
    let dy = y - this.stickOrigin.y;
    const d = Math.hypot(dx, dy);
    if (d > this.radius) { dx = (dx / d) * this.radius; dy = (dy / d) * this.radius; }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // Full speed at ~half the radius: short thumb swipes on phones should not crawl.
    const m = Math.min(1, d / (this.radius * 0.5));
    const k = Math.max(m, 0.6);
    // dx/dy are clamped to the radius: normalise by their own length, not the raw finger distance,
    // or dragging past the rim would slow the player down.
    const l = Math.max(Math.hypot(dx, dy), 1e-3);
    this.stickVec = d < 6 ? { x: 0, y: 0 } : { x: (dx / l) * k, y: (dy / l) * k };
  }

  private onMove = (e: PointerEvent) => {
    if (e.pointerId === this.stickId) { e.preventDefault(); this.moveStick(e.clientX, e.clientY); }
    if (e.pointerId === this.mouseId) this.mouseScreen = { x: e.clientX, y: e.clientY };
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.stickVec = { x: 0, y: 0 };
      this.knob.style.transform = '';
      if (this.joystickMode !== 'fixed') this.base.style.display = 'none';
    }
    if (e.pointerId === this.mouseId) { this.mouseId = null; this.mouseTarget = null; }
  };

  private onKey = (e: KeyboardEvent) => {
    window.dispatchEvent(new Event('user-gesture'));
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT') return;
    this.setDevice('keyboard');
    for (const l of this.listeners) if (l.key === e.code) { l.cb(); if (e.code !== 'Escape') e.preventDefault(); return; }
    if (!this.enabled) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      this.keys.add(e.code);
      e.preventDefault();
    }
  };

  /** Releases everything: called on pause and focus loss so the character never "sticks". */
  reset() {
    this.keys.clear();
    this.stickId = null;
    this.stickVec = { x: 0, y: 0 };
    this.mouseId = null;
    this.mouseTarget = null;
    this.knob.style.transform = '';
    if (this.joystickMode !== 'fixed') this.base.style.display = 'none';
  }

  /** Screen-space direction for this frame. */
  read(): { x: number; y: number } {
    if (!this.enabled) return { x: 0, y: 0 };
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    if (x || y) { const l = Math.hypot(x, y); this.moved = true; return { x: x / l, y: y / l }; }
    if (this.stickId !== null && (this.stickVec.x || this.stickVec.y)) { this.moved = true; return this.stickVec; }
    this.mouseTarget = this.mouseId !== null ? this.toGround(this.mouseScreen.x, this.mouseScreen.y) : null;
    return { x: 0, y: 0 };
  }
}
