// Hlubiny Šedé věže – prototyp ve Phaseru 4 (World3D). Vstupní bod, scéna, pohyb a herní smyčka.
import Phaser from './lib/phaser.esm.min.js';
import { G, L, msg } from './state.js';
import { DX, DY, TICK_MS, turnLeft, turnRight, opposite, setNextId, rand } from './util.js';
import { initTextures, TEX } from './textures.js';
import { fetchLevel, buildLevel, isPassable, monsterAt, floorItems, addFloorItem, takeFloorItem } from './map.js';
import { createHero, partySecond, alive, maxLoad, load, damageMember } from './party.js';
import { ITEMS, itemName } from './items.js';
import { clickSlot, feedHeld, examineHeld, storeHeld, dropHeld } from './inventory.js';
import { updateEffects, updateProjectiles, performAction, actionsFor, throwItem } from './combat.js';
import { updateMonsters, monsterName, makeNoise } from './monsters.js';
import { updateDoors, checkPartyCell, setChangeLevel, refreshPlates, animateDoorVisuals, animatePropVisuals, clickDecor, clickProp, setDoor, monsterMoved, itemLanded } from './mechanisms.js';
import { initAudio, sfx } from './audio.js';
import { initSprites } from './sprites.js';
import { saveGame, loadGame, hasSave } from './save.js';
import { DungeonView, SIZE, EYE, cellX, cellZ, dirYaw } from './dungeon.js';
import { ActorView, floorItemPos } from './actors.js';
import { Hud, markExplored } from './hud.js';

// Tlačítko myši pro rozhlížení: 0 levé, 1 prostřední, 2 pravé.
// Pravé teď koliduje s gesty myši v prohlížeči (Foxy Gestures), proto prostřední.
export const LOOK_BUTTON = 1;

// test.json = testovací patro (schody dolů z první místnosti), pro ladění předmětů a mechanismů
const LEVEL_FILES = ['data/levels/level1.json', 'data/levels/level2.json', 'data/levels/test.json'];
// Pohyb kamery: nejvyšší rychlost (jednotky/s, 1 políčko = 2) a zrychlení, totéž pro otáčení
// (rad/s). Další krok smí začít, když do cíle zbývá NEXT_STEP_DIST – to je víc, než je brzdná
// dráha (v² / 2a ≈ 0,5), takže při držené klávese kamera vůbec nebrzdí a jde stálou rychlostí.
const WALK_SPEED = 8, WALK_SPEED_SLOW = 4, WALK_ACC = 65;
const TURN_SPEED = 9, TURN_ACC = 90;
const NEXT_STEP_DIST = 0.6, NEXT_TURN_ANGLE = 0.3;
// Držená klávesa opakuje pohyb až po REPEAT_DELAY ms (krátký stisk = vždy jen jeden krok).
// Po nárazu do zdi se další pohyb přijme až po BUMP_COOLDOWN ms.
const REPEAT_DELAY = 300, BUMP_SPEED = 3.2, BUMP_COOLDOWN = 350;
const LOOK_MAX_YAW = 2.0, LOOK_MAX_PITCH = 0.75;
const CAM_BACK = 0.55;
// ladicí klávesy (N = procházení zdmi) fungují jen s ?debug v adrese
const DEBUG = new URLSearchParams(location.search).has('debug');
// pád do jámy: propadnutí (s), volný pád (s), zrychlení (jednotky/s²), dopad (s) a jeho hloubka
const FALL_TIP = 0.1, FALL_TIME = 0.45, FALL_G = 22, LAND_TIME = 0.4, LAND_DIP = 0.5;

// Textury z ukázek Phaseru (textures/phaser-examples, mimo git). Když chybí, použije se procedurální.
const TEX_FILES = {
  wall: 'castle-wall', wall_moss: 'crypt-moss', wall_cave: 'castle-rock',
  floor: 'castle-flagstone', floor_cave: 'industrial-dirt',
  ceiling: 'castle-wood', ceiling_cave: 'crypt-ceiling',
  door: 'castle-door', door_iron: 'castle-gate', door_rune: 'crypt-door',
  rust: 'industrial-rust', marble: 'castle-marble', stone: 'crypt-stone',
};
const TEX_FALLBACK = {
  wall: 'wall', wall_moss: 'wall_moss', wall_cave: 'wall_cave', floor: 'floor', floor_cave: 'floor_cave',
  ceiling: 'ceiling', ceiling_cave: 'ceiling', door: 'door', door_iron: 'door_iron', door_rune: 'door_rune',
  rust: 'wood', marble: 'altar_stone', stone: 'altar_stone',
};

