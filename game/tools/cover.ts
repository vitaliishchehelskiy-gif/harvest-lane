/** Key art for the store covers: `cover.html?name=square`. Rendered by tools/render-covers.mjs. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BALANCE, ItemId } from '../src/config';
import * as M from '../src/render/models';

type Name = 'square' | 'portrait' | 'landscape';
const name = (new URLSearchParams(location.search).get('name') ?? 'square') as Name;
const W = innerWidth, H = innerHeight;
/** Per format: camera distance, look-at height, spread of the side animals, title size (px) and top (%). */
const F = {
  square: { fov: 30, cam: [0, 3.1, 11], look: [0, 1.98, 0], side: 1.3, title: 122, top: 2.5, lines: 2 },
  landscape: { fov: 30, cam: [0, 2.9, 9.6], look: [0, 1.75, 0], side: 2.15, title: 178, top: 2.5, lines: 1 },
  portrait: { fov: 38, cam: [0, 3.5, 10.6], look: [0, 1.62, 0], side: 1.0, title: 226, top: 5, lines: 2 },
}[name];

const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
gl.setPixelRatio(2);
gl.setSize(W, H);
gl.toneMapping = THREE.NeutralToneMapping;
gl.toneMappingExposure = 0.86;
gl.shadowMap.enabled = true;
gl.domElement.style.filter = 'saturate(.9)';
document.body.append(gl.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;
scene.fog = new THREE.Fog('#e9f3b4', 24, 120);
const cam = new THREE.PerspectiveCamera(F.fov, W / H, 0.1, 200);
cam.position.set(...(F.cam as [number, number, number]));
cam.lookAt(...(F.look as [number, number, number]));

const sun = new THREE.DirectionalLight('#ffe2b8', 2.7);
sun.position.set(-6, 9, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.radius = 5;
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, far: 40 });
sun.shadow.normalBias = 0.03;
const rim = new THREE.DirectionalLight('#fff0b8', 2.4);
rim.position.set(5, 6, -8);
const fill = new THREE.DirectionalLight('#fff1dc', 0.75);
fill.position.set(1.5, 1.5, 9);
scene.add(sun, rim, fill, new THREE.HemisphereLight('#d8ecff', '#e0b070', 0.85));

// ---------- helpers ----------
type V = [number, number, number];
const mats = new Map<string, THREE.Material>();
const mat = (color: string, rough = 0.55) => {
  const k = color + rough;
  if (!mats.has(k)) mats.set(k, new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.25, clearcoatRoughness: 0.5 }));
  return mats.get(k)!;
};
function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, color: string, p: V = [0, 0, 0], r: V = [0, 0, 0], s: V | number = 1, rough = 0.55) {
  const m = new THREE.Mesh(geo, mat(color, rough));
  m.position.set(...p); m.rotation.set(...r);
  if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(...s);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const ball = (r: number) => new THREE.SphereGeometry(r, 48, 32);
const rod = (a: number, b: number, h: number) => new THREE.CylinderGeometry(a, b, h, 48);
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 16, 40);
const tube = (pts: V[], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 16);
const disc = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 64);
const group = (p: V, ry = 0, s = 1, parent: THREE.Object3D = scene) => { const g = new THREE.Group(); g.position.set(...p); g.rotation.y = ry; g.scale.setScalar(s); parent.add(g); return g; };
const model = (o: THREE.BufferGeometry | THREE.Object3D, p: V, ry = 0, s = 1) => {
  const m = o instanceof THREE.Object3D ? o : new THREE.Mesh(o, M.vcMaterial);
  m.traverse((c) => { c.castShadow = c.receiveShadow = true; });
  m.position.set(...p); m.rotation.y = ry; m.scale.setScalar(s);
  scene.add(m);
  return m;
};
const item = (parent: THREE.Object3D, id: ItemId, p: V, r: V, s: number) => {
  const m = new THREE.Mesh(M.itemGeometry(id, BALANCE.items[id].color), M.vcMaterial);
  m.position.set(...p); m.rotation.set(...r); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true;
  parent.add(m);
};
/** A bright cartoon eye: white, iris, pupil and two highlights, facing +z. */
function eye(parent: THREE.Object3D, p: V, r: number, ry = 0, iris = '#6b3f1f') {
  const e = group(p, ry, r, parent);
  add(e, ball(1), '#1c1412', [0, 0, 0], [0, 0, 0], [0.86, 1.12, 0.45], 0.15);
  add(e, ball(1), iris, [0, -0.28, 0.16], [0, 0, 0], [0.6, 0.62, 0.34], 0.2);
  add(e, ball(1), '#1c1412', [0, -0.08, 0.22], [0, 0, 0], [0.42, 0.55, 0.31], 0.15);
  const w = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  for (const [x, y, s] of [[-0.28, 0.46, 0.27], [0.3, -0.36, 0.13]]) { const h = new THREE.Mesh(ball(s), w); h.position.set(x, y, 0.46); h.scale.z = 0.4; e.add(h); }
}

