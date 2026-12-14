import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ItemId } from '../config';

/**
 * All models are built from primitives and merged into one vertex-colored mesh,
 * so a whole stall or character costs a single draw call. No textures, no model files.
 * Glowing parts (lamps, oven fire, screens) go into a second unlit mesh that ignores tone mapping.
 */
export const vcStandard = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
export const vcLambert = new THREE.MeshLambertMaterial({ vertexColors: true });
/** Current shared material; swapped by quality (live ES binding). */
export let vcMaterial: THREE.Material = vcStandard;
export function useCheapMaterial(cheap: boolean) { vcMaterial = cheap ? vcLambert : vcStandard; }

export const glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const tmpColor = new THREE.Color();

type PartOpts = { rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; glow?: number };

export function part(geo: THREE.BufferGeometry, color: string | number, x = 0, y = 0, z = 0, opts: PartOpts = {}): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0)),
    new THREE.Vector3(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1),
  );
  geo.applyMatrix4(m);
  tmpColor.set(color);
  const k = opts.glow ?? 1;
  const n = geo.attributes.position.count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { cols[i * 3] = tmpColor.r * k; cols[i * 3 + 1] = tmpColor.g * k; cols[i * 3 + 2] = tmpColor.b * k; }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.deleteAttribute('uv');
  return geo;
}

/** Vertical gradient: darkens the bottom of a part, a cheap stand-in for ambient occlusion. */
export function shade(geo: THREE.BufferGeometry, bottom = 0.72): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const pos = geo.attributes.position, col = geo.attributes.color;
  const h = Math.max(1e-4, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - bb.min.y) / h;
    const k = bottom + (1 - bottom) * t;
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  return geo;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  return mergeGeometries(norm, false)!;
}

export function mesh(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[] = []): THREE.Mesh {
  const m = new THREE.Mesh(merge(parts), vcMaterial);
  m.castShadow = true;
  m.receiveShadow = true;
  if (glow.length) {
    const g = new THREE.Mesh(merge(glow), glowMaterial);
    g.userData.glow = true;
    m.add(g);
  }
  return m;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r: number, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const cone = (r: number, h: number, seg = 8) => new THREE.ConeGeometry(r, h, seg);
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 12);
/** Box with rounded look: a slightly smaller box plus edge capsules would cost too much; bevel via a squashed sphere top instead. */
const pill = (w: number, h: number, d: number) => new THREE.CapsuleGeometry(Math.min(w, d) / 2, Math.max(0.001, h - Math.min(w, d)), 4, 12);

// ---------- items ----------
export const ITEM_HEIGHT = 0.22;

export function itemGeometry(id: ItemId, color: string): THREE.BufferGeometry {
  switch (id) {
    case 'tomato': return merge([
      part(sph(0.13, 14, 10), color, 0, 0.12, 0, { sy: 0.82 }),
      part(sph(0.035, 6, 4), '#ffb3a0', -0.05, 0.17, 0.08),
      part(cone(0.07, 0.04, 5), '#3f9b3a', 0, 0.22, 0),
      part(cyl(0.012, 0.012, 0.05, 4), '#2f7a2a', 0, 0.25, 0),
    ]);
    case 'corn': return merge([
      part(cap(0.072, 0.17), color, 0, 0.1, 0, { rz: Math.PI / 2 }),
      part(cone(0.07, 0.2, 5), '#69b84a', 0.15, 0.1, 0.02, { rz: -Math.PI / 2 }),
      part(cone(0.06, 0.18, 5), '#7fcb58', 0.13, 0.1, -0.03, { rz: -Math.PI / 2 - 0.2 }),
    ]);
    case 'egg': return merge([part(sph(0.095, 14, 10), color, 0, 0.11, 0, { sy: 1.25 }), part(sph(0.03, 6, 4), '#ffffff', -0.03, 0.16, 0.06)]);
    case 'milk': return merge([
      part(cyl(0.08, 0.09, 0.2, 14), color, 0, 0.1, 0),
      part(cyl(0.081, 0.091, 0.06, 14), '#5aa0f0', 0, 0.1, 0),
      part(cyl(0.04, 0.06, 0.06, 12), '#ffffff', 0, 0.23, 0),
      part(cyl(0.045, 0.045, 0.025, 12), '#4f8fe8', 0, 0.27, 0),
    ]);
    case 'truffle': return merge([
      part(new THREE.DodecahedronGeometry(0.11, 1), color, 0, 0.1, 0, { sy: 0.85 }),
      part(sph(0.03, 6, 4), '#a8805c', 0.05, 0.16, 0.05),
    ]);
    case 'juice': return merge([
      part(cyl(0.085, 0.07, 0.2, 14), '#ffe6dc', 0, 0.1, 0),
      part(cyl(0.078, 0.066, 0.15, 14), color, 0, 0.085, 0),
      part(cyl(0.012, 0.012, 0.14, 4), '#ffffff', 0.03, 0.25, 0, { rz: 0.3 }),
      part(sph(0.03, 6, 4), '#7dd35a', -0.06, 0.2, 0),
    ]);
    case 'cheese': return merge([
      part(cyl(0.15, 0.15, 0.13, 3), color, 0, 0.07, 0, { ry: 0.5 }),
      part(sph(0.025, 6, 4), '#e8b830', 0.03, 0.14, 0.02),
      part(sph(0.02, 6, 4), '#e8b830', -0.05, 0.1, 0.06),
    ]);
    case 'pie': return merge([
      part(cyl(0.15, 0.12, 0.08, 16), color, 0, 0.05, 0),
      part(cyl(0.125, 0.125, 0.02, 16), '#b54a32', 0, 0.095, 0),
      part(box(0.22, 0.015, 0.03), '#e8a85a', 0, 0.105, 0, { ry: 0.6 }),
      part(box(0.22, 0.015, 0.03), '#e8a85a', 0, 0.105, 0, { ry: -0.6 }),
    ]);
    case 'honey': return merge([
      part(cyl(0.085, 0.09, 0.17, 12), color, 0, 0.085, 0),
      part(cyl(0.07, 0.07, 0.04, 12), '#fff3d6', 0, 0.19, 0),
      part(cyl(0.095, 0.08, 0.035, 12), '#e8453c', 0, 0.225, 0),
      part(box(0.1, 0.06, 0.01), '#fff3d6', 0, 0.09, 0.088),
    ]);
    case 'apple': return merge([
      part(sph(0.12, 14, 10), color, 0, 0.12, 0, { sy: 0.9 }),
      part(sph(0.03, 6, 4), '#ffb3a0', -0.05, 0.17, 0.08),
      part(cyl(0.01, 0.012, 0.07, 4), '#6a4a2a', 0, 0.24, 0),
      part(sph(0.04, 6, 4), '#4fae3c', 0.04, 0.24, 0, { sx: 1.4, sy: 0.4 }),
    ]);
    case 'cider': return merge([
      part(cyl(0.07, 0.075, 0.2, 12), '#8a5a2a', 0, 0.1, 0),
      part(cyl(0.071, 0.076, 0.08, 12), color, 0, 0.1, 0),
      part(cyl(0.03, 0.06, 0.07, 10), '#8a5a2a', 0, 0.235, 0),
      part(cyl(0.034, 0.034, 0.03, 8), '#e8453c', 0, 0.28, 0),
    ]);
    case 'icecream': return merge([
      part(cone(0.07, 0.17, 10), '#e0a35a', 0, 0.09, 0, { rx: Math.PI }),
      part(sph(0.085, 12, 8), color, 0, 0.2, 0),
      part(sph(0.07, 10, 8), '#fff4dc', 0.02, 0.28, 0.01),
      part(sph(0.025, 6, 4), '#e8453c', 0, 0.35, 0),
    ]);
    case 'wheat': return merge([
      part(cyl(0.05, 0.06, 0.06, 8), '#c99d3c', 0, 0.12, 0),
      ...[-0.06, 0, 0.06].map((x, i) => part(cyl(0.006, 0.008, 0.2, 4), '#d9b04a', x, 0.1, 0, { rz: (i - 1) * -0.25 })),
      ...[-0.08, 0, 0.08].map((x) => part(cap(0.025, 0.07), color, x, 0.24, 0)),
    ]);
    case 'flour': return merge([
      shade(part(sph(0.11, 12, 8), color, 0, 0.1, 0, { sy: 1.0, sx: 0.95 }), 0.8),
      part(cyl(0.04, 0.06, 0.06, 8), color, 0, 0.21, 0),
      part(cyl(0.045, 0.045, 0.015, 8), '#c98f5a', 0, 0.2, 0),
      part(box(0.09, 0.07, 0.01), '#7fb0e0', 0, 0.1, 0.105),
    ]);
    case 'bread': return merge([
      shade(part(cap(0.08, 0.16), color, 0, 0.09, 0, { rz: Math.PI / 2, sy: 1, sz: 0.85 }), 0.75),
      ...[-0.06, 0, 0.06].map((x) => part(box(0.02, 0.012, 0.1), '#f0c88a', x, 0.165, 0, { ry: 0.5 })),
    ]);
    case 'pumpkin': return merge([
      ...[0, 1, 2, 3, 4, 5].map((i) => part(sph(0.075, 10, 8), i % 2 ? color : '#e07a1a', Math.cos(i) * 0.065, 0.11, Math.sin(i) * 0.065, { sy: 1.1 })),
      part(sph(0.1, 12, 8), color, 0, 0.11, 0, { sy: 0.95 }),
      part(cyl(0.015, 0.02, 0.06, 5), '#4a7a2a', 0, 0.23, 0, { rz: 0.2 }),
      part(sph(0.035, 6, 4), '#4fae3c', 0.04, 0.22, 0.02, { sx: 1.4, sy: 0.4 }),
    ]);
    case 'gingerbread': return merge([
      part(cyl(0.065, 0.065, 0.03, 12), color, 0, 0.21, 0, { rx: Math.PI / 2 }),
      part(cap(0.05, 0.06), color, 0, 0.11, 0, { sz: 0.35 }),
      part(cap(0.025, 0.1), color, -0.09, 0.13, 0, { rz: 1.2, sz: 0.6 }),
      part(cap(0.025, 0.1), color, 0.09, 0.13, 0, { rz: -1.2, sz: 0.6 }),
      part(cap(0.028, 0.08), color, -0.04, 0.02, 0, { rz: 0.3, sz: 0.6 }),
      part(cap(0.028, 0.08), color, 0.04, 0.02, 0, { rz: -0.3, sz: 0.6 }),
      part(sph(0.012, 4, 3), '#ffffff', -0.022, 0.225, 0.03),
      part(sph(0.012, 4, 3), '#ffffff', 0.022, 0.225, 0.03),
      part(sph(0.016, 4, 3), '#e8453c', 0, 0.13, 0.025),
      part(sph(0.016, 4, 3), '#3fbf5a', 0, 0.08, 0.025),
    ]);
    case 'fish': return merge([
      part(sph(0.08, 12, 8), color, 0, 0.08, 0, { sx: 1.9, sz: 0.55 }),
      part(cone(0.07, 0.1, 4), '#6f9cc0', -0.19, 0.08, 0, { rz: Math.PI / 2, sx: 0.4 }),
      part(sph(0.035, 6, 4), '#d8ecf8', 0.03, 0.06, 0, { sx: 2.5, sz: 0.6 }),
      part(sph(0.015, 4, 3), '#2a2a2a', 0.11, 0.1, 0.04),
    ]);
    case 'smoked': return merge([
      part(sph(0.08, 12, 8), color, 0, 0.08, 0, { sx: 1.9, sz: 0.55 }),
      part(cone(0.07, 0.1, 4), '#8a4a22', -0.19, 0.08, 0, { rz: Math.PI / 2, sx: 0.4 }),
      part(sph(0.035, 6, 4), '#e8a050', 0.03, 0.11, 0, { sx: 2.5, sz: 0.6 }),
      part(box(0.03, 0.02, 0.1), '#d9c08a', 0.02, 0.15, 0),
    ]);
    case 'carrot': return merge([
      part(cone(0.06, 0.26, 8), color, 0, 0.08, 0, { rz: Math.PI / 2 + 0.15 }),
      part(cone(0.025, 0.12, 4), '#4fae3c', -0.16, 0.1, -0.02, { rz: Math.PI / 2 + 0.6 }),
      part(cone(0.025, 0.12, 4), '#69c24a', -0.17, 0.1, 0.03, { rz: Math.PI / 2 - 0.2 }),
    ]);
    case 'potato': return merge([
      shade(part(sph(0.1, 10, 8), color, 0, 0.08, 0, { sx: 1.3, sy: 0.8 }), 0.8),
      part(sph(0.015, 4, 3), '#8a6a42', 0.05, 0.13, 0.06),
      part(sph(0.015, 4, 3), '#8a6a42', -0.06, 0.12, 0.04),
    ]);
    case 'chips': return merge([
      part(box(0.2, 0.24, 0.08), '#e8453c', 0, 0.12, 0),
      part(box(0.21, 0.04, 0.085), '#ffd23f', 0, 0.25, 0),
      part(sph(0.05, 8, 6), color, 0, 0.12, 0.04, { sz: 0.3 }),
    ]);
    case 'cucumber': return merge([
      part(cap(0.045, 0.2), color, 0, 0.06, 0, { rz: Math.PI / 2 }),
      part(sph(0.012, 4, 3), '#c8e88a', 0.04, 0.1, 0.03),
      part(sph(0.012, 4, 3), '#c8e88a', -0.05, 0.1, -0.02),
    ]);
    case 'pickles': return merge([
      part(cyl(0.085, 0.085, 0.2, 12), '#d8f0d0', 0, 0.1, 0),
      part(cyl(0.078, 0.078, 0.16, 12), color, 0, 0.09, 0),
      part(cyl(0.09, 0.09, 0.04, 12), '#f2c94a', 0, 0.22, 0),
    ]);
    case 'strawberry': return merge([
      part(cone(0.08, 0.16, 8), color, 0, 0.09, 0, { rx: Math.PI }),
      part(sph(0.08, 10, 8), color, 0, 0.15, 0, { sy: 0.5 }),
      part(cone(0.06, 0.03, 6), '#3f9b3a', 0, 0.19, 0),
      part(sph(0.01, 4, 3), '#ffe08a', 0.04, 0.1, 0.05),
    ]);
    case 'jam': return merge([
      part(cyl(0.08, 0.085, 0.17, 12), color, 0, 0.085, 0),
      part(cyl(0.1, 0.09, 0.05, 12), '#ffffff', 0, 0.19, 0),
      part(sph(0.035, 6, 4), '#e8304a', 0, 0.23, 0, { sy: 0.4 }),
      part(box(0.09, 0.06, 0.01), '#fff3d6', 0, 0.09, 0.083),
    ]);
    case 'cabbage': return merge([
      shade(part(sph(0.13, 12, 10), color, 0, 0.13, 0), 0.75),
      part(sph(0.1, 10, 8), '#c8f09a', 0, 0.17, 0.02, { sy: 0.8 }),
      part(cyl(0.12, 0.08, 0.02, 8), '#6cb04a', 0, 0.06, 0),
    ]);
    case 'salad': return merge([
      part(cyl(0.15, 0.09, 0.1, 14), '#ffffff', 0, 0.05, 0),
      part(sph(0.13, 12, 8), color, 0, 0.1, 0, { sy: 0.45 }),
      part(sph(0.035, 6, 4), '#e8453c', 0.05, 0.16, 0.03),
      part(sph(0.03, 6, 4), '#e8453c', -0.06, 0.15, -0.02),
      part(cyl(0.03, 0.03, 0.01, 8), '#b8e08a', 0, 0.17, -0.05),
    ]);
    case 'burger': return merge([
      part(cyl(0.13, 0.12, 0.05, 14), '#d98a3a', 0, 0.03, 0),
      part(cyl(0.135, 0.135, 0.04, 14), '#5a3020', 0, 0.075, 0),
      part(cyl(0.14, 0.14, 0.015, 14), '#ffcf4a', 0, 0.1, 0),
      part(cyl(0.145, 0.145, 0.015, 14), '#6cc04a', 0, 0.115, 0),
      shade(part(sph(0.13, 14, 8), color, 0, 0.125, 0, { sy: 0.65 }), 0.9),
      part(sph(0.012, 4, 3), '#fff4dc', 0.04, 0.2, 0.05), part(sph(0.012, 4, 3), '#fff4dc', -0.05, 0.2, 0.02), part(sph(0.012, 4, 3), '#fff4dc', 0.0, 0.21, -0.05),
    ]);
  }
}

