// Dynamické objekty ve 3D pohledu: předměty (na zemi, na nábytku, ve výklenku), nepřátelé,
// letící střely a krátké efekty. Všechno jsou billboardy (obrázky natočené ke kameře).
// Každý snímek se porovná stav hry s tím, co je ve scéně: nové se přidá, zmizelé se odebere.
import { G } from './state.js';
import { DX, DY } from './util.js';
import { drawIcon, iconKey } from './items.js';
import { MONSTERS } from './monsters.js';
import { SPR } from './sprites.js';
import { SIZE, HEIGHT, EYE, cellX, cellZ, ALCOVE_SILL, ALCOVE_D } from './dungeon.js';

// rozmístění předmětů v rámci políčka (v jednotkách světa od středu)
const SPOTS = [[-0.4, -0.35], [0.4, 0.35], [-0.35, 0.42], [0.42, -0.38], [0, 0], [-0.55, 0.05], [0.55, -0.05], [0.05, 0.55], [-0.05, -0.55]];
// výška horní desky nábytku, na které leží předměty (zavřená truhla je skrývá)
const PROP_TOP = { table: 0.9, altar: 1.12, chest: 0.42 };
const ITEM_SIZE = 0.42;

// poloha předmětu ležícího na zemi (střed obrázku na podlaze) ve světových souřadnicích
export function floorItemPos(cx, cy, it, i = 0) {
  const [ox, oz] = SPOTS[(it.spot ?? i) % SPOTS.length];
  return { x: cellX(cx) + ox, z: cellZ(cy) + oz };
}
// střely: velikost obrázku a světlo, které nesou
const PROJ_LOOK = {
  fireball: { size: 0.6, light: [0xff7a28, 2.6, 6] },
  ember: { size: 0.55, light: [0xff9040, 1.6, 4] },
  bolt: { size: 0.6, light: [0x9ad8ff, 1.6, 4] },
  force: { size: 0.7 },
  spore: { size: 0.7 },
  item: { size: ITEM_SIZE },
};
const PROJ_SPR = { fireball: 'fireball', ember: 'ember', bolt: 'bolt', force: 'force', spore: 'sporecloud' };

// ---------- textury ----------
export function iconTexKey(scene, it) {
  const k = iconKey(it);
  if (!scene.textures.exists(k)) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    drawIcon(ctx, it);
    scene.textures.addCanvas(k, c);
  }
  return k;
}

function sprKey(scene, name) {
  const k = 'spr_' + name;
  if (!scene.textures.exists(k)) {
    const src = SPR[name]?.canvas;
    if (!src) return null;
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    scene.textures.addCanvas(k, c);
  }
  return k;
}

function numKey(scene, text) {
  const k = 'num_' + text;
  if (!scene.textures.exists(k)) {
    const c = document.createElement('canvas');
    c.width = 96; c.height = 48;
    const x = c.getContext('2d');
    x.font = 'bold 36px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 6; x.strokeStyle = '#000'; x.strokeText(text, 48, 25);
    x.fillStyle = '#ffd040'; x.fillText(text, 48, 25);
    scene.textures.addCanvas(k, c);
  }
  return k;
}

export class ActorView {
  constructor(view) {
    this.view = view;
    this.scene = view.scene;
    this.world = view.world;
    this.lv = view.lv;
    this.items = new Map();   // id předmětu -> { bb, tex }
    this.mons = new Map();    // id nepřítele -> { bb, tex, x, z }
    this.projs = new Map();   // objekt střely -> { bb, light, tex }
    this.fx = new Map();      // objekt efektu -> { bb, light }
  }

  billboard(x, y, z, tex, w, h, data) {
    const bb = this.world.addBillboard(x, y, z, tex).setUpright(true).setOrigin(0.5, 1).setSize(w, h);
    // osvětlení scény je na malé obrázky příliš slabé (nepřítel v chodbě by splynul se tmou),
    // proto bez světel a s jasem podle vzdálenosti od hrdiny (viz shade)
    bb.setLighting(false);
    if (data) bb.data = data;
    return bb;
  }

  // teplý tón ubývající se vzdáleností; red = zásah
  shade(bb, red = false) {
    const d = Math.hypot(bb.x - (this.view.camX ?? 0), bb.z - (this.view.camZ ?? 0));
    const b = Math.max(0.2, Math.min(0.72, 0.8 - d * 0.05));
    if (red) { bb.setTint(0xff5040); return; }
    const r = Math.round(255 * b), g = Math.round(255 * b * 0.88), bl = Math.round(255 * b * 0.74);
    bb.setTint((r << 16) | (g << 8) | bl);
  }

