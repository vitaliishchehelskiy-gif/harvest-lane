/** Draws every atlas cell from the game's own 3D models. Opened by tools/render-icons.mjs. */
import * as THREE from 'three';
import { BALANCE, ItemId } from '../src/config';
import * as M from '../src/render/models';
import { ATLAS, COLS } from '../src/ui/icons';

// `?only=cow,pig&size=900`: a row of single large pictures instead of the atlas (used for covers).
const query = new URLSearchParams(location.search);
const SIZE = Number(query.get('size') ?? 128);
const only = query.get('only')?.split(',');
const names: readonly string[] = only ?? ATLAS;
const cols = only ? only.length : COLS;
const { part, mesh, character } = M;
const SKIN = '#f2c9a0';
const cyl = (a: number, b: number, h: number, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const sph = (r: number) => new THREE.SphereGeometry(r, 18, 12);
const cone = (r: number, h: number, n = 16) => new THREE.ConeGeometry(r, h, n);

const group = (...m: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...m); return g; };
const plus = (who: THREE.Object3D, ...parts: THREE.BufferGeometry[]) => group(who, mesh(parts));
type Shot = { o: THREE.Object3D; yaw?: number; pitch?: number; /** Only the part above this height is framed. */ from?: number };
const person = (o: THREE.Object3D): Shot => ({ o, yaw: 0.35, pitch: 0.12, from: 0.42 });
const hat = (top: string, h: M.HatType): Shot => ({ o: character('#3b7be8', SKIN, top, h), yaw: 0.35, pitch: 0.18, from: 0.72 });
const fit = (c: string): Shot => ({ o: character(c, SKIN, '#5a3a22', 'hair'), yaw: 0.35, pitch: 0.12 });

