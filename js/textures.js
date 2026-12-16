// Procedurální textury kreslené kódem (žádné externí obrázky)
import { mulberry32 } from './util.js';

export const TEX = {};      // name -> {w,h,data:Uint32Array, canvas}
const decorCache = {};

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function canvasToTex(c) {
  const ctx = c.getContext('2d');
  const img = ctx.getImageData(0, 0, c.width, c.height);
  return { w: c.width, h: c.height, data: new Uint32Array(img.data.buffer.slice(0)), canvas: c };
}

export function makeTex(w, h, draw) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  draw(ctx, w, h);
  return canvasToTex(c);
}

// přidá zrnitost do již nakreslené textury
function grain(ctx, w, h, amount, seed) {
  const r = mulberry32(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const n = (r() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function stoneBlocks(ctx, w, h, seed, base, mortar, moss) {
  const r = mulberry32(seed);
  ctx.fillStyle = mortar; ctx.fillRect(0, 0, w, h);
  const rows = 4, rh = h / rows;
  for (let row = 0; row < rows; row++) {
    let x = row % 2 ? -w / 4 : 0;
    while (x < w) {
      const bw = w / 2 * (0.7 + r() * 0.6);
      const shade = (r() - 0.5) * 26;
      const [br, bg, bb] = base;
      ctx.fillStyle = `rgb(${br + shade},${bg + shade},${bb + shade})`;
      ctx.fillRect(x + 1, row * rh + 1, bw - 2, rh - 2);
      // horní světlá a dolní tmavá hrana kvádru
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(x + 1, row * rh + 1, bw - 2, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + 1, row * rh + rh - 3, bw - 2, 2);
      // skvrny
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.1})`;
        ctx.beginPath();
        ctx.arc(x + r() * bw, row * rh + r() * rh, 1 + r() * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      x += bw;
    }
  }
  if (moss) {
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(${60 + r() * 30},${90 + r() * 40},${40},${0.25 + r() * 0.35})`;
      const mx = r() * w, my = h * 0.55 + r() * h * 0.45;
      ctx.fillRect(mx, my, 1 + r() * 4, 1 + r() * 3);
    }
  }
  grain(ctx, w, h, 22, seed + 7);
}

function drawWallTextures() {
  TEX.wall = makeTex(64, 64, (c, w, h) => stoneBlocks(c, w, h, 11, [96, 98, 104], '#3a3530', false));
  TEX.wall_moss = makeTex(64, 64, (c, w, h) => stoneBlocks(c, w, h, 23, [88, 96, 92], '#33352c', true));
  TEX.wall_cave = makeTex(64, 64, (c, w, h) => {
    const r = mulberry32(77);
    c.fillStyle = '#4a4038'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const s = 30 + r() * 60;
      c.fillStyle = `rgba(${s + 40},${s + 25},${s + 10},0.5)`;
      c.beginPath();
      c.ellipse(r() * w, r() * h, 3 + r() * 9, 2 + r() * 6, r() * 3, 0, Math.PI * 2);
      c.fill();
    }
    grain(c, w, h, 30, 78);
  });
  TEX.floor = makeTex(64, 64, (c, w, h) => {
    const r = mulberry32(5);
    c.fillStyle = '#26221e'; c.fillRect(0, 0, w, h);
    const t = [[0, 0, 32, 32], [32, 0, 32, 32], [0, 32, 32, 32], [32, 32, 32, 32]];
    for (const [x, y, tw, th] of t) {
      const s = 58 + r() * 18;
      c.fillStyle = `rgb(${s},${s - 4},${s - 10})`;
      c.fillRect(x + 1, y + 1, tw - 2, th - 2);
    }
    grain(c, w, h, 26, 6);
  });
  TEX.ceiling = makeTex(64, 64, (c, w, h) => {
    c.fillStyle = '#1e1c1b'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2b2622';
    c.fillRect(0, 26, w, 12); // trám
    c.fillStyle = '#18130f'; c.fillRect(0, 37, w, 2);
    grain(c, w, h, 18, 9);
  });
  TEX.floor_cave = makeTex(64, 64, (c, w, h) => {
    const r = mulberry32(55);
    c.fillStyle = '#3a3129'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 50; i++) {
      c.fillStyle = `rgba(${70 + r() * 30},${60 + r() * 20},${45},0.6)`;
      c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 4, 0, Math.PI * 2); c.fill();
    }
    grain(c, w, h, 24, 56);
  });
  TEX.plate = makeTex(64, 64, (c, w, h) => {
    c.drawImage(TEX.floor.canvas, 0, 0);
    c.fillStyle = '#6b6258'; c.fillRect(14, 14, 36, 36);
    c.fillStyle = '#8a8070'; c.fillRect(14, 14, 36, 3); c.fillRect(14, 14, 3, 36);
    c.fillStyle = '#3d362e'; c.fillRect(14, 47, 36, 3); c.fillRect(47, 14, 3, 36);
    c.strokeStyle = '#4a4238'; c.strokeRect(22.5, 22.5, 19, 19);
  });
  TEX.pit = makeTex(64, 64, (c, w, h) => {
    c.drawImage(TEX.floor.canvas, 0, 0);
    c.fillStyle = '#2a2420'; c.fillRect(6, 6, 52, 52);
    c.fillStyle = '#000'; c.fillRect(9, 9, 46, 46);
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(30,20,15,0.6)');
    c.fillStyle = g; c.fillRect(9, 9, 46, 46);
  });
  TEX.trapdoor = makeTex(64, 64, (c, w, h) => {
    c.drawImage(TEX.floor.canvas, 0, 0);
    c.fillStyle = '#463a2c'; c.fillRect(8, 8, 48, 48);
    c.fillStyle = '#2b231a';
    for (let x = 8; x < 56; x += 12) c.fillRect(x, 8, 1, 48);
    c.fillStyle = '#555'; c.fillRect(8, 20, 48, 3); c.fillRect(8, 42, 48, 3);
    grain(c, w, h, 14, 99);
  });
  const stairs = (down) => (c, w, h) => {
    c.drawImage(TEX.floor.canvas, 0, 0);
    for (let i = 0; i < 6; i++) {
      const y = 4 + i * 10;
      const s = down ? 90 - i * 14 : 50 + i * 12;
      c.fillStyle = `rgb(${s},${s - 6},${s - 14})`;
      c.fillRect(4, y, 56, 9);
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(4, y + 8, 56, 1);
    }
    if (down) {
      const g = c.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.7)');
      c.fillStyle = g; c.fillRect(4, 4, 56, 58);
    }
  };
  TEX.stairs_down = makeTex(64, 64, stairs(true));
  TEX.stairs_up = makeTex(64, 64, stairs(false));
  TEX.teleport = makeTex(64, 64, (c, w, h) => {
    c.drawImage(TEX.floor.canvas, 0, 0);
    const g = c.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(160,220,255,0.95)'); g.addColorStop(0.6, 'rgba(60,110,200,0.6)');
    g.addColorStop(1, 'rgba(20,30,80,0.1)');
    c.fillStyle = g; c.beginPath(); c.arc(32, 32, 30, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(200,240,255,0.8)'; c.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(32, 32, 8 + i * 8, i, i + 4); c.stroke(); }
  });
  // oltář: nafialovělý kámen, přední strana s runovým kruhem
  TEX.altar_stone = makeTex(64, 64, (c, w, h) => stoneBlocks(c, w, h, 71, [104, 96, 114], '#2e2a33', false));
  TEX.altar_front = makeTex(64, 64, (c, w, h) => {
    c.drawImage(TEX.altar_stone.canvas, 0, 0);
    c.strokeStyle = '#c8b8ff'; c.lineWidth = 2;
    c.beginPath(); c.arc(32, 30, 12, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(32, 14); c.lineTo(32, 46); c.moveTo(22, 30); c.lineTo(42, 30); c.stroke();
  });
  // dřevo na nábytek (stůl, truhla) – vodorovná prkna
  TEX.wood = makeTex(64, 64, (c, w, h) => {
    const r = mulberry32(57);
    c.fillStyle = '#2a1d12'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      const s = 95 + r() * 25;
      c.fillStyle = `rgb(${s},${s * 0.64},${s * 0.38})`;
      c.fillRect(0, y + 1, w, 14);
      c.fillStyle = 'rgba(0,0,0,0.22)';
      for (let k = 0; k < 6; k++) c.fillRect(r() * w, y + 2 + r() * 11, 8 + r() * 16, 1);
    }
    grain(c, w, h, 14, 58);
  });
  TEX.door = makeTex(64, 64, (c, w, h) => {
    const r = mulberry32(31);
    c.fillStyle = '#2a1d12'; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 11) {
      const s = 90 + r() * 25;
      c.fillStyle = `rgb(${s},${s * 0.62},${s * 0.36})`;
      c.fillRect(x + 1, 0, 9, h);
      c.fillStyle = 'rgba(0,0,0,0.25)';
      for (let k = 0; k < 5; k++) c.fillRect(x + 2 + r() * 7, r() * h, 1, 6 + r() * 12);
    }
    c.fillStyle = '#3d3d42';
    c.fillRect(0, 10, w, 5); c.fillRect(0, 48, w, 5);
    c.fillStyle = '#8c8c96';
    for (let x = 4; x < w; x += 12) { c.fillRect(x, 11, 2, 2); c.fillRect(x, 49, 2, 2); }
    c.fillStyle = '#1c1c1c'; c.fillRect(0, 62, w, 2);
    grain(c, w, h, 16, 32);
  });
  TEX.door_iron = makeTex(64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = '#55565c';
    for (let x = 3; x < w; x += 10) { c.fillRect(x, 0, 4, h); }
    c.fillStyle = '#7a7b84';
    for (let x = 3; x < w; x += 10) { c.fillRect(x, 0, 1, h); }
    c.fillStyle = '#4a4b50';
    c.fillRect(0, 6, w, 4); c.fillRect(0, 30, w, 4); c.fillRect(0, 54, w, 4);
    c.fillStyle = '#5c5c62';
    for (let x = 5; x < w; x += 10) { c.beginPath(); c.moveTo(x - 2, 64); c.lineTo(x, 60); c.lineTo(x + 2, 64); c.fill(); }
  });
  TEX.door_rune = makeTex(64, 64, (c, w, h) => {
    c.fillStyle = '#2b2f3a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#3a4050'; c.fillRect(3, 3, w - 6, h - 6);
    c.strokeStyle = '#7fb0ff'; c.lineWidth = 2;
    c.beginPath(); c.arc(32, 32, 16, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(32, 12); c.lineTo(32, 52); c.moveTo(18, 24); c.lineTo(46, 40); c.moveTo(46, 24); c.lineTo(18, 40); c.stroke();
    grain(c, w, h, 14, 42);
  });
}

