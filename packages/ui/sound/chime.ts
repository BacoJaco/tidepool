// Short chimes for an incoming heart, synthesised with Web Audio (no sound files, so they're
// original by construction). Each is under a second and soft.

export type ChimeId = 'bloop' | 'bell' | 'drops';
export const CHIMES: readonly ChimeId[] = ['bloop', 'bell', 'drops'];

/** One tone: when it starts (s), its pitch (Hz, optionally gliding to `to`), wave and length. */
export interface Note {
  readonly at: number;
  readonly freq: number;
  readonly to?: number;
  readonly wave: OscillatorType;
  readonly length: number;
  /** Relative loudness, 0–1. */
  readonly level: number;
}

/** The notes of each chime. Exported for tests (every chime ends within a second). */
export const SCORES: Record<ChimeId, readonly Note[]> = {
  // Two square-wave notes a sixth apart: the original "bloop".
  bloop: [
    { at: 0, freq: 880, wave: 'square', length: 0.28, level: 0.6 },
    { at: 0.12, freq: 1318.5, wave: 'square', length: 0.28, level: 0.6 },
  ],
  // A small bell: a sine with a quieter octave and twelfth that ring out.
  bell: [
    { at: 0, freq: 987.8, wave: 'sine', length: 0.9, level: 1 },
    { at: 0, freq: 1975.5, wave: 'sine', length: 0.6, level: 0.35 },
    { at: 0, freq: 2963.3, wave: 'sine', length: 0.4, level: 0.15 },
  ],
  // Three water drops falling in pitch, each a quick upward glide.
  drops: [
    { at: 0, freq: 1400, to: 2100, wave: 'sine', length: 0.12, level: 0.9 },
    { at: 0.16, freq: 1150, to: 1750, wave: 'sine', length: 0.12, level: 0.8 },
    { at: 0.32, freq: 950, to: 1450, wave: 'sine', length: 0.14, level: 0.7 },
  ],
};

/** Sounds that go with a hit and a kiss on the beach. */
export const EFFECTS: Record<'bonk' | 'smooch', readonly Note[]> = {
  // A hollow knock: a quick drop in pitch with a click on top.
  bonk: [
    { at: 0, freq: 420, to: 120, wave: 'triangle', length: 0.18, level: 1 },
    { at: 0, freq: 900, to: 300, wave: 'square', length: 0.05, level: 0.5 },
  ],
  // A squeaky peck: up quickly, then a small pop.
  smooch: [
    { at: 0, freq: 700, to: 1700, wave: 'sine', length: 0.14, level: 0.8 },
    { at: 0.13, freq: 1500, to: 600, wave: 'sine', length: 0.08, level: 0.9 },
  ],
};

/** Square waves sound much louder than sines at the same level. */
const WAVE_GAIN: Partial<Record<OscillatorType, number>> = { square: 0.35, sine: 1 };

let ctx: AudioContext | null = null;

/** Play a chime at `volume` (0–1). Never throws: no audio device just means no sound. */
export function playChime(id: ChimeId = 'bloop', volume = 0.6): Promise<void> {
  return playNotes(SCORES[id] ?? SCORES.bloop, volume);
}

/** Play a hit's or a kiss's sound. Skipped where the browser wants a tap before any sound. */
export async function playEffect(id: keyof typeof EFFECTS, volume = 0.6): Promise<void> {
  if (ctx?.state !== 'running' && navigator.userActivation?.hasBeenActive === false) return;
  await playNotes(EFFECTS[id], volume);
}

async function playNotes(notes: readonly Note[], volume: number): Promise<void> {
  const v = Math.max(0, Math.min(1, volume));
  if (v === 0) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') await ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.wave;
      const start = t0 + n.at;
      osc.frequency.setValueAtTime(n.freq, start);
      if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, start + n.length * 0.6);
      const peak = 0.15 * v * n.level * (WAVE_GAIN[n.wave] ?? 0.5);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + n.length + 0.02);
    }
  } catch {
    // No audio device, or the webview blocked it: hearts still show.
  }
}
