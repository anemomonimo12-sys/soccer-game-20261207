// Sound, synthesized in code with WebAudio: no audio files are shipped. A kick
// is a short thump, the whistle is two tones, the crowd is filtered noise that
// swells, and a goal gets a little horn. Everything is guarded: with no audio
// device (or before the first gesture) the calls are silent no-ops.
export function createAudio() {
  let context = null;
  let crowdGain = null;
  let crowdSource = null;

  function ensureContext() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      return null;
    }
    return context;
  }

  /** Call from a user gesture: browsers only let audio start after one. */
  function unlock() {
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(frequency, seconds, type, gainValue, when = 0) {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(gainValue, ctx.currentTime + when);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + seconds);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(ctx.currentTime + when);
      oscillator.stop(ctx.currentTime + when + seconds);
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  function noise(seconds, gainValue, filterFrequency) {
    const ctx = ensureContext();
    if (!ctx) return;
    try {
      const length = Math.floor(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFrequency;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainValue, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  return {
    unlock,
    /** A boot kicked the ball: a low thump. */
    kick() {
      tone(140, 0.09, 'sine', 0.5);
      noise(0.05, 0.12, 900);
    },
    /** A pass: a softer, higher tap. */
    pass() {
      tone(320, 0.06, 'triangle', 0.25);
    },
    /** The referee's whistle: one blast, or three short ones for full time. */
    whistle(blasts = 1) {
      for (let i = 0; i < blasts; i += 1) {
        tone(2350, 0.22, 'square', 0.12, i * 0.3);
        tone(2480, 0.22, 'square', 0.08, i * 0.3);
      }
    },
    /** The crowd roars when a goal goes in. */
    cheer() {
      noise(2.2, 0.5, 700);
      noise(1.4, 0.3, 1400);
    },
    /** A short horn swell for a goal. */
    goalHorn() {
      tone(392, 0.5, 'sawtooth', 0.12);
      tone(523, 0.5, 'sawtooth', 0.1, 0.08);
      tone(659, 0.7, 'sawtooth', 0.1, 0.16);
    },
    /** A click for menus and kickoff. */
    click() {
      tone(880, 0.05, 'triangle', 0.2);
    },
  };
}
