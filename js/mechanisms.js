// Mechanismy: dveře, páky, tlačítka, desky, jámy, teleporty, výklenky, zámky
import { G, L, msg } from './state.js';
import { key, rand } from './util.js';
import { makeItem, ITEMS, itemName } from './items.js';
import { createMonster } from './monsters.js';
import { monsterAt, floorItems, addFloorItem, takeFloorItem } from './map.js';
import { alive, damageMember, reviveMember } from './party.js';
import { sfx } from './audio.js';

export function setDoor(door, target) {
  if (door.target === target) return;
  door.target = target;
  sfx('door');
}

function findObj(lv, id) {
  const ref = lv.ids[id];
  if (!ref) { console.warn('Neznámý cíl', id); return null; }
  return ref;
}

export function runActions(lv, actions) {
  for (const a of actions || []) {
    switch (a.do) {
      case 'open': case 'close': case 'toggle': {
        const ref = findObj(lv, a.target);
        if (!ref) break;
        if (ref.kind === 'door') {
          const d = lv.doors[ref.k];
          setDoor(d, a.do === 'open' ? 1 : a.do === 'close' ? 0 : (d.target ? 0 : 1));
        } else if (ref.kind === 'pit') {
          const p = lv.pits[ref.k];
          p.open = a.do === 'open' ? true : a.do === 'close' ? false : !p.open;
          sfx('thud');
          if (p.open) {
            const [px, py] = ref.k.split(',').map(Number);
            dropPitItems(lv, px, py);
            checkPartyCell(true);
          }
        } else if (ref.kind === 'secret') {
          const s = lv.secrets[ref.k];
          const open = a.do === 'open' ? true : a.do === 'close' ? false : lv.grid[s.y][s.x] === 'S';
          lv.grid[s.y][s.x] = open ? '.' : 'S';
          sfx('rumble');
        } else if (ref.kind === 'tele') {
          const t = lv.teleports[ref.k];
          t.active = a.do === 'open' ? true : a.do === 'close' ? false : !t.active;
        } else if (ref.kind === 'decor') {
          const d = lv.decor[ref.k];
          d.state = a.do === 'open' ? true : a.do === 'close' ? false : !d.state;
        }
        break;
      }
      case 'msg': msg(a.text, a.cls || 'story'); break;
      case 'spawn':
        if (!monsterAt(lv, a.x, a.y) && !(G.party.x === a.x && G.party.y === a.y)) {
          lv.monsters.push(createMonster(a.t, a.x, a.y, a));
        }
        break;
      case 'item': addFloorItem(lv, a.x, a.y, makeItem(a.t, a.extra || {})); break;
      case 'win': G.won = true; break;
      case 'sound': sfx(a.s); break;
    }
  }
  G.dirty = true;
}

// Tlakové desky – stav se přepočítá po každém pohybu
export function refreshPlates(lv) {
  for (const [k, p] of Object.entries(lv.plates)) {
    const [x, y] = k.split(',').map(Number);
    const party = G.li === lv.index && G.party.x === x && G.party.y === y;
    const mon = !!monsterAt(lv, x, y);
    const items = floorItems(lv, x, y).length > 0;
    let pressed = false;
    if (p.by === 'party') pressed = party;
    else if (p.by === 'items') pressed = items;
    else pressed = party || mon || items;
    if (pressed !== p.pressed) {
      p.pressed = pressed;
      if (p.once && p.fired) continue;
      if (pressed) { sfx('click'); runActions(lv, p.onEnter); if (p.once) p.fired = true; }
      else runActions(lv, p.onLeave);
    }
  }
}

// pod jámou je patro lv.pitsTo (nepovinné v datech patra), jinak následující
export function pitBelow(lv) { return lv.pitsTo ?? lv.index + 1; }