// ---------- characters ----------
export type HatType = 'cap' | 'straw' | 'hair' | 'helmet' | 'bun' | 'beanie' | 'top' | 'granny' | 'cowboy' | 'crown';

export function character(body: string, skin: string, top: string, hat: HatType, apron?: string): THREE.Mesh {
  const parts = [
    shade(part(cap(0.2, 0.26), body, 0, 0.44, 0), 0.65),
    part(sph(0.075, 8, 6), '#3a3a44', -0.09, 0.07, 0.03, { sy: 0.6, sz: 1.3 }),
    part(sph(0.075, 8, 6), '#3a3a44', 0.09, 0.07, 0.03, { sy: 0.6, sz: 1.3 }),
    part(sph(0.19, 16, 12), skin, 0, 0.9, 0),
    part(sph(0.03, 8, 6), '#2a2a2a', -0.07, 0.93, 0.168),
    part(sph(0.012, 4, 3), '#ffffff', -0.062, 0.94, 0.195),
    part(sph(0.03, 8, 6), '#2a2a2a', 0.07, 0.93, 0.168),
    part(sph(0.012, 4, 3), '#ffffff', 0.078, 0.94, 0.195),
    part(sph(0.04, 8, 6), '#ff9a9a', -0.11, 0.86, 0.14, { sz: 0.4 }),
    part(sph(0.04, 8, 6), '#ff9a9a', 0.11, 0.86, 0.14, { sz: 0.4 }),
    part(sph(0.03, 6, 4), skin, 0, 0.88, 0.19),
    part(sph(0.072, 8, 6), body, -0.215, 0.5, 0.04),
    part(sph(0.072, 8, 6), body, 0.215, 0.5, 0.04),
    part(sph(0.05, 6, 4), skin, -0.23, 0.42, 0.07),
    part(sph(0.05, 6, 4), skin, 0.23, 0.42, 0.07),
  ];
  if (apron) parts.push(part(box(0.26, 0.28, 0.04), apron, 0, 0.42, 0.19));
  switch (hat) {
    case 'cap':
      parts.push(part(sph(0.2, 16, 8), top, 0, 0.97, 0, { sy: 0.6 }), part(cyl(0.11, 0.11, 0.025, 12), top, 0, 0.985, 0.17, { sz: 0.8 }), part(sph(0.03, 6, 4), '#ffffff', 0, 1.09, 0));
      break;
    case 'straw':
      parts.push(part(cyl(0.34, 0.34, 0.03, 18), top, 0, 1.03, 0), part(cyl(0.14, 0.17, 0.15, 14), top, 0, 1.1, 0), part(cyl(0.172, 0.172, 0.04, 14), '#e8453c', 0, 1.06, 0));
      break;
    case 'helmet':
      parts.push(part(sph(0.215, 16, 8), top, 0, 0.99, 0, { sy: 0.65 }), part(cyl(0.25, 0.25, 0.025, 16), top, 0, 0.98, 0.03));
      break;
    case 'bun':
      parts.push(part(sph(0.2, 16, 10), top, 0, 0.95, -0.03, { sy: 0.85 }), part(sph(0.09, 10, 8), top, 0, 1.12, -0.12));
      break;
    case 'beanie':
      parts.push(part(sph(0.205, 16, 8), top, 0, 0.98, 0, { sy: 0.75 }), part(cyl(0.2, 0.2, 0.05, 16), top, 0, 0.94, 0), part(sph(0.055, 8, 6), '#ffffff', 0, 1.15, 0));
      break;
    case 'top':
      // Gourmet: black top hat with a red band and a little moustache.
      parts.push(part(cyl(0.27, 0.27, 0.03, 18), '#1f1f26', 0, 1.04, 0), part(cyl(0.15, 0.16, 0.3, 16), '#1f1f26', 0, 1.2, 0),
        part(cyl(0.162, 0.162, 0.05, 16), '#d93a3a', 0, 1.09, 0), part(sph(0.05, 6, 4), '#3a2a22', -0.04, 0.85, 0.18, { sx: 1.3, sy: 0.4 }),
        part(sph(0.05, 6, 4), '#3a2a22', 0.04, 0.85, 0.18, { sx: 1.3, sy: 0.4 }));
      break;
    case 'cowboy':
      parts.push(part(cyl(0.36, 0.36, 0.03, 18), '#8a5a2a', 0, 1.03, 0, { sz: 0.85 }), part(cyl(0.15, 0.18, 0.2, 14), '#8a5a2a', 0, 1.13, 0),
        part(cyl(0.182, 0.182, 0.04, 14), '#3a2a22', 0, 1.06, 0), part(box(0.05, 0.05, 0.3), '#7a4a22', 0, 1.235, 0));
      break;
    case 'crown':
      parts.push(part(sph(0.2, 16, 10), '#5a3a22', 0, 0.96, -0.02, { sy: 0.7 }), part(cyl(0.17, 0.17, 0.12, 12, ), '#ffd23f', 0, 1.1, 0),
        ...[0, 1, 2, 3, 4].map((i) => part(cone(0.04, 0.1, 4), '#ffd23f', Math.sin(i * 1.2566) * 0.15, 1.2, Math.cos(i * 1.2566) * 0.15)),
        part(sph(0.03, 6, 4), '#e8453c', 0, 1.1, 0.17));
      break;
    case 'granny':
      // Granny: silver bun, round glasses and a knitted shawl.
      parts.push(part(sph(0.2, 16, 10), '#d9d9de', 0, 0.96, -0.03, { sy: 0.8 }), part(sph(0.09, 10, 8), '#e6e6ea', 0, 1.12, -0.13),
        part(new THREE.TorusGeometry(0.045, 0.01, 4, 10), '#8a6a3a', -0.07, 0.93, 0.18), part(new THREE.TorusGeometry(0.045, 0.01, 4, 10), '#8a6a3a', 0.07, 0.93, 0.18),
        part(cyl(0.24, 0.26, 0.14, 14), top, 0, 0.68, 0));
      break;
    default:
      parts.push(part(sph(0.2, 16, 10), top, 0, 0.96, -0.02, { sy: 0.7 }));
  }
  return mesh(parts);
}

// ---------- animals ----------
export function chicken(): THREE.Mesh {
  return mesh([
    shade(part(sph(0.17, 12, 10), '#ffffff', 0, 0.2, 0, { sz: 1.2 }), 0.8),
    part(sph(0.1, 10, 8), '#ffffff', 0, 0.36, 0.13),
    part(sph(0.04, 6, 4), '#e8453c', 0, 0.47, 0.12, { sx: 0.6 }),
    part(sph(0.035, 6, 4), '#e8453c', 0, 0.45, 0.18, { sx: 0.6 }),
    part(cone(0.035, 0.07, 4), '#f5b531', 0, 0.36, 0.25, { rx: Math.PI / 2 }),
    part(sph(0.02, 4, 3), '#2a2a2a', -0.06, 0.39, 0.19),
    part(sph(0.02, 4, 3), '#2a2a2a', 0.06, 0.39, 0.19),
    part(sph(0.08, 8, 6), '#f4ede2', -0.15, 0.22, -0.02, { sx: 0.4, sz: 1.3 }),
    part(sph(0.08, 8, 6), '#f4ede2', 0.15, 0.22, -0.02, { sx: 0.4, sz: 1.3 }),
    part(box(0.12, 0.12, 0.08), '#f2f2f2', 0, 0.3, -0.2, { rx: -0.5 }),
    part(cyl(0.015, 0.015, 0.1, 4), '#f5b531', -0.05, 0.05, 0),
    part(cyl(0.015, 0.015, 0.1, 4), '#f5b531', 0.05, 0.05, 0),
  ]);
}

export function cow(): THREE.Mesh {
  const legs = [[-0.3, -0.18], [0.3, -0.18], [-0.3, 0.18], [0.3, 0.18]].flatMap(([x, z]) => [
    part(cyl(0.065, 0.06, 0.3, 8), '#ffffff', x, 0.17, z),
    part(cyl(0.066, 0.066, 0.06, 8), '#5a4a3a', x, 0.03, z),
  ]);
  return mesh([
    shade(part(pill(0.55, 0.5, 0.55), '#ffffff', 0, 0.55, 0, { rz: Math.PI / 2, sx: 1, sy: 1.75 }), 0.8),
    part(sph(0.16, 10, 8), '#2b2b2b', -0.15, 0.72, 0.18, { sz: 0.6 }),
    part(sph(0.13, 10, 8), '#2b2b2b', 0.2, 0.62, -0.22, { sz: 0.6 }),
    part(sph(0.1, 10, 8), '#2b2b2b', -0.32, 0.55, -0.2, { sz: 0.6 }),
    part(pill(0.36, 0.36, 0.38), '#ffffff', 0.62, 0.75, 0, { rz: Math.PI / 2 }),
    part(sph(0.15, 12, 8), '#ffb3b8', 0.82, 0.66, 0, { sx: 0.7, sz: 1.2 }),
    part(sph(0.025, 4, 3), '#8a4a50', 0.92, 0.68, -0.06),
    part(sph(0.025, 4, 3), '#8a4a50', 0.92, 0.68, 0.06),
    part(sph(0.03, 6, 4), '#2a2a2a', 0.76, 0.84, -0.13),
    part(sph(0.03, 6, 4), '#2a2a2a', 0.76, 0.84, 0.13),
    part(cone(0.035, 0.14, 6), '#f3e6c0', 0.58, 1.0, -0.15, { rx: -0.4 }),
    part(cone(0.035, 0.14, 6), '#f3e6c0', 0.58, 1.0, 0.15, { rx: 0.4 }),
    part(sph(0.06, 6, 4), '#ffffff', 0.55, 0.86, -0.22, { sy: 0.5, sz: 1.4 }),
    part(sph(0.06, 6, 4), '#ffffff', 0.55, 0.86, 0.22, { sy: 0.5, sz: 1.4 }),
    part(sph(0.09, 8, 6), '#ffb3b8', -0.05, 0.27, 0),
    part(cyl(0.015, 0.015, 0.35, 4), '#ffffff', -0.52, 0.52, 0, { rz: 0.4 }),
    part(sph(0.04, 6, 4), '#2b2b2b', -0.6, 0.36, 0),
    ...legs,
  ]);
}

