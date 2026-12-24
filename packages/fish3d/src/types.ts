// Дані, з яких малюється світ. Тут немає ні екрана, ні годинника.

/** Наскільки справа справжня: думка, план, зроблене. */
export type PlankState = 'idea' | 'plan' | 'done'

export interface Plank {
  id: string
  name?: string
  state: PlankState
  /** Вага справи: 1 до пів години, 2 до двох годин, 3 більше. Важча дошка ширша. */
  weight?: 1 | 2 | 3
}

export interface Section { id: string; name: string; planks: Plank[] }

export type HullKind = 'shalanda' | 'chaika' | 'barkas'

/** Ціль є човном: напрямки є відсіками, справи є дошками. */
export interface Goal {
  id: string
  name: string
  kind?: HullKind
  sections: Section[]
  /** Ціль завершено, човен на воді. */
  launched?: boolean
}

/** Думка у воді: що давніша, то глибше. age від 0 (щойно) до 1 (місяць і більше). */
export interface Thought { id: string; name?: string; age: number; weight?: 1 | 2 | 3 }

/** «Кістка в горлі»: справа, яка кілька разів поверталась. Ребра є причинами. */
export interface Stuck {
  id: string
  name: string
  causes: { id: string; name: string }[]
  /** Причина, яку прибрали: її ребро витягнуто. */
  pulled?: string | null
}

export interface SeaData {
  goal?: Goal | null
  harbour?: Goal[]
  thoughts?: Thought[]
  stuck?: Stuck | null
  /** Вантаж шаланди біля причалу, від 0 до 0,6. Прикраса: межі дня вона не показує. */
  load?: number
  /** День закрито: на причалі гаснуть ліхтарі, світиться лише вікно. */
  closed?: boolean
}

export type Station = 'yard' | 'harbour' | 'pier' | 'deep' | 'bone'
export type Look = 'volume' | 'pixel' | 'flat'
export type TimeOfDay = 'night' | 'day'

/** Що саме торкнулись. */
export interface Hit { kind: 'section' | 'cause' | 'boat' | 'thought'; id: string }

/** Миті, на які програма може повісити звук чи напис. */
export type Beat = 'plank' | 'section' | 'knock' | 'splash' | 'sail' | 'pull' | 'arrive'

export const weightFromHours = (h: number): 1 | 2 | 3 => (h <= 0.5 ? 1 : h <= 2 ? 2 : 3)

/** Форма корпусу з даних цілі, якщо людина не вибрала сама. */
export function hullFor(goal: Pick<Goal, 'kind' | 'sections'>, deadline = false): HullKind {
  if (goal.kind) return goal.kind
  if (deadline) return 'chaika'
  return goal.sections.length >= 6 ? 'barkas' : 'shalanda'
}

export function progress(goal: Goal) {
  let done = 0, all = 0
  for (const s of goal.sections) for (const p of s.planks) { all++; if (p.state === 'done') done++ }
  return { done, all }
}

/** Човен біля причалу завжди стоїть рівно: перевантаження показує метр на аркуші, а не море. */
export const shownLoad = (d: SeaData) => Math.min(0.6, Math.max(0, d.load ?? 0.5))
