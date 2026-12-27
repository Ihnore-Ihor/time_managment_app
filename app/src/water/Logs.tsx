import { useEffect, useRef, useState } from 'react'
import { CardList, type CardView } from '@app/cards'
import { app } from '../data/app.ts'
import { useSteady, type Afloat, type Drift, type Fold } from '../data/cards.ts'
import { onAction } from '../ui/Wire.tsx'
import { t } from '@app/lang'

/** Колоди у воді. На поверхні лише те, за що можна взятись; решта лежить у своїй цілі під поверхнею й розгортається дотиком. */
export function Logs({ sea, find, sel }: { sea: Drift; find: string; sel: string | null }) {
  const [said, setSaid] = useState<ReadonlyMap<string, boolean>>(new Map()), turn = (id: string, on: boolean) => setSaid(old => new Map(old).set(id, on))
  // Щойно кинута думка з днем лягає одразу до тих, що чекають. Рядок розгортається сам: людина має бачити, куди вона поділась.
  const known = useRef<ReadonlySet<string> | null>(null)
  useEffect(() => {
    const ids = everything(sea).map(a => a.view.id), days = sea.folds.find(f => f.id === 'days'), was = known.current
    known.current = new Set(ids)
    if (was && days?.cards.some(c => !was.has(c.at.view.id))) turn('days', true)
  }, [sea])
  if (find) {
    const hits = everything(sea).filter(a => `${a.view.title} ${a.view.goal?.name ?? ''} ${a.view.goal?.part ?? ''}`.toLowerCase().includes(find))
    return <>{!hits.length && <p className="still">{t('Такого у воді немає', 'Nothing like that in the water')}</p>}<List label={t('Знайдені справи', 'Tasks found')} list={hits} sel={sel} /></>
  }
  return (
    <>
      {!sea.up.length && <p className="still">{sea.folds.length ? t('На поверхні тихо', 'All quiet on the surface') : t('Вода чиста. Кинь сюди все, що в голові', `The water is clear. Toss in whatever's on your mind`)}</p>}
      <List label={t('Справи у воді', 'Tasks in the water')} list={sea.up} sel={sel} />
      {sea.folds.length > 0 && <section className="folds"><h2 data-flip="">{t('Решта чекає своєї черги', 'The rest is waiting its turn')}</h2>
        {sea.folds.map(f => { const open = said.get(f.id) ?? sea.few; return <Row key={f.id} fold={f} open={open} onToggle={() => turn(f.id, !open)} sel={sel} /> })}</section>}
    </>
  )
}

const everything = (sea: Drift): Afloat[] => [...sea.up, ...sea.folds.flatMap(f => f.cards.map(c => c.at))]

function Row({ fold: f, open, onToggle, sel }: { fold: Fold; open: boolean; onToggle: () => void; sel: string | null }) {
  const heads = new Map(f.cards.map(c => [c.at.view.id, c.head]))
  return (
    <div className="fold" data-open={open || undefined}>
      <button type="button" className="fold-top" data-flip="" aria-expanded={open} onClick={onToggle}><Mark kind={f.kind} /><span><b>{f.title}</b><small>{f.note}</small></span><i aria-hidden="true" /></button>
      {open && <List label={f.title} list={f.cards.map(c => inside(c.at))} sel={sel} heads={heads} />}
    </div>
  )
}

/** Усередині цілі її назва вже стоїть над справами, тож на колоді лишається тільки відсік. */
const inside = (a: Afloat): Afloat => { const { goal } = a.view; return goal?.part ? { ...a, view: { ...a.view, goal: { ...goal, name: goal.part, part: null } } } : a }

function List({ label, list, sel, heads }: { label: string; list: Afloat[]; sel: string | null; heads?: Map<string, string> }) {
  const cards = useSteady(list.map(a => a.view)), free = new Map(list.map(a => [a.view.id, a.free])), head = (c: CardView | null) => (c && heads?.get(c.id)) || ''
  return <CardList zone="water" label={label} cards={cards} quick={c => (free.get(c.id) ? 'today' : null)} openId={sel} onToggle={id => app.select(id)} onAction={onAction}
    heading={heads && ((c, prev) => (head(c) && head(c) !== head(prev) ? <h3>{head(c)}</h3> : null))} />
}

/* Малюнки рядків тією ж клітинкою 3 точки, що й уся вода. d дерево, l світле дерево, s вітрило, r лампа, w вода. */
const MARKS: Record<Fold['kind'], string[]> = {
  boat: ['......s.......', '......ss......', '......sss.....', '......ssss....', '......d.......', 'llllllllllllll', '.dddddddddddd.', '..dddddddddd..', 'ww..wwww..wwww'],
  sleep: ['......d.......', '......d.......', '......d.......', '......d.......', '......d.......', 'llllllllllllll', '.dddddddddddd.', '..dddddddddd..', 'ww..wwww..wwww'],
  logs: ['..............', '...llllllll...', '...dddddddd...', '..............', 'llllll.lllllll', 'dddddd.ddddddd', '..............', '..llllllllll..', '..dddddddddd..'],
  buoy: ['......r.......', '.....rrr......', '......d.......', '.....sss......', '.....sss......', '....ddddd.....', '....sssss.....', '...ddddddd....', 'ww..wwww..wwww'],
}
const Mark = ({ kind }: { kind: Fold['kind'] }) => (
  <svg className="mark" viewBox="0 0 14 9" width="42" height="27" shapeRendering="crispEdges" aria-hidden="true">
    {MARKS[kind].flatMap((row, y) => [...row.matchAll(/([a-z])\1*/g)].map(m => <rect key={`${y}-${m.index}`} className={m[1]} x={m.index} y={y} width={m[0].length} height="1" />))}
  </svg>
)
