import { get } from "./store";
let ctx: AudioContext | null = null; let pourNode: { stop: () => void } | null = null;
function ac() { if (!get().sound) return null; try { ctx ??= new AudioContext(); if (ctx.state === "suspended") void ctx.resume(); return ctx; } catch { return null; } }
/** A short, dry press. */
export function click() {
  const c = ac(); if (!c) return; const n = Math.floor(c.sampleRate * 0.018), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / n) * 7);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = "highpass"; f.frequency.value = 2500; g.gain.value = 0.09; s.connect(f).connect(g).connect(c.destination); s.start();
}
export function chime() {
  const c = ac(); if (!c) return;
  [[659.25, 0], [987.77, 0.09], [1318.5, 0.18]].forEach(([hz, at]) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = "sine"; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.075, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 1.2); });
}
export function pour(on: boolean) {
  if (!on) { pourNode?.stop(); pourNode = null; return; }
  const c = ac(); if (!c || pourNode) return; const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); let last = 0;
  for (let i = 0; i < len; i++) { last = last * 0.86 + (Math.random() * 2 - 1) * 0.14; d[i] = last * (1 + (Math.random() < 0.0016 ? 5 : 0)); }
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); s.buffer = b; s.loop = true; f.type = "bandpass"; f.frequency.value = 1500; f.Q.value = 0.8; l.frequency.value = 5.2; lg.gain.value = 420; l.connect(lg).connect(f.frequency);
  g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.55, c.currentTime + 0.35); s.connect(f).connect(g).connect(c.destination); s.start(); l.start();
  pourNode = { stop: () => { const t = c.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.25); s.stop(t + 0.3); l.stop(t + 0.3); } };
}