// ---------- farmer ----------
const SKIN = '#f6c79b', GREEN = '#43a83a', DENIM = '#2f6fd0';
const hero = group([0, 0, 0.6], 0, 1);
hero.rotation.z = -0.03;
for (const x of [-0.27, 0.27]) {
  add(hero, cap(0.19, 0.3), DENIM, [x, 0.42, 0]);
  add(hero, ball(0.25), '#6b3d1c', [x, 0.13, 0.1], [0, 0, 0], [0.95, 0.62, 1.35]);
}
add(hero, cap(0.52, 0.42), GREEN, [0, 1.18, 0], [0, 0, 0], [1, 1, 0.86]);
add(hero, ball(0.545), DENIM, [0, 0.93, 0.005], [0, 0, 0], [1, 0.8, 0.88]);
add(hero, new THREE.CapsuleGeometry(0.2, 0.3, 12, 32), DENIM, [0, 1.3, 0.37], [-0.12, 0, Math.PI / 2], [1, 1, 0.45]);
for (const x of [-0.29, 0.29]) {
  add(hero, tube([[x, 1.36, 0.45], [x * 1.12, 1.6, 0.36], [x * 1.1, 1.72, 0.1], [x, 1.6, -0.3]], 0.06), DENIM);
  add(hero, ball(0.065), '#ffd23f', [x, 1.4, 0.5], [0, 0, 0], [1, 1, 0.6], 0.25);
}
const head = group([0, 2.2, 0.04], 0, 1, hero);
head.rotation.set(0.02, 0.06, 0.08);
add(head, ball(0.62), SKIN, [0, 0, 0], [0, 0, 0], [1.04, 0.96, 0.96]);
for (const x of [-0.63, 0.63]) add(head, ball(0.13), SKIN, [x, -0.04, 0], [0, 0, 0], [0.6, 1, 0.8]);
eye(head, [-0.235, 0.05, 0.545], 0.115, -0.3);
eye(head, [0.235, 0.05, 0.545], 0.115, 0.3);
for (const s of [-1, 1]) {
  add(head, tube([[s * 0.35, 0.235, 0.5], [s * 0.24, 0.29, 0.56], [s * 0.13, 0.25, 0.59]], 0.028), '#7a4420');
  add(head, ball(0.12), '#ff8f86', [s * 0.42, -0.14, 0.42], [0, s * 0.75, 0], [1, 0.75, 0.25], 0.8);
}
add(head, ball(0.085), '#f0b084', [0, -0.07, 0.62]);
// Open, happy mouth: a dark half-disc with a tongue and teeth.
const lip = new THREE.Shape();
lip.moveTo(-0.2, 0.03); lip.quadraticCurveTo(0, -0.02, 0.2, 0.03); lip.quadraticCurveTo(0.17, -0.23, 0, -0.235); lip.quadraticCurveTo(-0.17, -0.23, -0.2, 0.03);
const mouth = group([0, -0.2, 0.565], 0, 1, head);
mouth.rotation.x = 0.28;
add(mouth, new THREE.ExtrudeGeometry(lip, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, curveSegments: 32 }), '#7c1f24');
add(mouth, ball(0.1), '#ff7b7b', [0, -0.165, 0.035], [0, 0, 0], [1.05, 0.5, 0.25]);
add(mouth, cap(0.032, 0.21), '#ffffff', [0, -0.012, 0.037], [0, 0, Math.PI / 2], [1, 1, 0.5], 0.25);
// Hair and straw hat.
add(head, ball(0.6), '#a4581f', [0, 0.16, -0.12], [0, 0, 0], [1.05, 0.85, 1]);
for (const [x, y, z, r] of [[-0.42, 0.24, 0.36, 0.14], [0.42, 0.24, 0.36, 0.14], [-0.56, 0.1, 0.12, 0.13], [0.56, 0.1, 0.12, 0.13]]) add(head, ball(r), '#a4581f', [x, y, z]);
for (const [x, y, z, a] of [[-0.3, 0.38, 0.43, 0.5], [-0.12, 0.4, 0.5, 0.75], [0.08, 0.41, 0.5, 0.95], [0.28, 0.38, 0.44, 1.1]]) add(head, ball(0.15), '#a4581f', [x, y, z], [0, 0, a], [1.25, 0.7, 0.6]);
const hat = group([0, 0.42, -0.06], 0, 0.93, head);
hat.rotation.set(-0.1, 0, 0.05);
add(hat, disc([[0, 0], [0.55, 0], [0.9, -0.06], [1.13, 0.05], [1.15, 0.09], [1.1, 0.1], [0.9, 0.0], [0.55, 0.06], [0, 0.06]]), '#f3c74f', [0, 0, 0], [0, 0, 0], 1, 0.8);
add(hat, disc([[0.57, 0], [0.555, 0.2], [0.5, 0.42], [0.38, 0.53], [0.2, 0.55], [0, 0.53]]), '#f8d568', [0, 0, 0], [0, 0, 0], 1, 0.8);
add(hat, disc([[0.585, 0.03], [0.583, 0.18], [0.55, 0.19], [0.55, 0.03]]), '#e8382f', [0, 0, 0], [0, 0, 0], [1.01, 1, 1.01]);
for (const r of [0.68, 0.8, 0.93, 1.05]) add(hat, new THREE.TorusGeometry(r, 0.012, 8, 80), '#dba636', [0, r < 0.75 ? 0.045 : r < 0.9 ? 0.025 : r < 1 ? 0.02 : 0.075, 0], [Math.PI / 2, 0, 0], 1, 0.9);
// Waving arm.
add(hero, tube([[-0.44, 1.5, 0.05], [-0.8, 1.42, 0.15], [-1.02, 1.72, 0.25], [-1.08, 1.92, 0.28]], 0.165), GREEN);
add(hero, new THREE.TorusGeometry(0.15, 0.06, 16, 40), '#2f8a2b', [-1.08, 1.94, 0.28], [Math.PI / 2 - 0.1, 0.2, 0]);
const hand = group([-1.1, 2.14, 0.3], 0.15, 1, hero);
hand.rotation.z = 0.2;
add(hand, ball(0.19), SKIN, [0, 0, 0], [0, 0, 0], [1, 1.05, 0.65]);
for (const [x, y, a] of [[-0.14, 0.2, 0.42], [-0.02, 0.25, 0.08], [0.1, 0.22, -0.28]]) add(hand, cap(0.06, 0.13), SKIN, [x, y, 0], [0, 0, a]);
add(hand, cap(0.06, 0.1), SKIN, [0.2, 0.02, 0.02], [0, 0, -1.05]);
// Basket of produce held on the other side.
const basket = group([0.72, 1.12, 0.62], -0.1, 1, hero);
add(basket, disc([[0, -0.3], [0.4, -0.3], [0.56, 0.12], [0.5, 0.12], [0.38, -0.2], [0, -0.2]]), '#c98238', [0, 0, 0], [0, 0, 0], 1, 0.85);
for (let i = 0; i < 4; i++) add(basket, new THREE.TorusGeometry(0.43 + i * 0.041, 0.04, 12, 72), i % 2 ? '#e0a052' : '#b56f2b', [0, -0.24 + i * 0.105, 0], [Math.PI / 2, 0, 0], 1, 0.85);
add(basket, new THREE.TorusGeometry(0.565, 0.05, 14, 72), '#e8ad60', [0, 0.13, 0], [Math.PI / 2, 0, 0], 1, 0.85);
const fruit = (p: V, r: number, c: string) => { add(basket, ball(r), c, p, [0, 0, 0], [1, 0.88, 1], 0.22); add(basket, new THREE.ConeGeometry(r * 0.55, r * 0.3, 5), '#3f9b3a', [p[0], p[1] + r * 0.88, p[2]], [0, 0.4, 0]); };
fruit([-0.2, 0.26, 0.26], 0.21, '#ee3524'); fruit([0.2, 0.24, 0.27], 0.2, '#f04a2c'); fruit([0.02, 0.42, 0.06], 0.2, '#ff5236');
for (const [x, z, a] of [[-0.34, -0.06, 0.5], [0.34, -0.02, -0.55]]) { // corn
  add(basket, cap(0.105, 0.36), '#ffcf33', [x, 0.42, z], [0, 0, a], 1, 0.4);
  for (const t of [-1, 1]) add(basket, new THREE.ConeGeometry(0.11, 0.46, 20), '#5fb53f', [x + t * 0.07, 0.26, z + 0.03], [0, 0, a + t * 0.22], [1, 1, 0.5]);
}
for (const [x, a] of [[-0.06, 0.25], [0.12, -0.12]]) { // carrots standing at the back
  add(basket, new THREE.ConeGeometry(0.1, 0.5, 28), '#ff8a1e', [x, 0.5, -0.24], [0, 0, a + Math.PI], 1, 0.4);
  for (const t of [-0.35, 0, 0.35]) add(basket, cap(0.03, 0.24), '#4fae3c', [x - Math.sin(a + t) * 0.2, 0.86, -0.24], [0, 0, a + t]);
}
add(hero, tube([[0.44, 1.5, 0.05], [0.86, 1.36, 0.1], [1.2, 1.12, 0.42], [1.16, 0.98, 0.72]], 0.165), GREEN);
add(hero, ball(0.18), SKIN, [1.13, 0.97, 0.86]);

