// Unit classes for Bannerfall: stats, ranges, abilities, silhouettes.
export const CLASSES = {
  blade:  { name: 'Blade',  icon: '⚔', color: '#3f8cff', shape: 'shield', hp: 30, atk: 11, def: 6, spd: 7,  move: 5, minR: 1, maxR: 1, hit: 92,
            ability: { id: 'whirl', name: 'Whirlwind', desc: 'Hit every adjacent enemy for 70% damage.', cd: 3 } },
  lancer: { name: 'Lancer', icon: '♞', color: '#ffb02e', shape: 'lance',  hp: 27, atk: 12, def: 5, spd: 9,  move: 6, minR: 1, maxR: 1, hit: 90,
            ability: { id: 'pierce', name: 'Piercing Charge', desc: 'Strike a foe and the enemy behind it, ignoring cover.', cd: 3 } },
  archer: { name: 'Archer', icon: '➶', color: '#57c84d', shape: 'bow',    hp: 21, atk: 10, def: 3, spd: 8,  move: 5, minR: 2, maxR: 3, hit: 88,
            ability: { id: 'rain', name: 'Arrow Rain', desc: 'Loose a volley over a 3×3 area at range 2–4.', cd: 4 } },
  mage:   { name: 'Mage',   icon: '✦', color: '#b06bff', shape: 'star',   hp: 19, atk: 14, def: 2, spd: 6,  move: 4, minR: 1, maxR: 2, hit: 86,
            ability: { id: 'nova', name: 'Ember Nova', desc: 'Blast a 3×3 area; hills and forest give no cover.', cd: 4 } },
  cleric: { name: 'Cleric', icon: '✚', color: '#ffd94d', shape: 'cross',  hp: 22, atk: 7,  def: 4, spd: 7,  move: 5, minR: 1, maxR: 2, hit: 90,
            ability: { id: 'mend', name: 'Radiant Mend', desc: 'Heal an ally in range 3 for 16 HP and cleanse poison.', cd: 2 } },
  rogue:  { name: 'Rogue',  icon: '☾', color: '#2ee6c8', shape: 'dagger', hp: 23, atk: 10, def: 3, spd: 12, move: 6, minR: 1, maxR: 1, hit: 95,
            ability: { id: 'venom', name: 'Venom Strike', desc: 'A sure hit that poisons for 4 HP over 3 rounds.', cd: 3 } },
  brute:  { name: 'Brute',  icon: '♟', color: '#e05252', shape: 'shield', hp: 34, atk: 12, def: 5, spd: 5,  move: 4, minR: 1, maxR: 1, hit: 86,
            ability: { id: 'whirl', name: 'Whirlwind', desc: 'Hit every adjacent enemy.', cd: 4 } },
  hexer:  { name: 'Hexer',  icon: '☠', color: '#8e44ad', shape: 'star',   hp: 20, atk: 13, def: 2, spd: 6,  move: 4, minR: 1, maxR: 2, hit: 84,
            ability: { id: 'nova', name: 'Hex Nova', desc: 'Blast a 3×3 area.', cd: 4 } },
  stalker:{ name: 'Stalker',icon: '♜', color: '#d35400', shape: 'bow',    hp: 22, atk: 11, def: 3, spd: 9,  move: 5, minR: 2, maxR: 3, hit: 87,
            ability: { id: 'rain', name: 'Arrow Rain', desc: 'Volley a 3×3 area.', cd: 4 } },
  warlord:{ name: 'WARLORD',icon: '♛', color: '#ff2e63', shape: 'crown',  hp: 46, atk: 15, def: 6, spd: 8,  move: 5, minR: 1, maxR: 2, hit: 92,
            ability: { id: 'nova', name: 'Doom Nova', desc: 'Blast a 3×3 area.', cd: 3 } },
};
let nextId = 1;
export function makeUnit(cls, side, x, y, name, level = 1) {
  const c = CLASSES[cls];
  const bonus = level - 1;
  return {
    id: nextId++, cls, side, x, y, name: name || c.name, level,
    maxHp: c.hp + bonus * 3, hp: c.hp + bonus * 3,
    atk: c.atk + bonus, def: c.def + Math.floor(bonus / 2), spd: c.spd,
    move: c.move, minR: c.minR, maxR: c.maxR, hit: c.hit,
    acted: false, moved: false, cd: 0, poison: 0, xp: 0, alive: true,
    px: x, py: y, flash: 0, lungeX: 0, lungeY: 0, deathT: 0,
  };
}
export function classOf(unit) { return CLASSES[unit.cls]; }
export function gainXp(unit, amount, log) {
  if (unit.side !== 'player' || !unit.alive) return;
  unit.xp += amount;
  while (unit.xp >= 100) {
    unit.xp -= 100; unit.level++;
    unit.maxHp += 3; unit.hp = Math.min(unit.maxHp, unit.hp + 6);
    unit.atk += 1; if (unit.level % 2 === 0) unit.def += 1;
    log(`${unit.name} reached level ${unit.level}! ATK and HP up.`, 'good');
  }
}
