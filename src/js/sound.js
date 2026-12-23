// DeepCurrent moodul 3 (M3-G8): soft, low ocean noise made with the Web Audio API. No audio file, no worklet, no blob or data URL.
// Lazy chunk: sound-toggle.js loads it after the first click on the sound switch. createSea() also runs in an
// OfflineAudioContext, which is how its loudness, loop and spectrum are measured (lighthouse/m3-g8/scripts/render8.mjs).
const SECONDS = 10; // length of the loop
const SEAM = 1; // its last second is mixed into its first one, so the loop has no edge
const LEVEL = 0.5; // master volume with the sound on (measured: see HANDOVER, M3-G8)
const IN = 0.9; // fade-in time constant in seconds: full after about 4 s

// Brown-like noise (random steps with a slow pull back to zero): the lower, the stronger, as under water.
function noise(rate) {
  const n = SECONDS * rate,
    seam = SEAM * rate,
    x = new Float32Array(n + seam),
    keep = Math.exp((-2 * Math.PI * 60) / rate);
  let v = 0,
    sum = 0;
  for (let i = 0; i < x.length; i++) {
    v = v * keep + Math.random() * 2 - 1;
    x[i] = v;
    sum += v * v;
  }
  const scale = 0.1 / Math.sqrt(sum / x.length); // the same loudness every time
  const out = x.subarray(0, n);
  for (let i = 0; i < seam; i++) {
    // equal-power mix: sample 0 now continues the last sample of the loop
    const p = (i / seam) * (Math.PI / 2);
    out[i] = x[i] * Math.sin(p) + x[n + i] * Math.cos(p);
  }
  for (let i = 0; i < n; i++) out[i] *= scale;
  return out;
}

export function createSea(ctx) {
  const make = (type, set) => {
    const node = ctx[`create${type}`]();
    for (const k in set) {
      if (node[k] instanceof AudioParam) node[k].value = set[k];
      else node[k] = set[k];
    }
    return node;
  };
  const chain = (...nodes) => nodes.reduce((a, b) => a.connect(b));
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, SECONDS * rate, rate);
  buffer.copyToChannel(noise(rate), 0);
  buffer.copyToChannel(noise(rate), 1);

  const master = make('Gain', { gain: 0 });
  master.connect(ctx.destination);
  const source = make('BufferSource', { buffer, loop: true });
  const rumble = make('Gain', { gain: 0.75 }); // the deep part
  const wash = make('Gain', { gain: 0.65 }); // the water above it; a phone's speaker plays mostly this
  chain(
    source,
    make('BiquadFilter', { type: 'highpass', frequency: 60 }),
    make('BiquadFilter', { type: 'lowpass', frequency: 320, Q: 0 }),
    rumble,
    master,
  );
  chain(source, make('BiquadFilter', { type: 'bandpass', frequency: 650, Q: 0.6 }), wash, master);
  // slow swells, 9 to 23 s long: they never line up with the 10 s loop, so it is not heard as a repeat
  for (const [seconds, depth, part] of [
    [17, 0.2, rumble],
    [9.1, 0.08, rumble],
    [23, 0.3, wash],
    [11.3, 0.12, wash],
  ]) {
    const swell = make('Oscillator', { frequency: 1 / seconds });
    chain(swell, make('Gain', { gain: depth })).connect(part.gain);
    swell.start();
  }
  source.start();

  let target = 0;
  return {
    // Always from the volume of that moment towards the new one, so a click in the middle of a fade makes no jump.
    fade(to, tau = IN, at = ctx.currentTime) {
      if (to === target) return;
      target = to;
      master.gain.setTargetAtTime(to * LEVEL, at, tau);
    },
  };
}