// ---------- cow ----------
const cow = group([name === 'landscape' ? -2.55 : name === 'square' ? -2.02 : -1.72, 0, -0.45], 0.36, name === 'portrait' ? 0.95 : 1.1);
for (const [x, z] of [[-0.34, 0.1], [0.34, 0.1], [-0.34, -0.75], [0.34, -0.75]]) { add(cow, cap(0.14, 0.4), '#ffffff', [x, 0.42, z]); add(cow, rod(0.15, 0.17, 0.17), '#5a4334', [x, 0.09, z]); }
add(cow, cap(0.56, 0.62), '#ffffff', [0, 0.98, -0.32], [Math.PI / 2, 0, 0], [1.02, 1, 0.98]);
for (const [x, y, z, r] of [[-0.44, 1.2, -0.05, 0.27], [0.46, 1.05, -0.5, 0.3], [0.2, 1.42, -0.35, 0.26]]) add(cow, ball(r), '#33282a', [x, y, z], [0, 0, 0], [0.75, 0.9, 1]);
const ch = group([0.02, 1.56, 0.42], 0, 1, cow);
ch.rotation.z = -0.12;
add(ch, ball(0.45), '#ffffff', [0, 0, 0], [0, 0, 0], [0.98, 1, 0.9]);
add(ch, ball(0.23), '#33282a', [0.2, 0.12, 0.2], [0, 0, 0], [0.95, 1.2, 0.9]);
add(ch, ball(0.33), '#ffb0b2', [0, -0.25, 0.24], [0, 0, 0], [1.12, 0.74, 0.86]);
for (const s of [-1, 1]) {
  add(ch, ball(0.045), '#c26a74', [s * 0.13, -0.17, 0.51], [0, 0, 0], [0.8, 1.2, 0.5]);
  eye(ch, [s * 0.18, 0.1, 0.38], 0.095, s * 0.3, '#3d62a8');
  add(ch, ball(0.18), s > 0 ? '#33282a' : '#ffffff', [s * 0.52, 0.12, -0.02], [0, 0, s * -0.25], [1.25, 0.55, 0.45]);
  add(ch, ball(0.11), '#ffb0b2', [s * 0.53, 0.12, 0.05], [0, 0, s * -0.25], [1.2, 0.45, 0.35]);
  add(ch, tube([[s * 0.2, 0.36, 0], [s * 0.3, 0.5, 0.02], [s * 0.27, 0.64, 0.05]], 0.06), '#f4e2b5');
}
add(ch, tube([[-0.14, -0.34, 0.5], [0, -0.4, 0.52], [0.14, -0.34, 0.5]], 0.018), '#a34a55');
add(cow, new THREE.TorusGeometry(0.4, 0.05, 14, 48), '#e8382f', [0, 1.2, 0.27], [1.1, 0, 0]);
add(cow, ball(0.13), '#ffcb2e', [0, 0.98, 0.62], [0, 0, 0], [1, 1.1, 1], 0.25);

