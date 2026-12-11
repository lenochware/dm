// WebGL renderer (Three.js): skutečné 3D, plynulý pohyb mezi políčky
// Fáze 1: zdi, podlaha, strop, dveře, dekorace na zdech, světlo pochodně.
// Promítání odpovídá softwarovému rendereru, takže klikání do pohledu může dál
// používat jeho mapu objektů (renderer.js běží skrytě na pozadí).
import * as THREE from './lib/three.module.min.js';
import { G, L } from './state.js';
import { DX, DY, key, key3, opposite } from './util.js';
import { TEX, decorTex } from './textures.js';
import { SPR } from './sprites.js';
import { iconTex } from './items.js';
import { MONSTERS } from './monsters.js';
import { charAt, isOpaqueWall, propItemZ } from './map.js';
import { decorTexName, doorVis } from './mechanisms.js';
import { floorTexFor, wallTexName, ALCOVE_Z, ALCOVE_SLOTS, alcoveSpot } from './renderer.js';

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
const projLights = [];
const propMeshes = [];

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
  // světla letících kouzel – stálý počet, nepoužitá mají intenzitu 0 (bez překompilování shaderů)
  for (let i = 0; i < 2; i++) {
    const l = new THREE.PointLight(0xffa040, 0, 3, 1);
    scene.add(l);
    projLights.push(l);
  }
  return true;
}
export function has3D() { return !!renderer; }

// ---------- textury a materiály ----------
const texCache = new WeakMap();
// textura pro 3D: bitmapová v plném rozlišení, jinak procedurální 64×64
const cv = (t) => t.hires || t.canvas;

function texOf(canvas) {
  let t = texCache.get(canvas);
  if (!t) {
    t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    // procedurální pixel-art ostře, bitmapy (pokud manifest neřekne jinak) vyhlazeně
    t.magFilter = canvas.hires && canvas.smooth ? THREE.LinearFilter : THREE.NearestFilter;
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
    else if (kind === 'dim') m[kind] = new THREE.MeshLambertMaterial({ map, color: 0x8a8a8a }); // vnitřek výklenku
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
  decorMeshes.length = 0; doorMeshes.length = 0; sconceLights.length = 0; propMeshes.length = 0;
  const buckets = new Map();
  const bucket = (canvas) => {
    let b = buckets.get(canvas);
    if (!b) { b = { canvas, v: [], n: [], uv: [] }; buckets.set(canvas, b); }
    return b;
  };
  const ceil = cv(TEX[lv.ceilTex] || TEX.ceiling);

  for (let y = 0; y < lv.h; y++) {
    for (let x = 0; x < lv.w; x++) {
      const c = charAt(lv, x, y);
      if (c === '#' || c === ' ' || c === 'S') continue;
      // podlaha (normála nahoru)
      pushQuad(bucket(cv(floorTexFor(lv, c, x, y))),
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
        if (dec && dec.type === 'alcove') {
          // skutečný výklenek: zeď s otvorem + vyhloubená niša
          const { face, inner } = alcoveGeometry(P, N, d);
          const mesh = new THREE.Mesh(geometryFrom(face), matOf(cv(decorTex(wname, 'alcove'))));
          group.add(mesh);
          decorMeshes.push({ mesh, dec, wname, name: 'alcove' });
          group.add(new THREE.Mesh(geometryFrom(inner), matOf(cv(TEX[wname]), 'dim')));
        } else if (dec) {
          const b = { v: [], n: [], uv: [] };
          pushQuad(b, P, UV_STD, N);
          const name = decorTexName(dec);
          const mesh = new THREE.Mesh(geometryFrom(b), matOf(cv(decorTex(wname, name)), name === 'sconce' ? 'glow' : 'solid'));
          group.add(mesh);
          decorMeshes.push({ mesh, dec, wname, name });
          if (dec.type === 'sconce') {
            const light = new THREE.PointLight(0xffa850, 0, 3, 1);
            light.position.set(x + 0.5 + DX[d] * 0.3, 0.75, y + 0.5 + DY[d] * 0.3);
            group.add(light);
            sconceLights.push({ light, dec });
          }
        } else {
          pushQuad(bucket(cv(TEX[wname])), P, UV_STD, N);
        }
      }
    }
  }
  for (const b of buckets.values()) group.add(new THREE.Mesh(geometryFrom(b), matOf(b.canvas)));

  // dveře jako samostatné desky uprostřed buňky
  for (const door of Object.values(lv.doors)) {
    const tex = door.type === 'iron' ? TEX.door_iron : door.type === 'rune' ? TEX.door_rune : TEX.door;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matOf(cv(tex), door.type === 'iron' ? 'alpha' : 'double'));
    mesh.position.set(door.x + 0.5, 0.5, door.y + 0.5);
    if (!door.ns) mesh.rotation.y = Math.PI / 2;
    group.add(mesh);
    doorMeshes.push({ mesh, door });
  }
  for (const prop of Object.values(lv.props || {})) buildProp(lv, prop);
  scene.add(group);
}

