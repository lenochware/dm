// Inventář hrdiny: sloty výbavy a batohu, předmět držený kurzorem (G.held), ústa a oko.
// Slot se označuje řetězcem: 'handR', 'handL', 'head', 'neck', 'body', 'legs', 'feet',
// 'pack0'…'pack11' (batoh) a 'quick0'…'quick2' (rychlé sloty v postranním panelu).
import { G, L, msg } from './state.js';
import { ITEMS, makeItem, itemName } from './items.js';
import { useConsumable, QUICK_SIZE } from './party.js';
import { ACTIONS } from './combat.js';
import { addFloorItem } from './map.js';
import { itemLanded } from './mechanisms.js';
import { sfx } from './audio.js';

function hero() { return G.party.members[0]; }

// rychlé sloty: starší uložené hry je nemají, doplní se prázdné
function quick(m) {
  if (!m.quick) m.quick = new Array(QUICK_SIZE).fill(null);
  return m.quick;
}

export function slotItem(id) {
  const m = hero();
  if (id.startsWith('pack')) return m.pack[+id.slice(4)] || null;
  if (id.startsWith('quick')) return quick(m)[+id.slice(5)] || null;
  return m.slots[id] || null;
}

function setSlot(id, it) {
  const m = hero();
  if (id.startsWith('pack')) m.pack[+id.slice(4)] = it;
  else if (id.startsWith('quick')) quick(m)[+id.slice(5)] = it;
  else m.slots[id] = it;
}

export function slotAllowed(id, it) {
  if (!it || id === 'handR' || id === 'handL' || id.startsWith('pack') || id.startsWith('quick')) return true;
  return ITEMS[it.t].slot === id;
}

// ikona batohu: držený předmět do batohu (stejné kusy se sloučí, jinak první volné místo)
export function storeHeld() {
  const it = G.held, m = hero();
  if (!it) return false;
  const same = it.count ? m.pack.find((p) => p && p.t === it.t && p.count) : null;
  if (same) same.count += it.count;
  else {
    const i = m.pack.findIndex((p) => !p);
    if (i < 0) { msg('Batoh je plný.'); return false; }
    m.pack[i] = it;
  }
  msg('Uloženo do batohu: ' + itemName(it) + '.');
  G.held = null; sfx('drop'); G.dirty = true;
  return true;
}

// ikona „na zem“: držený předmět se položí na políčko, kde hrdina stojí
export function dropHeld() {
  const it = G.held;
  if (!it) { msg('Přetáhněte sem předmět, který chcete položit na zem.'); return; }
  const p = G.party, lv = L();
  addFloorItem(lv, p.x, p.y, it);
  G.held = null; sfx('drop'); G.dirty = true;
  msg('Položili jste na zem: ' + itemName(it) + '.');
  itemLanded(lv, p.x, p.y);
}

// klik do slotu: držený předmět se vloží (případně prohodí s tím, co tam je), nebo se obsah vezme
export function clickSlot(id) {
  const cur = slotItem(id);
  const held = G.held;
  if (!held && !cur) return false;
  if (held && !slotAllowed(id, held)) { msg(`${itemName(held)} se na toto místo nedá obléct.`); return false; }
  if (held && cur && held.t === cur.t && held.count && cur.count) {
    cur.count += held.count; G.held = null;      // šípy apod. se slučují
  } else {
    setSlot(id, held);
    G.held = cur;
  }
  sfx(G.held ? 'pickup' : 'drop');
  G.dirty = true;
  return true;
}

// ústa: sníst / vypít držený předmět
export function feedHeld() {
  if (!G.held) { msg('Přiložte k ústům jídlo, pití nebo lektvar.'); return; }
  const r = useConsumable(hero(), G.held);
  if (r === 'consume') G.held = null;
  else if (r === 'flask') G.held = makeItem('flask');
  else if (!r) msg(`${itemName(G.held)} se nedá sníst ani vypít.`);
  G.dirty = true;
}

// popis předmětu pro oko a pro najetí myší na slot
export function describe(it) {
  const d = ITEMS[it.t];
  const parts = [itemName(it), `${(d.weight * (it.count || 1)).toFixed(1)} kg`];
  if (it.count > 1) parts.push(`${it.count} ks`);
  if (d.dmg && d.kind === 'weapon') parts.push(`zranění ${d.dmg[0]}–${d.dmg[1]}`);
  if (d.armor) parts.push(`zbroj +${d.armor}`);
  if (d.manaBonus) parts.push(`mana +${d.manaBonus}`);
  if (d.food) parts.push(`sytost +${d.food}`);
  if (d.actions) parts.push('akce: ' + d.actions.map((a) => ACTIONS[a]?.name || a).join(', '));
  if (d.slot && !['handR', 'handL'].includes(d.slot)) parts.push('lze obléct');
  return parts.join(' · ');
}

// oko: prozkoumat držený předmět (svitek se přečte)
export function examineHeld() {
  const it = G.held;
  if (!it) return 'Přiložte k oku předmět, který chcete prozkoumat.';
  if (it.t === 'scroll') { sfx('pickup'); return it.text || 'Svitek je prázdný.'; }
  return describe(it);
}