// ---------- hen ----------
function hen(p: V, ry: number, s: number, body = '#ffffff', wing = '#f3e8d8') {
  const g = group(p, ry, s);
  for (const x of [-0.13, 0.13]) { add(g, rod(0.03, 0.03, 0.22), '#f59b1e', [x, 0.13, 0]); add(g, ball(0.08), '#f59b1e', [x, 0.03, 0.05], [0, 0, 0], [1, 0.35, 1.4]); }
  add(g, ball(0.42), body, [0, 0.55, -0.04], [0, 0, 0], [0.95, 0.9, 1.08]);
  add(g, ball(0.28), body, [0, 0.95, 0.16]);
  add(g, cap(0.24, 0.2), body, [0, 0.78, 0.1], [0.3, 0, 0]);
  for (const [y, z, r] of [[1.24, 0.28, 0.075], [1.27, 0.17, 0.095], [1.22, 0.05, 0.08]]) add(g, ball(r), '#ec3427', [0, y, z], [0, 0, 0], [0.6, 1.15, 1]);
  add(g, new THREE.ConeGeometry(0.095, 0.22, 24), '#ffab1f', [0, 0.92, 0.5], [Math.PI / 2, 0, 0], [1.1, 1, 0.8]);
  add(g, ball(0.05), '#ec3427', [0, 0.82, 0.42], [0, 0, 0], [0.8, 1.35, 0.7]);
  for (const x of [-1, 1]) {
    eye(g, [x * 0.135, 1.0, 0.385], 0.058, x * 0.45);
    add(g, ball(0.055), '#ffb0a0', [x * 0.2, 0.89, 0.33], [0, x * 0.7, 0], [1, 0.8, 0.3]);
    add(g, ball(0.25), wing, [x * 0.4, 0.62, -0.06], [0.35, 0, x * 0.5], [0.4, 0.95, 1.1]);
  }
  for (const a of [-0.35, 0, 0.35]) add(g, ball(0.18), wing, [a * 0.5, 0.88, -0.46], [-0.6, 0, -a], [0.5, 1.35, 0.6]);
}
hen([F.side + 0.5, 0, name === 'portrait' ? 1.1 : 0.6], -0.42, name === 'portrait' ? 0.9 : 1.08);
hen([F.side + 1.45, 0, -0.75], -0.6, 0.92, '#e59a4c', '#c9772f');
for (const [x, z, r] of name === 'portrait' ? [[-0.42, 2.5, 0.3], [0.3, 2.35, -0.3]] : [[F.side + (name === 'square' ? -0.1 : 0.45), 1.95, 0.1], [-F.side + 0.25, 1.75, -0.4], [-F.side - 0.35, 1.9, 0.5]]) { // chicks
  const c = group([x, 0, z], r, 0.9);
  add(c, ball(0.17), '#ffd93b', [0, 0.2, 0]); add(c, ball(0.135), '#ffe04f', [0, 0.41, 0.04]);
  add(c, new THREE.ConeGeometry(0.035, 0.08, 16), '#ff8f1f', [0, 0.4, 0.2], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) { eye(c, [s * 0.06, 0.45, 0.15], 0.027, s * 0.35); add(c, ball(0.08), '#ffca1f', [s * 0.16, 0.22, 0], [0, 0, s * 0.4], [0.4, 0.9, 1]); add(c, rod(0.012, 0.012, 0.08), '#ff8f1f', [s * 0.06, 0.03, 0]); }
}

