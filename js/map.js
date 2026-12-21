// Mapa patra: načtení, dotazy na buňky
import { DX, DY, key, key3, opposite } from './util.js';
import { makeItem } from './items.js';
import { createMonster } from './monsters.js';

// Znaky mapy: # zeď, . podlaha, D dveře, O jáma, P tlaková deska,
// < schody nahoru, > schody dolů, T teleport, S tajná zeď (otevírá se akcí),
// F falešná zeď (průchozí iluze), L podesta za schody (pro hru zeď, ve 3D místnost
// nad schody nahoru nebo pod schody dolů)
export async function fetchLevel(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error('Nelze načíst ' + url);
  return r.json();
}

export function buildLevel(src, index) {
  const L = {
    index,
    name: src.name,
    wallTex: src.wallTex || 'wall',
    floorTex: src.floorTex || 'floor',
    ceilTex: src.ceilTex || 'ceiling',
    ambient: src.ambient ?? 0.08,
    pitsTo: src.pitsTo,
    lighting: src.lighting || {},   // osvětlení 3D pohledu (ambient, mlha, barva pozadí)
    h: src.map.length,
    w: Math.max(...src.map.map((r) => r.length)),
    grid: src.map.map((r) => r.split('')),
    mossy: src.mossy || [],
    doors: {}, decor: {}, plates: {}, pits: {}, teleports: {}, stairs: {}, secrets: {},
    zones: {}, floor: {}, props: {}, monsters: [], ids: {}, explored: {},
  };
  for (const row of L.grid) while (row.length < L.w) row.push('#');

  for (const d of src.doors || []) {
    const door = { id: d.id, x: d.x, y: d.y, type: d.type || 'wood', open: d.open ? 1 : 0, target: d.open ? 1 : 0, button: !!d.button };
    // rovina dveří: pokud jsou zdi na východě a západě, dveře blokují pohyb sever-jih
    door.ns = isWallChar(L, d.x - 1, d.y) && isWallChar(L, d.x + 1, d.y);
    L.doors[key(d.x, d.y)] = door;
    if (d.id) L.ids[d.id] = { kind: 'door', k: key(d.x, d.y) };
  }
  for (const d of src.decor || []) {
    // dekorace je zadána z pohledu hráče stojícího na (x,y) a hledícího směrem dir
    const wx = d.x + DX[d.dir], wy = d.y + DY[d.dir], face = opposite(d.dir);
    const dec = Object.assign({}, d, { wx, wy, face, state: !!d.state });
    dec.items = (d.items || []).map((t) => makeItem(t));
    L.decor[key3(wx, wy, face)] = dec;
    if (d.id) L.ids[d.id] = { kind: 'decor', k: key3(wx, wy, face) };
  }
  for (const p of src.plates || []) {
    L.plates[key(p.x, p.y)] = Object.assign({ pressed: false, fired: false, by: 'any' }, p);
    if (p.id) L.ids[p.id] = { kind: 'plate', k: key(p.x, p.y) };
  }
  for (const p of src.pits || []) {
    L.pits[key(p.x, p.y)] = { id: p.id, open: p.open !== false };
    if (p.id) L.ids[p.id] = { kind: 'pit', k: key(p.x, p.y) };
  }
  for (const t of src.teleports || []) {
    L.teleports[key(t.x, t.y)] = { id: t.id, to: t.to, active: t.active !== false, sound: t.sound !== false };
    if (t.id) L.ids[t.id] = { kind: 'tele', k: key(t.x, t.y) };
  }
  // dir = směr, kterým se do schodů vchází (nepovinné, jinak se vstup určí podle volného sousedního pole)
  for (const s of src.stairs || []) L.stairs[key(s.x, s.y)] = { to: s.to, dir: s.dir };
  for (const s of src.secrets || []) {
    L.secrets[key(s.x, s.y)] = { id: s.id, x: s.x, y: s.y };
    if (s.id) L.ids[s.id] = { kind: 'secret', k: key(s.x, s.y) };
  }
  for (const p of src.props || []) {
    // kus nábytku uprostřed buňky (stůl, truhla, oltář); dir = kam míří jeho přední strana
    const prop = Object.assign({ dir: 2, open: false, fired: false }, p);
    delete prop.items;
    L.props[key(p.x, p.y)] = prop;
    for (const t of p.items || []) addFloorItem(L, p.x, p.y, typeof t === 'string' ? makeItem(t) : makeItem(t.t, t.extra || {}));
    if (p.id) L.ids[p.id] = { kind: 'prop', k: key(p.x, p.y) };
  }
  for (const z of src.zones || []) L.zones[key(z.x, z.y)] = Object.assign({ fired: false }, z);
  for (const it of src.items || []) addFloorItem(L, it.x, it.y, makeItem(it.t, it.extra || {}));
  for (const m of src.monsters || []) L.monsters.push(createMonster(m.t, m.x, m.y, m));
  return L;
}

function isWallChar(L, x, y) {
  const c = charAt(L, x, y);
  return c === '#' || c === ' ' || c === 'L' || c === 'S' || c === 'F';
}

export function charAt(L, x, y) {
  if (x < 0 || y < 0 || x >= L.w || y >= L.h) return '#';
  return L.grid[y][x];
}

// Neprůhledná zeď pro vykreslení
export function isOpaqueWall(L, x, y) {
  const c = charAt(L, x, y);
  return c === '#' || c === ' ' || c === 'L' || c === 'S' || c === 'F';
}

// Lze do buňky vstoupit (bez ohledu na nepřátele)?
export function isPassable(L, x, y) {
  const c = charAt(L, x, y);
  if (c === '#' || c === ' ' || c === 'L' || c === 'S') return false;
  if (c === 'D') { const d = L.doors[key(x, y)]; return !d || d.open >= 1; }
  if (L.props?.[key(x, y)]) return false; // přes nábytek se nechodí
  return true;
}

export function propAt(L, x, y) { return L.props?.[key(x, y)]; }

export function monsterAt(L, x, y) {
  for (const m of L.monsters) if (m.x === x && m.y === y && m.hp > 0) return m;
  return null;
}

export function floorItems(L, x, y) { return L.floor[key(x, y)] || []; }
export const FLOOR_SPOTS = 9; // počet míst pro předměty v jednom políčku (viz SPOTS v actors.js)
export function addFloorItem(L, x, y, it) {
  const k = key(x, y);
  const arr = L.floor[k] || (L.floor[k] = []);
  // první volné místo; ostatní předměty zůstanou, kde leží
  const used = new Set(arr.map((o) => o.spot));
  let s = 0;
  while (used.has(s) && s < FLOOR_SPOTS) s++;
  it.spot = s < FLOOR_SPOTS ? s : arr.length % FLOOR_SPOTS;
  arr.push(it);
}
export function takeFloorItem(L, x, y) {
  const arr = L.floor[key(x, y)];
  if (!arr || !arr.length) return null;
  const it = arr.pop();
  if (!arr.length) delete L.floor[key(x, y)];
  return it;
}

export function doorAt(L, x, y) { return L.doors[key(x, y)]; }
export function decorAt(L, wx, wy, face) { return L.decor[key3(wx, wy, face)]; }
export function pitOpen(L, x, y) { return charAt(L, x, y) === 'O' && (L.pits[key(x, y)]?.open ?? true); }
