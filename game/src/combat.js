// Combat maths: forecasts with terrain reasons, hit/crit rolls, counters.
import { terrainAt, manhattan } from './pathfinding.js';
import { classOf } from './units.js';

export function effectiveMaxRange(grid, unit) {
  const onHill = grid[unit.y][unit.x] === 'H';
  const ranged = unit.maxR >= 2;
  return unit.maxR + (onHill && ranged ? 1 : 0);
}
export function canAttackFrom(grid, attacker, ax, ay, target) {
  const d = Math.abs(ax - target.x) + Math.abs(ay - target.y);
  const maxR = attacker.maxR + ((grid[ay][ax] === 'H' && attacker.maxR >= 2) ? 1 : 0);
  return d >= attacker.minR && d <= maxR;
}

export function forecast(grid, attacker, defender, opts = {}) {
  const terr = terrainAt(grid, defender.x, defender.y);
  const coverDef = opts.ignoreCover ? 0 : terr.def;
  const coverAvoid = opts.ignoreCover ? 0 : terr.avoid;
  const dmg = Math.max(1, Math.round((attacker.atk - defender.def - coverDef) * (opts.scale || 1)));
  const spdEdge = (attacker.spd - defender.spd) * 2;
  const hit = Math.max(5, Math.min(100, attacker.hit + spdEdge - coverAvoid + (opts.hitBonus || 0)));
  const crit = Math.max(0, Math.min(60, 5 + (attacker.spd - defender.spd) * 2 + (attacker.cls === 'rogue' ? 15 : 0)));
  const reasons = [];
  if (coverDef) reasons.push(`${terr.name} +${coverDef} DEF`);
  if (coverAvoid) reasons.push(`${terr.name} +${coverAvoid} avoid`);
  if (opts.ignoreCover) reasons.push('cover ignored');
  if (spdEdge > 0) reasons.push(`faster +${spdEdge} hit`);
  if (spdEdge < 0) reasons.push(`slower ${spdEdge} hit`);
  let counter = null;
  if (!opts.noCounter && defender.alive && canAttackFrom(grid, defender, defender.x, defender.y, attacker)) {
    const back = forecast(grid, defender, attacker, { noCounter: true });
    counter = { dmg: back.dmg, hit: back.hit, crit: back.crit };
  }
  return { dmg, hit, crit, counter, reasons, dist: manhattan(attacker, defender) };
}

export function rollAttack(fc) {
  const roll = Math.random() * 100;
  if (roll >= fc.hit) return { hit: false, crit: false, dmg: 0, roll };
  const crit = Math.random() * 100 < fc.crit;
  return { hit: true, crit, dmg: crit ? Math.round(fc.dmg * 1.8) : fc.dmg, roll };
}

export function missReason(grid, attacker, defender) {
  const terr = terrainAt(grid, defender.x, defender.y);
  if (terr.avoid >= 20) return `${defender.name} slips behind the ${terr.name.toLowerCase()} — cover saved them!`;
  if (terr.avoid > 0) return `The ${terr.name.toLowerCase()} spoils the angle — miss!`;
  if (defender.spd > attacker.spd + 2) return `${defender.name} is too quick — dodged!`;
  return 'Wide! The strike misses.';
}
export function abilityOf(unit) { return classOf(unit).ability; }
