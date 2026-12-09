// Procedurální zvuky přes WebAudio (žádné nahrávky)
let ac = null, master = null, noiseBuf = null;
export let muted = false;

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = 0.35; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ac = null; }
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.35; return muted; }

function noise(dur, freq, q = 1, gain = 0.5, type = 'bandpass', sweepTo = null, delay = 0) {
  const t = ac.currentTime + delay;
  const src = ac.createBufferSource(); src.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone(freq, dur, type = 'sine', gain = 0.3, slideTo = null, delay = 0) {
  const t = ac.currentTime + delay;
  const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

const MON_PITCH = { rat: 900, slug: 160, spore: 260, warden: 320, wisp: 700, golem: 70 };

export function sfx(name, variant) {
  if (!ac || muted) return;
  switch (name) {
    case 'step': noise(0.08, 300, 2, 0.25, 'lowpass'); break;
    case 'bump': noise(0.12, 150, 1, 0.5, 'lowpass'); tone(70, 0.1, 'sine', 0.3); break;
    case 'door': noise(0.7, 120, 3, 0.35, 'bandpass', 60); tone(55, 0.6, 'sawtooth', 0.05); break;
    case 'rumble': noise(1.2, 90, 1, 0.5, 'lowpass', 40); break;
    case 'thud': noise(0.2, 120, 1, 0.6, 'lowpass'); tone(60, 0.2, 'sine', 0.4); break;
    case 'click': tone(1400, 0.04, 'square', 0.12); noise(0.05, 2500, 3, 0.2); break;
    case 'lever': tone(300, 0.08, 'square', 0.1, 150); noise(0.15, 600, 2, 0.3, 'bandpass', 200, 0.05); break;
    case 'unlock': tone(1800, 0.05, 'square', 0.1); tone(1200, 0.08, 'square', 0.1, null, 0.08); break;
    case 'swing': noise(0.18, 1800, 1.5, 0.3, 'bandpass', 500); break;
    case 'hit': noise(0.12, 500, 1, 0.6, 'lowpass'); tone(110, 0.1, 'triangle', 0.3, 60); break;
    case 'hurt': tone(220, 0.18, 'sawtooth', 0.15, 110); noise(0.1, 400, 1, 0.4, 'lowpass'); break;
    case 'burn': noise(0.4, 1500, 0.8, 0.4, 'highpass'); break;
    case 'death': tone(200, 0.9, 'sawtooth', 0.2, 50); break;
    case 'mdeath': tone(MON_PITCH[variant] || 300, 0.5, 'sawtooth', 0.12, 40); noise(0.4, 300, 1, 0.3, 'lowpass'); break;
    case 'mattack': tone(MON_PITCH[variant] || 300, 0.2, 'sawtooth', 0.12, (MON_PITCH[variant] || 300) * 0.6); break;
    case 'growl': tone((MON_PITCH[variant] || 300) * 0.8, 0.4, 'sawtooth', 0.07, (MON_PITCH[variant] || 300) * 0.5); noise(0.3, (MON_PITCH[variant] || 300) * 2, 2, 0.12); break;
    case 'throw': noise(0.2, 900, 1, 0.25, 'bandpass', 300); break;
    case 'bow': tone(180, 0.12, 'triangle', 0.25, 90); noise(0.15, 2500, 2, 0.15, 'bandpass', 800); break;
    case 'fireball': noise(0.6, 400, 0.7, 0.45, 'lowpass', 1600); break;
    case 'explode': noise(0.8, 600, 0.5, 0.8, 'lowpass', 60); tone(50, 0.5, 'sine', 0.5); break;
    case 'zap': tone(1600, 0.25, 'sawtooth', 0.12, 200); noise(0.25, 3000, 1, 0.25, 'highpass'); break;
    case 'spell': tone(520, 0.25, 'sine', 0.15, 1040); tone(780, 0.3, 'sine', 0.1, 1560, 0.08); break;
    case 'heal': tone(660, 0.3, 'sine', 0.12); tone(880, 0.3, 'sine', 0.12, null, 0.1); tone(1100, 0.4, 'sine', 0.1, null, 0.2); break;
    case 'fizzle': noise(0.4, 2000, 2, 0.2, 'bandpass', 300); break;
    case 'pickup': tone(700, 0.06, 'triangle', 0.15, 1000); break;
    case 'drop': tone(300, 0.07, 'triangle', 0.15, 200); noise(0.05, 400, 1, 0.2, 'lowpass'); break;
    case 'eat': for (let i = 0; i < 3; i++) noise(0.06, 700, 2, 0.3, 'bandpass', null, i * 0.12); break;
    case 'drink': for (let i = 0; i < 3; i++) tone(400 + i * 60, 0.08, 'sine', 0.15, 250, i * 0.13); break;
    case 'levelup': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.12, null, i * 0.1)); break;
    case 'teleport': tone(300, 0.6, 'sine', 0.15, 1500); noise(0.6, 4000, 2, 0.12, 'bandpass', 800); break;
    case 'stairs': for (let i = 0; i < 4; i++) noise(0.08, 300, 2, 0.3, 'lowpass', null, i * 0.15); break;
    case 'fall': tone(600, 0.8, 'sine', 0.15, 80); noise(0.3, 150, 1, 0.6, 'lowpass', null, 0.8); break;
    case 'drip': tone(1800 + Math.random() * 800, 0.08, 'sine', 0.05, 900); break;
    case 'win': [392, 523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.5, 'triangle', 0.12, null, i * 0.15)); break;
  }
}
