// Definice předmětů a jejich ikon
import { nextId } from './util.js';

// slot: kam lze předmět obléct (hand je vždy možné)
export const ITEMS = {
  dagger:   { name: 'Dýka', kind: 'weapon', weight: 0.5, dmg: [2, 6], actions: ['stab', 'throw'], throwDmg: [3, 7] },
  sword:    { name: 'Krátký meč', kind: 'weapon', weight: 2.2, dmg: [4, 10], actions: ['slash', 'stab', 'parry'] },
  axe:      { name: 'Válečná sekera', kind: 'weapon', weight: 4, dmg: [6, 14], actions: ['chop', 'slash'] },
  mace:     { name: 'Okovaný palcát', kind: 'weapon', weight: 3.5, dmg: [5, 12], actions: ['strike', 'bash'] },
  staff:    { name: 'Jasanová hůl', kind: 'weapon', weight: 2, dmg: [2, 5], actions: ['strike'], manaBonus: 8 },
  wand:     { name: 'Ohnivá hůlka', kind: 'weapon', weight: 0.4, dmg: [1, 3], actions: ['zap', 'strike'], charges: 8 },
  runestaff:{ name: 'Hůl hvězdného svitu', kind: 'weapon', weight: 2, dmg: [3, 7], actions: ['strike'], manaBonus: 18, spellBonus: 1 },
  bow:      { name: 'Krátký luk', kind: 'weapon', weight: 1.5, dmg: [1, 2], actions: ['shoot', 'strike'] },
  arrow:    { name: 'Šíp', kind: 'ammo', weight: 0.1, dmg: [1, 2], actions: ['throw'], throwDmg: [1, 3], shotDmg: [5, 11] },
  rock:     { name: 'Kámen', kind: 'misc', weight: 1, dmg: [1, 3], actions: ['throw'], throwDmg: [2, 5] },
  torch:    { name: 'Pochodeň', kind: 'torch', weight: 1, dmg: [1, 4], actions: ['swing'], fuel: 1500 },
  shield:   { name: 'Dřevěný štít', kind: 'armor', slot: 'hand', weight: 3, armor: 3, actions: ['block', 'bash'] },
  helm:     { name: 'Železná přilba', kind: 'armor', slot: 'head', weight: 2, armor: 3 },
  hood:     { name: 'Plstěná kápě', kind: 'armor', slot: 'head', weight: 0.5, armor: 1, manaBonus: 3 },
  vest:     { name: 'Kožená vesta', kind: 'armor', slot: 'body', weight: 2.5, armor: 2 },
  mail:     { name: 'Kroužková košile', kind: 'armor', slot: 'body', weight: 6, armor: 5 },
  robe:     { name: 'Plátěná róba', kind: 'armor', slot: 'body', weight: 1, armor: 1 },
  greaves:  { name: 'Chrániče holení', kind: 'armor', slot: 'legs', weight: 2, armor: 2 },
  trousers: { name: 'Vlněné kalhoty', kind: 'armor', slot: 'legs', weight: 0.6, armor: 1 },
  boots:    { name: 'Kožené boty', kind: 'armor', slot: 'feet', weight: 1, armor: 1 },
  amulet:   { name: 'Amulet modrého oka', kind: 'armor', slot: 'neck', weight: 0.2, armor: 0, manaRegen: 2 },
  apple:    { name: 'Jablko', kind: 'food', weight: 0.2, food: 18 },
  bread:    { name: 'Bochník chleba', kind: 'food', weight: 0.4, food: 35 },
  meat:     { name: 'Sušené maso', kind: 'food', weight: 0.4, food: 45 },
  mushroom: { name: 'Jeskynní houba', kind: 'food', weight: 0.1, food: 10, heal: 4 },
  waterskin:{ name: 'Měch s vodou', kind: 'drink', weight: 0.4, charges: 3, water: 35 },
  potion_heal:  { name: 'Červený lektvar', kind: 'potion', weight: 0.3, effect: 'heal', power: 30 },
  potion_mana:  { name: 'Modrý lektvar', kind: 'potion', weight: 0.3, effect: 'mana', power: 25 },
  potion_stam:  { name: 'Zelený lektvar', kind: 'potion', weight: 0.3, effect: 'stamina', power: 40 },
  flask:    { name: 'Prázdná lahvička', kind: 'misc', weight: 0.1, actions: ['throw'], throwDmg: [1, 2] },
  key_bronze: { name: 'Bronzový klíč', kind: 'key', weight: 0.1 },
  key_iron:   { name: 'Železný klíč', kind: 'key', weight: 0.1 },
  key_gold:   { name: 'Zlatý klíč', kind: 'key', weight: 0.1 },
  scroll:   { name: 'Svitek', kind: 'scroll', weight: 0.1 },
  gem:      { name: 'Modrý drahokam', kind: 'misc', weight: 0.1 },
  crystal:  { name: 'Hvězdný krystal', kind: 'misc', weight: 0.5 },
  bones:    { name: 'Kosti', kind: 'bones', weight: 2 },
};