// ---------- výklenek ----------
// Otvor odpovídá textuře 'alcove' (x 15–49, y 25–49 z 64 px), hloubka niše do zdi.
const AL = { u0: 15 / 64, u1: 49 / 64, v0: ALCOVE_Z, v1: 1 - 25 / 64, depth: 0.32 };
function alcoveGeometry(P, N, d) {
  const BL = P[0];
  const R = [P[1][0] - BL[0], 0, P[1][2] - BL[2]];   // doprava podél zdi (délka 1)
  const W = [DX[d], 0, DY[d]];                       // dovnitř zdi
  const pt = (u, v, w = 0) => [BL[0] + R[0] * u + W[0] * w, v, BL[2] + R[2] * u + W[2] * w];
  const { u0, u1, v0, v1, depth: D } = AL;
  const face = { v: [], n: [], uv: [] };
  const rect = (ua, ub, va, vb) =>
    pushQuad(face, [pt(ua, va), pt(ub, va), pt(ub, vb), pt(ua, vb)], [[ua, va], [ub, va], [ub, vb], [ua, vb]], N);
  rect(0, 1, 0, v0); rect(0, 1, v1, 1); rect(0, u0, v0, v1); rect(u1, 1, v0, v1);
  const inner = { v: [], n: [], uv: [] };
  // pořadí vrcholů vždy proti směru hodinových ručiček při pohledu ze strany normály
  pushQuad(inner, [pt(u0, v0, D), pt(u1, v0, D), pt(u1, v1, D), pt(u0, v1, D)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], N);  // zadní stěna
  pushQuad(inner, [pt(u0, v0), pt(u1, v0), pt(u1, v0, D), pt(u0, v0, D)], [[u0, 0], [u1, 0], [u1, D], [u0, D]], [0, 1, 0]);  // dno
  pushQuad(inner, [pt(u1, v1), pt(u0, v1), pt(u0, v1, D), pt(u1, v1, D)], [[u1, 0], [u0, 0], [u0, D], [u1, D]], [0, -1, 0]); // strop
  pushQuad(inner, [pt(u0, v0), pt(u0, v0, D), pt(u0, v1, D), pt(u0, v1)], [[0, v0], [D, v0], [D, v1], [0, v1]], R);        // levý bok
  pushQuad(inner, [pt(u1, v0, D), pt(u1, v0), pt(u1, v1), pt(u1, v1, D)], [[0, v0], [D, v0], [D, v1], [0, v1]], [-R[0], 0, -R[2]]); // pravý bok
  return { face, inner };
}