export function pig(): THREE.Mesh {
  const legs = [[-0.2, -0.13], [0.2, -0.13], [-0.2, 0.13], [0.2, 0.13]].map(([x, z]) => part(cyl(0.05, 0.045, 0.18, 8), '#f4a3b5', x, 0.09, z));
  return mesh([
    shade(part(sph(0.26, 14, 10), '#f7b5c4', 0, 0.36, 0, { sx: 1.4, sz: 0.95 }), 0.78),
    part(sph(0.19, 12, 10), '#f7b5c4', 0.38, 0.46, 0),
    part(cyl(0.09, 0.1, 0.08, 12), '#e8879f', 0.58, 0.43, 0, { rz: Math.PI / 2 }),
    part(sph(0.018, 4, 3), '#9a4a5a', 0.625, 0.45, -0.035),
    part(sph(0.018, 4, 3), '#9a4a5a', 0.625, 0.45, 0.035),
    part(cone(0.07, 0.12, 4), '#f09bb0', 0.34, 0.66, -0.1, { rz: 0.3 }),
    part(cone(0.07, 0.12, 4), '#f09bb0', 0.34, 0.66, 0.1, { rz: 0.3 }),
    part(sph(0.028, 6, 4), '#2a2a2a', 0.52, 0.53, -0.08),
    part(sph(0.028, 6, 4), '#2a2a2a', 0.52, 0.53, 0.08),
    part(new THREE.TorusGeometry(0.05, 0.015, 4, 8), '#f09bb0', -0.37, 0.42, 0, { ry: Math.PI / 2 }),
    ...legs,
  ]);
}

// ---------- farm ----------
export function plotBase(w: number, d: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [shade(part(box(w, 0.18, d), '#6e4a30', 0, 0.09, 0), 0.6)];
  // Wooden border.
  for (const z of [-d / 2, d / 2]) parts.push(part(box(w + 0.1, 0.24, 0.1), '#c98f5a', 0, 0.12, z));
  for (const x of [-w / 2, w / 2]) parts.push(part(box(0.1, 0.24, d), '#c98f5a', x, 0.12, 0));
  // Rounded soil ridges.
  for (let i = 0; i < 2; i++) {
    const z = -0.35 + i * 0.7;
    parts.push(part(cyl(0.2, 0.2, w - 0.3, 10), '#5a3a24', 0, 0.16, z, { rz: Math.PI / 2, sy: 1, sx: 0.55 }));
  }
  return mesh(parts);
}

/**
 * Tomato bush tied to a wooden stake: a green stem, tiers of drooping serrated leaves
 * (each leaf a row of leaflets), little yellow flowers and green unripe fruit.
 * `seed` varies the yaw and leaf layout so a row of bushes doesn't look cloned.
 */
export function tomatoPlant(seed = 0): THREE.Mesh {
  const rnd = (k: number) => { const v = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const leafDark = '#2f7a2c', leafMid = '#3f9636', leafLight = '#58ad45', stem = '#4a8a32';
  const parts: THREE.BufferGeometry[] = [
    // Stake with two twine ties, and a mound of dark soil at the base.
    part(box(0.035, 0.82, 0.035), '#9a6b3f', 0.07, 0.41, -0.06),
    part(box(0.05, 0.03, 0.05), '#d9c08a', 0.07, 0.3, -0.06),
    part(box(0.05, 0.03, 0.05), '#d9c08a', 0.07, 0.56, -0.06),
    shade(part(sph(0.13, 10, 6), '#5a3a22', 0, 0.0, 0, { sy: 0.35 }), 0.8),
    // Main stem, slightly leaning on the stake.
    part(cyl(0.018, 0.028, 0.7, 6), stem, 0.02, 0.35, -0.02, { rz: -0.05 }),
  ];
  // Three tiers of leaves around the stem, smaller towards the top.
  // Inner foliage mass so the bush reads full and round from above.
  parts.push(shade(part(sph(0.15, 10, 7), leafDark, 0, 0.3, 0, { sy: 0.75 }), 0.65));
  parts.push(part(sph(0.12, 9, 6), leafMid, 0.03, 0.46, 0.02, { sy: 0.75 }));
  const tiers = [{ y: 0.2, r: 0.24, n: 5 }, { y: 0.36, r: 0.21, n: 5 }, { y: 0.52, r: 0.15, n: 4 }];
  tiers.forEach((t, ti) => {
    for (let i = 0; i < t.n; i++) {
      const a = (i / t.n) * Math.PI * 2 + ti * 0.8 + rnd(ti * 10 + i) * 0.6;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Petiole.
      parts.push(part(cyl(0.008, 0.01, t.r, 4), stem, ca * t.r * 0.5, t.y + 0.02, sa * t.r * 0.5, { ry: -a, rz: Math.PI / 2 - 0.35 }));
      // Leaflets along the petiole, drooping at the tip.
      for (let k = 0; k < 3; k++) {
        const d = t.r * (0.45 + k * 0.32);
        const col = k === 2 ? leafLight : (i + k) % 2 ? leafMid : leafDark;
        const s = 0.085 - k * 0.01;
        parts.push(part(sph(s, 8, 5), col, ca * d, t.y + 0.03 - k * 0.025, sa * d, { ry: -a, rz: -0.3 - k * 0.12, sx: 1.35, sy: 0.5, sz: 1.1 }));
        // Side leaflets.
        if (k < 2) for (const side of [-1, 1]) {
          const px = ca * d - sa * side * 0.06, pz = sa * d + ca * side * 0.06;
          parts.push(part(sph(s * 0.75, 7, 4), leafMid, px, t.y + 0.02 - k * 0.02, pz, { ry: -a + side * 0.6, rz: -0.3, sx: 1.35, sy: 0.5, sz: 1.0 }));
        }
      }
    }
  });
  // Crown of young leaves on top.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rnd(40) * 2;
    parts.push(part(sph(0.06, 7, 4), leafLight, Math.cos(a) * 0.05, 0.66, Math.sin(a) * 0.05, { ry: -a, rz: 0.5, sx: 1.4, sy: 0.5 }));
  }
  // Little yellow star flowers and a truss of green unripe fruit.
  for (let i = 0; i < 2; i++) {
    const a = rnd(50 + i) * Math.PI * 2;
    const fx = Math.cos(a) * 0.1, fz = Math.sin(a) * 0.1, fy = 0.46 + i * 0.14;
    parts.push(part(cone(0.03, 0.025, 5), '#ffd93b', fx, fy, fz, { rx: Math.PI }));
    parts.push(part(sph(0.012, 5, 4), '#f0a020', fx, fy - 0.012, fz));
  }
  // A truss of fruit ripening from green through orange, hanging on the outside.
  const ga = rnd(60) * Math.PI * 2;
  const truss = ['#8cc043', '#c9c23c', '#f08a2c'];
  truss.forEach((c, i) => {
    const a = ga + (i - 1) * 0.45;
    parts.push(part(sph(0.05 - i * 0.004, 9, 7), c, Math.cos(a) * 0.2, 0.3 - Math.abs(i - 1) * 0.03, Math.sin(a) * 0.2, { sy: 0.86 }));
    parts.push(part(cone(0.02, 0.02, 5), '#2f7a2c', Math.cos(a) * 0.2, 0.345 - Math.abs(i - 1) * 0.03, Math.sin(a) * 0.2));
  });
  const m = mesh(parts);
  m.rotation.y = rnd(70) * Math.PI * 2;
  return m;
}

export type PlantKind = 'tomato' | 'corn' | 'wheat' | 'pumpkin' | 'carrot' | 'potato' | 'cucumber' | 'strawberry' | 'cabbage';

export function plant(kind: PlantKind, seed = 0): THREE.Mesh {
  if (kind === 'tomato') return tomatoPlant(seed);
  if (kind === 'carrot') {
    // Feathery tops poking out of the soil with an orange shoulder.
    const parts = [part(cyl(0.045, 0.04, 0.05, 8), '#f28a2a', 0, 0.02, 0)];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + seed;
      parts.push(part(cone(0.04, 0.3, 4), i % 2 ? '#4fae3c' : '#69c24a', Math.cos(a) * 0.04, 0.18, Math.sin(a) * 0.04, { rz: Math.cos(a) * 0.35, rx: Math.sin(a) * 0.35 }));
    }
    return mesh(parts);
  }
  if (kind === 'potato') {
    // Bushy low plant with small white flowers.
    const parts: THREE.BufferGeometry[] = [part(cyl(0.02, 0.03, 0.2, 5), '#4a8a2e', 0, 0.1, 0)];
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + seed;
      parts.push(shade(part(sph(0.12, 8, 6), i % 2 ? '#4f9a3a' : '#5fae45', Math.cos(a) * 0.14, 0.2 + (i % 3) * 0.05, Math.sin(a) * 0.14, { sy: 0.65 }), 0.8));
    }
    parts.push(part(sph(0.025, 5, 4), '#ffffff', 0.04, 0.32, 0.02), part(sph(0.025, 5, 4), '#ffffff', -0.07, 0.3, -0.04));
    return mesh(parts);
  }
  if (kind === 'cucumber') {
    // Vine climbing a little stick trellis.
    const parts: THREE.BufferGeometry[] = [part(cyl(0.012, 0.012, 0.62, 4), '#a8743f', 0, 0.31, 0)];
    for (let i = 0; i < 5; i++) {
      const a = i * 2.2 + seed;
      parts.push(shade(part(cyl(0.09, 0.09, 0.015, 7), i % 2 ? '#3f8f3a' : '#4fa443', Math.cos(a) * 0.08, 0.15 + i * 0.1, Math.sin(a) * 0.08, { rx: 0.5 * Math.sin(a), rz: 0.5 * Math.cos(a) }), 0.8));
    }
    parts.push(part(sph(0.025, 5, 4), '#ffd23f', 0.06, 0.5, 0.05));
    return mesh(parts);
  }
  if (kind === 'strawberry') {
    // Low rosette of trifoliate leaves.
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + seed;
      parts.push(shade(part(sph(0.1, 7, 5), i % 2 ? '#3f9b3a' : '#56b348', Math.cos(a) * 0.15, 0.1 + (i % 2) * 0.04, Math.sin(a) * 0.15, { sy: 0.4 }), 0.8));
    }
    parts.push(part(sph(0.03, 5, 4), '#ffffff', 0, 0.18, 0), part(sph(0.014, 4, 3), '#ffd23f', 0, 0.2, 0));
    return mesh(parts);
  }
  if (kind === 'cabbage') {
    // Wide outer leaves around a pale heart.
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + seed;
      parts.push(shade(part(cyl(0.12, 0.12, 0.02, 8), i % 2 ? '#7fc05a' : '#8fd06a', Math.cos(a) * 0.14, 0.07, Math.sin(a) * 0.14, { rx: 0.45 * Math.sin(a), rz: -0.45 * Math.cos(a) }), 0.8));
    }
    parts.push(part(sph(0.1, 10, 8), '#b8e88a', 0, 0.1, 0, { sy: 0.8 }));
    return mesh(parts);
  }
  if (kind === 'wheat') {
    // A small clump of golden stalks with heavy ears.
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4 + seed, r = 0.05 + (i % 3) * 0.05;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, lean = Math.sin(a * 3) * 0.12;
      parts.push(part(cyl(0.008, 0.012, 0.55, 4), '#c9a84a', x, 0.27, z, { rz: lean }));
      parts.push(part(cap(0.028, 0.1), i % 2 ? '#e8c35a' : '#f0d070', x - lean * 0.55, 0.58, z, { rz: lean }));
      parts.push(part(cone(0.03, 0.22, 3), '#9ab84a', x, 0.15, z, { rz: lean * 3, ry: a }));
    }
    return mesh(parts);
  }
  if (kind === 'pumpkin') {
    // Sprawling vine with big round leaves and curly tendrils.
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + seed;
      parts.push(part(cyl(0.015, 0.02, 0.32, 4), '#5a8a2e', Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15, { ry: -a, rz: Math.PI / 2 - 0.15 }));
      parts.push(shade(part(cyl(0.14, 0.14, 0.02, 9), i % 2 ? '#3f8f3a' : '#4fa443', Math.cos(a) * 0.28, 0.16 + (i % 2) * 0.05, Math.sin(a) * 0.28, { rx: 0.35 * Math.sin(a), rz: 0.35 * Math.cos(a) }), 0.8));
    }
    parts.push(part(sph(0.03, 6, 4), '#ffd23f', 0.05, 0.22, 0.05));
    return mesh(parts);
  }
  if (kind === 'corn') {
    return mesh([
      part(cyl(0.035, 0.045, 0.62, 6), '#5aa83e', 0, 0.31, 0),
      part(cone(0.09, 0.45, 4), '#6cbf48', 0.08, 0.35, 0, { rz: -0.7 }),
      part(cone(0.09, 0.45, 4), '#7fcf55', -0.08, 0.45, 0.02, { rz: 0.7 }),
      part(cone(0.07, 0.35, 4), '#5aa83e', 0, 0.5, 0.07, { rx: 0.7 }),
      part(cone(0.03, 0.14, 4), '#e8d06a', 0, 0.68, 0),
    ]);
  }
  return tomatoPlant(seed);
}

