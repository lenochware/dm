// Uživatelské rozhraní: karty družiny, inventář, akce, runy, minimapa, zprávy
import { G, L, msg, onMsg } from './state.js';
import { ITEMS, iconURL, itemName, makeItem } from './items.js';
import { SKILLS, SLOT_NAMES, PACK_SIZE, alive, armorOf, load, maxLoad, maxMana, skillLevel, xpForLevel, useConsumable } from './party.js';
import { ACTIONS, actionsFor, performAction, throwItem } from './combat.js';
import { POWER, ELEMENT, FORM, SPELLS, castSpell, learnSpells, spellLabel } from './magic.js';
import { pickAt, VW, VH } from './renderer.js';
import { clickDecor, clickProp, setDoor, refreshPlates } from './mechanisms.js';
import { addFloorItem, takeFloorItem, charAt, isPassable, propAt } from './map.js';
import { DX, DY, key } from './util.js';
import { sfx } from './audio.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

let invMember = -1;      // otevřený inventář (index) nebo -1
let caster = 0;
const runes = { power: null, element: null, form: null };
let cards = [];
let mapVisible = true;

export function isInventoryOpen() { return invMember >= 0; }

// ---------- portréty ----------
function drawPortrait(c, m) {
  const x = c.getContext('2d');
  const f = m.face;
  x.clearRect(0, 0, 48, 48);
  const bg = x.createLinearGradient(0, 0, 0, 48);
  bg.addColorStop(0, '#2c2620'); bg.addColorStop(1, '#14110e');
  x.fillStyle = bg; x.fillRect(0, 0, 48, 48);
  const tunic = { 'Válečník': '#6a3a2a', 'Zvědka': '#3a5a32', 'Mystik': '#3a3a6a', 'Léčitelka': '#c8c0a8' }[m.cls] || '#555';
  x.fillStyle = tunic; x.beginPath(); x.ellipse(24, 50, 20, 12, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = f.skin; x.fillRect(20, 32, 8, 7);
  if (f.long) { x.fillStyle = f.hair; x.fillRect(12, 16, 24, 24); }
  if (f.braid) { x.fillStyle = f.hair; x.fillRect(31, 22, 5, 18); x.fillStyle = '#6a3014'; x.fillRect(31, 38, 5, 2); }
  x.fillStyle = f.skin; x.beginPath(); x.ellipse(24, 22, 10, 12, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = f.hair;
  x.beginPath(); x.ellipse(24, 14, 11, 7, 0, Math.PI, 0); x.fill();
  x.fillRect(13, 13, 3, 8); x.fillRect(32, 13, 3, 8);
  if (f.bun) { x.beginPath(); x.arc(24, 7, 5, 0, Math.PI * 2); x.fill(); }
  if (f.beard) { x.beginPath(); x.ellipse(24, 29, 9, 7, 0, 0, Math.PI); x.fill(); x.fillRect(15, 25, 18, 5); }
  // oči a obočí
  x.fillStyle = '#f0e8e0'; x.fillRect(18, 20, 5, 3); x.fillRect(26, 20, 5, 3);
  x.fillStyle = f.eyes; x.fillRect(20, 20, 2, 3); x.fillRect(28, 20, 2, 3);
  x.fillStyle = f.hair; x.fillRect(17, 18, 6, 1); x.fillRect(26, 18, 6, 1);
  x.fillStyle = '#7a4a3a'; x.fillRect(23, 23, 2, 4);
  if (!f.beard) { x.fillStyle = '#8a3a3a'; x.fillRect(21, 29, 7, 1); }
  if (f.scar) { x.strokeStyle = '#9a4a4a'; x.lineWidth = 1; x.beginPath(); x.moveTo(29, 16); x.lineTo(33, 26); x.stroke(); }
  if (m.dead) {
    x.fillStyle = 'rgba(10,8,8,0.82)'; x.fillRect(0, 0, 48, 48);
    x.fillStyle = '#d8d0bc'; x.beginPath(); x.arc(24, 20, 10, 0, Math.PI * 2); x.fill(); x.fillRect(18, 26, 12, 8);
    x.fillStyle = '#111'; x.fillRect(18, 17, 5, 5); x.fillRect(26, 17, 5, 5); x.fillRect(23, 24, 2, 3);
  }
}

// ---------- sloty ----------
function slotInner(it) {
  if (!it) return '';
  return `<img src="${iconURL(it)}" alt="" draggable="false">` + (it.count > 1 ? `<b>${it.count}</b>` : '');
}

function slotAllowed(slot, it) {
  if (!it || slot === 'handR' || slot === 'handL' || slot === 'pack') return true;
  return ITEMS[it.t].slot === slot;
}

function clickSlot(mi, slot, idx) {
  const m = G.party.members[mi];
  const cur = slot === 'pack' ? m.pack[idx] : m.slots[slot];
  const held = G.held;
  if (!held && !cur) return;
  if (held && !slotAllowed(slot, held)) { msg(`${itemName(held)} se na toto místo nedá obléct.`); return; }
  if (held && cur && held.t === cur.t && held.count && cur.count) {
    cur.count += held.count; G.held = null;
  } else {
    if (slot === 'pack') m.pack[idx] = held; else m.slots[slot] = held;
    G.held = cur;
  }
  sfx(G.held ? 'pickup' : 'drop');
  G.dirty = true;
}

// ---------- stavba UI ----------
export function buildUI(handlers) {
  const party = $('#party');
  party.innerHTML = '';
  cards = [];
  for (let i = 0; i < 4; i++) {
    const c = el('div', 'member');
    c.innerHTML = `
      <canvas class="portrait" width="48" height="48" title="Otevřít inventář"></canvas>
      <div class="info">
        <div class="name"><span class="nm"></span><button class="swap" title="Prohodit s postavou v druhé řadě">⇅</button></div>
        <div class="bar hp" title="Zdraví"><i></i><span></span></div>
        <div class="bar st" title="Výdrž"><i></i><span></span></div>
        <div class="bar mp" title="Mana"><i></i><span></span></div>
      </div>
      <div class="hands">
        <div class="slot hand" data-slot="handL" title="Levá ruka"></div>
        <div class="slot hand" data-slot="handR" title="Pravá ruka (akce)"></div>
      </div>
      <div class="cool"><i></i></div>
      <div class="dmg"></div>`;
    c.querySelector('.portrait').addEventListener('click', () => {
      if (G.held && !G.party.members[i].dead) { feedMember(i); return; }
      toggleInventory(i);
    });
    c.querySelector('.swap').addEventListener('click', (e) => { e.stopPropagation(); swapMembers(i, i ^ 2); });
    c.querySelectorAll('.hand').forEach((h) => h.addEventListener('click', () => clickSlot(i, h.dataset.slot)));
    party.appendChild(c);
    cards.push({ root: c, cache: {} });
  }

  // runový panel
  const mg = $('#magic');
  mg.innerHTML = `
    <div class="ptitle">Runy</div>
    <div class="casters"></div>
    <div class="runerow" data-row="power"></div>
    <div class="runerow" data-row="element"></div>
    <div class="runerow" data-row="form"></div>
    <div class="spellline"><span class="spelltxt">—</span><button class="cast">Seslat</button><button class="clear" title="Smazat runy">×</button></div>
    <details class="known"><summary>Známá kouzla</summary><div class="knownlist"></div></details>`;
  const mk = (row, arr) => {
    const r = mg.querySelector(`[data-row="${row}"]`);
    arr.forEach((rn, idx) => {
      const b = el('button', 'rune', rn.name);
      b.title = rn.hint;
      b.addEventListener('click', () => { runes[row] = row === 'power' ? idx : rn.id; refreshMagic(); });
      r.appendChild(b);
    });
  };
  mk('power', POWER); mk('element', ELEMENT); mk('form', FORM);
  mg.querySelector('.cast').addEventListener('click', () => doCast());
  mg.querySelector('.clear').addEventListener('click', () => { runes.power = runes.element = runes.form = null; refreshMagic(); });

  // pohybový panel
  const mv = $('#moves');
  const pad = [['↶', 'turnL', 'Otočit doleva (Q)'], ['↑', 'fwd', 'Vpřed (W)'], ['↷', 'turnR', 'Otočit doprava (E)'],
    ['←', 'left', 'Úkrok vlevo (A)'], ['↓', 'back', 'Couvnout (S)'], ['→', 'right', 'Úkrok vpravo (D)']];
  mv.innerHTML = '';
  for (const [t, a, title] of pad) {
    const b = el('button', 'mv', t); b.title = title;
    b.addEventListener('click', () => handlers.move(a));
    mv.appendChild(b);
  }

  // klikání do pohledu – 2D i 3D plátno mají stejné promítání,
  // takže obě používají mapu objektů softwarového rendereru
  for (const view of [$('#view'), $('#view3d')]) {
    view.addEventListener('click', (e) => {
      const r = view.getBoundingClientRect();
      onViewClick((e.clientX - r.left) / r.width * VW, (e.clientY - r.top) / r.height * VH);
    });
    view.addEventListener('contextmenu', (e) => e.preventDefault());
    view.addEventListener('mousemove', (e) => {
      const r = view.getBoundingClientRect();
      const hit = pickAt((e.clientX - r.left) / r.width * VW, (e.clientY - r.top) / r.height * VH);
      view.style.cursor = hit && hit.kind !== 'floor' ? 'pointer' : G.held ? 'none' : 'crosshair';
    });
  }

  // kurzor s drženým předmětem
  const cur = $('#cursor');
  document.addEventListener('mousemove', (e) => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; });

  onMsg(() => renderLog());
  renderLog();
  refreshMagic();
}

function swapMembers(a, b) {
  const ms = G.party.members;
  [ms[a], ms[b]] = [ms[b], ms[a]];
  if (invMember === a) invMember = b; else if (invMember === b) invMember = a;
  for (const c of cards) c.cache = {};
  msg(`${ms[b].name} a ${ms[a].name} si vyměnili místa.`);
  G.dirty = true;
}

function feedMember(i) {
  const m = G.party.members[i];
  const r = useConsumable(m, G.held);
  if (r === 'consume') G.held = null;
  else if (r === 'flask') G.held = makeItem('flask');
  else if (!r && G.held) msg(`${itemName(G.held)} se nedá sníst ani vypít.`);
  G.dirty = true;
}

// ---------- 3D pohled ----------
function leader() { return G.party.members.find((m) => !m.dead); }

function onViewClick(vx, vy) {
  if (!G.started || G.over || G.won) return;
  if (invMember >= 0) { toggleInventory(invMember); return; }
  G.resting = false;
  const hit = pickAt(vx, vy);
  const lv = L();
  if (hit && hit.kind === 'decor') { clickDecor(hit.dec); G.dirty = true; return; }
  // nábytek: klik na něj i na předměty na něm
  const prop = hit && (hit.kind === 'prop' ? hit.prop : (hit.kind === 'items' || hit.kind === 'floor') && !hit.own ? propAt(lv, hit.x, hit.y) : null);
  if (prop) { clickProp(prop); return; }
  if (hit && hit.kind === 'door') {
    const d = hit.door;
    if (d.button) { setDoor(d, d.target ? 0 : 1); sfx('click'); }
    else if (G.held) throwHeld();
    else msg(d.type === 'rune' ? 'Runové dveře se nehnou. Otevírá je něco jiného.' : 'Dveře nemají kliku. Otevírá je nějaký mechanismus.');
    return;
  }
  if (G.held) {
    if (hit && (hit.kind === 'floor' || hit.kind === 'items') && vy > VH * 0.55) {
      addFloorItem(lv, hit.x, hit.y, G.held);
      G.held = null; sfx('drop'); refreshPlates(lv); G.dirty = true;
      return;
    }
    throwHeld();
    return;
  }
  if (hit && hit.kind === 'items') {
    const it = takeFloorItem(lv, hit.x, hit.y);
    if (it) {
      G.held = it; sfx('pickup');
      msg('Vzali jste: ' + itemName(it) + (it.t === 'scroll' ? ' (přečtete ho v inventáři přes oko)' : '') + '.');
      refreshPlates(lv); G.dirty = true;
    }
  }
}

function throwHeld() {
  const m = leader();
  if (!m) return;
  const it = G.held; G.held = null;
  throwItem(m, it);
  G.dirty = true;
}

// ---------- inventář ----------
export function toggleInventory(i) {
  if (i == null || invMember === i) invMember = -1;
  else invMember = i;
  renderInventory();
}

function renderInventory() {
  const box = $('#inv');
  if (invMember < 0) { box.hidden = true; box.innerHTML = ''; return; }
  const m = G.party.members[invMember];
  box.hidden = false;
  const skills = Object.keys(SKILLS).map((s) => {
    const lvl = skillLevel(m, s);
    const a = xpForLevel(lvl), b = xpForLevel(lvl + 1);
    const pr = b > a ? Math.min(1, (m.skills[s] - a) / (b - a)) : 1;
    return `<div class="sk"><span>${SKILLS[s]}</span><b>${lvl}</b><i style="width:${(pr * 100).toFixed(0)}%"></i></div>`;
  }).join('');
  const ld = load(m), ml = maxLoad(m);
  box.innerHTML = `
    <div class="invtabs">${G.party.members.map((mm, k) => `<button data-k="${k}" class="${k === invMember ? 'on' : ''}">${mm.name}</button>`).join('')}<button class="close" title="Zavřít (Esc)">✕</button></div>
    <div class="invbody">
      <div class="stats">
        <canvas class="bigp" width="48" height="48"></canvas>
        <div class="who"><b>${m.name}</b><br><small>${m.cls}${m.dead ? ' – mrtvý' : ''}</small></div>
        <table>
          <tr><td>Zdraví</td><td>${Math.ceil(m.hp)} / ${m.maxHp}</td></tr>
          <tr><td>Výdrž</td><td>${Math.floor(m.st)} / ${m.maxSt}</td></tr>
          <tr><td>Mana</td><td>${Math.floor(m.mana)} / ${maxMana(m)}</td></tr>
          <tr><td>Síla / Obratnost</td><td>${m.str} / ${m.dex}</td></tr>
          <tr><td>Moudrost / Vitalita</td><td>${m.wis} / ${m.vit}</td></tr>
          <tr><td>Zbroj</td><td>${armorOf(m)}</td></tr>
          <tr><td>Náklad</td><td class="${ld > ml ? 'over' : ''}">${ld.toFixed(1)} / ${ml.toFixed(0)} kg</td></tr>
        </table>
        <div class="needs">
          <div class="bar food" title="Jídlo"><i style="width:${m.food}%"></i><span>Jídlo</span></div>
          <div class="bar water" title="Voda"><i style="width:${m.water}%"></i><span>Voda</span></div>
        </div>
        <div class="skills">${skills}</div>
      </div>
      <div class="equip">
        ${['head', 'neck', 'handL', 'body', 'handR', 'legs', 'feet'].map((s) => `<div class="eq eq-${s}"><div class="slot" data-slot="${s}" title="${SLOT_NAMES[s]}">${slotInner(m.slots[s])}</div><small>${SLOT_NAMES[s]}</small></div>`).join('')}
        <div class="eq eq-mouth"><div class="slot mouth" title="Ústa – přiložte jídlo, pití nebo lektvar">👄</div><small>Ústa</small></div>
        <div class="eq eq-eye"><div class="slot eye" title="Oko – přiložte předmět k prozkoumání nebo svitek ke čtení">👁</div><small>Prozkoumat</small></div>
      </div>
      <div class="pack">
        <div class="ptitle">Batoh</div>
        <div class="packgrid">${m.pack.map((it, k) => `<div class="slot" data-pack="${k}">${slotInner(it)}</div>`).join('')}</div>
        <div class="desc"></div>
      </div>
    </div>`;
  drawPortrait(box.querySelector('.bigp'), m);
  box.querySelectorAll('.invtabs [data-k]').forEach((b) => b.addEventListener('click', () => { invMember = +b.dataset.k; renderInventory(); }));
  box.querySelector('.close').addEventListener('click', () => toggleInventory(-1));
  box.querySelectorAll('.equip [data-slot]').forEach((s) => s.addEventListener('click', () => { clickSlot(invMember, s.dataset.slot); }));
  box.querySelectorAll('[data-pack]').forEach((s) => s.addEventListener('click', () => { clickSlot(invMember, 'pack', +s.dataset.pack); }));
  box.querySelectorAll('.slot').forEach((s) => s.addEventListener('mouseenter', () => {
    let it = null;
    if (s.dataset.slot) it = m.slots[s.dataset.slot];
    else if (s.dataset.pack) it = m.pack[+s.dataset.pack];
    box.querySelector('.desc').textContent = it ? describe(it) : '';
  }));
  box.querySelector('.mouth').addEventListener('click', () => { if (G.held) feedMember(invMember); else msg('Přiložte k ústům jídlo nebo pití.'); });
  box.querySelector('.eye').addEventListener('click', () => {
    if (!G.held) { msg('Přiložte k oku předmět, který chcete prozkoumat.'); return; }
    if (G.held.t === 'scroll') readScroll(G.held);
    else box.querySelector('.desc').textContent = describe(G.held);
  });
}

function describe(it) {
  const d = ITEMS[it.t];
  const parts = [itemName(it), `${(d.weight * (it.count || 1)).toFixed(1)} kg`];
  if (d.dmg && d.kind === 'weapon') parts.push(`zranění ${d.dmg[0]}–${d.dmg[1]}`);
  if (d.armor) parts.push(`zbroj +${d.armor}`);
  if (d.manaBonus) parts.push(`mana +${d.manaBonus}`);
  if (d.food) parts.push(`sytost +${d.food}`);
  if (it.t === 'torch') parts.push(`hoří ještě ${Math.ceil((it.fuel || 0) / 6 / 60 * 10) / 10} min`);
  if (d.actions) parts.push('akce: ' + d.actions.map((a) => ACTIONS[a].name).join(', '));
  return parts.join(' · ');
}

export function readScroll(it) {
  const box = $('#scroll');
  box.hidden = false;
  box.querySelector('.txt').textContent = it.text || 'Svitek je prázdný.';
  if (it.learns) learnSpells(it.learns);
  sfx('pickup');
}

// ---------- magie ----------
function doCast() {
  if (castSpell(caster, runes)) { runes.power = runes.element = runes.form = null; }
  refreshMagic();
}

function refreshMagic() {
  const mg = $('#magic');
  const cs = mg.querySelector('.casters');
  cs.innerHTML = '';
  G.party?.members.forEach((m, i) => {
    const b = el('button', i === caster ? 'on' : '', m.name);
    b.disabled = m.dead;
    b.addEventListener('click', () => { caster = i; refreshMagic(); });
    cs.appendChild(b);
  });
  mg.querySelectorAll('[data-row="power"] .rune').forEach((b, i) => b.classList.toggle('on', runes.power === i));
  mg.querySelectorAll('[data-row="element"] .rune').forEach((b, i) => b.classList.toggle('on', runes.element === ELEMENT[i].id));
  mg.querySelectorAll('[data-row="form"] .rune').forEach((b, i) => b.classList.toggle('on', runes.form === FORM[i].id));
  const seq = [runes.power != null ? POWER[runes.power].name : '·', runes.element || '·', runes.form || '·'].join(' ');
  const code = (runes.element || '') + (runes.form || '');
  const sp = SPELLS[code];
  let label = seq;
  if (runes.power != null && runes.element && runes.form) {
    const known = G.knownSpells.includes(code);
    const cost = (sp ? sp.cost : 2) * (runes.power + 1);
    label += ` → ${known ? sp.name : '???'} (${cost} many)`;
  }
  mg.querySelector('.spelltxt').textContent = label;
  mg.querySelector('.knownlist').innerHTML = G.knownSpells.length ? G.knownSpells.map((s) => `<div>${spellLabel(s)}</div>`).join('') : '<div>Zatím žádná.</div>';
}

// ---------- akce zbraní ----------
function renderActions() {
  const box = $('#actions');
  box.innerHTML = '<div class="ptitle">Akce</div>';
  G.party.members.forEach((m, i) => {
    const row = el('div', 'arow' + (m.dead ? ' dead' : ''));
    const wpn = m.slots.handR;
    row.innerHTML = `<span class="an">${m.name}</span><span class="ai">${wpn ? `<img src="${iconURL(wpn)}">` : '✊'}</span>`;
    if (!m.dead) {
      for (const a of actionsFor(m)) {
        const b = el('button', 'act', ACTIONS[a].name);
        b.dataset.i = i; b.dataset.a = a;
        b.addEventListener('click', () => performAction(i, a));
        row.appendChild(b);
      }
    }
    box.appendChild(row);
  });
}

// ---------- obnova karet ----------
function setBar(c, sel, v, max, key) {
  const pct = Math.max(0, Math.min(100, v / max * 100));
  const k = sel + Math.round(pct) + '|' + Math.floor(v);
  if (c.cache[sel] === k) return;
  c.cache[sel] = k;
  const b = c.root.querySelector(sel);
  b.querySelector('i').style.width = pct + '%';
  b.querySelector('span').textContent = `${Math.max(0, Math.floor(v))}`;
}

let lastActionsKey = '';
export function refreshUI() {
  if (!G.party) return;
  G.party.members.forEach((m, i) => {
    const c = cards[i];
    const r = c.root;
    const nameKey = m.name + m.dead + (i < 2 ? 'F' : 'B');
    if (c.cache.name !== nameKey) {
      c.cache.name = nameKey;
      r.querySelector('.nm').textContent = `${m.name} · ${i < 2 ? 'vpředu' : 'vzadu'}`;
      drawPortrait(r.querySelector('.portrait'), m);
      r.classList.toggle('dead', m.dead);
    }
    setBar(c, '.hp', m.hp, m.maxHp);
    setBar(c, '.st', m.st, m.maxSt);
    setBar(c, '.mp', m.mana, Math.max(1, maxMana(m)));
    for (const s of ['handL', 'handR']) {
      const it = m.slots[s];
      const k = it ? it.id + ':' + (it.count || 0) + ':' + (it.fuel > 0) + ':' + it.t : '';
      if (c.cache[s] !== k) { c.cache[s] = k; r.querySelector(`[data-slot="${s}"]`).innerHTML = slotInner(it); }
    }
    const cool = m.cd > 0 ? m.cd / Math.max(1, m.cdMax) : 0;
    r.querySelector('.cool i').style.width = (cool * 100) + '%';
    const dmg = r.querySelector('.dmg');
    if (m.flash > 0) { dmg.textContent = m.lastDmg; dmg.style.opacity = 1; r.classList.add('hit'); }
    else { dmg.style.opacity = 0; r.classList.remove('hit'); }
  });
  // akce – překreslit jen při změně výbavy/smrti
  const ak = G.party.members.map((m) => m.name + m.dead + (m.slots.handR ? m.slots.handR.t : '-')).join('|');
  if (ak !== lastActionsKey) { lastActionsKey = ak; renderActions(); }
  document.querySelectorAll('#actions .act').forEach((b) => { b.disabled = G.party.members[+b.dataset.i].cd > 0; });

  const cur = $('#cursor');
  if (G.held) {
    const u = iconURL(G.held);
    if (cur.dataset.u !== u) { cur.dataset.u = u; cur.src = u; }
    cur.hidden = false;
  } else cur.hidden = true;

  if (G.dirty) {
    G.dirty = false;
    if (invMember >= 0) renderInventory();
    refreshMagic();
    const st = [];
    if (G.resting) st.push('Odpočíváte…');
    if (G.magicLightT > 0) st.push('✦ Světlo');
    if (G.shieldT > 0) st.push('◈ Kamenná kůže');
    $('#status').textContent = st.join('   ');
    $('#heldname').textContent = G.held ? 'V ruce: ' + itemName(G.held) : '';
  }
}

function renderLog() {
  const box = $('#log');
  const last = G.msgs.slice(-5);
  box.innerHTML = last.map((m, i) => `<div class="m ${m.cls} ${i < last.length - 2 ? 'old' : ''}">${escapeHtml(m.text)}</div>`).join('');
}
function escapeHtml(s) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- minimapa ----------
export function toggleMap() { mapVisible = !mapVisible; $('#minimap').hidden = !mapVisible; }

export function drawMinimap() {
  if (!mapVisible) return;
  const c = $('#minimap');
  const lv = L();
  const s = 6;
  if (c.width !== lv.w * s) { c.width = lv.w * s; c.height = lv.h * s; }
  const x = c.getContext('2d');
  x.fillStyle = '#0c0a08'; x.fillRect(0, 0, c.width, c.height);
  for (let yy = 0; yy < lv.h; yy++) for (let xx = 0; xx < lv.w; xx++) {
    if (!lv.explored[key(xx, yy)]) continue;
    const ch = charAt(lv, xx, yy);
    let col = '#5a5248';
    if (ch === '#' || ch === 'S' || ch === 'F' || ch === ' ') col = '#2a2520';
    else if (ch === 'D') col = '#8a5a2a';
    else if (ch === 'O') col = '#000';
    else if (ch === '<' || ch === '>') col = '#c8b060';
    else if (ch === 'T') col = '#4a8ad8';
    else if (ch === 'P') col = '#7a7060';
    x.fillStyle = col; x.fillRect(xx * s, yy * s, s - 1, s - 1);
  }
  const p = G.party;
  x.fillStyle = '#ffd84a';
  x.save(); x.translate(p.x * s + s / 2, p.y * s + s / 2); x.rotate(p.dir * Math.PI / 2);
  x.beginPath(); x.moveTo(0, -s / 2 - 1); x.lineTo(s / 2, s / 2); x.lineTo(-s / 2, s / 2); x.closePath(); x.fill();
  x.restore();
}

export function markExplored() {
  const lv = L(), p = G.party;
  const mark = (x, y) => { lv.explored[key(x, y)] = 1; };
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) mark(p.x + dx, p.y + dy);
  let x = p.x, y = p.y;
  for (let i = 0; i < 6; i++) {
    x += DX[p.dir]; y += DY[p.dir];
    mark(x, y);
    mark(x + DX[(p.dir + 1) & 3], y + DY[(p.dir + 1) & 3]);
    mark(x + DX[(p.dir + 3) & 3], y + DY[(p.dir + 3) & 3]);
    if (!isPassable(lv, x, y) && charAt(lv, x, y) !== 'D' && !propAt(lv, x, y)) break;
    if (charAt(lv, x, y) === 'D' && !isPassable(lv, x, y)) break;
  }
}

export function resetUIState() { invMember = -1; caster = 0; runes.power = runes.element = runes.form = null; lastActionsKey = ''; for (const c of cards) c.cache = {}; renderInventory(); }
