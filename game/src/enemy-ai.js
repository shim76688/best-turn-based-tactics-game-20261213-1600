// Enemy AI: scores every reachable tile + target, prefers kills, cover, safety.
import { reachableTiles, pathTo, manhattan, terrainAt, key } from './pathfinding.js';
import { forecast, canAttackFrom, abilityOf } from './combat.js';

export function planEnemyTurn(grid, units, unit) {
  const foes = units.filter(u => u.alive && u.side !== unit.side);
  const allies = units.filter(u => u.alive && u.side === unit.side);
  const { stops, parent } = reachableTiles(grid, units, unit);
  const ability = abilityOf(unit);
  let best = null;
  const consider = (score, plan) => { if (!best || score > best.score) best = { score, ...plan }; };

  for (const k of stops.keys()) {
    const [x, y] = k.split(',').map(Number);
    const terr = terrainAt(grid, x, y);
    const coverScore = terr.def * 2.2 + terr.avoid * 0.09;
    const nearestFoe = Math.min(...foes.map(f => Math.abs(f.x - x) + Math.abs(f.y - y)), 99);
    // danger: how many foes could hit this tile next phase
    let danger = 0;
    for (const f of foes) if (Math.abs(f.x - x) + Math.abs(f.y - y) <= f.move + f.maxR) danger += f.atk * 0.16;
    const hpFrac = unit.hp / unit.maxHp;
    let base = coverScore - danger * (hpFrac < 0.35 ? 1.7 : 1);
    if (unit.maxR >= 2) base += Math.max(0, 3 - Math.abs(nearestFoe - 3)) * 1.4; // ranged keep distance
    else base -= nearestFoe * 0.85; // melee close in
    if (grid[y][x] === '+') base += unit.hp < unit.maxHp ? 5 : 1.5;

    const ghost = { ...unit, x, y };
    for (const foe of foes) {
      if (!canAttackFrom(grid, ghost, x, y, foe)) continue;
      const fc = forecast(grid, ghost, foe);
      let score = base + fc.dmg * (fc.hit / 100) * 2.1;
      if (fc.dmg >= foe.hp) score += 60 + foe.level * 4;               // secure the kill
      score += (1 - foe.hp / foe.maxHp) * 14;                          // focus the wounded
      if (foe.cls === 'cleric' || foe.cls === 'mage') score += 7;      // hunt soft value
      if (fc.counter) score -= fc.counter.dmg * (fc.counter.hit / 100) * 1.5;
      if (fc.counter && fc.counter.dmg >= unit.hp) score -= 45;        // don't suicide
      consider(score, { dest: { x, y }, target: foe, kind: 'attack' });
      // ability on single target (venom / pierce / whirl handled below)
      if (unit.cd <= 0 && (ability.id === 'venom' || ability.id === 'pierce')) {
        consider(score + 9, { dest: { x, y }, target: foe, kind: 'ability' });
      }
    }
    if (unit.cd <= 0 && (ability.id === 'nova' || ability.id === 'rain')) {
      const minD = ability.id === 'rain' ? 2 : 1, maxD = ability.id === 'rain' ? 4 : 3;
      for (const foe of foes) {
        const d = Math.abs(foe.x - x) + Math.abs(foe.y - y);
        if (d < minD || d > maxD) continue;
        const caught = foes.filter(f => Math.abs(f.x - foe.x) <= 1 && Math.abs(f.y - foe.y) <= 1);
        const friendly = allies.filter(a => a !== unit && Math.abs(a.x - foe.x) <= 1 && Math.abs(a.y - foe.y) <= 1);
        let score = base + caught.length * 17 - friendly.length * 26;
        if (caught.some(f => f.hp <= unit.atk)) score += 30;
        if (caught.length >= 2 || (caught.length === 1 && caught[0].hp <= 12)) consider(score, { dest: { x, y }, target: foe, kind: 'ability' });
      }
    }
    if (unit.cd <= 0 && ability.id === 'whirl') {
      const adj = foes.filter(f => manhattan({ x, y }, f) === 1);
      if (adj.length >= 2) consider(base + adj.length * 16, { dest: { x, y }, target: adj[0], kind: 'ability' });
    }
    if (ability.id === 'mend') {
      for (const ally of allies) {
        if (ally.hp >= ally.maxHp - 4) continue;
        if (Math.abs(ally.x - x) + Math.abs(ally.y - y) > 3) continue;
        consider(base + 34 + (ally.maxHp - ally.hp), { dest: { x, y }, target: ally, kind: 'ability' });
      }
    }
    // plain move (advance / hold cover) as fallback
    consider(base + (unit.cls === 'warlord' ? -nearestFoe * 0.4 : 0), { dest: { x, y }, target: null, kind: 'wait' });
  }
  if (!best) return { dest: { x: unit.x, y: unit.y }, path: [], target: null, kind: 'wait' };
  best.path = pathTo(parent, unit, best.dest.x, best.dest.y);
  return best;
}
export { key };