// ---------- nábytek ----------
// Model je postavený přední stranou k -z, otočí se podle prop.dir (0 = sever).
let brassMat = null, ironMat = null;
function buildProp(lv, prop) {
  const g = new THREE.Group();
  g.position.set(prop.x + 0.5, 0, prop.y + 0.5);
  g.rotation.y = -prop.dir * Math.PI / 2;
  const wood = matOf(cv(TEX.wood));
  brassMat = brassMat || new THREE.MeshLambertMaterial({ color: 0xb08a40 });
  ironMat = ironMat || new THREE.MeshLambertMaterial({ color: 0x55555c });
  const iron = ironMat;
  const box = (w, h, d, x, y, z, mat, parent = g) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  let lid = null;
  if (prop.type === 'table') {
    box(0.84, 0.05, 0.62, 0, 0.425, 0, wood);
    box(0.74, 0.06, 0.52, 0, 0.37, 0, wood);                       // lub pod deskou
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.06, 0.4, 0.06, sx * 0.36, 0.2, sz * 0.25, wood);
  } else if (prop.type === 'chest') {
    // dutý korpus, aby byl vidět obsah otevřené truhly
    const W = 0.7, H = 0.28, D = 0.44, t = 0.03;
    box(W, t, D, 0, t / 2, 0, wood);                               // dno
    box(W, H, t, 0, H / 2, -D / 2 + t / 2, wood);                  // přední stěna
    box(W, H, t, 0, H / 2, D / 2 - t / 2, wood);                   // zadní stěna
    box(t, H, D - 2 * t, -W / 2 + t / 2, H / 2, 0, wood);          // boky
    box(t, H, D - 2 * t, W / 2 - t / 2, H / 2, 0, wood);
    for (const sx of [-1, 1]) box(0.05, H + 0.005, D + 0.01, sx * 0.24, H / 2, 0, iron);  // kování
    box(0.09, 0.08, 0.02, 0, H - 0.05, -D / 2 - 0.01, brassMat);   // zámek
    lid = new THREE.Group();                                       // pant na zadní horní hraně
    lid.position.set(0, H, D / 2);
    g.add(lid);
    box(W, 0.08, D, 0, 0.04, -D / 2, wood, lid);
    for (const sx of [-1, 1]) box(0.05, 0.085, D + 0.01, sx * 0.24, 0.04, -D / 2, iron, lid);
  } else if (prop.type === 'altar') {
    const st = matOf(cv(TEX.altar_stone));
    // pořadí stran BoxGeometry: +x, -x, +y, -y, +z, -z (přední strana je -z)
    box(0.74, 0.5, 0.5, 0, 0.25, 0, [st, st, st, st, st, matOf(cv(TEX.altar_front))]);
    box(0.9, 0.08, 0.64, 0, 0.54, 0, st);
    box(0.8, 0.04, 0.56, 0, 0.02, 0, st);                          // sokl
  }
  group.add(g);
  propMeshes.push({ prop, lid });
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

// ---------- sprity (nepřátelé, předměty, projektily, efekty) ----------
// Polohy a velikosti odpovídají softwarovému rendereru, aby klikání na předměty sedělo.
const pools = { solid: [], glow: [] };
const usedN = { solid: 0, glow: 0 };
let spriteCtx = null; // {cx, cz, fx, fz, R, amb}

function getSprite(kind) {
  const pool = pools[kind];
  let s = pool[usedN[kind]];
  if (!s) {
    const map = texOf(SPR.sparkle.canvas); // výchozí textura, aby materiál měl mapu od začátku
    const mat = kind === 'glow'
      ? new THREE.SpriteMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
      : new THREE.SpriteMaterial({ map, alphaTest: 0.5, fog: false });
    s = new THREE.Sprite(mat);
    s.center.set(0.5, 0); // kotva dole uprostřed
    scene.add(s);
    pool.push(s);
  }
  usedN[kind]++;
  s.visible = true;
  return s;
}

// jas podle vzdálenosti – stejný vzorec jako 2D renderer (sRGB násobek)
function shade(wx, wz) {
  const c = spriteCtx;
  const d = (wx - c.cx) * c.fx + (wz - c.cz) * c.fz;
  return Math.max(c.amb, Math.min(1, (1.15 - d / c.R) * c.flick));
}

function placeSprite(canvas, wx, wz, size, z, opts = {}) {
  const glow = !!opts.glow;
  const s = getSprite(glow ? 'glow' : 'solid');
  const m = s.material;
  m.map = texOf(canvas);
  if (glow || opts.text) m.color.setRGB(1, 1, 1);
  else {
    const b = shade(wx, wz);
    if (opts.hurt) m.color.setRGB(Math.min(1, b * 1.7), b * 0.5, b * 0.5, THREE.SRGBColorSpace);
    else m.color.setRGB(b, b, b, THREE.SRGBColorSpace);
  }
  s.position.set(wx, z, wz);
  s.scale.set(size * canvas.width / canvas.height, size, 1);
}

