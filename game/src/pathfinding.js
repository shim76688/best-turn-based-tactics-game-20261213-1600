// Grid movement: Dijkstra over terrain costs, path reconstruction, range rings.
import { TERRAIN, COLS, ROWS } from './maps.js';

export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function tileAt(grid, x, y) { return inBounds(x, y) ? grid[y][x] : '#'; }
export function terrainAt(grid, x, y) { return TERRAIN[tileAt(grid, x, y)]; }
export function unitAt(units, x, y) { return units.find(u => u.alive && u.x === x && u.y === y) || null; }

// All tiles a unit can stop on, with cheapest cost and parent pointers.
// Enemies block passage; allies can be passed through but not stopped on.
export function reachableTiles(grid, units, unit) {
  const dist = new Map(), parent = new Map();
  const start = key(unit.x, unit.y);
  dist.set(start, 0);
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = queue.shift();
    if (d > dist.get(key(x, y))) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const cost = terrainAt(grid, nx, ny).cost;
      if (cost > 50) continue;
      const occ = unitAt(units, nx, ny);
      if (occ && occ.side !== unit.side) continue;
      const nd = d + cost;
      if (nd > unit.move) continue;
      if (nd < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), nd);
        parent.set(key(nx, ny), key(x, y));
        queue.push([nd, nx, ny]);
      }
    }
  }
  const stops = new Map();
  for (const [k, d] of dist) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(units, x, y);
    if (!occ || occ === unit) stops.set(k, d);
  }
  return { stops, parent, dist };
}

export function pathTo(parent, unit, tx, ty) {
  const path = [];
  let k = key(tx, ty);
  const start = key(unit.x, unit.y);
  while (k && k !== start) {
    const [x, y] = k.split(',').map(Number);
    path.unshift({ x, y });
    k = parent.get(k);
  }
  return path;
}

// Tiles at Manhattan distance in [minR, maxR] from a point (attack ring).
export function ringTiles(cx, cy, minR, maxR) {
  const out = [];
  for (let y = cy - maxR; y <= cy + maxR; y++)
    for (let x = cx - maxR; x <= cx + maxR; x++) {
      if (!inBounds(x, y)) continue;
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d >= minR && d <= maxR) out.push({ x, y });
    }
  return out;
}

// Every tile from which `unit` could attack after moving (threat preview).
export function threatTiles(grid, units, unit, maxR) {
  const { stops } = reachableTiles(grid, units, unit);
  const set = new Set();
  for (const k of stops.keys()) {
    const [x, y] = k.split(',').map(Number);
    for (const t of ringTiles(x, y, unit.minR, maxR)) set.add(key(t.x, t.y));
  }
  return set;
}
