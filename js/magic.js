// Vlastní runový systém: síla → živel → tvar
import { G, msg } from './state.js';
import { chance, clamp, rand } from './util.js';
import { alive, gainXp, skillLevel } from './party.js';
import { fireProjectile } from './combat.js';
import { scareMonsters } from './monsters.js';
import { makeItem } from './items.js';
import { sfx } from './audio.js';

export const POWER = [
  { id: 'Ish', name: 'Ish', hint: 'nejslabší' },
  { id: 'Nar', name: 'Nar', hint: 'slabá' },
  { id: 'Vol', name: 'Vol', hint: 'silná' },
  { id: 'Zeth', name: 'Zeth', hint: 'nejsilnější' },
];
export const ELEMENT = [
  { id: 'Fyr', name: 'Fyr', hint: 'oheň' },
  { id: 'Hal', name: 'Hal', hint: 'světlo' },
  { id: 'Sev', name: 'Sev', hint: 'život' },
  { id: 'Kru', name: 'Kru', hint: 'kámen a síla' },
  { id: 'Noc', name: 'Noc', hint: 'stín' },
];
export const FORM = [
  { id: 'Ar', name: 'Ar', hint: 'střela' },
  { id: 'Om', name: 'Om', hint: 'obal, já' },
  { id: 'Ut', name: 'Ut', hint: 'okolí' },
  { id: 'El', name: 'El', hint: 'nádoba' },
];

// recept: živel+tvar
export const SPELLS = {
  HalOm: { name: 'Světlo', skill: 'magie', req: 1, cost: 2 },
  FyrAr: { name: 'Ohnivá koule', skill: 'magie', req: 2, cost: 4 },
  HalAr: { name: 'Blesk', skill: 'magie', req: 3, cost: 5 },
  KruAr: { name: 'Úder síly', skill: 'magie', req: 1, cost: 3 },
  NocUt: { name: 'Závoj strachu', skill: 'magie', req: 3, cost: 5 },
  HalEl: { name: 'Lektvar mysli', skill: 'magie', req: 2, cost: 4 },
  SevOm: { name: 'Uzdravení', skill: 'vira', req: 1, cost: 3 },
  SevUt: { name: 'Hojivá vlna', skill: 'vira', req: 3, cost: 6 },
  KruOm: { name: 'Kamenná kůže', skill: 'vira', req: 2, cost: 4 },
  SevEl: { name: 'Lektvar života', skill: 'vira', req: 2, cost: 4 },
  KruEl: { name: 'Lektvar výdrže', skill: 'vira', req: 1, cost: 3 },
};

export function learnSpells(list) {
  const fresh = [];
  for (const s of list || []) if (!G.knownSpells.includes(s)) { G.knownSpells.push(s); fresh.push(SPELLS[s].name); }
  if (fresh.length) msg('Naučili jste se: ' + fresh.join(', ') + '.', 'good');
  G.dirty = true;
}

export function spellLabel(code) {
  const sp = SPELLS[code];
  const el = code.match(/^[A-Z][a-z]+/)[0], fo = code.slice(el.length);
  return `${el} + ${fo} – ${sp.name}`;
}