// textury s čísly zásahů
const textCache = new Map();
function textCanvas(t) {
  let c = textCache.get(t);
  if (!c) {
    c = document.createElement('canvas');
    c.width = 64; c.height = 32;
    const x = c.getContext('2d');
    x.font = 'bold 22px monospace';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#000'; x.fillText(t, 34, 18);
    x.fillStyle = '#ffd84a'; x.fillText(t, 32, 16);
    textCache.set(t, c);
  }
  return c;
}

// plynulý pohyb nepřátel mezi políčky
const MON_MOVE_MS = 260;
const monAnim = new Map();
function monsterPos(m, now) {
  let a = monAnim.get(m.id);
  const tx = m.x + 0.5, tz = m.y + 0.5;
  if (!a) { a = { fx: tx, fz: tz, tx, tz, t0: 0 }; monAnim.set(m.id, a); }
  if (a.tx !== tx || a.tz !== tz) {
    const t = a.t0 ? Math.min(1, (now - a.t0) / MON_MOVE_MS) : 1;
    const cx = a.fx + (a.tx - a.fx) * t, cz = a.fz + (a.tz - a.fz) * t;
    if (Math.abs(tx - a.tx) + Math.abs(tz - a.tz) > 1.01) Object.assign(a, { fx: tx, fz: tz, t0: 0 });
    else Object.assign(a, { fx: cx, fz: cz, t0: now });
    a.tx = tx; a.tz = tz;
  }
  const t = a.t0 ? Math.min(1, (now - a.t0) / MON_MOVE_MS) : 1;
  return [a.fx + (a.tx - a.fx) * t, a.fz + (a.tz - a.fz) * t];
}

const PROJ_SPR = { fireball: 'fireball', bolt: 'bolt', force: 'force', ember: 'ember', spore: 'sporecloud' };
const PROJ_LIGHT = { fireball: 0xff8a30, ember: 0xff7020, bolt: 0x9ac0ff, force: 0xc0a0ff };

