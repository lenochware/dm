// Rozhraní prototypu ve Phaseru: box hrdiny, minimapa, zprávy, nápověda, inventář, překryvné obrazovky
import { G, L, onMsg } from './state.js';
import { DX, DY, key } from './util.js';
import { charAt, isPassable, propAt } from './map.js';
import { SKILLS, SLOT_NAMES, PACK_SIZE, maxMana, skillLevel } from './party.js';
import { drawPortrait } from './portrait.js';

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
  'Levé tlačítko – páky, tlačítka, nápisy, výklenky…',
  'Klik na hrdinu nebo I – inventář,  M – mapa,  R – odpočinek',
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
    this.on = handlers;   // { hero(), fullscreen(), overlay(kind) }
    this.lines = [];
    this.mapVisible = true;
    this.mapTime = 0;
    this.buildHero();
    this.buildTop();
    this.buildMinimap();
    this.buildHelp();
    this.buildInventory();
    this.buildOverlay();
    onMsg((m) => this.pushMsg(m));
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
    s.add.zone(x, y, w, h).setOrigin(0).setDepth(DEPTH).setInteractive({ useHandCursor: true })
      .on('pointerdown', (p) => { if (p.button === 0) this.on.hero(); });
    this.portraitTex = s.textures.createCanvas('hero_portrait', 96, 96);
    s.add.image(x + 8, y + 8, 'hero_portrait').setOrigin(0).setDisplaySize(80, 80).setDepth(DEPTH + 1);
    this.heroName = this.text(x + 98, y + 7, '', 15, '#f0e2c0', { fontFamily: SERIF, fontStyle: 'bold' });
    this.bars = s.add.graphics().setDepth(DEPTH + 1);
    this.barText = [0, 1, 2].map((i) => this.text(x + 206, y + 30 + i * 19, '', 11, '#cfc6b4'));
    // ruce
    this.handSlots = [];
    for (let i = 0; i < 2; i++) {
      const sx = x + 262 + i * 44, sy = y + 30;
      g.fillStyle(0x0c0a07, 1).fillRect(sx, sy, 40, 40);
      g.lineStyle(1, 0x5a4a32, 1).strokeRect(sx + 0.5, sy + 0.5, 39, 39);
      this.text(sx + 20, sy + 44, i ? 'levá' : 'pravá', 10, '#8a7e68').setOrigin(0.5, 0);
      this.handSlots.push({ x: sx, y: sy });
    }
    this.portraitState = '';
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
    s.add.zone(fx, fy, 22, 22).setOrigin(0).setDepth(DEPTH).setInteractive({ useHandCursor: true })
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

  // ---------- inventář (zatím bez předmětů – ty přijdou v druhém kroku prototypu) ----------
  buildInventory() {
    const s = this.scene;
    const c = this.inv = s.add.container(0, 0).setDepth(DEPTH + 4).setVisible(false);
    const x = 60, y = 40, w = 680, h = 440;
    const block = s.add.zone(x, y, w, h).setOrigin(0).setInteractive();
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
    for (const [slot, [sx, sy]] of Object.entries(slotPos)) {
      g.fillStyle(0x0c0a07, 1).fillRect(sx, sy, S, S);
      g.lineStyle(1, 0x5a4a32, 1).strokeRect(sx + 0.5, sy + 0.5, S - 1, S - 1);
      c.add(this.text(sx + S / 2, sy + S / 2, SLOT_NAMES[slot], 9, '#6a604e', { align: 'center', wordWrap: { width: S - 6 } }).setOrigin(0.5));
    }
    // batoh 4 × 3
    c.add(this.text(x + 480, y + 56, 'Batoh', 13, '#b8a888'));
    for (let i = 0; i < PACK_SIZE; i++) {
      const sx = x + 480 + (i % 3) * (S + 4), sy = y + 78 + Math.floor(i / 3) * (S + 4);
      g.fillStyle(0x0c0a07, 1).fillRect(sx, sy, S, S);
      g.lineStyle(1, 0x5a4a32, 1).strokeRect(sx + 0.5, sy + 0.5, S - 1, S - 1);
    }
    c.add(this.text(x + 20, y + h - 30, 'Předměty a jejich přetahování přibudou v druhém kroku prototypu.', 12, '#8a7e68'));
  }

  isInventoryOpen() { return this.inv.visible; }

  toggleInventory(v) {
    const open = v ?? !this.inv.visible;
    this.inv.setVisible(open);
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
      title: ['Hlubiny Šedé věže', 'Prototyp ve Phaseru – krok 1: chůze, mechanismy a světlo.\nSestupte do sklepení Šedé věže. Ohně v pánvích a koších jsou jediné světlo ve tmě.', HELP_TEXT, 'Klikněte pro začátek'],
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
    if (this.inv.visible && G.tick !== this.invTick) { this.invTick = G.tick; this.fillInventory(); }
  }
}
