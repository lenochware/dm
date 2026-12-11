// WebGL renderer (Three.js): skutečné 3D, plynulý pohyb mezi políčky
// Fáze 1: zdi, podlaha, strop, dveře, dekorace na zdech, světlo pochodně.
// Promítání odpovídá softwarovému rendereru, takže klikání do pohledu může dál
// používat jeho mapu objektů (renderer.js běží skrytě na pozadí).
import * as THREE from './lib/three.module.min.js';
import { G, L } from './state.js';
import { DX, DY, key3, opposite } from './util.js';
import { TEX, decorTex } from './textures.js';
import { charAt, isOpaqueWall } from './map.js';
import { decorTexName } from './mechanisms.js';
import { floorTexFor, wallTexName } from './renderer.js';

const W3 = 640, H3 = 400;
const MOVE_MS = 200, TURN_MS = 160;
const EYE_BACK = 0.3, EYE_H = 0.5;
// stejné zorné pole jako softwarový renderer (vodorovně ±0.72, svisle ±0.5)
const VFOV = 2 * Math.atan(0.5) * 180 / Math.PI;
const CAM_ASPECT = 0.72 / 0.5;

// ladicí konstanty osvětlení
const TORCH_INTENSITY = 3.2;
const TORCH_DECAY = 0.6;
const AMBIENT_SCALE = 3.0;
const TORCH_FILL = 0.55;

let renderer = null, scene, camera, torch, ambient;
let group = null, builtLv = null, builtSig = '';
const decorMeshes = [];
const doorMeshes = [];
const sconceLights = [];

// ---------- inicializace ----------
export function init3D(canvas) {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  } catch (e) {
    console.warn('WebGL není k dispozici:', e);
    renderer = null;
    return false;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(W3, H3, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.Fog(0x000000, 0.4, 6);
  camera = new THREE.PerspectiveCamera(VFOV, CAM_ASPECT, 0.05, 40);
  camera.rotation.order = 'YXZ';
  ambient = new THREE.AmbientLight(0xffffff, 0.2);
  scene.add(ambient);
  torch = new THREE.PointLight(0xffd8a8, 0, 6, TORCH_DECAY);
  scene.add(torch);
  return true;
}
export function has3D() { return !!renderer; }

// ---------- textury a materiály ----------
const texCache = new WeakMap();
function texOf(canvas) {
  let t = texCache.get(canvas);
  if (!t) {
    t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    texCache.set(canvas, t);
  }
  return t;
}

const matCache = new WeakMap();
function matOf(canvas, kind = 'solid') {
  let m = matCache.get(canvas);
  if (!m) { m = {}; matCache.set(canvas, m); }
  if (!m[kind]) {
    const map = texOf(canvas);
    if (kind === 'alpha') m[kind] = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
    else if (kind === 'double') m[kind] = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
    else if (kind === 'glow') m[kind] = new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.8, fog: false });
    else m[kind] = new THREE.MeshLambertMaterial({ map });
  }
  return m[kind];
}

// ---------- stavba geometrie patra ----------
function pushQuad(b, P, UV, N) {
  for (const i of [0, 1, 2, 0, 2, 3]) {
    b.v.push(P[i][0], P[i][1], P[i][2]);
    b.uv.push(UV[i][0], UV[i][1]);
    b.n.push(N[0], N[1], N[2]);
  }
}
const UV_STD = [[0, 0], [1, 0], [1, 1], [0, 1]];

// stěna buňky (x,y) ve směru d, otočená dovnitř buňky; textura se nezrcadlí
function wallQuadPoints(x, y, d) {
  const cx = x + 0.5 + DX[d] * 0.5, cz = y + 0.5 + DY[d] * 0.5;
  const r = (d + 1) & 3;
  const lx = cx - DX[r] * 0.5, lz = cz - DY[r] * 0.5;
  const rx = cx + DX[r] * 0.5, rz = cz + DY[r] * 0.5;
  return [[lx, 0, lz], [rx, 0, rz], [rx, 1, rz], [lx, 1, lz]];
}