let levelSrc = [];

// směr pohledu 0–3 z (neomezeného) úhlu kamery
const yawDir = (y) => ((Math.round(-y / (Math.PI / 2)) % 4) + 4) % 4;

// Jeden krok pohybu k cíli s omezenou rychlostí a zrychlením (vektor libovolné délky,
// pro polohu [x, z], pro otáčení [úhel]). Rychlost se drží tak, aby se v cíli přesně zastavila.
function approach(pos, vel, target, vmax, acc, dt) {
  const n = pos.length;
  const d = target.map((t, i) => t - pos[i]);
  const dist = Math.hypot(...d);
  const want = Math.min(vmax, Math.sqrt(2 * acc * dist));
  const dv = d.map((di, i) => (dist > 1e-6 ? di / dist * want : 0) - vel[i]);
  const dvLen = Math.hypot(...dv), maxDv = acc * dt;
  const k = dvLen > maxDv ? maxDv / dvLen : 1;
  const v = vel.map((vi, i) => vi + dv[i] * k);
  // jedeme k cíli a v tomto snímku bychom ho dosáhli nebo přejeli: zastavit přesně v cíli
  const toward = v.reduce((s, vi, i) => s + vi * d[i], 0) > 0;
  if ((dist < 1e-4 && Math.hypot(...v) < 0.05) || (toward && Math.hypot(...v) * dt >= dist)) return [target.slice(), new Array(n).fill(0)];
  return [pos.map((pi, i) => pi + v[i] * dt), v];
}

function copyCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

// náhradní atlas částic: barevné záře v řadě
function makeFlares(scene) {
  const names = { blue: '#6aa0ff', green: '#7aff8a', red: '#ff6040', white: '#ffffff', yellow: '#ffd860' };
  const c = document.createElement('canvas');
  c.width = 128 * 5; c.height = 128;
  const x = c.getContext('2d');
  Object.values(names).forEach((col, i) => {
    const g = x.createRadialGradient(64 + i * 128, 64, 0, 64 + i * 128, 64, 62);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(i * 128, 0, 128, 128);
  });
  const tex = scene.textures.addCanvas('flares', c);
  Object.keys(names).forEach((n, i) => tex.add(n, 0, i * 128, 0, 128, 128));
}

class DungeonScene extends Phaser.Scene {
  constructor() { super('dungeon'); }

  preload() {
    this.missing = [];
    // index.html?proc = jen procedurální textury (pro srovnání, nebo když bitmapy nejsou k dispozici)
    if (new URLSearchParams(location.search).has('proc')) return;
    this.load.setPath('textures/phaser-examples/');
    for (const [k, f] of Object.entries(TEX_FILES)) this.load.image(k, f + '.png');
    this.load.atlas('flares', 'flares.png', 'flares.json');
    this.load.on('loaderror', (file) => this.missing.push(file.key));
  }

