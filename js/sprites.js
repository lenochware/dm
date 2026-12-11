// Sprity nepřátel a efektů – vlastní návrhy kreslené kódem
import { makeTex } from './textures.js';

export const SPR = {};

function ell(c, x, y, rx, ry, fill) { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); }
function circ(c, x, y, r, fill) { ell(c, x, y, r, r, fill); }
function eye(c, x, y, r, iris = '#f4e04a') { circ(c, x, y, r, '#111'); circ(c, x, y, r * 0.65, iris); circ(c, x + r * 0.2, y - r * 0.2, r * 0.25, '#fff'); }

function slug(atk) {
  return (c) => {
    // sliz
    ell(c, 32, 58, 26, 4, 'rgba(140,200,120,0.35)');
    // tělo – články
    for (let i = 0; i < 5; i++) {
      const x = 14 + i * 9, y = 50 - i * 2 - (atk ? i : 0);
      ell(c, x, y, 12 - i, 9 - i * 0.4, i % 2 ? '#6e4f6a' : '#7d5b78');
    }
    // hlava
    const hy = atk ? 30 : 38;
    ell(c, 48, hy, 12, 10, '#8b6786');
    ell(c, 48, hy + 3, 9, 5, '#a27c9c');
    // tykadla s očima
    c.strokeStyle = '#8b6786'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(44, hy - 6); c.lineTo(40, hy - 18); c.moveTo(52, hy - 6); c.lineTo(56, hy - 18); c.stroke();
    eye(c, 40, hy - 19, 3.5, '#b6f05a'); eye(c, 56, hy - 19, 3.5, '#b6f05a');
    // ústa
    if (atk) { ell(c, 48, hy + 5, 6, 4, '#2a0f1e'); c.fillStyle = '#ddd'; for (let i = 0; i < 4; i++) c.fillRect(44 + i * 3, hy + 2, 1, 3); }
    else { c.fillStyle = '#3a1a30'; c.fillRect(44, hy + 4, 8, 1); }
  };
}

function rat(atk) {
  return (c) => {
    ell(c, 30, 60, 22, 3, 'rgba(0,0,0,0.35)');
    c.strokeStyle = '#a07a70'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(14, 52); c.quadraticCurveTo(2, 48, 6, 36); c.stroke();
    ell(c, 28, 48, 16, 10, '#5a4a40');
    ell(c, 28, 44, 13, 6, '#6c5a4e');
    const hx = atk ? 46 : 44, hy = atk ? 40 : 44;
    ell(c, hx, hy, 10, 8, '#6c5a4e');
    ell(c, hx + 8, hy + 2, 5, 4, '#7a685a');
    circ(c, hx + 12, hy + 1, 2, '#d08a8a');
    circ(c, hx - 4, hy - 8, 4, '#8a6a64'); circ(c, hx - 4, hy - 8, 2, '#c09090');
    eye(c, hx + 2, hy - 2, 2, '#e03020');
    if (atk) { c.fillStyle = '#eee'; c.fillRect(hx + 8, hy + 5, 2, 4); c.fillRect(hx + 11, hy + 5, 2, 4); }
    c.fillStyle = '#4a3c34';
    c.fillRect(18, 55, 4, 5); c.fillRect(34, 55, 4, 5);
  };
}

