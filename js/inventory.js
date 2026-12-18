// Inventář hrdiny: sloty výbavy a batohu, předmět držený kurzorem (G.held), ústa a oko.
// Slot se označuje řetězcem: 'handR', 'handL', 'head', 'neck', 'body', 'legs', 'feet', 'pack0'…'pack11'.
import { G, msg } from './state.js';
import { ITEMS, makeItem, itemName } from './items.js';
import { useConsumable } from './party.js';
import { ACTIONS } from './combat.js';
import { sfx } from './audio.js';

export const EQUIP_SLOTS = ['handR', 'handL', 'head', 'neck', 'body', 'legs', 'feet'];

function hero() { return G.party.members[0]; }

export function slotItem(id) {
  const m = hero();
  if (id.startsWith('pack')) return m.pack[+id.slice(4)] || null;
  return m.slots[id] || null;
}

function setSlot(id, it) {
  const m = hero();
  if (id.startsWith('pack')) m.pack[+id.slice(4)] = it; else m.slots[id] = it;
}

export function slotAllowed(id, it) {
  if (!it || id === 'handR' || id === 'handL' || id.startsWith('pack')) return true;
  return ITEMS[it.t].slot === id;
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
