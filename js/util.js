// Obecné pomocné funkce a konstanty
export const N = 0, E = 1, S = 2, W = 3;
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
export const DIR_NAMES = ['sever', 'východ', 'jih', 'západ'];

export const TICK_MS = 166; // ~6 ticků za sekundu

export function turnLeft(d) { return (d + 3) & 3; }
export function turnRight(d) { return (d + 1) & 3; }
export function opposite(d) { return (d + 2) & 3; }
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function key(x, y) { return x + ',' + y; }
export function key3(x, y, d) { return x + ',' + y + ',' + d; }

// Deterministický generátor (pro textury), plus běžná náhoda pro hru
export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function rand(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
export function chance(p) { return Math.random() < p; }
export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// Barva RGBA -> Uint32 (little-endian ABGR pro ImageData)
export function rgba(r, g, b, a = 255) {
  return ((a & 255) << 24 | (b & 255) << 16 | (g & 255) << 8 | (r & 255)) >>> 0;
}

let uid = 1;
export function nextId() { return uid++; }
export function setNextId(v) { uid = v; }
export function peekNextId() { return uid; }
