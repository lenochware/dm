// Rozhraní prototypu ve Phaseru: postranní panel s hrdinou, minimapa, zprávy, nápověda,
// inventář, překryvné obrazovky
import { G, L, onMsg } from './state.js';
import { DX, DY, key } from './util.js';
import { charAt, isPassable, propAt } from './map.js';
import { SKILLS, SLOT_NAMES, PACK_SIZE, QUICK_SIZE, maxMana, skillLevel, load, maxLoad } from './party.js';
import { drawPortrait } from './portrait.js';
import { slotItem, describe } from './inventory.js';
import { actionsFor, ACTIONS } from './combat.js';
import { iconTexKey } from './actors.js';
import { VIEW_X, VIEW_W } from './dungeon.js';

const W = VIEW_X + VIEW_W, H = 600;   // celé plátno
const VC = VIEW_X + VIEW_W / 2;       // střed 3D pohledu
const SB = VIEW_X;                    // šířka postranního panelu
const DEPTH = 10;
// sloty, které nedrží předmět, ale s drženým předmětem něco udělají
const SPECIAL = new Set(['mouth', 'eye', 'floor', 'bag']);
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'Verdana, Arial, sans-serif';
const MSG_COLOR = { story: '#ecd9a0', bad: '#ff9078', good: '#a8e890', '': '#d8d0c0' };
const PANEL = 0x15110c, EDGE = 0x7a6646;

export const HELP_TEXT = [
  'W / S nebo šipky ↑ ↓ – krok vpřed a vzad,  A / D – úkrok',
  'Q / E nebo šipky ← → – otočení o 90°',
  'Prostřední tlačítko myši (táhnout) – rozhlédnout se',
  'Levé tlačítko – vzít předmět, páky, tlačítka, výklenky, dveře…',
  'S předmětem v ruce: klik na zem před sebou položí, jinam hodí',
  'Předmět do ruky, do odložených slotů, nebo klik na batoh = uložit',
  '1 / 2 / 3 nebo tlačítka v panelu – akce zbraně v pravé ruce',
  'Klik na portrét, batoh nebo I – inventář (předměty jdou přetahovat)',
  'M – mapa,  R – odpočinek,  K / L – uložit / nahrát hru',
  'F – celá obrazovka,  P – pauza,  H – tato nápověda',
].join('\n');

// prozkoumané buňky pro minimapu
export function markExplored() {
  const lv = L(), p = G.party;
  const mark = (x, y) => { lv.explored[key(x, y)] = 1; };
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) mark(p.x + dx, p.y + dy);
  for (let d = 0; d < 4; d++) {
    let x = p.x, y = p.y;
    for (let i = 0; i < 5; i++) {
      x += DX[d]; y += DY[d];
      mark(x, y);
      mark(x + DX[(d + 1) & 3], y + DY[(d + 1) & 3]);
      mark(x + DX[(d + 3) & 3], y + DY[(d + 3) & 3]);
      if (!isPassable(lv, x, y) && !propAt(lv, x, y)) break;
    }
  }
}

export class Hud {
  constructor(scene, handlers) {
    this.scene = scene;
    this.on = handlers;   // { hero(), fullscreen(), overlay(kind), slot(id), special(id), action(i), canLoad() }
    this.lines = [];
    this.mapVisible = true;
    this.mapTime = 0;
    this.slotWidgets = [];
    this.dragFrom = null;
    this.buildSidebar();
    this.buildTop();
    this.buildMinimap();
    this.buildHelp();
    this.buildInventory();
    this.buildOverlay();
    // předmět držený kurzorem
    this.cursorImg = scene.add.image(0, 0, '__WHITE').setDepth(DEPTH + 30).setDisplaySize(40, 40).setVisible(false);
    this.cursorKey = null;
    scene.input.on('pointerup', () => { this.dragFrom = null; });
    onMsg((m) => this.pushMsg(m));
  }

