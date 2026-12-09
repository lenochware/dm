// Ukládání a načítání hry (localStorage)
import { G } from './state.js';
import { peekNextId, setNextId } from './util.js';

const KEY = 'hlubiny_sede_veze_save_v1';

export function hasSave() {
  try { return !!localStorage.getItem(KEY); } catch (e) { return false; }
}

export function saveGame() {
  const data = {
    v: 1, nextId: peekNextId(), savedAt: new Date().toISOString(),
    state: {
      li: G.li, party: G.party, held: G.held, tick: G.tick, levels: G.levels, visited: G.visited,
      magicLight: G.magicLight, magicLightT: G.magicLightT, shield: G.shield, shieldT: G.shieldT,
      knownSpells: G.knownSpells,
    },
  };
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
}

export function loadGame() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { return false; }
  if (!raw) return false;
  const d = JSON.parse(raw);
  if (d.v !== 1) return false;
  Object.assign(G, d.state);
  setNextId(d.nextId);
  G.projectiles = []; G.effects = [];
  G.over = false; G.won = false; G.resting = false;
  G.dirty = true; G.started = true;
  return true;
}
