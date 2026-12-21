// Družina: postavy, statistiky, dovednosti, regenerace
import { G, msg } from './state.js';
import { ITEMS, makeItem, itemName } from './items.js';
import { clamp, rand } from './util.js';
import { sfx } from './audio.js';

export const SKILLS = { boj: 'Boj', strelba: 'Střelba', magie: 'Magie', vira: 'Víra' };
export const SLOT_NAMES = { handR: 'Pravá ruka', handL: 'Levá ruka', head: 'Hlava', neck: 'Krk', body: 'Tělo', legs: 'Nohy', feet: 'Chodidla' };
export const PACK_SIZE = 12;
export const QUICK_SIZE = 3;

const XP_TABLE = [0, 60, 180, 420, 900, 1860, 3780, 7600, 15000];
export function levelFromXp(xp) { let l = 1; while (l < XP_TABLE.length && xp >= XP_TABLE[l]) l++; return l; }
export function xpForLevel(l) { return XP_TABLE[Math.max(0, l - 1)]; }

function member(o) {
  const m = {
    name: o.name, cls: o.cls, face: o.face,
    str: o.str, dex: o.dex, wis: o.wis, vit: o.vit,
    maxHp: o.hp, hp: o.hp, maxSt: o.st, st: o.st, maxMana: o.mana, mana: o.mana,
    food: 90, water: 90,
    skills: {}, slots: { handR: null, handL: null, head: null, neck: null, body: null, legs: null, feet: null },
    pack: new Array(PACK_SIZE).fill(null),
    quick: new Array(QUICK_SIZE).fill(null),   // rychlé sloty v postranním panelu
    cd: 0, cdMax: 1, dead: false, flash: 0, lastDmg: 0, guard: 0, guardT: 0,
  };
  for (const s of Object.keys(SKILLS)) m.skills[s] = xpForLevel(o.skills[s] || 0);
  for (const [slot, t] of Object.entries(o.equip || {})) m.slots[slot] = typeof t === 'string' ? makeItem(t) : makeItem(t.t, t);
  (o.pack || []).forEach((t, i) => { m.pack[i] = typeof t === 'string' ? makeItem(t) : makeItem(t.t, t); });
  return m;
}

// Prototyp ve Phaseru: jediný univerzální hrdina bez povolání, dovednosti rostou používáním.
// Zatím má stejnou strukturu jako družina (members s jedním členem), aby fungovala stávající logika.
export function createHero(x, y, dir) {
  return {
    x, y, dir, moveCd: 0,
    members: [
      member({ name: 'Poutník', cls: 'Poutník', str: 13, dex: 13, wis: 13, vit: 13, hp: 55, st: 60, mana: 14,
        skills: { boj: 1, strelba: 1, magie: 1, vira: 1 },
        face: { skin: '#c8946a', hair: '#4a3020', beard: true, eyes: '#5a7a8a' } }),
    ],
  };
}

export function alive() { return G.party.members.filter((m) => !m.dead); }
export function skillLevel(m, s) { return levelFromXp(m.skills[s]); }

export function armorOf(m) {
  let a = 0;
  for (const it of Object.values(m.slots)) if (it && ITEMS[it.t].armor) a += ITEMS[it.t].armor;
  return a + (G.shieldT > 0 ? G.shield : 0);
}
export function manaBonus(m) {
  let b = 0;
  for (const it of Object.values(m.slots)) if (it && ITEMS[it.t].manaBonus) b += ITEMS[it.t].manaBonus;
  return b;
}
export function maxMana(m) { return m.maxMana + manaBonus(m); }

export function load(m) {
  let w = 0;
  for (const it of Object.values(m.slots)) if (it) w += ITEMS[it.t].weight * (it.count || 1);
  for (const it of m.pack) if (it) w += ITEMS[it.t].weight * (it.count || 1);
  for (const it of m.quick || []) if (it) w += ITEMS[it.t].weight * (it.count || 1);
  return w;
}
export function maxLoad(m) { return m.str * 2.2 + 8; }

export function gainXp(m, skill, amount) {
  if (m.dead || amount <= 0) return;
  const before = skillLevel(m, skill);
  m.skills[skill] += Math.round(amount);
  const after = skillLevel(m, skill);
  if (after > before) {
    if (skill === 'boj') { m.str += 1; m.maxHp += 5; m.maxSt += 4; }
    if (skill === 'strelba') { m.dex += 1; m.maxHp += 3; m.maxSt += 4; }
    if (skill === 'magie') { m.wis += 1; m.maxMana += 5; }
    if (skill === 'vira') { m.wis += 1; m.maxMana += 4; m.maxHp += 2; }
    m.vit += 1;
    msg(`${m.name} postoupil v dovednosti ${SKILLS[skill]} na úroveň ${after}!`, 'good');
    sfx('levelup');
  }
  G.dirty = true;
}

