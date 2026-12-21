// Boj: akce postav, útoky nepřátel, projektily
import { G, L, msg } from './state.js';
import { DX, DY, rand, chance, clamp, opposite } from './util.js';
import { ITEMS, makeItem, itemName } from './items.js';
import { MONSTERS, monsterName, makeNoise } from './monsters.js';
import { monsterAt, isPassable, addFloorItem, charAt, doorAt } from './map.js';
import { alive, armorOf, damageMember, gainXp, pickTarget, skillLevel } from './party.js';
import { itemLanded, setDoor } from './mechanisms.js';
import { sfx } from './audio.js';

export const ACTIONS = {
  punch:  { name: 'Úder pěstí', cd: 5, st: 1, mult: 1, base: [1, 3], skill: 'boj' },
  kick:   { name: 'Kop', cd: 7, st: 2, mult: 1, base: [1, 5], skill: 'boj', acc: -10 },
  stab:   { name: 'Bodnout', cd: 5, st: 2, mult: 0.9, acc: 12, skill: 'boj' },
  slash:  { name: 'Seknout', cd: 7, st: 3, mult: 1.2, skill: 'boj' },
  chop:   { name: 'Rozetnout', cd: 10, st: 5, mult: 1.6, acc: -10, skill: 'boj' },
  strike: { name: 'Udeřit', cd: 7, st: 3, mult: 1.1, skill: 'boj' },
  bash:   { name: 'Srazit', cd: 8, st: 3, mult: 0.8, stun: 6, skill: 'boj' },
  swing:  { name: 'Švihnout', cd: 6, st: 2, mult: 1, fire: [1, 4], skill: 'boj' },
  parry:  { name: 'Krýt se', cd: 6, st: 1, guard: 20, skill: 'boj' },
  block:  { name: 'Blokovat', cd: 6, st: 1, guard: 30, skill: 'boj' },
  throw:  { name: 'Hodit', cd: 6, st: 2, skill: 'strelba' },
  shoot:  { name: 'Vystřelit', cd: 6, st: 2, skill: 'strelba' },
  zap:    { name: 'Ohnivá koule', cd: 12, st: 2, skill: 'magie' },
};

export function actionsFor(m) {
  const it = m.slots.handR;
  if (it && ITEMS[it.t].actions) return ITEMS[it.t].actions;
  return ['punch', 'kick'];
}

function rollRange([a, b]) { return rand(a, b); }

// ---------- útok postavy ----------
export function performAction(idx, actKey) {
  const p = G.party;
  const m = p.members[idx];
  if (!m || m.dead || m.cd > 0 || G.over) return;
  const a = ACTIONS[actKey];
  G.resting = false;
  const tired = m.st < a.st;
  m.st = Math.max(0, m.st - a.st);
  m.cd = m.cdMax = Math.round(a.cd * (tired ? 1.8 : 1) * (1 - Math.min(0.3, (m.dex - 10) / 60)));
  G.dirty = true;

  if (a.guard) {
    m.guard = a.guard; m.guardT = 12;
    msg(`${m.name} se kryje.`);
    gainXp(m, 'boj', 1);
    return;
  }
  if (actKey === 'throw') {
    const it = m.slots.handR;
    if (!it) return;
    const thrown = splitOne(m, 'handR');
    throwItem(m, thrown);
    return;
  }
  if (actKey === 'shoot') {
    const ammo = m.slots.handL;
    if (!ammo || ammo.t !== 'arrow') { msg(`${m.name} nemá v levé ruce šípy.`); m.cd = 2; return; }
    const arrow = splitOne(m, 'handL');
    const lvl = skillLevel(m, 'strelba');
    sfx('bow');
    fireProjectile({ kind: 'item', item: arrow, x: p.x, y: p.y, dir: p.dir, owner: 'party', speed: 1.0,
      dmg: [ITEMS.arrow.shotDmg[0] + lvl, ITEMS.arrow.shotDmg[1] + lvl * 2 + Math.floor((m.dex - 10) / 2)], member: m, skill: 'strelba', acc: 60 + lvl * 6 + m.dex });
    return;
  }

  if (actKey === 'zap') {
    // ohnivá hůlka: každá rána stojí jeden náboj, síla roste s dovedností Magie
    const wand = m.slots.handR;
    if (!wand || !(wand.charges > 0)) { msg('Hůlka jen zajiskřila – je vybitá.'); sfx('fizzle'); m.cd = 3; return; }
    wand.charges--;
    const lvl = skillLevel(m, 'magie');
    sfx('fireball');
    fireProjectile({ kind: 'fireball', x: p.x, y: p.y, dir: p.dir, owner: 'party', dmg: [6 + lvl * 2, 14 + lvl * 3], member: m, skill: 'magie' });
    gainXp(m, 'magie', 2);
    if (!wand.charges) msg('Ohnivá hůlka pohasla. Je vybitá.', 'bad');
    return;
  }

  const tx = p.x + DX[p.dir], ty = p.y + DY[p.dir];
  const mon = monsterAt(L(), tx, ty);
  sfx('swing');
  if (!mon) {
    const door = doorAt(L(), tx, ty);
    if (door && door.open < 1 && door.type === 'wood' && (actKey === 'chop' || actKey === 'bash')) {
      if (chance(0.15 + m.str / 120)) { setDoor(door, 1); msg('Dveře povolily pod údery!', 'good'); }
      else msg('Dveře se otřásly.');
      sfx('thud');
    }
    return;
  }
  const md = MONSTERS[mon.t];
  const lvl = skillLevel(m, a.skill);
  const hitChance = clamp(55 + (a.acc || 0) + lvl * 6 + (m.dex - 10) * 2 - md.def, 8, 96);
  if (!chance(hitChance / 100)) { msg(`${m.name} minul.`); gainXp(m, a.skill, 1); return; }
  const wpn = m.slots.handR;
  const base = a.base || (wpn ? ITEMS[wpn.t].dmg : [1, 3]);
  let dmg = Math.round(rollRange(base) * a.mult + (m.str - 10) / 2 + lvl);
  if (tired) dmg = Math.round(dmg * 0.5);
  if (a.fire && !(wpn && wpn.t === 'torch' && wpn.fuel <= 0) && !md.fireImmune) dmg += rollRange(a.fire);
  dmg = Math.max(1, dmg - rand(0, md.armor));
  if (a.stun) mon.stun = a.stun;
  sfx('hit');
  damageMonster(mon, dmg, m, a.skill);
}