function drawSprites(lv, now, alpha) {
  usedN.solid = usedN.glow = 0;
  const p = G.party;
  const dirX = DX[p.dir], dirY = DY[p.dir];
  const fx0 = p.x + dirX, fy0 = p.y + dirY;

  // předměty na podlaze
  const R = 7;
  for (let cy = p.y - R; cy <= p.y + R; cy++) {
    for (let cx = p.x - R; cx <= p.x + R; cx++) {
      const items = lv.floor[key(cx, cy)];
      if (!items || !items.length) continue;
      const prop = lv.props?.[key(cx, cy)];
      let pz = prop ? propItemZ(prop) : 0;
      if (pz < 0) continue; // zavřená truhla
      if (prop && prop.type === 'chest') pz = 0.17; // ve 3D vykukují nad okraj truhly
      const own = cx === p.x && cy === p.y;
      items.slice(-4).forEach((it, n) => {
        let ox, oy;
        if (prop) {
          ox = ((((it.id * 37) % 60) / 100) - 0.3) * 0.5;
          oy = ((((it.id * 53) % 60) / 100) - 0.3) * 0.4;
          placeSprite(iconTex(it).canvas, cx + 0.5 + ox, cy + 0.5 + oy, 0.2, pz);
          return;
        }
        if (own) {
          const lat = (n % 2 ? 0.22 : -0.22) + (n > 1 ? 0.06 : 0);
          const fwd = 0.25 + (n > 1 ? 0.12 : 0);
          ox = dirX * fwd + DX[(p.dir + 1) & 3] * lat; oy = dirY * fwd + DY[(p.dir + 1) & 3] * lat;
        } else {
          ox = (((it.id * 37) % 60) / 100) - 0.3; oy = (((it.id * 53) % 60) / 100) - 0.3;
        }
        placeSprite(iconTex(it).canvas, cx + 0.5 + ox, cy + 0.5 + oy, own ? 0.16 : 0.22, 0);
      });
    }
  }

  // předměty ve výklencích – na dně niše
  for (const dec of Object.values(lv.decor)) {
    if (dec.type !== 'alcove' || !dec.items.length) continue;
    if (Math.abs(dec.wx - p.x) + Math.abs(dec.wy - p.y) > 8) continue;
    const [ax, ay, lx, ly] = alcoveSpot(dec, 0.16);
    dec.items.slice(-3).forEach((it, n) => {
      const o = ALCOVE_SLOTS[n];
      placeSprite(iconTex(it).canvas, ax + lx * o, ay + ly * o, 0.15, ALCOVE_Z);
    });
  }

  // nepřátelé
  for (const m of lv.monsters) {
    if (m.hp <= 0) continue;
    if (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) > 14) continue;
    const d = MONSTERS[m.t];
    const tex = m.atkAnim > 0 ? SPR[m.t + '_atk'] : SPR[m.t];
    const bob = d.z ? Math.sin(now / 200 + m.id) * 0.04 : 0;
    const [mx, mz] = monsterPos(m, now);
    placeSprite(tex.canvas, mx, mz, d.size, (d.z || 0) + bob, { hurt: m.hurt > 0, glow: m.t === 'wisp' });
  }

  // teleporty – jiskření
  for (const [k, t] of Object.entries(lv.teleports)) {
    if (!t.active) continue;
    const [tx, ty] = k.split(',').map(Number);
    if (Math.abs(tx - p.x) + Math.abs(ty - p.y) > 8) continue;
    placeSprite(SPR.sparkle.canvas, tx + 0.5, ty + 0.5, 0.9, 0.05 + Math.sin(now / 300) * 0.05, { glow: true });
  }

  // projektily (+ světlo u prvních dvou kouzel)
  let li = 0;
  for (const pr of G.projectiles) {
    const ix = pr.px + (pr.x - pr.px) * alpha, iz = pr.py + (pr.y - pr.py) * alpha;
    if (pr.kind === 'item') { placeSprite(iconTex(pr.item).canvas, ix, iz, 0.2, 0.35); continue; }
    placeSprite(SPR[PROJ_SPR[pr.kind]].canvas, ix, iz, 0.45, 0.28, { glow: pr.kind !== 'spore' });
    if (li < projLights.length && PROJ_LIGHT[pr.kind]) {
      const l = projLights[li++];
      l.color.setHex(PROJ_LIGHT[pr.kind]);
      l.position.set(ix, 0.5, iz);
      l.intensity = 2.5;
    }
  }
  for (; li < projLights.length; li++) projLights[li].intensity = 0;

  // efekty a čísla zásahů
  for (const e of G.effects) {
    if (e.spr === 'hitnum') {
      placeSprite(textCanvas(e.text), e.x, e.y, 0.16, 0.55 + (6 - e.ttl) * 0.04, { text: true });
      continue;
    }
    placeSprite(SPR[e.spr].canvas, e.x, e.y, e.size || 0.7, 0.15, { glow: e.spr !== 'sporecloud' });
  }

  for (const k of ['solid', 'glow']) for (let i = usedN[k]; i < pools[k].length; i++) pools[k][i].visible = false;
}

// ---------- vykreslení snímku ----------
export function render3D(light, alpha = 1) {
  if (!renderer) return;
  const lv = L();
  if (!lv) return;
  const sig = signature(lv);
  if (lv !== builtLv || sig !== builtSig) {
    if (lv !== builtLv) monAnim.clear();
    build(lv); builtLv = lv; builtSig = sig;
  }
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
    const op = doorVis(dm.door);
    dm.mesh.visible = op < 1;
    dm.mesh.position.y = 0.5 + op;
  }
  for (const dm of decorMeshes) {
    const name = decorTexName(dm.dec);
    if (name !== dm.name) {
      dm.name = name;
      dm.mesh.material = matOf(cv(decorTex(dm.wname, name)), name === 'sconce' ? 'glow' : 'solid');
    }
  }
  for (const s of sconceLights) s.light.intensity = s.dec.state ? 0 : 1.6 * flick;
  for (const pm of propMeshes) if (pm.lid) pm.lid.rotation.x = (pm.prop.vis ?? (pm.prop.open ? 1 : 0)) * 1.85;

  const yaw = camera.rotation.y;
  spriteCtx = {
    cx: camera.position.x, cz: camera.position.z, fx: -Math.sin(yaw), fz: -Math.cos(yaw),
    R, amb: lv.ambient, flick: light > 0 ? 1 + Math.sin(now / 90) * 0.015 + Math.sin(now / 37) * 0.01 : 1,
  };
  drawSprites(lv, now, alpha);

  renderer.render(scene, camera);
}