  // ---------- předměty ----------
  // seznam všech viditelných předmětů patra s polohou ve světě
  itemPlaces() {
    const lv = this.lv, out = [];
    for (const [k, list] of Object.entries(lv.floor)) {
      if (!list || !list.length) continue;
      const [cx, cy] = k.split(',').map(Number);
      const prop = lv.props[k];
      let y = 0;
      if (prop) {
        if (prop.type === 'chest' && !prop.open) continue;
        y = PROP_TOP[prop.type] ?? 0;
      }
      list.forEach((it, i) => {
        const [ox, oz] = SPOTS[(it.spot ?? i) % SPOTS.length];
        const s = prop ? 0.45 : 1; // na nábytku blíž u sebe
        out.push({ it, x: cellX(cx) + ox * s, y, z: cellZ(cy) + oz * s,
          data: prop ? { kind: 'prop', prop, item: it } : { kind: 'items', x: cx, y: cy, item: it } });
      });
    }
    for (const dec of Object.values(lv.decor)) {
      if (dec.type !== 'alcove' || !dec.items.length) continue;
      const f = dec.face;
      // dno výklenku: líc zdi, kousek dovnitř; předměty vedle sebe podél zdi
      const px = cellX(dec.wx) + DX[f] * (SIZE / 2 - ALCOVE_D / 2);
      const pz = cellZ(dec.wy) + DY[f] * (SIZE / 2 - ALCOVE_D / 2);
      const n = dec.items.length;
      dec.items.forEach((it, i) => {
        const along = (i - (n - 1) / 2) * 0.3;
        out.push({ it, x: px + DY[f] * along, y: ALCOVE_SILL, z: pz - DX[f] * along, data: { kind: 'decor', dec, item: it } });
      });
    }
    return out;
  }

  syncItems() {
    const seen = new Set();
    for (const pl of this.itemPlaces()) {
      const id = pl.it.id;
      seen.add(id);
      const tex = iconTexKey(this.scene, pl.it);
      let e = this.items.get(id);
      if (!e) {
        e = { bb: this.billboard(pl.x, pl.y, pl.z, tex, ITEM_SIZE, ITEM_SIZE, pl.data), tex };
        this.items.set(id, e);
      } else {
        e.bb.x = pl.x; e.bb.y = pl.y; e.bb.z = pl.z; e.bb.data = pl.data;
        if (e.tex !== tex) { e.bb.setTexture(tex); e.tex = tex; }
      }
      this.shade(e.bb);
    }
    for (const [id, e] of this.items) if (!seen.has(id)) { e.bb.destroy(); this.items.delete(id); }
  }

  // ---------- nepřátelé ----------
  syncMonsters(delta) {
    const seen = new Set();
    const step = 7 * delta / 1000; // plynulý přesun mezi políčky (jednotky/s)
    for (const m of this.lv.monsters) {
      if (m.hp <= 0) continue;
      seen.add(m.id);
      const d = MONSTERS[m.t];
      const tex = sprKey(this.scene, m.atkAnim > 0 ? m.t + '_atk' : m.t);
      const tx = cellX(m.x), tz = cellZ(m.y);
      let e = this.mons.get(m.id);
      const sz = d.size * 1.9;
      if (!e) {
        e = { bb: this.billboard(tx, (d.z || 0) * HEIGHT, tz, tex, sz, sz, { kind: 'monster', m }), tex, x: tx, z: tz };
        // žhavá stvoření svítí (bludička)
        if (d.fireImmune) e.light = this.world.addLight(tx, 1.4, tz, 5, 0xff8a3a, 1.4);
        this.mons.set(m.id, e);
      }
      // plynulý pohyb k logické poloze (při velkém skoku přeskočit)
      const dx = tx - e.x, dz = tz - e.z, dist = Math.hypot(dx, dz);
      if (dist > SIZE * 2) { e.x = tx; e.z = tz; } else if (dist > 0) {
        const k = Math.min(1, step / dist);
        e.x += dx * k; e.z += dz * k;
      }
      // lehké pohupování při chůzi, u létajících vznášení
      // spící: přikrčený, jen pomalé dýchání
      const t = performance.now();
      const bob = m.asleep ? -0.06 * (d.size || 1) + Math.sin(t / 900 + m.id) * 0.012
        : d.z ? Math.sin(t / 300 + m.id) * 0.08 : (dist > 0.05 ? Math.abs(Math.sin(dist * 3)) * 0.05 : 0);
      e.bb.x = e.x; e.bb.z = e.z; e.bb.y = (m.asleep ? 0 : (d.z || 0) * HEIGHT) + bob;
      if (e.tex !== tex) { e.bb.setTexture(tex); e.tex = tex; }
      if (e.light) {
        // svítící stvoření se nestíní, jen mihotá
        e.light.setPosition(e.x, e.bb.y + sz * 0.5, e.z);
        e.light.intensity = 1.3 + Math.sin(performance.now() / 90 + m.id) * 0.25;
        e.bb.setTint(m.hurt > 0 ? 0xff5040 : 0xffffff);
      } else this.shade(e.bb, m.hurt > 0);
    }
    for (const [id, e] of this.mons) {
      if (seen.has(id)) continue;
      e.bb.destroy();
      if (e.light) this.world.removeLight(e.light);
      this.mons.delete(id);
    }
  }

