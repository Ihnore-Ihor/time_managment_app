// Одне море на всю програму. Хвилі, човни, водорості й світло беруть рух звідси, тому
// відгукуються на ті самі хвилі. Звідки закони й де ми від них відступили: research/motion.md.
// Чистий модуль: ним користуються 3D (GLSL складається з тієї самої таблиці) і піксельна вода.

/**
 * Прискорення вільного падіння в одиницях світу: одна одиниця приблизно півтора метра.
 * Справжнє дало б 6,5; з 1,1 море рухається у 2,4 раза повільніше за живе. Відношення між хвилями
 * при цьому справжні, а погляд воно не смикає.
 */
export const G = 1.1
export interface Wave { k: number; dir: number; a: number; phase: number }
/** Хвилі на глибокій воді: довша біжить швидше. Перші дві близькі за довжиною, тому море набігає групами; друга йде навскіс і хитає човни з борту на борт. */
const wave = (k: number, dir: number, a: number, phase: number): Wave => ({ k, dir, a, phase })
export const WAVES: readonly Wave[] = [wave(1.5, 0.35, 0.42, 0), wave(2.0, 1.1, 0.31, 1.9), wave(3.1, 0.8, 0.17, 4.1), wave(5.2, -0.45, 0.08, 2.6)]
/** Брижі: у 3D для них замало вершин, зате саме вони збирають світло в сітку. */
export const RIPPLES: readonly Wave[] = [wave(8.3, 0.95, 0.034, 0.7), wave(12.5, -0.2, 0.018, 5.2)]
/** Довга хвиля з відкритого моря. Лише вона дістає дна, тому водорості гойдаються повільніше за поверхню. */
export const SWELL: Wave = wave(0.35, 0.2, 0.25, 1.1)

/** Розмах спокійного моря. Після сплеску воно вертається до нього. */
export const SEA = 0.05

/** Частота хвилі: ω² = g·k. */
export const omega = (w: Pick<Wave, 'k'>) => Math.sqrt(G * w.k)
const along = (w: Wave) => [w.k * Math.cos(w.dir), w.k * Math.sin(w.dir)] as const

/** Висота поверхні в точці, коли A є розмахом усього моря. */
export function height(x: number, z: number, t: number, A: number): number {
  let y = 0
  for (const w of WAVES) { const [kx, kz] = along(w); y += w.a * Math.sin(kx * x + kz * z - omega(w) * t + w.phase) }
  return A * y
}

/** Те саме море для GLSL: сума синусів зі сталими, порахованими тут. */
export const glsl = (list: readonly Wave[], f: (w: { amp: string; arg: string; kx: string; kz: string }) => string, join = '+') => list.map((w) => { const [kx, kz] = along(w), n = (v: number) => v.toFixed(5); return f({ amp: n(w.a), arg: `p.x*${n(kx)}+p.y*${n(kz)}-uTime*${n(omega(w))}+${n(w.phase)}`, kx: n(kx), kz: n(kz) }) }).join(join).replaceAll('+-', '-')

export interface Hull { length: number; beam: number; /** Власне хитання з борту на борт, рад/с. */ own: number; /** Згасання: плоске днище гасить добре. */ damp: number }
/** Малий човен хитається з борту на борт приблизно за стільки секунд, скільки метрів завширшки; далі наш темп, у 2,4 раза повільніший. */
export const hullOf = (length: number, beam: number): Hull => ({ length, beam, own: (2 * Math.PI) / (beam * 1.5 * 2.4), damp: 0.24 })
export interface Ride { heave: number; pitch: number; roll: number }

const mean = (q: number) => (Math.abs(q) < 1e-3 ? 1 : Math.sin(q) / q)
const tilt = (q: number) => (Math.abs(q) < 1e-2 ? 1 : (3 * (Math.sin(q) - q * Math.cos(q))) / q ** 3)
/**
 * Як човен відгукується на хвилю. Хвиля, довша за корпус, підіймає його цілим; коротка гаситься, бо під днищем
 * уміщуються і гребінь, і западина. Найбільше гойдає та, що збігається з власним хитанням, і борт за нею запізнюється.
 */
export function ride(h: Hull, x: number, z: number, heading: number, t: number, A: number): Ride {
  const out: Ride = { heave: 0, pitch: 0, roll: 0 }, c = Math.cos(heading), s = Math.sin(heading)
  for (const w of WAVES) {
    const [kx, kz] = along(w), kl = kx * c - kz * s, kb = kx * s + kz * c, om = omega(w), th = kx * x + kz * z - om * t + w.phase
    const ql = (kl * h.length) / 2, qb = (kb * h.beam) / 2, r = om / h.own
    out.heave += A * w.a * mean(ql) * mean(qb) * Math.sin(th)
    out.pitch += A * w.a * kl * tilt(ql) * mean(qb) * Math.cos(th)
    const gain = 1 / Math.hypot(1 - r * r, 2 * h.damp * r), late = Math.atan2(2 * h.damp * r, 1 - r * r)
    out.roll += A * w.a * kb * tilt(qb) * mean(ql) * gain * Math.cos(th + late)
  }
  return out
}

const fract = (v: number) => v - Math.floor(v)
/**
 * Поштовх медузи: п'яту частину часу дзвін стискається, далі розправляється, половину циклу просто пливе.
 * squeeze від 0 до 1; rise є пройденим за цикл шляхом від 0 до 1, третину його вона проходить уже після стискання.
 */
export function pulse(turns: number): { squeeze: number; rise: number } {
  const u = fract(turns), smooth = (v: number) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v) }
  return { squeeze: smooth(u / 0.2) * (1 - smooth((u - 0.2) / 0.3)), rise: 0.68 * smooth(u / 0.45) + 0.32 * smooth((u - 0.4) / 0.6) }
}

/** Полум'я дихає з частотою 1,5/√D (D у метрах). Відхил від середнього, у межах від -1 до 1. */
export function flame(t: number, seed: number, size = 0.35): number {
  const f = (2 * Math.PI * 1.5) / Math.sqrt(size) / 2.4
  return 0.5 * Math.sin(f * t + seed) + 0.3 * Math.sin(f * 0.61 * t + seed * 2.3) + 0.2 * Math.sin(f * 1.7 * t + seed * 5.1)
}
