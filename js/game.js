// Hlubiny Šedé věže – prototyp ve Phaseru 4 (World3D). Vstupní bod, scéna, pohyb a herní smyčka.
import Phaser from './lib/phaser.esm.min.js';
import { G, L, msg } from './state.js';
import { DX, DY, TICK_MS, turnLeft, turnRight, opposite, setNextId } from './util.js';
import { initTextures, TEX } from './textures.js';
import { fetchLevel, buildLevel, isPassable, monsterAt } from './map.js';
import { createHero, partySecond, alive, maxLoad, load } from './party.js';
import { itemName } from './items.js';
import { updateEffects } from './combat.js';
import { updateDoors, checkPartyCell, setChangeLevel, refreshPlates, animateDoorVisuals, clickDecor, setDoor, propText } from './mechanisms.js';
import { initAudio, sfx } from './audio.js';
import { DungeonView, SIZE, EYE, cellX, cellZ, dirYaw } from './dungeon.js';
import { Hud, markExplored } from './hud.js';

// Tlačítko myši pro rozhlížení: 0 levé, 1 prostřední, 2 pravé.
// Pravé teď koliduje s gesty myši v prohlížeči (Foxy Gestures), proto prostřední.
export const LOOK_BUTTON = 1;

const LEVEL_FILES = ['data/levels/level1.json', 'data/levels/level2.json'];
const STEP_MS = 230, STEP_SLOW_MS = 460, TURN_MS = 190, BUMP_MS = 170;
const LOOK_MAX_YAW = 2.0, LOOK_MAX_PITCH = 0.75;
const CAM_BACK = 0.55;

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
    this.cam = { x: 0, z: 0, yaw: 0, bob: 0 };
    this.anim = null;
    this.queued = null;
    this.look = { yaw: 0, pitch: 0, drag: false, lx: 0, ly: 0 };

    this.hud = new Hud(this, {
      hero: () => this.toggleInventory(),
      fullscreen: () => this.scale.toggleFullscreen(),
      overlay: (kind) => this.overlayClick(kind),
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
    // krok 1 prototypu: patra zatím bez nepřátel a volně ležících předmětů
    G.levels = levelSrc.map((s, i) => buildLevel(Object.assign({}, s, { monsters: [], items: [] }), i));
    G.visited = levelSrc.map(() => false);
    const st = levelSrc[0].start;
    G.party = createHero(st.x, st.y, st.dir);
    Object.assign(G, { li: 0, held: null, tick: 0, projectiles: [], effects: [], msgs: [], magicLight: 0, magicLightT: 0,
      shield: 0, shieldT: 0, resting: false, over: false, won: false, knownSpells: [], dirty: true, started: true });
    this.hud.clearLog();
    this.overShown = this.wonShown = false;
    this.enterLevel();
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
    this.snapCamera();
    markExplored();
    this.cameras.main.fadeIn(450, 0, 0, 0);
  }

  snapCamera() {
    const p = G.party;
    this.anim = null;
    this.cam.x = cellX(p.x); this.cam.z = cellZ(p.y);
    this.cam.yaw = dirYaw(p.dir); this.cam.bob = 0;
  }

  changeLevel(idx, x, y, dir, fell) {
    if (!G.levels[idx]) { msg('Dál už cesta nevede.'); return; }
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
    this.enterLevel();
    if (fell) msg('Dopadli jste tvrdě na kamennou zem.', 'bad');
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
      if (this.hud.isOverlay()) { if (e.code === 'Enter' || e.code === 'Space') this.overlayClick(this.hud.overlayKind); return; }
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

  clickWorld(pointer) {
    const r = this.view.pick(pointer);
    if (!r || !r.data) return;
    const p = G.party, d = r.data;
    const far = () => msg('Na to odsud nedosáhnete.');
    if (d.kind === 'decor') {
      const dec = d.dec;
      // dekorace je na některé ze čtyř zdí kolem buňky, ve které hrdina stojí
      if (dec.wx + DX[dec.face] !== p.x || dec.wy + DY[dec.face] !== p.y) return far();
      if (dec.type === 'alcove') {
        msg(dec.items.length ? 'Ve výklenku leží: ' + dec.items.map(itemName).join(', ').toLowerCase() + '. (Brát předměty půjde v druhém kroku.)' : 'Výklenek je prázdný.');
      } else clickDecor(dec);
    } else if (d.kind === 'door' || d.kind === 'doorbtn') {
      const door = d.d;
      if (Math.abs(door.x - p.x) + Math.abs(door.y - p.y) > 1) return far();
      if (door.button) { setDoor(door, door.target ? 0 : 1); sfx('click'); }
      else msg('Dveře jsou zavřené. Otevírá je nějaký mechanismus.');
    } else if (d.kind === 'prop') {
      const pr = d.prop;
      if (Math.abs(pr.x - p.x) + Math.abs(pr.y - p.y) > 1) return far();
      msg(propText(pr));
    }
  }

  // ---------- pohyb ----------
  animProgress(time) { return this.anim ? Math.min(1, (time - this.anim.t0) / this.anim.dur) : 1; }

  handleKeys(time) {
    if (this.paused || G.over || G.won) { this.queued = null; return; }
    if (this.anim && this.animProgress(time) < 0.8) return;
    let act = this.queued;
    this.queued = null;
    if (!act && !this.anim) {
      // držená klávesa opakuje pohyb
      for (const [a, ks] of this.moveKeys) if (ks.some((k) => k.isDown)) { act = a; break; }
    }
    if (!act) return;
    if (this.anim) this.finishAnim();
    this.doAction(act, time);
  }

  doAction(act, time) {
    const p = G.party;
    if (G.levels[G.li] !== this.view.lv) return;
    if (act === 'turnL' || act === 'turnR') {
      p.dir = act === 'turnL' ? turnLeft(p.dir) : turnRight(p.dir);
      const to = this.cam.yaw + (act === 'turnL' ? 1 : -1) * Math.PI / 2;
      this.startAnim(time, TURN_MS, { yaw: to });
      markExplored();
      return;
    }
    const dir = { fwd: p.dir, back: opposite(p.dir), left: turnLeft(p.dir), right: turnRight(p.dir) }[act];
    const nx = p.x + DX[dir], ny = p.y + DY[dir];
    G.resting = false;
    if (!isPassable(L(), nx, ny) || monsterAt(L(), nx, ny)) {
      sfx('bump');
      this.startAnim(time, BUMP_MS, { bumpX: DX[dir] * 0.25, bumpZ: DY[dir] * 0.25 });
      return;
    }
    const overloaded = alive().some((m) => load(m) > maxLoad(m));
    p.x = nx; p.y = ny;
    sfx('step');
    for (const m of alive()) m.st = Math.max(0, m.st - (overloaded ? 0.6 : 0.08));
    this.startAnim(time, overloaded ? STEP_SLOW_MS : STEP_MS, { x: cellX(nx), z: cellZ(ny) }, () => this.arrived());
    markExplored();
  }

  startAnim(time, dur, to, onEnd) {
    const c = this.cam;
    this.anim = {
      t0: time, dur, onEnd,
      fx: c.x, fz: c.z, fyaw: c.yaw,
      tx: to.x ?? c.x, tz: to.z ?? c.z, tyaw: to.yaw ?? c.yaw,
      bumpX: to.bumpX || 0, bumpZ: to.bumpZ || 0, step: to.x !== undefined,
    };
  }

  updateAnim(time) {
    const a = this.anim;
    if (!a) return;
    const t = this.animProgress(time);
    const e = t * t * (3 - 2 * t);
    const c = this.cam;
    c.x = a.fx + (a.tx - a.fx) * e;
    c.z = a.fz + (a.tz - a.fz) * e;
    c.yaw = a.fyaw + (a.tyaw - a.fyaw) * e;
    if (a.bumpX || a.bumpZ) {
      const b = Math.sin(t * Math.PI);
      c.x += a.bumpX * b; c.z += a.bumpZ * b;
    }
    c.bob = a.step ? -Math.sin(t * Math.PI) * 0.05 : 0;
    if (t >= 1) this.finishAnim();
  }

  finishAnim() {
    const a = this.anim;
    if (!a) return;
    Object.assign(this.cam, { x: a.tx, z: a.tz, yaw: a.tyaw, bob: 0 });
    this.anim = null;
    if (a.onEnd) a.onEnd();
  }

  // hrdina došel do nové buňky: jámy, teleporty, schody, desky, nápisy
  arrived() {
    const before = G.li;
    checkPartyCell();
    if (G.li !== before) return; // jiné patro – pohled se už přestavěl
    const p = G.party;
    if (cellX(p.x) !== this.cam.x || cellZ(p.y) !== this.cam.z) {
      // teleport v rámci patra
      this.snapCamera();
      this.cameras.main.fadeIn(300, 20, 40, 90);
      markExplored();
    }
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
    updateEffects();
    if (G.tick % 6 === 0) partySecond();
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
    this.handleKeys(time);
    this.updateAnim(time);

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
    this.view.setCamera(c.x + bx, EYE + c.bob, c.z + bz, c.yaw + l.yaw, l.pitch);
    this.view.update(time, delta);
    this.hud.update(time, this.paused);

    if (G.over && !this.overShown) { this.overShown = true; this.hud.showOverlay('over'); this.paused = true; }
    if (G.won && !this.wonShown) { this.wonShown = true; sfx('win'); this.hud.showOverlay('won'); this.paused = true; }
  }
}

// ---------- start ----------
async function boot() {
  initTextures();
  try {
    levelSrc = await Promise.all(LEVEL_FILES.map(fetchLevel));
  } catch (e) {
    document.getElementById('game').textContent = 'Nepodařilo se načíst patra. Hru je potřeba spustit přes webový server. ' + e.message;
    return;
  }
  new Phaser.Game({
    type: Phaser.WEBGL,
    width: 800,
    height: 600,
    parent: 'game',
    backgroundColor: '#000000',
    render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: DungeonScene,
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
