// Synthesized WebAudio SFX — no audio files, everything is oscillators/noise.
let ctx = null, muted = false;
function ensure() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }
function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (muted || !ensure()) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.12, delay = 0) {
  if (muted || !ensure()) return;
  const t = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = vol;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}
export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.1),
  move: () => { tone(220, 0.09, 'triangle', 0.07); tone(294, 0.09, 'triangle', 0.07, null, 0.08); },
  swing: () => noise(0.12, 0.1),
  hit: () => { noise(0.16, 0.18); tone(140, 0.16, 'square', 0.1, 70); },
  crit: () => { noise(0.22, 0.22); tone(880, 0.2, 'sawtooth', 0.12, 220); },
  miss: () => tone(500, 0.16, 'sine', 0.09, 900),
  bow: () => tone(900, 0.14, 'sine', 0.09, 300),
  magic: () => { tone(520, 0.25, 'sawtooth', 0.07, 1240); tone(1040, 0.2, 'sine', 0.08, 1560, 0.05); },
  heal: () => { tone(523, 0.18, 'sine', 0.11); tone(659, 0.18, 'sine', 0.11, null, 0.1); tone(784, 0.26, 'sine', 0.11, null, 0.2); },
  death: () => tone(320, 0.45, 'triangle', 0.14, 60),
  level: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, 'triangle', 0.12, null, i * 0.09)),
  turn: () => { tone(392, 0.14, 'triangle', 0.11); tone(587, 0.2, 'triangle', 0.11, null, 0.12); },
  win: () => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, null, i * 0.14)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.12, null, i * 0.2)),
};