function warden(atk) {
  return (c) => {
    ell(c, 32, 62, 16, 2, 'rgba(0,0,0,0.4)');
    const bone = '#d8d0bc', dark = '#8a8270';
    // nohy
    c.fillStyle = bone; c.fillRect(25, 44, 3, 17); c.fillRect(36, 44, 3, 17);
    c.fillRect(23, 59, 6, 2); c.fillRect(35, 59, 6, 2);
    // pánev a páteř
    ell(c, 32, 43, 8, 3, bone);
    c.fillRect(31, 24, 2, 19);
    // žebra
    c.strokeStyle = bone; c.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(32, 27 + i * 4, 8 - i, 2, 0, 0, Math.PI); c.stroke(); }
    // ruce
    c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(24, 24); c.lineTo(18, 34); c.lineTo(atk ? 20 : 16, atk ? 22 : 44); c.stroke();
    c.beginPath(); c.moveTo(40, 24); c.lineTo(46, 36); c.lineTo(48, 42); c.stroke();
    // kopí
    c.strokeStyle = '#6a4a2a'; c.lineWidth = 2;
    if (atk) { c.beginPath(); c.moveTo(20, 30); c.lineTo(36, 4); c.stroke(); c.fillStyle = '#9aa0a8'; c.beginPath(); c.moveTo(36, 0); c.lineTo(33, 7); c.lineTo(39, 8); c.fill(); }
    else { c.beginPath(); c.moveTo(16, 60); c.lineTo(16, 6); c.stroke(); c.fillStyle = '#9aa0a8'; c.beginPath(); c.moveTo(16, 0); c.lineTo(13, 8); c.lineTo(19, 8); c.fill(); }
    // kulatý štít
    circ(c, 48, 40, 9, '#5a3a22'); circ(c, 48, 40, 7, '#6e4a2c'); circ(c, 48, 40, 2, '#a0a0a0');
    // lebka a rezavá přilba
    circ(c, 32, 16, 7, bone);
    c.fillStyle = '#7a4a2a'; c.beginPath(); c.arc(32, 14, 8, Math.PI, 0); c.fill();
    c.fillRect(31, 6, 2, 3);
    c.fillStyle = '#1a1410'; c.fillRect(28, 15, 3, 3); c.fillRect(33, 15, 3, 3);
    circ(c, 29.5, 16.5, 1, '#5cf0ff'); circ(c, 34.5, 16.5, 1, '#5cf0ff');
    c.fillStyle = dark; c.fillRect(29, 20, 6, 2);
  };
}

function spore(atk) {
  return (c) => {
    ell(c, 32, 61, 18, 3, 'rgba(0,0,0,0.4)');
    // kořenové nohy
    c.strokeStyle = '#6a5a3a'; c.lineWidth = 3;
    for (const dx of [-10, -3, 4, 11]) { c.beginPath(); c.moveTo(32 + dx * 0.5, 48); c.lineTo(32 + dx, 60); c.stroke(); }
    // hlíza
    ell(c, 32, 44, 15, 12, '#b8a878');
    ell(c, 32, 46, 12, 8, '#c8b888');
    // klobouk
    const cy = atk ? 22 : 26;
    ell(c, 32, cy, 24, atk ? 15 : 13, '#6a3a5a');
    ell(c, 32, cy + 4, 22, 6, '#4a2a40');
    for (const [x, y] of [[20, cy - 4], [34, cy - 8], [44, cy - 2], [27, cy + 1], [39, cy + 2]]) circ(c, x, y, 2.5, '#d8ff8a');
    eye(c, 27, 44, 3, '#ff9a30'); eye(c, 37, 44, 3, '#ff9a30');
    if (atk) for (let i = 0; i < 12; i++) circ(c, 10 + Math.random() * 44, 4 + Math.random() * 18, 1.5, 'rgba(210,255,140,0.8)');
  };
}

