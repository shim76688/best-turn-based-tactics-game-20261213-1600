// Canvas rendering: terrain, overlays, unit tokens, effects.
import { COLS, ROWS } from './maps.js';
import { classOf } from './units.js';
export const TILE = 58;
const TILE_COLORS = { '.': ['#7fae56', '#74a24e'], 'F': ['#4d7c3a', '#457034'], 'H': ['#b59a5e', '#a98d52'],
  '~': ['#2e6fb7', '#2a66a8'], '#': ['#6e6259', '#63584f'], '+': ['#9b8a6d', '#8f7f63'], 'S': ['#c9a86a', '#bd9c5c'] };

function seeded(x, y, n) { const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); }

export function drawTerrain(ctx, grid, time) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = grid[y][x], px = x * TILE, py = y * TILE;
    ctx.fillStyle = TILE_COLORS[t][(x + y) % 2];
    ctx.fillRect(px, py, TILE, TILE);
    if (t === '.') { ctx.fillStyle = '#00000014'; for (let i = 0; i < 3; i++) ctx.fillRect(px + 6 + seeded(x, y, i) * 44, py + 8 + seeded(y, x, i) * 40, 3, 6); }
    if (t === 'F') drawTrees(ctx, px, py, x, y);
    if (t === 'H') drawHill(ctx, px, py);
    if (t === '~') drawWater(ctx, px, py, time, x, y);
    if (t === '#') drawWall(ctx, px, py);
    if (t === '+') drawFort(ctx, px, py);
    if (t === 'S') drawShrine(ctx, px, py, time);
    ctx.strokeStyle = '#0000002b'; ctx.lineWidth = 1;
    ctx.strokeRect(px + .5, py + .5, TILE - 1, TILE - 1);
  }
}
function drawTrees(ctx, px, py, x, y) {
  for (let i = 0; i < 3; i++) {
    const cx = px + 14 + seeded(x, y, i + 5) * 30, cy = py + 16 + seeded(y, x, i + 9) * 26;
    ctx.fillStyle = '#5a3d22'; ctx.fillRect(cx - 2, cy + 6, 4, 8);
    ctx.fillStyle = '#234d22';
    ctx.beginPath(); ctx.moveTo(cx, cy - 16); ctx.lineTo(cx - 11, cy + 8); ctx.lineTo(cx + 11, cy + 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2f662c';
    ctx.beginPath(); ctx.moveTo(cx, cy - 16); ctx.lineTo(cx - 6, cy + 2); ctx.lineTo(cx + 6, cy + 2); ctx.closePath(); ctx.fill();
  }
}
function drawHill(ctx, px, py) {
  ctx.fillStyle = '#8a713f';
  ctx.beginPath(); ctx.moveTo(px + 6, py + 46); ctx.lineTo(px + 29, py + 12); ctx.lineTo(px + 52, py + 46); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8dcc0';
  ctx.beginPath(); ctx.moveTo(px + 22, py + 22); ctx.lineTo(px + 29, py + 12); ctx.lineTo(px + 36, py + 22); ctx.lineTo(px + 31, py + 26); ctx.lineTo(px + 27, py + 23); ctx.closePath(); ctx.fill();
}
function drawWater(ctx, px, py, time, x, y) {
  ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 2;
  for (let i = 0; i < 2; i++) {
    const yy = py + 18 + i * 20 + Math.sin(time / 500 + x + y) * 2;
    ctx.beginPath(); ctx.moveTo(px + 8, yy); ctx.quadraticCurveTo(px + 20, yy - 5, px + 32, yy); ctx.quadraticCurveTo(px + 42, yy + 4, px + 50, yy); ctx.stroke();
  }
}
function drawWall(ctx, px, py) {
  ctx.fillStyle = '#7d7166'; ctx.fillRect(px + 3, py + 8, TILE - 6, TILE - 14);
  ctx.fillStyle = '#8d8073'; ctx.fillRect(px + 3, py + 8, TILE - 6, 8);
  ctx.strokeStyle = '#4c4239'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(px + 3, py + 22 + i * 12); ctx.lineTo(px + TILE - 3, py + 22 + i * 12); ctx.stroke(); }
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(px + 16 + i * 14, py + 8); ctx.lineTo(px + 16 + i * 14, py + 22); ctx.stroke(); }
}
function drawFort(ctx, px, py) {
  ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 3;
  ctx.strokeRect(px + 7, py + 7, TILE - 14, TILE - 14);
  ctx.fillStyle = '#b33a2b';
  ctx.beginPath(); ctx.moveTo(px + 29, py + 10); ctx.lineTo(px + 44, py + 16); ctx.lineTo(px + 29, py + 22); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px + 29, py + 10); ctx.lineTo(px + 29, py + 34); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 15px Georgia'; ctx.textAlign = 'center';
  ctx.fillText('✚', px + 29, py + 50);
}
function drawShrine(ctx, px, py, time) {
  const glow = 0.5 + Math.sin(time / 300) * 0.25;
  ctx.fillStyle = `rgba(255,217,138,${glow})`;
  ctx.beginPath(); ctx.arc(px + 29, py + 29, 20, 0, 7); ctx.fill();
  ctx.fillStyle = '#7e2418'; ctx.font = 'bold 30px Georgia'; ctx.textAlign = 'center';
  ctx.fillText('⚑', px + 29, py + 40);
}

