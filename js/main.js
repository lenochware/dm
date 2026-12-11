// Hlubiny Šedé věže – hlavní smyčka, vstup, přechody mezi patry
import { G, L, msg } from './state.js';
import { DX, DY, TICK_MS, turnLeft, turnRight, opposite, setNextId, key } from './util.js';
import { initTextures, loadBitmapTextures } from './textures.js';
import { initSprites } from './sprites.js';
import { fetchLevel, buildLevel, isPassable, monsterAt } from './map.js';
import { createParty, partySecond, partyLight, alive, maxLoad, load } from './party.js';
import { updateMonsters } from './monsters.js';
import { updateProjectiles, updateEffects } from './combat.js';
import { updateDoors, checkPartyCell, setChangeLevel, monsterMoved, refreshPlates, animateDoorVisuals, animatePropVisuals } from './mechanisms.js';
import { initRenderer, render } from './renderer.js';
import { init3D, render3D, has3D } from './renderer3d.js';
import { buildUI, refreshUI, drawMinimap, markExplored, toggleInventory, isInventoryOpen, toggleMap, resetUIState } from './ui.js';
import { initAudio, sfx, toggleMute } from './audio.js';
import { saveGame, loadGame, hasSave } from './save.js';

const LEVEL_FILES = ['data/levels/level1.json', 'data/levels/level2.json'];
let levelSrc = [];
let paused = false;

const $ = (s) => document.querySelector(s);

// ---------- nová hra / přechody ----------
function newGame() {
  setNextId(1);
  G.levels = levelSrc.map((s, i) => buildLevel(s, i));
  G.visited = levelSrc.map(() => false);
  const st = levelSrc[0].start;
  G.party = createParty(st.x, st.y, st.dir);
  Object.assign(G, { li: 0, held: null, tick: 0, projectiles: [], effects: [], msgs: [], magicLight: 0, magicLightT: 0,
    shield: 0, shieldT: 0, resting: false, over: false, won: false, knownSpells: [], dirty: true, started: true });
  resetUIState();
  enterLevel(0, true);
  msg('Je tu tma. Na zdi před vámi hoří pochodeň – dojděte k ní (W) a klikněte na ni.', 'story');
  hideOverlay();
}

function enterLevel(idx) {
  const first = !G.visited[idx];
  G.visited[idx] = true;
  if (first) msg(levelSrc[idx].intro, 'story');
  else msg('Patro: ' + L().name);
  refreshPlates(L());
  markExplored();
  G.dirty = true;
}

function changeLevel(idx, x, y, dir, fell) {
  if (!G.levels[idx]) { msg('Dál už cesta nevede.'); return; }
  G.li = idx;
  const lv = L();
  const p = G.party;
  if (!isPassable(lv, x, y)) {
    // najdi nejbližší volné místo
    outer: for (let r = 1; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (isPassable(lv, x + dx, y + dy)) { x += dx; y += dy; break outer; }
    }
  }
  // nepřítel na místě příchodu ustoupí
  const m = monsterAt(lv, x, y);
  if (m) for (let d = 0; d < 4; d++) {
    const nx = x + DX[d], ny = y + DY[d];
    if (isPassable(lv, nx, ny) && !monsterAt(lv, nx, ny)) { m.x = nx; m.y = ny; break; }
  }
  p.x = x; p.y = y; p.dir = dir;
  G.projectiles = []; G.effects = [];
  enterLevel(idx);
  if (fell) msg('Dopadli jste tvrdě na kamennou zem.', 'bad');
}
setChangeLevel(changeLevel);

// ---------- pohyb ----------
let lastMove = 0;
function move(action) {
  if (!G.started || G.over || G.won || paused) return;
  const p = G.party;
  const now = performance.now();
  if (action === 'turnL' || action === 'turnR') {
    if (now - lastMove < 110) return;
    lastMove = now;
    p.dir = action === 'turnL' ? turnLeft(p.dir) : turnRight(p.dir);
    markExplored(); G.dirty = true;
    return;
  }
  const overloaded = alive().some((m) => load(m) > maxLoad(m));
  if (now - lastMove < (overloaded ? 480 : 230)) return;
  const d = { fwd: p.dir, back: opposite(p.dir), left: turnLeft(p.dir), right: turnRight(p.dir) }[action];
  const nx = p.x + DX[d], ny = p.y + DY[d];
  lastMove = now;
  G.resting = false;
  if (!isPassable(L(), nx, ny) || monsterAt(L(), nx, ny)) { sfx('bump'); return; }
  p.x = nx; p.y = ny;
  sfx('step');
  for (const m of alive()) m.st = Math.max(0, m.st - (overloaded ? 0.6 : 0.08));
  markExplored();
  checkPartyCell();
  if (G.li === L().index) markExplored();
  G.dirty = true;
}

