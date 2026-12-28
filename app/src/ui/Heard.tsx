/**
 * Ряд під рядком думки: що програма зрозуміла. Кожне слово є кнопкою, дотик знімає його, і воно лишається просто словом у назві.
 * Наприкінці ряду «Докладніше»: записати думку й одразу відкрити її гнізда, не шукаючи її потім у воді.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '@app/lang'
import { app, useApp } from '../data/app.ts'
import { NO_CHOICE, touched, type Heard } from '../data/heard.ts'
import type { Choice } from '../data/parse.ts'
import { cx } from './bits.tsx'

/** Знаки в тій самій сітці 3 px, що й уся вода: хрестик знімає, плюс додає. */
const Mark = ({ on }: { on: boolean }) => <svg viewBox="0 0 5 5" width="15" height="15" aria-hidden="true" shapeRendering="crispEdges"><path fill="currentColor" d={on ? 'M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 4h1v1H4zM4 0h1v1H4zM3 1h1v1H3zM1 3h1v1H1zM0 4h1v1H0z' : 'M2 0h1v5H2zM0 2h5v1H0z'} /></svg>

/** Відповіді людини живуть, доки в полі є текст. Слово, написане інакше, читається знов. */
export function useHeard(text: string) {
  const { view } = useApp(), [choice, setChoice] = useState<Choice>(NO_CHOICE), empty = !text.trim()
  useEffect(() => { if (empty) setChoice(NO_CHOICE) }, [empty])
  const list = useMemo(() => (empty ? [] : app.hear(text, choice)), [text, empty, choice, view])
  return { list, choice, setChoice, touch: (h: Heard) => setChoice(c => touched(c, h)) }
}

export function HeardRow({ of: { list, touch }, pixel, onMore }: { of: ReturnType<typeof useHeard>; pixel?: boolean; /** Немає, коли в полі порожньо. */ onMore?: (() => void) | false }) {
  const box = useRef<HTMLDivElement>(null), said = list.filter(h => h.on).map(h => h.label).join(', '), some = list.length > 0 || !!onMore
  // Хто не бачить екрана, чує те саме, але тоді, коли перестав писати.
  useEffect(() => { if (!said) return; const wait = setTimeout(() => app.say(t(`Зрозуміло: ${said}`, `Understood: ${said}`)), 1200); return () => clearTimeout(wait) }, [said])
  // Рядок «Повернути» від попередньої думки стає над цим рядом, а не під ним.
  useEffect(() => {
    if (!pixel || !some) return
    const root = document.documentElement, r = new ResizeObserver(() => root.style.setProperty('--heard', `${box.current?.offsetHeight ?? 0}px`))
    r.observe(box.current!)
    return () => { r.disconnect(); root.style.removeProperty('--heard') }
  }, [pixel, some])
  if (!some) return null
  return (
    <div ref={box} className={cx('heard', pixel && 'pixel')} role="group" aria-label={t('Що зрозуміло з рядка', 'What I understood')}>
      {list.map(h => (
        // Поле не втрачає фокуса, тож клавіатура на телефоні лишається на місці.
        <button key={h.key} type="button" className={pixel ? undefined : 'chip'} aria-pressed={h.on} title={t(`Прочитано з «${h.from}»`, `Read from “${h.from}”`)} onMouseDown={e => e.preventDefault()} onClick={() => touch(h)}><span>{h.label}</span><Mark on={h.on} /></button>
      ))}
      {onMore && <button type="button" className={pixel ? 'more' : 'chip more'} onMouseDown={e => e.preventDefault()} onClick={onMore}>{t('Докладніше', 'Details')}</button>}
    </div>
  )
}