// ---------- pig and dog ----------
function pig(p: V, ry: number, s: number) {
  const g = group(p, ry, s), PINK = '#ff9fb4';
  for (const [x, z] of [[-0.25, 0.1], [0.25, 0.1], [-0.25, -0.5], [0.25, -0.5]]) add(g, cap(0.11, 0.12), PINK, [x, 0.15, z]);
  add(g, ball(0.5), PINK, [0, 0.52, -0.2], [0, 0, 0], [0.95, 0.88, 1.15]);
  add(g, ball(0.42), '#ffabbd', [0, 0.78, 0.28], [0, 0, -0.08], [1.05, 0.95, 0.9]);
  add(g, rod(0.16, 0.18, 0.16), '#ff7f9c', [0, 0.72, 0.66], [Math.PI / 2, 0, 0], [1.15, 1, 0.9]);
  for (const x of [-1, 1]) {
    add(g, ball(0.035), '#b8405f', [x * 0.065, 0.73, 0.74], [0, 0, 0], [0.8, 1.3, 0.4]);
    eye(g, [x * 0.19, 0.89, 0.58], 0.075, x * 0.35);
    add(g, ball(0.07), '#ff7f94', [x * 0.3, 0.72, 0.53], [0, x * 0.7, 0], [1, 0.8, 0.3]);
    add(g, new THREE.ConeGeometry(0.15, 0.28, 24), '#ff8ba5', [x * 0.29, 1.16, 0.26], [0.35, 0, x * -0.45], [1, 1, 0.5]);
  }
  add(g, tube([[-0.13, 0.56, 0.6], [0, 0.51, 0.63], [0.13, 0.56, 0.6]], 0.016), '#a8344f');
}
function dog(p: V, ry: number, s: number) {
  const g = group(p, ry, s), FUR = '#d98a3d', CREAM = '#fff0d8';
  add(g, ball(0.36), FUR, [0, 0.42, -0.1], [-0.35, 0, 0], [0.95, 1.2, 1]);
  add(g, ball(0.25), CREAM, [0, 0.5, 0.14], [-0.2, 0, 0], [0.9, 1.2, 0.6]);
  for (const x of [-1, 1]) { add(g, cap(0.085, 0.3), FUR, [x * 0.16, 0.26, 0.24]); add(g, ball(0.1), CREAM, [x * 0.16, 0.07, 0.31], [0, 0, 0], [1, 0.7, 1.3]); add(g, ball(0.17), FUR, [x * 0.33, 0.17, 0], [0, 0, 0], [0.8, 0.9, 1.4]); }
  add(g, tube([[0.1, 0.25, -0.4], [0.4, 0.4, -0.5], [0.55, 0.72, -0.42]], 0.075), FUR); add(g, ball(0.1), CREAM, [0.56, 0.75, -0.42]);
  const h = group([0, 1.02, 0.12], 0, 1, g); h.rotation.z = 0.14;
  add(h, ball(0.36), FUR, [0, 0, 0], [0, 0, 0], [1.05, 0.95, 0.95]);
  add(h, ball(0.2), CREAM, [0, -0.1, 0.27], [0, 0, 0], [1.1, 0.8, 0.85]);
  add(h, ball(0.075), '#2b1d18', [0, 0.0, 0.44], [0, 0, 0], [1.2, 0.8, 0.7], 0.15);
  add(h, ball(0.095), '#ff6f7d', [0, -0.225, 0.37], [0.25, 0, 0], [0.75, 1.15, 0.35]);
  for (const x of [-1, 1]) { eye(h, [x * 0.16, 0.08, 0.31], 0.072, x * 0.35); add(h, ball(0.17), '#99552a', [x * 0.36, 0.02, -0.02], [0, 0, x * 0.3], [0.45, 1.3, 0.75]); }
  add(g, new THREE.TorusGeometry(0.22, 0.045, 14, 40), '#2f7fe0', [0, 0.72, 0.03], [1.35, 0, 0]); add(g, ball(0.06), '#ffcb2e', [0, 0.65, 0.27], [0, 0, 0], 1, 0.2);
}
const pumpkin = (p: V, s: number) => { const g = group(p, 0.3, s); for (let i = 0; i < 9; i++) { const a = (i * Math.PI * 2) / 9; add(g, ball(0.25), i % 2 ? '#ff8a1a' : '#ff9a2c', [Math.cos(a) * 0.19, 0.27, Math.sin(a) * 0.19], [0, -a, 0], [0.9, 1.08, 0.72], 0.4); } add(g, tube([[0, 0.45, 0], [0.01, 0.6, 0], [0.09, 0.68, 0.02]], 0.045), '#4f8f3a'); };
if (name === 'portrait') {
  pig([-1.0, 0, 2.7], 0.4, 0.95); dog([0.95, 0, 3.2], -0.35, 0.85);
  pumpkin([0.12, 0, 3.75], 0.7); pumpkin([-0.42, 0, 3.9], 0.5);
} else {
  if (name === 'landscape') { pig([-3.3, 0, 1.3], 0.6, 0.85); dog([1.45, 0, 1.75], -0.3, 0.82); }
  pumpkin([F.side + (name === 'square' ? 0.5 : 1.2), 0, 2.0], name === 'square' ? 0.62 : 0.8);
}