// ---------- dekorace na stěnách ----------
const DECOR_DRAW = {
  lever_up(c) { lever(c, true); },
  lever_down(c) { lever(c, false); },
  button(c) {
    c.fillStyle = '#3c3a36'; c.fillRect(26, 26, 12, 12);
    c.fillStyle = '#a08a50'; c.beginPath(); c.arc(32, 32, 4.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#e0c878'; c.fillRect(30, 29, 2, 2);
  },
  button_pressed(c) {
    c.fillStyle = '#3c3a36'; c.fillRect(26, 26, 12, 12);
    c.fillStyle = '#6a5a32'; c.beginPath(); c.arc(32, 32, 4, 0, Math.PI * 2); c.fill();
  },
  alcove(c) {
    c.fillStyle = '#4c4840'; c.fillRect(12, 22, 40, 30);
    c.fillStyle = '#0d0b09'; c.fillRect(15, 25, 34, 24);
    const g = c.createLinearGradient(0, 25, 0, 49);
    g.addColorStop(0, 'rgba(40,32,26,0.2)'); g.addColorStop(1, 'rgba(60,50,40,0.9)');
    c.fillStyle = g; c.fillRect(15, 25, 34, 24);
    c.fillStyle = '#6a6458'; c.fillRect(12, 49, 40, 4);
  },
  keyhole(c) {
    c.fillStyle = '#6c5a2c'; c.fillRect(25, 22, 14, 22);
    c.fillStyle = '#a3894a'; c.fillRect(25, 22, 14, 2);
    c.fillStyle = '#0b0a08'; c.beginPath(); c.arc(32, 30, 3, 0, Math.PI * 2); c.fill();
    c.fillRect(31, 30, 2, 8);
  },
  keyhole_used(c) {
    c.fillStyle = '#6c5a2c'; c.fillRect(25, 22, 14, 22);
    c.fillStyle = '#c9b070'; c.fillRect(30, 26, 4, 14);
  },
  plaque(c) {
    c.fillStyle = '#5b5446'; c.fillRect(10, 18, 44, 26);
    c.fillStyle = '#7a715d'; c.fillRect(10, 18, 44, 2);
    c.strokeStyle = '#26221b'; c.lineWidth = 1;
    const r = mulberry32(3);
    for (let row = 0; row < 3; row++) {
      let x = 14;
      while (x < 50) {
        const y = 24 + row * 7;
        c.beginPath(); c.moveTo(x, y + r() * 4); c.lineTo(x + 2, y); c.lineTo(x + 3, y + 4); c.stroke();
        x += 4 + r() * 2;
      }
    }
  },
  fountain(c) {
    c.fillStyle = '#5e6c72'; c.beginPath(); c.arc(32, 22, 9, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1b1e20'; c.beginPath(); c.arc(32, 24, 3, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(120,180,230,0.85)'; c.fillRect(31, 26, 2, 22);
    c.fillStyle = '#5e6c72'; c.fillRect(16, 46, 32, 10);
    c.fillStyle = '#7ab0d8'; c.fillRect(18, 46, 28, 3);
    c.fillStyle = '#44505a'; c.fillRect(16, 54, 32, 2);
  },
  sconce(c) {
    c.fillStyle = '#3a3836'; c.fillRect(29, 34, 6, 10);
    c.fillStyle = '#5a3d22'; c.fillRect(30, 24, 4, 12);
    const g = c.createRadialGradient(32, 20, 1, 32, 20, 10);
    g.addColorStop(0, 'rgba(255,240,160,1)'); g.addColorStop(0.5, 'rgba(255,150,40,0.8)'); g.addColorStop(1, 'rgba(255,90,0,0)');
    c.fillStyle = g; c.fillRect(20, 8, 24, 22);
  },
  sconce_empty(c) {
    c.fillStyle = '#3a3836'; c.fillRect(29, 34, 6, 10);
    c.fillStyle = '#2a2826'; c.fillRect(27, 31, 10, 4);
  },
  crack(c) {
    c.strokeStyle = '#1a1612'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(20, 6); c.lineTo(26, 20); c.lineTo(22, 30); c.lineTo(30, 44); c.lineTo(27, 58); c.stroke();
    c.beginPath(); c.moveTo(26, 20); c.lineTo(34, 24); c.stroke();
  },
  altar(c) {
    c.fillStyle = '#6b6372'; c.fillRect(12, 34, 40, 22);
    c.fillStyle = '#8b829a'; c.fillRect(10, 32, 44, 4);
    c.strokeStyle = '#c8b8ff'; c.lineWidth = 1;
    c.beginPath(); c.arc(32, 46, 6, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(32, 38); c.lineTo(32, 54); c.stroke();
  },
};

function lever(c, up) {
  c.fillStyle = '#3d3b37'; c.fillRect(26, 30, 12, 16);
  c.fillStyle = '#26241f'; c.fillRect(30, 33, 4, 10);
  c.strokeStyle = '#8a7a5a'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(32, 38);
  c.lineTo(32, up ? 20 : 54); c.stroke();
  c.fillStyle = '#b02a20'; c.beginPath(); c.arc(32, up ? 19 : 55, 3.5, 0, Math.PI * 2); c.fill();
}

// Samotná dekorace na průhledném pozadí, v libovolném rozlišení (kreslí se vektorově,
// takže zůstane ostrá). Pro 3D pohled ve Phaseru. Vrací null pro neznámou dekoraci.
export function decorCanvas(name, size = 256) {
  const draw = DECOR_DRAW[name];
  if (!draw) return null;
  const c = canvas(size, size);
  const x = c.getContext('2d');
  x.scale(size / 64, size / 64);
  draw(x);
  return c;
}

// Tlaková deska jako obtisk na podlahu: jen spára a zkosená hrana kolem čtverce, vnitřek je
// průhledný, takže podlaha pod ní plynule pokračuje. Stisknutá deska má stín obráceně a je o
// něco tmavší, jako by se propadla.
export function plateCanvas(pressed, size = 256) {
  const c = canvas(size, size);
  const x = c.getContext('2d');
  const s = size / 64;
  x.scale(s, s);
  const a = 4, b = 60, w = b - a; // vnější okraj spáry
  x.fillStyle = 'rgba(8,6,4,0.85)';
  x.fillRect(a, a, w, 3); x.fillRect(a, b - 3, w, 3); x.fillRect(a, a, 3, w); x.fillRect(b - 3, a, 3, w);
  const light = pressed ? 'rgba(0,0,0,0.45)' : 'rgba(255,240,210,0.28)';
  const dark = pressed ? 'rgba(255,240,210,0.18)' : 'rgba(0,0,0,0.4)';
  const i = a + 3, j = b - 3, iw = j - i;
  x.fillStyle = light; x.fillRect(i, i, iw, 2); x.fillRect(i, i, 2, iw);
  x.fillStyle = dark; x.fillRect(i, j - 2, iw, 2); x.fillRect(j - 2, i, 2, iw);
  if (pressed) { x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(i + 2, i + 2, iw - 4, iw - 4); }
  return c;
}

// Výsledná textura zdi s dekorací. Má 64×64 verzi pro 2D renderer a u bitmapových zdí
// i .hires verzi pro 3D (bitmapová zeď v plném rozlišení + dekorace zvětšená přes ni).
export function decorTex(wallName, decor) {
  const k = wallName + '|' + decor;
  if (decorCache[k]) return decorCache[k];
  const base = TEX[wallName] || TEX.wall;
  const bmp = DECOR_BMP[decor];
  const draw = bmp ? (c) => c.drawImage(bmp, 0, 0, 64, 64) : DECOR_DRAW[decor];
  if (!draw) return base;
  const t = makeTex(64, 64, (c) => { c.drawImage(base.canvas, 0, 0); draw(c); });
  if (base.hires) {
    const hw = base.hires.width, hh = base.hires.height;
    const hc = canvas(hw, hh);
    const x = hc.getContext('2d');
    x.drawImage(base.hires, 0, 0);
    if (bmp) x.drawImage(bmp, 0, 0, hw, hh);
    else {
      // procedurální dekorace je kreslená pro 64×64 – zvětšit bez rozmazání
      const ov = canvas(64, 64);
      draw(ov.getContext('2d'));
      x.imageSmoothingEnabled = false;
      x.drawImage(ov, 0, 0, hw, hh);
    }
    hc.hires = true;
    hc.smooth = base.hires.smooth;
    t.hires = hc;
  }
  decorCache[k] = t;
  return t;
}

export function initTextures() {
  drawWallTextures();
}

// ---------- bitmapové textury (volitelné) ----------
// textures/manifest.json určuje, které procedurální textury nahradit obrázky.
// Co v manifestu není, nebo se nepodaří načíst, zůstane procedurální.
const DECOR_BMP = {};          // název dekorace -> načtený obrázek s průhledným pozadím

async function loadImage(url) {
  // 'no-cache' = prohlížeč se serveru vždy zeptá, jestli se soubor nezměnil (server cachuje na 30 dní)
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return createImageBitmap(await r.blob());
}

export async function loadBitmapTextures(base = 'textures/') {
  const report = { loaded: [], failed: [] };
  let man;
  try {
    const r = await fetch(base + 'manifest.json', { cache: 'no-cache' });
    if (!r.ok) return report;
    man = await r.json();
  } catch (e) {
    console.warn('Manifest textur nelze načíst:', e);
    return report;
  }
  const smooth = man.filter !== 'nearest';
  const jobs = [];
  for (const [name, file] of Object.entries(man.textures || {})) {
    if (!TEX[name]) { report.failed.push(name + ' (neznámý název)'); continue; }
    jobs.push(loadImage(base + file).then((img) => {
      // plné rozlišení pro 3D
      const hi = canvas(img.width, img.height);
      hi.getContext('2d').drawImage(img, 0, 0);
      hi.hires = true;
      hi.smooth = smooth;
      // zmenšenina 64×64 pro 2D renderer
      const lo = canvas(64, 64);
      const lx = lo.getContext('2d', { willReadFrequently: true });
      lx.imageSmoothingQuality = 'high';
      lx.drawImage(img, 0, 0, 64, 64);
      const t = canvasToTex(lo);
      t.hires = hi;
      TEX[name] = t;
      report.loaded.push(name);
    }, (e) => report.failed.push(name + ' (' + e.message + ')')));
  }
  for (const [name, file] of Object.entries(man.decor || {})) {
    if (!DECOR_DRAW[name]) { report.failed.push('decor ' + name + ' (neznámý název)'); continue; }
    jobs.push(loadImage(base + file).then((img) => {
      DECOR_BMP[name] = img;
      report.loaded.push('decor ' + name);
    }, (e) => report.failed.push('decor ' + name + ' (' + e.message + ')')));
  }
  await Promise.all(jobs);
  for (const k of Object.keys(decorCache)) delete decorCache[k];
  if (report.loaded.length) console.info('Bitmapové textury:', report.loaded.join(', '));
  if (report.failed.length) console.warn('Textury, které se nepodařilo načíst:', report.failed.join(', '));
  return report;
}

// seznam názvů, které lze nahradit (pro README a kontrolu)
export function textureNames() { return { textures: Object.keys(TEX), decor: Object.keys(DECOR_DRAW) }; }