function geometryFrom(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.v, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  return g;
}

function signature(lv) {
  let s = lv.grid.map((r) => r.join('')).join('');
  for (const p of Object.values(lv.pits)) s += p.open ? 'o' : 'c';
  for (const t of Object.values(lv.teleports)) s += t.active ? 'a' : 'i';
  return s;
}

function disposeGroup() {
  if (!group) return;
  scene.remove(group);
  group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  group = null;
}

function build(lv) {
  disposeGroup();
  group = new THREE.Group();
  decorMeshes.length = 0; doorMeshes.length = 0; sconceLights.length = 0;
  const buckets = new Map();
  const bucket = (canvas) => {
    let b = buckets.get(canvas);
    if (!b) { b = { canvas, v: [], n: [], uv: [] }; buckets.set(canvas, b); }
    return b;
  };
  const ceil = (TEX[lv.ceilTex] || TEX.ceiling).canvas;

  for (let y = 0; y < lv.h; y++) {
    for (let x = 0; x < lv.w; x++) {
      const c = charAt(lv, x, y);
      if (c === '#' || c === ' ' || c === 'S') continue;
      // podlaha (normála nahoru)
      pushQuad(bucket(floorTexFor(lv, c, x, y).canvas),
        [[x, 0, y + 1], [x + 1, 0, y + 1], [x + 1, 0, y], [x, 0, y]], UV_STD, [0, 1, 0]);
      // strop (normála dolů)
      pushQuad(bucket(ceil),
        [[x, 1, y], [x + 1, 1, y], [x + 1, 1, y + 1], [x, 1, y + 1]], [[0, 1], [1, 1], [1, 0], [0, 0]], [0, -1, 0]);
      // stěny směrem k neprůhledným sousedům
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (!isOpaqueWall(lv, nx, ny)) continue;
        if (c === 'F' && charAt(lv, nx, ny) === 'F') continue;
        const P = wallQuadPoints(x, y, d);
        const N = [-DX[d], 0, -DY[d]];
        const wname = wallTexName(lv, nx, ny);
        const dec = lv.decor[key3(nx, ny, opposite(d))];
        if (dec) {
          const b = { v: [], n: [], uv: [] };
          pushQuad(b, P, UV_STD, N);
          const name = decorTexName(dec);
          const mesh = new THREE.Mesh(geometryFrom(b), matOf(decorTex(wname, name).canvas, name === 'sconce' ? 'glow' : 'solid'));
          group.add(mesh);
          decorMeshes.push({ mesh, dec, wname, name });
          if (dec.type === 'sconce') {
            const light = new THREE.PointLight(0xffa850, 0, 3, 1);
            light.position.set(x + 0.5 + DX[d] * 0.3, 0.75, y + 0.5 + DY[d] * 0.3);
            group.add(light);
            sconceLights.push({ light, dec });
          }
        } else {
          pushQuad(bucket(TEX[wname].canvas), P, UV_STD, N);
        }
      }
    }
  }
  for (const b of buckets.values()) group.add(new THREE.Mesh(geometryFrom(b), matOf(b.canvas)));

  // dveře jako samostatné desky uprostřed buňky
  for (const door of Object.values(lv.doors)) {
    const tex = door.type === 'iron' ? TEX.door_iron : door.type === 'rune' ? TEX.door_rune : TEX.door;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matOf(tex.canvas, door.type === 'iron' ? 'alpha' : 'double'));
    mesh.position.set(door.x + 0.5, 0.5, door.y + 0.5);
    if (!door.ns) mesh.rotation.y = Math.PI / 2;
    group.add(mesh);
    doorMeshes.push({ mesh, door });
  }
  scene.add(group);
}

// ---------- plynulý pohyb kamery ----------
const view = { li: -1, lv: null, cellX: 0, cellY: 0, dir: 0, fromX: 0, fromZ: 0, toX: 0, toZ: 0, t0: 0, fromYaw: 0, toYaw: 0, ty0: 0 };
const ease = (t) => t * t * (3 - 2 * t);