// ---------- farm around ----------
const lawn = new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.MeshStandardMaterial({ color: '#86ad55', roughness: 1 }));
lawn.rotation.x = -Math.PI / 2; lawn.receiveShadow = true; scene.add(lawn);
const path = new THREE.Shape();
path.moveTo(-1.7, -5); path.bezierCurveTo(-1.5, 2, -0.6, 5, 1.2, 9); path.bezierCurveTo(2.6, 12, 2.8, 14, 2.6, 17); path.lineTo(3.9, 17); path.bezierCurveTo(4.2, 13, 3.4, 10, 2.2, 7); path.bezierCurveTo(1.2, 4, 1.6, 0, 1.9, -5);
const lane = new THREE.Mesh(new THREE.ShapeGeometry(path, 48), new THREE.MeshStandardMaterial({ color: '#e6cb96', roughness: 1 }));
lane.rotation.x = -Math.PI / 2; lane.position.y = 0.01; lane.receiveShadow = true; scene.add(lane);
for (const [x, z, r, sy, c] of [[-22, -44, 20, 0.36, '#a3c070'], [16, -50, 25, 0.38, '#96b864'], [-2, -58, 26, 0.42, '#b4cb80'], [38, -46, 18, 0.45, '#a8c476'], [-44, -52, 22, 0.42, '#96b864']] as const) add(scene, ball(r), c, [x, -1.5, z], [0, 0, 0], [1.4, sy, 0.6], 1);
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 46; i++) { // tree line
  const x = -26 + rnd() * 52, z = -16 - rnd() * 14, s = 1.0 + rnd() * 0.7;
  if (Math.abs(x - 6) < 4 && z > -20) continue;
  add(scene, rod(0.12 * s, 0.17 * s, 1.2 * s), '#8a5a34', [x, 0.6 * s, z]);
  const c = ['#5f9a4c', '#74aa56', '#4f8a47'][i % 3];
  for (const [a, b, d, r] of [[0, 1.75, 0, 0.8], [-0.5, 1.4, 0.2, 0.58], [0.5, 1.45, 0.15, 0.6]]) add(scene, ball(r * s), c, [x + a * s, b * s, z + d * s], [0, 0, 0], 1, 0.9);
}
// Barn and windmill.
const barn = group([5.8, 0, -12], -0.35, 1.25);
const side = new THREE.Shape(); side.moveTo(-1.7, 0); side.lineTo(1.7, 0); side.lineTo(1.7, 1.9); side.lineTo(1.1, 2.9); side.lineTo(0, 3.4); side.lineTo(-1.1, 2.9); side.lineTo(-1.7, 1.9); side.closePath();
add(barn, new THREE.ExtrudeGeometry(side, { depth: 3.4, bevelEnabled: false }), '#c9483a', [0, 0, -3.4], [0, 0, 0], 1, 0.8);
for (const [x, y, a, l] of [[-1.47, 2.42, 1.03, 1.42], [1.47, 2.42, -1.03, 1.42], [-0.58, 3.2, 0.43, 1.42], [0.58, 3.2, -0.43, 1.42]]) add(barn, new THREE.BoxGeometry(l, 0.14, 3.9), '#7d4a35', [x, y, -1.6], [0, 0, a], 1, 0.85);
for (const [x, y, w, h, r] of [[0, 0.05, 1.8, 0.1, 0], [0, 1.55, 1.8, 0.1, 0], [-0.87, 0.8, 0.1, 1.6, 0], [0.87, 0.8, 0.1, 1.6, 0], [0, 0.8, 2.2, 0.1, 0.72], [0, 0.8, 2.2, 0.1, -0.72], [0, 2.75, 0.7, 0.08, 0], [0, 2.15, 0.7, 0.08, 0], [-0.33, 2.45, 0.08, 0.66, 0], [0.33, 2.45, 0.08, 0.66, 0]]) add(barn, new THREE.BoxGeometry(w, h, 0.08), '#fff6e6', [x, y, 0.05], [0, 0, r], 1, 0.8);
add(barn, new THREE.BoxGeometry(0.6, 0.55, 0.05), '#5a2a1e', [0, 2.45, 0.01]);
const mill = group([-6.6, 0, -13], 0.3, 1.25);
add(mill, rod(0.75, 1.15, 3.6), '#fff0d2', [0, 1.8, 0], [0, 0, 0], 1, 0.9);
add(mill, new THREE.ConeGeometry(1.0, 1.1, 48), '#e0662f', [0, 4.1, 0], [0, 0, 0], 1, 0.8);
add(mill, rod(0.33, 0.33, 0.06), '#7fc4ee', [0, 2.4, 0.93], [Math.PI / 2, 0, 0]);
add(mill, new THREE.CapsuleGeometry(0.38, 0.7, 8, 24), '#8a5a34', [0, 0.6, 1.0], [-0.1, 0, 0], [1, 1, 0.2]);
const sails = group([0, 3.5, 1.05], 0, 1, mill);
for (let i = 0; i < 4; i++) { const a = group([0, 0, 0], 0, 1, sails); a.rotation.z = 0.4 + (i * Math.PI) / 2; add(a, new THREE.BoxGeometry(0.09, 2.1, 0.07), '#8a5a34', [0, 1.05, 0]); add(a, new THREE.BoxGeometry(0.52, 1.5, 0.04), '#fff8ea', [0.3, 1.25, 0]); }
add(sails, ball(0.17), '#8a5a34');
// Fences.
for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
  const x = s * (2.5 + i * 1.15), z = -3.6 - i * 0.12;
  add(scene, cap(0.09, 0.85), '#fff3dc', [x, 0.5, z], [0, 0, 0], 1, 0.8);
  if (i < 8) for (const y of [0.4, 0.78]) add(scene, new THREE.BoxGeometry(1.2, 0.13, 0.07), '#fff3dc', [x + s * 0.57, y, z - 0.03], [0, 0, 0], 1, 0.8);
}
// Garden beds with ripe crops between the fence and the trees.
for (const s of [-1, 1]) for (let r = 0; r < 4; r++) {
  add(scene, cap(0.3, 7), '#9a5f35', [s * 6.6, 0, -5.4 - r * 1.35], [0, 0, Math.PI / 2], [1, 1, 1], 1);
  for (let i = 0; i < 9; i++) {
    const x = s * (3.1 + i * 0.88), z = -5.4 - r * 1.35;
    if (s < 0) { add(scene, ball(0.33), '#4fae3c', [x, 0.52, z], [0, 0, 0], [1, 1.05, 1], 0.9); for (const [a, b] of [[-0.17, 0.5], [0.16, 0.62], [0, 0.36]]) add(scene, ball(0.1), '#ee3524', [x + a, b, z + 0.27], [0, 0, 0], 1, 0.3); }
    else { add(scene, ball(0.36), '#ff8c1f', [x, 0.45, z], [0, 0, 0], [1.1, 0.82, 1.1], 0.5); add(scene, rod(0.04, 0.06, 0.18), '#4f8f3a', [x, 0.8, z]); add(scene, ball(0.15), '#5fb53f', [x + 0.28, 0.62, z + 0.12], [0, 0, 0.4], [1.3, 0.5, 1]); }
  }
}
// Flowers, tufts, hay and a pumpkin pile in front.
for (let i = 0; i < 90; i++) {
  const x = (rnd() - 0.5) * 13, z = 3.1 - rnd() * 6;
  if (Math.abs(x) < 1.9 || (name !== 'square' && z > 0.6) || (z > -0.5 && Math.abs(Math.abs(x) - F.side - 0.6) < 0.75)) continue;
  if (i % 3) { for (const a of [-0.35, 0, 0.35]) add(scene, new THREE.ConeGeometry(0.035, 0.28, 8), i % 2 ? '#5aa832' : '#93d24c', [x + a * 0.16, 0.12, z], [0, 0, -a]); continue; }
  const c = ['#ffffff', '#ff7fae', '#ffd23f', '#b98cff'][Math.floor(rnd() * 4)];
  add(scene, rod(0.015, 0.015, 0.24), '#4f9a35', [x, 0.12, z]);
  for (let k = 0; k < 5; k++) add(scene, ball(0.055), c, [x + Math.cos(k * 1.257) * 0.07, 0.27 + Math.sin(k * 1.257) * 0.07, z]);
  add(scene, ball(0.045), c === '#ffd23f' ? '#ff9a1f' : '#ffc92e', [x, 0.27, z + 0.04]);
}
model(M.haystack(), [-F.side - 2.3, 0, -1.8], 0.4, 1.7);
model(M.haystack(), [F.side + 2.6, 0, -1.9], -0.3, 1.6);
// ---------- coins in the air ----------
const spots: [number, number, number, number][] = name === 'landscape'
  ? [[-2.3, 2.75, 0.9, 0.5], [2.1, 2.55, 1.0, -0.6], [3.1, 2.2, 0.3, 0.8], [-3.35, 2.45, 0.2, -0.4], [1.5, 1.98, 1.6, 0.3]]
  : name === 'square' ? [[-1.75, 2.45, 0.8, 0.5], [1.55, 2.4, 1.0, -0.6], [2.1, 1.95, 0.4, 0.8], [-2.1, 2.95, -0.4, 0.3]]
    : [[-1.7, 3.0, 0.6, 0.5], [1.5, 2.75, 0.8, -0.6], [-1.3, 2.75, 0.2, -0.3]];