// předměty ležící na otevřené jámě propadnou do patra pod ní (na stejné souřadnice)
export function dropPitItems(lv, x, y) {
  const k = key(x, y);
  if (lv.grid[y]?.[x] !== 'O' || !(lv.pits[k]?.open ?? true)) return false;
  const items = lv.floor[k];
  if (!items || !items.length) return false;
  delete lv.floor[k];
  const below = G.levels[pitBelow(lv)];
  if (below) for (const it of items) addFloorItem(below, x, y, it);
  if (lv === L()) {
    msg(items.length === 1 ? 'Předmět propadl jámou: ' + itemName(items[0]) + '.' : 'Předměty propadly jámou.');
    sfx('drop');
  }
  G.dirty = true;
  return true;
}

export function itemLanded(lv, x, y) {
  if (x !== undefined) dropPitItems(lv, x, y);
  refreshPlates(lv);
}
export function monsterMoved(lv) { refreshPlates(lv); }

// animace dveří a jejich zavírání na někoho
export function updateDoors() {
  const lv = L();
  for (const d of Object.values(lv.doors)) {
    if (d.open === d.target) continue;
    if (d.target < d.open) {
      // zavírání – nesmí zavřít na družinu nebo nepřítele
      const m = monsterAt(lv, d.x, d.y);
      const party = G.party.x === d.x && G.party.y === d.y;
      if (m || party) {
        d.target = 1;
        if (m) { m.hp -= 4; m.hurt = 3; if (m.hp <= 0) m.hp = 1; }
        if (party) { for (const mm of alive()) if (rand(0, 1)) damageMember(mm, rand(1, 4)); msg('Dveře vás přiskříply!', 'bad'); }
        sfx('thud');
        continue;
      }
      d.open = Math.max(d.target, d.open - 0.2);
    } else d.open = Math.min(d.target, d.open + 0.2);
  }
  for (const dec of Object.values(lv.decor)) if (dec.pressT > 0) dec.pressT--;
}

// ---------- nábytek: stůl, truhla, oltář ----------
// Předměty na nábytku (i v truhle) leží v lv.floor na jeho buňce.
const PROP_TEXT = {
  table: 'Starý dubový stůl.',
  chest: 'Okovaná truhla.',
  altar: 'Kamenný oltář.',
  brazier: 'Železná pánev plná žhavých uhlíků. Sálá z ní teplo.',
};
export function propText(prop) { return prop.text || PROP_TEXT[prop.type] || ''; }
export function clickProp(prop, item = null) {
  const lv = L();
  const held = G.held;
  if (prop.type === 'chest' && !prop.open) {
    if (prop.lock) {
      if (held && held.t === prop.lock) { G.held = null; prop.lock = null; sfx('unlock'); msg('Klíč zapadl a zámek truhly cvakl.', 'good'); }
      else { msg(`Truhla je zamčená. Potřebujete: ${ITEMS[prop.lock].name.toLowerCase()}.`); return; }
    }
    prop.open = true; sfx('lever');
    msg(floorItems(lv, prop.x, prop.y).length ? 'Otevřeli jste truhlu.' : 'Otevřeli jste truhlu. Je prázdná.');
    G.dirty = true;
    return;
  }
  if (held) {
    addFloorItem(lv, prop.x, prop.y, held); G.held = null; sfx('drop');
    if (prop.want && held.t === prop.want && !prop.fired) { prop.fired = true; runActions(lv, prop.actions); }
    G.dirty = true;
    return;
  }
  // vezme se předmět, na který hráč kliknul (jinak ten navrchu)
  const list = floorItems(lv, prop.x, prop.y);
  const idx = item ? list.indexOf(item) : -1;
  const it = idx >= 0 ? list.splice(idx, 1)[0] : takeFloorItem(lv, prop.x, prop.y);
  if (it) {
    G.held = it; sfx('pickup');
    msg('Vzali jste: ' + itemName(it) + '.');
    if (prop.want && prop.onTake && !floorItems(lv, prop.x, prop.y).some((i) => i.t === prop.want)) runActions(lv, prop.onTake);
    G.dirty = true;
    return;
  }
  if (prop.type === 'chest') { prop.open = false; sfx('lever'); msg('Zavřeli jste truhlu.'); G.dirty = true; return; }
  msg(prop.text || PROP_TEXT[prop.type] || '');
}

