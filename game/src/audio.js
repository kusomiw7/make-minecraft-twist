// All sound is synthesized with WebAudio, so the page loads no audio file and makes no request.
// Two voices cover everything: `chime` is an enveloped oscillator (optionally sweeping between two
// pitches) and `grit` is band-passed white noise for digging, footfalls and wind. One master gain
// keeps a pile of simultaneous events from clipping, and the context is only created on the first
// click or key press because browsers refuse to start audio before a gesture.
export function createAudio() {
  const VOLUME = 0.44;

  let ctx = null;
  let master = null;
  let noise = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = VOLUME;
    master.connect(ctx.destination);
    // One and a bit seconds of white noise, shared by every grain sound.
    const frames = Math.floor(ctx.sampleRate * 1.2);
    noise = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /** Called from the first gesture so a suspended context starts. */
  function wake() {
    const live = ensure();
    if (live && live.state === 'suspended') live.resume();
  }

  /** One enveloped oscillator, optionally gliding from `freq` to `to`. */
  function chime({ freq, to = freq, dur = 0.18, type = 'sine', gain = 0.22, delay = 0 }) {
    if (!ctx || muted) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(env).connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  /** A band-pass sweep through the shared noise buffer: grit, thumps, wind. */
  function grit({ dur = 0.12, freq = 700, q = 1.2, gain = 0.25, delay = 0, to = null }) {
    if (!ctx || muted || !noise) return;
    const start = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(freq, start);
    band.Q.value = q;
    if (to) band.frequency.exponentialRampToValueAtTime(to, start + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(band).connect(env).connect(master);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  return {
    wake,
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : VOLUME;
      return muted;
    },
    dig() {
      grit({ dur: 0.09, freq: 520 + Math.random() * 260, q: 0.8, gain: 0.2 });
      chime({ freq: 118, to: 74, dur: 0.09, type: 'triangle', gain: 0.16 });
    },
    place() {
      chime({ freq: 210, to: 300, dur: 0.09, type: 'square', gain: 0.1 });
      grit({ dur: 0.05, freq: 1500, q: 0.7, gain: 0.09 });
    },
    jump() {
      chime({ freq: 300, to: 520, dur: 0.14, type: 'triangle', gain: 0.1 });
    },
    flip() {
      // A long rising hiss over a sub-bass sweep: the sound of falling the wrong way.
      grit({ dur: 0.7, freq: 220, to: 2600, q: 0.5, gain: 0.16 });
      chime({ freq: 96, to: 640, dur: 0.6, type: 'sine', gain: 0.18 });
      chime({ freq: 1440, to: 480, dur: 0.5, type: 'triangle', gain: 0.07 });
    },
    gem() {
      chime({ freq: 880, dur: 0.5, type: 'sine', gain: 0.16 });
      chime({ freq: 1320, dur: 0.55, type: 'sine', gain: 0.1, delay: 0.07 });
      chime({ freq: 1760, dur: 0.6, type: 'triangle', gain: 0.06, delay: 0.14 });
    },
    hurt() {
      chime({ freq: 220, to: 62, dur: 0.5, type: 'sawtooth', gain: 0.2 });
      grit({ dur: 0.3, freq: 300, to: 90, q: 0.6, gain: 0.18 });
    },
    land() {
      grit({ dur: 0.12, freq: 180, q: 0.7, gain: 0.16 });
    },
    step() {
      grit({ dur: 0.06, freq: 320 + Math.random() * 120, q: 0.9, gain: 0.055 });
    },
    ui() {
      chime({ freq: 620, to: 760, dur: 0.07, type: 'triangle', gain: 0.08 });
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((freq, i) => {
        chime({ freq, dur: 0.5, type: 'triangle', gain: 0.13, delay: i * 0.12 });
        chime({ freq: freq * 2, dur: 0.35, type: 'sine', gain: 0.04, delay: i * 0.12 });
      });
    },
    lose() {
      [392, 330, 262, 196].forEach((freq, i) => {
        chime({ freq, dur: 0.5, type: 'sawtooth', gain: 0.1, delay: i * 0.16 });
      });
    },
  };
}