const SHOTS: Record<string, () => Shot> = {
  chicken: () => ({ o: M.chicken() }), cow: () => ({ o: M.cow() }), pig: () => ({ o: M.pig() }), beehive: () => ({ o: M.beehive('#ffc23d') }),
  crow: () => ({ o: M.crow() }), rabbit: () => ({ o: M.rabbit() }),
  'dog-brown': () => ({ o: M.dog('brown') }), 'dog-black': () => ({ o: M.dog('black') }), 'dog-white': () => ({ o: M.dog('white') }), 'dog-spotted': () => ({ o: M.dog('spotted') }),
  truck: () => ({ o: group(M.truckBody(), M.truckWheels()), yaw: -0.5, pitch: 0.4 }),
  courier: () => ({ o: M.courierBike(), yaw: 0.4, pitch: 0.25 }),
  trophy: () => ({ yaw: 0.25, pitch: 0.2, o: mesh([
    part(cyl(0.34, 0.4, 0.2), '#7a4f2e', 0, 0.1, 0), part(cyl(0.2, 0.26, 0.08), '#ffcf3a', 0, 0.24, 0), part(cyl(0.06, 0.1, 0.26), '#ffcf3a', 0, 0.4, 0),
    part(cyl(0.4, 0.16, 0.5), '#ffd23f', 0, 0.76, 0), part(cyl(0.43, 0.43, 0.07), '#ffe27a', 0, 1.02, 0), part(cyl(0.37, 0.37, 0.02), '#d9a520', 0, 1.06, 0),
    part(new THREE.TorusGeometry(0.17, 0.045, 8, 18), '#ffcf3a', -0.42, 0.8, 0), part(new THREE.TorusGeometry(0.17, 0.045, 8, 18), '#ffcf3a', 0.42, 0.8, 0),
    part(sph(0.1), '#e8453c', 0, 0.8, 0.27, { sz: 0.5 }),
  ]) }),
  tractor: () => ({ yaw: 0.7, pitch: 0.35, o: mesh([
    part(box(0.95, 0.42, 0.5), '#e8453c', 0.35, 0.62, 0), part(box(0.6, 0.5, 0.72), '#c23a33', -0.35, 0.62, 0), part(box(0.62, 0.08, 0.8), '#e8453c', -0.35, 1.5, 0),
    part(box(0.5, 0.55, 0.62), '#bfe6ff', -0.35, 1.15, 0), part(cyl(0.05, 0.05, 0.45), '#3d4650', 0.55, 1.0, 0.1), part(box(0.05, 0.24, 0.34), '#3d4650', 0.84, 0.62, 0),
    ...[-0.42, 0.42].flatMap((z) => [part(cyl(0.46, 0.46, 0.2, 22), '#2a2f36', -0.42, 0.46, z, { rx: Math.PI / 2 }), part(cyl(0.22, 0.22, 0.23), '#ffd23f', -0.42, 0.46, z, { rx: Math.PI / 2 }),
      part(cyl(0.28, 0.28, 0.16, 20), '#2a2f36', 0.6, 0.28, z * 0.85, { rx: Math.PI / 2 }), part(cyl(0.13, 0.13, 0.19), '#ffd23f', 0.6, 0.28, z * 0.85, { rx: Math.PI / 2 })]),
  ]) }),
  board: () => ({ o: M.noticeBoard(), yaw: 0.35, pitch: 0.15 }), bench: () => ({ o: M.bench() }),
  flowers: () => ({ yaw: 0.3, pitch: 0.2, o: mesh([
    part(cyl(0.3, 0.22, 0.32), '#c9743f', 0, 0.16, 0), part(cyl(0.33, 0.33, 0.07), '#dd8a52', 0, 0.33, 0), part(cyl(0.28, 0.28, 0.02), '#5a3a22', 0, 0.37, 0),
    ...([[-0.17, 0.75, '#ff6b9d'], [0.02, 0.92, '#ffc72e'], [0.19, 0.72, '#e8453c']] as const).flatMap(([x, y, c]) => [
      part(cyl(0.02, 0.02, y - 0.35, 6), '#4fae3c', x, (y + 0.35) / 2, 0), part(sph(0.12), c, x, y, 0, { sy: 0.95 }),
      ...[0, 1, 2].map((i) => part(cone(0.055, 0.15, 6), c, x + Math.sin(i * 2.09) * 0.065, y + 0.1, Math.cos(i * 2.09) * 0.065)),
      part(sph(0.08), '#69b84a', x + 0.06, y - 0.27, 0.05, { sx: 0.45, sy: 1.5, sz: 0.3 })]),
  ]) }),
  fountain: () => ({ o: M.fountain() }), arch: () => ({ o: M.arch(2.2), yaw: 0.35, pitch: 0.12 }), scarecrow: () => ({ o: M.scarecrow(), yaw: 0.3, pitch: 0.12 }),
  tent: () => ({ yaw: 0.4, pitch: 0.2, o: mesh([
    ...Array.from({ length: 12 }, (_, i) => part(new THREE.CylinderGeometry(0.62, 0.62, 0.55, 3, 1, false, (i / 12) * Math.PI * 2, Math.PI / 6), i % 2 ? '#ffffff' : '#e8453c', 0, 0.28, 0)),
    ...Array.from({ length: 12 }, (_, i) => part(new THREE.CylinderGeometry(0.02, 0.78, 0.6, 3, 1, false, (i / 12) * Math.PI * 2, Math.PI / 6), i % 2 ? '#fff3d6' : '#d93a3a', 0, 0.85, 0)),
    part(box(0.26, 0.42, 0.1), '#5a2a22', 0, 0.21, 0.58), part(cyl(0.015, 0.015, 0.34, 6), '#7a4f2e', 0, 1.25, 0), part(box(0.24, 0.13, 0.02), '#ffc72e', 0.12, 1.35, 0),
  ]) }),
  house: () => ({ yaw: 0.55, pitch: 0.28, o: mesh([
    part(box(1.1, 0.75, 0.9), '#fff1d0', 0, 0.38, 0), part(cone(1.0, 0.6, 4), '#c9503a', 0, 1.05, 0, { ry: Math.PI / 4, sz: 0.88 }), part(box(0.28, 0.48, 0.04), '#8a5a2a', -0.2, 0.24, 0.46),
    part(box(0.26, 0.24, 0.04), '#8fd0f5', 0.27, 0.45, 0.46), part(box(0.16, 0.42, 0.16), '#a4664a', 0.3, 1.18, -0.1),
    part(sph(0.18), '#5aa845', -0.68, 0.14, 0.35), part(sph(0.15), '#6cc04a', 0.66, 0.12, 0.4),
  ]) }),
  farmer: () => person(character('#4c9e3f', SKIN, '#f2d06b', 'straw')), gourmet: () => person(character('#3a3a4a', SKIN, '#1f1f26', 'top', '#ffffff')), granny: () => person(character('#b07cc6', SKIN, '#e86a8a', 'granny')),
  'hat-cap': () => hat('#e8453c', 'cap'), 'hat-straw': () => hat('#f2d06b', 'straw'), 'hat-cowboy': () => hat('#8a5a2a', 'cowboy'), 'hat-beanie': () => hat('#e8453c', 'beanie'), 'hat-crown': () => hat('#ffd23f', 'crown'),
  'fit-blue': () => fit('#3b7be8'), 'fit-red': () => fit('#e8453c'), 'fit-green': () => fit('#3aa65a'), 'fit-purple': () => fit('#8b5cf0'), 'fit-gold': () => fit('#ffc23d'),
  // Rare visitors: the game's villagers in costume.
  tourist: () => person(plus(character('#ff8a5a', SKIN, '#f4ead0', 'straw'), part(box(0.2, 0.13, 0.08), '#2a2f36', 0, 0.55, 0.22), part(cyl(0.05, 0.05, 0.06), '#8fd0f5', 0, 0.55, 0.28, { rx: Math.PI / 2 }), part(box(0.025, 0.24, 0.02), '#2a2f36', -0.09, 0.69, 0.185, { rz: -0.15 }), part(box(0.025, 0.24, 0.02), '#2a2f36', 0.09, 0.69, 0.185, { rz: 0.15 }))),
  chef: () => person(plus(character('#ffffff', SKIN, '#6a4a2a', 'hair'), part(cyl(0.19, 0.18, 0.14), '#ffffff', 0, 1.12, 0), part(sph(0.15), '#ffffff', -0.09, 1.25, 0), part(sph(0.15), '#ffffff', 0.09, 1.25, 0), part(sph(0.15), '#f2f2f2', 0, 1.28, 0.05), part(box(0.2, 0.05, 0.03), '#e8453c', 0, 0.72, 0.17))),
  fisher: () => person(plus(character('#f2c12e', SKIN, '#4c7a52', 'beanie'), part(cyl(0.012, 0.018, 1.1, 6), '#8a5a2a', 0.34, 0.85, 0.05, { rz: -0.25 }), part(sph(0.07), '#6fb7e8', -0.3, 0.5, 0.16, { sx: 0.6, sy: 1.7, sz: 0.4 }), part(cone(0.06, 0.09, 4), '#4f8fc8', -0.3, 0.37, 0.16))),
  artist: () => person(plus(character('#5b6fd6', SKIN, '#7a3a22', 'bun'), part(sph(0.21), '#e8453c', 0.04, 1.06, 0, { sy: 0.35 }), part(sph(0.03), '#e8453c', 0.05, 1.15, 0), part(cyl(0.16, 0.16, 0.025, 20), '#d9a868', -0.2, 0.55, 0.26, { rx: Math.PI / 2 - 0.2 }), ...['#e8453c', '#ffc72e', '#3f9bf0', '#4fae3c'].map((c, i) => part(sph(0.03), c, -0.2 + Math.cos(i * 1.4) * 0.09, 0.55 + Math.sin(i * 1.4) * 0.09, 0.285)))),
  knight: () => person(plus(character('#9fb0bd', SKIN, '#b7c4ce', 'helmet'), part(cyl(0.225, 0.225, 0.2, 20), '#aebcc7', 0, 0.9, 0), part(box(0.3, 0.045, 0.06), '#2a2f36', 0, 0.94, 0.2), part(cone(0.05, 0.22, 8), '#e8453c', 0, 1.22, -0.02), part(box(0.26, 0.3, 0.04), '#3b7be8', -0.18, 0.53, 0.24), part(box(0.06, 0.3, 0.05), '#ffd23f', -0.18, 0.53, 0.243))),
  astronaut: () => person(plus(character('#f4f7fa', SKIN, '#6a4a2a', 'hair'), part(new THREE.TorusGeometry(0.235, 0.05, 8, 24), '#ffffff', 0, 0.93, 0.05), part(new THREE.SphereGeometry(0.27, 18, 12, Math.PI, Math.PI), '#e6edf3', 0, 0.93, 0.0), part(box(0.18, 0.12, 0.04), '#3f9bf0', 0, 0.5, 0.2), part(sph(0.022), '#e8453c', -0.04, 0.5, 0.225), part(sph(0.022), '#ffd23f', 0.04, 0.5, 0.225))),
  wizard: () => person(plus(character('#6a4bd8', SKIN, '#e6e6ea', 'hair'), part(cyl(0.3, 0.3, 0.03, 20), '#5236b8', 0, 1.03, 0), part(cone(0.19, 0.5), '#6a4bd8', 0, 1.28, 0), part(sph(0.03), '#ffd23f', 0.05, 1.22, 0.12), part(sph(0.025), '#ffd23f', -0.06, 1.14, 0.15), part(cone(0.12, 0.26), '#f2f2f5', 0, 0.72, 0.13, { rx: Math.PI - 0.1 }))),
  detective: () => person(plus(character('#b98a56', SKIN, '#5a3a22', 'hair'), part(cyl(0.29, 0.29, 0.03, 20), '#7a5a3a', 0, 1.02, 0), part(cyl(0.16, 0.19, 0.17), '#8a6844', 0, 1.1, 0), part(cyl(0.192, 0.192, 0.04), '#3a2a22', 0, 1.05, 0), part(new THREE.TorusGeometry(0.09, 0.02, 8, 20), '#2a2f36', 0.24, 0.72, 0.26), part(cyl(0.085, 0.085, 0.01, 20), '#d3efff', 0.24, 0.72, 0.26, { rx: Math.PI / 2 }), part(cyl(0.018, 0.018, 0.16, 8), '#8a5a2a', 0.24, 0.55, 0.26))),
  pirate: () => person(plus(character('#c9343a', SKIN, '#2a2f36', 'hair'), part(sph(0.205), '#2a2f36', 0, 1.0, 0, { sy: 0.72 }), part(cyl(0.3, 0.2, 0.1, 3), '#1f242a', 0, 1.09, 0, { ry: Math.PI }), part(sph(0.05), '#ffd23f', 0, 1.1, 0.19, { sz: 0.4 }), part(cyl(0.05, 0.05, 0.02), '#1f242a', 0.07, 0.93, 0.195, { rx: Math.PI / 2 }), part(box(0.3, 0.018, 0.02), '#1f242a', 0, 0.975, 0.185, { rz: -0.25 }))),
  king: () => person(plus(character('#b8323e', SKIN, '#ffd23f', 'crown'), part(cyl(0.2, 0.27, 0.12), '#ffffff', 0, 0.68, 0), part(cone(0.1, 0.18), '#8a5a3a', 0, 0.76, 0.14, { rx: Math.PI }))),
  gift: () => ({ yaw: 0.6, pitch: 0.4, o: mesh([part(box(0.8, 0.6, 0.8), '#e8453c', 0, 0.3, 0), part(box(0.9, 0.16, 0.9), '#f05a50', 0, 0.66, 0), part(box(0.16, 0.77, 0.92), '#ffd23f', 0, 0.38, 0), part(box(0.92, 0.77, 0.16), '#ffd23f', 0, 0.38, 0),
    part(new THREE.TorusGeometry(0.13, 0.05, 8, 18), '#ffd23f', -0.14, 0.85, 0, { rz: 0.4 }), part(new THREE.TorusGeometry(0.13, 0.05, 8, 18), '#ffd23f', 0.14, 0.85, 0, { rz: -0.4 }), part(sph(0.07), '#ffe27a', 0, 0.78, 0)]) }),
  bin: () => ({ o: M.trashBin(), yaw: 0.3 }), crate: () => ({ o: group(new THREE.Mesh(M.crate(), M.vcMaterial)) }), stall: () => ({ o: M.stall(1.6, 1, '#e8453c', 3), yaw: 0.45, pitch: 0.25 }),
  pier: () => ({ o: M.dock(), yaw: 0.6 }), smokehouse: () => ({ o: M.smokehouse(), yaw: 0.5 }),
};
/** Goods that are flat and look best nearly from the front. */
const FRONT = new Set(['chips', 'gingerbread', 'flour', 'honey', 'jam', 'milk', 'wheat', 'icecream', 'juice', 'cider', 'pickles', 'strawberry', 'fish', 'smoked', 'corn', 'carrot', 'cucumber', 'bread']);