// Plynulá vizuální poloha víka truhly (0 = zavřeno, 1 = otevřeno)
export function animatePropVisuals(dtMs) {
  const lv = L();
  if (!lv || !lv.props) return;
  const step = 2.5 * dtMs / 1000;
  for (const p of Object.values(lv.props)) {
    if (p.type !== 'chest') continue;
    const t = p.open ? 1 : 0;
    if (p.vis === undefined) p.vis = t;
    p.vis = p.vis < t ? Math.min(t, p.vis + step) : Math.max(t, p.vis - step);
  }
}

// Plynulá vizuální poloha dveří (d.vis) – logika se mění po tickách, obraz každý snímek.
// Rychlost odpovídá logice (0,2 za tick = 1,2 za sekundu), takže obraz jede plynule asi o tick pozadu.
const DOOR_VIS_SPEED = 1.25; // za sekundu
export function animateDoorVisuals(dtMs) {
  const lv = L();
  if (!lv) return;
  const step = DOOR_VIS_SPEED * dtMs / 1000;
  for (const d of Object.values(lv.doors)) {
    if (d.vis === undefined || Math.abs(d.vis - d.open) > 0.45) { d.vis = d.open; continue; }
    if (d.vis < d.open) d.vis = Math.min(d.open, d.vis + step);
    else if (d.vis > d.open) d.vis = Math.max(d.open, d.vis - step);
  }
}
export function doorVis(d) { return d.vis ?? d.open; }

// ---------- vstup družiny do buňky ----------
let changeLevelFn = null;
export function setChangeLevel(fn) { changeLevelFn = fn; }

export function checkPartyCell(fromTrap = false) {
  const lv = L();
  const p = G.party;
  const k = key(p.x, p.y);
  const c = lv.grid[p.y][p.x];
  if (c === 'O' && (lv.pits[k]?.open ?? true)) {
    msg(fromTrap ? 'Podlaha se pod vámi propadla!' : 'Spadli jste do jámy!', 'bad');
    sfx('fall');
    changeLevelFn(pitBelow(lv), p.x, p.y, p.dir, true);
    return;
  }
  const tele = lv.teleports[k];
  if (c === 'T' && tele && tele.active) {
    sfx('teleport');
    G.effects.push({ spr: 'sparkle', x: p.x + 0.5, y: p.y + 0.5, ttl: 6 });
    const to = tele.to;
    if (to.level !== undefined && to.level !== lv.index) { changeLevelFn(to.level, to.x, to.y, to.dir ?? p.dir); return; }
    p.x = to.x; p.y = to.y; if (to.dir !== undefined) p.dir = to.dir;
    if (to.msg) msg(to.msg, 'story');
    refreshPlates(lv);
    checkPartyCell();
    return;
  }
  const st = lv.stairs[k];
  if (st) {
    sfx('stairs');
    changeLevelFn(st.to.level, st.to.x, st.to.y, st.to.dir ?? p.dir);
    return;
  }
  const z = lv.zones[k];
  if (z && !(z.once !== false && z.fired)) {
    z.fired = true;
    msg(z.text, 'story');
    if (z.actions) runActions(lv, z.actions);
  }
  refreshPlates(lv);
}

// ---------- kliknutí na dekoraci ve zdi ----------
export function decorTexName(dec) {
  switch (dec.type) {
    case 'lever': return dec.state ? 'lever_down' : 'lever_up';
    case 'button': return dec.pressT > 0 ? 'button_pressed' : 'button';
    case 'keyhole': return dec.state ? 'keyhole_used' : 'keyhole';
    case 'sconce': return dec.state ? 'sconce_empty' : 'sconce';
    case 'shrine': case 'altar': return 'altar';
    default: return dec.type;
  }
}