export function fence(w: number, d: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const posts = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(2, Math.round(len / 0.7) + 1);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      parts.push(part(box(0.09, 0.42, 0.09), '#c98f5a', x0 + (x1 - x0) * t, 0.21, z0 + (z1 - z0) * t));
      parts.push(part(cone(0.065, 0.07, 4), '#d9a066', x0 + (x1 - x0) * t, 0.455, z0 + (z1 - z0) * t, { ry: Math.PI / 4 }));
    }
    const ry = Math.atan2(-(z1 - z0), x1 - x0);
    for (const y of [0.18, 0.34]) parts.push(part(box(len, 0.06, 0.05), '#e7b47c', (x0 + x1) / 2, y, (z0 + z1) / 2, { ry }));
  };
  const hw = w / 2, hd = d / 2;
  posts(-hw, -hd, hw, -hd);
  posts(hw, -hd, hw, hd);
  posts(-hw, hd, -0.35, hd); // gap at the front so it reads as open
  posts(0.35, hd, hw, hd);
  posts(-hw, -hd, -hw, hd);
  return mesh(parts);
}

export function coopHouse(): THREE.Mesh {
  return mesh([
    shade(part(box(0.9, 0.6, 0.7), '#e86a4f', 0, 0.3, 0), 0.75),
    part(box(0.94, 0.06, 0.74), '#ffffff', 0, 0.6, 0),
    part(cone(0.72, 0.42, 4), '#a0503c', 0, 0.84, 0, { ry: Math.PI / 4, sz: 0.8 }),
    part(box(0.28, 0.32, 0.02), '#3a2a22', 0, 0.2, 0.36),
    part(box(0.16, 0.16, 0.02), '#fff3c4', 0.28, 0.4, 0.36),
    part(box(0.5, 0.04, 0.12), '#c98f5a', 0, 0.02, 0.46, { rx: -0.3 }),
  ], [part(box(0.13, 0.13, 0.025), '#ffd88a', 0.28, 0.4, 0.365, { glow: 1.6 })]);
}

export function hay(): THREE.Mesh {
  return mesh([
    part(cyl(0.3, 0.3, 0.45, 14), '#f2d06b', 0, 0.3, 0, { rx: Math.PI / 2 }),
    part(cyl(0.31, 0.31, 0.05, 14), '#d9b04a', 0, 0.3, 0.12, { rx: Math.PI / 2 }),
    part(cyl(0.31, 0.31, 0.05, 14), '#d9b04a', 0, 0.3, -0.12, { rx: Math.PI / 2 }),
    part(cyl(0.18, 0.2, 0.2, 10), '#7ab6d9', 0, 0.1, 0.5),
  ]);
}

// ---------- market ----------
/** Item spots on a stall: a low front tier, then a raised back tier, so every item is in view. */
export function stallSlot(w: number, d: number, cols: number, i: number): { x: number; y: number; z: number } {
  const row = i < cols ? 0 : 1;
  const c = i % cols;
  return { x: -w / 2 + (c + 0.5) * (w / cols), y: row ? 0.87 : 0.69, z: row ? -d / 4 + 0.02 : d / 4 };
}

export function stall(w: number, d: number, awning: string, cols: number): THREE.Mesh {
  const wood = '#c98a52', light = '#e9b27a', dark = '#a86d3d';
  const parts: THREE.BufferGeometry[] = [
    shade(part(box(w, 0.55, d), wood, 0, 0.275, 0), 0.6),
    // Front tier (low) and back tier (raised) of crates.
    part(box(w + 0.06, 0.12, d / 2), light, 0, 0.61, d / 4),
    shade(part(box(w + 0.06, 0.3, d / 2), dark, 0, 0.7, -d / 4), 0.8),
    part(box(w + 0.06, 0.03, d / 2), light, 0, 0.86, -d / 4),
  ];
  // Front planks and crate dividers.
  for (let i = 0; i <= 4; i++) parts.push(part(box(0.04, 0.5, 0.02), dark, -w / 2 + 0.15 + i * ((w - 0.3) / 4), 0.28, d / 2 + 0.005));
  for (let c = 0; c <= cols; c++) {
    const x = -w / 2 + c * (w / cols);
    parts.push(part(box(0.04, 0.1, d / 2 - 0.04), light, x, 0.72, d / 4));
    parts.push(part(box(0.04, 0.1, d / 2 - 0.04), light, x, 0.92, -d / 4));
  }
  // Canopy hangs behind the goods, held by two back posts.
  for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) parts.push(part(cyl(0.05, 0.05, 2.0, 8), '#e9d6b5', x, 1.0, -d / 2 - 0.05));
  const stripes = 7;
  const sw = (w + 0.4) / stripes;
  for (let i = 0; i < stripes; i++) {
    const c = i % 2 ? '#ffffff' : awning;
    const x = -w / 2 - 0.2 + sw * (i + 0.5);
    parts.push(part(box(sw, 0.05, 1.1), c, x, 2.12, -d / 2 - 0.3, { rx: 0.32 }));
    parts.push(part(cyl(sw / 2, sw / 2, 0.04, 10), c, x, 1.93, -d / 2 + 0.22, { rx: Math.PI / 2 }));
  }
  // Coloured sign board on top.
  parts.push(part(box(w * 0.55, 0.32, 0.06), awning, 0, 2.6, -d / 2 - 0.5, { rx: 0.32 }));
  parts.push(part(box(w * 0.55 + 0.08, 0.05, 0.08), '#ffffff', 0, 2.42, -d / 2 - 0.44, { rx: 0.32 }));
  const glow = stallLights(w, d).map((l) => part(sph(0.045, 6, 4), l.c, l.x, l.y, l.z, { glow: 2.2 }));
  return mesh(parts, glow);
}

/** Awning color of each product's shelf. */
export const SHELF_COLORS: Record<string, string> = {
  tomato: '#e8453c', corn: '#f0a91e', egg: '#ff8fb0', milk: '#4a8fe8',
  truffle: '#8a5a3c', juice: '#ff8a2a', cheese: '#e6b02a', pie: '#b8663a',
  honey: '#f2a81d', apple: '#d93a3a', cider: '#c9862a', icecream: '#ff8fc7', bread: '#b8763a',
  pumpkin: '#f08a24', gingerbread: '#2fa35a', fish: '#3a8fd0', smoked: '#8a5a3c',
  carrot: '#f28a2a', potato: '#a8804a', chips: '#ffd23f', cucumber: '#3f9b3a', pickles: '#7fa83a',
  strawberry: '#ff4f6a', jam: '#c8283e', cabbage: '#8fd06a', salad: '#2fb37a', burger: '#d9532c',
};

/** Height of the small shelf sign, where the product's mascot item sits. */
export const SHELF_SIGN_Y = 1.72;

/** Compact single-product market shelf: crate cabinet, two tiers, little striped roof and a sign. */
export function shelf(w: number, d: number, awning: string, cols: number): THREE.Mesh {
  const wood = '#c98a52', light = '#e9b27a', dark = '#a86d3d';
  const parts: THREE.BufferGeometry[] = [
    shade(part(box(w, 0.55, d), wood, 0, 0.275, 0), 0.6),
    part(box(w + 0.04, 0.04, d + 0.04), dark, 0, 0.02, 0),
    part(box(w + 0.06, 0.12, d / 2), light, 0, 0.61, d / 4),
    shade(part(box(w + 0.06, 0.3, d / 2), dark, 0, 0.7, -d / 4), 0.8),
    part(box(w + 0.06, 0.03, d / 2), light, 0, 0.86, -d / 4),
    // A colored band along the front says whose shelf it is.
    part(box(w + 0.02, 0.12, 0.03), awning, 0, 0.42, d / 2 + 0.01),
  ];
  for (let i = 0; i <= 2; i++) parts.push(part(box(0.035, 0.5, 0.02), dark, -w / 2 + 0.12 + i * ((w - 0.24) / 2), 0.28, d / 2 + 0.005));
  for (let c = 0; c <= cols; c++) {
    const x = -w / 2 + c * (w / cols);
    parts.push(part(box(0.035, 0.09, d / 2 - 0.04), light, x, 0.71, d / 4));
    parts.push(part(box(0.035, 0.09, d / 2 - 0.04), light, x, 0.91, -d / 4));
  }
  // Two back posts and a small striped roof.
  for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) parts.push(part(cyl(0.04, 0.04, 1.55, 8), '#e9d6b5', x, 0.78, -d / 2 + 0.02));
  const stripes = 5;
  const sw = (w + 0.24) / stripes;
  for (let i = 0; i < stripes; i++) {
    const c = i % 2 ? '#fff8ec' : awning;
    const x = -w / 2 - 0.12 + sw * (i + 0.5);
    parts.push(part(box(sw, 0.04, 0.8), c, x, 1.5, -d / 2 + 0.2, { rx: 0.28 }));
    parts.push(part(cyl(sw / 2, sw / 2, 0.035, 10), c, x, 1.39, -d / 2 + 0.58, { rx: Math.PI / 2 }));
  }
  // Round sign on top holding the product mascot.
  parts.push(part(cyl(0.3, 0.3, 0.05, 18), '#fff8ec', 0, SHELF_SIGN_Y - 0.05, -d / 2 + 0.05, { rx: Math.PI / 2 - 0.2 }));
  parts.push(part(cyl(0.34, 0.34, 0.04, 18), awning, 0, SHELF_SIGN_Y - 0.05, -d / 2 + 0.03, { rx: Math.PI / 2 - 0.2 }));
  const glow = stallLights(w, d).map((l) => part(sph(0.04, 6, 4), l.c, l.x, l.y, l.z, { glow: 2.2 }));
  return mesh(parts, glow);
}

/** Positions (local) of the stall fairy lights along the canopy edge, for halos. */
export function stallLights(w: number, d: number): { x: number; y: number; z: number; c: string }[] {
  if (w < 2) {
    // Small shelves: three bulbs under the roof edge.
    return [0, 1, 2].map((i) => ({ x: -w / 2 + 0.1 + i * ((w - 0.2) / 2), y: 1.33, z: -d / 2 + 0.55, c: i === 1 ? '#ffc35a' : i ? '#7fd0ff' : '#ff7fae' }));
  }
  const n = 7;
  return Array.from({ length: n }, (_, i) => ({
    x: -w / 2 + 0.05 + i * ((w - 0.1) / (n - 1)),
    y: 1.84 - Math.sin((i / (n - 1)) * Math.PI) * 0.08,
    z: -d / 2 + 0.25,
    c: i % 3 === 0 ? '#ffc35a' : i % 3 === 1 ? '#ff7fae' : '#7fd0ff',
  }));
}
export function blender(): THREE.Mesh {
  return mesh([
    shade(part(box(1.2, 0.8, 1.2), '#d8413b', 0, 0.4, 0), 0.65),
    part(box(1.26, 0.08, 1.26), '#b8322e', 0, 0.82, 0),
    part(cyl(0.3, 0.26, 0.2, 16), '#2b2b2b', 0, 0.95, 0),
    part(cyl(0.34, 0.28, 0.75, 16), '#cfeefa', 0, 1.42, 0),
    part(cyl(0.3, 0.25, 0.45, 16), '#ff6a4a', 0, 1.28, 0),
    part(cyl(0.36, 0.36, 0.1, 16), '#2b2b2b', 0, 1.84, 0),
  ], [
    part(box(0.12, 0.12, 0.05), '#7dff8a', -0.3, 0.55, 0.61, { glow: 2 }),
    part(box(0.12, 0.12, 0.05), '#ffd640', 0, 0.55, 0.61, { glow: 2 }),
  ]);
}

export function cheeseVat(): THREE.Mesh {
  return mesh([
    shade(part(box(1.2, 0.5, 1.2), '#7d9db5', 0, 0.25, 0), 0.65),
    shade(part(cyl(0.55, 0.5, 0.75, 18), '#e8eef2', 0, 0.85, 0), 0.75),
    part(cyl(0.56, 0.56, 0.05, 18), '#b9c6cf', 0, 0.7, 0),
    part(cyl(0.5, 0.5, 0.05, 18), '#ffd65c', 0, 1.2, 0),
    part(cyl(0.03, 0.03, 0.7, 6), '#8a8a8a', 0.15, 1.4, 0, { rz: 0.4 }),
  ], [part(box(0.1, 0.1, 0.04), '#7dff8a', 0.4, 0.3, 0.61, { glow: 2 })]);
}