function splitOne(m, slot) {
  const it = m.slots[slot];
  if (it.count && it.count > 1) { it.count--; G.dirty = true; return makeItem(it.t); }
  m.slots[slot] = null; G.dirty = true;
  return it;
}

export function throwItem(m, it) {
  const p = G.party;
  const d = ITEMS[it.t];
  const lvl = skillLevel(m, 'strelba');
  const td = d.throwDmg || [1, 2];
  sfx('throw');
  fireProjectile({ kind: 'item', item: it, x: p.x, y: p.y, dir: p.dir, owner: 'party', speed: 0.8,
    dmg: [td[0] + Math.floor(lvl / 2), td[1] + lvl + Math.floor((m.str - 10) / 3)], member: m, skill: 'strelba',
    acc: 50 + lvl * 6 + m.dex, range: 3 + Math.floor(m.str / 5) });
}

export function damageMonster(mon, dmg, member, skill) {
  mon.hp -= dmg; mon.hurt = 3; mon.hunting = true; mon.asleep = false;
  mon.lastX = G.party.x; mon.lastY = G.party.y;
  G.effects.push({ spr: 'hitnum', text: String(dmg), x: mon.x + 0.5, y: mon.y + 0.5, ttl: 6 });
  if (member) gainXp(member, skill, Math.min(dmg, 12));
  if (mon.hp <= 0) killMonster(mon, member, skill);
  makeNoise(mon.x, mon.y, 4, 0.5); // boj budí okolí
}

export function killMonster(mon, member, skill) {
  const md = MONSTERS[mon.t];
  mon.hp = 0;
  msg(`${md.name} je poražen(a).`, 'good');
  sfx('mdeath');
  G.effects.push({ spr: 'poof', x: mon.x + 0.5, y: mon.y + 0.5, ttl: 6, size: md.size, z: md.z || 0, fire: !!md.fireImmune });
  if (member) gainXp(member, skill, md.xp);
  else for (const m of alive()) gainXp(m, 'boj', md.xp / 4);
  for (const t of mon.drops) addFloorItem(L(), mon.x, mon.y, typeof t === 'string' ? makeItem(t) : makeItem(t.t, t));
  L().monsters = L().monsters.filter((x) => x !== mon);
  itemLanded(L(), mon.x, mon.y);
}

// ---------- útok nepřítele ----------
export function monsterMelee(mon) {
  const p = G.party;
  const md = MONSTERS[mon.t];
  const dir = mon.x === p.x ? (mon.y < p.y ? 0 : 2) : (mon.x > p.x ? 1 : 3);
  const target = pickTarget(dir);
  if (!target) return;
  sfx('mattack', mon.t);
  G.resting = false;
  const guard = target.guardT > 0 ? target.guard : 0;
  const hit = clamp(md.acc - (target.dex - 10) * 2 - guard - armorOf(target), 10, 95);
  if (!chance(hit / 100)) { msg(`${md.name} netrefil(a) – ${target.name} uhnul.`); return; }
  const dmg = Math.max(1, rollRange(md.atk) - rand(0, Math.ceil(armorOf(target) / 2)));
  damageMember(target, dmg);
}

// ---------- projektily ----------
const PROJ = {
  fireball: { spr: 'fireball', speed: 0.8, explode: true },
  bolt:     { spr: 'bolt', speed: 1.4 },
  force:    { spr: 'force', speed: 1.0, force: true },
  ember:    { spr: 'ember', speed: 0.7, fire: true },
  spore:    { spr: 'sporecloud', speed: 0.5 },
  item:     { spr: null, speed: 0.8 },
};