export function makeItem(t, extra = {}) {
  const def = ITEMS[t];
  if (!def) throw new Error('Neznámý předmět ' + t);
  const it = { id: nextId(), t };
  if (def.charges) it.charges = def.charges;
  if (def.fuel) it.fuel = def.fuel;
  return Object.assign(it, extra);
}

export function itemName(it) {
  const d = ITEMS[it.t];
  if (it.name) return it.name;
  if (it.t === 'waterskin') return d.name + (it.charges ? ` (${it.charges}×)` : ' (prázdný)');
  if (it.t === 'torch') return it.fuel > 0 ? d.name : 'Vyhořelá pochodeň';
  if (it.t === 'wand') return d.name + (it.charges ? ` (${it.charges}×)` : ' (vybitá)');
  return d.name;
}

export function itemWeight(it) { return ITEMS[it.t].weight; }

// ----- ikony 32×32 -----
const ICON_DRAW = {
  dagger(c) { blade(c, 9, 23, 24, 8, 2.5); hilt(c, 9, 23); },
  sword(c) { blade(c, 6, 26, 27, 5, 3); hilt(c, 6, 26, true); },
  axe(c) {
    line(c, 6, 28, 22, 8, '#7a5230', 3);
    c.fillStyle = '#b8bcc4'; c.beginPath(); c.moveTo(18, 4); c.quadraticCurveTo(30, 6, 28, 18); c.lineTo(20, 12); c.closePath(); c.fill();
    c.fillStyle = '#e8eaf0'; c.fillRect(24, 6, 2, 8);
  },
  mace(c) { line(c, 6, 28, 20, 12, '#5a4028', 3); dot(c, 22, 10, 6, '#6a6c74'); for (const [x, y] of [[22, 3], [29, 10], [22, 17], [15, 10]]) dot(c, x, y, 2, '#9a9ca4'); },
  staff(c) { line(c, 5, 29, 27, 3, '#8a6a40', 3); dot(c, 27, 4, 3, '#6a4a28'); },
  wand(c, it) {
    line(c, 6, 27, 24, 9, '#4a2e1a', 3); line(c, 8, 25, 22, 11, '#7a4a2a', 1);
    const lit = !it || it.charges > 0;
    dot(c, 25, 8, 5, lit ? 'rgba(255,120,30,0.85)' : '#3a2a22'); dot(c, 25, 8, 2.5, lit ? '#fff0a0' : '#5a4a40');
  },
  runestaff(c) { line(c, 5, 29, 25, 7, '#5a5a7a', 3); dot(c, 26, 6, 5, '#9adfff'); dot(c, 26, 6, 2, '#fff'); },
  bow(c) { c.strokeStyle = '#8a5a2a'; c.lineWidth = 3; c.beginPath(); c.arc(4, 28, 24, -Math.PI / 2, 0); c.stroke(); line(c, 4, 4, 28, 28, '#ddd', 1); },
  arrow(c) { line(c, 5, 27, 26, 6, '#a07850', 2); c.fillStyle = '#ccc'; tri(c, 28, 4, 22, 7, 25, 10); c.fillStyle = '#e04040'; tri(c, 4, 28, 9, 26, 6, 23); },
  rock(c) { c.fillStyle = '#7a7670'; c.beginPath(); c.moveTo(8, 22); c.lineTo(12, 11); c.lineTo(22, 9); c.lineTo(26, 18); c.lineTo(20, 25); c.closePath(); c.fill(); c.fillStyle = '#99958e'; c.fillRect(13, 12, 5, 3); },
  torch(c, it) {
    line(c, 10, 29, 20, 11, '#6a4a28', 4);
    if (!it || it.fuel > 0) { dot(c, 22, 8, 6, 'rgba(255,140,30,0.9)'); dot(c, 22, 8, 3, '#fff2a0'); }
    else dot(c, 21, 9, 3, '#222');
  },
  shield(c) { dot(c, 16, 16, 13, '#6e4a2a'); dot(c, 16, 16, 10, '#8a5e36'); c.strokeStyle = '#555'; c.lineWidth = 2; c.beginPath(); c.arc(16, 16, 12, 0, 7); c.stroke(); dot(c, 16, 16, 3, '#aaa'); },
  helm(c) { c.fillStyle = '#8a8e96'; c.beginPath(); c.arc(16, 18, 11, Math.PI, 0); c.fill(); c.fillRect(5, 18, 22, 4); c.fillStyle = '#5a5e66'; c.fillRect(15, 7, 2, 15); c.fillRect(5, 22, 4, 6); c.fillRect(23, 22, 4, 6); },
  hood(c) { c.fillStyle = '#6a3a3a'; c.beginPath(); c.moveTo(16, 3); c.quadraticCurveTo(30, 10, 27, 28); c.lineTo(5, 28); c.quadraticCurveTo(2, 10, 16, 3); c.fill(); dot(c, 16, 18, 6, '#1a1010'); },
  vest(c) { torso(c, '#8a5a32', '#6a4222'); },
  mail(c) { torso(c, '#8c9098', '#6c7078'); c.fillStyle = 'rgba(0,0,0,0.3)'; for (let y = 8; y < 28; y += 3) for (let x = 8; x < 25; x += 3) c.fillRect(x, y, 1, 1); },
  robe(c) { torso(c, '#4a5a8a', '#36446c', true); },
  greaves(c) { c.fillStyle = '#80848c'; c.fillRect(8, 4, 6, 22); c.fillRect(18, 4, 6, 22); c.fillStyle = '#5a5e66'; c.fillRect(8, 12, 6, 2); c.fillRect(18, 12, 6, 2); },
  trousers(c) { c.fillStyle = '#6a5a44'; c.fillRect(8, 4, 16, 8); c.fillRect(8, 10, 7, 18); c.fillRect(17, 10, 7, 18); },
  boots(c) { c.fillStyle = '#5a3a22'; c.fillRect(6, 8, 7, 16); c.fillRect(6, 20, 11, 6); c.fillRect(19, 8, 7, 16); c.fillRect(19, 20, 11, 6); },
  amulet(c) { c.strokeStyle = '#c8a040'; c.lineWidth = 1.5; c.beginPath(); c.arc(16, 10, 9, 0, Math.PI); c.stroke(); dot(c, 16, 21, 5, '#c8a040'); dot(c, 16, 21, 3, '#3a7aff'); dot(c, 16, 21, 1, '#fff'); },
  apple(c) { dot(c, 16, 18, 9, '#c0281e'); dot(c, 13, 15, 3, '#e8584a'); line(c, 16, 10, 18, 5, '#5a3a1a', 2); c.fillStyle = '#4a9a3a'; c.beginPath(); c.ellipse(21, 7, 4, 2, -0.5, 0, 7); c.fill(); },
  bread(c) { c.fillStyle = '#b07a3a'; c.beginPath(); c.ellipse(16, 18, 13, 8, 0, 0, 7); c.fill(); c.strokeStyle = '#7a4a1a'; c.lineWidth = 1.5; for (const x of [10, 16, 22]) { c.beginPath(); c.moveTo(x - 2, 13); c.lineTo(x + 2, 20); c.stroke(); } },
  meat(c) { c.fillStyle = '#7a2a22'; c.beginPath(); c.ellipse(14, 16, 10, 7, -0.5, 0, 7); c.fill(); c.fillStyle = '#e8d8c0'; c.fillRect(20, 20, 8, 3); dot(c, 28, 21, 2.5, '#e8d8c0'); },
  mushroom(c) { c.fillStyle = '#d8d0b0'; c.fillRect(13, 15, 6, 13); c.fillStyle = '#8a5aa0'; c.beginPath(); c.ellipse(16, 14, 12, 7, 0, Math.PI, 0); c.fill(); dot(c, 11, 11, 1.5, '#e0ff9a'); dot(c, 19, 9, 1.5, '#e0ff9a'); },
  waterskin(c, it) { c.fillStyle = (!it || it.charges > 0) ? '#8a6a44' : '#5a4a34'; c.beginPath(); c.ellipse(16, 19, 10, 10, 0, 0, 7); c.fill(); c.fillRect(13, 4, 6, 8); c.fillStyle = '#3a2a1a'; c.fillRect(12, 3, 8, 2); },
  potion_heal(c) { potion(c, '#d82a2a'); },
  potion_mana(c) { potion(c, '#2a5ad8'); },
  potion_stam(c) { potion(c, '#2ab84a'); },
  flask(c) { potion(c, null); },
  key_bronze(c) { keyIcon(c, '#b8783a'); },
  key_iron(c) { keyIcon(c, '#8a8e96'); },
  key_gold(c) { keyIcon(c, '#e8c040'); },
  scroll(c) { c.fillStyle = '#e8dcb8'; c.fillRect(8, 6, 16, 20); dot(c, 8, 6, 3, '#c8bc98'); dot(c, 24, 26, 3, '#c8bc98'); c.fillStyle = '#6a5a3a'; for (let y = 10; y < 24; y += 3) c.fillRect(11, y, 10, 1); },
  gem(c) { c.fillStyle = '#2a6aff'; c.beginPath(); c.moveTo(16, 5); c.lineTo(27, 14); c.lineTo(16, 28); c.lineTo(5, 14); c.closePath(); c.fill(); c.fillStyle = '#9ac4ff'; tri(c, 16, 5, 11, 14, 16, 14); },
  crystal(c) { c.fillStyle = '#c8b0ff'; c.beginPath(); c.moveTo(16, 2); c.lineTo(24, 12); c.lineTo(20, 30); c.lineTo(12, 30); c.lineTo(8, 12); c.closePath(); c.fill(); c.fillStyle = '#fff'; c.fillRect(14, 8, 2, 14); dot(c, 16, 16, 9, 'rgba(220,200,255,0.25)'); },
  bones(c) { line(c, 6, 24, 26, 10, '#ddd6c0', 3); line(c, 8, 10, 24, 24, '#ddd6c0', 3); dot(c, 16, 9, 6, '#e6dfca'); c.fillStyle = '#222'; c.fillRect(13, 8, 2, 2); c.fillRect(17, 8, 2, 2); },
};

