// Softwarový pseudo-3D renderer (raycasting po mřížce, hloubkový buffer, pixelové klikání)
import { G, L } from './state.js';
import { DX, DY, key, key3, opposite } from './util.js';
import { TEX, decorTex } from './textures.js';
import { SPR, PROP_SPR } from './sprites.js';
import { iconTex } from './items.js';
import { MONSTERS } from './monsters.js';
import { charAt, propItemZ } from './map.js';
import { decorTexName, doorVis } from './mechanisms.js';

export const VW = 320, VH = 200;
const PLANE = 0.72;       // poloviční šířka promítací roviny (zorné pole ~72°)
const EYE_BACK = 0.3;     // oko je mírně za středem buňky
const HSCALE = VW / (2 * PLANE);

let ctx, img, buf, depth, ids;
let clickables = [], clickIdx = new Map();
let texts = [];

export function initRenderer(canvas) {
  canvas.width = VW; canvas.height = VH;
  ctx = canvas.getContext('2d');
  img = ctx.createImageData(VW, VH);
  buf = new Uint32Array(img.data.buffer);
  depth = new Float32Array(VW * VH);
  ids = new Int16Array(VW * VH);
}

function reg(k, obj) {
  let i = clickIdx.get(k);
  if (i === undefined) { i = clickables.length; clickables.push(obj); clickIdx.set(k, i); }
  return i + 1;
}

export function pickAt(x, y) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= VW || y >= VH) return null;
  const i = ids[y * VW + x];
  return i ? clickables[i - 1] : null;
}

function shadeC(c, s) {
  const r = ((c & 255) * s) >> 8, g = (((c >>> 8) & 255) * s) >> 8, b = (((c >>> 16) & 255) * s) >> 8;
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}

let lightR = 3, ambient = 0.06, flick = 1;
function shadeAt(d) {
  let b = (1.15 - d / lightR) * flick;
  if (b < ambient) b = ambient;
  if (b > 1) b = 1;
  return (b * 256) | 0;
}

// Výklenek: otvor v textuře 'alcove' je x 15–49, y 25–49 (z 64 px). Předměty leží na jeho dně.
export const ALCOVE_Z = 1 - 49 / 64;
export const ALCOVE_SLOTS = [0, -0.13, 0.13];
// střed dna výklenku na stěně posunutý o 'into' do zdi (záporné = před zeď) a směr doprava podél zdi
export function alcoveSpot(dec, into) {
  const f = dec.face;
  const ax = dec.wx + 0.5 + DX[f] * (0.5 - into), ay = dec.wy + 0.5 + DY[f] * (0.5 - into);
  return [ax, ay, DX[(f + 1) & 3], DY[(f + 1) & 3]];
}

export function floorTexFor(lv, c, x, y) {
  switch (c) {
    case 'P': return TEX.plate;
    case 'O': return (lv.pits[key(x, y)]?.open ?? true) ? TEX.pit : TEX.trapdoor;
    case '<': return TEX.stairs_up;
    case '>': return TEX.stairs_down;
    case 'T': return lv.teleports[key(x, y)]?.active ? TEX.teleport : TEX[lv.floorTex];
    default: return TEX[lv.floorTex] || TEX.floor;
  }
}

export function wallTexName(lv, x, y) {
  if (lv.wallTex === 'wall') return ((x * 7 + y * 13) % 6 === 0) ? 'wall_moss' : 'wall';
  return lv.wallTex;
}