export function oven(): THREE.Mesh {
  return mesh([
    shade(part(box(1.25, 1.05, 1.15), '#c2643f', 0, 0.52, 0), 0.6),
    part(box(1.3, 0.12, 1.2), '#9a4b2f', 0, 1.1, 0),
    part(cyl(0.34, 0.34, 0.05, 14, ), '#3a2320', 0, 0.55, 0.57, { rx: Math.PI / 2, sy: 1 }),
    part(box(0.25, 0.6, 0.25), '#8a8a8a', 0.35, 1.45, -0.3),
    part(box(0.3, 0.06, 0.3), '#6a6a6a', 0.35, 1.76, -0.3),
  ], [part(cyl(0.27, 0.27, 0.04, 14), '#ff8a2a', 0, 0.55, 0.59, { rx: Math.PI / 2, glow: 2.2 })]);
}

export function tray(): THREE.Mesh {
  return mesh([shade(part(box(0.9, 0.45, 0.8), '#d9a066', 0, 0.22, 0), 0.65), part(box(0.96, 0.05, 0.86), '#e9c08e', 0, 0.47, 0)]);
}

export function registerDesk(w: number, d: number): THREE.Mesh {
  return mesh([
    shade(part(box(w, 0.75, d), '#56c6b2', 0, 0.37, 0), 0.65),
    part(box(w + 0.06, 0.07, d + 0.06), '#7fe0cf', 0, 0.77, 0),
    part(box(0.44, 0.3, 0.32), '#2e3a44', -0.38, 0.95, -0.1),
    part(box(0.4, 0.26, 0.05), '#3d5161', -0.38, 1.22, -0.26, { rx: -0.3 }),
  ], [part(box(0.3, 0.18, 0.03), '#7dffb0', -0.38, 1.23, -0.225, { rx: -0.3, glow: 1.8 })]);
}

export const BILL = merge([part(box(0.36, 0.06, 0.2), '#4fbf6a'), part(box(0.1, 0.065, 0.21), '#3a9a52')]);

// ---------- decoration ----------
export function tree(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.1, 0.13, 0.5, 6), '#8a5a3a', 0, 0.25, 0),
    shade(part(cone(0.62, 0.9, 9), '#3a9656', 0, 0.85, 0), 0.65),
    shade(part(cone(0.48, 0.75, 9), '#47ad63', 0, 1.3, 0), 0.7),
    shade(part(cone(0.32, 0.6, 9), '#58c272', 0, 1.7, 0), 0.75),
  ]);
}
export function roundTree(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.09, 0.14, 0.7, 7), '#946240', 0, 0.35, 0),
    shade(part(sph(0.55, 12, 10), '#4cae5a', 0, 1.05, 0), 0.6),
    shade(part(sph(0.38, 10, 8), '#5cc06a', 0.3, 1.3, 0.15), 0.7),
    shade(part(sph(0.34, 10, 8), '#43a052', -0.3, 1.2, -0.15), 0.7),
    part(sph(0.06, 6, 4), '#ff5a4a', 0.4, 1.0, 0.38),
    part(sph(0.06, 6, 4), '#ff5a4a', -0.2, 1.25, 0.45),
    part(sph(0.06, 6, 4), '#ff5a4a', 0.1, 0.85, -0.5),
  ]);
}
export function bush(): THREE.BufferGeometry {
  return merge([
    shade(part(sph(0.32, 10, 8), '#4fae5a', 0, 0.2, 0, { sy: 0.75 }), 0.65),
    shade(part(sph(0.22, 10, 8), '#5cbd66', 0.25, 0.18, 0.05, { sy: 0.75 }), 0.7),
    part(sph(0.04, 5, 4), '#ffffff', 0.1, 0.4, 0.15),
    part(sph(0.04, 5, 4), '#ffd23f', -0.15, 0.35, 0.2),
  ]);
}
export function rock(): THREE.BufferGeometry {
  return merge([
    shade(part(new THREE.DodecahedronGeometry(0.22, 0), '#b9bec4', 0, 0.08, 0, { sy: 0.5 }), 0.7),
    part(new THREE.DodecahedronGeometry(0.1, 0), '#a5abb2', 0.2, 0.04, 0.08, { sy: 0.6 }),
  ]);
}
export function flower(color: string): THREE.BufferGeometry {
  return merge([
    part(cyl(0.01, 0.01, 0.16, 3), '#4c9a3c', 0, 0.08, 0),
    part(sph(0.05, 6, 4), color, 0, 0.17, 0, { sy: 0.6 }),
    part(sph(0.022, 4, 3), '#ffe066', 0, 0.19, 0),
  ]);
}
export function tuft(): THREE.BufferGeometry {
  const g = merge([
    part(cone(0.035, 0.22, 3), '#6fbf4e', 0, 0.11, 0, { rz: 0.25 }),
    part(cone(0.035, 0.26, 3), '#7dcb58', 0.05, 0.13, 0.02, { rz: -0.2 }),
    part(cone(0.03, 0.18, 3), '#68b84a', -0.04, 0.09, 0.04, { rx: 0.3 }),
  ]);
  return shade(g, 0.55);
}
export function stone(): THREE.BufferGeometry {
  return part(cyl(0.26, 0.28, 0.05, 7), '#e3cfa6', 0, 0.025, 0);
}
export function lampPost(): THREE.Mesh {
  return mesh([
    part(cyl(0.12, 0.14, 0.1, 8), '#3d4650', 0, 0.05, 0),
    part(cyl(0.035, 0.045, 1.9, 8), '#3d4650', 0, 1.0, 0),
    part(cyl(0.13, 0.08, 0.06, 8), '#3d4650', 0, 2.0, 0),
    part(cone(0.16, 0.14, 8), '#3d4650', 0, 2.3, 0),
  ], [part(sph(0.1, 10, 8), '#ffe0a0', 0, 2.12, 0, { glow: 2.4, sy: 1.2 })]);
}
export function bench(): THREE.Mesh {
  return mesh([
    part(box(0.9, 0.06, 0.32), '#c98f5a', 0, 0.35, 0),
    part(box(0.9, 0.22, 0.05), '#c98f5a', 0, 0.52, -0.15),
    part(box(0.06, 0.35, 0.28), '#3d4650', -0.38, 0.17, 0),
    part(box(0.06, 0.35, 0.28), '#3d4650', 0.38, 0.17, 0),
  ]);
}

// ---------- scenery props ----------
export function barrel(): THREE.BufferGeometry {
  return merge([
    shade(part(cyl(0.24, 0.21, 0.56, 12), '#b9773f', 0, 0.28, 0), 0.65),
    part(cyl(0.245, 0.245, 0.04, 12), '#5d6670', 0, 0.12, 0),
    part(cyl(0.255, 0.255, 0.04, 12), '#5d6670', 0, 0.42, 0),
    part(cyl(0.2, 0.2, 0.02, 12), '#d39a5c', 0, 0.565, 0),
  ]);
}
export function crate(): THREE.BufferGeometry {
  return merge([
    shade(part(box(0.5, 0.42, 0.5), '#d6a463', 0, 0.21, 0), 0.7),
    part(box(0.52, 0.05, 0.08), '#a8743f', 0, 0.36, 0.22),
    part(box(0.52, 0.05, 0.08), '#a8743f', 0, 0.06, 0.22),
    part(box(0.08, 0.42, 0.52), '#a8743f', 0.22, 0.21, 0),
    part(sph(0.07, 6, 5), '#e8453c', -0.1, 0.45, -0.05),
    part(sph(0.07, 6, 5), '#ff8a2a', 0.06, 0.45, 0.08),
    part(sph(0.07, 6, 5), '#7ccf4f', 0.1, 0.45, -0.1),
  ]);
}
/** Wooden planter box full of flowers. */
export function planter(w: number): THREE.BufferGeometry {
  const parts = [shade(part(box(w, 0.3, 0.5), '#b57a45', 0, 0.15, 0), 0.7), part(box(w - 0.08, 0.04, 0.42), '#6e4a30', 0, 0.3, 0)];
  const cols = ['#ff6b8a', '#ffd23f', '#ffffff', '#b07cff', '#ff8a3d'];
  const n = Math.round(w / 0.22);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.14 + i * ((w - 0.28) / Math.max(1, n - 1));
    const z = (i % 2 ? 0.08 : -0.08);
    parts.push(part(sph(0.1, 7, 5), i % 3 ? '#4fae5a' : '#3f9a4c', x, 0.38, z, { sy: 0.8 }));
    parts.push(part(sph(0.055, 6, 4), cols[i % cols.length], x + 0.02, 0.47, z + 0.03));
  }
  return merge(parts);
}
export function haystack(): THREE.BufferGeometry {
  return merge([
    shade(part(cyl(0.45, 0.55, 0.5, 12), '#e8c25a', 0, 0.25, 0), 0.7),
    shade(part(sph(0.45, 12, 8), '#f0cf6a', 0, 0.5, 0, { sy: 0.7 }), 0.8),
    part(cyl(0.46, 0.46, 0.04, 12), '#c99d3c', 0, 0.3, 0),
  ]);
}
export function wheelbarrow(): THREE.BufferGeometry {
  return merge([
    shade(part(box(0.7, 0.25, 0.45), '#d0563c', 0.05, 0.42, 0, { rz: -0.12 }), 0.75),
    part(box(0.62, 0.06, 0.38), '#7ccf4f', 0.05, 0.56, 0),
    part(cyl(0.16, 0.16, 0.08, 12), '#3d4650', 0.42, 0.16, 0, { rx: Math.PI / 2 }),
    part(box(0.6, 0.04, 0.04), '#8a5a3a', -0.4, 0.42, 0.17, { rz: 0.15 }),
    part(box(0.6, 0.04, 0.04), '#8a5a3a', -0.4, 0.42, -0.17, { rz: 0.15 }),
  ]);
}
export function reed(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.015, 0.02, 0.6, 4), '#5f9a3e', 0, 0.3, 0),
    part(cyl(0.04, 0.04, 0.14, 6), '#7a4b2c', 0, 0.58, 0),
    part(cyl(0.012, 0.018, 0.45, 4), '#6faa48', 0.06, 0.22, 0.03, { rz: -0.2 }),
  ]);
}
export function lilyPad(): THREE.BufferGeometry {
  return merge([
    part(cyl(0.18, 0.18, 0.015, 10), '#4fae5a', 0, 0, 0),
    part(sph(0.05, 6, 4), '#ffb3d1', 0.05, 0.03, 0.02, { sy: 0.6 }),
  ]);
}
/** Oval pond: sandy rim, stones, and a separate glossy water surface. */
export function pondRim(rx: number, rz: number): THREE.BufferGeometry {
  const parts = [part(cyl(1, 1, 0.06, 28), '#e3cd9a', 0, 0.03, 0, { sx: rx + 0.35, sz: rz + 0.35 })];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.sin(i * 7) * 0.1;
    const s = 0.12 + ((i * 37) % 5) * 0.025;
    parts.push(shade(part(new THREE.DodecahedronGeometry(s, 0), i % 2 ? '#b9bec4' : '#a5abb2', Math.cos(a) * (rx + 0.22), 0.06, Math.sin(a) * (rz + 0.22), { sy: 0.55 }), 0.7));
  }
  return merge(parts);
}
/** Strings of colourful triangle flags hanging between points. */
export function bunting(points: { x: number; y: number; z: number }[], sag = 0.35): THREE.BufferGeometry {
  const cols = ['#e8453c', '#ffd23f', '#3b7be8', '#2fbf71', '#ff8a3d', '#ff7bb0'];
  const parts: THREE.BufferGeometry[] = [];
  let k = 0;
  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s], b = points[s + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(2, Math.round(len / 0.45));
    const ry = Math.atan2(-(b.z - a.z), b.x - a.x);
    const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag, z: a.z + (b.z - a.z) * t });
    for (let i = 0; i < n; i++) {
      const p0 = at(i / n), p1 = at((i + 1) / n);
      const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2, z: (p0.z + p1.z) / 2 };
      parts.push(part(box(len / n, 0.02, 0.02), '#f6efe2', mid.x, mid.y, mid.z, { ry, rz: Math.atan2(p1.y - p0.y, len / n) }));
      const tri = new THREE.ConeGeometry(0.13, 0.3, 3);
      parts.push(part(tri, cols[k++ % cols.length], mid.x, mid.y - 0.16, mid.z, { rx: Math.PI, ry: ry + Math.PI / 6, sz: 0.25 }));
    }
  }
  return merge(parts);
}
export function pole(h: number): THREE.BufferGeometry {
  return merge([part(cyl(0.05, 0.06, h, 8), '#c98f5a', 0, h / 2, 0), part(sph(0.08, 8, 6), '#ffd23f', 0, h + 0.04, 0)]);
}
/** Two flat wings; the renderer flaps them by scaling X. */
export function butterflyWing(color: string): THREE.BufferGeometry {
  return merge([
    part(cyl(0.09, 0.09, 0.01, 8), color, 0.08, 0, 0.02, { sz: 1.2 }),
    part(cyl(0.06, 0.06, 0.01, 8), color, 0.06, 0, -0.08),
    part(sph(0.025, 5, 4), '#ffffff', 0.1, 0.01, 0.03),
  ]);
}
/** Wooden feed trough, long side along Z. */
export function trough(): THREE.Mesh {
  return mesh([
    shade(part(box(0.42, 0.22, 0.85), '#a8743f', 0, 0.2, 0), 0.7),
    part(box(0.32, 0.04, 0.75), '#5a3b24', 0, 0.3, 0),
    part(box(0.08, 0.12, 0.08), '#7a4f2e', -0.15, 0.05, -0.36),
    part(box(0.08, 0.12, 0.08), '#7a4f2e', 0.15, 0.05, -0.36),
    part(box(0.08, 0.12, 0.08), '#7a4f2e', -0.15, 0.05, 0.36),
    part(box(0.08, 0.12, 0.08), '#7a4f2e', 0.15, 0.05, 0.36),
  ]);
}

