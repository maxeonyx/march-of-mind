// Every sound is worked out here, sample by sample, from a few ringing tones and a scrape of noise.
const TAU = 2 * Math.PI;

// tones: [hertz, how loud, seconds to fade to a third]. noise: [how loud, seconds to fade to a third, how bright from 0 to 1]. fall: how far the pitch drops as it starts.
const SOUNDS = {
  down: { long: 0.09, tones: [[310, 0.1, 0.014], [820, 0.05, 0.007], [2300, 0.03, 0.003]], noise: [0.16, 0.0022, 0.7], fall: 0.1 },
  up: { long: 0.34, tones: [[88, 0.24, 0.055], [176, 0.26, 0.042], [392, 0.28, 0.03], [905, 0.15, 0.014], [2150, 0.07, 0.006]], noise: [0.3, 0.0035, 0.5], fall: 0.35 },
  bounce: { long: 0.24, tones: [[118, 0.5, 0.04], [262, 0.22, 0.022], [540, 0.14, 0.014]], noise: [0.12, 0.004, 0.25], fall: 0.5 },
};
const ATTACK = 0.0006, FADE = 0.02;

export function samples(name, rate) {
  const { long, tones, noise: [hiss, hissFade, bright], fall } = SOUNDS[name], out = new Float32Array(Math.round(long * rate));
  const phase = tones.map(() => 0);
  let smooth = 0, seed = 1;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, bend = 1 + fall * Math.exp(-t / 0.012);
    seed = (seed * 16807) % 2147483647;
    smooth += (seed / 1073741824 - 1 - smooth) * bright;
    let v = hiss * smooth * Math.exp(-t / hissFade);
    tones.forEach(([hertz, loud, fade], k) => { phase[k] += TAU * hertz * bend / rate; v += loud * Math.sin(phase[k]) * Math.exp(-t / fade); });
    out[i] = v * Math.min(1, t / ATTACK) * Math.min(1, (long - t) / FADE);
  }
  return out;
}

let audio, buffers;
export let muted = false;
export const mute = (on) => { muted = on; };
// A browser lets a page make sound only once it has been touched.
export function wakeSound() {
  audio ??= new AudioContext({ latencyHint: "interactive" });
  if (audio.state === "suspended") audio.resume();
  buffers ??= Object.fromEntries(Object.keys(SOUNDS).map((name) => {
    const data = samples(name, audio.sampleRate), buffer = audio.createBuffer(1, data.length, audio.sampleRate);
    buffer.copyToChannel(data, 0);
    return [name, buffer];
  }));
}
// No two presses of a real key sound quite alike.
export function play(name, loud = 1, pitch = 1) {
  if (muted || audio === undefined) return;
  const source = audio.createBufferSource(), level = audio.createGain();
  source.buffer = buffers[name]; source.playbackRate.value = pitch * (0.97 + 0.06 * Math.random()); level.gain.value = loud;
  source.connect(level).connect(audio.destination); source.start();
}
