// Ember Ridge Rally — tiny synthesised sounds. WebAudio only, no files:
// a beep for the countdown lights, a rising whoosh on a boost pad, and a
// short fanfare at the finish. Sound starts on the first keypress, so the
// browser's autoplay rules never block the game.
let audioCtx = null;
let muted = false;

function ctx() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function beep(freq, seconds, when = 0, type = 'square', gain = 0.08) {
  const ac = ctx();
  if (!ac || muted) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, ac.currentTime + when);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + when + seconds);
  osc.connect(g); g.connect(ac.destination);
  osc.start(ac.currentTime + when);
  osc.stop(ac.currentTime + when + seconds + 0.02);
}

export function unlockAudio() { ctx(); }
export function toggleMute() { muted = !muted; return muted; }
export function countBeep(final) { beep(final ? 880 : 440, final ? 0.35 : 0.15); }
export function boostSound() {
  const ac = ctx();
  if (!ac || muted) return;
  const dur = 0.5;
  const buffer = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(400, ac.currentTime);
  filter.frequency.exponentialRampToValueAtTime(2400, ac.currentTime + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.12, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  src.connect(filter); filter.connect(g); g.connect(ac.destination);
  src.start();
}
export function finishFanfare() {
  [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.22, i * 0.14, 'triangle', 0.1));
}