/** Green bin with a dark lid and a white stripe. */
export function trashBin(): THREE.Mesh {
  return mesh([
    shade(part(cyl(0.3, 0.25, 0.7, 14), '#3aa65a', 0, 0.35, 0), 0.65),
    part(cyl(0.305, 0.305, 0.08, 14), '#ffffff', 0, 0.45, 0),
    part(cyl(0.34, 0.34, 0.07, 14), '#2c7a44', 0, 0.74, 0),
    part(box(0.22, 0.05, 0.06), '#2c7a44', 0, 0.8, 0),
    part(box(0.12, 0.12, 0.02), '#ffffff', 0, 0.3, 0.27),
  ]);
}

/** Wholesale truck, nose towards -X: cab, open cargo bed, four wheels (wheels are a separate mesh). */
export function truckBody(): THREE.Mesh {
  return mesh([
    // Chassis and bed.
    shade(part(box(3.1, 0.22, 1.4), '#3d4650', 0, 0.42, 0), 0.8),
    shade(part(box(1.95, 0.12, 1.4), '#c98f5a', 0.55, 0.6, 0), 0.8),
    part(box(1.95, 0.24, 0.08), '#e0a868', 0.55, 0.76, 0.66),
    part(box(1.95, 0.24, 0.08), '#e0a868', 0.55, 0.76, -0.66),
    part(box(0.08, 0.24, 1.4), '#e0a868', 1.5, 0.76, 0),
    part(box(0.08, 0.36, 1.4), '#e0a868', -0.4, 0.82, 0),
    // Cab.
    shade(part(box(1.05, 0.95, 1.4), '#e8453c', -1.0, 1.0, 0), 0.7),
    part(box(0.55, 0.42, 1.42), '#bfe6ff', -1.12, 1.22, 0),
    part(box(0.06, 0.42, 1.2), '#bfe6ff', -1.53, 1.22, 0),
    part(box(1.1, 0.08, 1.45), '#c23a33', -1.0, 1.5, 0),
    part(box(0.1, 0.25, 1.3), '#3d4650', -1.56, 0.6, 0),
    part(box(0.06, 0.12, 0.2), '#fff4c0', -1.56, 0.78, 0.5),
    part(box(0.06, 0.12, 0.2), '#fff4c0', -1.56, 0.78, -0.5),
    // Sign on the cab roof.
    part(box(0.7, 0.3, 0.06), '#ffd23f', -1.0, 1.75, 0),
  ]);
}
export function truckWheels(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-1.0, 0.95]) for (const z of [-0.72, 0.72]) {
    parts.push(part(cyl(0.3, 0.3, 0.2, 14), '#2a2f36', x, 0.3, z, { rx: Math.PI / 2 }));
    parts.push(part(cyl(0.14, 0.14, 0.22, 10), '#c6ccd3', x, 0.3, z, { rx: Math.PI / 2 }));
  }
  return mesh(parts);
}
// ---------- new farm buildings ----------

/** A small apple tree; ripe apples are drawn by the renderer on the canopy. */
export function appleTree(seed = 0): THREE.Mesh {
  const rot = seed * 1.7;
  return mesh([
    part(cyl(0.07, 0.1, 0.6, 7), '#8a5a3a', 0, 0.3, 0),
    shade(part(sph(0.42, 12, 10), '#3f9e4a', 0, 0.85, 0, { sy: 0.85 }), 0.6),
    shade(part(sph(0.28, 10, 8), '#52b35a', Math.cos(rot) * 0.22, 1.02, Math.sin(rot) * 0.22), 0.7),
    shade(part(sph(0.26, 10, 8), '#46a752', -Math.cos(rot) * 0.24, 0.95, -Math.sin(rot) * 0.2), 0.7),
    part(sph(0.03, 5, 4), '#ffffff', 0.2, 1.1, 0.25),
    part(sph(0.03, 5, 4), '#ffd3e0', -0.25, 0.95, 0.2),
  ]);
}

/** Grassy orchard ground with a low hedge border. */
export function orchardBase(w: number, d: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [part(box(w, 0.06, d), '#7cb04a', 0, 0.03, 0)];
  for (const z of [-d / 2, d / 2]) parts.push(part(box(w, 0.18, 0.14), '#4f9a3e', 0, 0.09, z));
  for (const x of [-w / 2, w / 2]) parts.push(part(box(0.14, 0.18, d), '#4f9a3e', x, 0.09, 0));
  return mesh(parts);
}

/** Painted beehive: stacked boxes on legs with a roof and an entrance slot. */
export function beehive(color: string): THREE.Mesh {
  return mesh([
    part(box(0.06, 0.18, 0.06), '#7a4f2e', -0.22, 0.09, -0.18), part(box(0.06, 0.18, 0.06), '#7a4f2e', 0.22, 0.09, -0.18),
    part(box(0.06, 0.18, 0.06), '#7a4f2e', -0.22, 0.09, 0.18), part(box(0.06, 0.18, 0.06), '#7a4f2e', 0.22, 0.09, 0.18),
    shade(part(box(0.56, 0.24, 0.48), color, 0, 0.3, 0), 0.8),
    shade(part(box(0.56, 0.24, 0.48), '#fff1c4', 0, 0.55, 0), 0.85),
    part(box(0.6, 0.05, 0.52), '#e8c27a', 0, 0.43, 0),
    part(box(0.66, 0.06, 0.58), '#b8663a', 0, 0.7, 0, { rx: 0.08 }),
    part(box(0.22, 0.04, 0.02), '#3a2a22', 0, 0.24, 0.245),
  ]);
}

/** Wooden fishing dock reaching into the lake, with a rod, a bucket and a lantern. */
export function dock(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) parts.push(shade(part(box(1.5, 0.08, 0.36), i % 2 ? '#c98f5a' : '#b97f4a', 0, 0.22, -0.4 + i * 0.4), 0.85));
  for (const x of [-0.7, 0.7]) for (const z of [-0.4, 1.2, 2.8]) parts.push(part(cyl(0.07, 0.07, 0.6, 7), '#7a4f2e', x, 0.0, z));
  // Rod leaning on a post with the line hanging into the water.
  parts.push(part(cyl(0.015, 0.025, 1.8, 5), '#5a3a22', 0.55, 0.85, 2.6, { rx: 0.7 }));
  parts.push(part(cyl(0.004, 0.004, 0.9, 3), '#ffffff', 0.55, 0.9, 3.55));
  parts.push(part(sph(0.05, 6, 4), '#e8453c', 0.55, 0.45, 3.6));
  // Bucket for the catch.
  parts.push(shade(part(cyl(0.2, 0.17, 0.3, 12), '#8aa0b5', -0.45, 0.41, -0.2), 0.7));
  parts.push(part(cyl(0.18, 0.18, 0.02, 12), '#4cb6df', -0.45, 0.54, -0.2));
  // Lantern post.
  parts.push(part(cyl(0.04, 0.05, 1.3, 6), '#3d4650', -0.65, 0.85, 2.8));
  return mesh(parts, [part(sph(0.08, 8, 6), '#ffe0a0', -0.65, 1.55, 2.8, { glow: 2.4 })]);
}

/** Little rowing boat for the lake. */
export function boat(): THREE.BufferGeometry {
  return merge([
    shade(part(sph(0.5, 12, 8), '#d0563c', 0, 0.12, 0, { sx: 1.8, sy: 0.4, sz: 0.8 }), 0.7),
    part(cyl(0.42, 0.42, 0.04, 12), '#e9c08e', 0, 0.22, 0, { sx: 1.8, sz: 0.75 }),
    part(box(0.08, 0.05, 0.7), '#c98f5a', 0, 0.26, 0),
    part(box(1.2, 0.03, 0.06), '#8a5a3a', 0.1, 0.3, 0.3, { ry: 0.3 }),
  ]);
}

export function press(): THREE.Mesh {
  return mesh([
    shade(part(box(1.2, 0.35, 1.2), '#8a5a3a', 0, 0.17, 0), 0.65),
    shade(part(cyl(0.48, 0.44, 0.6, 16), '#c98f5a', 0, 0.65, 0), 0.7),
    part(cyl(0.49, 0.49, 0.05, 16), '#5d6670', 0, 0.5, 0), part(cyl(0.49, 0.49, 0.05, 16), '#5d6670', 0, 0.85, 0),
    part(cyl(0.42, 0.42, 0.03, 16), '#e9b03c', 0, 0.94, 0),
    part(box(0.12, 0.9, 0.12), '#5a3a22', -0.5, 0.9, 0), part(box(0.12, 0.9, 0.12), '#5a3a22', 0.5, 0.9, 0),
    part(box(1.2, 0.12, 0.16), '#5a3a22', 0, 1.38, 0),
    part(cyl(0.05, 0.05, 0.5, 8), '#8a8a8a', 0, 1.15, 0),
    part(cyl(0.02, 0.02, 0.7, 6), '#8a8a8a', 0, 1.47, 0, { rz: Math.PI / 2 }),
    part(sph(0.08, 8, 6), '#e5352b', 0.35, 0.98, 0.25), part(sph(0.08, 8, 6), '#7ccf4f', -0.3, 0.98, -0.2),
  ]);
}

/** Ice cream cart with a striped umbrella. */
export function creamery(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    shade(part(box(1.2, 0.7, 1.0), '#fff4f8', 0, 0.45, 0), 0.75),
    part(box(1.24, 0.12, 1.04), '#ff8fc7', 0, 0.38, 0),
    part(box(1.24, 0.06, 1.04), '#ffd6e6', 0, 0.82, 0),
    part(cyl(0.18, 0.18, 0.1, 14), '#3d4650', -0.4, 0.18, 0.52, { rx: Math.PI / 2 }),
    part(cyl(0.18, 0.18, 0.1, 14), '#3d4650', 0.4, 0.18, 0.52, { rx: Math.PI / 2 }),
    part(cyl(0.03, 0.03, 1.2, 6), '#e9d6b5', 0.35, 1.4, -0.2),
    part(sph(0.12, 10, 8), '#ffd6e6', -0.25, 0.92, 0), part(sph(0.11, 10, 8), '#fff4dc', 0.0, 0.92, 0.05), part(sph(0.11, 10, 8), '#8a5a3a', 0.22, 0.92, -0.05),
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(part(cone(0.32, 0.3, 3), i % 2 ? '#ffffff' : '#ff8fc7', 0.35 + Math.cos(a + 0.4) * 0.28, 1.95, -0.2 + Math.sin(a + 0.4) * 0.28, { ry: -a, rz: Math.PI / 2 - 0.35 }));
  }
  parts.push(part(cone(0.62, 0.28, 16), '#ff8fc7', 0.35, 2.05, -0.2));
  return mesh(parts, [part(box(0.5, 0.12, 0.03), '#ff9adf', 0, 0.6, 0.51, { glow: 1.6 })]);
}

/** Windmill: stone tower, cap, and four sails as a child mesh the renderer spins. */
export function mill(): THREE.Mesh {
  const m = mesh([
    shade(part(cyl(0.45, 0.62, 1.6, 10), '#e8dcc6', 0, 0.8, 0), 0.6),
    part(cone(0.58, 0.55, 10), '#b8663a', 0, 1.88, 0),
    part(box(0.3, 0.45, 0.04), '#7a4f2e', 0, 0.3, 0.6),
    part(box(0.2, 0.2, 0.03), '#bfe6ff', 0, 1.1, 0.53),
    part(cyl(0.06, 0.06, 0.3, 8), '#5a3a22', 0, 1.6, 0.6, { rx: Math.PI / 2 }),
  ]);
  const sails: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    sails.push(part(box(0.05, 0.9, 0.03), '#7a4f2e', Math.sin(a) * 0.45, Math.cos(a) * 0.45, 0, { rz: -a }));
    sails.push(part(box(0.22, 0.7, 0.02), '#fff8ec', Math.sin(a) * 0.5 + Math.cos(a) * 0.12, Math.cos(a) * 0.5 - Math.sin(a) * 0.12, 0.01, { rz: -a }));
  }
  const s = new THREE.Mesh(merge(sails), vcMaterial);
  s.castShadow = true;
  s.position.set(0, 1.6, 0.76);
  s.userData.sails = true;
  m.add(s);
  return m;
}