for (const [x, y, z, a] of spots) {
  const c = group([x, y, z], a, 0.8);
  c.rotation.z = a * 0.5;
  add(c, rod(0.23, 0.23, 0.07), '#ffb300', [0, 0, 0], [Math.PI / 2, 0, 0], 1, 0.2);
  add(c, new THREE.TorusGeometry(0.21, 0.035, 14, 48), '#ffd84a', [0, 0, 0.03], [0, 0, 0], 1, 0.2);
  add(c, cap(0.028, 0.12), '#fff0a0', [0, 0, 0.045], [0, 0, 0], 1, 0.2);
}

// ---------- sky ----------
const sky = document.createElement('canvas');
sky.width = 1024; sky.height = Math.round((1024 * H) / W);
const g = sky.getContext('2d')!;
const hz = sky.height * (name === 'portrait' ? 0.55 : 0.5);
const grad = g.createLinearGradient(0, 0, 0, hz);
grad.addColorStop(0, '#5fb0e6'); grad.addColorStop(0.55, '#a6d8f0'); grad.addColorStop(1, '#fff0b8');
g.fillStyle = grad; g.fillRect(0, 0, sky.width, sky.height);
g.save(); g.translate(sky.width * 0.5, hz * 0.95); // sunburst behind the hero
for (let i = 0; i < 24; i++) { g.rotate((Math.PI * 2) / 24); const r = g.createRadialGradient(0, 0, 0, 0, 0, 900); r.addColorStop(0, 'rgba(255,250,205,.4)'); r.addColorStop(1, 'rgba(255,250,205,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(0, 0); g.lineTo(1100, -72); g.lineTo(1100, 72); g.fill(); }
g.restore();
const puff = (x: number, y: number, s: number) => { for (const [a, b, r] of [[0, 0, 42], [-48, 14, 30], [50, 12, 33], [-88, 24, 18], [90, 24, 20], [22, -18, 30]]) { g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(x + a * s, y + b * s, r * s, 0, 7); g.fill(); } };
puff(110, hz * 0.62, 1.15); puff(905, hz * 0.55, 1.3); puff(760, hz * 0.2, 0.7); puff(250, hz * 0.17, 0.75);
const tex = new THREE.CanvasTexture(sky);
tex.colorSpace = THREE.SRGBColorSpace;
scene.background = tex;

gl.render(scene, cam);

// ---------- title ----------
const t = document.createElement('div');
t.id = 't';
t.style.fontSize = `${name === 'portrait' ? (F.title * W) / 1080 : F.title}px`; // portrait comes in 9:16 and 2:3
t.style.top = `${F.top}%`;
const word = (s: string, cls: string) => [...s].map((c, i) => {
  const k = i - (s.length - 1) / 2;
  return `<span class="${cls}" data-c="${c}" style="z-index:${20 - i};transform:translateY(${(k * k * 0.012).toFixed(3)}em) rotate(${(k * 1.7).toFixed(1)}deg)">${c}</span>`;
}).join('');
t.innerHTML = word('Harvest', '') + (F.lines === 2 ? '<br>' : '<i style="display:inline-block;width:.28em"></i>') + word('Lane', 'y');
document.body.append(t);
(window as unknown as { ready: boolean }).ready = true;
