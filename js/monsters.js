// Nepřátelé: definice a umělá inteligence (běží na herním ticku)
import { G, L, msg } from './state.js';
import { DX, DY, nextId, rand, chance, key } from './util.js';
import { isPassable, monsterAt, charAt, pitOpen } from './map.js';
import { monsterMelee, fireProjectile } from './combat.js';
import { sfx } from './audio.js';

// speed = ticků (~166 ms) na jeden krok při pronásledování (bez cíle chodí dvakrát pomaleji)
// notice = na kolik polí si nepřítel všimne hrdiny, kterého vidí (pak ho sleduje až na sight)
// sleep = šance, že na začátku spí (v datech patra lze přebít "asleep": true/false)
export const MONSTERS = {
  rat:    { name: 'Tunelová krysa', hp: 12, atk: [1, 4], acc: 55, def: 10, armor: 0, speed: 10, atkCd: 6, xp: 10, size: 0.55, sight: 5, notice: 3, sleep: 0.3 },
  slug:   { name: 'Jeskynní slimák', hp: 24, atk: [2, 7], acc: 50, def: 0, armor: 1, speed: 18, atkCd: 9, xp: 16, size: 0.75, sight: 4, notice: 2, sleep: 0.6 },
  spore:  { name: 'Sporová hlíza', hp: 30, atk: [2, 5], acc: 50, def: 0, armor: 1, speed: 24, atkCd: 11, xp: 24, size: 0.8, sight: 5, notice: 3, sleep: 1,
            ranged: { proj: 'spore', dmg: [3, 7], cd: 16, range: 4 } },
  warden: { name: 'Kostěný strážce', hp: 42, atk: [4, 10], acc: 65, def: 18, armor: 3, speed: 12, atkCd: 8, xp: 40, size: 0.95, sight: 6, notice: 4, sleep: 0.5 },
  wisp:   { name: 'Žhavá bludička', hp: 18, atk: [2, 5], acc: 60, def: 25, armor: 0, speed: 6, atkCd: 8, xp: 30, size: 0.5, z: 0.35, sight: 6, notice: 5,
            ranged: { proj: 'ember', dmg: [3, 8], cd: 11, range: 5 }, flee: 0.35, fireImmune: true },
  golem:  { name: 'Žulový obr', hp: 140, atk: [8, 18], acc: 70, def: 5, armor: 6, speed: 15, atkCd: 10, xp: 160, size: 1.15, sight: 6, notice: 3, sleep: 1, fearless: true },
};

export function createMonster(t, x, y, opts = {}) {
  const d = MONSTERS[t];
  return {
    id: nextId(), t, x, y,
    hp: opts.hp || d.hp, maxHp: opts.hp || d.hp,
    cd: 0, mcd: rand(0, d.speed), rcd: rand(4, 10),
    hunting: false, lastX: x, lastY: y,
    asleep: opts.asleep ?? chance(d.sleep || 0),
    hurt: 0, atkAnim: 0, fear: 0, stun: 0,
    drops: opts.drops || [],
    guard: !!opts.guard,  // strážce se nevzdaluje od místa
    homeX: x, homeY: y,
  };
}

function canMonsterEnter(lv, x, y) {
  if (!isPassable(lv, x, y)) return false;
  const c = charAt(lv, x, y);
  if (c === 'T' || c === '<' || c === '>') return false;
  if (c === 'O' && pitOpen(lv, x, y)) return false;
  if (monsterAt(lv, x, y)) return false;
  const p = G.party;
  if (p.x === x && p.y === y) return false;
  return true;
}

// přímá viditelnost po řádku/sloupci nebo na krátkou vzdálenost
function canSee(lv, m, px, py, range) {
  const dist = Math.abs(m.x - px) + Math.abs(m.y - py);
  if (dist > range) return false;
  if (dist <= 1) return true;
  // jednoduchý Bresenham přes průchozí buňky
  let x0 = m.x, y0 = m.y;
  const dx = Math.abs(px - x0), dy = -Math.abs(py - y0);
  const sx = x0 < px ? 1 : -1, sy = y0 < py ? 1 : -1;
  let err = dx + dy;
  while (true) {
    if (x0 === px && y0 === py) return true;
    if (!(x0 === m.x && y0 === m.y) && !isPassable(lv, x0, y0)) return false;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

// BFS – první krok směrem k cíli
function stepToward(lv, m, tx, ty, maxDepth = 14) {
  const start = key(m.x, m.y);
  const prev = new Map([[start, null]]);
  const q = [[m.x, m.y, 0]];
  while (q.length) {
    const [x, y, dd] = q.shift();
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d];
      const k = key(nx, ny);
      if (prev.has(k)) continue;
      if (nx === tx && ny === ty) {
        // rekonstrukce prvního kroku
        let cur = key(x, y), first = { x: nx, y: ny };
        if (cur === start) return first;
        let ck = cur;
        while (prev.get(ck) !== start) ck = prev.get(ck);
        const [fx, fy] = ck.split(',').map(Number);
        return { x: fx, y: fy };
      }
      if (dd >= maxDepth || !canMonsterEnter(lv, nx, ny)) continue;
      prev.set(k, key(x, y));
      q.push([nx, ny, dd + 1]);
    }
  }
  return null;
}