export function bakery(): THREE.Mesh {
  return mesh([
    shade(part(box(1.25, 0.9, 1.15), '#e8dcc6', 0, 0.45, 0), 0.6),
    part(sph(0.6, 14, 10), '#c2643f', 0, 0.9, 0, { sy: 0.7 }),
    part(box(1.3, 0.08, 1.2), '#a86d3d', 0, 0.92, 0),
    part(cyl(0.3, 0.3, 0.05, 14), '#3a2320', 0, 0.45, 0.58, { rx: Math.PI / 2 }),
    part(box(0.2, 0.5, 0.2), '#8a8a8a', -0.35, 1.45, -0.3),
    part(box(0.5, 0.06, 0.25), '#c98f5a', 0, 0.2, 0.7),
    part(cap(0.06, 0.12), '#c8873e', -0.12, 0.27, 0.72, { rz: Math.PI / 2 }), part(cap(0.06, 0.12), '#c8873e', 0.12, 0.27, 0.68, { rz: Math.PI / 2 }),
  ], [part(cyl(0.24, 0.24, 0.04, 14), '#ff9a3a', 0, 0.45, 0.6, { rx: Math.PI / 2, glow: 2.2 })]);
}

/** Gingerbread house: brown walls, white icing roof edges, candy door. */
export function gingerHouse(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    shade(part(box(1.15, 0.8, 1.0), '#b8692e', 0, 0.4, 0), 0.7),
    part(cone(0.95, 0.6, 4), '#8a4a22', 0, 1.1, 0, { ry: Math.PI / 4, sz: 0.85 }),
    part(box(0.3, 0.42, 0.03), '#e8453c', 0, 0.21, 0.51),
    part(box(0.06, 0.42, 0.035), '#ffffff', 0, 0.21, 0.515),
    part(box(0.22, 0.2, 0.03), '#ffe9a0', 0.36, 0.5, 0.51),
    part(box(0.22, 0.2, 0.03), '#ffe9a0', -0.36, 0.5, 0.51),
  ];
  for (let i = 0; i < 7; i++) parts.push(part(sph(0.05, 6, 4), '#ffffff', -0.5 + i * 0.167, 0.82, 0.5, { sy: 0.7 }));
  for (let i = 0; i < 4; i++) parts.push(part(sph(0.05, 6, 4), i % 2 ? '#3fbf5a' : '#e8453c', -0.45 + i * 0.3, 0.05, 0.53));
  parts.push(part(box(0.2, 0.4, 0.2), '#e8453c', 0.3, 1.3, -0.15), part(box(0.24, 0.06, 0.24), '#ffffff', 0.3, 1.52, -0.15));
  return mesh(parts, [part(box(0.18, 0.16, 0.02), '#ffcf6a', 0.36, 0.5, 0.525, { glow: 1.6 }), part(box(0.18, 0.16, 0.02), '#ffcf6a', -0.36, 0.5, 0.525, { glow: 1.6 })]);
}

/** Deep fryer cart: steel tub with a basket and a striped chips sign. */
export function fryer(): THREE.Mesh {
  return mesh([
    shade(part(box(1.2, 0.75, 1.1), '#c9cfd6', 0, 0.375, 0), 0.6),
    part(box(1.26, 0.06, 1.16), '#8a929c', 0, 0.78, 0),
    part(box(0.8, 0.1, 0.6), '#3a3a3a', 0, 0.84, -0.1),
    part(box(0.5, 0.25, 0.4), '#d8dde2', 0.05, 1.0, -0.1),
    part(cyl(0.02, 0.02, 0.5, 4), '#3a3a3a', 0.05, 1.12, 0.25, { rx: 0.9 }),
    part(box(0.5, 0.35, 0.03), '#e8453c', 0, 0.45, 0.56),
    part(box(0.5, 0.08, 0.035), '#ffd23f', 0, 0.45, 0.565),
  ], [part(box(0.7, 0.02, 0.5), '#ffcf4a', 0, 0.9, -0.1, { glow: 1.6 })]);
}

/** Pickle cellar: two big barrels and shelves of green jars. */
export function pickler(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    shade(part(cyl(0.34, 0.3, 0.8, 14), '#a8743f', -0.28, 0.4, -0.1), 0.65),
    part(cyl(0.35, 0.35, 0.05, 14), '#6a4a2a', -0.28, 0.62, -0.1),
    part(cyl(0.35, 0.35, 0.05, 14), '#6a4a2a', -0.28, 0.2, -0.1),
    part(cyl(0.3, 0.3, 0.04, 14), '#8a5a32', -0.28, 0.81, -0.1),
    shade(part(box(0.55, 0.9, 0.5), '#c98f5a', 0.35, 0.45, 0.1), 0.65),
  ];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    parts.push(part(cyl(0.08, 0.08, 0.18, 10), '#7fa83a', 0.22 + j * 0.25, 0.25 + i * 0.4, 0.37));
    parts.push(part(cyl(0.085, 0.085, 0.04, 10), '#f2c94a', 0.22 + j * 0.25, 0.36 + i * 0.4, 0.37));
  }
  return mesh(parts, [part(sph(0.07, 8, 6), '#c8ff7a', -0.28, 0.92, -0.1, { glow: 1.4 })]);
}

/** Jam kitchen: little stove with a big copper pot of bubbling berries. */
export function jamKitchen(): THREE.Mesh {
  return mesh([
    shade(part(box(1.2, 0.7, 1.05), '#ffffff', 0, 0.35, 0), 0.6),
    part(box(1.24, 0.06, 1.1), '#e8304a', 0, 0.72, 0),
    part(cyl(0.34, 0.3, 0.38, 16), '#c8783a', 0, 0.94, -0.05),
    part(cyl(0.31, 0.31, 0.03, 16), '#c8283e', 0, 1.12, -0.05),
    part(cyl(0.025, 0.025, 0.5, 4), '#8a5a2a', 0.2, 1.25, 0.05, { rz: -0.5 }),
    part(box(0.36, 0.3, 0.03), '#3a2320', 0, 0.33, 0.53),
    part(box(0.2, 0.1, 0.03), '#ff9ab0', -0.4, 0.55, 0.53), part(box(0.2, 0.1, 0.03), '#ff9ab0', 0.4, 0.55, 0.53),
  ], [part(box(0.3, 0.2, 0.02), '#ff7a3a', 0, 0.33, 0.55, { glow: 2.2 })]);
}

/** Salad bar: a counter with bowls of greens, tomatoes and cucumbers under an awning. */
export function saladBar(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    shade(part(box(1.25, 0.75, 1.0), '#7fc05a', 0, 0.375, 0), 0.6),
    part(box(1.3, 0.06, 1.05), '#ffffff', 0, 0.78, 0),
    part(cyl(0.025, 0.025, 0.9, 4), '#ffffff', -0.58, 1.2, -0.45), part(cyl(0.025, 0.025, 0.9, 4), '#ffffff', 0.58, 1.2, -0.45),
  ];
  for (let i = 0; i < 4; i++) parts.push(part(box(0.33, 0.05, 0.7), i % 2 ? '#ffffff' : '#2fb37a', -0.49 + i * 0.33, 1.62, -0.2, { rx: 0.35 }));
  ['#8fd06a', '#e8453c', '#4fa83a'].forEach((c, i) => {
    parts.push(part(cyl(0.15, 0.1, 0.08, 12), '#ffffff', -0.38 + i * 0.38, 0.85, 0.1));
    parts.push(part(sph(0.12, 10, 6), c, -0.38 + i * 0.38, 0.88, 0.1, { sy: 0.4 }));
  });
  return mesh(parts, [part(box(0.9, 0.05, 0.03), '#d8ffb0', 0, 0.6, 0.51, { glow: 1.6 })]);
}

/** Burger grill: red cart, black grate with patties, a striped umbrella. */
export function grill(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    shade(part(box(1.25, 0.7, 0.95), '#d9453c', 0, 0.35, 0), 0.6),
    part(box(1.3, 0.06, 1.0), '#2a2a33', 0, 0.73, 0),
    part(cyl(0.04, 0.04, 1.3, 6), '#e8e8e8', 0.5, 1.4, -0.35),
    part(cone(0.75, 0.3, 10), '#ffd23f', 0.5, 2.1, -0.35),
    part(cone(0.755, 0.3, 10, ), '#ffffff', 0.5, 2.09, -0.35, { ry: 0.31, sy: 0.98 }),
  ];
  for (let i = 0; i < 3; i++) parts.push(part(cyl(0.12, 0.12, 0.05, 12), '#6a3a22', -0.35 + i * 0.3, 0.79, 0.05));
  parts.push(part(cyl(0.13, 0.12, 0.08, 12), '#d98a3a', -0.35, 0.86, -0.3, { sy: 0.8 }));
  return mesh(parts, [part(box(1.0, 0.03, 0.03), '#ff7a2a', 0, 0.7, 0.49, { glow: 2 })]);
}

/** Glass greenhouse: white frame, light-green glass, plants inside. */
export function greenhouse(w: number, d: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    part(box(w, 0.12, d), '#e9e2d0', 0, 0.06, 0),
    shade(part(box(w - 0.1, 1.0, d - 0.1), '#bfeedd', 0, 0.62, 0), 1.1),
    part(box(w - 0.05, 0.08, 0.6), '#d8fff0', 0, 1.25, -d / 4 + 0.05, { rx: 0.55 }),
    part(box(w - 0.05, 0.08, 0.6), '#d8fff0', 0, 1.25, d / 4 - 0.05, { rx: -0.55 }),
    part(box(w, 0.06, 0.06), '#ffffff', 0, 1.42, 0),
  ];
  for (let i = 0; i <= 4; i++) parts.push(part(box(0.05, 1.05, 0.05), '#ffffff', -w / 2 + 0.05 + i * ((w - 0.1) / 4), 0.6, d / 2 - 0.03));
  for (let i = 0; i <= 4; i++) parts.push(part(box(0.05, 1.05, 0.05), '#ffffff', -w / 2 + 0.05 + i * ((w - 0.1) / 4), 0.6, -d / 2 + 0.03));
  ['#e8453c', '#f08a24', '#4fa83a', '#ff4f6a'].forEach((c, i) => {
    parts.push(part(sph(0.18, 8, 6), '#4fa83a', -w / 2 + 0.5 + i * 0.65, 0.45, 0.1, { sy: 0.8 }));
    parts.push(part(sph(0.07, 6, 4), c, -w / 2 + 0.55 + i * 0.65, 0.55, 0.25));
  });
  parts.push(part(box(0.5, 0.8, 0.02), '#9ad8c0', 0, 0.5, d / 2 + 0.01));
  return mesh(parts);
}

/** Bike courier: a cargo bike with a box and its rider. */
export function courierBike(): THREE.Mesh {
  return mesh([
    part(new THREE.TorusGeometry(0.22, 0.04, 6, 14), '#2a2a33', -0.45, 0.22, 0),
    part(new THREE.TorusGeometry(0.22, 0.04, 6, 14), '#2a2a33', 0.45, 0.22, 0),
    part(box(0.9, 0.05, 0.05), '#3b7be8', 0, 0.4, 0),
    part(box(0.05, 0.4, 0.05), '#3b7be8', 0.4, 0.55, 0, { rz: 0.3 }),
    part(box(0.05, 0.05, 0.35), '#2a2a33', 0.35, 0.75, 0),
    shade(part(box(0.45, 0.4, 0.45), '#ffd23f', -0.4, 0.62, 0), 0.8),
    part(box(0.46, 0.04, 0.46), '#e8453c', -0.4, 0.84, 0),
    part(box(0.2, 0.05, 0.12), '#2a2a33', -0.05, 0.47, 0),
    part(cap(0.14, 0.2), '#25b5a5', -0.02, 0.78, 0, { rz: -0.3 }),
    part(sph(0.13, 12, 8), '#f2c9a0', 0.08, 1.08, 0),
    part(sph(0.135, 12, 8), '#e8453c', 0.08, 1.12, 0, { sy: 0.6 }),
  ]);
}

/** Wooden stand with up to three gold cups. */
export function trophyStand(cups: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    shade(part(box(1.2, 0.5, 0.5), '#9a6b3f', 0, 0.25, 0), 0.75),
    part(box(1.25, 0.05, 0.55), '#c98f5a', 0, 0.52, 0),
  ];
  const glow: THREE.BufferGeometry[] = [];
  for (let i = 0; i < Math.min(3, cups); i++) {
    const x = -0.38 + i * 0.38;
    parts.push(part(cyl(0.09, 0.11, 0.05, 10), '#6a4a2a', x, 0.57, 0), part(cyl(0.025, 0.025, 0.14, 6), '#ffcf3a', x, 0.66, 0));
    parts.push(part(cyl(0.12, 0.05, 0.18, 12), '#ffd23f', x, 0.82, 0), part(new THREE.TorusGeometry(0.05, 0.015, 4, 8), '#ffd23f', x + 0.12, 0.84, 0));
  }
  return mesh(parts, glow);
}