  // Klikací plocha. Phaser vybírá při překryvu objekt podle pořadí vykreslení; neviditelné zóny
  // se nevykreslují, proto téměř průhledný obdélník – pak rozhoduje hloubka jako u všeho ostatního.
  hitArea(x, y, w, h) {
    return this.scene.add.rectangle(x, y, w, h, 0x000000, 0.004);
  }

  // ---------- sloty na předměty (box hrdiny i inventář) ----------
  // Stisk na slotu vezme/vloží předmět (klik = předmět zůstane na kurzoru). Když se tlačítko pustí
  // nad jiným slotem, předmět se tam rovnou položí – tím funguje přetahování.
  makeSlot(id, x, y, size, container, label = '') {
    const s = this.scene;
    const lab = label ? this.text(x + size / 2, y + size / 2, label, 9, '#6a604e', { align: 'center', wordWrap: { width: size - 6 } }).setOrigin(0.5) : null;
    const img = s.add.image(x + size / 2, y + size / 2, '__WHITE').setDisplaySize(size - 6, size - 6).setVisible(false).setDepth(DEPTH + 2);
    const cnt = this.text(x + size - 3, y + size - 1, '', 11, '#ffffff', { stroke: '#000', strokeThickness: 3 }).setOrigin(1, 1).setDepth(DEPTH + 3);
    const zone = this.hitArea(x, y, size, size).setOrigin(0).setDepth(DEPTH + 3).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (p) => { if (p.button === 0) this.slotDown(id); });
    zone.on('pointerup', (p) => { if (p.button === 0) this.slotUp(id); });
    zone.on('pointerover', () => { this.hover = id; });
    zone.on('pointerout', () => { if (this.hover === id) this.hover = null; });
    const parts = [img, cnt, zone];
    if (lab) parts.unshift(lab);
    if (container) container.add(parts);
    const w = { id, img, cnt, lab, key: null };
    this.slotWidgets.push(w);
    return w;
  }

  slotDown(id) {
    this.dragFrom = id;
    this.dragHadHeld = !!G.held;
    if (SPECIAL.has(id)) this.on.special(id);
    else this.on.slot(id);
  }

  slotUp(id) {
    // přetažení: tlačítko stisknuté na jednom slotu, puštěné nad jiným
    if (this.dragFrom && this.dragFrom !== id && !this.dragHadHeld && G.held) {
      if (SPECIAL.has(id)) this.on.special(id);
      else this.on.slot(id);
    }
    this.dragFrom = null;
  }

  // ikona kreslená kódem (batoh, položit na zem) jako textura
  iconTexture(k, draw) {
    if (!this.scene.textures.exists(k)) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      draw(c.getContext('2d'));
      this.scene.textures.addCanvas(k, c);
    }
    return k;
  }

  // tmavé lůžko slotu s rámečkem
  slotBox(g, x, y, s, edge = 0x5a4a32) {
    g.fillStyle(0x0c0a07, 1).fillRect(x, y, s, s);
    g.lineStyle(1, edge, 1).strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  }

  drawSlots() {
    for (const w of this.slotWidgets) {
      if (SPECIAL.has(w.id)) continue;
      const it = slotItem(w.id);
      const k = it ? iconTexKey(this.scene, it) : null;
      if (k !== w.key) {
        w.key = k;
        if (k) { const sz = w.img.displayWidth; w.img.setTexture(k).setDisplaySize(sz, sz); }
        w.img.setVisible(!!k);
        if (w.lab) w.lab.setVisible(!k);
      }
      const c = it && it.count > 1 ? String(it.count) : '';
      if (w.cnt.text !== c) w.cnt.setText(c);
    }
  }

  drawCursor() {
    const it = G.held, img = this.cursorImg;
    if (!it || !G.started || this.isOverlay()) { img.setVisible(false); return; }
    const k = iconTexKey(this.scene, it);
    if (k !== this.cursorKey) { this.cursorKey = k; img.setTexture(k).setDisplaySize(40, 40); }
    const p = this.scene.input.activePointer;
    img.setPosition(p.x + 14, p.y + 14).setVisible(true);
  }

  text(x, y, s, size = 13, color = '#d8d0c0', extra = {}) {
    return this.scene.add.text(x, y, s, Object.assign({ fontFamily: SANS, fontSize: size + 'px', color, resolution: 2 }, extra))
      .setDepth(DEPTH + 1);
  }

  panel(g, x, y, w, h, alpha = 0.82) {
    g.fillStyle(PANEL, alpha).fillRoundedRect(x, y, w, h, 6);
    g.lineStyle(1, EDGE, 1).strokeRoundedRect(x + 0.5, y + 0.5, w - 1, h - 1, 6);
  }

  // ---------- postranní panel (hrdina, ruce, akce, odložené předměty, batoh) ----------
  // Dřevěný panel vlevo od 3D pohledu; nic z něj nepřekrývá pohled. Spodek zůstává volný
  // pro další prvky rozhraní.
  buildSidebar() {
    const s = this.scene;
    // dřevo jako strop prvního patra, ztmavené a do hněda
    s.add.tileSprite(0, 0, SB, H, 'ceiling').setOrigin(0).setTileScale(0.3).setTint(0x7a5e46).setDepth(DEPTH - 1);
    // klikací plocha přes celý panel: klik do panelu nikdy nepropadne do světa
    this.hitArea(0, 0, SB, H).setOrigin(0).setDepth(DEPTH - 1).setInteractive();
    const g = s.add.graphics().setDepth(DEPTH);
    g.fillStyle(0x000000, 0.25).fillRect(0, 0, SB, H);
    // rám: tmavá spára vpravo a světlejší hrana
    g.fillStyle(0x1a120a, 1).fillRect(SB - 4, 0, 4, H);
    g.fillStyle(0xa8865e, 0.5).fillRect(SB - 5, 0, 1, H);
    const sep = (y) => { g.fillStyle(0x1a120a, 0.8).fillRect(8, y, SB - 20, 2); g.fillStyle(0xa8865e, 0.35).fillRect(8, y + 2, SB - 20, 1); };
    const label = (x, y, t) => this.text(x, y, t, 10, '#e0cca8', { stroke: '#1a120a', strokeThickness: 3 }).setOrigin(0.5, 0);

    // jméno a portrét (klik = inventář)
    this.heroName = this.text(SB / 2 - 2, 8, '', 15, '#f6e8c8', { fontFamily: SERIF, fontStyle: 'bold', stroke: '#1a120a', strokeThickness: 3 }).setOrigin(0.5, 0);
    const px = 30, py = 32, ps = 96;
    g.fillStyle(0x1a120a, 1).fillRect(px - 3, py - 3, ps + 6, ps + 6);
    g.lineStyle(1, 0xc8a878, 0.8).strokeRect(px - 2.5, py - 2.5, ps + 5, ps + 5);
    this.portraitTex = s.textures.createCanvas('hero_portrait', 96, 96);
    s.add.image(px, py, 'hero_portrait').setOrigin(0).setDisplaySize(ps, ps).setDepth(DEPTH + 1);
    this.hitArea(px, py, ps, ps).setOrigin(0).setDepth(DEPTH + 2).setInteractive({ useHandCursor: true })
      .on('pointerdown', (p) => { if (p.button === 0) this.on.hero(); });

    // zdraví, výdrž, mana
    this.bars = s.add.graphics().setDepth(DEPTH + 1);
    this.barRect = { x: 10, y: 136, w: SB - 24, h: 15, gap: 18 };
    this.barText = [0, 1, 2].map((i) => this.text(SB / 2 - 2, 136 + i * 18 + 8, '', 10, '#ffffff', { stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(DEPTH + 2));
    sep(192);

    // ruce
    for (let i = 0; i < 2; i++) {
      const sx = 16 + i * 66, sy = 202, ss = 58;
      this.slotBox(g, sx, sy, ss);
      label(sx + ss / 2, sy + ss + 2, i ? 'levá ruka' : 'pravá ruka');
      this.makeSlot(i ? 'handL' : 'handR', sx, sy, ss, null);
    }

    // akce zbraně v pravé ruce
    this.actG = s.add.graphics().setDepth(DEPTH);
    this.actBtns = [];
    for (let i = 0; i < 3; i++) {
      const bx = 10, by = 280 + i * 26, bw = SB - 24, bh = 22;
      const t = this.text(bx + bw / 2, by + bh / 2, '', 11, '#f0e4c8').setOrigin(0.5).setDepth(DEPTH + 2);
      const z = this.hitArea(bx, by, bw, bh).setOrigin(0).setDepth(DEPTH + 2).setInteractive({ useHandCursor: true })
        .on('pointerdown', (p) => { if (p.button === 0) this.on.action(i); });
      this.actBtns.push({ x: bx, y: by, w: bw, h: bh, t, z });
    }
    sep(362);

    // odložené předměty (rychlé sloty)
    label(SB / 2 - 2, 370, 'Odložené');
    for (let i = 0; i < QUICK_SIZE; i++) {
      const sx = 8 + i * 48, sy = 386, ss = 44;
      this.slotBox(g, sx, sy, ss);
      this.makeSlot('quick' + i, sx, sy, ss, null);
    }

    // batoh: klik s předmětem = uložit, bez předmětu = otevřít inventář
    const bx = SB / 2 - 2 - 32, by = 444;
    g.fillStyle(0x1a120a, 0.6).fillRoundedRect(bx - 2, by - 2, 68, 68, 6);
    const bag = this.makeSlot('bag', bx, by, 64, null);
    bag.img.setTexture(this.iconTexture('ui_bag', drawBag)).setDisplaySize(60, 60).setVisible(true);
    label(SB / 2 - 2, by + 68, 'Batoh (I)');
    this.portraitState = '';
  }

  drawActions() {
    const m = G.party.members[0];
    const acts = m.dead ? [] : actionsFor(m);
    const g = this.actG.clear();
    const cool = m.cd > 0 && m.cdMax ? m.cd / m.cdMax : 0;
    this.actBtns.forEach((b, i) => {
      const a = acts[i];
      b.t.setVisible(!!a);
      b.z.input.enabled = !!a;
      if (!a) return;
      b.t.setText(`${i + 1}  ${ACTIONS[a]?.name || a}`);
      b.t.setColor(cool ? '#7a705e' : '#f0e4c8');
      g.fillStyle(PANEL, 0.9).fillRoundedRect(b.x, b.y, b.w, b.h, 4);
      // zbývající doba nabíjení – tmavý pruh, který se zkracuje
      if (cool) g.fillStyle(0x000000, 0.55).fillRect(b.x + 2, b.y + 2, (b.w - 4) * cool, b.h - 4);
      g.lineStyle(1, cool ? 0x4a3e2c : EDGE, 1).strokeRoundedRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 4);
    });
  }

  drawHero() {
    const m = G.party.members[0];
    const st = m.name + '|' + m.dead + '|' + (m.flash > 0);
    if (st !== this.portraitState) {
      this.portraitState = st;
      const ctx = this.portraitTex.getContext();
      ctx.save(); ctx.setTransform(2, 0, 0, 2, 0, 0);
      drawPortrait({ getContext: () => ctx }, m);
      if (m.flash > 0) { ctx.fillStyle = 'rgba(200,30,20,0.35)'; ctx.fillRect(0, 0, 48, 48); }
      ctx.restore();
      this.portraitTex.refresh();
      this.heroName.setText(m.name);
    }
    const r = this.barRect;
    const g = this.bars.clear();
    const bars = [
      [m.hp, m.maxHp, 0xc0392b, 'Zdraví'],
      [m.st, m.maxSt, 0xc9a227, 'Výdrž'],
      [m.mana, maxMana(m), 0x3d6fd1, 'Mana'],
    ];
    bars.forEach(([v, max, col, name], i) => {
      const by = r.y + i * r.gap;
      g.fillStyle(0x000000, 0.75).fillRect(r.x, by, r.w, r.h);
      g.fillStyle(col, 1).fillRect(r.x, by, Math.max(0, Math.min(1, v / max)) * r.w, r.h);
      g.lineStyle(1, 0x1a120a, 1).strokeRect(r.x + 0.5, by + 0.5, r.w - 1, r.h - 1);
      const t = `${name} ${Math.round(v)}/${Math.round(max)}`;
      if (this.barText[i].text !== t) this.barText[i].setText(t);
    });
  }

  // ---------- horní lišta ----------
  buildTop() {
    const s = this.scene;
    const x = VIEW_X + 10;
    this.levelName = this.text(x, 8, '', 16, '#e8d8b0', { fontFamily: SERIF, stroke: '#000', strokeThickness: 3 });
    this.hint = this.text(x, 30, 'H – nápověda', 11, '#9a8e78', { stroke: '#000', strokeThickness: 2 });
    this.status = this.text(x, 46, '', 12, '#ffd080', { stroke: '#000', strokeThickness: 3 });
    // tlačítko celé obrazovky
    const fx = x, fy = 66, g = s.add.graphics().setDepth(DEPTH);
    g.fillStyle(PANEL, 0.7).fillRect(fx, fy, 22, 22);
    g.lineStyle(2, 0xcab88e, 1);
    for (const [cx, cy, sx, sy] of [[fx + 4, fy + 4, 1, 1], [fx + 18, fy + 4, -1, 1], [fx + 4, fy + 18, 1, -1], [fx + 18, fy + 18, -1, -1]]) {
      g.lineBetween(cx, cy, cx + 5 * sx, cy); g.lineBetween(cx, cy, cx, cy + 5 * sy);
    }
    this.hitArea(fx, fy, 22, 22).setOrigin(0).setDepth(DEPTH).setInteractive({ useHandCursor: true })
      .on('pointerdown', (p) => { if (p.button === 0) this.on.fullscreen(); });
  }

  // ---------- minimapa ----------
  buildMinimap() {
    this.map = this.scene.add.graphics().setDepth(DEPTH);
  }

  toggleMap() { this.mapVisible = !this.mapVisible; this.map.setVisible(this.mapVisible); }

  drawMinimap() {
    const g = this.map.clear();
    const lv = L(), s = 6;
    const ox = W - 8 - lv.w * s, oy = 8;
    g.fillStyle(0x000000, 0.55).fillRect(ox - 3, oy - 3, lv.w * s + 6, lv.h * s + 6);
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
      if (!lv.explored[key(x, y)]) continue;
      const ch = charAt(lv, x, y);
      let col = 0x6a6052;
      if (ch === '#' || ch === 'L' || ch === 'S' || ch === 'F' || ch === ' ') col = 0x2c2620;
      else if (ch === 'D') col = 0xa06a30;
      else if (ch === 'O') col = 0x000000;
      else if (ch === '<' || ch === '>') col = 0xd8c070;
      else if (ch === 'T') col = 0x4a8ad8;
      else if (ch === 'P') col = 0x8a8070;
      if (propAt(lv, x, y)) col = 0x8a5a3a;
      g.fillStyle(col, 0.95).fillRect(ox + x * s, oy + y * s, s - 1, s - 1);
    }
    const p = G.party;
    const cx = ox + p.x * s + s / 2, cy = oy + p.y * s + s / 2;
    const a = p.dir * Math.PI / 2;
    const pt = (fx, fy) => [cx + fx * Math.cos(a) - fy * Math.sin(a), cy + fx * Math.sin(a) + fy * Math.cos(a)];
    const [x1, y1] = pt(0, -5), [x2, y2] = pt(4, 4), [x3, y3] = pt(-4, 4);
    g.fillStyle(0xffd84a, 1).fillTriangle(x1, y1, x2, y2, x3, y3);
  }

  // ---------- zprávy ----------
  pushMsg(m) {
    if (!m.text) return;
    const t = this.text(VIEW_X + 12, 0, m.text, 13, MSG_COLOR[m.cls] || MSG_COLOR[''], {
      stroke: '#000', strokeThickness: 3, wordWrap: { width: 560, useAdvancedWrap: true },
    });
    this.lines.push({ t, born: this.scene.time.now });
    while (this.lines.length > 5) this.lines.shift().t.destroy();
    this.layoutLog();
  }

  layoutLog() {
    let y = H - 10;
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const t = this.lines[i].t;
      y -= t.height;
      t.setPosition(VIEW_X + 12, y);
      y -= 2;
    }
  }

  updateLog(now) {
    let changed = false;
    this.lines = this.lines.filter((l) => {
      const age = now - l.born;
      if (age > 16000) { l.t.destroy(); changed = true; return false; }
      l.t.setAlpha(age > 11000 ? 1 - (age - 11000) / 5000 : 1);
      return true;
    });
    if (changed) this.layoutLog();
  }

  clearLog() { for (const l of this.lines) l.t.destroy(); this.lines = []; }

  // ---------- nápověda ----------
  buildHelp() {
    const s = this.scene;
    const c = this.help = s.add.container(0, 0).setDepth(DEPTH + 5).setVisible(false);
    const g = s.add.graphics();
    this.panel(g, VC - 260, 150, 520, 270, 0.92);
    c.add(g);
    c.add(this.text(VC, 164, 'Ovládání', 18, '#f0e2c0', { fontFamily: SERIF }).setOrigin(0.5, 0));
    c.add(this.text(VC - 240, 198, HELP_TEXT, 13, '#d8d0c0', { lineSpacing: 6 }));
  }

  toggleHelp(v) { this.help.setVisible(v ?? !this.help.visible); return this.help.visible; }

  // ---------- inventář ----------
  buildInventory() {
    const s = this.scene;
    const c = this.inv = s.add.container(0, 0).setDepth(DEPTH + 4).setVisible(false);
    const x = VIEW_X + 60, y = 30, w = 680, h = 500;
    const block = this.hitArea(x, y, w, h).setOrigin(0).setInteractive();
    c.add(block);
    const g = s.add.graphics();
    this.panel(g, x, y, w, h, 0.95);
    c.add(g);
    this.invTitle = this.text(x + 20, y + 14, '', 20, '#f0e2c0', { fontFamily: SERIF });
    c.add(this.invTitle);
    const close = this.text(x + w - 30, y + 12, '✕', 18, '#cab88e').setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.on.hero());
    c.add(close);
    this.invStats = this.text(x + 20, y + 54, '', 13, '#d8d0c0', { lineSpacing: 5 });
    c.add(this.invStats);
    // výbava: sloty 60×60
    const S = 60;
    const slotPos = {
      head: [x + 330, y + 56], neck: [x + 400, y + 56],
      handR: [x + 260, y + 126], body: [x + 330, y + 126], handL: [x + 400, y + 126],
      legs: [x + 330, y + 196], feet: [x + 330, y + 266],
    };
    const box = (sx, sy, edge) => this.slotBox(g, sx, sy, S, edge);
    for (const [slot, [sx, sy]] of Object.entries(slotPos)) {
      box(sx, sy);
      this.makeSlot(slot, sx, sy, S, c, SLOT_NAMES[slot]);
    }
    // ústa (sníst, vypít) a oko (prozkoumat, přečíst)
    box(x + 260, y + 56, 0x8a5a3a);
    this.makeSlot('mouth', x + 260, y + 56, S, c, 'Ústa\n(jíst, pít)');
    box(x + 400, y + 196, 0x4a6a8a);
    this.makeSlot('eye', x + 400, y + 196, S, c, 'Oko\n(prozkoumat)');
    // batoh 3 × 4
    c.add(this.text(x + 480, y + 56, 'Batoh', 13, '#b8a888'));
    for (let i = 0; i < PACK_SIZE; i++) {
      const sx = x + 480 + (i % 3) * (S + 4), sy = y + 78 + Math.floor(i / 3) * (S + 4);
      box(sx, sy);
      this.makeSlot('pack' + i, sx, sy, S, c);
    }
    // odložené předměty (tytéž sloty jako v postranním panelu)
    c.add(this.text(x + 260, y + 336, 'Odložené (panel vlevo)', 12, '#b8a888'));
    for (let i = 0; i < QUICK_SIZE; i++) {
      box(x + 260 + i * 70, y + 354);
      this.makeSlot('quick' + i, x + 260 + i * 70, y + 354, S, c);
    }
    // položit na zem (políčko, kde hrdina stojí)
    c.add(this.text(x + 544, y + 336, 'Položit na zem', 12, '#b8a888'));
    box(x + 544, y + 354, 0x6a7a4a);
    const fl = this.makeSlot('floor', x + 544, y + 354, S, c);
    fl.img.setTexture(this.iconTexture('ui_floor', drawFloorIcon)).setDisplaySize(S - 6, S - 6).setVisible(true);
    // popis předmětu (najetí myší, oko, svitky)
    g.lineStyle(1, 0x3a3022, 1).lineBetween(x + 20, y + 428, x + w - 20, y + 428);
    this.invDesc = this.text(x + 20, y + 438, '', 13, '#e0d4b8', { wordWrap: { width: w - 40, useAdvancedWrap: true }, lineSpacing: 3 });
    c.add(this.invDesc);
    this.examined = '';
  }

  setExamined(text) { this.examined = text; }

  isInventoryOpen() { return this.inv.visible; }

  toggleInventory(v) {
    const open = v ?? !this.inv.visible;
    this.inv.setVisible(open);
    this.examined = '';
    if (open) this.fillInventory();
    return open;
  }

  fillInventory() {
    const m = G.party.members[0];
    this.invTitle.setText(m.name + ' – inventář');
    const sk = Object.entries(SKILLS).map(([k, n]) => `${n}: ${skillLevel(m, k)}`).join('\n');
    this.invStats.setText([
      `Síla ${m.str}   Obratnost ${m.dex}`,
      `Moudrost ${m.wis}   Vitalita ${m.vit}`,
      '',
      `Zdraví ${Math.round(m.hp)} / ${m.maxHp}`,
      `Výdrž ${Math.round(m.st)} / ${m.maxSt}`,
      `Mana ${Math.round(m.mana)} / ${Math.round(maxMana(m))}`,
      `Jídlo ${Math.round(m.food)} %   Voda ${Math.round(m.water)} %`,
      `Zátěž ${load(m).toFixed(1)} / ${maxLoad(m).toFixed(0)} kg`,
      '',
      'Dovednosti (rostou používáním):',
      sk,
    ].join('\n'));
  }

  // ---------- překryvné obrazovky (úvod, smrt, vítězství) ----------
  buildOverlay() {
    const s = this.scene;
    const c = this.overlay = s.add.container(0, 0).setDepth(DEPTH + 10).setVisible(false);
    const bg = s.add.rectangle(0, 0, W, H, 0x000000, 0.78).setOrigin(0).setInteractive({ useHandCursor: true })
      .on('pointerdown', (p) => { if (p.button === 0) this.on.overlay(this.overlayKind); });
    c.add(bg);
    this.ovTitle = this.text(W / 2, 100, '', 40, '#f0dca8', { fontFamily: SERIF, stroke: '#000', strokeThickness: 4 }).setOrigin(0.5);
    this.ovText = this.text(W / 2, 160, '', 15, '#d8d0c0', { align: 'center', wordWrap: { width: 600 }, lineSpacing: 4 }).setOrigin(0.5, 0);
    this.ovHelp = this.text(W / 2, 245, '', 13, '#b8ae98', { align: 'center', lineSpacing: 6 }).setOrigin(0.5, 0);
    this.ovClick = this.text(W / 2, 555, '', 16, '#ffd080', { fontFamily: SERIF }).setOrigin(0.5);
    c.add([this.ovTitle, this.ovText, this.ovHelp, this.ovClick]);
  }

  showOverlay(kind) {
    this.overlayKind = kind;
    const t = {
      title: ['Hlubiny Šedé věže', 'Prototyp ve Phaseru – krok 2: předměty, inventář a boj.\nSestupte do sklepení Šedé věže. Ohně v pánvích a koších jsou jediné světlo ve tmě.', HELP_TEXT, 'Klikněte pro začátek' + (this.on.canLoad?.() ? '   ·   L – nahrát uloženou hru' : '')],
      over: ['Poutník zahynul', 'Tma v hlubinách je trpělivá.', '', 'Klikněte pro novou hru'],
      won: ['Hvězda se vrátila', 'Krystal zazářil na oltáři a Šedá věž je znovu chráněna.', '', 'Klikněte pro novou hru'],
    }[kind];
    this.ovTitle.setText(t[0]); this.ovText.setText(t[1]); this.ovHelp.setText(t[2]); this.ovClick.setText(t[3]);
    this.overlay.setVisible(true);
  }

  hideOverlay() { this.overlay.setVisible(false); }
  isOverlay() { return this.overlay.visible; }

  // ---------- každý snímek ----------
  update(now, paused) {
    if (!G.started) return;
    this.drawHero();
    this.levelName.setText(L().name);
    this.status.setText(paused && !this.isOverlay() && !this.inv.visible && !this.help.visible ? 'Pozastaveno (P)' : G.resting ? 'Odpočinek… (R)' : G.god ? 'Nesmrtelnost (G)' : '');
    if (this.mapVisible && now - this.mapTime > 120) { this.mapTime = now; this.drawMinimap(); }
    this.updateLog(now);
    this.drawSlots();
    this.drawActions();
    this.drawCursor();
    if (this.inv.visible) {
      if (G.tick !== this.invTick || G.dirty) { this.invTick = G.tick; this.fillInventory(); }
      // popis: předmět pod myší, jinak naposledy prozkoumaný
      const hov = this.hover && !SPECIAL.has(this.hover) ? slotItem(this.hover) : null;
      const d = hov ? describe(hov) : this.examined;
      if (this.invDesc.text !== d) this.invDesc.setText(d);
    }
    G.dirty = false;
  }
}

