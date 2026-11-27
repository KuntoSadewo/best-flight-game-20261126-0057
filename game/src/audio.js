// Sound made from oscillators, never files: a low engine note that climbs
// with throttle, wind that rises with speed, a two-note chime for a ring
// and a dull thud for a touchdown. Everything starts on the pilot's first
// key or click, as browsers require, and M mutes it.

export function createAudio() {
  return {
    context: null,
    engine: null,
    engineGain: null,
    wind: null,
    windGain: null,
    muted: false,
    lastAlarm: 0,
  };
}

/** Build the engine and wind loops. Call from a user gesture. */
export function startAudio(audio) {
  if (audio.context) {
    if (audio.context.state === 'suspended') audio.context.resume();
    return;
  }
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  const ctx = new Context();
  audio.context = ctx;

  const engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 55;
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  audio.engineGain = ctx.createGain();
  audio.engineGain.gain.value = 0;
  engineOsc.connect(engineFilter).connect(audio.engineGain).connect(ctx.destination);
  engineOsc.start();
  audio.engine = engineOsc;

  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const wind = ctx.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 800;
  audio.windGain = ctx.createGain();
  audio.windGain.gain.value = 0;
  wind.connect(windFilter).connect(audio.windGain).connect(ctx.destination);
  wind.start();
  audio.wind = wind;
}

/** Keep the loops honest with the flight, once a frame. */
export function updateAudio(audio, plane) {
  if (!audio.context || audio.muted) return;
  const t = audio.context.currentTime;
  const rpm = 50 + plane.throttle * 65 + plane.speed * 0.12;
  audio.engine.frequency.setTargetAtTime(rpm, t, 0.08);
  audio.engineGain.gain.setTargetAtTime(plane.crashed ? 0 : 0.015 + plane.throttle * 0.05, t, 0.1);
  audio.windGain.gain.setTargetAtTime(Math.min(0.06, plane.speed * 0.0006), t, 0.15);
}

function blip(audio, frequency, at, duration, gain = 0.07) {
  if (!audio.context || audio.muted) return;
  const ctx = audio.context;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = frequency;
  const env = ctx.createGain();
  env.gain.setValueAtTime(gain, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(env).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + duration);
}

/** The ring chime: two bright notes, close together. */
export function playRingChime(audio) {
  if (!audio.context) return;
  const t = audio.context.currentTime;
  blip(audio, 880, t, 0.22);
  blip(audio, 1318, t + 0.09, 0.3);
}

/** A touchdown thud, harder when the arrival was. */
export function playTouchdownThud(audio, hard) {
  if (!audio.context) return;
  const t = audio.context.currentTime;
  blip(audio, 82, t, 0.28, hard ? 0.22 : 0.12);
}

/** The stall warning: a square little beep, at most twice a second. */
export function playStallWarning(audio, now) {
  if (!audio.context || now - audio.lastAlarm < 0.5) return;
  audio.lastAlarm = now;
  blip(audio, 1174, audio.context.currentTime, 0.12, 0.045);
}
