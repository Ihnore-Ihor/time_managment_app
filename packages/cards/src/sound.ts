/**
 * Власні звуки, зібрані з синусів і шуму. Жодних записів чи чужих файлів.
 * Типово вимкнено. Кожен звук до 200 мс, крім двох рідкісних: вечір (dusk) і спуск човна (sail).
 * Жоден не несе інформації, якої немає на екрані.
 */
export type SoundName = "pick" | "land" | "refuse" | "count" | "nail" | "stack" | "saw" | "splash" | "water" | "turn" | "lamp" | "swap" | "tick" | "dusk" | "sail";

export interface SoundOptions {
  /** 0…1: важче звучить нижче й глухіше. */
  weight?: number;
  /** Номер ланки підрахунку: гама росте. */
  step?: number;
}

type Ctx = BaseAudioContext;

function tone(ctx: Ctx, out: AudioNode, t: number, f0: number, f1: number, len: number, vol: number, type: OscillatorType = "sine") {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len * 0.5);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len);
}

const noiseCache = new WeakMap<Ctx, AudioBuffer>();
function noise(ctx: Ctx, out: AudioNode, t: number, kind: BiquadFilterType, f0: number, f1: number, len: number, vol: number, q = 0.8) {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.25), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let s = 7;
    for (let i = 0; i < d.length; i++) d[i] = ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
    noiseCache.set(ctx, buf);
  }
  const src = ctx.createBufferSource();
  const flt = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = buf;
  flt.type = kind;
  flt.Q.value = q;
  flt.frequency.setValueAtTime(f0, t);
  flt.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(flt).connect(g).connect(out);
  src.start(t);
  src.stop(t + len);
}

/** Власна гама підрахунку: пʼять щаблів, що просяться вгору. */
const STEPS = [1, 9 / 8, 4 / 3, 3 / 2, 16 / 9];

export function renderSound(ctx: Ctx, out: AudioNode, name: SoundName, t: number, o: SoundOptions = {}): void {
  const w = o.weight ?? 0.4;
  switch (name) {
    case "pick":
      tone(ctx, out, t, 420 - 160 * w, 520 - 200 * w, 0.05, 0.12, "triangle");
      noise(ctx, out, t, "highpass", 2600, 2200, 0.018, 0.05);
      break;
    case "land": {
      const f = 190 - 110 * w;
      tone(ctx, out, t, f * 1.9, f, 0.11 + 0.08 * w, 0.42 + 0.2 * w);
      noise(ctx, out, t, "lowpass", 1500 - 800 * w, 240, 0.05, 0.22);
      break;
    }
    case "stack":
      tone(ctx, out, t, 300, 210, 0.09, 0.32, "triangle");
      tone(ctx, out, t, 1210, 1180, 0.05, 0.1);
      tone(ctx, out, t, 1930, 1900, 0.035, 0.06);
      noise(ctx, out, t, "highpass", 3200, 2600, 0.014, 0.12);
      break;
    case "count": {
      const f = 196 * (STEPS[Math.min(STEPS.length - 1, o.step ?? 0)] ?? 1);
      tone(ctx, out, t, f, f, 0.18, 0.26, "triangle");
      tone(ctx, out, t, f * 2.76, f * 2.74, 0.09, 0.07);
      noise(ctx, out, t, "bandpass", 1800, 1200, 0.012, 0.1);
      break;
    }
    case "tick":
      tone(ctx, out, t, 240 + 26 * (o.step ?? 0), 240 + 26 * (o.step ?? 0), 0.045, 0.14, "triangle");
      break;
    case "refuse":
      tone(ctx, out, t, 92, 74, 0.13, 0.4, "triangle");
      noise(ctx, out, t, "lowpass", 420, 160, 0.12, 0.3);
      break;
    case "nail": {
      // Другий удар вищий і коротший: цвях уже майже сів.
      const up = 1 + 0.16 * (o.step ?? 0);
      tone(ctx, out, t, 1040 * up, 960 * up, 0.045, 0.1, "square");
      tone(ctx, out, t, 230 * up, 120 * up, 0.08, 0.4);
      noise(ctx, out, t, "bandpass", 2600, 1300, 0.02, 0.24, 1.2);
      break;
    }
    case "saw":
      [0, 0.055, 0.11].forEach((d, i) => noise(ctx, out, t + d, "bandpass", 1500 + 260 * i, 2500 + 260 * i, 0.045, 0.34, 1.8));
      tone(ctx, out, t + 0.15, 200, 130, 0.045, 0.24);
      break;
    case "splash":
      noise(ctx, out, t, "bandpass", 900, 2600, 0.09, 0.26, 0.7);
      [0.05, 0.09].forEach((d, i) => tone(ctx, out, t + d, 420 + 120 * i, 760 + 160 * i, 0.035, 0.08));
      break;
    case "turn":
      noise(ctx, out, t, "highpass", 1900, 3600, 0.07, 0.1, 0.5);
      break;
    case "water":
      noise(ctx, out, t, "lowpass", 1100, 180, 0.19, 0.4);
      [0.07, 0.115, 0.15].forEach((d, i) => tone(ctx, out, t + d, 280 + 70 * i, 520 + 90 * i, 0.04, 0.09));
      break;
    case "lamp":
      noise(ctx, out, t, "bandpass", 3400, 1500, 0.09, 0.26, 0.6);
      tone(ctx, out, t + 0.05, 330, 392, 0.14, 0.12);
      break;
    case "dusk":
      tone(ctx, out, t, 147, 98, 0.8, 0.22);
      tone(ctx, out, t + 0.06, 220, 147, 0.62, 0.08);
      break;
    case "sail":
      noise(ctx, out, t, "bandpass", 420, 1500, 0.24, 0.24, 0.6);
      [196, 294, 392].forEach((f, i) => tone(ctx, out, t + 0.1 + i * 0.09, f, f, 0.3, 0.13, "triangle"));
      break;
    case "swap":
      tone(ctx, out, t, 250, 170, 0.07, 0.3, "triangle");
      tone(ctx, out, t + 0.09, 190, 120, 0.1, 0.36, "triangle");
      break;
  }
}

export class CardSound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  enabled = false;
  volume = 0.5;

  set(enabled: boolean, volume = this.volume): void {
    this.enabled = enabled;
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.out) this.out.gain.value = this.volume * 0.6;
  }

  play(name: SoundName, o?: SoundOptions): void {
    if (!this.enabled || !this.volume || typeof AudioContext === "undefined") return;
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext({ latencyHint: "interactive" });
        const limit = this.ctx.createDynamicsCompressor();
        this.out = this.ctx.createGain();
        this.out.gain.value = this.volume * 0.6;
        this.out.connect(limit).connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") void this.ctx.resume();
      renderSound(this.ctx, this.out!, name, this.ctx.currentTime + 0.002, o);
    } catch {
      /* Без звуку все працює так само. */
    }
  }

  dispose(): void {
    void this.ctx?.close().catch(() => {});
    this.ctx = this.out = null;
  }
}