function wisp(atk) {
  return (c) => {
    const g = c.createRadialGradient(32, 30, 2, 32, 30, 28);
    g.addColorStop(0, 'rgba(255,250,200,1)'); g.addColorStop(0.3, 'rgba(255,170,50,0.95)');
    g.addColorStop(0.7, 'rgba(220,70,10,0.5)'); g.addColorStop(1, 'rgba(120,20,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(32, 30, 28, 0, Math.PI * 2); c.fill();
    // plamenný ocas
    c.fillStyle = 'rgba(255,120,20,0.7)';
    c.beginPath(); c.moveTo(22, 40); c.quadraticCurveTo(32, 64, 40, 42); c.fill();
    c.fillStyle = '#2a0a00';
    if (atk) { c.fillRect(24, 26, 5, 3); c.fillRect(35, 26, 5, 3); ell(c, 32, 36, 4, 3, '#2a0a00'); }
    else { ell(c, 26, 28, 2.5, 3.5, '#2a0a00'); ell(c, 38, 28, 2.5, 3.5, '#2a0a00'); }
  };
}

function golem(atk) {
  return (c) => {
    ell(c, 32, 62, 24, 2.5, 'rgba(0,0,0,0.5)');
    const st = '#6d6a66', st2 = '#575450', crack = '#4ee6e0';
    // nohy
    c.fillStyle = st2; c.fillRect(18, 46, 11, 16); c.fillRect(35, 46, 11, 16);
    // trup
    c.fillStyle = st; c.fillRect(13, 20, 38, 28);
    c.fillStyle = st2; c.fillRect(13, 42, 38, 6);
    // ruce
    if (atk) { c.fillStyle = st; c.fillRect(2, 4, 12, 22); c.fillRect(50, 4, 12, 22); c.fillStyle = st2; c.fillRect(0, 0, 15, 9); c.fillRect(49, 0, 15, 9); }
    else { c.fillStyle = st; c.fillRect(3, 22, 10, 26); c.fillRect(51, 22, 10, 26); c.fillStyle = st2; c.fillRect(1, 44, 14, 10); c.fillRect(49, 44, 14, 10); }
    // hlava
    c.fillStyle = st2; c.fillRect(24, 8, 16, 13);
    c.fillStyle = crack; c.fillRect(27, 13, 4, 2); c.fillRect(33, 13, 4, 2);
    // svítící praskliny
    c.strokeStyle = crack; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(22, 24); c.lineTo(28, 31); c.lineTo(25, 38); c.moveTo(42, 22); c.lineTo(37, 30); c.lineTo(43, 37); c.moveTo(32, 26); c.lineTo(32, 34); c.stroke();
    circ(c, 32, 33, 3, 'rgba(80,240,230,0.8)');
  };
}

function fireball(c) {
  const g = c.createRadialGradient(32, 32, 1, 32, 32, 20);
  g.addColorStop(0, 'rgba(255,255,220,1)'); g.addColorStop(0.35, 'rgba(255,190,60,1)');
  g.addColorStop(0.8, 'rgba(230,60,10,0.7)'); g.addColorStop(1, 'rgba(120,10,0,0)');
  c.fillStyle = g; c.beginPath(); c.arc(32, 32, 20, 0, Math.PI * 2); c.fill();
}
function bolt(c) {
  c.strokeStyle = 'rgba(200,230,255,1)'; c.lineWidth = 2.5;
  c.beginPath(); c.moveTo(32, 10); c.lineTo(26, 26); c.lineTo(36, 30); c.lineTo(28, 54); c.stroke();
  c.strokeStyle = 'rgba(120,170,255,0.6)'; c.lineWidth = 6;
  c.beginPath(); c.moveTo(32, 10); c.lineTo(26, 26); c.lineTo(36, 30); c.lineTo(28, 54); c.stroke();
}
function sporecloud(c) {
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * 6.28, r = Math.random() * 16;
    circ(c, 32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 2 + Math.random() * 3, `rgba(${180 + Math.random() * 60},255,${120 + Math.random() * 40},0.7)`);
  }
}
function emberbolt(c) {
  const g = c.createRadialGradient(32, 32, 1, 32, 32, 10);
  g.addColorStop(0, 'rgba(255,240,180,1)'); g.addColorStop(1, 'rgba(255,80,0,0)');
  c.fillStyle = g; c.beginPath(); c.arc(32, 32, 10, 0, Math.PI * 2); c.fill();
}
function explosion(c) {
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * 6.28;
    c.strokeStyle = `rgba(255,${120 + Math.random() * 120},40,0.85)`; c.lineWidth = 3;
    c.beginPath(); c.moveTo(32, 32); c.lineTo(32 + Math.cos(a) * (18 + Math.random() * 12), 32 + Math.sin(a) * (18 + Math.random() * 12)); c.stroke();
  }
  fireball(c);
}
function force(c) {
  c.strokeStyle = 'rgba(200,180,255,0.9)'; c.lineWidth = 3;
  for (let r = 6; r < 22; r += 6) { c.beginPath(); c.arc(32, 32, r, 0, Math.PI * 2); c.stroke(); }
}
function sparkle(c) {
  for (let i = 0; i < 14; i++) {
    const x = 10 + Math.random() * 44, y = 6 + Math.random() * 52;
    c.fillStyle = 'rgba(200,240,255,0.9)'; c.fillRect(x, y - 2, 1, 5); c.fillRect(x - 2, y, 5, 1);
  }
}
function fog(c) {
  for (let i = 0; i < 25; i++) circ(c, 8 + Math.random() * 48, 10 + Math.random() * 44, 4 + Math.random() * 8, 'rgba(90,60,120,0.35)');
}