// ---------- hlavní smyčka ----------
let acc = 0, last = performance.now(), torchLight = 0, wasOver = false, wasWon = false;

function tick() {
  G.tick++;
  for (const m of G.party.members) {
    if (m.cd > 0) m.cd--;
    if (m.flash > 0) m.flash--;
    if (m.guardT > 0) m.guardT--;
  }
  if (G.magicLightT > 0 && --G.magicLightT === 0) { G.magicLight = 0; msg('Kouzelné světlo pohaslo.'); G.dirty = true; }
  if (G.shieldT > 0 && --G.shieldT === 0) { G.shield = 0; msg('Kamenná kůže opadla.'); G.dirty = true; }
  updateDoors();
  updateMonsters(monsterMoved);
  updateProjectiles();
  updateEffects();
  torchLight = partyLight(true);
  if (G.tick % 6 === 0) partySecond();
  if (G.resting && L().monsters.some((m) => m.hunting && Math.abs(m.x - G.party.x) + Math.abs(m.y - G.party.y) <= 4)) {
    G.resting = false; msg('Odpočinek přerušilo nebezpečí!', 'bad'); G.dirty = true;
  }
  if (G.tick % 50 === 0 && Math.random() < 0.3) sfx('drip');
}

function frame(now) {
  const dt = Math.min(250, now - last);
  last = now;
  if (G.started && !paused && !G.over && !G.won) {
    acc += dt * (G.resting ? 4 : 1);
    while (acc >= TICK_MS) { acc -= TICK_MS; tick(); }
  }
  if (G.started) {
    const light = Math.min(1.2, torchLight + G.magicLight);
    // softwarový renderer běží vždy – v 3D režimu skrytě kvůli mapě klikatelných objektů
    const alpha = Math.min(1, acc / TICK_MS);
    animateDoorVisuals(paused ? 0 : dt);
    animatePropVisuals(paused ? 0 : dt);
    render(alpha, light);
    if (use3D) render3D(light, alpha);
    refreshUI();
    drawMinimap();
    $('#viewwrap').classList.toggle('resting', G.resting);
  }
  if (G.over && !wasOver) { wasOver = true; showOverlay('over'); }
  if (G.won && !wasWon) { wasWon = true; sfx('win'); showOverlay('won'); }
  if (!G.over) wasOver = false;
  if (!G.won) wasWon = false;
  requestAnimationFrame(frame);
}

// ---------- překryvné obrazovky ----------
function showOverlay(kind) {
  const o = $('#overlay');
  o.hidden = false;
  const cont = hasSave() ? '<button data-a="load">Načíst uloženou hru</button>' : '';
  const resume = G.started && !G.over && !G.won ? '<button data-a="resume">Zpět do hry</button>' : '';
  if (kind === 'title') {
    paused = G.started;
    o.innerHTML = `<div class="ov"><h1>Hlubiny Šedé věže</h1>
      <p>Real-time dungeon pro čtyřčlennou družinu. Sestupte do sklepení, najděte Hvězdný krystal a vraťte ho na oltář.</p>
      <div class="btns">${resume}<button data-a="new">Nová hra</button>${cont}</div>
      <div class="help"><b>Ovládání:</b> W/S vpřed a vzad, A/D úkrok, Q/E otočení (nebo šipky).<br>
      Klikáním v pohledu berete předměty, mačkáte tlačítka a páky. Předmět v ruce pokládáte kliknutím na podlahu, kliknutím výš ho hodíte.<br>
      Kliknutím na portrét (nebo 1–4) otevřete inventář. R odpočinek, M mapa, K uložit, L načíst.</div></div>`;
  } else if (kind === 'over') {
    o.innerHTML = `<div class="ov"><h1>Družina zahynula</h1><p>Tma v hlubinách je trpělivá.</p><div class="btns">${cont}<button data-a="new">Nová hra</button></div></div>`;
  } else if (kind === 'won') {
    o.innerHTML = `<div class="ov win"><h1>Hvězda se vrátila</h1><p>Krystal zazářil na oltáři a Šedá věž je znovu chráněna. Vaše družina vystoupala z hlubin jako hrdinové.</p><div class="btns"><button data-a="new">Hrát znovu</button></div></div>`;
  }
  o.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
    initAudio();
    if (b.dataset.a === 'new') newGame();
    if (b.dataset.a === 'load') doLoad();
    if (b.dataset.a === 'resume') hideOverlay();
  }));
}
function hideOverlay() { $('#overlay').hidden = true; paused = false; }