export function fireProjectile(o) {
  const def = PROJ[o.kind];
  G.projectiles.push({
    kind: o.kind, item: o.item || null,
    x: o.x + 0.5, y: o.y + 0.5, px: o.x + 0.5, py: o.y + 0.5,
    cx: o.x, cy: o.y, dir: o.dir,
    speed: o.speed || def.speed, owner: o.owner, dmg: o.dmg || [1, 2], member: o.member || null,
    skill: o.skill || 'magie', acc: o.acc || 100, power: o.power || 1,
    range: o.range || 12, travelled: 0, src: o.src || null, armorPierce: !!o.armorPierce,
  });
}

export function updateProjectiles() {
  const lv = L();
  const keep = [];
  for (const pr of G.projectiles) {
    pr.px = pr.x; pr.py = pr.y;
    let alive = true;
    let remain = pr.speed;
    while (remain > 0 && alive) {
      const st = Math.min(0.25, remain); remain -= st;
      pr.x += DX[pr.dir] * st; pr.y += DY[pr.dir] * st;
      pr.travelled += st;
      const ncx = Math.floor(pr.x), ncy = Math.floor(pr.y);
      if (ncx !== pr.cx || ncy !== pr.cy) {
        // vstup do nové buňky
        if (!isPassable(lv, ncx, ncy)) {
          impact(pr, pr.cx, pr.cy, null, { x: ncx, y: ncy }); alive = false; break;
        }
        pr.cx = ncx; pr.cy = ncy;
        if (pr.owner === 'party') {
          const mon = monsterAt(lv, ncx, ncy);
          if (mon) { impact(pr, ncx, ncy, mon); alive = false; break; }
        } else {
          if (ncx === G.party.x && ncy === G.party.y) { impact(pr, ncx, ncy, 'party'); alive = false; break; }
          const mon = monsterAt(lv, ncx, ncy);
          if (mon && mon !== pr.src) { impact(pr, ncx, ncy, mon); alive = false; break; }
        }
      }
      if (pr.travelled >= pr.range) { impact(pr, pr.cx, pr.cy, null); alive = false; }
    }
    if (alive) keep.push(pr);
  }
  G.projectiles = keep;
}

function impact(pr, cx, cy, target, wall) {
  const lv = L();
  const def = PROJ[pr.kind];
  if (def.explode) {
    sfx('explode');
    G.effects.push({ spr: 'explosion', x: cx + 0.5, y: cy + 0.5, ttl: 5, size: 0.9 });
    const dmg = rollRange(pr.dmg);
    const mon = monsterAt(lv, cx, cy);
    if (mon && !MONSTERS[mon.t].fireImmune) damageMonster(mon, dmg, pr.member, 'magie');
    else if (mon) msg(`${monsterName(mon)} plamenům odolá.`);
    makeNoise(cx, cy, 5, 0.9);
    if (cx === G.party.x && cy === G.party.y) {
      for (const m of alive()) damageMember(m, Math.max(1, Math.round(dmg / 3)), 'fire');
      msg('Výbuch vás zasáhl!', 'bad');
    }
    return;
  }
  if (def.force && wall) {
    const door = doorAt(lv, wall.x, wall.y);
    if (door && door.open < 1 && door.type !== 'rune') { setDoor(door, door.target ? 0 : 1); sfx('thud'); }
  }
  if (pr.kind === 'item') {
    if (target && target !== 'party') {
      const md = MONSTERS[target.t];
      if (chance(clamp(pr.acc - md.def, 10, 95) / 100)) {
        const dmg = Math.max(1, rollRange(pr.dmg) - rand(0, md.armor));
        sfx('hit');
        damageMonster(target, dmg, pr.member, 'strelba');
      } else msg(`${itemName(pr.item)} minul(a) cíl.`);
    }
    addFloorItem(lv, cx, cy, pr.item);
    itemLanded(lv, cx, cy);
    return;
  }
  // magické a nepřátelské střely
  if (target === 'party') {
    const t = pickTarget(opposite(pr.dir));
    if (t) {
      let dmg = rollRange(pr.dmg);
      if (!pr.armorPierce) dmg = Math.max(1, dmg - rand(0, Math.ceil(armorOf(t) / 3)));
      damageMember(t, dmg, def.fire ? 'fire' : 'hit');
      if (pr.kind === 'spore') { t.st = Math.max(0, t.st - 6); msg(`Spory dusí postavu ${t.name}.`, 'bad'); }
    }
    G.effects.push({ spr: def.spr, x: cx + 0.5, y: cy + 0.5, ttl: 3 });
    return;
  }
  if (target) {
    const md = MONSTERS[target.t];
    if (def.fire && md.fireImmune) { msg(`${md.name} plamenům odolá.`); return; }
    let dmg = rollRange(pr.dmg);
    if (!pr.armorPierce) dmg = Math.max(1, dmg - rand(0, md.armor));
    sfx('hit');
    damageMonster(target, dmg, pr.member, pr.skill);
    if (def.force) target.stun = 4;
  }
  G.effects.push({ spr: def.spr, x: cx + 0.5, y: cy + 0.5, ttl: 3, size: 0.6 });
}

export function updateEffects() {
  G.effects = G.effects.filter((e) => --e.ttl > 0);
}
