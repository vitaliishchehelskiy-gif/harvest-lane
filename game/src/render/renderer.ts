import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BALANCE, DECOR_IDS, ITEM_IDS, ItemId, LAYOUT, ProducerType, Role, Season, Vec2 } from '../config';
import { Actor, Customer, Helper } from '../game/entities';
import { isSnow } from '../game/extras';
import type { GameEvent, World } from '../game/world';
import type { ResolvedQuality, Settings } from '../game/state';
import { Fx } from './fx';
import { Post } from './post';
import * as M from './models';

const SKINS = ['#f6c9a6', '#e8b08a', '#c98e66', '#8d5b3e', '#ffd8bd'];
const CLOTHES = ['#9b6cff', '#ff6b6b', '#4aa8ff', '#ffb84a', '#4cc38a', '#ff8fc7', '#6b7cff', '#e8e05a'];
const HAIR = ['#3a2a22', '#7a4a2a', '#e8c25a', '#2b2b2b', '#b8562e', '#d9d9d9'];
const HATS: M.HatType[] = ['hair', 'bun', 'beanie', 'hair', 'cap'];

const ROLE_LOOK: Record<Role, { hat: M.HatType; top: string; apron?: string }> = {
  farmer: { hat: 'straw', top: '#f2d06b' },
  seller: { hat: 'beanie', top: '#ffffff', apron: '#ffffff' },
  cashier: { hat: 'bun', top: '#f2d06b', apron: '#ffe3ef' },
  operator: { hat: 'helmet', top: '#ffd23f' },
};

/** Warm street lamps around the market and the farm path. */
const LAMPS: Vec2[] = [
  { x: -14.0, z: -1.6 }, { x: 14.3, z: -2.4 }, { x: -3.5, z: -1.4 }, { x: 2.6, z: -1.4 },
  { x: -1.4, z: 5.4 }, { x: 2.2, z: 9.6 }, { x: -2.6, z: 13.4 },
  { x: -15.4, z: 7.6 }, { x: -24.2, z: 3.0 }, { x: -20.6, z: -1.6 },
];
const POND = { x: 4.6, z: 14.4, rx: 1.7, rz: 1.1 };
/** Static props: [kind, x, z, rotation]. */
const PROPS: [string, number, number, number][] = [
  ['barrel', -4.3, -9.7, 0], ['crate', -2.7, -9.5, 0.3], ['barrel', 1.7, -9.7, 0], ['crate', 3.4, -9.5, -0.2], ['barrel', 3.0, -10.3, 0],
  ['barrel', -12.9, -10.3, 0], ['crate', -13.4, -9.4, 0.5], ['crate', 8.2, -9.9, 0.1], ['barrel', 12.3, -10.4, 0], ['barrel', 11.6, -2.8, 0],
  ['haystack', 10.6, 11.9, 0], ['haystack', 11.2, 9.2, 0.6], ['haystack', -9.3, 13.4, 0],
  ['barrel', -3.6, 19.4, 0], ['crate', 3.2, 19.6, 0.3], ['barrel', 3.8, 20.3, 0],
];
const PLANTERS: [number, number, number][] = [[-25.6, -1.5, 2.2], [-17.4, -1.5, 2.2], [-11.6, -1.5, 2.2], [-8.4, -1.5, 2.2], [-5.6, -1.5, 1.6], [4.8, -1.5, 2.0], [7.8, -1.5, 2.2], [10.8, -1.5, 2.2]];
const BUNTING_POLES = [-27.6, -20.6, -13.6, -9.5, -3.5, 2.5, 8.6, 12.8];
/** Butterflies drift around an anchor (flower beds, the pond) on looping paths. */
const BUTTERFLIES = [
  { x: -8.4, z: -1.2, c: '#ffd23f' }, { x: 7.8, z: -1.2, c: '#ff8fc7' }, { x: 4.6, z: 13.2, c: '#9fd8ff' },
  { x: -4.0, z: 4.2, c: '#ffffff' }, { x: 5.0, z: 5.6, c: '#ffb13d' }, { x: -6.5, z: 10.0, c: '#c9a6ff' }, { x: 0.2, z: 8.0, c: '#ff8fc7' },
];
/** Stepping-stone trails: market → farm spine, then branches to every pen. */
const PATHS: Vec2[][] = [
  [{ x: -0.5, z: -1.4 }, { x: -0.3, z: 1.6 }, { x: 0.0, z: 4.6 }, { x: -0.2, z: 8.0 }, { x: 0.0, z: 11.6 }, { x: -0.3, z: 15.0 }],
  [{ x: -0.3, z: 4.6 }, { x: -4.0, z: 4.2 }, { x: -9.5, z: 5.6 }],
  [{ x: 0.0, z: 4.6 }, { x: 4.8, z: 5.6 }, { x: 10.6, z: 5.8 }],
  [{ x: -0.2, z: 8.0 }, { x: -6.5, z: 10.2 }, { x: -11.2, z: 9.2 }],
  [{ x: 0.0, z: 11.6 }, { x: 6.0, z: 10.4 }],
  [{ x: -0.3, z: 15.0 }, { x: -0.2, z: 18.0 }, { x: 0.0, z: 20.2 }],
  [{ x: -0.2, z: 18.0 }, { x: -4.2, z: 19.6 }],
  // The vegetable garden in the west.
  [{ x: -9.5, z: 5.6 }, { x: -14.6, z: 6.4 }, { x: -19.9, z: 7.0 }, { x: -26.0, z: 7.0 }],
  [{ x: -14.6, z: 6.4 }, { x: -15.4, z: 3.2 }, { x: -19.9, z: 3.2 }, { x: -24.6, z: 3.2 }],
  [{ x: -19.9, z: 3.2 }, { x: -19.9, z: 7.0 }],
];
/** Which crop model grows on each bed. */
const PLANT_KIND: Record<string, M.PlantKind | undefined> = {
  plot_tomato: 'tomato', plot_corn: 'corn', field: 'wheat', patch: 'pumpkin',
  plot_carrot: 'carrot', plot_potato: 'potato', plot_cucumber: 'cucumber', plot_strawberry: 'strawberry', plot_cabbage: 'cabbage',
};
/** Height of ripe goods above the bed: low for roots and berries, up on the vine for the rest. */
const RIPE_Y: Record<string, number> = { plot_corn: 0.64, patch: 0.2, plot_carrot: 0.3, plot_potato: 0.42, plot_strawberry: 0.3, plot_cabbage: 0.24, plot_cucumber: 0.5 };
const MACHINE_GLOW: Record<string, { x: number; y: number; z: number; c: string; size: number }> = {
  blender: { x: 0, y: 1.35, z: 0, c: '#ff7a5a', size: 1.5 },
  cheese: { x: 0, y: 1.25, z: 0, c: '#ffd65c', size: 1.5 },
  oven: { x: 0, y: 0.55, z: 0.65, c: '#ff8a2a', size: 1.9 },
  press: { x: 0, y: 1.0, z: 0, c: '#ffcf6a', size: 1.4 },
  creamery: { x: 0, y: 0.7, z: 0.55, c: '#ff9adf', size: 1.5 },
  mill: { x: 0, y: 1.6, z: 0.8, c: '#fff1c4', size: 1.3 },
  bakery: { x: 0, y: 0.45, z: 0.65, c: '#ff9a3a', size: 1.9 },
  gingerhouse: { x: 0, y: 0.5, z: 0.55, c: '#ffcf6a', size: 1.6 },
  smokehouse: { x: 0, y: 0.1, z: 0.6, c: '#ff7a2a', size: 1.5 },
  fryer: { x: 0, y: 0.95, z: -0.1, c: '#ffcf4a', size: 1.4 },
  pickler: { x: -0.28, y: 0.95, z: -0.1, c: '#c8ff7a', size: 1.2 },
  jamkitchen: { x: 0, y: 0.35, z: 0.6, c: '#ff7a3a', size: 1.6 },
  saladbar: { x: 0, y: 0.6, z: 0.55, c: '#d8ffb0', size: 1.3 },
  grill: { x: 0, y: 0.75, z: 0.5, c: '#ff7a2a', size: 1.7 },
};
/** Wardrobe colors for the player. */
export const OUTFITS: Record<string, string> = { blue: '#3b7be8', red: '#e8453c', green: '#3fa35a', purple: '#8b6cff', gold: '#f2b51d' };
const HAT_TOP: Record<string, string> = { cap: '#e8453c', straw: '#f2d06b', beanie: '#25b5a5', cowboy: '#8a5a2a', crown: '#ffd23f' };
/** Grass tint, emissive wash, foliage tint, sky and fog for each season. */
const SEASON_LOOK: Record<Season, { grass: string; wash: string; leaf: [number, number, number]; sky: string; fog: string }> = {
  spring: { grass: '#ffffff', wash: '#000000', leaf: [1, 1, 1], sky: '#9fbf68', fog: '#f0d39c' },
  summer: { grass: '#f4ffd8', wash: '#0a0800', leaf: [1.05, 1.02, 0.85], sky: '#a8c460', fog: '#f5d98e' },
  autumn: { grass: '#ffd68a', wash: '#140600', leaf: [1.9, 0.95, 0.35], sky: '#c9a45a', fog: '#f0b87a' },
  winter: { grass: '#c8d6e0', wash: '#7d8a96', leaf: [1.25, 1.35, 1.5], sky: '#c9d8e6', fog: '#e6eef6' },
};
const PRECIP = 260;

const easeOutBack = (t: number) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

