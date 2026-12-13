// Bannerfall — Ember Isles Tactics. Game state, input, phases, campaign flow.
import { MISSIONS, TERRAIN, COLS, ROWS } from './maps.js';
import { CLASSES, makeUnit, classOf, gainXp } from './units.js';
import { reachableTiles, pathTo, ringTiles, unitAt, terrainAt, manhattan, key, threatTiles } from './pathfinding.js';
import { forecast, rollAttack, missReason, canAttackFrom, effectiveMaxRange, abilityOf } from './combat.js';
import { planEnemyTurn } from './enemy-ai.js';
import { TILE, drawTerrain, drawOverlayTiles, drawCursor, drawUnit, drawFloaters, drawParticles, drawProjectiles } from './render-board.js';
import { sfx, setMuted, isMuted } from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const S = {
  missionIdx: 0, mission: null, grid: [], units: [], round: 1, phase: 'player',
  selected: null, mode: 'idle', reach: null, hover: null, cursor: { x: 1, y: 8 },
  undo: null, pending: null, busy: false, over: false, skirmish: false, wave: 0,
  floaters: [], particles: [], projectiles: [], unlocked: 1, party: {}, showThreat: false,
};
try {
  const saved = JSON.parse(localStorage.getItem('bannerfall') || '{}');
  S.unlocked = saved.unlocked || 1; S.party = saved.party || {};
} catch { /* progress is optional */ }
function saveProgress() {
  try { localStorage.setItem('bannerfall', JSON.stringify({ unlocked: S.unlocked, party: S.party })); } catch { /* ignore */ }
}

// ---------- setup ----------
function startMission(idx, skirmish = false) {
  S.missionIdx = idx; S.skirmish = skirmish; S.wave = skirmish ? 1 : 0;
  S.mission = MISSIONS[idx];
  S.grid = S.mission.grid.map(r => r.split(''));
  S.units = [];
  for (const [cls, x, y, name] of S.mission.players) {
    const rec = S.party[name] || { level: 1, xp: 0 };
    const u = makeUnit(cls, 'player', x, y, name, rec.level);
    u.xp = rec.xp; S.units.push(u);
  }
  spawnEnemies(S.mission.enemies, 0);
  S.round = 1; S.phase = 'player'; S.selected = null; S.mode = 'idle';
  S.undo = null; S.pending = null; S.busy = false; S.over = false;
  S.floaters = []; S.particles = []; S.projectiles = [];
  $('overlay').style.display = 'none';
  $('log').innerHTML = '';
  log(`⚑ ${S.mission.name}`, 'info');
  log(S.mission.intro);
  log(`Objective: ${skirmish ? 'Survive endless waves. How long can the banner stand?' : S.mission.objText}`, 'info');
  banner(skirmish ? 'ENDLESS WAVES' : 'YOUR PHASE');
  sfx.turn();
  refresh();
}
function spawnEnemies(list, levelBonus) {
  for (const [cls, x, y, name] of list) {
    if (unitAt(S.units, x, y)) continue;
    S.units.push(makeUnit(cls, 'enemy', x, y, name, 1 + levelBonus + Math.floor(S.missionIdx / 3)));
  }
}
const players = () => S.units.filter(u => u.alive && u.side === 'player');
const enemies = () => S.units.filter(u => u.alive && u.side === 'enemy');

// ---------- logging / banner ----------
function log(msg, cls = '') {
  const el = $('log');
  const div = document.createElement('div');
  if (cls) div.className = cls;
  div.textContent = msg;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}
let bannerTimer = null;
function banner(text) {
  const b = $('banner');
  b.firstElementChild.textContent = text;
  b.style.display = 'flex';
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => b.style.display = 'none', 1100);
}
function floater(x, y, text, color, big = false) { S.floaters.push({ x, y, text, color, big, t: 0 }); }
function burst(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.008 + Math.random() * 0.03;
    S.particles.push({ x: x + 0.5, y: y + 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.012, r: 2 + Math.random() * 3.5, color, t: 0 });
  }
}