/** Wooden smokehouse with a tin chimney; smoke puffs come from the renderer. */
export function smokehouse(): THREE.Mesh {
  return mesh([
    shade(part(box(1.25, 1.0, 1.1), '#7a4f2e', 0, 0.5, 0), 0.6),
    part(cone(0.95, 0.5, 4), '#4a3a32', 0, 1.25, 0, { ry: Math.PI / 4, sz: 0.85 }),
    part(box(0.45, 0.6, 0.03), '#5a3a22', 0, 0.3, 0.56),
    part(box(0.2, 0.6, 0.2), '#8a8a8a', 0.35, 1.5, -0.2),
    ...[-0.3, 0, 0.3].map((x) => part(box(0.04, 0.9, 0.02), '#9a6b3f', x, 0.5, 0.555)),
    part(sph(0.06, 6, 4), '#c27a3a', -0.45, 0.85, 0.6, { sx: 2, sz: 0.5 }),
  ], [part(box(0.3, 0.08, 0.02), '#ff7a2a', 0, 0.06, 0.57, { glow: 2 })]);
}

/** Dog kennel with a bone sign and a bowl. */
export function kennel(): THREE.Mesh {
  return mesh([
    shade(part(box(0.8, 0.55, 0.7), '#c98f5a', 0, 0.28, 0), 0.7),
    part(cone(0.66, 0.35, 4), '#d0563c', 0, 0.73, 0, { ry: Math.PI / 4, sz: 0.9 }),
    part(cyl(0.16, 0.16, 0.02, 12, ), '#3a2a22', 0, 0.25, 0.355, { rx: Math.PI / 2 }),
    part(box(0.3, 0.1, 0.03), '#fff8ec', 0, 0.52, 0.36),
    part(cyl(0.12, 0.1, 0.06, 10), '#3b7be8', 0.5, 0.03, 0.25),
  ]);
}

/** Friendly farm dog; the renderer wags it. */
/** Dog coats from the wardrobe: body, legs, ears. */
export const DOG_COATS: Record<string, [string, string, string]> = {
  brown: ['#e0a35a', '#c98a4a', '#8a5a2a'], black: ['#3a3a44', '#2a2a33', '#1f1f26'],
  white: ['#f4f0e6', '#e0dbd0', '#c9c2b8'], spotted: ['#f4f0e6', '#e0dbd0', '#3a3a44'],
};

export function dog(coat = 'brown'): THREE.Mesh {
  const [c, legC, ear] = DOG_COATS[coat] ?? DOG_COATS.brown;
  const legs = [[-0.13, -0.08], [0.13, -0.08], [-0.13, 0.08], [0.13, 0.08]].map(([x, z]) => part(cyl(0.035, 0.03, 0.16, 6), legC, z, 0.08, x));
  const spots = coat === 'spotted' ? [part(sph(0.06, 6, 4), ear, 0.08, 0.33, -0.05, { sy: 0.5 }), part(sph(0.05, 6, 4), ear, -0.09, 0.3, 0.1, { sy: 0.5 })] : [];
  return mesh([
    shade(part(sph(0.15, 12, 8), c, 0, 0.25, 0, { sz: 1.6 }), 0.8),
    ...spots,
    part(sph(0.11, 10, 8), c, 0, 0.38, 0.22),
    part(sph(0.06, 8, 6), '#fff4dc', 0, 0.34, 0.31, { sz: 1.2 }),
    part(sph(0.025, 5, 4), '#2a2a2a', 0, 0.37, 0.38),
    part(sph(0.018, 4, 3), '#2a2a2a', -0.045, 0.42, 0.3), part(sph(0.018, 4, 3), '#2a2a2a', 0.045, 0.42, 0.3),
    part(sph(0.05, 6, 4), ear, -0.09, 0.45, 0.2, { sy: 1.6, sz: 0.5 }), part(sph(0.05, 6, 4), ear, 0.09, 0.45, 0.2, { sy: 1.6, sz: 0.5 }),
    part(cyl(0.02, 0.03, 0.16, 5), c, 0, 0.33, -0.25, { rx: -0.8 }),
    part(cyl(0.115, 0.115, 0.03, 10), '#e8453c', 0, 0.33, 0.15, { rx: 0.4 }),
    ...legs,
  ]);
}

/** Notice board on two posts with a little roof; order cards are drawn as overlay bubbles. */
export function noticeBoard(): THREE.Mesh {
  return mesh([
    part(box(0.1, 1.6, 0.1), '#7a4f2e', -0.6, 0.8, 0), part(box(0.1, 1.6, 0.1), '#7a4f2e', 0.6, 0.8, 0),
    shade(part(box(1.3, 0.8, 0.08), '#c98f5a', 0, 1.1, 0), 0.85),
    part(box(1.2, 0.7, 0.02), '#e9d6b5', 0, 1.1, 0.05),
    part(box(1.5, 0.06, 0.4), '#b8663a', 0, 1.62, 0, { rx: -0.2 }),
    part(box(0.3, 0.22, 0.01), '#ffffff', -0.35, 1.2, 0.065), part(box(0.3, 0.22, 0.01), '#fff3a0', 0.05, 1.05, 0.065, { rz: 0.1 }),
    part(box(0.3, 0.22, 0.01), '#bfe6ff', 0.38, 1.18, 0.065, { rz: -0.08 }),
    part(sph(0.025, 4, 3), '#e8453c', -0.35, 1.3, 0.075), part(sph(0.025, 4, 3), '#e8453c', 0.05, 1.15, 0.075), part(sph(0.025, 4, 3), '#e8453c', 0.38, 1.28, 0.075),
  ]);
}

export function crow(): THREE.Mesh {
  return mesh([
    shade(part(sph(0.12, 10, 8), '#2a2a33', 0, 0.16, 0, { sz: 1.5 }), 0.8),
    part(sph(0.08, 8, 6), '#33333d', 0, 0.27, 0.13),
    part(cone(0.03, 0.1, 4), '#f0b030', 0, 0.26, 0.24, { rx: Math.PI / 2 }),
    part(sph(0.015, 4, 3), '#ffffff', -0.04, 0.3, 0.18), part(sph(0.015, 4, 3), '#ffffff', 0.04, 0.3, 0.18),
    part(sph(0.08, 6, 4), '#22222a', -0.11, 0.18, -0.02, { sx: 0.3, sz: 1.6 }), part(sph(0.08, 6, 4), '#22222a', 0.11, 0.18, -0.02, { sx: 0.3, sz: 1.6 }),
    part(box(0.12, 0.02, 0.14), '#22222a', 0, 0.15, -0.2, { rx: -0.3 }),
    part(cyl(0.01, 0.01, 0.08, 3), '#f0b030', -0.04, 0.04, 0), part(cyl(0.01, 0.01, 0.08, 3), '#f0b030', 0.04, 0.04, 0),
  ]);
}

export function rabbit(): THREE.Mesh {
  return mesh([
    shade(part(sph(0.13, 10, 8), '#c9c2b8', 0, 0.13, 0, { sz: 1.3 }), 0.8),
    part(sph(0.085, 8, 6), '#d6d0c6', 0, 0.23, 0.13),
    part(cap(0.025, 0.14), '#d6d0c6', -0.035, 0.38, 0.11, { rx: -0.2 }), part(cap(0.025, 0.14), '#d6d0c6', 0.035, 0.38, 0.11, { rx: -0.2 }),
    part(sph(0.012, 4, 3), '#ff9ab0', 0, 0.22, 0.215),
    part(sph(0.015, 4, 3), '#2a2a2a', -0.04, 0.26, 0.19), part(sph(0.015, 4, 3), '#2a2a2a', 0.04, 0.26, 0.19),
    part(sph(0.05, 6, 4), '#ffffff', 0, 0.15, -0.17),
  ]);
}

/** Glass-front fridge that slips over a shelf: frosty frame, glass, a cool light bar. */
export function fridgeCase(w: number, d: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    part(box(0.06, 0.62, 0.06), '#e8f2fa', -w / 2 - 0.02, 0.88, d / 2 + 0.02), part(box(0.06, 0.62, 0.06), '#e8f2fa', w / 2 + 0.02, 0.88, d / 2 + 0.02),
    part(box(w + 0.1, 0.07, d + 0.06), '#e8f2fa', 0, 1.2, 0),
    part(box(w + 0.1, 0.18, 0.05), '#7fb8e8', 0, 0.42, d / 2 + 0.03),
  ];
  const glass = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.58, 0.02), new THREE.MeshStandardMaterial({ color: '#cfeaff', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.2 }));
  glass.position.set(0, 0.88, d / 2 + 0.03);
  const m = mesh(parts, [part(box(w, 0.03, 0.03), '#bfe8ff', 0, 1.15, d / 2, { glow: 2 })]);
  m.add(glass);
  return m;
}

export function fountain(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    shade(part(cyl(0.8, 0.85, 0.35, 20), '#d9d2c4', 0, 0.17, 0), 0.7),
    part(cyl(0.68, 0.68, 0.02, 20), '#4cb6df', 0, 0.33, 0),
    part(cyl(0.12, 0.16, 0.7, 10), '#d9d2c4', 0, 0.6, 0),
    part(cyl(0.38, 0.3, 0.12, 16), '#e6dfd2', 0, 0.95, 0),
    part(cyl(0.32, 0.32, 0.02, 16), '#6fc8ea', 0, 1.0, 0),
    part(sph(0.1, 8, 6), '#e6dfd2', 0, 1.12, 0),
  ];
  return mesh(parts);
}

export function flowerBed(w: number, d: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [shade(part(box(w, 0.2, d), '#b57a45', 0, 0.1, 0), 0.7), part(box(w - 0.08, 0.04, d - 0.08), '#6e4a30', 0, 0.2, 0)];
  const cols = ['#ff6b8a', '#ffd23f', '#ffffff', '#b07cff', '#ff8a3d', '#ff4a6a'];
  const nx = Math.max(2, Math.round(w / 0.2)), nz = Math.max(1, Math.round(d / 0.22));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = -w / 2 + (i + 0.5) * (w / nx), z = -d / 2 + (j + 0.5) * (d / nz);
    parts.push(part(sph(0.08, 6, 4), (i + j) % 2 ? '#4fae5a' : '#3f9a4c', x, 0.27, z, { sy: 0.8 }));
    parts.push(part(sph(0.05, 6, 4), cols[(i * 3 + j) % cols.length], x + 0.02, 0.35, z + 0.02));
  }
  return mesh(parts);
}

/** Festive market arch with a striped band and lights. */
export function arch(w: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.09, 0.11, 2.6, 8), '#e9d6b5', -w / 2, 1.3, 0), part(cyl(0.09, 0.11, 2.6, 8), '#e9d6b5', w / 2, 1.3, 0),
  ];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (i / (n - 1));
    const x = -Math.cos(a) * w / 2, y = 2.6 + Math.sin(a) * 0.55;
    parts.push(part(box(w / n + 0.05, 0.22, 0.14), i % 2 ? '#ffffff' : '#e8453c', x, y, 0, { rz: Math.cos(a) * 0.5 }));
  }
  parts.push(part(box(0.9, 0.36, 0.06), '#ffd23f', 0, 3.25, 0.05));
  const glow: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * ((i + 0.5) / 7);
    glow.push(part(sph(0.045, 6, 4), i % 2 ? '#ffc35a' : '#ff7fae', -Math.cos(a) * w / 2, 2.45 + Math.sin(a) * 0.55, 0.09, { glow: 2.2 }));
  }
  return mesh(parts, glow);
}

/** Small decorated fir for the winter market. */
export function newYearTree(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [
    part(cyl(0.08, 0.1, 0.3, 6), '#7a4f2e', 0, 0.15, 0),
    shade(part(cone(0.6, 0.8, 10), '#2f7a44', 0, 0.65, 0), 0.65),
    shade(part(cone(0.45, 0.65, 10), '#3a8f50', 0, 1.05, 0), 0.7),
    shade(part(cone(0.3, 0.5, 10), '#47a35c', 0, 1.4, 0), 0.75),
  ];
  return mesh(parts, [part(cone(0.1, 0.16, 5), '#ffd23f', 0, 1.72, 0, { glow: 2 })]);
}

/** Scarecrow: stands in the field once bought with crystals. */
export function scarecrow(): THREE.Mesh {
  return mesh([
    part(cyl(0.04, 0.05, 1.4, 6), '#8a5a3a', 0, 0.7, 0),
    part(box(0.9, 0.05, 0.05), '#8a5a3a', 0, 1.05, 0),
    shade(part(box(0.42, 0.45, 0.22), '#3b7be8', 0, 0.95, 0), 0.8),
    part(sph(0.15, 10, 8), '#e8c25a', 0, 1.33, 0),
    part(cyl(0.26, 0.26, 0.03, 14), '#c99d3c', 0, 1.44, 0), part(cyl(0.12, 0.14, 0.14, 12), '#c99d3c', 0, 1.5, 0),
    part(sph(0.025, 4, 3), '#2a2a2a', -0.05, 1.36, 0.13), part(sph(0.025, 4, 3), '#2a2a2a', 0.05, 1.36, 0.13),
    part(box(0.18, 0.12, 0.2), '#e8453c', -0.4, 1.0, 0, { rz: 0.4 }), part(box(0.18, 0.12, 0.2), '#e8453c', 0.4, 1.0, 0, { rz: -0.4 }),
  ]);
}