export function render(alpha, light) {
  const lv = L();
  const p = G.party;
  clickables = []; clickIdx = new Map(); texts = [];
  ids.fill(0);
  buf.fill(0xff000000);
  depth.fill(1e9);

  lightR = 1.2 + light * 4.2;
  ambient = lv.ambient;
  flick = light > 0 ? 1 + Math.sin(performance.now() / 90) * 0.015 + Math.sin(performance.now() / 37) * 0.01 : 1;

  const dirX = DX[p.dir], dirY = DY[p.dir];
  const plX = DX[(p.dir + 1) & 3] * PLANE, plY = DY[(p.dir + 1) & 3] * PLANE;
  const px = p.x + 0.5 - dirX * EYE_BACK, py = p.y + 0.5 - dirY * EYE_BACK;
  const fx0 = p.x + dirX, fy0 = p.y + dirY; // přední buňka
  const frontFace = opposite(p.dir);

  // ---------- podlaha a strop ----------
  const ceil = TEX[lv.ceilTex] || TEX.ceiling;
  const rdx0 = dirX - plX, rdy0 = dirY - plY, rdx1 = dirX + plX, rdy1 = dirY + plY;
  const half = VH / 2;
  const idOwn = reg('floor:own', { kind: 'floor', x: p.x, y: p.y, own: true });
  const frontOpen = !'#S F'.includes(charAt(lv, fx0, fy0)) && charAt(lv, fx0, fy0) !== 'D';
  const idFront = frontOpen ? reg('floor:front', { kind: 'floor', x: fx0, y: fy0, own: false }) : 0;
  for (let y = half + 1; y < VH; y++) {
    const rowDist = half / (y - half);
    const s = shadeAt(rowDist);
    const stX = rowDist * (rdx1 - rdx0) / VW, stY = rowDist * (rdy1 - rdy0) / VW;
    let wx = px + rowDist * rdx0, wy = py + rowDist * rdy0;
    const yc = VH - 1 - y;
    let lastCx = -999, lastCy = -999, ft = null, idc = 0;
    for (let x = 0; x < VW; x++) {
      const cx = Math.floor(wx), cy = Math.floor(wy);
      if (cx !== lastCx || cy !== lastCy) {
        lastCx = cx; lastCy = cy;
        ft = floorTexFor(lv, charAt(lv, cx, cy), cx, cy);
        idc = (cx === p.x && cy === p.y) ? idOwn : (cx === fx0 && cy === fy0) ? idFront : 0;
      }
      const tx = ((wx - cx) * 64) & 63, ty = ((wy - cy) * 64) & 63;
      const i = y * VW + x;
      buf[i] = shadeC(ft.data[ty * 64 + tx], s);
      depth[i] = rowDist; ids[i] = idc;
      const j = yc * VW + x;
      buf[j] = shadeC(ceil.data[ty * 64 + tx], s);
      depth[j] = rowDist;
      wx += stX; wy += stY;
    }
  }

  // ---------- zdi a dveře ----------
  for (let x = 0; x < VW; x++) {
    const camX = 2 * x / VW - 1;
    const rdx = dirX + plX * camX, rdy = dirY + plY * camX;
    let mx = Math.floor(px), my = Math.floor(py);
    const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
    let stepX, stepY, sdx, sdy;
    if (rdx < 0) { stepX = -1; sdx = (px - mx) * ddx; } else { stepX = 1; sdx = (mx + 1 - px) * ddx; }
    if (rdy < 0) { stepY = -1; sdy = (py - my) * ddy; } else { stepY = 1; sdy = (my + 1 - py) * ddy; }
    let side = 0, hit = false, layers = null, n = 0;
    while (n++ < 48) {
      if (sdx < sdy) { sdx += ddx; mx += stepX; side = 0; } else { sdy += ddy; my += stepY; side = 1; }
      const c = charAt(lv, mx, my);
      if (c === '#' || c === ' ' || c === 'S' || c === 'F') { hit = true; break; }
      if (c === 'D') {
        const d = lv.doors[key(mx, my)];
        const op = d ? doorVis(d) : 1;
        if (op >= 1) continue;
        let t, u;
        if (d.ns) { t = (my + 0.5 - py) / rdy; u = px + t * rdx - mx; }
        else { t = (mx + 0.5 - px) / rdx; u = py + t * rdy - my; }
        if (t > 0 && u >= 0 && u < 1) {
          (layers || (layers = [])).push({ d, t, u, mx, my, op });
          if (op <= 0 && d.type !== 'iron') break; // plné zavřené dveře
        }
      }
    }
    if (hit) {
      const dist = side === 0 ? sdx - ddx : sdy - ddy;
      let u = side === 0 ? py + dist * rdy : px + dist * rdx;
      u -= Math.floor(u);
      if ((side === 0 && rdx < 0) || (side === 1 && rdy > 0)) u = 1 - u;
      const face = side === 0 ? (rdx > 0 ? 3 : 1) : (rdy > 0 ? 0 : 2);
      const dec = lv.decor[key3(mx, my, face)];
      const wname = wallTexName(lv, mx, my);
      const tex = dec ? decorTex(wname, decorTexName(dec)) : TEX[wname];
      let id = 0;
      if (dec && mx === fx0 && my === fy0 && face === frontFace) id = reg('decor', { kind: 'decor', dec });
      let s = shadeAt(dist);
      if (dec && dec.type === 'sconce' && !dec.state) s = Math.max(s, 200);
      const lineH = VH / dist;
      const top = half - lineH / 2;
      const y0 = Math.max(0, Math.floor(top)), y1 = Math.min(VH, Math.ceil(top + lineH));
      const tx = (u * 64) | 0;
      for (let y = y0; y < y1; y++) {
        const ty = (((y - top) / lineH) * 64) | 0;
        const i = y * VW + x;
        buf[i] = shadeC(tex.data[(ty & 63) * 64 + tx], s);
        depth[i] = dist; ids[i] = id;
      }
    }
    if (layers) {
      for (let li = layers.length - 1; li >= 0; li--) {
        const { d, t, u, mx: dmx, my: dmy, op } = layers[li];
        const tex = d.type === 'iron' ? TEX.door_iron : d.type === 'rune' ? TEX.door_rune : TEX.door;
        const s = shadeAt(t);
        const lineH = VH / t;
        const top = half - lineH / 2;
        const vis = 1 - op;
        const y0 = Math.max(0, Math.floor(top)), y1 = Math.min(VH, Math.ceil(top + lineH * vis));
        const tx = (u * 64) | 0;
        const id = (dmx === fx0 && dmy === fy0) ? reg('door', { kind: 'door', door: d }) : 0;
        for (let y = y0; y < y1; y++) {
          const v = (y - top) / lineH + op;
          const c = tex.data[(((v * 64) | 0) & 63) * 64 + tx];
          if ((c >>> 24) < 128) continue;
          const i = y * VW + x;
          buf[i] = shadeC(c, s); depth[i] = t; ids[i] = id;
        }
      }
    }
  }

  // ---------- sprity ----------
  const invDet = 1 / (plX * dirY - dirX * plY);
  const proj = (wx, wy) => {
    const sx = wx - px, sy = wy - py;
    return [invDet * (dirY * sx - dirX * sy), invDet * (-plY * sx + plX * sy)];
  };

  const drawSprite = (tex, wx, wy, size, z, opts = {}) => {
    const [tX, tY] = proj(wx, wy);
    if (tY < 0.15 || tY > 16) return;
    const scrX = (VW / 2) * (1 + tX / tY);
    const hPx = VH / tY * size;
    const wPx = HSCALE / tY * size * (tex.w / tex.h);
    const bottom = half + (0.5 - z) * VH / tY;
    const top = bottom - hPx;
    const left = scrX - wPx / 2;
    const x0 = Math.max(0, Math.floor(left)), x1 = Math.min(VW, Math.ceil(left + wPx));
    const y0 = Math.max(0, Math.floor(top)), y1 = Math.min(VH, Math.ceil(bottom));
    const s = opts.emissive ? 256 : shadeAt(tY);
    const id = opts.id || 0;
    for (let x = x0; x < x1; x++) {
      const tx = (((x - left) / wPx) * tex.w) | 0;
      if (tx < 0 || tx >= tex.w) continue;
      for (let y = y0; y < y1; y++) {
        const i = y * VW + x;
        if (tY >= depth[i]) continue;
        const ty = (((y - top) / hPx) * tex.h) | 0;
        if (ty < 0 || ty >= tex.h) continue;
        let c = tex.data[ty * tex.w + tx];
        const a = c >>> 24;
        if (opts.emissive) {
          if (a < 8) continue;
          // aditivní záře
          const d0 = buf[i];
          const k = a / 255;
          const r = Math.min(255, (d0 & 255) + (c & 255) * k);
          const g = Math.min(255, ((d0 >>> 8) & 255) + ((c >>> 8) & 255) * k);
          const b = Math.min(255, ((d0 >>> 16) & 255) + ((c >>> 16) & 255) * k);
          buf[i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
          continue;
        }
        if (a < 128) continue;
        if (opts.hurt) {
          const r = Math.min(255, (c & 255) + 110), g = ((c >>> 8) & 255) >> 1, b = ((c >>> 16) & 255) >> 1;
          c = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
        }
        buf[i] = shadeC(c, s); depth[i] = tY; if (id) ids[i] = id;
      }
    }
  };

  // nábytek
  for (const prop of Object.values(lv.props || {})) {
    if (Math.abs(prop.x - p.x) + Math.abs(prop.y - p.y) > 12) continue;
    const front = prop.x === fx0 && prop.y === fy0;
    const id = front ? reg('prop:' + prop.x + ',' + prop.y, { kind: 'prop', prop }) : 0;
    const ps = PROP_SPR[prop.type === 'chest' && (prop.vis ?? (prop.open ? 1 : 0)) > 0.5 ? 'chest_open' : prop.type];
    if (ps) drawSprite(SPR[ps.spr], prop.x + 0.5, prop.y + 0.5, ps.h, 0, { id });
  }

  // předměty ve výklencích
  for (const dec of Object.values(lv.decor)) {
    if (dec.type !== 'alcove' || !dec.items.length) continue;
    if (Math.abs(dec.wx - p.x) + Math.abs(dec.wy - p.y) > 8) continue;
    const [ax, ay, lx, ly] = alcoveSpot(dec, -0.04);
    dec.items.slice(-3).forEach((it, n) => {
      const o = ALCOVE_SLOTS[n];
      drawSprite(iconTex(it), ax + lx * o, ay + ly * o, 0.15, ALCOVE_Z);
    });
  }

  // předměty na podlaze (jen v okolí)
  const R = 7;
  for (let cy = p.y - R; cy <= p.y + R; cy++) {
    for (let cx = p.x - R; cx <= p.x + R; cx++) {
      const items = lv.floor[key(cx, cy)];
      if (!items || !items.length) continue;
      const prop = lv.props?.[key(cx, cy)];
      const pz = prop ? propItemZ(prop) : 0;
      if (pz < 0) continue; // zavřená truhla
      const own = cx === p.x && cy === p.y, front = cx === fx0 && cy === fy0;
      const id = (own || front) ? reg('items:' + cx + ',' + cy, { kind: 'items', x: cx, y: cy }) : 0;
      const shown = items.slice(-4);
      shown.forEach((it, n) => {
        let ox, oy;
        if (prop) {
          // na nábytku: blíž ke středu a kousek k hráči, aby je sprite nábytku nepřekryl
          ox = ((((it.id * 37) % 60) / 100) - 0.3) * 0.5 - dirX * 0.15;
          oy = ((((it.id * 53) % 60) / 100) - 0.3) * 0.5 - dirY * 0.15;
          drawSprite(iconTex(it), cx + 0.5 + ox, cy + 0.5 + oy, 0.2, pz, { id });
          return;
        }
        if (own) {
          // ve vlastní buňce vždy v přední polovině, vlevo/vpravo
          const lat = (n % 2 ? 0.22 : -0.22) + (n > 1 ? 0.06 : 0);
          const fwd = 0.25 + (n > 1 ? 0.12 : 0);
          ox = dirX * fwd + DX[(p.dir + 1) & 3] * lat; oy = dirY * fwd + DY[(p.dir + 1) & 3] * lat;
        } else {
          ox = (((it.id * 37) % 60) / 100) - 0.3; oy = (((it.id * 53) % 60) / 100) - 0.3;
        }
        drawSprite(iconTex(it), cx + 0.5 + ox, cy + 0.5 + oy, own ? 0.16 : 0.22, 0, { id });
      });
    }
  }

  // nepřátelé
  for (const m of lv.monsters) {
    if (m.hp <= 0) continue;
    if (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) > 14) continue;
    const d = MONSTERS[m.t];
    const tex = m.atkAnim > 0 ? SPR[m.t + '_atk'] : SPR[m.t];
    const bob = d.z ? Math.sin(performance.now() / 200 + m.id) * 0.04 : 0;
    drawSprite(tex, m.x + 0.5, m.y + 0.5, d.size, (d.z || 0) + bob, { hurt: m.hurt > 0, emissive: m.t === 'wisp' });
  }

  // teleporty – jiskření
  for (const [k, t] of Object.entries(lv.teleports)) {
    if (!t.active) continue;
    const [tx, ty] = k.split(',').map(Number);
    if (Math.abs(tx - p.x) + Math.abs(ty - p.y) > 8) continue;
    drawSprite(SPR.sparkle, tx + 0.5, ty + 0.5, 0.9, 0.05 + Math.sin(performance.now() / 300) * 0.05, { emissive: true });
  }

  // projektily
  for (const pr of G.projectiles) {
    const ix = pr.px + (pr.x - pr.px) * alpha, iy = pr.py + (pr.y - pr.py) * alpha;
    if (pr.kind === 'item') drawSprite(iconTex(pr.item), ix, iy, 0.2, 0.35);
    else {
      const spr = { fireball: 'fireball', bolt: 'bolt', force: 'force', ember: 'ember', spore: 'sporecloud' }[pr.kind];
      drawSprite(SPR[spr], ix, iy, 0.45, 0.28, { emissive: pr.kind !== 'spore' });
    }
  }

  // efekty
  for (const e of G.effects) {
    if (e.spr === 'hitnum') {
      const [tX, tY] = proj(e.x, e.y);
      if (tY > 0.15) texts.push({ x: (VW / 2) * (1 + tX / tY), y: half - (6 - e.ttl) * 3 - 10 / tY, text: e.text });
      continue;
    }
    drawSprite(SPR[e.spr], e.x, e.y, e.size || 0.7, 0.15, { emissive: e.spr !== 'sporecloud' });
  }

  ctx.putImageData(img, 0, 0);

  if (texts.length) {
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    for (const t of texts) {
      ctx.fillStyle = '#000'; ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = '#ffd84a'; ctx.fillText(t.text, t.x, t.y);
    }
  }
}
