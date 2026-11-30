// All sound is synthesized with WebAudio, so the page loads no audio file and makes no request. A
// tone helper covers chimes and sweeps, filtered noise covers digging and footsteps, and a master
// gain keeps a pile of simultaneous events from clipping. The context is created on the first
// click or key press, as browsers require.
export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = 0.44;
    master.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 1.2);
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function wake() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume();
  }

  /** One enveloped oscillator, optionally sweeping from freq to to. */
  function tone({ freq, to = freq, dur = 0.18, type = 'sine', gain = 0.22, delay = 0, detune = 0 }) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    if (detune) osc.detune.value = detune;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** A bandpass sweep across the shared noise buffer: grit, thumps, wind. */
  function noise({ dur = 0.12, freq = 700, q = 1.2, gain = 0.25, delay = 0, to = null }) {
    if (!ctx || muted || !noiseBuffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;
    if (to) filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(env).connect(master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  return {
    wake,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.44;
      return muted;
    },
    get muted() {
      return muted;
    },
    dig() {
      noise({ dur: 0.09, freq: 520 + Math.random() * 260, q: 0.8, gain: 0.2 });
      tone({ freq: 118, to: 74, dur: 0.09, type: 'triangle', gain: 0.16 });
    },
    place() {
      tone({ freq: 210, to: 300, dur: 0.09, type: 'square', gain: 0.1 });
      noise({ dur: 0.05, freq: 1500, q: 0.7, gain: 0.09 });
    },
    jump() {
      tone({ freq: 300, to: 520, dur: 0.14, type: 'triangle', gain: 0.1 });
    },
    flip() {
      // A long rising hiss with a sub-bass under it: the sound of falling the wrong way.
      noise({ dur: 0.7, freq: 220, to: 2600, q: 0.5, gain: 0.16 });
      tone({ freq: 96, to: 640, dur: 0.6, type: 'sine', gain: 0.18 });
      tone({ freq: 1440, to: 480, dur: 0.5, type: 'triangle', gain: 0.07 });
    },
    gem() {
      tone({ freq: 880, dur: 0.5, type: 'sine', gain: 0.16 });
      tone({ freq: 1320, dur: 0.55, type: 'sine', gain: 0.1, delay: 0.07 });
      tone({ freq: 1760, dur: 0.6, type: 'triangle', gain: 0.06, delay: 0.14 });
    },
    hurt() {
      tone({ freq: 220, to: 62, dur: 0.5, type: 'sawtooth', gain: 0.2 });
      noise({ dur: 0.3, freq: 300, to: 90, q: 0.6, gain: 0.18 });
    },
    land() {
      noise({ dur: 0.12, freq: 180, q: 0.7, gain: 0.16 });
    },
    step() {
      noise({ dur: 0.06, freq: 320 + Math.random() * 120, q: 0.9, gain: 0.055 });
    },
    ui() {
      tone({ freq: 620, to: 760, dur: 0.07, type: 'triangle', gain: 0.08 });
    },
    win() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => {
        tone({ freq: f, dur: 0.5, type: 'triangle', gain: 0.13, delay: i * 0.12 });
        tone({ freq: f * 2, dur: 0.35, type: 'sine', gain: 0.04, delay: i * 0.12 });
      });
    },
    lose() {
      [392, 330, 262, 196].forEach((f, i) => tone({ freq: f, dur: 0.5, type: 'sawtooth', gain: 0.1, delay: i * 0.16 }));
    },
  };
}