  create() {
    if (this.renderer.type !== Phaser.WEBGL) {
      this.add.text(400, 300, 'Prohlížeč nepovolil WebGL – 3D pohled nelze zobrazit.', { color: '#fff' }).setOrigin(0.5);
      return;
    }
    // chybějící bitmapy nahradí procedurální textury
    for (const k of Object.keys(TEX_FILES)) {
      if (!this.textures.exists(k)) this.textures.addCanvas(k, copyCanvas(TEX[TEX_FALLBACK[k]].canvas));
    }
    if (!this.textures.exists('flares')) makeFlares(this);
    if (this.missing.length) console.info('Procedurální náhrady za chybějící textury:', this.missing.join(', '));

    this.view = null;
    this.acc = 0;
    this.paused = true;
    this.cam = {};          // poloha kamery, cíl, rychlosti (nastaví snapCamera)
    this.pendingArrive = false;
    this.bumpUntil = 0;
    this.queued = null;
    this.look = { yaw: 0, pitch: 0, drag: false, lx: 0, ly: 0 };

    this.hud = new Hud(this, {
      hero: () => this.toggleInventory(),
      fullscreen: () => this.scale.toggleFullscreen(),
      overlay: (kind) => this.overlayClick(kind),
      slot: (id) => { if (!G.over) clickSlot(id); },
      special: (id) => {
        if (G.over || this.fall) return;
        if (id === 'mouth') feedHeld();
        else if (id === 'eye') this.hud.setExamined(examineHeld());
        else if (id === 'floor') dropHeld();
        else if (id === 'bag') { if (G.held) storeHeld(); else this.toggleInventory(); }
      },
      action: (i) => this.heroAction(i),
      canLoad: () => hasSave(),
    });
    this.setupInput();
    setChangeLevel((idx, x, y, dir, fell) => this.changeLevel(idx, x, y, dir, fell));
    this.newGame();
    this.hud.showOverlay('title');
    window.__G = G; // pro ladění v konzoli
    window.__scene = this;
  }

  // ---------- hra a patra ----------
  newGame() {
    setNextId(1);
    G.levels = levelSrc.map((s, i) => buildLevel(s, i));
    G.visited = levelSrc.map(() => false);
    const st = levelSrc[0].start;
    G.party = createHero(st.x, st.y, st.dir);
    Object.assign(G, { li: 0, held: null, tick: 0, projectiles: [], effects: [], msgs: [], magicLight: 0, magicLightT: 0,
      shield: 0, shieldT: 0, resting: false, over: false, won: false, knownSpells: [], dirty: true, started: true });
    this.hud.clearLog();
    this.overShown = this.wonShown = false;
    this.fall = null;
    this.enterLevel();
  }

  // ---------- uložení a nahrání (localStorage, jedna pozice) ----------
  saveNow() {
    if (!G.started || G.over || G.won || this.fall || this.hud.isOverlay()) return;
    if (saveGame()) msg('Hra uložena. (L – nahrát)', 'good');
    else msg('Hru se nepodařilo uložit.', 'bad');
  }

  // dosáhne hrdina na předmět ležící na zemi? Rozhoduje skutečná vzdálenost od středu jeho políčka
  // (i předmět v rohu sousedního políčka vedle toho před ním), ne jen „políčko před hrdinou“.
  reachItem(lv, x, y, it) {
    const p = G.party, dx = x - p.x, dy = y - p.y;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return false;
    // přes roh zdi se nesahá
    if (dx && dy && !isPassable(lv, p.x + dx, p.y) && !isPassable(lv, p.x, p.y + dy)) return false;
    const pos = floorItemPos(x, y, it, Math.max(0, floorItems(lv, x, y).indexOf(it)));
    return Math.hypot(pos.x - cellX(p.x), pos.z - cellZ(p.y)) <= SIZE * 1.3;
  }

  loadSaved() {
    if (this.fall) return;
    if (!hasSave()) { msg('Žádná uložená hra není.'); return; }
    if (!loadGame()) { msg('Uloženou hru se nepodařilo nahrát.', 'bad'); return; }
    // starší uložená hra nemusí mít patra přidaná později
    for (let i = G.levels.length; i < levelSrc.length; i++) G.levels.push(buildLevel(levelSrc[i], i));
    this.hud.hideOverlay();
    this.hud.toggleInventory(false);
    this.hud.toggleHelp(false);
    this.hud.clearLog();
    Object.assign(this, { paused: false, overShown: false, wonShown: false, fall: null, queued: null, acc: 0 });
    this.rebuildView();
    msg('Hra nahrána. Patro: ' + L().name, 'good');
  }

  enterLevel() {
    const idx = G.li;
    if (!G.visited[idx]) { G.visited[idx] = true; msg(levelSrc[idx].intro, 'story'); }
    else msg('Patro: ' + L().name);
    refreshPlates(L());
    this.rebuildView();
  }