  // ---------- střely ----------
  syncProjectiles(alpha) {
    const seen = new Set();
    for (const pr of G.projectiles) {
      seen.add(pr);
      const look = PROJ_LOOK[pr.kind] || { size: 0.6 };
      const tex = pr.kind === 'item' ? iconTexKey(this.scene, pr.item) : sprKey(this.scene, PROJ_SPR[pr.kind]);
      // poloha mezi minulým a současným tickem
      const fx = pr.px + (pr.x - pr.px) * alpha, fy = pr.py + (pr.y - pr.py) * alpha;
      const X = fx * SIZE, Z = fy * SIZE;
      let e = this.projs.get(pr);
      // hrdina hází a střílí z výšky ruky (kousek pod očima), hozený předmět cestou klesá
      let mid = 1.15;
      if (pr.owner !== 'monster') {
        const flown = e ? Math.hypot(X - e.sx, Z - e.sz) / SIZE : 0;
        mid = EYE + 0.15 - (pr.kind === 'item' ? Math.min(0.5, 0.015 * flown * flown) : 0);
      }
      const Y = mid - look.size / 2;
      if (!e) {
        e = { bb: this.billboard(X, Y, Z, tex, look.size, look.size), tex, sx: X, sz: Z };
        if (look.light) e.light = this.world.addLight(X, Y + look.size / 2, Z, look.light[2], look.light[0], look.light[1]);
        this.projs.set(pr, e);
      }
      e.bb.x = X; e.bb.y = Y; e.bb.z = Z;
      if (pr.kind === 'item') this.shade(e.bb); // ohnivé střely svítí samy
      if (e.light) e.light.setPosition(X, Y + look.size / 2, Z);
      if (pr.kind === 'fireball' && Math.random() < 0.6) this.view.fire.emitParticle(1, X, Y + look.size / 2, Z);
    }
    for (const [pr, e] of this.projs) {
      if (seen.has(pr)) continue;
      e.bb.destroy();
      if (e.light) this.world.removeLight(e.light);
      this.projs.delete(pr);
    }
  }

  // ---------- efekty (výbuch, číslo zásahu, záblesk) ----------
  syncEffects(delta) {
    const seen = new Set();
    for (const ef of G.effects) {
      if (ef.spr === 'sparkle') continue; // záblesk teleportu dělá DungeonView částicemi
      seen.add(ef);
      let e = this.fx.get(ef);
      const X = ef.x * SIZE, Z = ef.y * SIZE;
      if (!e) {
        if (ef.spr === 'hitnum') {
          e = { bb: this.billboard(X, 1.5, Z, numKey(this.scene, ef.text), 0.7, 0.35), rise: 0 };
        } else if (ef.spr === 'poof') {
          // zánik nepřítele: záblesk a roj jisker v místě, kde stál
          const s = ef.size || 0.7, Y = ef.z * HEIGHT + s * 0.9;
          const em = ef.fire ? this.view.fire : this.view.puff;
          em.emitParticle(Math.round(45 * s), X, Y - s * 0.4, Z);
          em.emitParticle(Math.round(30 * s), X, Y + s * 0.3, Z);
          e = { light: this.world.addLight(X, Y, Z, 5, ef.fire ? 0xff8030 : 0xffe2b0, 1.6) };
        } else {
          const tex = sprKey(this.scene, ef.spr);
          if (!tex) continue;
          const s = (ef.size || 0.6) * 2;
          e = { bb: this.billboard(X, 1.15 - s / 2, Z, tex, s, s) };
          if (ef.spr === 'explosion') {
            e.light = this.world.addLight(X, 1.2, Z, 8, 0xff8030, 4);
            this.view.fire.emitParticle(30, X, 1.1, Z);
          }
        }
        this.fx.set(ef, e);
      }
      if (!e.bb) { /* jen světlo */ }
      else if (ef.spr === 'hitnum') { e.rise += delta / 1000 * 0.5; e.bb.y = 1.5 + e.rise; }
      else if (ef.spr === 'fog' || ef.spr === 'sporecloud') this.shade(e.bb);
      if (e.light) e.light.intensity *= Math.pow(0.02, delta / 1000);
    }
    for (const [ef, e] of this.fx) {
      if (seen.has(ef)) continue;
      if (e.bb) e.bb.destroy();
      if (e.light) this.world.removeLight(e.light);
      this.fx.delete(ef);
    }
  }

  update(time, delta, alpha) {
    this.syncItems();
    this.syncMonsters(delta);
    this.syncProjectiles(alpha);
    this.syncEffects(delta);
  }
}