export function clickDecor(dec, item = null) {
  const lv = L();
  const held = G.held;
  switch (dec.type) {
    case 'lever':
      dec.state = !dec.state;
      sfx('lever');
      runActions(lv, dec.state ? (dec.onDown || dec.actions) : (dec.onUp || dec.actions));
      return;
    case 'button':
      dec.pressT = 3;
      sfx('click');
      if (dec.once && dec.fired) { msg('Tlačítko už nic nedělá.'); return; }
      dec.fired = true;
      runActions(lv, dec.actions);
      return;
    case 'plaque':
      msg('Nápis ve zdi: „' + dec.text + '“', 'story');
      return;
    case 'crack':
      msg(dec.text || 'Ve zdi je hluboká trhlina. Cítíte z ní průvan.');
      return;
    case 'alcove':
      if (held) {
        dec.items.push(held); G.held = null; sfx('drop');
        if (dec.want && held.t === dec.want && !dec.fired) { dec.fired = true; runActions(lv, dec.actions); }
      } else if (dec.items.length) {
        const i = item ? dec.items.indexOf(item) : -1;
        G.held = i >= 0 ? dec.items.splice(i, 1)[0] : dec.items.pop(); sfx('pickup');
        msg('Vzali jste: ' + itemName(G.held) + '.');
        if (dec.want && dec.onTake && !dec.items.some((i) => i.t === dec.want)) runActions(lv, dec.onTake);
      } else msg('Výklenek je prázdný.');
      G.dirty = true;
      return;
    case 'keyhole':
      if (dec.state) { msg('Zámek je už odemčený.'); return; }
      if (held && held.t === dec.key) {
        G.held = null; dec.state = true; sfx('unlock');
        msg('Klíč zapadl a zámek cvakl.', 'good');
        runActions(lv, dec.actions);
      } else if (held && ITEMS[held.t].kind === 'key') msg('Tento klíč do zámku nepasuje.');
      else msg(`Zámek. Potřebujete: ${ITEMS[dec.key].name.toLowerCase()}.`);
      G.dirty = true;
      return;
    case 'fountain':
      if (held && held.t === 'waterskin') { held.charges = ITEMS.waterskin.charges; msg('Naplnili jste měch vodou.'); sfx('drink'); }
      else if (!held) { for (const m of alive()) m.water = 100; msg('Napili jste se z pramene.', 'good'); sfx('drink'); }
      else msg('Voda z pramene stéká po předmětu.');
      G.dirty = true;
      return;
    case 'firebowl':
      msg(dec.text || 'Železný koš se žhavými uhlíky. Plameny tančí a vrhají stíny.');
      return;
    case 'shrine': {
      // jediný hrdina: svatyně uzdraví (dřív oživovala padlé členy družiny)
      const hurt = alive().filter((m) => m.hp < m.maxHp * 0.95);
      if (!hurt.length) { msg('Oltář tiše září. Teď jeho pomoc nepotřebujete.'); return; }
      if ((dec.uses ?? 2) <= 0) { msg('Oltář pohasl a jeho síla je vyčerpaná.'); return; }
      dec.uses = (dec.uses ?? 2) - 1;
      for (const m of hurt) { m.hp = m.maxHp; m.st = m.maxSt; }
      msg('Teplé světlo oltáře zacelilo vaše rány.', 'good');
      sfx('heal');
      G.dirty = true;
      return;
    }
    case 'altar':
      if (held && held.t === 'crystal') {
        G.held = null; sfx('teleport');
        runActions(lv, dec.actions);
      } else msg(dec.text || 'Na oltáři je prohlubeň ve tvaru krystalu.');
      return;
  }
}