  rebuildView() {
    if (this.view) this.view.destroy();
    this.view = new DungeonView(this, L());
    this.actors = new ActorView(this.view);
    this.snapCamera();
    markExplored();
    this.cameras.main.fadeIn(450, 0, 0, 0);
  }

  snapCamera() {
    const p = G.party;
    const x = cellX(p.x), z = cellZ(p.y), yaw = dirYaw(p.dir);
    Object.assign(this.cam, { x, z, yaw, tx: x, tz: z, tyaw: yaw, vx: 0, vz: 0, vyaw: 0, speed: WALK_SPEED });
    this.pendingArrive = false;
  }

  changeLevel(idx, x, y, dir, fell) {
    if (!G.levels[idx]) { msg('Dál už cesta nevede.'); return; }
    // pád do jámy: nejdřív animace pádu šachtou, patro se přepne až ve tmě (viz updateFall)
    if (fell && !this.fall) {
      this.fall = { t: 0, phase: 'fall', to: [idx, x, y, dir] };
      this.queued = null;
      return;
    }
    G.li = idx;
    const lv = L();
    if (!isPassable(lv, x, y)) {
      outer: for (let r = 1; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (isPassable(lv, x + dx, y + dy)) { x += dx; y += dy; break outer; }
      }
    }
    const p = G.party;
    p.x = x; p.y = y; p.dir = dir;
    G.projectiles = []; G.effects = [];
    // nepřítel na místě příchodu ustoupí na volné sousední pole
    const mon = monsterAt(lv, x, y);
    if (mon) {
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (isPassable(lv, nx, ny) && !monsterAt(lv, nx, ny)) { mon.x = nx; mon.y = ny; break; }
      }
    }
    this.enterLevel();
    if (fell) {
      msg('Dopadli jste tvrdě na kamennou zem.', 'bad');
      for (const m of alive()) damageMember(m, rand(3, 8));
    }
  }

  // Pád do jámy: propadnutí (náklon dolů), volný pád šachtou se ztmavnutím, přepnutí patra,
  // dopad (podlomení v kolenou, zatřesení, rudý záblesk). Vrací [posun výšky oka, náklon, třes].
  updateFall(delta) {
    const f = this.fall;
    if (!f) return [0, 0, 0];
    f.t += Math.min(delta, 50) / 1000;
    if (f.phase === 'fall') {
      const tilt = -0.18 * Math.min(1, f.t / FALL_TIP);
      const ft = Math.max(0, f.t - FALL_TIP);
      if (ft > 0 && !f.fading) { f.fading = true; this.cameras.main.fadeOut(FALL_TIME * 700, 0, 0, 0); }
      if (ft >= FALL_TIME) {
        f.phase = 'land'; f.t = 0;
        this.changeLevel(...f.to, true);
        this.cameras.main.flash(260, 110, 0, 0);
        return [-LAND_DIP, 0, 0];
      }
      return [-0.5 * FALL_G * ft * ft, tilt, 0];
    }
    // dopad: rychle dolů, pomalu zpět nahoru
    const k = f.t / LAND_TIME;
    if (k >= 1) { this.fall = null; return [0, 0, 0]; }
    const dip = k < 0.15 ? 1 : Math.pow(1 - (k - 0.15) / 0.85, 2);
    return [-LAND_DIP * dip, 0, 0.03 * (1 - k)];
  }

  overlayClick(kind) {
    initAudio();
    if (kind === 'over' || kind === 'won') this.newGame();
    this.hud.hideOverlay();
    this.paused = false;
  }

  toggleInventory() {
    if (this.hud.isOverlay()) return;
    const open = this.hud.toggleInventory();
    if (open) this.hud.toggleHelp(false);
    this.paused = open;
  }

  // ---------- vstup ----------
  setupInput() {
    const kb = this.input.keyboard;
    const K = Phaser.Input.Keyboard.KeyCodes;
    const keys = (...codes) => codes.map((c) => kb.addKey(c));
    this.moveKeys = [
      ['fwd', keys(K.W, K.UP)], ['back', keys(K.S, K.DOWN)],
      ['left', keys(K.A)], ['right', keys(K.D)],
      ['turnL', keys(K.Q, K.LEFT)], ['turnR', keys(K.E, K.RIGHT)],
    ];
    // kód klávesy -> pohyb; krátký stisk se zařadí do fronty, i když proběhne mezi dvěma snímky
    this.moveByCode = {};
    for (const [act, ks] of this.moveKeys) for (const k of ks) this.moveByCode[k.keyCode] = act;
    kb.on('keydown', (e) => {
      initAudio();
      if (this.hud.isOverlay()) {
        if (e.code === 'Enter' || e.code === 'Space') this.overlayClick(this.hud.overlayKind);
        else if (e.code === 'KeyL') this.loadSaved();
        return;
      }
      const act = this.moveByCode[e.keyCode];
      if (act) { if (!e.repeat && !this.paused) this.queued = act; return; }
      switch (e.code) {
        case 'KeyF': this.scale.toggleFullscreen(); break;
        case 'KeyM': this.hud.toggleMap(); break;
        case 'KeyH': if (!this.hud.isInventoryOpen()) this.paused = this.hud.toggleHelp(); break;
        case 'KeyI': this.toggleInventory(); break;
        case 'Escape':
          if (this.hud.isInventoryOpen()) this.toggleInventory();
          else if (this.hud.help.visible) { this.hud.toggleHelp(false); this.paused = false; }
          break;
        case 'KeyR': this.toggleRest(); break;
        case 'Digit1': case 'Digit2': case 'Digit3':
        case 'Numpad1': case 'Numpad2': case 'Numpad3':
          this.heroAction(+e.code.slice(-1) - 1); break;
        case 'KeyK': this.saveNow(); break;
        case 'KeyL': this.loadSaved(); break;
        case 'KeyN':
          // debug (jen s ?debug v adrese): procházení zdmi
          if (!DEBUG) break;
          this.noclip = !this.noclip;
          msg('Procházení zdmi: ' + (this.noclip ? 'zapnuto' : 'vypnuto'));
          break;
        case 'KeyG':
          // debug: nesmrtelnost
          if (!DEBUG) break;
          G.god = !G.god;
          msg('Nesmrtelnost: ' + (G.god ? 'zapnuta' : 'vypnuta'));
          break;
        case 'KeyP':
          if (this.hud.isInventoryOpen() || this.hud.help.visible) break;
          this.paused = !this.paused; break;
      }
    });

    // prostřední tlačítko: zabránit automatickému posunu stránky
    const canvas = this.game.canvas;
    canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
    canvas.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
    if (LOOK_BUTTON === 2) canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.input.on('pointerdown', (pointer, over) => {
      initAudio();
      if (pointer.button === LOOK_BUTTON) {
        Object.assign(this.look, { drag: true, lx: pointer.x, ly: pointer.y });
        return;
      }
      if (pointer.button !== 0 || over.length || this.paused || !G.started) return;
      this.clickWorld(pointer);
    });
    this.input.on('pointermove', (pointer) => {
      const l = this.look;
      if (!l.drag) return;
      l.yaw = Phaser.Math.Clamp(l.yaw - (pointer.x - l.lx) * 0.006, -LOOK_MAX_YAW, LOOK_MAX_YAW);
      l.pitch = Phaser.Math.Clamp(l.pitch - (pointer.y - l.ly) * 0.005, -LOOK_MAX_PITCH, LOOK_MAX_PITCH);
      l.lx = pointer.x; l.ly = pointer.y;
    });
    const release = (pointer) => { if (pointer.button === LOOK_BUTTON) this.look.drag = false; };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.game.events.on('blur', () => { this.look.drag = false; });
  }

  toggleRest() {
    if (G.over || this.paused) return;
    G.resting = !G.resting;
    msg(G.resting ? 'Poutník odpočívá. Čas plyne rychleji.' : 'Poutník vstává.');
  }

  // Klik levým tlačítkem do světa. S předmětem v ruce: položit (podlaha nablízku, výklenek,
  // nábytek), jinak hodit ve směru pohledu. Bez předmětu: vzít, zmáčknout, zaútočit.
  clickWorld(pointer) {
    if (this.fall) return;
    const r = this.view.pick(pointer);
    const d = r?.data || null;
    const p = G.party, lv = L(), hero = alive()[0];
    if (!hero) return;
    const far = () => msg('Na to odsud nedosáhnete.');
    // dosah: vlastní políčko a políčko přímo před hrdinou
    const reach = (x, y) => (x === p.x && y === p.y) || (x === p.x + DX[p.dir] && y === p.y + DY[p.dir]);
    G.resting = false;

    if (d?.kind === 'decor') {
      const dec = d.dec;
      // dekorace je na některé ze čtyř zdí kolem buňky, ve které hrdina stojí
      if (dec.wx + DX[dec.face] !== p.x || dec.wy + DY[dec.face] !== p.y) return far();
      clickDecor(dec, d.item || null);
      refreshPlates(lv);
      return;
    }
    if (d?.kind === 'door' || d?.kind === 'doorbtn') {
      const door = d.d;
      if (Math.abs(door.x - p.x) + Math.abs(door.y - p.y) > 1) return far();
      if (door.button) { setDoor(door, door.target ? 0 : 1); sfx('click'); }
      else if (G.held) this.throwHeld();
      else msg('Dveře jsou zavřené. Otevírá je nějaký mechanismus.');
      return;
    }
    if (d?.kind === 'prop') {
      const pr = d.prop;
      if (Math.abs(pr.x - p.x) + Math.abs(pr.y - p.y) > 1) return far();
      clickProp(pr, d.item || null);
      refreshPlates(lv);
      return;
    }
    if (d?.kind === 'monster') {
      const m = d.m;
      if (G.held) { this.throwHeld(); return; }
      if (m.x === p.x + DX[p.dir] && m.y === p.y + DY[p.dir]) this.heroAction(0);
      else msg(monsterName(m) + (m.asleep ? ' (spí)' : '') + '. ' + (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) === 1 ? 'Otočte se k ní (Q/E).' : 'Je příliš daleko na úder.'));
      return;
    }
    if (G.held) {
      // položit na podlahu nablízku, jinak hodit
      const cell = d?.kind === 'floor' || d?.kind === 'items' ? d : null;
      if (cell && reach(cell.x, cell.y) && isPassable(lv, cell.x, cell.y)) {
        addFloorItem(lv, cell.x, cell.y, G.held);
        msg('Položili jste: ' + itemName(G.held) + '.');
        G.held = null; sfx('drop'); itemLanded(lv, cell.x, cell.y);
      } else this.throwHeld();
      return;
    }
    if (d?.kind === 'items') {
      if (!this.reachItem(lv, d.x, d.y, d.item)) return far();
      // vezme se právě ten předmět, na který hráč kliknul
      const list = floorItems(lv, d.x, d.y);
      const i = list.indexOf(d.item);
      if (i >= 0) list.splice(i, 1); else takeFloorItem(lv, d.x, d.y);
      G.held = i >= 0 ? d.item : G.held;
      if (G.held) { sfx('pickup'); msg('Vzali jste: ' + itemName(G.held) + '.'); }
      refreshPlates(lv);
    }
  }

  // hod drženého předmětu ve směru pohledu
  throwHeld() {
    const hero = alive()[0];
    if (!hero || !G.held) return;
    const it = G.held;
    G.held = null;
    throwItem(hero, it);
  }

  // akce zbraně v pravé ruce (index v nabídce akcí)
  heroAction(i) {
    const m = alive()[0];
    if (!m || this.paused || this.fall) return;
    const acts = actionsFor(m);
    if (!acts[i]) return;
    if (m.cd > 0) return;
    G.resting = false;
    performAction(0, acts[i]);
  }

  // ---------- pohyb ----------
  // Logická poloha hrdiny se mění hned, kamera k ní dojíždí s omezeným zrychlením:
  // plynule se rozjede i zabrzdí, a když klávesa zůstane držená, další krok začne ještě
  // před brzděním, takže chůze jde stálou rychlostí bez škubnutí.
  moveReady() {
    const c = this.cam;
    if (performance.now() < this.bumpUntil) return false;
    return Math.hypot(c.tx - c.x, c.tz - c.z) < NEXT_STEP_DIST && Math.abs(c.tyaw - c.yaw) < NEXT_TURN_ANGLE;
  }

  handleKeys() {
    if (this.paused || G.over || G.won) { this.queued = null; return; }
    if (this.fall || !this.moveReady()) return;
    let act = this.queued;
    this.queued = null;
    if (!act) {
      // držená klávesa opakuje pohyb (až když je držená déle než krátký stisk)
      const now = performance.now();
      for (const [a, ks] of this.moveKeys) {
        if (ks.some((k) => k.isDown && now - k.timeDown > REPEAT_DELAY)) { act = a; break; }
      }
    }
    if (act) this.doAction(act);
  }

  doAction(act) {
    const p = G.party, c = this.cam;
    if (G.levels[G.li] !== this.view.lv) return;
    if (this.pendingArrive) { this.pendingArrive = false; this.arrived(); if (G.levels[G.li] !== this.view.lv) return; }
    if (act === 'turnL' || act === 'turnR') {
      p.dir = act === 'turnL' ? turnLeft(p.dir) : turnRight(p.dir);
      c.tyaw += (act === 'turnL' ? 1 : -1) * Math.PI / 2;
      markExplored();
      return;
    }
    const dir = { fwd: p.dir, back: opposite(p.dir), left: turnLeft(p.dir), right: turnRight(p.dir) }[act];
    const nx = p.x + DX[dir], ny = p.y + DY[dir];
    G.resting = false;
    // debug: při procházení zdmi platí jen hranice mapy
    const blocked = this.noclip
      ? nx < 0 || ny < 0 || nx >= L().w || ny >= L().h
      : !isPassable(L(), nx, ny) || monsterAt(L(), nx, ny);
    if (blocked) {
      // náraz: krátké postrčení směrem ke zdi, kamera se pak sama vrátí
      sfx('bump');
      c.vx = DX[dir] * BUMP_SPEED; c.vz = DY[dir] * BUMP_SPEED;
      this.bumpUntil = performance.now() + BUMP_COOLDOWN;
      return;
    }
    const overloaded = alive().some((m) => load(m) > maxLoad(m));
    p.x = nx; p.y = ny;
    sfx('step');
    for (const m of alive()) m.st = Math.max(0, m.st - (overloaded ? 0.6 : 0.08));
    c.tx = cellX(nx); c.tz = cellZ(ny);
    c.speed = overloaded ? WALK_SPEED_SLOW : WALK_SPEED;
    this.pendingArrive = true;
    markExplored();
  }

  updateCamera(delta) {
    const c = this.cam, s = Math.min(delta, 100) / 1000;
    [[c.x, c.z], [c.vx, c.vz]] = approach([c.x, c.z], [c.vx, c.vz], [c.tx, c.tz], c.speed, WALK_ACC, s);
    [[c.yaw], [c.vyaw]] = approach([c.yaw], [c.vyaw], [c.tyaw], TURN_SPEED, TURN_ACC, s);
    if (this.pendingArrive && Math.hypot(c.tx - c.x, c.tz - c.z) < NEXT_STEP_DIST) {
      this.pendingArrive = false;
      this.arrived();
    }
  }

  // hrdina došel do nové buňky: jámy, teleporty, schody, desky, nápisy
  arrived() {
    const before = G.li;
    checkPartyCell();
    if (G.li !== before || this.fall) return; // jiné patro (pohled se už přestavěl) nebo pád
    const p = G.party;
    makeNoise(p.x, p.y, 3, 0.35, true); // kroky můžou vzbudit spící potvory, které na hrdinu vidí
    if (cellX(p.x) !== this.cam.tx || cellZ(p.y) !== this.cam.tz || p.dir !== yawDir(this.cam.tyaw)) {
      // teleport v rámci patra
      this.snapCamera();
      this.cameras.main.fadeIn(300, 20, 40, 90);
      markExplored();
    }
    // předměty pod nohama nejsou z výšky očí vidět – připomenout je zprávou
    const here = floorItems(L(), p.x, p.y);
    if (here.length) msg('Na zemi tu leží: ' + here.map(itemName).join(', ').toLowerCase() + '. (Podívejte se dolů prostředním tlačítkem.)');
  }

  // ---------- herní tick (~6× za sekundu) ----------
  tick() {
    G.tick++;
    for (const m of G.party.members) {
      if (m.cd > 0) m.cd--;
      if (m.flash > 0) m.flash--;
      if (m.guardT > 0) m.guardT--;
    }
    if (G.magicLightT > 0 && --G.magicLightT === 0) { G.magicLight = 0; msg('Kouzelné světlo pohaslo.'); }
    if (G.shieldT > 0 && --G.shieldT === 0) { G.shield = 0; msg('Kamenná kůže opadla.'); }
    updateDoors();
    if (!this.fall) {
      updateMonsters(monsterMoved);
      updateProjectiles();
    }
    updateEffects();
    if (G.tick % 6 === 0) partySecond();
    const p = G.party;
    if (G.resting && L().monsters.some((m) => m.hunting && m.hp > 0 && Math.abs(m.x - p.x) + Math.abs(m.y - p.y) <= 4)) {
      G.resting = false; msg('Odpočinek přerušilo nebezpečí!', 'bad');
    }
    if (G.tick % 50 === 0 && Math.random() < 0.3) sfx('drip');
  }

  update(time, delta) {
    if (!this.view || !G.started) return;
    const running = !this.paused && !G.over && !G.won;
    if (running) {
      this.acc += Math.min(delta, 250) * (G.resting ? 4 : 1);
      while (this.acc >= TICK_MS) { this.acc -= TICK_MS; this.tick(); }
    }
    animateDoorVisuals(running ? delta : 0);
    this.updateCamera(delta);
    this.handleKeys();

    // rozhlížení se po puštění tlačítka plynule vrací do směru chůze
    const l = this.look;
    if (!l.drag) {
      const f = Math.exp(-delta / 1000 * 5);
      l.yaw *= f; l.pitch *= f;
      if (Math.abs(l.yaw) < 1e-4) l.yaw = 0;
      if (Math.abs(l.pitch) < 1e-4) l.pitch = 0;
    }
    const c = this.cam;
    // kamera stojí kousek za středem buňky, aby zeď přímo před hrdinou nezabrala celý obraz
    const bx = Math.sin(c.yaw) * CAM_BACK, bz = Math.cos(c.yaw) * CAM_BACK;
    const [fdy, fpitch, shake] = this.updateFall(delta);
    const jx = shake ? (Math.random() - 0.5) * shake : 0, jy = shake ? (Math.random() - 0.5) * shake : 0;
    this.view.setCamera(c.x + bx, EYE + fdy, c.z + bz, c.yaw + l.yaw + jx, l.pitch + fpitch + jy);
    this.view.update(time, delta);
    this.actors.update(time, delta, running ? Math.min(1, this.acc / TICK_MS) : 1);
    // zásah hrdiny: krátký červený záblesk obrazovky
    const hero = G.party.members[0];
    if (this.prevHp !== undefined && hero.hp < this.prevHp - 0.5 && !this.fall) this.cameras.main.flash(160, 150, 20, 10);
    this.prevHp = hero.hp;
    animatePropVisuals(running ? delta : 0);
    this.hud.update(time, this.paused);

    if (G.over && !this.overShown) { this.overShown = true; this.hud.showOverlay('over'); this.paused = true; }
    if (G.won && !this.wonShown) { this.wonShown = true; sfx('win'); this.hud.showOverlay('won'); this.paused = true; }
  }
}

// ---------- start ----------
async function boot() {
  initTextures();
  initSprites();
  try {
    levelSrc = await Promise.all(LEVEL_FILES.map(fetchLevel));
  } catch (e) {
    document.getElementById('game').textContent = 'Nepodařilo se načíst patra. Hru je potřeba spustit přes webový server. ' + e.message;
    return;
  }
  new Phaser.Game({
    type: Phaser.WEBGL,
    width: 960,
    height: 600,
    parent: 'game',
    backgroundColor: '#000000',
    render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
    // na celou obrazovku jde přímo #game (jinak Phaser obalí plátno vlastním divem a jeho
    // rodič zůstane 800×600, takže obraz se nezvětší); CSS #game:fullscreen ho roztáhne
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, fullscreenTarget: 'game' },
    scene: DungeonScene,
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