function doSave() {
  if (!G.started || G.over) return;
  msg(saveGame() ? 'Hra uložena.' : 'Uložení se nepovedlo.', 'good');
}
function doLoad() {
  if (loadGame()) { resetUIState(); hideOverlay(); msg('Hra načtena.', 'good'); markExplored(); }
  else msg('Žádná uložená hra.');
}

// ---------- klávesnice ----------
const KEYMAP = {
  KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', KeyD: 'right',
  KeyQ: 'turnL', ArrowLeft: 'turnL', KeyE: 'turnR', ArrowRight: 'turnR',
};
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  initAudio();
  if (!$('#scroll').hidden && (e.code === 'Escape' || e.code === 'Enter')) { $('#scroll').hidden = true; return; }
  if (KEYMAP[e.code]) { e.preventDefault(); move(KEYMAP[e.code]); return; }
  if (!G.started) return;
  if (/^Digit[1-4]$/.test(e.code)) toggleInventory(+e.code.slice(5) - 1);
  else if (e.code === 'Escape') { if (isInventoryOpen()) toggleInventory(-1); }
  else if (e.code === 'KeyR') toggleRest();
  else if (e.code === 'KeyM') toggleMap();
  else if (e.code === 'KeyV') toggleView();
  else if (e.code === 'KeyK') doSave();
  else if (e.code === 'KeyL') doLoad();
  else if (e.code === 'KeyP') { paused = !paused; msg(paused ? 'Pozastaveno (P pro pokračování).' : 'Pokračujete.'); }
});

// ---------- přepínání 2D / 3D pohledu ----------
const VIEW_PREF = 'hlubiny_view3d';
let use3D = false;
function setView3D(on) {
  use3D = on && has3D();
  $('#view').hidden = use3D;
  $('#view3d').hidden = !use3D;
  // pojistka i pro případ, že by se načetly starší styly
  $('#view').style.display = use3D ? 'none' : '';
  $('#view3d').style.display = use3D ? '' : 'none';
  $('#btn-3d').textContent = use3D ? 'Pohled: 3D' : 'Pohled: 2D';
  try { localStorage.setItem(VIEW_PREF, use3D ? '1' : '0'); } catch (e) { /* bez úložiště */ }
}
function toggleView() {
  if (!has3D()) { msg('Prohlížeč nepovolil WebGL, 3D pohled není k dispozici. Zkontrolujte hardwarovou akceleraci.', 'bad'); return; }
  setView3D(!use3D);
}

function toggleRest() {
  if (G.over) return;
  G.resting = !G.resting;
  msg(G.resting ? 'Družina odpočívá. Čas plyne rychleji.' : 'Družina vstává.');
  G.dirty = true;
}

// ---------- start ----------
async function boot() {
  initTextures();
  await loadBitmapTextures(); // volitelné bitmapy z textures/manifest.json, jinak zůstanou procedurální
  initSprites();
  initRenderer($('#view'));
  init3D($('#view3d'));
  let pref = false;
  try { pref = localStorage.getItem(VIEW_PREF) === '1'; } catch (e) { /* bez úložiště */ }
  setView3D(pref);
  if (!has3D()) {
    const b = $('#btn-3d');
    b.textContent = '3D nedostupné';
    b.title = 'Prohlížeč nepovolil WebGL (zkontrolujte hardwarovou akceleraci).';
  }
  try {
    levelSrc = await Promise.all(LEVEL_FILES.map(fetchLevel));
  } catch (e) {
    $('#overlay').innerHTML = `<div class="ov"><h1>Chyba</h1><p>Nepodařilo se načíst patra. Hru je potřeba spustit přes webový server (ne ze souboru).</p><pre>${e.message}</pre></div>`;
    return;
  }
  buildUI({ move });
  $('#btn-save').addEventListener('click', doSave);
  $('#btn-load').addEventListener('click', doLoad);
  $('#btn-3d').addEventListener('click', toggleView);
  $('#btn-rest').addEventListener('click', toggleRest);
  $('#btn-map').addEventListener('click', toggleMap);
  $('#btn-sound').addEventListener('click', (e) => { initAudio(); e.target.textContent = toggleMute() ? 'Zvuk: vyp' : 'Zvuk: zap'; });
  $('#btn-help').addEventListener('click', () => showOverlay('title'));
  $('#scroll').addEventListener('click', () => { $('#scroll').hidden = true; });
  document.addEventListener('pointerdown', initAudio, { once: true });
  showOverlay('title');
  window.__G = G; // pro ladění v konzoli
  requestAnimationFrame(frame);
}
// modul se vkládá z hlavičky stránky – počkej, až bude HTML celé načtené
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
