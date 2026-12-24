/** Звук синтезується тут, готових записів немає. Типово вимкнено. */
let ctx: AudioContext | null = null
let on = false

export const sound = {
  get on() { return on },
  set(v: boolean) { on = v; if (!v) void ctx?.suspend(); else void ctx?.resume() },
  play(f = 200, { type = 'triangle' as OscillatorType, ms = 90, vol = 0.12, drop = 0.5, noise = 0 } = {}) {
    if (!on) return
    try {
      ctx ??= new AudioContext()
      if (ctx.state === 'suspended') void ctx.resume()
      const t = ctx.currentTime, g = ctx.createGain()
      g.connect(ctx.destination)
      g.gain.setValueAtTime(vol, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000)
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.setValueAtTime(f, t)
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f * drop), t + ms / 1000)
      o.connect(g); o.start(t); o.stop(t + ms / 1000)
      if (noise) {
        const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate), d = b.getChannelData(0)
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
        const n = ctx.createBufferSource(), ng = ctx.createGain()
        n.buffer = b; ng.gain.value = noise; n.connect(ng); ng.connect(ctx.destination); n.start(t)
      }
    } catch { /* без звуку програма та сама */ }
  },
  drop: () => sound.play(150, { ms: 180, noise: 0.05 }),
  paper: () => sound.play(170, { ms: 80, noise: 0.08 }),
  nail: (i: number) => sound.play(210 * 1.12 ** i, { type: 'square', ms: 70, vol: 0.09, noise: 0.16 }),
  plank: () => sound.play(120, { ms: 140, vol: 0.2, noise: 0.2 }),
  link: (i: number) => sound.play(260 * 1.19 ** i, { ms: 90, vol: 0.07 }),
  saw: () => sound.play(320, { type: 'sawtooth', ms: 160, vol: 0.05, noise: 0.1 }),
  dusk: () => sound.play(110, { type: 'sine', ms: 900, vol: 0.08 }),
  sail: () => sound.play(330, { ms: 500, vol: 0.1 }),
  low: () => sound.play(90, { ms: 160 }),
}