function line(c, x1, y1, x2, y2, col, w) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
function dot(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
function tri(c, a, b, cc, d, e, f) { c.beginPath(); c.moveTo(a, b); c.lineTo(cc, d); c.lineTo(e, f); c.closePath(); c.fill(); }
function blade(c, x1, y1, x2, y2, w) { line(c, x1 + 3, y1 - 3, x2, y2, '#c8ccd4', w); line(c, x1 + 3, y1 - 3, x2, y2, '#e8ecf4', 1); }
function hilt(c, x, y, big) { line(c, x - 3, y - 3 - (big ? 2 : 0), x + 3 + (big ? 2 : 0), y + 3, '#a08040', 2); line(c, x, y, x - 4, y + 4, '#5a3a20', 3); }
function torso(c, a, b, long) { c.fillStyle = a; c.beginPath(); c.moveTo(6, 8); c.lineTo(12, 5); c.lineTo(20, 5); c.lineTo(26, 8); c.lineTo(24, long ? 30 : 26); c.lineTo(8, long ? 30 : 26); c.closePath(); c.fill(); c.fillStyle = b; c.fillRect(14, 5, 4, long ? 25 : 21); }
function potion(c, col) { c.fillStyle = 'rgba(200,220,230,0.5)'; c.beginPath(); c.arc(16, 20, 9, 0, 7); c.fill(); c.fillRect(13, 5, 6, 8); if (col) { c.fillStyle = col; c.beginPath(); c.arc(16, 21, 7, 0, 7); c.fill(); } c.fillStyle = '#8a6a44'; c.fillRect(13, 3, 6, 3); dot(c, 13, 17, 2, 'rgba(255,255,255,0.7)'); }
function keyIcon(c, col) { c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.arc(9, 16, 5, 0, 7); c.stroke(); line(c, 14, 16, 28, 16, col, 3); line(c, 24, 16, 24, 21, col, 2.5); line(c, 28, 16, 28, 20, col, 2.5); }

function iconVariant(it) {
  if (it.t === 'torch') return it.fuel > 0 ? 'lit' : 'out';
  if (it.t === 'waterskin') return it.charges > 0 ? 'full' : 'empty';
  if (it.t === 'wand') return it.charges > 0 ? 'lit' : 'empty';
  return '';
}
// kreslení ikony do libovolného kontextu (souřadnice 32×32; větší plátno = ctx.scale)
export function drawIcon(c, it) { (ICON_DRAW[it.t] || ICON_DRAW.rock)(c, it); }
// klíč textury ikony (různé varianty: hořící/vyhořelá, plný/prázdný…)
export function iconKey(it) { return 'icon_' + it.t + ':' + iconVariant(it); }
