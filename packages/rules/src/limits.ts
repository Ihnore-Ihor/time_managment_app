import type { World } from './types.ts'

/**
 * Усі числа правил в одному місці. Це обережні старти, а не доведені норми.
 * Звідки взято й що змінили випробування: research/stress/README.md.
 */
export interface Limits {
  // Прогноз
  kStart: number
  kMin: number
  kMax: number
  /** Скільки «уявних карток» важить попереднє знання. */
  kPrior: number
  historyCards: number
  historyDays: number
  /** Відповідь «близько / менше / більше» важить менше за таймер. */
  wSaid: number
  wAbout: number
  wFixed: number
  /** Розкид (логарифм), поки історії немає. */
  spreadStart: number
  /** Дрібне люди оцінюють рівно або з запасом (M-139): до стількох хвилин окрема поправка, що починається з 1. */
  smallMin: number
  /** Картка без оцінки. */
  blindMin: number
  /** Розкид для картки без оцінки: про неї відомо найменше, тож і запас найбільший. */
  blindSpread: number

  // День
  /** Вільний час у будень, доки людина не сказала свого: рівне число, те саме, що стоїть у першому знайомстві. */
  freeWork: number
  /** Крок, яким вільний час вибирає людина й радить програма. Точніше свій день наперед не знає ніхто. */
  freeStep: number
  /** Вільний час, який рахує програма: початок для дня, про який не відомо нічого, найменше й найбільше, і за скільки днів дивитись назад. */
  guessStart: number
  guessMin: number
  guessMax: number
  guessDays: number
  /** Коли кінчається день того, про кого ще нічого не відомо, і найпізніше, коли він може кінчатись: 2040 є десятою наступного ранку. */
  nightAt: number
  nightMax: number
  /** Скільки «уявних вечорів» важить nightAt, і в скільки разів кожен давніший вечір важить менше за наступний. */
  nightPrior: number
  nightFade: number
  /** Стільки тиші вночі означає сон. Друге число для того, чий звичний кінець ще не настав. */
  asleepAfter: number
  asleepAfterLate: number
  /** «Лягати раніше»: на скільки сьогоднішній вечір раніший за те, як виходило останніми ночами. */
  aimStep: number
  share: number
  /** Стеля дня як частка межі. */
  ceil: number
  pushesPer7: number
  /** Таймер не починається, коли зроблено стільки стель. Велике число: лише нагадувати. */
  blockAt: number
  /** Завтрашня межа не падає нижче цієї частки. */
  carryFloor: number
  /** Скільки можна у вихідний без жодних питань. */
  restMin: number
  /** Разом із роботою поза програмою: день для плану, день для винятків, тиждень для плану, червона лінія тижня. */
  dayAll: number
  dayAllMax: number
  weekAll: number
  weekRed: number
  /** Стеля тижня для того, на кому багато догляду вдома. */
  careWeekAll: number
  /** Стільки на побут лишається завжди, хоч би якою довгою була робота поза програмою. */
  crumbs: number
  /** Після стількох робочих днів поспіль наступний стає вихідним. */
  workRun: number
  /** Перепочинок між останньою й першою справою. */
  nightRest: number
  firesPer7: number
  lowShare: number
  nearAt: number
  heavyFree: number
  heavyFactor: number
  cutFrom: number
  proposeFill: number
  proposeCards: number
  /** Після стількох днів поспіль, коли нічого не вийшло, пропозиція стає маленькою: одна легка й шматок головної. */
  coldDays: number
  coldBite: number

  // Позичений день
  /** Не частіше ніж раз на стільки днів. 0: позичати не можна. */
  borrowPer: number
  borrowMax: number
  borrowPayWithin: number

  // Старіння й повернення
  fadeDays: number
  staleDays: number
  /** Перерва будь-якої довжини додає до віку не більше цього. */
  gapCounts: number
  returnsToAsk: number
  awayDays: number
  /** Не частіше ніж раз на стільки днів питати, на коли звичайна справа, що давно плаває без дня. */
  plainAskDays: number
  /** «Колись» показувати в огляді тижня, якщо не чіпали стільки днів. */
  dreamDays: number
  /** Стільки справ у воді видно одразу: рівно те, що вміщає екран телефона без гортання. */
  surface: number
  /** Доки на поверхні менше, туди спливають і другі кроки тих самих цілей: коли справ небагато, ховати нема чого. */
  calm: number

  // Тиждень
  reviewCards: number
  focus: number
  activeGoals: number
  wip: number
  quietAfterWeeks: number
  tuneEveryDays: number
  tuneUp: number
  overrunWeeks: number

  // Таймер
  softBreak: number
  hardBreak: number
  forgotFactor: number
  forgotMin: number
  forgotMax: number

  // Опонент
  saysPerDay: number
  themeDays: number
  refusalsToMute: number
  muteDays: number
  knowsAfter: number
  /** За скільки днів до строку казати, що все впритул. */
  tightWithin: number
}

export const LIMITS: Limits = {
  kStart: 1.4, kMin: 0.5, kMax: 4, kPrior: 4, historyCards: 20, historyDays: 180,
  wSaid: 0.5, wAbout: 0.25, wFixed: 0.5, spreadStart: 0.5, smallMin: 15, blindMin: 45, blindSpread: 0.9,

  freeWork: 360, freeStep: 30, guessStart: 180, guessMin: 180, guessMax: 480, guessDays: 56, nightAt: 1320, nightMax: 2040, nightPrior: 3, nightFade: 0.9, asleepAfter: 240, asleepAfterLate: 360, aimStep: 30, share: 0.7, ceil: 1.25, pushesPer7: 2, blockAt: 1, carryFloor: 0.5,
  restMin: 120, dayAll: 600, dayAllMax: 660, weekAll: 2880, weekRed: 3300, careWeekAll: 2400, crumbs: 45, workRun: 6, nightRest: 660, firesPer7: 2,
  lowShare: 0.5, nearAt: 0.85, heavyFree: 2, heavyFactor: 1.5, cutFrom: 240,
  proposeFill: 0.85, proposeCards: 5, coldDays: 2, coldBite: 30,

  borrowPer: 7, borrowMax: 480, borrowPayWithin: 7,

  fadeDays: 14, staleDays: 30, gapCounts: 3, returnsToAsk: 3, awayDays: 4, plainAskDays: 7, dreamDays: 28, surface: 7, calm: 5,

  reviewCards: 7, focus: 3, activeGoals: 3, wip: 3, quietAfterWeeks: 6, tuneEveryDays: 14, tuneUp: 30, overrunWeeks: 4,

  softBreak: 50, hardBreak: 90, forgotFactor: 3, forgotMin: 60, forgotMax: 300,

  saysPerDay: 2, themeDays: 7, refusalsToMute: 3, muteDays: 30, knowsAfter: 6, tightWithin: 7,
}

export function limitsOf(world: World): Limits {
  const t = world.me.tune
  for (const _ in t) return { ...LIMITS, ...t }
  return LIMITS
}

/** Суворість на вибір (M-167). Типово normal: зупинити, але з виходом. */
export type Strict = 'soft' | 'normal' | 'hard'
export const STRICT: Record<Strict, Pick<Limits, 'blockAt' | 'pushesPer7' | 'firesPer7' | 'borrowPer'>> = {
  soft: { blockAt: 99, pushesPer7: 2, firesPer7: 2, borrowPer: 7 },
  normal: { blockAt: 1, pushesPer7: 2, firesPer7: 2, borrowPer: 7 },
  hard: { blockAt: 1, pushesPer7: 0, firesPer7: 0, borrowPer: 0 },
}