const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
gl.setSize(SIZE * 2, SIZE * 2);
gl.setClearColor(0, 0);
const scene = new THREE.Scene();
const sun = new THREE.DirectionalLight('#fff0d8', 2.6);
const fill = new THREE.DirectionalLight('#c9d4ff', 0.9);
scene.add(sun, fill, new THREE.HemisphereLight('#ffffff', '#c9b48a', 1.7));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 20);

const sheet = document.createElement('canvas');
sheet.width = cols * SIZE;
sheet.height = Math.ceil(names.length / cols) * SIZE;
const g = sheet.getContext('2d')!;
g.imageSmoothingQuality = 'high';

names.forEach((name, i) => {
  const def = (BALANCE.items as Record<string, { color: string }>)[name];
  const shot: Shot = def
    ? { o: new THREE.Mesh(M.itemGeometry(name as ItemId, def.color), M.vcMaterial), yaw: FRONT.has(name) ? 0.35 : 0.6, pitch: FRONT.has(name) ? 0.35 : 0.5 }
    : SHOTS[name]();
  scene.add(shot.o);
  const yaw = shot.yaw ?? 0.6, pitch = shot.pitch ?? 0.35;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  cam.position.copy(dir);
  cam.lookAt(0, 0, 0);
  sun.position.copy(dir).add(new THREE.Vector3(-0.6, 0.9, 0));
  fill.position.copy(dir).add(new THREE.Vector3(1.2, -0.1, 0));
  cam.updateMatrixWorld();
  // Tight frame around the projected vertices.
  const b = new THREE.Box2(), v = new THREE.Vector3(), p = new THREE.Vector2();
  shot.o.updateMatrixWorld(true);
  shot.o.traverse((o) => {
    const pos = (o as THREE.Mesh).geometry?.attributes.position;
    for (let k = 0; pos && k < pos.count; k++) {
      v.fromBufferAttribute(pos as THREE.BufferAttribute, k).applyMatrix4(o.matrixWorld);
      if (v.y < (shot.from ?? -9)) continue;
      v.applyMatrix4(cam.matrixWorldInverse);
      b.expandByPoint(p.set(v.x, v.y));
    }
  });
  const c = b.getCenter(new THREE.Vector2()), s = b.getSize(new THREE.Vector2());
  const r = Math.max(s.x, s.y) / 2 * 1.06;
  cam.left = c.x - r; cam.right = c.x + r; cam.top = c.y + r; cam.bottom = c.y - r;
  cam.updateProjectionMatrix();
  gl.render(scene, cam);
  const x = (i % cols) * SIZE, y = Math.floor(i / cols) * SIZE;
  g.drawImage(gl.domElement, x, y, SIZE, SIZE);
  scene.remove(shot.o);
});
document.body.append(sheet);
(window as unknown as { sheet: string }).sheet = sheet.toDataURL('image/webp', 0.92);
