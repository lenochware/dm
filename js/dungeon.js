// 3D pohled na patro postavený z Phaser World3D (prototyp)
// Jedna buňka mapy = SIZE × SIZE jednotek, zdi jsou HEIGHT vysoké. Osa y míří nahoru,
// mapa leží v rovině x–z: sloupec mapy je x, řádek mapy je z.
import { G } from './state.js';
import { DX, DY, key, opposite, turnLeft, turnRight } from './util.js';
import { charAt } from './map.js';
import { doorVis, decorTexName } from './mechanisms.js';
import { decorCanvas, plateCanvas } from './textures.js';

export const SIZE = 2;
export const HEIGHT = 3;
export const EYE = 1.5;
// 3D pohled leží vpravo od postranního panelu (plátno 960×600 = panel 160 + pohled 800)
export const VIEW_X = 160, VIEW_W = 800;
const STAIR_HEADROOM = 2.5; // výška chodby nad stupni schodů nahoru
const STAIR_DROP = 1.6;     // o kolik klesnou schody dolů v rámci svého políčka
// výklenek ve zdi: šířka a výška otvoru, výška dna nad podlahou, hloubka
export const ALCOVE_W = 1.0, ALCOVE_H = 0.8, ALCOVE_SILL = 0.85, ALCOVE_D = 0.5;

export const cellX = (x) => (x + 0.5) * SIZE;
export const cellZ = (y) => (y + 0.5) * SIZE;
// otočení objektu kolem osy y tak, aby jeho lokální +z mířilo ze zdi směrem f (0 = sever …)
const FACE_ROT = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
// úhel kamery pro směr pohledu (kamera hledí po -z, kladné otočení = doleva)
export const dirYaw = (d) => -d * Math.PI / 2;

const isSolid = (c) => c === '#' || c === ' ' || c === 'L';
const DOOR_TEX = { wood: 'door', iron: 'door_iron', rune: 'door_rune' };
// dekorace, které mají vlastní 3D model (ostatní jsou obrázek na zdi)
const MODELLED = new Set(['lever', 'button', 'firebowl', 'alcove']); // alcove = otvor ve zdi (alcoveWall)