export function drawOverlayTiles(ctx, tiles, fill, stroke) {
  for (const t of tiles) {
    ctx.fillStyle = fill; ctx.fillRect(t.x * TILE + 1, t.y * TILE + 1, TILE - 2, TILE - 2);
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.strokeRect(t.x * TILE + 2, t.y * TILE + 2, TILE - 4, TILE - 4); }
  }
}
export function drawCursor(ctx, x, y, color = '#ffffff') {
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  const px = x * TILE, py = y * TILE, L = 14;
  ctx.beginPath();
  for (const [cx, cy, dx, dy] of [[px, py, 1, 1], [px + TILE, py, -1, 1], [px, py + TILE, 1, -1], [px + TILE, py + TILE, -1, -1]]) {
    ctx.moveTo(cx + dx * 2, cy + dy * L); ctx.lineTo(cx + dx * 2, cy + dy * 2); ctx.lineTo(cx + dx * L, cy + dy * 2);
  }
  ctx.stroke();
}

export function drawUnit(ctx, unit, time, selected) {
  const c = classOf(unit);
  const cx = (unit.px + 0.5) * TILE + (unit.lungeX || 0), cy = (unit.py + 0.5) * TILE + (unit.lungeY || 0);
  const bob = unit.acted ? 0 : Math.sin(time / 420 + unit.id) * 1.6;
  ctx.save();
  if (unit.deathT > 0) { ctx.globalAlpha = Math.max(0, 1 - unit.deathT); ctx.translate(cx, cy); ctx.rotate(unit.deathT * 1.4); ctx.translate(-cx, -cy); }
  // shadow + team ring
  ctx.fillStyle = '#00000045'; ctx.beginPath(); ctx.ellipse(cx, cy + 20, 19, 6, 0, 0, 7); ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = unit.side === 'player' ? '#2e9bff' : '#ff4030';
  ctx.beginPath(); ctx.arc(cx, cy + bob, 21, 0, 7); ctx.stroke();
  // body disc
  const grad = ctx.createRadialGradient(cx - 7, cy - 9 + bob, 4, cx, cy + bob, 22);
  grad.addColorStop(0, '#ffffffcc'); grad.addColorStop(0.25, c.color); grad.addColorStop(1, shade(c.color, -55));
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy + bob, 20, 0, 7); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#1c140c'; ctx.stroke();
  if (unit.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${unit.flash * 0.85})`; ctx.beginPath(); ctx.arc(cx, cy + bob, 20, 0, 7); ctx.fill(); }
  if (unit.acted && unit.side === 'player') { ctx.fillStyle = '#00000066'; ctx.beginPath(); ctx.arc(cx, cy + bob, 20, 0, 7); ctx.fill(); }
  // class glyph
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = '#000'; ctx.shadowBlur = 3;
  ctx.fillText(c.icon, cx, cy + bob + 1);
  ctx.shadowBlur = 0;
  if (selected) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -time / 40;
    ctx.beginPath(); ctx.arc(cx, cy + bob, 25, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  if (unit.poison > 0) { ctx.fillStyle = '#7ee83a'; ctx.font = 'bold 14px Georgia'; ctx.fillText('☣', cx + 17, cy - 15 + bob); }
  if (unit.cd > 0 && unit.side === 'player') { ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 11px Georgia'; ctx.fillText('⏳' + unit.cd, cx - 16, cy - 16 + bob); }
  // HP bar
  const w = 42, ratio = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = '#000c'; ctx.fillRect(cx - w / 2 - 1, cy + 23, w + 2, 9);
  ctx.fillStyle = ratio > 0.5 ? '#57c84d' : ratio > 0.25 ? '#ffb02e' : '#ff4030';
  ctx.fillRect(cx - w / 2, cy + 24, w * ratio, 7);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 9px Georgia';
  ctx.fillText(unit.hp + '/' + unit.maxHp, cx, cy + 27.5);
  ctx.restore();
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}
export function drawFloaters(ctx, floaters) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t);
    ctx.font = `bold ${f.big ? 30 : 22}px Georgia`;
    ctx.lineWidth = 4; ctx.strokeStyle = '#000';
    const y = (f.y + 0.2) * TILE - f.t * 44;
    ctx.strokeText(f.text, (f.x + 0.5) * TILE, y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, (f.x + 0.5) * TILE, y);
  }
  ctx.globalAlpha = 1;
}
export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x * TILE, p.y * TILE, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
export function drawProjectiles(ctx, projectiles) {
  for (const p of projectiles) {
    const x = (p.x0 + (p.x1 - p.x0) * p.t + 0.5) * TILE, y = (p.y0 + (p.y1 - p.y0) * p.t + 0.5) * TILE - Math.sin(p.t * Math.PI) * 26;
    ctx.fillStyle = p.color; ctx.strokeStyle = p.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (p.x1 - p.x0) * 9, y - (p.y1 - p.y0) * 9 + 6); ctx.stroke();
  }
}