function stepAway(lv, m, px, py) {
  let best = null, bestD = Math.abs(m.x - px) + Math.abs(m.y - py);
  for (let d = 0; d < 4; d++) {
    const nx = m.x + DX[d], ny = m.y + DY[d];
    if (!canMonsterEnter(lv, nx, ny)) continue;
    const nd = Math.abs(nx - px) + Math.abs(ny - py);
    if (nd > bestD) { bestD = nd; best = { x: nx, y: ny }; }
  }
  return best;
}

function moveMonster(lv, m, x, y, onMove) {
  m.x = x; m.y = y;
  onMove(lv, m);
}

// Jeden tick AI pro všechny nepřátele aktuálního patra
export function updateMonsters(onMove) {
  const lv = L();
  const p = G.party;
  for (const m of lv.monsters) {
    if (m.hp <= 0) continue;
    const d = MONSTERS[m.t];
    if (m.hurt > 0) m.hurt--;
    if (m.atkAnim > 0) m.atkAnim--;
    if (m.cd > 0) m.cd--;
    if (m.mcd > 0) m.mcd--;
    if (m.rcd > 0) m.rcd--;
    if (m.fear > 0) m.fear--;
    if (m.stun > 0) { m.stun--; continue; }

    const dist = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
    if (m.asleep) {
      // spící nepřítel se probudí, když hrdina postává hned vedle (nebo hlukem, viz makeNoise)
      if (dist <= 1 && chance(0.2)) wakeMonster(m);
      continue;
    }
    const sees = canSee(lv, m, p.x, p.y, d.sight);
    // dokud hrdinu nesleduje, všimne si ho jen zblízka
    if ((sees && dist <= (m.hunting ? d.sight : d.notice ?? 3)) || dist <= 1) {
      if (!m.hunting) {
        sfx('growl', m.t);
        m.cd = Math.max(m.cd, 3); m.mcd = Math.max(m.mcd, 3); // chvilka na reakci
      }
      m.hunting = true; m.lastX = p.x; m.lastY = p.y;
    }

    const fleeing = m.fear > 0 || (d.flee && m.hp < m.maxHp * d.flee);
    // útok zblízka
    if (!fleeing && dist === 1 && m.cd === 0) {
      m.cd = d.atkCd; m.atkAnim = 3;
      monsterMelee(m);
      continue;
    }
    // útok na dálku – musí být v řadě se skupinou a s volnou cestou
    if (!fleeing && d.ranged && m.rcd === 0 && sees && dist > 1 && dist <= d.ranged.range && (m.x === p.x || m.y === p.y)) {
      const dir = m.x === p.x ? (p.y < m.y ? 0 : 2) : (p.x > m.x ? 1 : 3);
      m.rcd = d.ranged.cd; m.atkAnim = 3; m.mcd = Math.max(m.mcd, 3);
      fireProjectile({ kind: d.ranged.proj, x: m.x, y: m.y, dir, owner: 'monster', dmg: d.ranged.dmg, src: m });
      continue;
    }
    if (m.mcd > 0) continue;
    m.mcd = m.hunting || fleeing ? d.speed : d.speed * 2;

    let step = null;
    if (fleeing && dist < 6) step = stepAway(lv, m, p.x, p.y);
    else if (m.hunting && !(dist === 1)) {
      step = stepToward(lv, m, m.lastX, m.lastY);
      if (m.guard && step && Math.abs(step.x - m.homeX) + Math.abs(step.y - m.homeY) > 4) step = null;
      if (!step && m.x === m.lastX && m.y === m.lastY) m.hunting = false;
    } else if (!m.hunting && chance(0.2) && !m.guard) {
      const dd = rand(0, 3);
      const nx = m.x + DX[dd], ny = m.y + DY[dd];
      if (canMonsterEnter(lv, nx, ny) && Math.abs(nx - m.homeX) + Math.abs(ny - m.homeY) <= 4) step = { x: nx, y: ny };
    }
    if (step && canMonsterEnter(lv, step.x, step.y)) moveMonster(lv, m, step.x, step.y, onMove);
  }
}

export function wakeMonster(m) {
  if (!m.asleep) return;
  m.asleep = false;
  m.cd = Math.max(m.cd, 4); m.mcd = Math.max(m.mcd, 4); // probouzí se pomalu
  const p = G.party;
  if (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) <= 4) msg(MONSTERS[m.t].name + ' se probouzí.');
}

// hluk na (x,y): spící nepřátelé do vzdálenosti r se s šancí p (klesající se vzdáleností) probudí;
// tichý hluk (kroky) slyší jen ti, kdo na místo vidí
export function makeNoise(x, y, r, p, quiet = false) {
  const lv = L();
  for (const m of lv.monsters) {
    if (!m.asleep || m.hp <= 0) continue;
    const dist = Math.abs(m.x - x) + Math.abs(m.y - y);
    if (dist > r) continue;
    if (quiet && !canSee(lv, m, x, y, r)) continue;
    if (chance(p * (r + 1 - dist) / r)) wakeMonster(m);
  }
}

export function monsterName(m) { return MONSTERS[m.t].name; }
export function monsterDef(m) { return MONSTERS[m.t]; }
export function scareMonsters(power) {
  const p = G.party; let n = 0;
  for (const m of L().monsters) {
    if (m.hp <= 0 || MONSTERS[m.t].fearless) continue;
    if (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) <= 2 + power) { m.fear = 30 * power; n++; }
  }
  if (n) msg(n === 1 ? 'Nepřítel se dal na útěk!' : 'Nepřátelé se dali na útěk!', 'good');
  else msg('Závoj strachu se rozplynul naprázdno.');
}