// ---------- nábytek pro 2D pohled (pohled zepředu, poměr stran = skutečné rozměry) ----------
function propTable(c) {               // 0,84 × 0,45
  c.fillStyle = '#3e2a18'; c.fillRect(12, 8, 4, 22); c.fillRect(48, 8, 4, 22);   // zadní nohy
  c.fillStyle = '#7a5434'; c.fillRect(0, 0, 64, 4);                              // deska
  c.fillStyle = '#9a6e46'; c.fillRect(0, 0, 64, 1);
  c.fillStyle = '#5a3c24'; c.fillRect(1, 4, 62, 4);                              // lub
  c.fillStyle = '#634229'; c.fillRect(3, 8, 5, 26); c.fillRect(56, 8, 5, 26);    // přední nohy
}
function propChest(open) {
  return (c, w, h) => {
    const b = h - 27;                                       // horní hrana korpusu
    if (open) {
      c.fillStyle = '#3e2a18'; c.fillRect(3, 2, 58, b - 2);  // vnitřek zvednutého víka
      c.fillStyle = '#55555c'; c.fillRect(10, 2, 3, b - 2); c.fillRect(51, 2, 3, b - 2);
      c.fillStyle = '#140d07'; c.fillRect(3, b - 3, 58, 5);  // tmavý vnitřek truhly
    } else {
      c.fillStyle = '#6e4a2c'; c.fillRect(2, b - 6, 60, 7);  // víko
      c.fillStyle = '#8a603a'; c.fillRect(3, b - 7, 58, 2);
    }
    c.fillStyle = '#5e3e24'; c.fillRect(0, b, 64, 27);       // korpus
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, b + 9, 64, 1); c.fillRect(0, b + 18, 64, 1);
    c.fillStyle = '#55555c'; c.fillRect(9, b - (open ? 0 : 6), 4, 27 + (open ? 0 : 6)); c.fillRect(51, b - (open ? 0 : 6), 4, 27 + (open ? 0 : 6));
    c.fillStyle = '#b08a40'; c.fillRect(28, b + 1, 8, 8);    // zámek
    c.fillStyle = '#2a1d12'; c.fillRect(31, b + 4, 2, 3);
  };
}
function propAltar(c) {               // 0,9 × 0,58
  c.fillStyle = '#5d5664'; c.fillRect(5, 6, 54, 35);
  c.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 16; y < 41; y += 10) c.fillRect(5, y, 54, 1);
  c.fillRect(22, 6, 1, 10); c.fillRect(42, 16, 1, 10); c.fillRect(28, 26, 1, 10);
  c.fillStyle = '#8b829a'; c.fillRect(0, 0, 64, 6);
  c.fillStyle = '#a69dba'; c.fillRect(0, 0, 64, 1);
  c.strokeStyle = '#c8b8ff'; c.lineWidth = 1;
  c.beginPath(); c.arc(32, 24, 6, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(32, 16); c.lineTo(32, 32); c.stroke();
}
// výška spritu ve světě (šířka plyne z poměru stran)
export const PROP_SPR = {
  table: { spr: 'prop_table', h: 0.45 },
  chest: { spr: 'prop_chest', h: 0.36 },
  chest_open: { spr: 'prop_chest_open', h: 0.76 },
  altar: { spr: 'prop_altar', h: 0.58 },
};

export function initSprites() {
  SPR.prop_table = makeTex(64, 34, propTable);
  SPR.prop_chest = makeTex(64, 33, propChest(false));
  SPR.prop_chest_open = makeTex(64, 70, propChest(true));
  SPR.prop_altar = makeTex(64, 41, propAltar);
  const mons = { slug, rat, warden, spore, wisp, golem };
  for (const [k, f] of Object.entries(mons)) {
    SPR[k] = makeTex(64, 64, f(false));
    SPR[k + '_atk'] = makeTex(64, 64, f(true));
  }
  SPR.fireball = makeTex(64, 64, fireball);
  SPR.bolt = makeTex(64, 64, bolt);
  SPR.sporecloud = makeTex(64, 64, sporecloud);
  SPR.ember = makeTex(64, 64, emberbolt);
  SPR.explosion = makeTex(64, 64, explosion);
  SPR.force = makeTex(64, 64, force);
  SPR.sparkle = makeTex(64, 64, sparkle);
  SPR.fog = makeTex(64, 64, fog);
}
