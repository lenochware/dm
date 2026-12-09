// Sdílený stav hry
export const G = {
  levels: [],      // vytvořená patra (null = ještě nenačteno)
  li: 0,           // index aktuálního patra
  party: null,
  held: null,      // předmět drženy kurzorem
  tick: 0,
  projectiles: [],
  effects: [],
  msgs: [],
  magicLight: 0,   // síla kouzla světla
  magicLightT: 0,  // zbývající ticky
  shield: 0, shieldT: 0,
  resting: false,
  over: false, won: false,
  knownSpells: [],
  dirty: true,
  started: false,
};

export function L() { return G.levels[G.li]; }

const listeners = [];
export function onMsg(fn) { listeners.push(fn); }
export function msg(text, cls = '') {
  const m = { text, cls };
  G.msgs.push(m);
  if (G.msgs.length > 60) G.msgs.shift();
  for (const f of listeners) f(m);
}
