import * as THREE from 'three';

/** Soft round sprite drawn once on a canvas; used by every glow, puff and cloud shadow. */
function softTexture(inner = 0, mid = 0.35): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, inner, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(mid, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A pool of quads in one InstancedMesh: one draw call however many glows are on screen.
 * Billboards share the camera rotation (the isometric camera never rotates), ground quads lie flat.
 */
class QuadPool {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private m4 = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(material: THREE.Material, private cap: number, private rot: THREE.Quaternion) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, cap);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color('#ffffff'));
    this.mesh.renderOrder = 5;
  }

  begin() { this.n = 0; }

  add(x: number, y: number, z: number, sx: number, sz: number, color: THREE.ColorRepresentation, k = 1, rot = this.rot) {
    if (this.n >= this.cap || k <= 0.001) return;
    this.m4.compose(this.v.set(x, y, z), rot, this.s.set(sx, sz, 1));
    this.mesh.setMatrixAt(this.n, this.m4);
    this.mesh.setColorAt(this.n, this.c.set(color).multiplyScalar(k));
    this.n++;
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

interface Spark { x: number; y: number; z: number; vy: number; life: number; max: number; size: number; color: string }
interface Puff { x: number; y: number; z: number; life: number; max: number; size: number }
interface Confetti { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; spin: number; axis: THREE.Vector3; color: THREE.Color }

export class Fx {
  readonly group = new THREE.Group();
  private halos: QuadPool;
  private rings: QuadPool;
  private puffs: QuadPool;
  private shadows: QuadPool;
  private confettiMesh: THREE.InstancedMesh;
  private sparks: Spark[] = [];
  private puffList: Puff[] = [];
  private confetti: Confetti[] = [];
  private flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  scale = 1;

  constructor(cameraRot: THREE.Quaternion) {
    const tex = softTexture(0, 0.3);
    const puffTex = softTexture(6, 0.55);
    const additive = (map: THREE.Texture) => new THREE.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.halos = new QuadPool(additive(tex), 260, cameraRot);
    this.rings = new QuadPool(additive(tex), 60, this.flat);
    this.puffs = new QuadPool(new THREE.MeshBasicMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0.6 }), 90, cameraRot);
    this.shadows = new QuadPool(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.16, color: '#203a28' }), 8, this.flat);
    this.shadows.mesh.renderOrder = 1;
    this.rings.mesh.renderOrder = 2;
    this.confettiMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.11, 0.065),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      120,
    );
    this.confettiMesh.setColorAt(0, new THREE.Color('#ffffff'));
    this.confettiMesh.frustumCulled = false;
    this.group.add(this.shadows.mesh, this.rings.mesh, this.puffs.mesh, this.halos.mesh, this.confettiMesh);
  }

  begin() { this.halos.begin(); this.rings.begin(); this.puffs.begin(); this.shadows.begin(); }

  /** Additive glow facing the camera. */
  halo(x: number, y: number, z: number, size: number, color: THREE.ColorRepresentation, k = 1) {
    this.halos.add(x, y, z, size, size, color, k);
  }
  /** Additive glow lying on the ground. */
  ring(x: number, z: number, sx: number, sz: number, color: THREE.ColorRepresentation, k = 1) {
    this.rings.add(x, 0.03, z, sx, sz, color, k);
  }
  cloud(x: number, z: number, sx: number, sz: number) { this.shadows.add(x, 0.02, z, sx, sz, '#ffffff', 1); }

  sparkle(x: number, y: number, z: number, color = '#fff3a0', size = 0.22) {
    if (this.sparks.length > 120 || Math.random() > this.scale) return;
    this.sparks.push({ x, y, z, vy: 0.5 + Math.random() * 0.6, life: 0, max: 0.7 + Math.random() * 0.5, size, color });
  }

  puff(x: number, z: number, size = 0.3) {
    if (this.puffList.length > 80 || Math.random() > this.scale) return;
    this.puffList.push({ x: x + (Math.random() - 0.5) * 0.15, y: 0.08, z: z + (Math.random() - 0.5) * 0.15, life: 0, max: 0.45 + Math.random() * 0.2, size });
  }

  burstConfetti(x: number, y: number, z: number, n: number) {
    const colors = ['#ff5a6e', '#ffd23f', '#4cc38a', '#4aa8ff', '#9b6cff', '#ff8fc7', '#ff9f1c'];
    const count = Math.round(n * Math.min(1.2, this.scale));
    for (let i = 0; i < count && this.confetti.length < 120; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1.2 + Math.random() * 2.4;
      this.confetti.push({
        x, y, z, vx: Math.cos(a) * sp, vy: 4 + Math.random() * 3.5, vz: Math.sin(a) * sp, life: 0, spin: Math.random() * 6,
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        color: new THREE.Color(colors[i % colors.length]),
      });
    }
  }

  end(dt: number) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.life += dt;
      if (p.life >= p.max) { this.sparks.splice(i, 1); continue; }
      p.y += p.vy * dt;
      const t = p.life / p.max;
      const k = Math.sin(t * Math.PI);
      this.halos.add(p.x, p.y, p.z, p.size * (0.6 + k * 0.6), p.size * (0.6 + k * 0.6), p.color, k * 1.3);
    }
    for (let i = this.puffList.length - 1; i >= 0; i--) {
      const p = this.puffList[i];
      p.life += dt;
      if (p.life >= p.max) { this.puffList.splice(i, 1); continue; }
      const t = p.life / p.max;
      p.y += dt * 0.35;
      const sz = p.size * (0.6 + t * 0.9) * (1 - t * t);
      this.puffs.add(p.x, p.y, p.z, sz, sz, '#f6ecd6', 1);
    }
    let n = 0;
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.life += dt;
      if (c.life > 2.2 || c.y < 0.02) { this.confetti.splice(i, 1); continue; }
      c.vy -= 9 * dt;
      // Air drag makes the pieces flutter down instead of falling like stones.
      const drag = c.vy < 0 ? 0.92 : 0.985;
      c.vx *= drag; c.vz *= drag; if (c.vy < -1.4) c.vy = -1.4;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.spin += dt * 9;
      this.m4.compose(this.v.set(c.x + Math.sin(c.spin) * 0.05, c.y, c.z), this.q.setFromAxisAngle(c.axis, c.spin), this.s.setScalar(c.life > 1.8 ? (2.2 - c.life) / 0.4 : 1));
      this.confettiMesh.setMatrixAt(n, this.m4);
      this.confettiMesh.setColorAt(n, c.color);
      n++;
    }
    this.confettiMesh.count = n;
    this.confettiMesh.instanceMatrix.needsUpdate = true;
    if (this.confettiMesh.instanceColor) this.confettiMesh.instanceColor.needsUpdate = true;
    this.halos.end(); this.rings.end(); this.puffs.end(); this.shadows.end();
  }
}