// ---------- ikony rozhraní kreslené kódem (64×64) ----------
function drawBag(c) {
  // kožený vak se šňůrkou a přezkou
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(32, 58, 20, 4, 0, 0, 7); c.fill();
  c.fillStyle = '#7a4e2a';
  c.beginPath(); c.moveTo(18, 22); c.quadraticCurveTo(8, 40, 13, 54); c.lineTo(51, 54); c.quadraticCurveTo(56, 40, 46, 22); c.closePath(); c.fill();
  c.fillStyle = '#93623a';
  c.beginPath(); c.moveTo(20, 24); c.quadraticCurveTo(13, 40, 17, 50); c.lineTo(30, 50); c.quadraticCurveTo(26, 36, 28, 24); c.closePath(); c.fill();
  c.fillStyle = '#5e3a1e'; c.fillRect(17, 18, 30, 6);                  // hrdlo
  c.strokeStyle = '#d8c08a'; c.lineWidth = 2;                             // šňůrka
  c.beginPath(); c.moveTo(20, 21); c.lineTo(44, 21); c.stroke();
  c.beginPath(); c.moveTo(32, 21); c.quadraticCurveTo(24, 10, 30, 8); c.moveTo(32, 21); c.quadraticCurveTo(40, 10, 34, 8); c.stroke();
  c.fillStyle = '#5e3a1e'; c.fillRect(24, 32, 16, 12);                   // kapsa
  c.fillStyle = '#c8a050'; c.fillRect(30, 36, 4, 4);                     // přezka
}

function drawFloorIcon(c) {
  // šipka dolů na dlažbu
  c.fillStyle = '#5a5248'; c.fillRect(6, 46, 52, 10);
  c.fillStyle = '#3a342c'; c.fillRect(6, 46, 52, 2); c.fillRect(22, 48, 2, 8); c.fillRect(40, 48, 2, 8);
  c.fillStyle = '#d8c890';
  c.fillRect(28, 8, 8, 20);
  c.beginPath(); c.moveTo(18, 26); c.lineTo(46, 26); c.lineTo(32, 42); c.closePath(); c.fill();
}