interface Flyer { item: ItemId; from: Vec2; to: Vec2; fromY: number; toY: number; t: number }
interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; spin: number }

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  // Golden-hour sun: low, honey-colored, long soft shadows.
  private sun = new THREE.DirectionalLight('#ffd49a', 3.0);
  private hemi = new THREE.HemisphereLight('#ffe6c4', '#58753a', 0.8);
  private post!: Post;
  private envTex: THREE.Texture | null = null;
  private fx: Fx;
  private viewSize = 12;
  private camTarget = new THREE.Vector3();
  private camLead = new THREE.Vector2();
  private entityObj = new Map<string, THREE.Object3D>();
  private plants = new Map<ProducerType, THREE.Mesh[]>();
  private animals: { mesh: THREE.Mesh; base: THREE.Vector3; phase: number; kind: string; owner: ProducerType }[] = [];
  /** Last crop each animal ate, to show the right food in its trough. */
  private lastFeed: Partial<Record<ProducerType, ItemId>> = {};
  private characters = new Map<Actor, THREE.Mesh>();
  private punch = new Map<Actor, number>();
  private dustT = new Map<Actor, number>();
  private stockBorn = new Map<string, number[]>();
  private items = {} as Record<ItemId, THREE.InstancedMesh>;
  private itemCount = {} as Record<ItemId, number>;
  private bills: THREE.InstancedMesh;
  private coins: THREE.InstancedMesh;
  /** Banknotes flying along arcs: register to player, customer to register, player into a zone. */
  private cashMesh: THREE.InstancedMesh;
  private cash: { fx: number; fy: number; fz: number; tx: number; ty: number; tz: number; follow: boolean; t: number; dur: number; arc: number; spin: number; land: 0 | 1 | 2 }[] = [];
  private payT = 0;
  private zonePaid: THREE.Mesh;
  private truckObj = new THREE.Group();
  private bikeObj = M.courierBike();
  private trophyObj: THREE.Mesh | null = null;
  private trophyCount = -1;
  private truckBody!: THREE.Mesh;
  private grassMat!: THREE.MeshLambertMaterial;
  /** Foliage instances recolored per season. */
  private foliage: THREE.InstancedMesh[] = [];
  private seasonKey: Season | null = null;
  private precip!: THREE.InstancedMesh;
  private drops: { x: number; y: number; z: number; s: number }[] = [];
  private weatherK = 0;
  private decorObj: { id: string; obj: THREE.Object3D }[] = [];
  private fridgeObj = new Map<ItemId, THREE.Object3D>();
  private xmas!: THREE.Object3D;
  private scarecrowObj!: THREE.Object3D;
  private pestObj = { crow: M.crow(), rabbit: M.rabbit() };
  private dog = M.dog();
  private dogBob = 0;
  private millSails: THREE.Object3D | null = null;
  /** Called when banknotes reach the player, so the HUD counter can react. */
  onCashArrive: (() => void) | null = null;
  private particles: Particle[] = [];
  private flyers: Flyer[] = [];
  private zoneGroup = new THREE.Group();
  private zoneFill: THREE.Mesh;
  private zoneKey: string | null = null;
  private silhouette: THREE.Mesh;
  private water!: THREE.Mesh;
  private wings!: THREE.InstancedMesh;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private shakeT = 0;
  private sparkT = 0;
  particleScale = 1;
  reduceMotion = false;
  quality: ResolvedQuality = 'high';
  width = 1;
  height = 1;

  constructor(canvas: HTMLCanvasElement, private world: World) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 0.92;
    this.gl.info.autoReset = false;
    this.scene.background = new THREE.Color('#9fbf68');
    // Warm haze on the far side of the farm: aerial perspective.
    this.scene.fog = new THREE.Fog('#f0d39c', 38, 75);

    this.scene.add(this.hemi);
    this.sun.position.set(-11, 12, 5);
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    const sc = this.sun.shadow.camera;
    sc.left = -19; sc.right = 19; sc.top = 19; sc.bottom = -19; sc.near = 1; sc.far = 60;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    // A soft cool fill from the opposite side keeps shadowed faces from going flat.
    // Shadows stay cool-lavender against the warm sun: classic cozy contrast.
    const fill = new THREE.DirectionalLight('#b9b4ff', 0.22);
    fill.position.set(8, 6, -6);
    this.scene.add(fill);

    // Fixed isometric rotation, shared by all billboards.
    this.camera.position.set(16, 19, 16);
    this.camera.lookAt(0, 0, 0);
    this.post = new Post(this.gl, this.scene, this.camera);
    this.fx = new Fx(this.camera.quaternion.clone());
    this.scene.add(this.fx.group);

    for (const id of ITEM_IDS) {
      const im = new THREE.InstancedMesh(M.itemGeometry(id, BALANCE.items[id].color), M.vcMaterial, 320);
      im.frustumCulled = false;
      im.castShadow = true;
      this.items[id] = im;
      this.scene.add(im);
    }
    this.bills = new THREE.InstancedMesh(M.BILL, M.vcMaterial, 40);
    this.bills.frustumCulled = false;
    this.bills.castShadow = true;
    this.scene.add(this.bills);
    this.coins = new THREE.InstancedMesh(
      M.merge([
        M.part(new THREE.CylinderGeometry(0.11, 0.11, 0.035, 14), '#ffc93c', 0, 0, 0, { rx: Math.PI / 2 }),
        M.part(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14), '#ffe27a', 0, 0, 0, { rx: Math.PI / 2 }),
      ]),
      M.vcMaterial, 160,
    );
    this.coins.frustumCulled = false;
    this.scene.add(this.coins);
    this.cashMesh = new THREE.InstancedMesh(M.BILL, M.vcMaterial, 160);
    this.cashMesh.frustumCulled = false;
    this.cashMesh.castShadow = true;
    this.cashMesh.count = 0;
    this.scene.add(this.cashMesh);

    this.buildStatic();
    this.buildEntities();
    const bin = M.trashBin();
    bin.position.set(LAYOUT.trash.x, 0, LAYOUT.trash.z);
    this.scene.add(bin);
    this.truckBody = M.truckBody();
    this.truckObj.add(this.truckBody, M.truckWheels());
    this.truckObj.visible = false;
    this.scene.add(this.truckObj);

    this.zoneFill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.28, depthWrite: false }));
    this.zoneFill.rotation.x = -Math.PI / 2;
    this.zonePaid = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#5fd66a', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
    this.zonePaid.rotation.x = -Math.PI / 2;
    this.scene.add(this.zoneGroup);
    this.silhouette = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: '#3d4650', transparent: true, opacity: 0.85 }));
    this.scene.add(this.silhouette);
  }

  // ---------- scene construction ----------
  private buildStatic() {
    // Grass with soft color patches: a subdivided plane with vertex colors from layered sines.
    const gg = new THREE.PlaneGeometry(90, 90, 90, 90);
    gg.rotateX(-Math.PI / 2);
    const pos = gg.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const a = new THREE.Color('#3f8a34'), b = new THREE.Color('#6eae45'), c = new THREE.Color('#a9b552'), tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const n = Math.sin(x * 0.31 + z * 0.17) * 0.5 + Math.sin(x * 0.13 - z * 0.29 + 1.7) * 0.35 + Math.sin(x * 0.71 + z * 0.63) * 0.15;
      tmp.copy(a).lerp(b, 0.55 + n * 0.45);
      const warm = Math.max(0, Math.sin(x * 0.09 + 2.1) * Math.sin(z * 0.11 - 0.7));
      tmp.lerp(c, warm * 0.4);
      // Soft mowed stripes across the farm.
      tmp.multiplyScalar(1 + Math.sign(Math.sin((x + z) * 0.9)) * 0.025);
      // Darker towards the far edges, a gentle natural vignette.
      const edge = Math.min(1, Math.hypot(x, z - 0.5) / 32);
      tmp.multiplyScalar(1 - edge * edge * 0.25);
      cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
    }
    gg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.grassMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const grass = new THREE.Mesh(gg, this.grassMat);
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Market floor: warm checker tiles with a raised curb in one vertex-colored mesh.
    const f = LAYOUT.marketFloor;
    const tiles: THREE.BufferGeometry[] = [
      M.shade(M.part(new THREE.BoxGeometry(f.w + 0.5, 0.1, f.d + 0.5), '#c9a878', f.x, -0.01, f.z), 0.7),
      M.part(new THREE.BoxGeometry(f.w + 0.3, 0.12, f.d + 0.3), '#e6c896', f.x, 0.0, f.z),
    ];
    const nx = Math.round(f.w), nz = Math.round(f.d);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const odd = (i + j) % 2;
      const tint = ((i * 7 + j * 13) % 5) * 0.012;
      const col = new THREE.Color(odd ? '#ead2a6' : '#f6e4c0').offsetHSL(0, 0, -tint);
      tiles.push(M.part(new THREE.BoxGeometry(f.w / nx - 0.05, 0.02, f.d / nz - 0.05), col.getHex(), f.x - f.w / 2 + (i + 0.5) * (f.w / nx), 0.07, f.z - f.d / 2 + (j + 0.5) * (f.d / nz)));
    }
    const floor = M.mesh(tiles);
    floor.castShadow = false;
    this.scene.add(floor);

    // Decoration outside the play area, from a fixed seed so every player sees the same farm.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const bnd = LAYOUT.bounds;
    const spots: { x: number; z: number }[] = [];
    for (let i = 0; i < 400 && spots.length < 64; i++) {
      const x = -38 + rnd() * 68, z = -26 + rnd() * 56;
      const inside = x > bnd.minX - 0.8 && x < bnd.maxX + 0.8 && z > bnd.minZ - 0.8 && z < LAYOUT.northMaxZ + 0.8
        || Math.hypot((x - LAYOUT.lake.x) / (LAYOUT.lake.rx + 1.2), (z - LAYOUT.lake.z) / (LAYOUT.lake.rz + 1.2)) < 1;
      if (!inside && spots.every((s) => Math.hypot(s.x - x, s.z - z) > 1.6)) spots.push({ x, z });
    }
    const addInstanced = (geo: THREE.BufferGeometry, pts: { x: number; z: number; s: number; r: number }[], shadow = true, leafy = false) => {
      if (!pts.length) return;
      const im = new THREE.InstancedMesh(geo, M.vcMaterial, pts.length);
      pts.forEach((p, i) => {
        this.m4.compose(this.v.set(p.x, 0, p.z), this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.r), this.s.setScalar(p.s));
        im.setMatrixAt(i, this.m4);
      });
      im.castShadow = shadow;
      im.receiveShadow = true;
      if (leafy) { im.setColorAt(0, new THREE.Color(1, 1, 1)); this.foliage.push(im); }
      this.scene.add(im);
    };
    const trees = spots.map((p) => ({ ...p, s: 0.85 + rnd() * 0.6, r: rnd() * 6 }));
    addInstanced(M.tree(), trees.filter((_, i) => i % 3 !== 0), true, true);
    addInstanced(M.roundTree(), trees.filter((_, i) => i % 3 === 0), true, true);
    const scatter = (n: number) => Array.from({ length: n }, () => {
      let x = 0, z = 0;
      do { x = -29 + rnd() * 49; z = -16 + rnd() * 36; } while (Math.abs(x - f.x) < f.w / 2 + 0.6 && Math.abs(z - f.z) < f.d / 2 + 0.6);
      return { x, z, s: 0.8 + rnd() * 0.5, r: rnd() * 6 };
    });
    addInstanced(M.bush(), scatter(26).filter((p) => !this.nearEntity(p.x, p.z)), true, true);
    addInstanced(M.rock(), scatter(16).filter((p) => !this.nearEntity(p.x, p.z)));
    ['#ff8fc7', '#ffd23f', '#ffffff', '#9b6cff', '#ff6b6b'].forEach((col) => addInstanced(M.flower(col), scatter(16).filter((p) => !this.nearEntity(p.x, p.z)), false));

    // Grass tufts everywhere except on buildings, the market floor and the path.
    const tufts: { x: number; z: number; s: number; r: number }[] = [];
    for (let i = 0; i < 1100 && tufts.length < 520; i++) {
      const x = -30 + rnd() * 52, z = -16 + rnd() * 38;
      const onFloor = Math.abs(x - f.x) < f.w / 2 + 0.4 && Math.abs(z - f.z) < f.d / 2 + 0.4;
      if (onFloor || this.nearEntity(x, z, 0.3) || this.nearPath(x, z, 0.7)) continue;
      tufts.push({ x, z, s: 0.7 + rnd() * 0.7, r: rnd() * 6 });
    }
    addInstanced(M.tuft(), tufts, false, true);

    // Packed-dirt trails: soft-edged ribbons with round joints, plus a few pebbles along the sides.
    this.scene.add(this.buildTrails());
    const pebbles: { x: number; z: number; s: number; r: number }[] = [];
    for (const PATH of PATHS) for (let i = 0; i < PATH.length - 1; i++) {
      const p0 = PATH[i], p1 = PATH[i + 1];
      const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      const nx = -(p1.z - p0.z) / len, nz = (p1.x - p0.x) / len;
      for (let k = 0; k < len / 1.4; k++) {
        const t = rnd(), side = rnd() < 0.5 ? -1 : 1;
        pebbles.push({ x: p0.x + (p1.x - p0.x) * t + nx * side * 0.62, z: p0.z + (p1.z - p0.z) * t + nz * side * 0.62, s: 0.35 + rnd() * 0.3, r: rnd() * 6 });
      }
    }
    addInstanced(M.stone(), pebbles, false);

    // Props, planters, pond and festive flags.
    const props: THREE.BufferGeometry[] = [];
    const protos: Record<string, () => THREE.BufferGeometry> = { barrel: M.barrel, crate: M.crate, haystack: M.haystack, wheelbarrow: M.wheelbarrow };
    for (const [kind, x, z, r] of PROPS) props.push(protos[kind]().rotateY(r).translate(x, 0, z));
    for (const [x, z, w] of PLANTERS) props.push(M.planter(w).translate(x, 0, z));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.4;
      if (Math.sin(a) < -0.3) continue;
      props.push(M.reed().translate(POND.x + Math.cos(a) * (POND.rx + 0.05), 0, POND.z + Math.sin(a) * (POND.rz + 0.05)));
    }
    props.push(M.pondRim(POND.rx, POND.rz).translate(POND.x, 0, POND.z));
    const poles = BUNTING_POLES.map((x) => ({ x, y: 2.9, z: -10.9 }));
    for (const p of poles) props.push(M.pole(2.9).translate(p.x, 0, p.z));
    props.push(M.bunting(poles, 0.45));
    props.push(this.perimeterFence());
    const propMesh = new THREE.Mesh(M.merge(props), M.vcMaterial);
    propMesh.castShadow = true;
    propMesh.receiveShadow = true;
    this.scene.add(propMesh);

    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: '#4cb6df', roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.93 }));
    water.rotation.x = -Math.PI / 2;
    water.scale.set(POND.rx, POND.rz, 1);
    water.position.set(POND.x, 0.07, POND.z);
    water.receiveShadow = true;
    this.water = water;
    this.scene.add(water);
    // The north lake behind the farm, where the fishing pier opens.
    const lk = LAYOUT.lake;
    const lakeProps: THREE.BufferGeometry[] = [M.pondRim(lk.rx, lk.rz).translate(lk.x, 0, lk.z)];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + 0.2;
      if (Math.abs(Math.cos(a) - 0.0) < 0.25 && Math.sin(a) < 0) continue; // keep the dock side clear
      lakeProps.push(M.reed().translate(lk.x + Math.cos(a) * (lk.rx + 0.1), 0, lk.z + Math.sin(a) * (lk.rz + 0.1)));
    }
    lakeProps.push(M.boat().rotateY(0.4).translate(lk.x + 3.4, 0.02, lk.z + 0.6));
    for (const [dx, dz] of [[-3.5, 0.6], [-2.2, -0.7], [4.4, -0.8], [2.0, 1.1]]) lakeProps.push(M.lilyPad().translate(lk.x + dx, 0.085, lk.z + dz));
    const lakeMesh = new THREE.Mesh(M.merge(lakeProps), M.vcMaterial);
    lakeMesh.receiveShadow = true; lakeMesh.castShadow = true;
    this.scene.add(lakeMesh);
    const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 48), water.material);
    lake.rotation.x = -Math.PI / 2;
    lake.scale.set(lk.rx, lk.rz, 1);
    lake.position.set(lk.x, 0.07, lk.z);
    lake.receiveShadow = true;
    this.scene.add(lake);
    const pads = [[-0.6, 0.3], [0.5, -0.4], [0.9, 0.35]].map(([dx, dz], i) => M.lilyPad().rotateY(i * 2).translate(POND.x + dx, 0.085, POND.z + dz));
    this.scene.add(new THREE.Mesh(M.merge(pads), M.vcMaterial));

    // Butterflies: one instanced wing mesh, two instances per butterfly.
    const wing = M.butterflyWing('#ffffff');
    this.wings = new THREE.InstancedMesh(wing, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), BUTTERFLIES.length * 2);
    this.wings.frustumCulled = false;
    const bc = new THREE.Color();
    BUTTERFLIES.forEach((b, i) => { bc.set(b.c); this.wings.setColorAt(i * 2, bc); this.wings.setColorAt(i * 2 + 1, bc); });
    this.scene.add(this.wings);

    // Lamps: one merged mesh plus one merged glow mesh.
    const proto = M.lampPost();
    const glowProto = (proto.children[0] as THREE.Mesh).geometry;
    const body: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
    for (const l of LAMPS) {
      body.push(proto.geometry.clone().translate(l.x, 0, l.z));
      glow.push(glowProto.clone().translate(l.x, 0, l.z));
    }
    const lamps = new THREE.Mesh(M.merge(body), M.vcMaterial);
    lamps.castShadow = true;
    lamps.add(new THREE.Mesh(M.merge(glow), M.glowMaterial));
    this.scene.add(lamps);

    // Rain streaks, snowflakes or falling leaves: one instanced mesh, recolored by weather.
    this.precip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 0.4, 0.025), new THREE.MeshBasicMaterial({ color: '#cfe6ff', transparent: true, opacity: 0.55, depthWrite: false }), PRECIP);
    this.precip.frustumCulled = false;
    this.precip.count = 0;
    this.scene.add(this.precip);
    for (let i = 0; i < PRECIP; i++) this.drops.push({ x: (Math.random() - 0.5) * 34, y: Math.random() * 12, z: (Math.random() - 0.5) * 34, s: 0.7 + Math.random() * 0.6 });

    // Winter fir by the market entrance.
    this.xmas = M.newYearTree();
    this.xmas.position.set(-14.3, 0, -2.9);
    this.xmas.scale.setScalar(1.3);
    this.xmas.visible = false;
    this.scene.add(this.xmas);
    this.scarecrowObj = M.scarecrow();
    this.scarecrowObj.position.set(-6.6, 0, 3.4);
    this.scarecrowObj.visible = false;
    this.scene.add(this.scarecrowObj);
    for (const m of [this.pestObj.crow, this.pestObj.rabbit, this.dog, this.bikeObj]) { m.visible = false; this.scene.add(m); }
  }

  /** Dirt ribbons along PATHS: a wide grassy-brown fringe under a narrower packed-dirt core. */
  private buildTrails(): THREE.Mesh {
    const parts: THREE.BufferGeometry[] = [];
    const layer = (width: number, color: string, y: number) => {
      for (const PATH of PATHS) {
        for (let i = 0; i < PATH.length - 1; i++) {
          const a = PATH[i], b = PATH[i + 1];
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          const g = new THREE.PlaneGeometry(len, width).rotateX(-Math.PI / 2);
          parts.push(M.part(g, color, (a.x + b.x) / 2, y, (a.z + b.z) / 2, { ry: Math.atan2(-(b.z - a.z), b.x - a.x) }));
        }
        for (const p of PATH) parts.push(M.part(new THREE.CircleGeometry(width / 2, 16).rotateX(-Math.PI / 2), color, p.x, y, p.z));
      }
    };
    layer(1.35, '#b7c477', 0.012);
    layer(1.0, '#d9bc8c', 0.018);
    const m = new THREE.Mesh(M.merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.receiveShadow = true;
    return m;
  }

  /** Rustic rail fence around the farm side of the map. */
  private perimeterFence(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const b = LAYOUT.bounds;
    const line = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.round(len / 1.3);
      const ry = Math.atan2(-(z1 - z0), x1 - x0);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        parts.push(M.part(new THREE.BoxGeometry(0.12, 0.6, 0.12), '#a8743f', x0 + (x1 - x0) * t, 0.3, z0 + (z1 - z0) * t));
      }
      for (const y of [0.22, 0.46]) parts.push(M.part(new THREE.BoxGeometry(len, 0.07, 0.05), '#c98f5a', (x0 + x1) / 2, y, (z0 + z1) / 2, { ry }));
    };
    const x0 = b.minX - 0.9, x1 = b.maxX + 0.9, z1 = b.maxZ + 0.9;
    line(x0, -0.6, x0, z1);
    line(x1, 1.4, x1, z1);
    line(x0, z1, -1.6, z1);
    line(1.0, z1, x1, z1);
    return M.merge(parts);
  }

  private nearEntity(x: number, z: number, pad = 1) {
    return Object.values(LAYOUT.entities).some((e) => Math.abs(x - e.x) < e.w / 2 + pad && Math.abs(z - e.z) < e.d / 2 + pad)
      || (Math.abs(x - LAYOUT.playerStart.x) < 2.5 * pad && Math.abs(z) < 2 * pad)
      || LAMPS.some((l) => Math.hypot(l.x - x, l.z - z) < 0.5)
      || Math.hypot(LAYOUT.trash.x - x, LAYOUT.trash.z - z) < 0.8
      || (Math.abs(LAYOUT.truck.x - x) < 2.2 && Math.abs(LAYOUT.truck.z - z) < 1.2)
      || PROPS.some(([, px, pz]) => Math.hypot(px - x, pz - z) < 0.7 * pad)
      || PLANTERS.some(([px, pz, w]) => Math.abs(px - x) < w / 2 + 0.3 && Math.abs(pz - z) < 0.5)
      || Math.hypot((x - POND.x) / (POND.rx + 0.6), (z - POND.z) / (POND.rz + 0.6)) < 1
      || Math.hypot((x - LAYOUT.lake.x) / (LAYOUT.lake.rx + 0.6), (z - LAYOUT.lake.z) / (LAYOUT.lake.rz + 0.6)) < 1
      || Object.values(LAYOUT.decor).some((l) => l.some((d) => Math.abs(x - d.x) < d.w / 2 + 0.3 && Math.abs(z - d.z) < d.d / 2 + 0.3));
  }

  private nearPath(x: number, z: number, r: number) {
    for (const PATH of PATHS) for (let i = 0; i < PATH.length - 1; i++) {
      const a = PATH[i], b = PATH[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) < r) return true;
    }
    return false;
  }

  private buildEntities() {
    for (const [id, e] of Object.entries(LAYOUT.entities)) {
      const g = new THREE.Group();
      g.position.set(e.x, 0, e.z);
      if (id === 'orchard') {
        g.add(M.orchardBase(e.w, e.d));
        const list: THREE.Mesh[] = [];
        [[-0.9, -0.35], [0.9, -0.35], [0, 0.4]].forEach(([x, z], i) => { const t = M.appleTree(i + 1); t.position.set(x, 0, z); g.add(t); list.push(t); });
        this.plants.set(id, list);
      } else if (id === 'apiary') {
        g.add(M.orchardBase(e.w, e.d));
        ['#ffd23f', '#7fc8ff', '#ff9ab0'].forEach((col, i) => { const h = M.beehive(col); h.position.set(-0.75 + i * 0.75, 0, -0.3 + (i % 2) * 0.2); h.rotation.y = (i - 1) * 0.15; g.add(h); });
      } else if (id === 'pier') {
        const d = M.dock(); d.position.set(0, 0, 0.2); g.add(d);
      } else if (PLANT_KIND[id]) {
        g.add(M.plotBase(e.w, e.d));
        const list: THREE.Mesh[] = [];
        const kind = PLANT_KIND[id]!;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const p = M.plant(kind, i * 2 + j + 1);
          p.position.set(-e.w / 2 + 0.5 + i * ((e.w - 1) / 2), 0.2, -0.35 + j * 0.7);
          g.add(p);
          list.push(p);
        }
        this.plants.set(id as ProducerType, list);
      } else if (id === 'coop' || id === 'cow' || id === 'pig') {
        const floorColor = id === 'coop' ? '#ecd08a' : id === 'pig' ? '#8a6446' : '#d9bd85';
        const fl = M.mesh([M.part(new THREE.BoxGeometry(e.w - 0.1, 0.05, e.d - 0.1), floorColor, 0, 0.03, 0)]);
        fl.castShadow = false;
        g.add(fl, M.fence(e.w, e.d));
        const tg = M.trough(); tg.position.set(e.w / 2 - 0.3, 0, e.d / 2 - 0.6); g.add(tg);
        if (id === 'coop') {
          const h = M.coopHouse(); h.position.set(-e.w / 2 + 0.6, 0, -e.d / 2 + 0.5); g.add(h);
          [[0.2, -0.2], [0.45, 0.4], [-0.3, 0.5]].forEach(([x, z], i) => this.addAnimal(g, M.chicken(), x, z, 'chicken', i, 'coop'));
        } else if (id === 'cow') {
          const h = M.hay(); h.position.set(e.w / 2 - 0.45, 0, -e.d / 2 + 0.5); g.add(h);
          this.addAnimal(g, M.cow(), -0.2, 0.1, 'cow', 0, 'cow');
        } else {
          this.addAnimal(g, M.pig(), 0, 0.1, 'pig', 0, 'pig');
        }
      } else if (e.kind === 'stall') {
        g.add(M.shelf(e.w, e.d, M.SHELF_COLORS[e.item!], Math.ceil(BALANCE.stalls.slots / 2)));
        if (BALANCE.fridges.cost[e.item!] !== undefined) {
          const fr = M.fridgeCase(e.w, e.d);
          fr.visible = false;
          g.add(fr);
          this.fridgeObj.set(e.item!, fr);
        }
      } else if (e.kind === 'machine') {
        const make: Record<string, () => THREE.Mesh> = {
          blender: M.blender, cheese: M.cheeseVat, oven: M.oven, press: M.press, creamery: M.creamery,
          mill: M.mill, bakery: M.bakery, gingerhouse: M.gingerHouse, smokehouse: M.smokehouse,
          fryer: M.fryer, pickler: M.pickler, jamkitchen: M.jamKitchen, saladbar: M.saladBar, grill: M.grill,
        };
        const mk = (make[id] ?? M.oven)();
        if (id === 'mill') this.millSails = mk.children.find((ch) => ch.userData.sails) ?? null;
        g.add(mk);
        const tr = M.tray();
        tr.position.set(e.trayX! - e.x, 0, e.trayZ! - e.z);
        g.add(tr);
      } else if (e.kind === 'register') {
        g.add(M.registerDesk(e.w, e.d));
      } else if (e.kind === 'pet') {
        g.add(M.kennel());
      } else if (e.kind === 'board') {
        g.add(M.noticeBoard());
      } else if (id === 'greenhouse') {
        g.add(M.greenhouse(e.w, e.d));
      }
      this.scene.add(g);
      this.entityObj.set(id, g);
    }
    // Market decor: hidden until bought.
    for (const d of DECOR_IDS) {
      LAYOUT.decor[d].forEach((s, i) => {
        const o = d === 'bench' ? M.bench() : d === 'flowers' ? M.flowerBed(s.w, s.d) : d === 'fountain' ? M.fountain() : M.arch(s.w);
        o.position.set(s.x, 0, s.z);
        if (d === 'bench') o.rotation.y = Math.PI;
        o.visible = false;
        this.scene.add(o);
        this.decorObj.push({ id: d, obj: o });
        void i;
      });
    }
  }

  private addAnimal(g: THREE.Group, mesh: THREE.Mesh, x: number, z: number, kind: string, i: number, owner: ProducerType) {
    mesh.position.set(x, 0.05, z);
    mesh.rotation.y = i * 1.7 + 0.4;
    g.add(mesh);
    this.animals.push({ mesh, base: mesh.position.clone(), phase: i * 2.1, kind, owner });
  }

  private characterFor(a: Actor): THREE.Mesh {
    let m = this.characters.get(a);
    if (m) return m;
    if (a === this.world.player) {
      const look = this.world.s.look;
      m = M.character(OUTFITS[look.outfit] ?? OUTFITS.blue, SKINS[0], HAT_TOP[look.hat] ?? '#e8453c', (look.hat as M.HatType) ?? 'cap');
    }
    else if (a instanceof Helper) {
      const look = ROLE_LOOK[a.role];
      m = M.character(BALANCE.helpers.roles[a.role].color, SKINS[(a.role.length + 1) % SKINS.length], look.top, look.hat, look.apron);
    } else {
      const c = a as Customer;
      const k = c.look;
      if (c.kind === 'gourmet') m = M.character('#3a3a4a', SKINS[(k * 3) % SKINS.length], '#1f1f26', 'top', '#ffffff');
      else if (c.kind === 'granny') m = M.character('#b07cc6', SKINS[0], '#e86a8a', 'granny');
      else m = M.character(CLOTHES[k % CLOTHES.length], SKINS[(k * 3) % SKINS.length], HAIR[(k * 5) % HAIR.length], HATS[(k * 7) % HATS.length]);
    }
    m.castShadow = true;
    this.scene.add(m);
    this.characters.set(a, m);
    return m;
  }

  // ---------- settings ----------
  applySettings(s: Settings, quality: ResolvedQuality) {
    this.quality = quality;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const base = quality === 'low' ? 0.7 : quality === 'medium' ? Math.min(dpr, 1.25) : dpr;
    this.gl.setPixelRatio(Math.max(0.5, base * s.resolution));
    const shadows = s.shadows && quality !== 'low';
    this.gl.shadowMap.enabled = shadows;
    this.sun.castShadow = shadows;
    const size = quality === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.particleScale = { low: 0.4, medium: 1, high: 1.6 }[s.particles] * (quality === 'low' ? 0.5 : 1);
    this.fx.scale = Math.min(1, this.particleScale);
    this.reduceMotion = s.reduceMotion;

    // Low quality: Lambert and no environment light; otherwise PBR with a soft studio environment.
    M.useCheapMaterial(quality === 'low');
    if (quality !== 'low' && !this.envTex) {
      const pmrem = new THREE.PMREMGenerator(this.gl);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    this.scene.environment = quality === 'low' ? null : this.envTex;
    this.scene.environmentIntensity = 0.28;
    this.hemi.intensity = quality === 'low' ? 1.25 : 0.62;
    this.post.configure(quality);
    this.scene.traverse((o) => {
      const mm = o as THREE.Mesh;
      if (mm.material === M.vcStandard || mm.material === M.vcLambert) mm.material = M.vcMaterial;
      const mat = mm.material as THREE.Material | undefined;
      if (mat) mat.needsUpdate = true; // shadow programs must recompile after toggling
    });
    this.resize(this.width, this.height);
  }

  resize(w: number, h: number) {
    this.width = w; this.height = h;
    this.gl.setSize(w, h, false);
    this.post.setSize(w, h, this.gl.getPixelRatio());
    const aspect = w / h;
    // Landscape shows the whole lane; portrait keeps objects large enough for thumbs.
    this.viewSize = aspect >= 1 ? Math.max(11.5, 14.5 / Math.min(aspect, 1.9) * 1.1) : Math.min(16.5, 8.6 / aspect);
    const vs = this.viewSize;
    this.camera.left = (-vs * aspect) / 2;
    this.camera.right = (vs * aspect) / 2;
    this.camera.top = vs / 2;
    this.camera.bottom = -vs / 2;
    this.camera.updateProjectionMatrix();
  }

  // ---------- coordinate helpers ----------
  screenToGround(sx: number, sy: number): Vec2 | null {
    const ndc = new THREE.Vector2((sx / this.width) * 2 - 1, -(sy / this.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.ground, hit) ? { x: hit.x, z: hit.z } : null;
  }

  project(x: number, y: number, z: number, out: { x: number; y: number }) {
    this.v.set(x, y, z).project(this.camera);
    out.x = (this.v.x + 1) * 0.5 * this.width;
    out.y = (1 - this.v.y) * 0.5 * this.height;
    return out;
  }

  // ---------- events ----------
  handle(e: GameEvent) {
    switch (e.type) {
      case 'fly': this.flyers.push({ item: e.item, from: e.from, to: e.to, fromY: e.fromY, toY: e.toY, t: 0 }); break;
      case 'collect': this.punch.set(e.actor, 1); break;
      case 'trash':
        for (let i = 0; i < 3; i++) this.fx.puff(e.x + (Math.random() - 0.5) * 0.4, e.z + (Math.random() - 0.5) * 0.4, 0.3);
        break;
      case 'look': {
        // Rebuild the player and the dog in the new wardrobe.
        const pm = this.characters.get(this.world.player);
        if (pm) { this.scene.remove(pm); pm.geometry.dispose(); this.characters.delete(this.world.player); }
        break;
      }
      case 'contestWin':
        this.fx.burstConfetti(LAYOUT.trophies.x, 1.2, LAYOUT.trophies.z, 40);
        break;
      case 'truckDone': {
        for (let i = 0; i < 18; i++) this.flyCash(e.x + (Math.random() - 0.5) * 1.5, 1.0, e.z, this.world.player.x, 1.25, this.world.player.z, true, -i * 0.04, 0.55, 1.6, 1);
        this.fx.burstConfetti(e.x, 1.4, e.z, 50);
        break;
      }
      case 'feed': {
        this.lastFeed[e.producer] = e.item;
        const tr = this.world.trough(this.world.producers.get(e.producer)!);
        for (let i = 0; i < 4; i++) this.fx.sparkle(tr.x + (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.3, tr.z + (Math.random() - 0.5) * 0.6, '#c8ff9a', 0.28);
        break;
      }
      case 'sale': {
        const reg = LAYOUT.entities.register;
        for (let i = 0; i < 3; i++) this.flyCash(e.x, 1.1, e.z, reg.x + 0.2, 0.9, reg.z + 0.05, false, -i * 0.07, 0.42, 0.9, 0);
        break;
      }
      case 'cash': {
        if (e.fromPet) {
          const d = this.world.pet!;
          for (let i = 0; i < 8; i++) this.flyCash(d.x, 0.5, d.z, this.world.player.x, 1.25, this.world.player.z, true, -i * 0.05, 0.4, 1.0, 1);
          break;
        }
        const reg = LAYOUT.entities.register;
        const n = Math.min(16, 4 + Math.round(Math.log2(1 + e.amount) * 1.2));
        const follow = Math.hypot(e.x - this.world.player.x, e.z - this.world.player.z) < 0.01;
        for (let i = 0; i < n; i++) {
          this.flyCash(reg.x + 0.2 + (Math.random() - 0.5) * 0.2, 1.0 + i * 0.02, reg.z + 0.05, e.x, 1.25, e.z, follow, -i * 0.045, 0.45, 1.4, follow ? 1 : 2);
        }
        break;
      }
      case 'zone':
        this.burst(e.x, 0.5, e.z, 26);
        this.fx.burstConfetti(e.x, 0.6, e.z, 70);
        if (!this.reduceMotion) this.shakeT = 0.25;
        break;
      case 'upgrade':
        this.burst(this.world.player.x, 1.5, this.world.player.z, 10);
        for (let i = 0; i < 10; i++) this.fx.sparkle(this.world.player.x + (Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 1.2, this.world.player.z + (Math.random() - 0.5) * 0.8, '#9fe8ff', 0.3);
        break;
      case 'hire': this.fx.burstConfetti(this.world.player.x, 1.4, this.world.player.z, 30); break;
      case 'golden': {
        for (let i = 0; i < 14; i++) this.flyCash(e.x + (Math.random() - 0.5), 0.8, e.z, this.world.player.x, 1.25, this.world.player.z, true, -i * 0.04, 0.5, 1.5, 1);
        for (let i = 0; i < 16; i++) this.fx.sparkle(e.x + (Math.random() - 0.5) * 1.4, 0.4 + Math.random() * 1.2, e.z + (Math.random() - 0.5) * 1.0, '#ffd23f', 0.4);
        this.burst(e.x, 0.8, e.z, 20);
        break;
      }
      case 'pestScared':
        for (let i = 0; i < 4; i++) this.fx.puff(e.x + (Math.random() - 0.5) * 0.4, e.z + (Math.random() - 0.5) * 0.4, 0.35);
        break;
      case 'pestAte':
        for (let i = 0; i < 6; i++) this.fx.puff(e.x + (Math.random() - 0.5) * 0.8, e.z + (Math.random() - 0.5) * 0.6, 0.4);
        break;
      case 'orderDone':
        this.fx.burstConfetti(e.x, 1.6, e.z, 50);
        for (let i = 0; i < 10; i++) this.fx.sparkle(e.x + (Math.random() - 0.5), 1 + Math.random(), e.z + (Math.random() - 0.5) * 0.5, '#9fe8ff', 0.35);
        break;
      case 'achievement': this.fx.burstConfetti(this.world.player.x, 1.6, this.world.player.z, 60); break;
      case 'craft': {
        const m = this.world.machines.get(e.machine);
        if (m) for (let i = 0; i < 6; i++) this.fx.sparkle(m.tray.x + (Math.random() - 0.5) * 0.6, 0.7, m.tray.z + (Math.random() - 0.5) * 0.6, '#fff1b0', 0.28);
        break;
      }
      default: break;
    }
  }

  /** Queue one banknote flight; a negative start time staggers a stream of them. */
  private flyCash(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number, follow: boolean, t: number, dur: number, arc: number, land: 0 | 1 | 2) {
    if (this.cash.length >= 160) return;
    this.cash.push({ fx, fy, fz, tx, ty, tz, follow, t, dur: this.reduceMotion ? dur * 0.6 : dur, arc, spin: Math.random() * 6, land });
  }

  private updateCash(dt: number, alpha: number) {
    const w = this.world, p = w.player;
    const px = p.px + (p.x - p.px) * alpha, pz = p.pz + (p.z - p.pz) * alpha;
    // While paying for a zone, a steady stream of notes leaves the player for the frame.
    const z = w.currentZone;
    if (w.paying && z) {
      this.payT += dt;
      const r = w.zoneRect(z);
      while (this.payT > 0.055) {
        this.payT -= 0.055;
        this.flyCash(px, 1.3, pz, r.x + (Math.random() - 0.5) * r.w * 0.6, 0.12, r.z + (Math.random() - 0.5) * r.d * 0.6, false, 0, 0.38, 1.1, 2);
      }
    } else {
      this.payT = 0;
    }
    let n = 0;
    for (let i = this.cash.length - 1; i >= 0; i--) {
      const c = this.cash[i];
      c.t += dt / c.dur;
      if (c.t < 0) continue;
      if (c.follow) { c.tx = px; c.tz = pz; }
      if (c.t >= 1) {
        this.cash.splice(i, 1);
        if (c.land === 1) {
          this.fx.sparkle(c.tx + (Math.random() - 0.5) * 0.4, 1.3 + Math.random() * 0.3, c.tz + (Math.random() - 0.5) * 0.4, '#b8ffb0', 0.3);
          this.onCashArrive?.();
        } else if (c.land === 2) {
          if (Math.random() < 0.4) this.fx.sparkle(c.tx, c.ty + 0.15, c.tz, '#fff3a0', 0.28);
        }
        continue;
      }
      // Ease-in-out along an arc; the note flips and tumbles as it goes.
      const t = c.t, e = t * t * (3 - 2 * t);
      const x = c.fx + (c.tx - c.fx) * e, z2 = c.fz + (c.tz - c.fz) * e;
      const y = c.fy + (c.ty - c.fy) * e + Math.sin(t * Math.PI) * c.arc;
      const sc = (c.land === 2 ? 1.1 - t * 0.5 : 1.1) * (t < 0.15 ? 0.4 + t * 4 : 1);
      this.q.setFromEuler(new THREE.Euler(Math.sin(t * Math.PI * 2 + c.spin) * 0.9, c.spin + t * 7, Math.cos(t * 5 + c.spin) * 0.5));
      this.m4.compose(this.v.set(x, y, z2), this.q, this.s.setScalar(sc));
      this.cashMesh.setMatrixAt(n++, this.m4);
      if (n % 2 === 0) this.fx.halo(x, y, z2, 0.35, '#c8ffb8', 0.25);
    }
    this.cashMesh.count = n;
    this.cashMesh.instanceMatrix.needsUpdate = true;
  }

  private burst(x: number, y: number, z: number, n: number) {
    const count = Math.round(n * this.particleScale);
    for (let i = 0; i < count && this.particles.length < 160; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 2.2;
      this.particles.push({ x, y, z, vx: Math.cos(a) * sp, vy: 3 + Math.random() * 3, vz: Math.sin(a) * sp, life: 0, max: 0.7 + Math.random() * 0.4, spin: Math.random() * 10 });
    }
  }

  // ---------- per-frame ----------
  private addItem(id: ItemId, x: number, y: number, z: number, scale = 1, ry = 0) {
    const n = this.itemCount[id];
    if (n >= 320 || scale <= 0.001) return;
    this.m4.compose(this.v.set(x, y, z), this.q.setFromAxisAngle(this.s.set(0, 1, 0), ry), this.s.setScalar(scale));
    this.items[id].setMatrixAt(n, this.m4);
    this.itemCount[id] = n + 1;
  }

  private drawStack(stack: ItemId[], x: number, z: number, dirX: number, dirZ: number, sway: number, front = false, topPop = 0) {
    const k = front ? 0.3 : -0.32;
    const bx = x + dirX * k, bz = z + dirZ * k;
    const ry = Math.atan2(dirX, dirZ);
    for (let i = 0; i < stack.length; i++) {
      const lean = sway * i * 0.012;
      const sc = i === stack.length - 1 ? 1 + topPop * 0.35 : 1;
      this.addItem(stack[i], bx - dirX * lean, 0.55 + i * M.ITEM_HEIGHT, bz - dirZ * lean, sc, ry);
    }
  }

  /** Scale for a producer's i-th ripe unit, popping in when it appears. */
  private bornScale(id: string, stock: number, i: number, time: number) {
    let born = this.stockBorn.get(id);
    if (!born) { born = []; this.stockBorn.set(id, born); }
    while (born.length < stock) born.push(time);
    born.length = stock;
    if (this.reduceMotion) return 1;
    const t = Math.min(1, (time - born[i]) / 0.4);
    return t >= 1 ? 1 : Math.max(0, easeOutBack(t));
  }

  render(alpha: number, dt: number, time: number, _guideTarget?: Vec2 | null) {
    const w = this.world;
    const fx = this.fx;
    for (const id of ITEM_IDS) this.itemCount[id] = 0;
    fx.begin();
    this.sparkT += dt;
    const sparkTick = this.sparkT > 0.12;
    if (sparkTick) this.sparkT = 0;

    // Built entities with pop-in.
    for (const [id, obj] of this.entityObj) {
      const on = w.isUnlocked(id);
      obj.visible = on;
      if (!on) continue;
      const at = w.appearAt[id];
      const t = at === undefined ? 1 : Math.min(1, (w.time - at) / 0.55);
      obj.scale.setScalar(t >= 1 ? 1 : Math.max(0.01, easeOutBack(t)));
    }

    this.updateSeason(dt);
    for (const d of this.decorObj) {
      const on = w.s.decor.includes(d.id as never);
      d.obj.visible = on;
      if (!on) continue;
      const at = w.appearAt[`decor_${d.id}`];
      const t = at === undefined ? 1 : Math.min(1, (w.time - at) / 0.55);
      d.obj.scale.setScalar(t >= 1 ? 1 : Math.max(0.01, easeOutBack(t)));
      if (d.id === 'fountain' && sparkTick && !this.reduceMotion) {
        fx.sparkle(d.obj.position.x + (Math.random() - 0.5) * 0.5, 1.0 + Math.random() * 0.4, d.obj.position.z + (Math.random() - 0.5) * 0.5, '#bfe8ff', 0.25);
      }
    }
    for (const [item, fr] of this.fridgeObj) {
      fr.visible = w.s.fridges.includes(item);
      if (fr.visible) { const st = w.stalls.get(item)!; fx.halo(st.rect.x, 1.1, st.rect.z + st.rect.d / 2, 0.9, '#9fdcff', 0.25); }
    }
    this.scarecrowObj.visible = (w.s.crystalUps.scarecrow ?? 0) > 0;
    if (this.millSails && w.isUnlocked('mill')) {
      const m = w.machines.get('mill')!;
      this.millSails.rotation.z -= dt * (m.working ? 2.4 : 0.35) * (this.reduceMotion ? 0.3 : 1);
    }
    this.updatePest(time, alpha);
    this.updateDog(dt, alpha, time);

    // Lamps: warm glow with a slight flicker and a light pool on the ground.
    LAMPS.forEach((l, i) => {
      const fl = this.reduceMotion ? 1 : 0.92 + Math.sin(time * 7 + i * 3.1) * 0.04 + Math.sin(time * 13 + i) * 0.03;
      fx.halo(l.x, 2.12, l.z, 0.8, '#ffbb55', 0.32 * fl);
      fx.halo(l.x, 2.12, l.z, 0.35, '#fff0c8', 0.7 * fl);
      fx.ring(l.x, l.z, 2.2, 2.2, '#ffb347', 0.06 * fl);
    });

    // Pond: glints drifting on the water.
    if (sparkTick && !this.reduceMotion && Math.random() < 0.35) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.8;
      fx.sparkle(POND.x + Math.cos(a) * r * POND.rx, 0.12, POND.z + Math.sin(a) * r * POND.rz, '#ffffff', 0.16);
    }
    if (!this.reduceMotion) (this.water.material as THREE.MeshStandardMaterial).color.setHSL(0.545, 0.68, 0.58 + Math.sin(time * 1.3) * 0.025);
    this.updateButterflies(time);

    // Drifting cloud shadows.
    for (let i = 0; i < 3; i++) {
      const sp = this.reduceMotion ? 0 : time * (0.35 + i * 0.12);
      const x = ((sp + i * 17) % 44) - 22;
      fx.cloud(x + this.camTarget.x * 0.2, -8 + i * 9 + Math.sin(i * 2.3) * 3, 7 + i * 1.5, 4.5 + i);
    }

    // Producers: plant growth and ripe goods.
    for (const p of w.producers.values()) {
      if (!w.isUnlocked(p.id)) continue;
      const r = p.rect;
      const full = p.stock >= p.def.cap;
      const grow = full ? 1 : 0.55 + 0.45 * Math.min(1, p.t / p.def.cycle);
      const plants = this.plants.get(p.id);
      if (plants) {
        plants.forEach((m, i) => {
          m.scale.setScalar(i < p.stock * 2 ? 1 : grow);
          if (!this.reduceMotion) m.rotation.z = Math.sin(time * 1.6 + i + m.position.x) * 0.06;
        });
        const tree = p.id === 'orchard';
        for (let i = 0; i < p.stock; i++) {
          const pm = plants[tree ? i % plants.length : (i * 2) % plants.length];
          const sc = this.bornScale(p.id, p.stock, i, time);
          if (tree) this.addItem(p.def.product, r.x + pm.position.x + 0.25, 0.95, r.z + pm.position.z + 0.3, 1.1 * sc);
          else this.addItem(p.def.product, r.x + pm.position.x, RIPE_Y[p.id] ?? 0.62, r.z + pm.position.z + 0.15, (p.id === 'patch' || p.id === 'plot_cabbage' ? 1.4 : 1.15) * sc);
        }
        // Out of season: the plants wilt down.
        if (w.growMult(p) <= 0) plants.forEach((m) => m.scale.setScalar(0.45));
      } else {
        const spots = p.id === 'pier' ? [[-0.45, 0.2], [-0.2, 0.0], [-0.55, -0.15]] : [[-0.5, 0.5], [0, 0.65], [0.5, 0.5]];
        for (let i = 0; i < p.stock; i++) {
          const sc = this.bornScale(p.id, p.stock, i, time);
          this.addItem(p.def.product, r.x + spots[i][0], p.id === 'pier' ? 0.3 : 0.06, r.z + spots[i][1] + (p.id === 'cow' ? 0.3 : 0), sc);
        }
      }
      if (p.stock > 0) {
        // Ripe goods glow: brighter and sparkling when the producer is full and waiting.
        const pulse = this.reduceMotion ? 1 : 0.8 + Math.sin(time * 4 + r.x) * 0.2;
        fx.ring(r.x, r.z, r.w * 1.25, r.d * 1.4, '#ffd85a', (full ? 0.38 : 0.16) * pulse);
        if (full && sparkTick && Math.random() < 0.6) fx.sparkle(r.x + (Math.random() - 0.5) * r.w, 0.5 + Math.random() * 0.4, r.z + (Math.random() - 0.5) * r.d);
      }
      if (p.golden > 0) {
        // A golden unit: a bright warm glow and gold sparks over the producer.
        const pulse = this.reduceMotion ? 1 : 0.75 + Math.sin(time * 6) * 0.25;
        fx.halo(r.x, 1.0, r.z, 2.2, '#ffd23f', 0.5 * pulse);
        fx.ring(r.x, r.z, r.w * 1.5, r.d * 1.6, '#ffc61a', 0.5 * pulse);
        if (sparkTick) fx.sparkle(r.x + (Math.random() - 0.5) * r.w, 0.4 + Math.random() * 0.9, r.z + (Math.random() - 0.5) * r.d, '#ffe066', 0.38);
      }
      if (p.id === 'apiary' && sparkTick && !this.reduceMotion && Math.random() < 0.5) fx.sparkle(r.x + (Math.random() - 0.5) * r.w, 0.7 + Math.random() * 0.5, r.z + (Math.random() - 0.5) * r.d, '#ffcf40', 0.16);
    }
    // Troughs: feed piles inside, and a red pulse when an animal is hungry.
    for (const p of w.producers.values()) {
      if (!w.isUnlocked(p.id) || !p.isAnimal) continue;
      const tr = w.trough(p);
      const item = this.lastFeed[p.id] ?? p.def.feed![0];
      const n = p.troughs;
      for (let i = 0; i < n; i++) this.addItem(item, tr.x + (i % 2 ? 0.07 : -0.07), 0.34, tr.z - 0.27 + i * 0.18, 0.85, i);
      if (p.hungry) {
        const pulse = this.reduceMotion ? 1 : 0.6 + Math.sin(time * 6) * 0.4;
        fx.ring(tr.x, tr.z, 1.3, 1.7, '#ff5a4a', 0.45 * pulse);
      } else if (n <= 1) {
        fx.ring(tr.x, tr.z, 1.1, 1.5, '#ffb13d', 0.25);
      }
    }
    for (const a of this.animals) {
      if (this.reduceMotion) continue;
      // Hungry animals barely move and hang their heads.
      const hungry = w.producers.get(a.owner)!.hungry;
      const ph = time * (a.kind === 'chicken' ? 3 : 1.4) * (hungry ? 0.3 : 1) + a.phase;
      a.mesh.position.y = a.base.y + Math.max(0, Math.sin(ph)) * (a.kind === 'chicken' ? 0.08 : 0.02);
      a.mesh.rotation.z = Math.sin(ph * 0.5) * 0.04;
      if (a.kind === 'chicken') {
        a.mesh.position.x = a.base.x + Math.sin(ph * 0.21) * 0.25;
        a.mesh.rotation.x = Math.max(0, Math.sin(ph * 0.37)) * 0.35; // pecking
      }
      a.mesh.scale.y = 1 + Math.sin(time * 2 + a.phase) * 0.02;
    }
    if (w.isUnlocked('coop')) {
      const c = LAYOUT.entities.coop;
      fx.halo(c.x - c.w / 2 + 0.6 + 0.28, 0.4, c.z - c.d / 2 + 0.5 + 0.37, 0.5, '#ffcf7a', 0.55);
    }

    // Stalls: fairy lights and goods.
    for (const st of w.stalls.values()) {
      if (!w.isUnlocked(st.id)) continue;
      const r = st.rect;
      const g = this.entityObj.get(st.id)!;
      const sc = g.scale.x;
      M.stallLights(r.w, r.d).forEach((l, i) => {
        const tw = this.reduceMotion ? 1 : 0.75 + Math.sin(time * 3 + i * 1.7 + r.x) * 0.25;
        fx.halo(r.x + l.x * sc, l.y * sc, r.z + l.z * sc, 0.55, l.c, 0.55 * tw);
      });
      if (w.season === 'winter') {
        // New Year garland along the shelf front.
        for (let i = 0; i < 4; i++) {
          const tw = this.reduceMotion ? 1 : 0.6 + Math.sin(time * 4 + i * 2.1 + r.x) * 0.4;
          fx.halo(r.x - r.w / 2 + 0.15 + i * (r.w - 0.3) / 3, 0.52, r.z + r.d / 2 + 0.05, 0.4, ['#ff4a4a', '#ffd23f', '#5aff8a', '#5ab0ff'][i], 0.6 * tw);
        }
      }
      const per = BALANCE.stalls.slots;
      const cols = Math.ceil(per / 2);
      st.items.forEach((it, i) => {
        const p = M.stallSlot(r.w, r.d, cols, i % per);
        const layer = Math.floor(i / per);
        this.addItem(it, r.x + p.x * sc, (p.y + layer * M.ITEM_HEIGHT * 0.8) * sc, r.z + p.z * sc, 1.15 * sc, 0.4 + i * 0.9);
      });
      // The product mascot on the sign, bobbing gently.
      const bob = this.reduceMotion ? 0 : Math.sin(time * 2 + r.x) * 0.03;
      this.addItem(st.item, r.x, (M.SHELF_SIGN_Y + 0.02 + bob) * sc, r.z + (-r.d / 2 + 0.16) * sc, 1.25 * sc, time * 0.6);
    }
    // Machines: bounce and glow while working.
    for (const m of w.machines.values()) {
      if (!w.isUnlocked(m.id)) continue;
      const tr = m.tray;
      for (let i = 0; i < m.out; i++) this.addItem(m.def.output, tr.x + (i % 2 ? 0.18 : -0.18), 0.5 + Math.floor(i / 2) * M.ITEM_HEIGHT, tr.z);
      const mesh = (this.entityObj.get(m.id)!.children[0]) as THREE.Mesh;
      mesh.position.y = m.working && !this.reduceMotion ? Math.abs(Math.sin(time * 18)) * 0.03 : 0;
      const gl = MACHINE_GLOW[m.id];
      const r = m.rect;
      const k = m.working ? 0.7 + (this.reduceMotion ? 0 : Math.sin(time * 9) * 0.15) : w.machineActive(m) ? 0.18 : 0;
      if (m.working && (m.id === 'smokehouse' || m.id === 'bakery') && sparkTick && !this.reduceMotion && Math.random() < 0.5) fx.puff(r.x + (m.id === 'smokehouse' ? 0.35 : -0.35), r.z - 0.25, 0.3);
      fx.halo(r.x + gl.x, gl.y, r.z + gl.z, gl.size, gl.c, k);
      if (m.working && sparkTick && Math.random() < 0.4) fx.sparkle(r.x + (Math.random() - 0.5) * 0.8, 1.3 + Math.random() * 0.5, r.z + (Math.random() - 0.5) * 0.8, gl.c, 0.25);
      if (m.out > 0) fx.ring(tr.x, tr.z, 1.4, 1.3, '#ffe27a', 0.22);
    }
    // Register: screen glow and a golden shine when money is waiting.
    const reg = LAYOUT.entities.register;
    fx.halo(reg.x - 0.38, 1.24, reg.z - 0.2, 0.6, '#7dffb0', 0.4);
    const billCount = Math.min(40, Math.ceil(w.register.pile / 4));
    for (let i = 0; i < billCount; i++) {
      this.m4.compose(this.v.set(reg.x + 0.2 + (i % 2) * 0.05, 0.84 + Math.floor(i / 2) * 0.065, reg.z + 0.05), this.q.setFromAxisAngle(this.s.set(0, 1, 0), (i % 3) * 0.2), this.s.setScalar(1));
      this.bills.setMatrixAt(i, this.m4);
    }
    this.bills.count = billCount;
    this.bills.instanceMatrix.needsUpdate = true;
    if (w.register.pile > 0) {
      const pulse = this.reduceMotion ? 1 : 0.75 + Math.sin(time * 5) * 0.25;
      fx.ring(reg.x, reg.z, 2.6, 2.2, '#ffd23f', 0.35 * pulse);
      fx.halo(reg.x + 0.22, 1.0 + billCount * 0.03, reg.z, 1.1, '#ffd23f', 0.35 * pulse);
      if (sparkTick && Math.random() < 0.5) fx.sparkle(reg.x + 0.2 + (Math.random() - 0.5) * 0.4, 1 + billCount * 0.035, reg.z + (Math.random() - 0.5) * 0.3, '#fff3a0');
    }

    // Characters.
    const alive = new Set<Actor>();
    const actors: Actor[] = [w.player, ...w.helpers, ...w.customers];
    for (const a of actors) {
      alive.add(a);
      const m = this.characterFor(a);
      const x = a.px + (a.x - a.px) * alpha;
      const z = a.pz + (a.z - a.pz) * alpha;
      a.bob += dt * (a.moving ? 14 : 3);
      const hop = a.moving && !this.reduceMotion ? Math.abs(Math.sin(a.bob)) * 0.08 : 0;
      m.position.set(x, hop, z);
      const target = Math.atan2(a.dirX, a.dirZ);
      let diff = target - m.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      m.rotation.y += diff * Math.min(1, dt * 14);
      let pch = this.punch.get(a) ?? 0;
      if (pch > 0) { pch = Math.max(0, pch - dt * 6); this.punch.set(a, pch); }
      const pp = this.reduceMotion ? 0 : Math.sin(pch * Math.PI) * pch;
      const squash = (a.moving ? 1 - hop * 0.6 : 1 + Math.sin(a.bob) * 0.015) - pp * 0.12;
      m.scale.set(1 + pp * 0.1, squash, 1 + pp * 0.1);
      if (a instanceof Helper && a.state === 'leaving' && a.wave > 0) m.rotation.z = Math.sin(time * 12) * 0.15;
      else m.rotation.z = a.moving && !this.reduceMotion ? Math.sin(a.bob) * 0.07 : 0;
      // Dust from the feet while walking.
      if (a.moving && !this.reduceMotion && !(a instanceof Customer)) {
        const dtm = (this.dustT.get(a) ?? 0) + dt;
        if (dtm > 0.11) { fx.puff(x - a.dirX * 0.2, z - a.dirZ * 0.2, a === w.player ? 0.38 : 0.28); this.dustT.set(a, 0); } else this.dustT.set(a, dtm);
      }
      if (a instanceof Customer) {
        if (a.kind !== 'normal') fx.ring(x, z, 1.0, 1.0, a.kind === 'gourmet' ? '#c9a6ff' : '#ffb3d1', 0.35);
        if (a.got > 0) this.drawStack(Array(a.got).fill(a.want), x, z, a.dirX, a.dirZ, 0, true);
      } else {
        this.drawStack(a.stack, x, z, a.dirX, a.dirZ, a.moving ? Math.sin(a.bob * 0.5) * 2 : 0, false, pp);
      }
    }
    // Soft light ring under the player so it is easy to find.
    const pl = w.player;
    fx.ring(pl.px + (pl.x - pl.px) * alpha, pl.pz + (pl.z - pl.pz) * alpha, 1.3, 1.3, '#bfe8ff', 0.22);
    for (const [a, m] of this.characters) {
      if (!alive.has(a)) { this.scene.remove(m); m.geometry.dispose(); this.characters.delete(a); this.punch.delete(a); this.dustT.delete(a); }
    }

    // Items in flight, with a faint trail glow.
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt / 0.28;
      if (f.t >= 1) { this.flyers.splice(i, 1); continue; }
      const t = f.t;
      const fx_ = f.from.x + (f.to.x - f.from.x) * t, fz = f.from.z + (f.to.z - f.from.z) * t;
      const fy = f.fromY + (f.toY - f.fromY) * t + Math.sin(t * Math.PI) * 0.9;
      this.addItem(f.item, fx_, fy, fz, 1 + Math.sin(t * Math.PI) * 0.2);
      fx.halo(fx_, fy + 0.12, fz, 0.45, '#fff6d0', 0.35 * Math.sin(t * Math.PI));
    }
    for (const id of ITEM_IDS) {
      const im = this.items[id];
      im.count = this.itemCount[id];
      im.instanceMatrix.needsUpdate = true;
    }

    // Coin particles.
    let pc = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.max) { this.particles.splice(i, 1); continue; }
      p.vy -= 12 * dt;
      p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt;
      const sc = 1 - Math.pow(p.life / p.max, 3);
      this.m4.compose(this.v.set(p.x, p.y, p.z), this.q.setFromAxisAngle(this.s.set(0, 1, 0), p.spin + p.life * 12), this.s.setScalar(sc));
      this.coins.setMatrixAt(pc++, this.m4);
      fx.halo(p.x, p.y, p.z, 0.5 * sc, '#ffcf40', 0.45);
    }
    this.coins.count = pc;
    this.coins.instanceMatrix.needsUpdate = true;
    this.updateCash(dt, alpha);
    this.updateTruck(time);

    this.updateZones(time, sparkTick);
    this.updateCamera(dt);
    fx.end(dt);
    this.gl.info.reset();
    if (this.post.enabled) this.post.render(time); else this.gl.render(this.scene, this.camera);
  }

  /** Season look (grass, foliage, sky) eases in; weather dims the sun and drives precipitation. */
  private updateSeason(dt: number) {
    const w = this.world;
    if (this.seasonKey !== w.season) {
      this.seasonKey = w.season;
      const L = SEASON_LOOK[w.season];
      this.grassMat.color.set(L.grass);
      this.grassMat.emissive.set(L.wash);
      const col = new THREE.Color(...L.leaf);
      for (const im of this.foliage) { for (let i = 0; i < im.count; i++) im.setColorAt(i, col); im.instanceColor!.needsUpdate = true; }
      (this.scene.background as THREE.Color).set(L.sky);
      (this.scene.fog as THREE.Fog).color.set(L.fog);
      this.xmas.visible = w.season === 'winter';
    }
    const wet = w.weather === 'rain' ? 1 : w.weather === 'cloud' ? 0.45 : 0;
    this.weatherK += (wet - this.weatherK) * Math.min(1, dt * 0.8);
    this.sun.intensity = 3.0 * (1 - this.weatherK * 0.45);
    this.hemi.color.setRGB(1, 0.9 - this.weatherK * 0.05, 0.77 + this.weatherK * 0.12);
    if (this.xmas.visible) this.fx.halo(this.xmas.position.x, 2.3, this.xmas.position.z, 0.9, '#ffd23f', 0.5);

    // Precipitation around the camera target.
    const snow = isSnow(w);
    const leaves = w.season === 'autumn' && w.weather !== 'rain';
    const on = (w.weather === 'rain' || leaves) && !this.reduceMotion;
    const n = on ? Math.round((leaves ? 50 : PRECIP) * Math.min(1, this.particleScale + 0.3)) : 0;
    this.precip.count = n;
    if (!n) return;
    const mat = this.precip.material as THREE.MeshBasicMaterial;
    mat.color.set(snow ? '#ffffff' : leaves ? '#e8862a' : '#cfe6ff');
    mat.opacity = snow ? 0.9 : leaves ? 0.95 : 0.5;
    const fall = snow ? 1.6 : leaves ? 1.1 : 14;
    const c = this.camTarget;
    for (let i = 0; i < n; i++) {
      const d = this.drops[i];
      d.y -= fall * d.s * dt;
      if (d.y < 0) { d.y += 12; d.x = (Math.random() - 0.5) * 34; d.z = (Math.random() - 0.5) * 34; }
      const sway = snow || leaves ? Math.sin(d.y * 1.7 + i) * 0.4 : 0;
      if (snow) this.s.set(3, 0.18, 3); else if (leaves) this.s.set(4, 0.12, 2.4); else this.s.set(1, d.s, 1);
      this.q.setFromEuler(new THREE.Euler(leaves ? d.y * 2 : 0.12, leaves ? d.y : 0, leaves ? d.y * 1.3 : 0.12));
      this.m4.compose(this.v.set(c.x + d.x + sway, d.y, c.z + d.z), this.q, this.s);
      this.precip.setMatrixAt(i, this.m4);
    }
    this.precip.instanceMatrix.needsUpdate = true;
  }

  private updatePest(time: number, _alpha: number) {
    const pe = this.world.pest;
    this.pestObj.crow.visible = !!pe && pe.kind === 'crow';
    this.pestObj.rabbit.visible = !!pe && pe.kind === 'rabbit';
    if (!pe) return;
    const m = this.pestObj[pe.kind];
    const flying = pe.kind === 'crow' && pe.state !== 'eating';
    const hop = pe.kind === 'rabbit' && pe.state !== 'eating' ? Math.abs(Math.sin(time * 10)) * 0.25 : 0;
    m.position.set(pe.x, (flying ? 1.4 + Math.sin(time * 8) * 0.1 : 0.2) + hop, pe.z);
    const dx = (pe.state === 'eating' ? pe.target.rect.x : pe.tx) - pe.x, dz = (pe.state === 'eating' ? pe.target.rect.z : pe.tz) - pe.z;
    if (pe.state !== 'eating' && Math.hypot(dx, dz) > 0.01) m.rotation.y = Math.atan2(dx, dz) + (pe.state === 'fleeing' ? Math.PI : 0);
    if (pe.state === 'eating') {
      m.rotation.x = this.reduceMotion ? 0 : Math.max(0, Math.sin(time * 9)) * 0.4;
      const k = 1 - pe.t / BALANCE.pests.eatTime;
      this.fx.ring(pe.target.rect.x, pe.target.rect.z, pe.target.rect.w * 1.4, pe.target.rect.d * 1.6, '#ff4a3a', 0.25 + k * 0.4);
    } else m.rotation.x = 0;
  }

  private dogCoat = 'brown';

  private updateDog(dt: number, alpha: number, time: number) {
    const coat = this.world.s.look.dog;
    if (coat !== this.dogCoat) {
      this.dogCoat = coat;
      this.scene.remove(this.dog);
      this.dog.geometry.dispose();
      this.dog = M.dog(coat);
      this.scene.add(this.dog);
    }
    const d = this.world.pet;
    this.dog.visible = !!d;
    if (!d) return;
    const x = d.px + (d.x - d.px) * alpha, z = d.pz + (d.z - d.pz) * alpha;
    this.dogBob += dt * (d.moving ? 16 : 2);
    this.dog.position.set(x, d.moving && !this.reduceMotion ? Math.abs(Math.sin(this.dogBob)) * 0.06 : 0, z);
    let diff = Math.atan2(d.dirX, d.dirZ) - this.dog.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.dog.rotation.y += diff * Math.min(1, dt * 12);
    this.dog.rotation.z = this.reduceMotion ? 0 : Math.sin(time * (d.moving ? 14 : 5)) * 0.05;
    if (d.carry > 0) {
      this.fx.halo(x, 0.6, z, 0.7, '#ffd23f', 0.45);
      this.addItemBill(x, 0.52, z);
    }
  }

  /** A banknote in the dog's mouth (uses the register bill mesh's spare slot). */
  private addItemBill(x: number, y: number, z: number) {
    const i = Math.min(39, this.bills.count);
    this.m4.compose(this.v.set(x, y, z), this.q.setFromAxisAngle(this.s.set(0, 1, 0), this.dog.rotation.y), this.s.setScalar(0.8));
    this.bills.setMatrixAt(i, this.m4);
    this.bills.count = i + 1;
    this.bills.instanceMatrix.needsUpdate = true;
  }

  private updateTrophies() {
    const n = Math.min(3, this.world.s.trophies);
    if (n === this.trophyCount) return;
    this.trophyCount = n;
    if (this.trophyObj) { this.scene.remove(this.trophyObj); this.trophyObj.geometry.dispose(); this.trophyObj = null; }
    if (n <= 0) return;
    this.trophyObj = M.trophyStand(n);
    this.trophyObj.position.set(LAYOUT.trophies.x, 0, LAYOUT.trophies.z);
    this.scene.add(this.trophyObj);
  }

  private updateTruck(time: number) {
    this.updateTrophies();
    const tk = this.world.truck;
    this.truckObj.visible = !!tk && !tk.courier;
    this.bikeObj.visible = !!tk && tk.courier;
    if (!tk) return;
    if (tk.courier) {
      // The courier pedals in and waits with a pulsing ring; delivered goods ride in the box.
      const moving = tk.state !== 'waiting';
      this.bikeObj.position.set(tk.x, moving && !this.reduceMotion ? Math.abs(Math.sin(time * 14)) * 0.03 : 0, tk.z);
      this.bikeObj.rotation.y = tk.state === 'leaving' ? 0 : Math.PI;
      tk.loaded.slice(-3).forEach((it, i) => this.addItem(it, tk.x + 0.4, 0.88 + i * M.ITEM_HEIGHT, tk.z, 0.8, i));
      if (tk.state === 'waiting') {
        const pulse = this.reduceMotion ? 1 : 0.7 + Math.sin(time * 4) * 0.3;
        this.fx.ring(tk.x, tk.z, 2.2, 1.6, '#7fd8ff', 0.3 * pulse);
      }
      return;
    }
    const driving = tk.state !== 'waiting';
    this.truckObj.position.set(tk.x, 0, tk.z);
    this.truckBody.position.y = driving && !this.reduceMotion ? Math.abs(Math.sin(time * 18)) * 0.03 : 0;
    // Cargo: loaded goods stack up in the bed in rows.
    tk.loaded.forEach((it, i) => {
      const col = i % 4, row = Math.floor(i / 4) % 3, layer = Math.floor(i / 12);
      this.addItem(it, tk.x - 0.15 + col * 0.42, 0.72 + layer * M.ITEM_HEIGHT + this.truckBody.position.y, tk.z - 0.4 + row * 0.4, 1, i);
    });
    if (tk.state === 'waiting') {
      const pulse = this.reduceMotion ? 1 : 0.7 + Math.sin(time * 4) * 0.3;
      this.fx.ring(tk.x + 0.4, tk.z, 4.2, 2.6, '#ffd23f', 0.3 * pulse);
    } else if (!this.reduceMotion && Math.random() < 0.5) {
      this.fx.puff(tk.x + 1.6, tk.z + 0.4, 0.35);
    }
  }

  private updateButterflies(time: number) {
    const tm = this.reduceMotion ? 0 : time;
    BUTTERFLIES.forEach((b, i) => {
      const s = tm * (0.35 + (i % 3) * 0.08) + i * 1.9;
      const x = b.x + Math.sin(s) * 1.6 + Math.sin(s * 2.3) * 0.4;
      const z = b.z + Math.sin(s * 1.4 + 1) * 1.1;
      const y = 0.75 + Math.sin(s * 3.1) * 0.25;
      const dx = Math.cos(s) * 1.6 + Math.cos(s * 2.3) * 0.92, dz = Math.cos(s * 1.4 + 1) * 1.54;
      const heading = Math.atan2(-dz, dx);
      const flap = this.reduceMotion ? 0.4 : Math.sin(tm * 22 + i) * 0.9;
      for (let side = 0; side < 2; side++) {
        const sign = side ? -1 : 1;
        this.q.setFromEuler(new THREE.Euler(0, heading + Math.PI / 2, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), flap * sign));
        this.m4.compose(this.v.set(x, y, z), this.q, this.s.set(sign * 1.1, 1, 1.1));
        this.wings.setMatrixAt(i * 2 + side, this.m4);
      }
    });
    this.wings.instanceMatrix.needsUpdate = true;
  }

  private updateZones(time: number, sparkTick: boolean) {
    const w = this.world;
    const z = w.currentZone;
    const key = z ? z.id : '';
    if (key !== this.zoneKey) {
      this.zoneKey = key;
      this.zoneGroup.clear();
      if (z) {
        const r = w.zoneRect(z);
        const dashes: THREE.BufferGeometry[] = [];
        const dash = 0.32, gap = 0.18;
        const edge = (x0: number, z0: number, x1: number, z1: number) => {
          const len = Math.hypot(x1 - x0, z1 - z0);
          const n = Math.floor(len / (dash + gap));
          const ry = Math.atan2(-(z1 - z0), x1 - x0);
          for (let i = 0; i < n; i++) {
            const t = (i * (dash + gap) + dash / 2 + (len - n * (dash + gap) + gap) / 2) / len;
            dashes.push(M.part(new THREE.BoxGeometry(dash, 0.05, 0.09), '#ffffff', x0 + (x1 - x0) * t, 0.1, z0 + (z1 - z0) * t, { ry }));
          }
        };
        const hw = r.w / 2, hd = r.d / 2;
        edge(-hw, -hd, hw, -hd); edge(hw, -hd, hw, hd); edge(hw, hd, -hw, hd); edge(-hw, hd, -hw, -hd);
        const frame = new THREE.Mesh(M.merge(dashes), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
        this.zoneGroup.add(frame, this.zoneFill, this.zonePaid);
        this.zoneFill.scale.set(r.w, r.d, 1);
        this.zoneFill.position.y = 0.09;
        this.zoneGroup.position.set(r.x, 0, r.z);
      }
      const nz = w.nextZone;
      // Preview the next building only; helper hires have nothing to build.
      const e = nz?.unlocks.length ? LAYOUT.entities[nz.unlocks[0]] : null;
      this.silhouette.visible = !!e;
      if (e) {
        const r = e;
        const h = e?.kind === 'stall' ? 1.6 : e?.kind === 'machine' ? 1.2 : 0.7;
        this.silhouette.scale.set(r.w * 0.85, h, r.d * 0.85);
        this.silhouette.position.set(r.x, h / 2, r.z);
      }
    }
    if (z) {
      const r = w.zoneRect(z);
      const affordable = w.s.money >= w.zoneLeft;
      const fillMat = this.zoneFill.material as THREE.MeshBasicMaterial;
      fillMat.color.set(w.paying ? '#7de07d' : affordable ? '#fff1b0' : '#ffffff');
      fillMat.opacity = w.paying ? 0.45 : affordable ? 0.32 + Math.sin(time * 5) * 0.12 : 0.18;
      const k = z.cost > 0 ? w.s.zonePaid / z.cost : 0;
      // Paid share fills the frame from the near edge like a progress bar.
      this.zonePaid.visible = k > 0;
      this.zonePaid.scale.set(r.w * 0.96, Math.max(0.001, r.d * 0.96 * k), 1);
      this.zonePaid.position.set(0, 0.095, r.d * 0.48 - (r.d * 0.96 * k) / 2);
      this.zoneGroup.scale.setScalar(1 + (affordable && !this.reduceMotion ? Math.sin(time * 5) * 0.02 : 0) + k * 0.05);
      if (affordable) {
        const pulse = this.reduceMotion ? 1 : 0.7 + Math.sin(time * 5) * 0.3;
        this.fx.ring(r.x, r.z, r.w * 1.5, r.d * 1.5, '#ffd23f', 0.4 * pulse + k * 0.4);
        if (sparkTick) this.fx.sparkle(r.x + (Math.random() - 0.5) * r.w, 0.2, r.z + (Math.random() - 0.5) * r.d, '#fff3a0', 0.3);
      }
    }
  }

  private updateCamera(dt: number) {
    const p = this.world.player;
    // A small lead only: a big one makes the camera outrun the player, so walking looks sluggish.
    const lead = this.reduceMotion ? 0.2 : 0.45;
    this.camLead.x += ((p.moving ? p.dirX * lead : 0) - this.camLead.x) * Math.min(1, dt * 2.5);
    this.camLead.y += ((p.moving ? p.dirZ * lead : 0) - this.camLead.y) * Math.min(1, dt * 2.5);
    const b = this.world.bounds;
    const tx = Math.min(Math.max(p.x + this.camLead.x, b.minX + 3), b.maxX - 3);
    const tz = Math.min(Math.max(p.z + this.camLead.y, b.minZ + 2), b.maxZ - 3);
    const k = Math.min(1, dt * 9);
    this.camTarget.x += (tx - this.camTarget.x) * k;
    this.camTarget.z += (tz - this.camTarget.z) * k;
    let sx = 0, sz = 0;
    if (this.shakeT > 0) { this.shakeT -= dt; sx = (Math.random() - 0.5) * 0.15; sz = (Math.random() - 0.5) * 0.15; }
    const c = this.camTarget;
    // Translate only: the rotation stays fixed so billboards keep facing the camera.
    this.camera.position.set(c.x + 16 + sx, 19, c.z + 16 + sz);
    this.sun.position.set(c.x - 6, 14, c.z + 8);
    this.sun.target.position.set(c.x, 0, c.z);
  }

  snapCamera() {
    const p = this.world.player;
    this.camTarget.set(p.x, 0, p.z);
  }

  /** For the debug overlay and quality checks. */
  get drawCalls() { return this.gl.info.render.calls; }
}
