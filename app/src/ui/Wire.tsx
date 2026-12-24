/** Дріт між програмою і сценою карток: події програми стають рухом, жести карток стають діями. */
import { useEffect, useRef } from 'react'
import { useDrag, useStage, type ActionId, type MoveIntent } from '@app/cards'
import { app, type Bar } from '../data/app.ts'
import { sound } from './sound.ts'

const pending = (id: string): Extract<Bar, { k: 'over' }> | null => { const b = app.ui.bar; return b?.k === 'over' && b.open && b.id === id ? b : null }
/** Звідки картку взяли, поки її тримають: якщо передумали, програма вертається туди ж. */
const hand: { from: 'sea' | null } = { from: null }

export function onMove(m: MoveIntent): void {
  const pend = pending(m.cardId)
  if (m.to === 'water') { if (pend) app.bar(null); else if (m.from !== 'water') app.toWater(m.cardId); return }
  hand.from = null
  if (pend) { if (m.index !== null) app.set({ bar: { ...pend, at: m.index } }); return }
  if (m.from === 'day') { if (m.index !== null) app.reorder(m.cardId, m.index); return }
  app.putOn(m.cardId, { at: m.index })
}

export function onAction(a: ActionId, id: string): void {
  if (a === 'done') app.finishCard(id)
  else if (a === 'today') app.putOn(id)
  else if (a === 'ask') app.over({ k: 'stuck', id })
}

export function Wire() {
  const stage = useStage(), drag = useDrag(), held = drag ? stage.held : null
  useEffect(() => { sound.use(stage.sound); return () => sound.use(null) }, [stage])
  useEffect(() => app.on(e => {
    switch (e.t) {
      case 'nailed': stage.close(e.id, { target: e.goal ? 'yard' : 'pile' }); break
      case 'gone': stage.letGo(e.id); break
      case 'sawn': stage.saw(e.id, e.into); break
      case 'refused': stage.refuse(e.id); break
      case 'undo': stage.finishAll(); break
      case 'landed': requestAnimationFrame(() => stage.bring(e.id, true)); break
    }
  }), [stage])
  // Узяли справу з води на телефоні чи планшеті: вода опускається, і видно, куди класти.
  const was = useRef<string | null>(null)
  useEffect(() => {
    if (held && !was.current) {
      if (app.ui.place === 'sea' && app.ui.mode !== 'desk') { hand.from = 'sea'; app.set({ place: 'day', bar: null, sel: null }) }
      else if (!pending(held)) app.set({ bar: null, sel: null })
    } else if (!held && was.current && hand.from) { hand.from = null; app.set({ place: 'sea' }) }
    was.current = held
  }, [held])
  return null
}