function hexColor(s, def) {
  if (typeof s === 'number') return s;
  if (typeof s === 'string' && /^#?[0-9a-f]{6}$/i.test(s)) return parseInt(s.replace('#', ''), 16);
  return def;
}

// textura dekorace jako Phaser textura (vytvoří se při prvním použití)
function decorKey(scene, name) {
  const k = 'decor_' + name;
  if (!scene.textures.exists(k)) {
    const c = decorCanvas(name, 256);
    if (!c) return null;
    scene.textures.addCanvas(k, c);
  }
  return k;
}

function plateKey(scene, pressed) {
  const k = pressed ? 'plate_down' : 'plate_up';
  if (!scene.textures.exists(k)) scene.textures.addCanvas(k, plateCanvas(pressed));
  return k;
}

// data pro klikání: zapíše se do sítě i všech jejích potomků
function tag(mesh, data) {
  mesh.data = data;
  if (mesh.children) for (const ch of mesh.children) tag(ch, data);
  return mesh;
}

export class DungeonView {
  constructor(scene, lv) {
    this.scene = scene;
    this.lv = lv;
    const lt = lv.lighting || {};
    // svět se kreslí ve dvojnásobném rozlišení a zmenší se (ostřejší hrany)
    const w = this.world = scene.add.world3D(VIEW_X + 400, 300, 1600, 1200).setScale(0.5).setDepth(0);
    w.setBackgroundColor(hexColor(lt.background, 0x050407));
    w.setAmbientColor(hexColor(lt.ambient, 0x2e2c34));
    w.setFog(hexColor(lt.fog, 0x050407), lt.fogNear ?? 6, lt.fogFar ?? 26);
    try { w.setTiledLights(); } catch (e) { console.warn('Dlaždicová světla nejsou k dispozici', e); }
    w.camera.setPerspective(70, 0.05, 80);

    this.doors = []; this.secrets = []; this.pits = []; this.plates = [];
    this.levers = []; this.buttons = []; this.quads = []; this.flames = []; this.teles = [];
    this.fireTime = 0; this.sparkTime = 0;

    this.build();
    this.makeParticles();
    // slabé světlo kolem hrdiny (bez něj by byla tma až do ruky); kouzlo Světlo ho zesílí
    this.heroLight = w.addLight(0, 2, 0, 6, 0x9aa6c8, 0.45);
  }

  destroy() { this.world.destroy(); }

  wallTex() { return this.lv.wallTex || 'wall'; }

  build() {
    const lv = this.lv, w = this.world;
    const floorTex = lv.floorTex || 'floor';
    const ceilTex = lv.ceilTex || 'ceiling';
    const open = (x, y) => !isSolid(charAt(lv, x, y));
    // výklenky: políčko zdi s výklenkem se staví z ploch, aby v něm mohl být skutečný otvor
    const alcoves = {};
    for (const dec of Object.values(lv.decor)) {
      if (dec.type === 'alcove') (alcoves[key(dec.wx, dec.wy)] ||= []).push(dec);
    }

    // jámy patra nad námi (to, jehož jámy vedou sem) = díry ve stropě; true = otevřená
    const holes = {};
    for (const up of G.levels || []) {
      if (!up || up === lv || (up.pitsTo ?? up.index + 1) !== lv.index) continue;
      for (let y = 0; y < up.h; y++) {
        for (let x = 0; x < up.w; x++) {
          if (up.grid[y][x] === 'O') holes[key(x, y)] = up.pits[key(x, y)]?.open ?? true;
        }
      }
    }
    for (let y = 0; y < lv.h; y++) {
      for (let x = 0; x < lv.w; x++) {
        const c = charAt(lv, x, y);
        const X = cellX(x), Z = cellZ(y);
        if (isSolid(c)) {
          // zeď stačí tam, kde na ni jde odněkud vidět
          const seen = [0, 1, 2, 3].filter((d) => open(x + DX[d], y + DY[d]));
          if (alcoves[key(x, y)] && c === '#') this.alcoveWall(x, y, seen, alcoves[key(x, y)]);
          else if (seen.length) this.wallBox(x, y);
          continue;
        }
        if (c === 'S' || c === 'F') {
          // tajná zeď (zmizí, když ji mechanismus otevře) a falešná zeď (dá se jí projít)
          const mesh = this.wallBox(x, y);
          if (c === 'S') this.secrets.push({ x, y, mesh });
        }
        // podlaha
        if (c === 'O') this.pit(x, y);
        else if (c === '>') this.stairs(x, y, true);
        else tag(w.addPlane(X, 0, Z, SIZE, SIZE, floorTex), { kind: 'floor', x, y });
        // strop
        if (c === '<') this.stairs(x, y, false);
        else if (holes[key(x, y)] !== undefined) this.ceilingHole(x, y, holes[key(x, y)]);
        else w.addPlane(X, HEIGHT, Z, SIZE, SIZE, ceilTex).setRotation(Math.PI, 0, 0);

        if (c === 'P') {
          // vzhled desky je jen obtisk na podlaze; "look": "none" = neviditelná deska
          const p = lv.plates[key(x, y)];
          if (p && p.look !== 'none') {
            const mesh = w.addDecal(X, 0, Z, 0, 1, 0, 1.4, plateKey(this.scene, p.pressed));
            this.plates.push({ p, mesh, pressed: p.pressed });
          }
        } else if (c === 'T') {
          const t = lv.teleports[key(x, y)];
          const light = w.addLight(X, 1.2, Z, 4.5, 0x4a7cff, 1.4);
          this.teles.push({ t, x: X, z: Z, light });
        } else if (c === 'D') {
          this.door(x, y);
        }
        const prop = lv.props[key(x, y)];
        if (prop) this.prop(prop, X, Z);
      }
    }
    for (const dec of Object.values(lv.decor)) this.decor(dec);
  }

  wallBox(x, y) {
    return this.world.addBox(cellX(x), HEIGHT / 2, cellZ(y), SIZE, HEIGHT, SIZE, this.wallTex(x, y))
      .setTextureRepeat(1, HEIGHT / SIZE);
  }

  // Políčko zdi s výklenkem: místo kvádru čtyři svislé stěny (jen ty, na které je vidět).
  // Stěna s výklenkem se skládá ze čtyř dílů kolem otvoru, textura přes ně plynule navazuje.
  // Za otvorem je prohlubeň: dno, strop, boky a zadní stěna, směrem dovnitř tmavší.
  alcoveWall(x, y, faces, decs) {
    const w = this.world, tex = this.wallTex(x, y);
    const byFace = {};
    for (const dec of decs) byFace[dec.face] = dec;
    for (const f of faces) {
      const c = w.addContainer(cellX(x) + DX[f] * SIZE / 2, 0, cellZ(y) + DY[f] * SIZE / 2);
      c.rotationY = FACE_ROT[f]; // místní +z míří ze zdi ven, místní x vede podél stěny
      // kus stěny: u0..u1 podél stěny (0 = levý okraj při pohledu zvenku), v0..v1 výška
      const piece = (u0, u1, v0, v1) => c.add(w.addQuad((u0 + u1) / 2 - SIZE / 2, (v0 + v1) / 2, 0, u1 - u0, v1 - v0, tex)
        .setTextureRepeat((u1 - u0) / SIZE, (v1 - v0) / SIZE)
        .setTextureScroll(u0 / SIZE, (HEIGHT - v1) / SIZE));
      const dec = byFace[f];
      if (!dec) { piece(0, SIZE, 0, HEIGHT); continue; }
      const l = (SIZE - ALCOVE_W) / 2, r = l + ALCOVE_W, b = ALCOVE_SILL, t = ALCOVE_SILL + ALCOVE_H;
      piece(0, SIZE, 0, b); piece(0, SIZE, t, HEIGHT); piece(0, l, b, t); piece(r, SIZE, b, t);
      // prohlubeň (v místních souřadnicích: otvor je x -W/2..W/2, hloubka do -z)
      const D = ALCOVE_D, W = ALCOVE_W, H = ALCOVE_H, cy = b + H / 2;
      // textura uvnitř ve stejném měřítku jako na zdi; zadní stěna a strop jsou nejtmavší
      c.add(w.addQuad(0, cy, -D, W, H, tex).setTint(0x909090).setTextureRepeat(W / SIZE, H / SIZE));
      for (const s of [-1, 1]) {
        c.add(w.addQuad(s * W / 2, cy, -D / 2, D, H, tex).setRotation(0, -s * Math.PI / 2, 0)
          .setTint(0xa8a8a8).setTextureRepeat(D / SIZE, H / SIZE));
      }
      c.add(w.addPlane(0, b, -D / 2, W, D, tex).setTint(0xc0c0c0).setTextureRepeat(W / SIZE, D / SIZE));
      c.add(w.addPlane(0, t, -D / 2, W, D, tex).setRotation(Math.PI, 0, 0).setTint(0x707070)
        .setTextureRepeat(W / SIZE, D / SIZE));
      tag(c, { kind: 'decor', dec });
    }
  }

  // otevřená jáma: šachta dolů a tma; zavřená: poklop v úrovni podlahy
  pit(x, y) {
    const w = this.world, X = cellX(x), Z = cellZ(y);
    const pit = this.lv.pits[key(x, y)] || { open: true };
    const tex = this.wallTex(x, y);
    // klik do jámy (stěny, dno, víko) = klik na podlahu políčka, aby šlo předmět do jámy upustit
    const data = { kind: 'floor', x, y };
    for (let d = 0; d < 4; d++) tag(this.innerWall(X, Z, d, -HEIGHT, 0, tex), data);
    tag(w.addPlane(X, -HEIGHT, Z, SIZE, SIZE, this.lv.floorTex || 'floor').setTint(0x202020), data);
    const lid = tag(w.addPlane(X, 0, Z, SIZE, SIZE, 'ceiling').setTint(0x8a7a6a), data);
    this.pits.push({ p: pit, lid });
  }

  // díra ve stropě pod jámou z patra nad námi: krátká šachta, nahoře tma, nebo víko zavřené jámy
  ceilingHole(x, y, open) {
    const w = this.world, X = cellX(x), Z = cellZ(y);
    const tex = this.wallTex(x, y);
    for (let d = 0; d < 4; d++) this.innerWall(X, Z, d, HEIGHT, HEIGHT * 2, tex, 0x707070);
    w.addPlane(X, HEIGHT * 2, Z, SIZE, SIZE, open ? (this.lv.floorTex || 'floor') : 'ceiling')
      .setRotation(Math.PI, 0, 0).setTint(open ? 0x0a0a0a : 0x5a4a3a);
  }

  // schody: dolů do šachty v podlaze, nahoru do šachty ve stropě; stupně vedou od vstupu
  stairs(x, y, down) {
    const w = this.world, lv = this.lv, X = cellX(x), Z = cellZ(y);
    // g = směr, kterým schody vedou (= kterým se do nich vchází), from = strana vstupu
    const st = lv.stairs[key(x, y)] || {};
    let g = st.dir;
    if (g === undefined) {
      g = 0;
      for (let d = 0; d < 4; d++) if (!isSolid(charAt(lv, x + DX[d], y + DY[d]))) { g = opposite(d); break; }
    }
    const from = opposite(g);
    const tex = this.wallTex(x, y);
    // Schodiště je zapuštěné ve zdi: kromě vstupu je ze všech stran zeď, i když je vedle volné pole.
    for (let d = 0; d < 4; d++) {
      if (d !== from && !isSolid(charAt(lv, x + DX[d], y + DY[d]))) this.innerWall(X, Z, d, 0, HEIGHT, tex);
    }
    // Co je za schody: L = podesta (místnost nad/pod políčkem, kam schody vedou),
    // jiná zeď = schody pokračují ještě jedno políčko pod ní / nad ní a mizí ve tmě.
    const nx = x + DX[g], ny = y + DY[g];
    const landing = charAt(lv, nx, ny) === 'L';
    const cells = !landing && isSolid(charAt(lv, nx, ny)) ? 2 : 1;
    const n = 7, total = n * cells, run = SIZE / n;
    // schody nahoru k podestě končí přesně ve výšce stropu chodby (= podlaha podesty)
    const rise = down ? -STAIR_DROP / n : HEIGHT * (landing ? 1 : 0.9) / n;
    const horiz = DX[g] !== 0;
    const fade = landing ? 0.45 : 0.8;
    const grey = (f) => { const k = Math.round(255 * f); return (k << 16) | (k << 8) | k; };
    const shade = (i) => grey(1 - fade * i / (total - 1));
    // stupně: vodorovný nášlap + svislé čelo, každé s vlastní texturou ve správném měřítku
    for (let i = 0; i < total; i++) {
      const top = (i + 1) * rise;
      const off = -SIZE / 2 + run * (i + 0.5);
      w.addPlane(X + DX[g] * off, top, Z + DY[g] * off, horiz ? run : SIZE, horiz ? SIZE : run, 'stone')
        .setTextureRepeat(horiz ? run / SIZE : 1, horiz ? 1 : run / SIZE).setTint(shade(i));
      // čelo stupně je vidět jen u schodů nahoru (u schodů dolů je odvrácené)
      if (!down) {
        const e = -SIZE / 2 + run * i;
        w.addQuad(X + DX[g] * e, top - rise / 2, Z + DY[g] * e, SIZE, rise, 'stone')
          .setRotation(0, FACE_ROT[from], 0).setTextureRepeat(1, rise / SIZE).setTint(shade(i));
      }
    }
    // každý sloupec (políčko schodů a případně políčko za nimi): boční stěny, u schodů nahoru
    // strop sledující stupně, na konci tma
    for (let k = 0; k < cells; k++) {
      const CX = X + DX[g] * SIZE * k, CZ = Z + DY[g] * SIZE * k;
      const lowest = rise * n * (k + 1);
      const lo = down ? lowest : HEIGHT;
      const hi = down ? 0 : lowest + STAIR_HEADROOM;
      for (const d of [turnLeft(g), turnRight(g)]) this.innerWall(CX, CZ, d, lo, hi, tex, shade(n * k + n - 1));
      if (k === cells - 1 && !landing) {
        const end = this.innerWall(CX, CZ, g, down ? lo : HEIGHT, hi, tex);
        end.setTint(0x000000).setLighting(false);
      }
    }
    if (landing) {
      // podesta: podlaha ve výšce posledního stupně, strop, tři stěny; strana ke schodům je otevřená
      const LX = cellX(nx), LZ = cellZ(ny), tint = grey(1 - fade);
      const fl = down ? n * rise : HEIGHT;        // podlaha podesty
      const cl = down ? 0 : 2 * HEIGHT;           // strop (u schodů dolů spodek zdi nad podestou)
      // nad horní stěnou bloku zdi (u schodů nahoru) a pod spodní stěnou (dolů) je kousek mezery,
      // aby plochy nebyly ve stejné rovině a neblikaly
      w.addPlane(LX, fl + (down ? 0 : 0.005), LZ, SIZE, SIZE, lv.floorTex || 'floor').setTint(tint);
      w.addPlane(LX, cl - (down ? 0.005 : 0), LZ, SIZE, SIZE, lv.ceilTex || 'ceiling')
        .setRotation(Math.PI, 0, 0).setTint(tint);
      for (const d of [turnLeft(g), turnRight(g), g]) this.innerWall(LX, LZ, d, fl, cl, tex, tint);
      if (!down) {
        // nadpraží mezi stropem schodiště a vyšším stropem podesty
        const top = HEIGHT + STAIR_HEADROOM;
        if (top < cl) {
          w.addQuad(LX - DX[g] * SIZE / 2, (top + cl) / 2, LZ - DY[g] * SIZE / 2, SIZE, cl - top, tex)
            .setRotation(0, FACE_ROT[from], 0).setTextureRepeat(1, (cl - top) / SIZE).setTint(tint);
        }
      }
    }
    if (!down) {
      for (let i = 0; i < total; i++) {
        const cb = (i + 1) * rise + STAIR_HEADROOM;
        const off = -SIZE / 2 + run * (i + 0.5);
        w.addPlane(X + DX[g] * off, cb, Z + DY[g] * off, horiz ? run : SIZE, horiz ? SIZE : run, tex)
          .setRotation(Math.PI, 0, 0).setTextureRepeat(horiz ? run / SIZE : 1, horiz ? 1 : run / SIZE)
          .setTint(shade(i));
      }
      // nadpraží nad vstupem: od stropu chodby k prvnímu stupni stropu schodiště
      const cb0 = rise + STAIR_HEADROOM;
      if (cb0 < HEIGHT) {
        w.addQuad(X - DX[g] * SIZE / 2, (cb0 + HEIGHT) / 2, Z - DY[g] * SIZE / 2, SIZE, HEIGHT - cb0, tex)
          .setRotation(0, FACE_ROT[from], 0).setTextureRepeat(1, (HEIGHT - cb0) / SIZE);
      }
    }
  }

  // stěna na straně d políčka se středem (X, Z), otočená dovnitř políčka, od výšky lo do hi;
  // plochá stěna uvnitř políčka nepřekrývá podlahu sousedů, takže na okrajích nebliká
  innerWall(X, Z, d, lo, hi, tex, tint) {
    const q = this.world.addQuad(X + DX[d] * SIZE / 2, (lo + hi) / 2, Z + DY[d] * SIZE / 2, SIZE, hi - lo, tex)
      .setRotation(0, FACE_ROT[opposite(d)], 0).setTextureRepeat(1, (hi - lo) / SIZE);
    if (tint !== undefined) q.setTint(tint);
    return q;
  }

  door(x, y) {
    const w = this.world, lv = this.lv;
    const d = lv.doors[key(x, y)];
    const box = w.addContainer(cellX(x), 0, cellZ(y));
    // dveře přehrazují chodbu: d.ns = zdi na východě i západě, dveře tedy leží podél osy x
    box.rotationY = d.ns ? 0 : Math.PI / 2;
    const post = 0.2, thick = SIZE * 0.3;
    const wallTex = this.wallTex(x, y);
    const leaf = w.addBox(0, HEIGHT / 2, 0, SIZE - 2 * post, HEIGHT, thick, DOOR_TEX[d.type] || 'door');
    const left = w.addBox(-SIZE / 2 + post / 2, HEIGHT / 2, 0, post, HEIGHT, thick + 0.16, wallTex).setTextureRepeat(0.1, HEIGHT / SIZE);
    const right = w.addBox(SIZE / 2 - post / 2, HEIGHT / 2, 0, post, HEIGHT, thick + 0.16, wallTex).setTextureRepeat(0.1, HEIGHT / SIZE);
    box.add([leaf, left, right]);
    tag(leaf, { kind: 'door', d });
    if (d.button) {
      // tlačítko na zárubni z obou stran
      for (const s of [1, -1]) {
        const b = w.addCylinder(SIZE / 2 - post / 2, 1.3, s * ((thick + 0.16) / 2 + 0.03), 0.06, 0.06, null, null, 12)
          .setRotation(Math.PI / 2, 0, 0).setTint(0xc09848);
        box.add(b);
        tag(b, { kind: 'doorbtn', d });
      }
    }
    this.doors.push({ d, leaf });
  }

  // kus nábytku uprostřed buňky
  prop(prop, X, Z) {
    const w = this.world;
    const data = { kind: 'prop', prop };
    if (prop.type === 'brazier') {
      // pánev na noze, jako v ukázce Phaseru
      tag(w.addCylinder(X, 0.45, Z, 0.12, 0.9, 'rust', null, 8), data);
      tag(w.addCone(X, 1, Z, 0.32, 0.3, 'rust', null, 12).setRotation(Math.PI, 0, 0), data);
      this.addFlame(X, 1.15, Z, X, 1.7, Z, 9, 1.8, 4);
    } else if (prop.type === 'table') {
      const c = w.addContainer(X, 0, Z);
      c.add(w.addBox(0, 0.86, 0, 1.4, 0.08, 1.0, 'ceiling'));
      for (const [lx, lz] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) c.add(w.addBox(lx, 0.41, lz, 0.08, 0.82, 0.08, 'ceiling'));
      c.rotationY = FACE_ROT[prop.dir ?? 2];
      tag(c, data);
    } else if (prop.type === 'chest') {
      const c = w.addContainer(X, 0, Z);
      c.add(w.addBox(0, 0.3, 0, 1.1, 0.6, 0.7, 'ceiling'));
      c.add(w.addBox(0, 0.66, 0, 1.12, 0.12, 0.72, 'rust'));
      c.rotationY = FACE_ROT[prop.dir ?? 2];
      tag(c, data);
    } else if (prop.type === 'altar') {
      const c = w.addContainer(X, 0, Z);
      c.add(w.addBox(0, 0.5, 0, 1.3, 1.0, 0.9, 'marble'));
      c.add(w.addBox(0, 1.06, 0, 1.45, 0.12, 1.05, 'marble'));
      tag(c, data);
    }
  }

  // ohniště: plamen z částic a mihotavé světlo
  addFlame(fx, fy, fz, lx, ly, lz, radius, intensity, rate) {
    const light = this.world.addLight(lx, ly, lz, radius, 0xff9040, intensity);
    this.flames.push({ x: fx, y: fy, z: fz, light, base: intensity, rate, i: this.flames.length });
  }

  decor(dec) {
    const w = this.world;
    const f = dec.face;
    // střed líce zdi, na kterém dekorace je
    const px = cellX(dec.wx) + DX[f] * SIZE / 2;
    const pz = cellZ(dec.wy) + DY[f] * SIZE / 2;
    const rot = FACE_ROT[f];
    const data = { kind: 'decor', dec };
    if (dec.type === 'lever') {
      const c = w.addContainer(px, 0, pz);
      c.rotationY = rot;
      c.add(w.addBox(0, 1.35, 0.03, 0.3, 0.45, 0.06, 'stone'));
      const pivot = w.addContainer(0, 1.35, 0.07);
      pivot.add(w.addBox(0, 0.2, 0, 0.06, 0.4, 0.06, 'rust'));
      pivot.add(w.addSphere(0, 0.42, 0, 0.065, null, null, 10).setTint(0xa02818));
      c.add(pivot);
      tag(c, data);
      pivot.rotationX = this.leverAngle(dec);
      this.levers.push({ dec, pivot });
    } else if (dec.type === 'button') {
      const c = w.addContainer(px, 0, pz);
      c.rotationY = rot;
      c.add(w.addBox(0, 1.3, 0.02, 0.26, 0.26, 0.04, 'stone'));
      const knob = w.addCylinder(0, 1.3, 0.06, 0.07, 0.06, null, null, 14).setRotation(Math.PI / 2, 0, 0).setTint(0xb09050);
      c.add(knob);
      tag(c, data);
      this.buttons.push({ dec, knob });
    } else if (dec.type === 'firebowl') {
      // železný koš na držáku ve zdi
      const c = w.addContainer(px, 0, pz);
      c.rotationY = rot;
      c.add(w.addBox(0, 1.78, 0.16, 0.07, 0.07, 0.32, 'rust'));
      c.add(w.addBox(0, 1.6, 0.02, 0.2, 0.4, 0.04, 'rust'));
      c.add(w.addCone(0, 1.92, 0.34, 0.2, 0.22, 'rust', null, 10).setRotation(Math.PI, 0, 0));
      tag(c, data);
      const ox = DX[f], oz = DY[f];
      this.addFlame(px + ox * 0.34, 2.0, pz + oz * 0.34, px + ox * 0.7, 2.15, pz + oz * 0.7, 7, 1.5, 2);
    } else if (!MODELLED.has(dec.type)) {
      const name = decorTexName(dec);
      const k = decorKey(this.scene, name);
      if (!k) return;
      const q = w.addQuad(px + DX[f] * 0.015, 1.2, pz + DY[f] * 0.015, SIZE, SIZE, k).setRotation(0, rot, 0);
      tag(q, data);
      this.quads.push({ dec, mesh: q, name });
    }
  }

  leverAngle(dec) { return dec.state ? Math.PI - 0.55 : 0.55; }

  makeParticles() {
    const w = this.world;
    // jeden zdroj pro plameny všech ohnišť: update si o částice říká u každého ohně zvlášť
    this.fire = w.addParticles(0, 0, 0, 'flares', {
      frame: ['yellow', 'red'], emitting: false,
      lifespan: { min: 350, max: 700 }, speed: { min: 0.5, max: 1.3 }, spread: 16,
      zone: { x: 0.25, y: 0, z: 0.25 }, size: { start: 0.45, end: 0.05 },
      tint: { start: 0xffffff, end: 0xff3000 }, alpha: { start: 0.9, end: 0 },
      maxParticles: 900, blendMode: 'ADD',
    });
    // prach ve vzduchu kolem hrdiny
    this.dust = w.addParticles(0, 0, 0, 'flares', {
      frame: 'white', lifespan: { min: 3000, max: 6000 }, speed: { min: 0.02, max: 0.12 },
      zone: { x: 12, y: HEIGHT, z: 12 }, size: 0.03, scale: { min: 0.5, max: 1.5 },
      alpha: { start: 0.45, end: 0 }, tint: 0xffe0b0, frequency: 25, maxParticles: 400, blendMode: 'ADD',
    });
    // zánik nepřítele: světlé jiskry se rozletí a stoupají vzhůru
    this.puff = w.addParticles(0, 0, 0, 'flares', {
      frame: ['white', 'yellow'], emitting: false, lifespan: { min: 600, max: 1500 }, speed: { min: 0.3, max: 1.4 },
      spread: 70, zone: { x: 0.35, y: 0.45, z: 0.35 }, size: { start: 0.16, end: 0 },
      tint: { start: 0xfff4dc, end: 0xc08040 }, alpha: { start: 1, end: 0 }, maxParticles: 600, blendMode: 'ADD',
    });
    // jiskry teleportů
    this.spark = w.addParticles(0, 0, 0, 'flares', {
      frame: 'blue', emitting: false, lifespan: { min: 700, max: 1400 }, speed: { min: 0.2, max: 0.7 },
      spread: 30, zone: { x: 1.2, y: 0.2, z: 1.2 }, size: { start: 0.14, end: 0 },
      tint: { start: 0xc0e0ff, end: 0x2040ff }, alpha: { start: 1, end: 0 }, maxParticles: 500, blendMode: 'ADD',
    });
  }

  setCamera(x, y, z, yaw, pitch) {
    const cam = this.world.camera;
    cam.setPosition(x, y, z);
    cam.setRotation(pitch, yaw, 0);
    this.camX = x; this.camZ = z;
  }

  // Co je pod kurzorem? Vrací { data, distance } nebo null.
  pick(pointer) {
    this.world.camera.update();
    const hit = this.world.hitTestPointer(pointer);
    if (!hit) return null;
    let m = hit.mesh;
    while (m && !m.data) m = m.parent;
    return { data: m ? m.data : null, distance: hit.distance };
  }

  update(time, delta) {
    const lv = this.lv;
    for (const o of this.doors) o.leaf.y = HEIGHT / 2 + doorVis(o.d) * (HEIGHT - 0.1);
    for (const s of this.secrets) s.mesh.setVisible(lv.grid[s.y][s.x] === 'S');
    for (const p of this.pits) p.lid.setVisible(!p.p.open);
    for (const p of this.plates) {
      if (p.pressed !== p.p.pressed) { p.pressed = p.p.pressed; p.mesh.setTexture(plateKey(this.scene, p.pressed)); }
    }
    for (const l of this.levers) l.pivot.rotationX += (this.leverAngle(l.dec) - l.pivot.rotationX) * Math.min(1, delta / 90);
    for (const b of this.buttons) b.knob.z = b.dec.pressT > 0 ? 0.035 : 0.06;
    for (const q of this.quads) {
      const n = decorTexName(q.dec);
      if (n !== q.name) { const tk = decorKey(this.scene, n); if (tk) q.mesh.setTexture(tk); q.name = n; }
    }

    // plameny a mihotání světel
    this.fireTime += delta;
    const ticks = Math.floor(this.fireTime / 40);
    this.fireTime -= ticks * 40;
    for (const f of this.flames) {
      if (ticks > 0) {
        const n = Math.min(ticks, 4);
        this.fire.emitParticle(f.rate >= 4 ? n : Math.ceil(n / 2), f.x, f.y, f.z);
      }
      f.light.intensity = f.base + Math.sin(time / 70 + f.i * 2) * 0.2 + Math.sin(time / 31 + f.i) * 0.15;
    }

    // teleporty
    this.sparkTime += delta;
    const sp = Math.floor(this.sparkTime / 70);
    this.sparkTime -= sp * 70;
    for (const t of this.teles) {
      t.light.setVisible(t.t.active);
      if (t.t.active && sp > 0) this.spark.emitParticle(1, t.x, 0.1, t.z);
      t.light.intensity = 1.3 + Math.sin(time / 200 + t.x) * 0.3;
    }
    // záblesk po teleportaci (efekt vložený logikou hry)
    for (const e of G.effects) {
      if (e.spr === 'sparkle' && !e.fx3d) { e.fx3d = true; this.spark.emitParticle(40, e.x * SIZE, 0.8, e.y * SIZE); }
    }

    this.dust.setPosition(this.camX ?? 0, HEIGHT / 2, this.camZ ?? 0);
    const ml = G.magicLight || 0;
    this.heroLight.setPosition(this.camX ?? 0, 2.2, this.camZ ?? 0);
    this.heroLight.intensity = 0.45 + ml * 1.6;
    this.heroLight.setRadius(6 + ml * 7);
  }
}