// ---------- selection & actions ----------
function select(unit) {
  S.selected = unit; S.undo = null; S.pending = null;
  if (!unit) { S.mode = 'idle'; S.reach = null; refresh(); return; }
  S.cursor = { x: unit.x, y: unit.y };
  if (unit.side === 'player' && !unit.acted && S.phase === 'player' && !S.busy) {
    S.mode = 'move';
    S.reach = reachableTiles(S.grid, S.units, unit);
  } else { S.mode = 'inspect'; S.reach = null; }
  sfx.select();
  refresh();
}
async function moveSelectedTo(x, y) {
  const u = S.selected;
  const path = pathTo(S.reach.parent, u, x, y);
  S.undo = { x: u.x, y: u.y };
  S.mode = 'anim'; S.busy = true; refresh();
  await animateMove(u, path);
  u.moved = true; S.busy = false; S.mode = 'action';
  sfx.move();
  if (checkEnd()) return;
  refresh();
}
async function animateMove(unit, path) {
  for (const step of path) {
    const x0 = unit.px, y0 = unit.py, t0 = performance.now();
    await new Promise(done => {
      const tick = now => {
        const t = Math.min(1, (now - t0) / 130);
        unit.px = x0 + (step.x - x0) * t;
        unit.py = y0 + (step.y - y0) * t;
        if (t < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    unit.x = step.x; unit.y = step.y;
  }
  unit.px = unit.x; unit.py = unit.y;
}
function attackTargets(unit) {
  return enemies().filter(e => canAttackFrom(S.grid, unit, unit.x, unit.y, e));
}
function abilityTargets(unit) {
  const ab = abilityOf(unit);
  if (ab.id === 'mend') return players().filter(p => manhattan(unit, p) <= 3 && (p.hp < p.maxHp || p.poison));
  if (ab.id === 'venom' || ab.id === 'pierce') return enemies().filter(e => manhattan(unit, e) === 1);
  return [];
}
function finishUnit(unit) {
  unit.acted = true; S.selected = null; S.mode = 'idle'; S.reach = null; S.undo = null; S.pending = null;
  if (checkEnd()) return;
  const next = players().find(p => !p.acted);
  if (next) select(next); else refresh();
}

// ---------- combat resolution ----------
async function strike(attacker, defender, opts = {}) {
  const fc = forecast(S.grid, attacker, defender, opts);
  const ranged = manhattan(attacker, defender) > 1;
  attacker.lungeX = Math.sign(defender.x - attacker.x) * (ranged ? 4 : 13);
  attacker.lungeY = Math.sign(defender.y - attacker.y) * (ranged ? 4 : 13);
  if (ranged) {
    sfx[attacker.cls === 'mage' || attacker.cls === 'hexer' || attacker.cls === 'warlord' ? 'magic' : 'bow']();
    const proj = { x0: attacker.x, y0: attacker.y, x1: defender.x, y1: defender.y, t: 0, color: classOf(attacker).color };
    S.projectiles.push(proj);
    await new Promise(done => {
      const t0 = performance.now();
      const tick = now => { proj.t = Math.min(1, (now - t0) / 300); if (proj.t < 1) requestAnimationFrame(tick); else done(); };
      requestAnimationFrame(tick);
    });
    S.projectiles = S.projectiles.filter(p => p !== proj);
  } else { sfx.swing(); await sleep(150); }
  attacker.lungeX = attacker.lungeY = 0;
  const res = opts.guaranteed ? { hit: true, crit: false, dmg: fc.dmg } : rollAttack(fc);
  if (!res.hit) {
    sfx.miss();
    floater(defender.x, defender.y, 'MISS', '#cfd8dc', true);
    log(missReason(S.grid, attacker, defender), 'info');
    await sleep(300);
    return res;
  }
  defender.hp -= res.dmg;
  defender.flash = 1;
  burst(defender.x, defender.y, res.crit ? '#ffd94d' : '#ff6b5e', res.crit ? 26 : 15);
  floater(defender.x, defender.y, (res.crit ? 'CRIT ' : '') + '-' + res.dmg, res.crit ? '#ffd94d' : '#ff8a75', res.crit);
  sfx[res.crit ? 'crit' : 'hit']();
  log(`${attacker.name} hits ${defender.name} for ${res.dmg}${res.crit ? ' (critical!)' : ''}. ${defender.name} ${Math.max(0, defender.hp)}/${defender.maxHp} HP.`,
      attacker.side === 'player' ? 'good' : 'bad');
  const levelBefore = attacker.level;
  gainXp(attacker, defender.hp <= 0 ? 55 : 22, log);
  if (attacker.level > levelBefore) { sfx.level(); floater(attacker.x, attacker.y, 'LEVEL UP!', '#ffd94d', true); burst(attacker.x, attacker.y, '#ffd94d', 24); }
  if (opts.poison && defender.hp > 0) { defender.poison = 3; log(`${defender.name} is poisoned!`, 'info'); }
  await sleep(320);
  if (defender.hp <= 0) await killUnit(defender, attacker);
  return res;
}
async function killUnit(unit, killer) {
  unit.hp = 0; unit.alive = false; unit.deathT = 0.01;
  sfx.death(); burst(unit.x, unit.y, classOf(unit).color, 30);
  floater(unit.x, unit.y, '☠', '#fff', true);
  log(`${unit.name} has fallen${killer ? ' to ' + killer.name : ''}!`, unit.side === 'player' ? 'bad' : 'good');
  await sleep(520);
  unit.deathT = 0;
}
async function resolveAttack(attacker, defender) {
  S.busy = true; S.mode = 'anim'; S.pending = null; refresh();
  const res = await strike(attacker, defender);
  if (defender.alive && res.hit !== undefined && canAttackFrom(S.grid, defender, defender.x, defender.y, attacker) && attacker.alive) {
    await sleep(160);
    log(`${defender.name} counterattacks!`, 'info');
    await strike(defender, attacker, { noCounter: true });
  }
  S.busy = false;
  if (attacker.side === 'player') finishUnit(attacker); else refresh();
}
async function resolveAbility(unit, target, tile) {
  const ab = abilityOf(unit);
  S.busy = true; S.mode = 'anim'; S.pending = null; unit.cd = ab.cd + 1; refresh();
  log(`${unit.name} uses ${ab.name}!`, 'info');
  if (ab.id === 'whirl') {
    sfx.swing(); burst(unit.x, unit.y, '#bfe0ff', 24);
    for (const e of S.units.filter(u => u.alive && u.side !== unit.side && manhattan(unit, u) === 1)) {
      await strike(unit, e, { scale: 0.7, noCounter: true });
    }
  } else if (ab.id === 'pierce') {
    const dx = Math.sign(target.x - unit.x), dy = Math.sign(target.y - unit.y);
    await strike(unit, target, { ignoreCover: true, noCounter: true });
    const behind = unitAt(S.units, target.x + dx, target.y + dy);
    if (behind && behind.side !== unit.side) await strike(unit, behind, { ignoreCover: true, scale: 0.8, noCounter: true });
  } else if (ab.id === 'venom') {
    await strike(unit, target, { guaranteed: true, poison: true, noCounter: true });
  } else if (ab.id === 'mend') {
    sfx.heal(); burst(target.x, target.y, '#9fe870', 22);
    const healed = Math.min(16, target.maxHp - target.hp);
    target.hp += healed; target.poison = 0;
    floater(target.x, target.y, '+' + healed, '#9fe870', true);
    log(`${unit.name} mends ${target.name} for ${healed} HP.`, 'good');
    gainXp(unit, 30, log);
    await sleep(480);
  } else if (ab.id === 'nova' || ab.id === 'rain') {
    sfx.magic();
    const cx = tile ? tile.x : target.x, cy = tile ? tile.y : target.y;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) burst(x, y, ab.id === 'nova' ? '#ff9a3d' : '#cfe8a8', 9);
    await sleep(300);
    const caught = S.units.filter(u => u.alive && u.side !== unit.side && Math.abs(u.x - cx) <= 1 && Math.abs(u.y - cy) <= 1);
    for (const e of caught) await strike(unit, e, { scale: 0.85, ignoreCover: ab.id === 'nova', noCounter: true });
    if (!caught.length) log('The blast catches no one.', 'info');
  }
  S.busy = false;
  if (unit.side === 'player') finishUnit(unit); else refresh();
}

// ---------- phases ----------
async function endPlayerPhase() {
  if (S.busy || S.over || S.phase !== 'player') return;
  const remaining = players().filter(p => !p.acted);
  if (remaining.length && !S.confirmEnd) {
    S.confirmEnd = true;
    log(`${remaining.length} unit(s) can still act — press End turn again to confirm.`, 'info');
    $('endTurnBtn').textContent = `End anyway (${remaining.length} left)`;
    setTimeout(() => { S.confirmEnd = false; $('endTurnBtn').textContent = 'End turn ⏎'; }, 3500);
    return;
  }
  S.confirmEnd = false; $('endTurnBtn').textContent = 'End turn ⏎';
  S.selected = null; S.mode = 'idle'; S.reach = null; S.pending = null;
  S.phase = 'enemy'; S.busy = true;
  banner('ENEMY PHASE'); sfx.turn(); refresh();
  await sleep(560);
  for (const unit of enemies()) {
    if (S.over) break;
    if (!unit.alive) continue;
    S.selected = unit; refresh();
    await sleep(150);
    const plan = planEnemyTurn(S.grid, S.units, unit);
    if (plan.path.length) { await animateMove(unit, plan.path); sfx.move(); }
    if (plan.kind === 'attack' && plan.target && plan.target.alive) await resolveAttack(unit, plan.target);
    else if (plan.kind === 'ability' && plan.target && plan.target.alive) await resolveAbility(unit, plan.target, plan.target);
    else { log(`${unit.name} holds position.`); await sleep(200); }
    unit.acted = true;
    if (checkEnd()) return;
    refresh();
  }
  S.selected = null;
  if (!S.over) startPlayerRound();
}
function startPlayerRound() {
  S.round++;
  S.phase = 'player'; S.busy = false;
  for (const u of S.units) {
    u.acted = false; u.moved = false;
    if (u.cd > 0) u.cd--;
    if (!u.alive) continue;
    if (S.grid[u.y][u.x] === '+' && u.hp < u.maxHp) {
      const healed = Math.min(6, u.maxHp - u.hp); u.hp += healed;
      floater(u.x, u.y, '+' + healed + ' fort', '#9fe870');
      log(`${u.name} recovers ${healed} HP at the fort.`, u.side === 'player' ? 'good' : 'bad');
    }
    if (u.poison > 0) {
      u.poison--; u.hp -= 4; floater(u.x, u.y, '-4 ☣', '#7ee83a');
      log(`Poison bites ${u.name} for 4.`, 'info');
      if (u.hp <= 0) { u.alive = false; u.hp = 0; log(`${u.name} succumbs to poison!`, u.side === 'player' ? 'bad' : 'good'); }
    }
  }
  // reinforcements / waves / survive
  if (S.skirmish && enemies().length === 0) {
    S.wave++;
    const spots = [[11,1],[11,4],[10,7],[12,2],[9,2],[12,8]];
    const kinds = ['brute','stalker','hexer','rogue','lancer'];
    spawnEnemies(spots.slice(0, Math.min(6, 2 + S.wave)).map((s, i) => [kinds[(i + S.wave) % kinds.length], s[0], s[1], 'Wave ' + S.wave]), Math.floor(S.wave / 2));
    banner('WAVE ' + S.wave); log(`Wave ${S.wave} arrives!`, 'bad');
  }
  for (const r of (S.mission.reinforcements || [])) {
    if (r.round === S.round) { spawnEnemies(r.units, 0); banner('REINFORCEMENTS'); log('Enemy reinforcements arrive!', 'bad'); }
  }
  if (checkEnd()) return;
  banner('YOUR PHASE — ROUND ' + S.round); sfx.turn();
  const first = players().find(p => !p.acted);
  if (first) select(first); else refresh();
}
function checkEnd() {
  if (S.over) return true;
  const seize = S.mission.objective === 'seize' && players().some(p => S.grid[p.y][p.x] === 'S');
  const bossDown = S.mission.objective === 'boss' && !enemies().some(e => e.cls === 'warlord');
  const survived = S.mission.objective === 'survive' && S.round > S.mission.surviveRounds;
  const routed = !S.skirmish && enemies().length === 0;
  if (players().length === 0) return gameOver(false);
  if (seize || bossDown || survived || routed) return gameOver(true);
  return false;
}
function gameOver(won) {
  S.over = true; S.busy = false; S.mode = 'idle';
  for (const p of S.units.filter(u => u.side === 'player')) S.party[p.name] = { level: p.level, xp: p.xp };
  if (won && !S.skirmish) S.unlocked = Math.max(S.unlocked, Math.min(MISSIONS.length, S.missionIdx + 2));
  saveProgress();
  sfx[won ? 'win' : 'lose']();
  banner(won ? '⚑ VICTORY' : 'BANNER FALLEN');
  log(won ? 'Victory! The banner still flies.' : 'Defeat… the banner falls, for now.', won ? 'good' : 'bad');
  refresh();
  setTimeout(() => showEnd(won), 1400);
  return true;
}

// ---------- DOM refresh ----------
function refresh() {
  $('missionPill').innerHTML = S.skirmish ? `Endless · Wave <b>${S.wave}</b>` : `Mission <b>${S.missionIdx + 1}/${MISSIONS.length}</b>`;
  $('roundPill').innerHTML = `Round <b>${S.round}</b>`;
  const pp = $('phasePill');
  pp.textContent = S.over ? 'Battle over' : S.phase === 'player' ? `Your phase · ${players().filter(p => !p.acted).length} to act` : 'Enemy phase';
  pp.className = 'pill ' + S.phase;
  $('endTurnBtn').disabled = S.phase !== 'player' || S.busy || S.over;
  const obj = $('objective');
  obj.querySelector('h2').textContent = S.skirmish ? 'Endless Waves' : S.mission.name;
  obj.querySelector('p').textContent = (S.skirmish ? 'Survive wave after wave.' : S.mission.objText) +
    `  Enemies left: ${enemies().length} · Yours: ${players().length}`;
  renderUnitCard(); renderActions(); renderForecast(); renderTurnStrip(); renderLegend();
}
function renderLegend() {
  $('legend').innerHTML = ['F','H','~','#','+','S'].map(t =>
    `<span title="${TERRAIN[t].desc}"><b>${t === 'F' ? '🌲' : t === 'H' ? '⛰' : t === '~' ? '🌊' : t === '#' ? '🧱' : t === '+' ? '⚑+' : '⚑S'}</b> ${TERRAIN[t].name}</span>`).join('') +
    '<span style="color:#7db8ff">■ move</span><span style="color:#ff8a75">■ attack</span>';
}
function renderTurnStrip() {
  const strip = $('turnStrip');
  strip.innerHTML = '<span class="lbl">TURN ORDER</span>';
  const order = [...S.units.filter(u => u.alive)].sort((a, b) =>
    (a.side === b.side ? b.spd - a.spd : a.side === 'player' ? -1 : 1));
  for (const u of order) {
    const chip = document.createElement('div');
    chip.className = 'chip' + (u.side === 'enemy' ? ' foe' : '') + (u.acted ? ' done' : '') + (S.selected === u ? ' sel' : '');
    chip.style.background = classOf(u).color;
    chip.textContent = classOf(u).icon;
    chip.title = `${u.name} (${classOf(u).name}) ${u.hp}/${u.maxHp} HP`;
    chip.onclick = () => { if (!S.busy) select(u); };
    strip.appendChild(chip);
  }
}
function renderUnitCard() {
  const card = $('unitCard');
  const u = S.selected || (S.hover && unitAt(S.units, S.hover.x, S.hover.y));
  if (!u) {
    card.innerHTML = `<h3>Select a unit</h3><div class="sub">Blue ring = yours · red ring = enemy. Click a hero, then a blue tile to move. <span class="kbd">Tab</span> cycles heroes, <span class="kbd">E</span> ends turn, <span class="kbd">Esc</span> cancels.</div>`;
    return;
  }
  const c = classOf(u), ab = c.ability;
  const terr = terrainAt(S.grid, u.x, u.y);
  card.innerHTML = `
    <h3 style="color:${c.color}">${c.icon} ${u.name} <span class="sub">Lv${u.level} ${c.name} · ${u.side === 'player' ? 'your banner' : 'enemy'} · on ${terr.name}</span></h3>
    <div class="hpbar"><i style="width:${100 * u.hp / u.maxHp}%"></i><span>${u.hp} / ${u.maxHp} HP${u.poison ? ' · ☣ poisoned' : ''}</span></div>
    <div class="statGrid">
      <span>ATK <b>${u.atk}</b></span><span>DEF <b>${u.def}</b></span><span>SPD <b>${u.spd}</b></span><span>MOVE <b>${u.move}</b></span>
      <span>Range <b>${u.minR}–${effectiveMaxRange(S.grid, u)}</b></span><span>Hit <b>${u.hit}%</b></span>
      <span>XP <b>${u.xp}/100</b></span><span>${u.acted ? '✔ acted' : 'ready'}</span>
    </div>
    <div class="sub" style="margin-top:5px">✦ <b>${ab.name}</b>${u.cd > 0 ? ` (ready in ${u.cd})` : ' (ready)'} — ${ab.desc}</div>`;
}
function actionButton(label, fn, disabled = false, primary = false) {
  const b = document.createElement('button');
  b.textContent = label; b.disabled = disabled; if (primary) b.className = 'primary';
  b.onclick = fn;
  return b;
}
function renderActions() {
  const box = $('actions'); box.innerHTML = '';
  const u = S.selected;
  if (S.over) {
    box.appendChild(actionButton('☰ Campaign map', showCampaign, false, true));
    box.appendChild(actionButton('↻ Replay mission', () => startMission(S.missionIdx, S.skirmish)));
    return;
  }
  if (!u || u.side !== 'player' || S.phase !== 'player' || S.busy) {
    box.appendChild(actionButton(S.phase === 'enemy' ? 'Enemy is moving…' : 'Select a hero (Tab)', () => cycleUnit(), S.phase === 'enemy'));
    box.appendChild(actionButton(S.showThreat ? 'Hide enemy threat' : 'Show enemy threat', () => { S.showThreat = !S.showThreat; refresh(); }));
    return;
  }
  if (S.mode === 'move') {
    box.appendChild(actionButton('⚔ Attack from here', () => enterTargetMode('attack'), attackTargets(u).length === 0));
    box.appendChild(actionButton('✦ ' + abilityOf(u).name, () => enterTargetMode('ability'), u.cd > 0));
    box.appendChild(actionButton('⏸ Wait here', () => finishUnit(u)));
  } else if (S.mode === 'action') {
    box.appendChild(actionButton('⚔ Attack', () => enterTargetMode('attack'), attackTargets(u).length === 0, attackTargets(u).length > 0));
    box.appendChild(actionButton('✦ ' + abilityOf(u).name, () => enterTargetMode('ability'), u.cd > 0));
    box.appendChild(actionButton('↩ Undo move', undoMove));
    box.appendChild(actionButton('⏸ Wait', () => finishUnit(u)));
  } else if (S.mode === 'target-attack' || S.mode === 'target-ability') {
    box.appendChild(actionButton('Pick a highlighted target…', () => {}, true));
    box.appendChild(actionButton('✕ Cancel (Esc)', () => { S.mode = u.moved ? 'action' : 'move'; S.pending = null; refresh(); }));
  } else if (S.mode === 'forecast') {
    box.appendChild(actionButton('✔ Confirm', confirmPending, false, true));
    box.appendChild(actionButton('✕ Back (Esc)', () => { S.mode = S.pending.kind === 'attack' ? 'target-attack' : 'target-ability'; S.pending = null; refresh(); }));
  }
}
function undoMove() {
  const u = S.selected;
  if (!u || !S.undo) return;
  u.x = S.undo.x; u.y = S.undo.y; u.px = u.x; u.py = u.y; u.moved = false;
  S.mode = 'move'; S.reach = reachableTiles(S.grid, S.units, u); S.undo = null;
  refresh();
}
function enterTargetMode(kind) {
  const u = S.selected, ab = abilityOf(u);
  S.reach = reachableTiles(S.grid, S.units, u); // blue range stays readable under the red ring
  if (kind === 'ability' && ab.id === 'whirl') {
    const adj = enemies().filter(e => manhattan(u, e) === 1);
    if (!adj.length) { log('Whirlwind needs an adjacent enemy.', 'info'); return; }
    S.pending = { kind: 'ability', target: adj[0] }; S.mode = 'forecast'; refresh(); return;
  }
  S.mode = kind === 'attack' ? 'target-attack' : 'target-ability';
  refresh();
}
function confirmPending() {
  const u = S.selected, p = S.pending;
  if (!u || !p) return;
  if (p.kind === 'attack') resolveAttack(u, p.target);
  else resolveAbility(u, p.target, p.tile);
}
function renderForecast() {
  const box = $('forecast');
  const u = S.selected, p = S.pending;
  if (S.mode !== 'forecast' || !u || !p) { box.style.display = 'none'; return; }
  box.style.display = 'block';
  if (p.kind === 'ability' && (abilityOf(u).id === 'nova' || abilityOf(u).id === 'rain')) {
    const cx = p.tile.x, cy = p.tile.y;
    const caught = enemies().filter(e => Math.abs(e.x - cx) <= 1 && Math.abs(e.y - cy) <= 1);
    box.innerHTML = `<h3>✦ ${abilityOf(u).name} — forecast</h3>` +
      (caught.length ? caught.map(e => {
        const fc = forecast(S.grid, u, e, { scale: 0.85, ignoreCover: abilityOf(u).id === 'nova', noCounter: true });
        return `<div class="row"><span>${e.name} (${e.hp} HP)</span><b>${fc.dmg} dmg · ${fc.hit}% hit${fc.dmg >= e.hp ? ' · ☠ LETHAL' : ''}</b></div>`;
      }).join('') : '<div class="row"><span>No enemies in the blast.</span></div>') +
      `<div class="why">3×3 area, no counterattack. Cooldown ${abilityOf(u).cd} rounds.</div>`;
    return;
  }
  if (p.kind === 'ability' && abilityOf(u).id === 'mend') {
    box.innerHTML = `<h3>✚ Radiant Mend</h3><div class="row"><span>${p.target.name}</span><b>+${Math.min(16, p.target.maxHp - p.target.hp)} HP</b></div><div class="why">Also cleanses poison.</div>`;
    return;
  }
  if (p.kind === 'ability' && abilityOf(u).id === 'whirl') {
    const adj = enemies().filter(e => manhattan(u, e) === 1);
    box.innerHTML = `<h3>⚔ Whirlwind — forecast</h3>` + adj.map(e => {
      const fc = forecast(S.grid, u, e, { scale: 0.7, noCounter: true });
      return `<div class="row"><span>${e.name} (${e.hp} HP)</span><b>${fc.dmg} dmg · ${fc.hit}%${fc.dmg >= e.hp ? ' · ☠' : ''}</b></div>`;
    }).join('');
    return;
  }
  const opts = p.kind === 'ability'
    ? (abilityOf(u).id === 'pierce' ? { ignoreCover: true, noCounter: true } : { noCounter: true })
    : {};
  const fc = forecast(S.grid, u, p.target, opts);
  const lethal = fc.dmg >= p.target.hp;
  box.innerHTML = `
    <h3>${p.kind === 'ability' ? '✦ ' + abilityOf(u).name : '⚔ Attack'}: ${u.name} → ${p.target.name}</h3>
    <div class="row"><span>Damage</span><b>${fc.dmg}${lethal ? ' ☠ LETHAL' : ''}</b></div>
    <div class="row"><span>Hit chance</span><b>${fc.hit}%</b></div>
    <div class="row"><span>Critical (×1.8)</span><b>${fc.crit}%</b></div>
    <div class="row"><span>Target HP</span><b>${p.target.hp} → ${Math.max(0, p.target.hp - fc.dmg)}</b></div>
    <div class="row"><span>Counterattack</span><b>${fc.counter ? `${fc.counter.dmg} dmg · ${fc.counter.hit}% hit` : 'none'}</b></div>
    ${fc.reasons.length ? `<div class="why">${fc.reasons.join(' · ')}</div>` : ''}`;
}

// ---------- overlays ----------
function showCampaign() {
  const ov = $('overlay');
  ov.style.display = 'block';
  ov.innerHTML = `
    <h1>⚑ BANNERFALL</h1>
    <div class="tag">Six banners. One stolen standard. Hold the Ember Isles, one grid at a time.</div>
    <div class="missions">
      ${MISSIONS.map((m, i) => `
        <div class="mission ${i + 1 > S.unlocked ? 'locked' : ''}" data-m="${i}">
          <h3>${i + 1 > S.unlocked ? '🔒 ' : ''}${m.name}</h3><p>${m.intro}</p>
          <div class="obj">OBJECTIVE: ${m.objText}</div>
        </div>`).join('')}
      <div class="mission" data-m="skirmish"><h3>♾ Endless Waves</h3>
        <p>Hold the shore against escalating waves. Heroes keep their levels; pride is the only prize.</p>
        <div class="obj">OBJECTIVE: SURVIVE</div></div>
      <div class="mission" data-m="help"><h3>? How to play</h3>
        <p>Move, forecast, strike. Terrain is a weapon — forest hides, hills reach, forts heal.</p>
        <div class="obj">READ THE FIELD MANUAL</div></div>
    </div>
    <div class="howto">${howToHtml()}</div>`;
  ov.querySelectorAll('.mission').forEach(el => el.onclick = () => {
    const m = el.dataset.m;
    if (m === 'help') { showHelp(); return; }
    if (m === 'skirmish') { startMission(0, true); return; }
    const i = Number(m);
    if (i + 1 <= S.unlocked) startMission(i);
  });
}
function howToHtml() {
  return `
  <p><b>Your phase:</b> click a hero (blue ring), then a <b style="color:#7db8ff">blue tile</b> to move along the cheapest path. Then <b>Attack</b>, use the hero's <b>ability</b>, <b>Undo</b> the move, or <b>Wait</b>.</p>
  <p><b>Forecast first:</b> picking a target shows damage, hit %, crit % and the counterattack before you commit. Forest and forts blunt blows; a miss tells you why.</p>
  <p><b>Classes:</b> ⚔ Blade whirlwinds · ♞ Lancer pierces the line · ➶ Archer rains arrows (range 2–3) · ✦ Mage novas through cover · ✚ Cleric mends · ☾ Rogue poisons.</p>
  <p><b>Terrain:</b> 🌲 forest +2 DEF/+20 avoid · ⛰ hill +1 range for ranged · ⚑ fort heals 6/round · 🌊🧱 impassable. Ranged units cannot hit adjacent foes — screen them!</p>
  <p><b>Keys:</b> <span class="kbd">←↑↓→</span>/<span class="kbd">WASD</span> cursor · <span class="kbd">Enter</span> confirm · <span class="kbd">Tab</span> next hero · <span class="kbd">E</span> end turn · <span class="kbd">Esc</span> cancel · <span class="kbd">M</span> mute.</p>
  <p><b>Growth:</b> heroes gain XP for fighting and level up between missions. The enemy hunts your wounded and your cleric — protect them, bait with the Blade, and combine abilities: poison, rain, then pierce.</p>`;
}
function showHelp() {
  const ov = $('overlay');
  ov.style.display = 'block';
  ov.innerHTML = `<h1>Field Manual</h1><div class="tag">Everything a banner-captain needs.</div>
    <div class="howto">${howToHtml()}</div>
    <p style="text-align:center;margin-top:22px"><button id="closeHelp" class="primary" style="font-size:18px;padding:10px 30px">Back to battle</button></p>`;
  $('closeHelp').onclick = () => { ov.style.display = 'none'; };
}
function showEnd(won) {
  const ov = $('overlay');
  const last = S.missionIdx >= MISSIONS.length - 1;
  ov.style.display = 'block';
  ov.innerHTML = `
    <h1>${won ? '⚑ VICTORY' : 'BANNER FALLEN'}</h1>
    <div class="tag">${won
      ? (S.skirmish ? `You held for ${S.wave} waves and ${S.round} rounds.` : last ? 'Warlord Vex is down. The Ember Isles fly your banner again!' : 'The field is yours. Heroes heal and keep their levels.')
      : 'The heroes regroup beyond the treeline. Study the forecast, use the forest, try again.'}</div>
    <div class="missions" style="grid-template-columns:repeat(3,1fr)">
      ${won && !S.skirmish && !last ? `<div class="mission" id="nextBtn"><h3>➜ Next mission</h3><p>${MISSIONS[S.missionIdx + 1].name}</p></div>` : ''}
      <div class="mission" id="replayBtn"><h3>↻ Replay</h3><p>Same field, sharper plan.</p></div>
      <div class="mission" id="mapBtn"><h3>☰ Campaign map</h3><p>Choose any unlocked mission or endless waves.</p></div>
    </div>
    <div class="howto">
      <p><b>Party:</b> ${S.units.filter(u => u.side === 'player').map(u => `${classOf(u).icon} ${u.name} Lv${u.level}${u.alive ? '' : ' ☠'}`).join(' · ')}</p>
      <p><b>Battle report:</b> ${S.round} rounds · ${players().length} heroes standing · ${enemies().length} enemies remain. Heroes heal fully between missions and keep every level they earned.</p>
      <p><b>Captain's note:</b> forest and forts blunt enemy blows, hills stretch ranged reach, and a forecast never lies — check the counterattack before you commit a wounded hero.</p>
    </div>`;
  const next = $('nextBtn'); if (next) next.onclick = () => startMission(S.missionIdx + 1);
  $('replayBtn').onclick = () => startMission(S.missionIdx, S.skirmish);
  $('mapBtn').onclick = showCampaign;
}

// ---------- input ----------
function tileFromEvent(ev) {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((ev.clientX - r.left) / TILE), y = Math.floor((ev.clientY - r.top) / TILE);
  return (x >= 0 && y >= 0 && x < COLS && y < ROWS) ? { x, y } : null;
}
function handleTileClick(t) {
  if (S.busy || S.over || S.phase !== 'player') return;
  S.cursor = t;
  const u = S.selected;
  const clicked = unitAt(S.units, t.x, t.y);
  if (S.mode === 'target-attack' && u && clicked && clicked.side === 'enemy' && canAttackFrom(S.grid, u, u.x, u.y, clicked)) {
    S.pending = { kind: 'attack', target: clicked }; S.mode = 'forecast'; sfx.select(); refresh(); return;
  }
  if (S.mode === 'target-ability' && u) {
    const ab = abilityOf(u);
    if (ab.id === 'nova' || ab.id === 'rain') {
      const d = manhattan(u, t), minD = ab.id === 'rain' ? 2 : 1, maxD = ab.id === 'rain' ? 4 : 3;
      if (d >= minD && d <= maxD) { S.pending = { kind: 'ability', tile: t, target: clicked }; S.mode = 'forecast'; sfx.select(); refresh(); return; }
    } else if (clicked && abilityTargets(u).includes(clicked)) {
      S.pending = { kind: 'ability', target: clicked }; S.mode = 'forecast'; sfx.select(); refresh(); return;
    }
  }
  if (S.mode === 'move' && u && S.reach && S.reach.stops.has(key(t.x, t.y)) && !(t.x === u.x && t.y === u.y)) {
    moveSelectedTo(t.x, t.y); return;
  }
  if (clicked) { select(clicked); return; }
  if (S.mode === 'move' && u && t.x === u.x && t.y === u.y) { S.mode = 'action'; refresh(); }
}
canvas.addEventListener('click', ev => { const t = tileFromEvent(ev); if (t) handleTileClick(t); });
canvas.addEventListener('mousemove', ev => {
  const t = tileFromEvent(ev);
  S.hover = t;
  const tip = $('tooltip');
  if (!t) { tip.style.display = 'none'; return; }
  const terr = terrainAt(S.grid, t.x, t.y);
  const u = unitAt(S.units, t.x, t.y);
  tip.innerHTML = `<b>${terr.name}</b> — ${terr.desc}` + (u ? `<br>${classOf(u).icon} <b>${u.name}</b> Lv${u.level} ${classOf(u).name} · ${u.hp}/${u.maxHp} HP · ATK ${u.atk} DEF ${u.def}` : '');
  const app = $('app').getBoundingClientRect();
  tip.style.left = Math.min(app.width - 270, ev.clientX - app.left + 16) + 'px';
  tip.style.top = (ev.clientY - app.top + 16) + 'px';
  tip.style.display = 'block';
  if (!S.selected) renderUnitCard();
});
canvas.addEventListener('mouseleave', () => { S.hover = null; $('tooltip').style.display = 'none'; });
function cycleUnit() {
  const ready = players().filter(p => !p.acted);
  if (!ready.length) return;
  const i = ready.indexOf(S.selected);
  select(ready[(i + 1) % ready.length]);
}
window.addEventListener('keydown', ev => {
  if ($('overlay').style.display === 'block' && ev.key !== 'Escape') return;
  const k = ev.key.toLowerCase();
  const moves = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
  if (moves[k]) {
    ev.preventDefault();
    S.cursor.x = Math.max(0, Math.min(COLS - 1, S.cursor.x + moves[k][0]));
    S.cursor.y = Math.max(0, Math.min(ROWS - 1, S.cursor.y + moves[k][1]));
    S.hover = { ...S.cursor };
    if (!S.selected) renderUnitCard();
  } else if (k === 'enter' || k === ' ') {
    ev.preventDefault();
    if (S.mode === 'forecast') confirmPending(); else handleTileClick({ ...S.cursor });
  } else if (k === 'tab') { ev.preventDefault(); cycleUnit(); }
  else if (k === 'e') endPlayerPhase();
  else if (k === 'm') toggleMute();
  else if (k === 'escape') {
    if ($('overlay').style.display === 'block') { $('overlay').style.display = 'none'; return; }
    if (S.mode === 'forecast' || S.mode.startsWith('target')) { S.mode = S.selected && S.selected.moved ? 'action' : 'move'; S.pending = null; refresh(); }
    else select(null);
  }
});
function toggleMute() {
  setMuted(!isMuted());
  $('muteBtn').textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
}
$('endTurnBtn').onclick = endPlayerPhase;
$('menuBtn').onclick = showCampaign;
$('helpBtn').onclick = showHelp;
$('muteBtn').onclick = toggleMute;

// ---------- render loop ----------
function draw(time) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawTerrain(ctx, S.grid, time);
  const u = S.selected;
  if (S.showThreat && S.phase === 'player') {
    const threat = new Set();
    for (const e of enemies()) for (const k of threatTiles(S.grid, S.units, e, effectiveMaxRange(S.grid, e))) threat.add(k);
    drawOverlayTiles(ctx, [...threat].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; }), 'rgba(255,60,40,0.16)');
  }
  if (u && S.mode === 'move' && S.reach) {
    drawOverlayTiles(ctx, [...S.reach.stops.keys()].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; }),
      'rgba(46,140,255,0.42)', 'rgba(160,210,255,0.9)');
    // attack ring from current spot
    drawOverlayTiles(ctx, ringTiles(u.x, u.y, u.minR, effectiveMaxRange(S.grid, u)).filter(t => {
      const occ = unitAt(S.units, t.x, t.y); return occ && occ.side === 'enemy';
    }), 'rgba(255,60,40,0.5)', '#ff8a75');
    if (S.hover && S.reach.stops.has(key(S.hover.x, S.hover.y))) {
      const path = pathTo(S.reach.parent, u, S.hover.x, S.hover.y);
      ctx.fillStyle = '#ffffff';
      for (const p of path) { ctx.beginPath(); ctx.arc((p.x + .5) * TILE, (p.y + .5) * TILE, 5, 0, 7); ctx.fill(); }
    }
  }
  if (u && (S.mode === 'target-attack' || S.mode === 'forecast')) {
    // keep the blue movement range visible under the red attack ring,
    // so positioning and reach read at a glance while forecasting
    if (S.reach) drawOverlayTiles(ctx, [...S.reach.stops.keys()].map(k => { const [x, y] = k.split(',').map(Number); return { x, y }; }),
      'rgba(46,140,255,0.30)', 'rgba(160,210,255,0.55)');
  }
  if (u && (S.mode === 'target-attack' || (S.mode === 'forecast' && S.pending && S.pending.kind === 'attack'))) {
    drawOverlayTiles(ctx, ringTiles(u.x, u.y, u.minR, effectiveMaxRange(S.grid, u)),
      'rgba(255,60,40,0.38)', 'rgba(255,150,130,0.95)');
  }
  if (u && (S.mode === 'target-ability' || (S.mode === 'forecast' && S.pending && S.pending.kind === 'ability'))) {
    const ab = abilityOf(u);
    if (ab.id === 'nova' || ab.id === 'rain') {
      const minD = ab.id === 'rain' ? 2 : 1, maxD = ab.id === 'rain' ? 4 : 3;
      drawOverlayTiles(ctx, ringTiles(u.x, u.y, minD, maxD), 'rgba(255,150,40,0.30)', 'rgba(255,200,130,0.9)');
      const center = S.mode === 'forecast' && S.pending.tile ? S.pending.tile : S.hover;
      if (center) {
        const aoe = [];
        for (let y = center.y - 1; y <= center.y + 1; y++) for (let x = center.x - 1; x <= center.x + 1; x++)
          if (x >= 0 && y >= 0 && x < COLS && y < ROWS) aoe.push({ x, y });
        drawOverlayTiles(ctx, aoe, 'rgba(255,80,30,0.55)', '#ffd94d');
      }
    } else {
      for (const t of abilityTargets(u)) drawCursor(ctx, t.x, t.y, ab.id === 'mend' ? '#9fe870' : '#ffd94d');
    }
  }
  if (S.hover) drawCursor(ctx, S.hover.x, S.hover.y, '#ffffffcc');
  drawCursor(ctx, S.cursor.x, S.cursor.y, '#ffd98a');
  const sorted = [...S.units].filter(x => x.alive || x.deathT > 0).sort((a, b) => a.py - b.py);
  for (const unit of sorted) drawUnit(ctx, unit, time, unit === S.selected);
  drawProjectiles(ctx, S.projectiles);
  drawParticles(ctx, S.particles);
  drawFloaters(ctx, S.floaters);
  // advance effects
  for (const f of S.floaters) f.t += 0.016;
  S.floaters = S.floaters.filter(f => f.t < 1.15);
  for (const p of S.particles) { p.t += 0.03; p.x += p.vx; p.y += p.vy; p.vy += 0.0006; }
  S.particles = S.particles.filter(p => p.t < 1);
  for (const unit of S.units) {
    if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - 0.05);
    if (unit.deathT > 0 && unit.deathT < 1) unit.deathT += 0.03;
  }
  requestAnimationFrame(draw);
}

// staging handle for screenshots/tests (drives the real UI state)
window.__game = { S, startMission, showCampaign, select, handleTileClick, enterTargetMode, endPlayerPhase, players, enemies, CLASSES };

startMission(0);
select(players()[0]);
requestAnimationFrame(draw);
