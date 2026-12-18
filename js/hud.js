// Rozhraní prototypu ve Phaseru: box hrdiny, minimapa, zprávy, nápověda, inventář, překryvné obrazovky
import { G, L, onMsg } from './state.js';
import { DX, DY, key } from './util.js';
import { charAt, isPassable, propAt } from './map.js';
import { SKILLS, SLOT_NAMES, PACK_SIZE, maxMana, skillLevel, load, maxLoad } from './party.js';
import { drawPortrait } from './portrait.js';
import { slotItem, describe } from './inventory.js';
import { actionsFor, ACTIONS } from './combat.js';
import { iconTexKey } from './actors.js';

const W = 800, H = 600;
const DEPTH = 10;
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
  '1 / 2 / 3 nebo tlačítka nad hrdinou – akce zbraně v pravé ruce',
  'Klik na hrdinu nebo I – inventář (předměty jdou přetahovat)',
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
    this.on = handlers;   // { hero(), fullscreen(), overlay(kind), slot(id), mouth(), eye(), action(i) }
    this.lines = [];
    this.mapVisible = true;
    this.mapTime = 0;
    this.slotWidgets = [];
    this.dragFrom = null;
    this.buildHero();
    this.buildActions();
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
    if (id === 'mouth') this.on.mouth();
    else if (id === 'eye') this.on.eye();
    else this.on.slot(id);
  }

  slotUp(id) {
    // přetažení: tlačítko stisknuté na jednom slotu, puštěné nad jiným
    if (this.dragFrom && this.dragFrom !== id && !this.dragHadHeld && G.held) {
      if (id === 'mouth') this.on.mouth();
      else if (id === 'eye') this.on.eye();
      else this.on.slot(id);
    }
    this.dragFrom = null;
  }

  drawSlots() {
    for (const w of this.slotWidgets) {
      if (w.id === 'mouth' || w.id === 'eye') continue;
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

  // ---------- box hrdiny ----------
  buildHero() {
    const s = this.scene;
    const x = 8, y = H - 104, w = 352, h = 96;
    this.heroRect = { x, y, w, h };
    const g = s.add.graphics().setDepth(DEPTH);
    this.panel(g, x, y, w, h);
    // klikací plocha (zároveň brání kliknutí do světa pod boxem)
    this.hitArea(x, y, w, h).setOrigin(0).setDepth(DEPTH).setInteractive({ useHandCursor: true })
      .on('pointerdown', (p) => { if (p.button === 0) this.on.hero(); });
    this.portraitTex = s.textures.createCanvas('hero_portrait', 96, 96);
    s.add.image(x + 8, y + 8, 'hero_portrait').setOrigin(0).setDisplaySize(80, 80).setDepth(DEPTH + 1);
    this.heroName = this.text(x + 98, y + 7, '', 15, '#f0e2c0', { fontFamily: SERIF, fontStyle: 'bold' });
    this.bars = s.add.graphics().setDepth(DEPTH + 1);
    this.barText = [0, 1, 2].map((i) => this.text(x + 206, y + 30 + i * 19, '', 11, '#cfc6b4'));
    // ruce (klik do slotu bere a vkládá předměty, inventář se tím neotevře)
    for (let i = 0; i < 2; i++) {
      const sx = x + 262 + i * 44, sy = y + 30;
      g.fillStyle(0x0c0a07, 1).fillRect(sx, sy, 40, 40);
      g.lineStyle(1, 0x5a4a32, 1).strokeRect(sx + 0.5, sy + 0.5, 39, 39);
      this.text(sx + 20, sy + 44, i ? 'levá' : 'pravá', 10, '#8a7e68').setOrigin(0.5, 0);
      this.makeSlot(i ? 'handL' : 'handR', sx, sy, 40, null);
    }
    this.portraitState = '';
  }

  // ---------- akce zbraně v pravé ruce (nad boxem hrdiny) ----------
  buildActions() {
    const s = this.scene;
    const { x, y } = this.heroRect;
    this.actG = s.add.graphics().setDepth(DEPTH);
    this.actBtns = [];
    for (let i = 0; i < 3; i++) {
      const bx = x + i * 118, by = y - 30, bw = 114, bh = 25;
      const t = this.text(bx + bw / 2, by + bh / 2, '', 12, '#e8dcc0').setOrigin(0.5);
      const z = this.hitArea(bx, by, bw, bh).setOrigin(0).setDepth(DEPTH + 2).setInteractive({ useHandCursor: true })
        .on('pointerdown', (p) => { if (p.button === 0) this.on.action(i); });
      this.actBtns.push({ x: bx, y: by, w: bw, h: bh, t, z });
    }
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
      b.t.setColor(cool ? '#7a705e' : '#e8dcc0');
      g.fillStyle(PANEL, 0.85).fillRoundedRect(b.x, b.y, b.w, b.h, 4);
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
    const { x, y } = this.heroRect;
    const g = this.bars.clear();
    const bars = [
      [m.hp, m.maxHp, 0xc0392b],
      [m.st, m.maxSt, 0xc9a227],
      [m.mana, maxMana(m), 0x3d6fd1],
    ];
    bars.forEach(([v, max, col], i) => {
      const bx = x + 98, by = y + 33 + i * 19, bw = 104, bh = 10;
      g.fillStyle(0x000000, 0.7).fillRect(bx, by, bw, bh);
      g.fillStyle(col, 1).fillRect(bx, by, Math.max(0, Math.min(1, v / max)) * bw, bh);
      g.lineStyle(1, 0x3a3022, 1).strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      this.barText[i].setText(Math.round(v) + '/' + Math.round(max));
    });
  }

  // ---------- horní lišta ----------
  buildTop() {
    const s = this.scene;
    this.levelName = this.text(10, 8, '', 16, '#e8d8b0', { fontFamily: SERIF, stroke: '#000', strokeThickness: 3 });
    this.hint = this.text(10, 30, 'H – nápověda', 11, '#9a8e78', { stroke: '#000', strokeThickness: 2 });
    this.status = this.text(10, 46, '', 12, '#ffd080', { stroke: '#000', strokeThickness: 3 });
    // tlačítko celé obrazovky
    const fx = 10, fy = 66, g = s.add.graphics().setDepth(DEPTH);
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
    const t = this.text(372, 0, m.text, 13, MSG_COLOR[m.cls] || MSG_COLOR[''], {
      stroke: '#000', strokeThickness: 3, wordWrap: { width: 420, useAdvancedWrap: true },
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
      t.setPosition(372, y);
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
    this.panel(g, 150, 170, 500, 200, 0.92);
    c.add(g);
    c.add(this.text(400, 184, 'Ovládání', 18, '#f0e2c0', { fontFamily: SERIF }).setOrigin(0.5, 0));
    c.add(this.text(170, 218, HELP_TEXT, 13, '#d8d0c0', { lineSpacing: 6 }));
  }

  toggleHelp(v) { this.help.setVisible(v ?? !this.help.visible); return this.help.visible; }

  // ---------- inventář ----------
  buildInventory() {
    const s = this.scene;
    const c = this.inv = s.add.container(0, 0).setDepth(DEPTH + 4).setVisible(false);
    const x = 60, y = 40, w = 680, h = 440;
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
    const box = (sx, sy, edge = 0x5a4a32) => {
      g.fillStyle(0x0c0a07, 1).fillRect(sx, sy, S, S);
      g.lineStyle(1, edge, 1).strokeRect(sx + 0.5, sy + 0.5, S - 1, S - 1);
    };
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
    // popis předmětu (najetí myší, oko, svitky)
    g.lineStyle(1, 0x3a3022, 1).lineBetween(x + 20, y + 342, x + w - 20, y + 342);
    this.invDesc = this.text(x + 20, y + 352, '', 13, '#e0d4b8', { wordWrap: { width: w - 40, useAdvancedWrap: true }, lineSpacing: 3 });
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
    this.ovTitle = this.text(W / 2, 150, '', 40, '#f0dca8', { fontFamily: SERIF, stroke: '#000', strokeThickness: 4 }).setOrigin(0.5);
    this.ovText = this.text(W / 2, 230, '', 15, '#d8d0c0', { align: 'center', wordWrap: { width: 560 }, lineSpacing: 4 }).setOrigin(0.5, 0);
    this.ovHelp = this.text(W / 2, 330, '', 13, '#b8ae98', { align: 'center', lineSpacing: 6 }).setOrigin(0.5, 0);
    this.ovClick = this.text(W / 2, 540, '', 16, '#ffd080', { fontFamily: SERIF }).setOrigin(0.5);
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
    this.status.setText(paused && !this.isOverlay() && !this.inv.visible && !this.help.visible ? 'Pozastaveno (P)' : G.resting ? 'Odpočinek… (R)' : '');
    if (this.mapVisible && now - this.mapTime > 120) { this.mapTime = now; this.drawMinimap(); }
    this.updateLog(now);
    this.drawSlots();
    this.drawActions();
    this.drawCursor();
    if (this.inv.visible) {
      if (G.tick !== this.invTick || G.dirty) { this.invTick = G.tick; this.fillInventory(); }
      // popis: předmět pod myší, jinak naposledy prozkoumaný
      const hov = this.hover && this.hover !== 'mouth' && this.hover !== 'eye' ? slotItem(this.hover) : null;
      const d = hov ? describe(hov) : this.examined;
      if (this.invDesc.text !== d) this.invDesc.setText(d);
    }
    G.dirty = false;
  }
}