function curCenter(now) {
  const t = view.t0 ? Math.min(1, (now - view.t0) / MOVE_MS) : 1;
  const e = ease(t);
  return [view.fromX + (view.toX - view.fromX) * e, view.fromZ + (view.toZ - view.fromZ) * e];
}
function curYaw(now) {
  const t = view.ty0 ? Math.min(1, (now - view.ty0) / TURN_MS) : 1;
  return view.fromYaw + (view.toYaw - view.fromYaw) * ease(t);
}

function updateView(now) {
  const p = G.party;
  const lv = L();
  const tx = p.x + 0.5, tz = p.y + 0.5;
  if (view.lv !== lv) {
    // jiné patro nebo načtená hra – skok bez animace
    Object.assign(view, { lv, cellX: p.x, cellY: p.y, dir: p.dir, fromX: tx, fromZ: tz, toX: tx, toZ: tz, t0: 0,
      fromYaw: -p.dir * Math.PI / 2, toYaw: -p.dir * Math.PI / 2, ty0: 0 });
  }
  if (p.x !== view.cellX || p.y !== view.cellY) {
    const dist = Math.abs(p.x - view.cellX) + Math.abs(p.y - view.cellY);
    if (dist === 1) {
      const [cx, cz] = curCenter(now);
      Object.assign(view, { fromX: cx, fromZ: cz, toX: tx, toZ: tz, t0: now });
    } else {
      Object.assign(view, { fromX: tx, fromZ: tz, toX: tx, toZ: tz, t0: 0 });
    }
    view.cellX = p.x; view.cellY = p.y;
  }
  if (p.dir !== view.dir) {
    const cur = curYaw(now);
    let target = -p.dir * Math.PI / 2;
    while (target - cur > Math.PI) target -= Math.PI * 2;
    while (target - cur < -Math.PI) target += Math.PI * 2;
    Object.assign(view, { fromYaw: cur, toYaw: target, ty0: now, dir: p.dir });
  }
  const [cx, cz] = curCenter(now);
  const yaw = curYaw(now);
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  camera.position.set(cx - fx * EYE_BACK, EYE_H, cz - fz * EYE_BACK);
  camera.rotation.set(0, yaw, 0);
}

// Probíhá ještě animace pohybu? (klikání se během ní ignoruje)
export function isAnimating(now = performance.now()) {
  return (view.t0 && now - view.t0 < MOVE_MS) || (view.ty0 && now - view.ty0 < TURN_MS);
}

// ---------- vykreslení snímku ----------
export function render3D(light) {
  if (!renderer) return;
  const lv = L();
  if (!lv) return;
  const sig = signature(lv);
  if (lv !== builtLv || sig !== builtSig) { build(lv); builtLv = lv; builtSig = sig; }
  const now = performance.now();
  updateView(now);

  // pochodeň družiny: bodové světlo u kamery, mihotání, dosvit a mlha do tmy
  const R = 1.2 + light * 4.2;
  const flick = light > 0 ? 1 + Math.sin(now / 90) * 0.04 + Math.sin(now / 37) * 0.025 : 1;
  torch.position.copy(camera.position);
  torch.intensity = light > 0 ? TORCH_INTENSITY * (0.5 + 0.5 * Math.min(1, light)) * flick : 0;
  torch.distance = R * 1.4;
  ambient.intensity = lv.ambient * AMBIENT_SCALE + light * TORCH_FILL;
  scene.fog.near = 0.3;
  scene.fog.far = R * 1.15 + 0.7;

  for (const dm of doorMeshes) {
    const d = dm.door;
    dm.mesh.visible = d.open < 1;
    dm.mesh.position.y = 0.5 + d.open;
  }
  for (const dm of decorMeshes) {
    const name = decorTexName(dm.dec);
    if (name !== dm.name) {
      dm.name = name;
      dm.mesh.material = matOf(decorTex(dm.wname, name).canvas, name === 'sconce' ? 'glow' : 'solid');
    }
  }
  for (const s of sconceLights) s.light.intensity = s.dec.state ? 0 : 1.6 * flick;

  renderer.render(scene, camera);
}