export function damageMember(m, dmg, kind = 'hit') {
  if (m.dead) return;
  if (G.god) dmg = 0; // ladicí nesmrtelnost (klávesa G s ?debug)
  m.hp -= dmg; m.flash = 4; m.lastDmg = dmg;
  G.dirty = true;
  if (m.hp <= 0) killMember(m);
  else sfx(kind === 'fire' ? 'burn' : 'hurt');
}

export function killMember(m) {
  m.hp = 0; m.dead = true; m.cd = 0;
  msg(`${m.name} padl!`, 'bad');
  sfx('death');
  if (!alive().length) {
    G.over = true;
    msg('Zahynuli jste v hlubinách…', 'bad');
  }
}

export function reviveMember(m, frac = 0.35) {
  m.dead = false;
  m.hp = Math.max(1, Math.round(m.maxHp * frac));
  m.st = Math.round(m.maxSt * 0.5);
  G.dirty = true;
}

// Vyber cíl útoku podle směru, odkud útok přichází
export function pickTarget(fromDir) {
  const p = G.party;
  const rel = (fromDir - p.dir + 4) & 3;
  const groups = [[0, 1], [1, 3], [2, 3], [0, 2]];
  let cand = groups[rel].map((i) => p.members[i]).filter((m) => m && !m.dead);
  if (!cand.length) cand = alive();
  return cand[rand(0, cand.length - 1)];
}

// regenerace a hlad – volá se jednou za sekundu (6 ticků)
export function partySecond() {
  const p = G.party;
  const rest = G.resting ? 3 : 1;
  for (const m of p.members) {
    if (m.dead) continue;
    m.food = clamp(m.food - 0.06 * (G.resting ? 1.5 : 1), 0, 100);
    m.water = clamp(m.water - 0.085 * (G.resting ? 1.5 : 1), 0, 100);
    const fed = m.food > 0 && m.water > 0;
    if (fed) {
      m.hp = Math.min(m.maxHp, m.hp + (m.vit / 60) * rest);
      m.st = Math.min(m.maxSt, m.st + (0.8 + m.vit / 40) * rest);
    } else {
      m.st = Math.max(0, m.st - 0.5);
      if (G.tick % 18 === 0) {
        damageMember(m, 1);
        if (G.tick % 72 === 0) msg(`${m.name} ${m.food <= 0 ? 'hladoví' : 'žízní'}!`, 'bad');
      }
    }
    let regen = (m.wis / 45) * rest;
    for (const it of Object.values(m.slots)) if (it && ITEMS[it.t].manaRegen) regen += ITEMS[it.t].manaRegen / 10;
    m.mana = Math.min(maxMana(m), m.mana + regen);
    // přetížení
    if (load(m) > maxLoad(m)) m.st = Math.max(0, m.st - 0.6);
  }
  G.dirty = true;
}

export function useConsumable(m, it) {
  const d = ITEMS[it.t];
  if (m.dead) return false;
  if (d.kind === 'food') {
    m.food = Math.min(100, m.food + d.food);
    if (d.heal) m.hp = Math.min(m.maxHp, m.hp + d.heal);
    msg(`${m.name} snědl: ${d.name.toLowerCase()}.`);
    sfx('eat');
    return 'consume';
  }
  if (d.kind === 'drink') {
    if (!it.charges) { msg('Měch je prázdný.'); return false; }
    it.charges--; m.water = Math.min(100, m.water + d.water);
    msg(`${m.name} se napil.`);
    sfx('drink');
    return 'keep';
  }
  if (d.kind === 'potion') {
    const pw = it.power || d.power;
    if (d.effect === 'heal') m.hp = Math.min(m.maxHp, m.hp + pw);
    if (d.effect === 'mana') m.mana = Math.min(maxMana(m), m.mana + pw);
    if (d.effect === 'stamina') m.st = Math.min(m.maxSt, m.st + pw);
    m.water = Math.min(100, m.water + 5);
    msg(`${m.name} vypil ${itemName(it).toLowerCase()}.`, 'good');
    sfx('drink');
    return 'flask';
  }
  return false;
}