// runes: {power: idx 0-3, element: id, form: id}
export function castSpell(memberIdx, runes) {
  const m = G.party.members[memberIdx];
  if (!m || m.dead) return false;
  if (m.cd > 0) { msg(`${m.name} ještě není připraven(a).`); return false; }
  if (runes.power == null || !runes.element || !runes.form) { msg('Kouzlo potřebuje runu síly, živlu i tvaru.'); return false; }
  const power = runes.power + 1;
  const code = runes.element + runes.form;
  const sp = SPELLS[code];
  const cost = sp ? sp.cost * power : 2 * power;
  if (m.mana < cost) { msg(`${m.name} nemá dost many (potřeba ${cost}).`); return false; }
  G.resting = false;
  m.cd = m.cdMax = 6 + power * 2;
  if (!sp) {
    m.mana -= Math.ceil(cost / 2);
    msg('Runy se rozpadly v nesmyslný šum.');
    sfx('fizzle');
    G.dirty = true;
    return true;
  }
  const lvl = skillLevel(m, sp.skill);
  const wand = m.slots.handR && m.slots.handR.t === 'runestaff' ? 1 : 0;
  // šance na selhání podle úrovně dovednosti, síly a požadavku
  let fail = 0.05 + (power - 1) * 0.1 + Math.max(0, sp.req - lvl) * 0.3 - (lvl + wand - sp.req) * 0.05;
  fail = clamp(fail, 0.02, 0.9);
  if (chance(fail)) {
    m.mana -= Math.ceil(cost / 2);
    msg(`Kouzlo ${sp.name} postavě ${m.name} selhalo.`);
    sfx('fizzle');
    gainXp(m, sp.skill, 2);
    G.dirty = true;
    return true;
  }
  m.mana -= cost;
  const p = G.party;
  const eff = lvl + wand;
  switch (code) {
    case 'HalOm':
      G.magicLight = Math.min(1, Math.max(G.magicLight, 0.25 + power * 0.18));
      G.magicLightT = 360 * power;
      msg('Kolem družiny se rozzářilo světlo.', 'good'); sfx('spell');
      break;
    case 'FyrAr':
      sfx('fireball');
      fireProjectile({ kind: 'fireball', x: p.x, y: p.y, dir: p.dir, owner: 'party', member: m, skill: 'magie',
        dmg: [4 * power + eff, 8 * power + eff * 2], power });
      break;
    case 'HalAr':
      sfx('zap');
      fireProjectile({ kind: 'bolt', x: p.x, y: p.y, dir: p.dir, owner: 'party', member: m, skill: 'magie',
        dmg: [3 * power + eff, 7 * power + eff * 2], armorPierce: true });
      break;
    case 'KruAr':
      sfx('spell');
      fireProjectile({ kind: 'force', x: p.x, y: p.y, dir: p.dir, owner: 'party', member: m, skill: 'magie',
        dmg: [2 * power, 4 * power + eff] });
      break;
    case 'NocUt':
      sfx('spell');
      scareMonsters(power);
      break;
    case 'SevOm': {
      const t = alive().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      const h = 7 * power + eff * 3;
      t.hp = Math.min(t.maxHp, t.hp + h);
      msg(`${t.name} se uzdravuje (+${h}).`, 'good'); sfx('heal');
      break;
    }
    case 'SevUt': {
      const h = 4 * power + eff * 2;
      for (const t of alive()) t.hp = Math.min(t.maxHp, t.hp + h);
      msg(`Hojivá vlna obklopila družinu (+${h}).`, 'good'); sfx('heal');
      break;
    }
    case 'KruOm':
      G.shield = 1 + power * 2; G.shieldT = 180 * power;
      msg('Kůže družiny ztvrdla jako kámen.', 'good'); sfx('spell');
      break;
    case 'SevEl': case 'HalEl': case 'KruEl': {
      const slot = m.slots.handL && m.slots.handL.t === 'flask' ? 'handL' : m.slots.handR && m.slots.handR.t === 'flask' ? 'handR' : null;
      if (!slot) { msg(`${m.name} potřebuje držet prázdnou lahvičku.`); m.mana += cost; return true; }
      const t = code === 'SevEl' ? 'potion_heal' : code === 'HalEl' ? 'potion_mana' : 'potion_stam';
      m.slots[slot] = makeItem(t, { power: 12 * power + eff * 4 });
      msg(`Lahvička se naplnila (${sp.name}).`, 'good'); sfx('spell');
      break;
    }
  }
  if (!G.knownSpells.includes(code)) learnSpells([code]);
  gainXp(m, sp.skill, 6 * power + rand(0, 4));
  G.dirty = true;
  return true;
}
