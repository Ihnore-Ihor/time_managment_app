/** Довідник не має розходитись із програмою: назви, приклади, повнота, пошук. Чи працює сама порада, дивиться e2e/handbook.test.mjs. */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { afterEach, describe, expect, test } from 'vitest'
import { setLang, type Lang } from '@app/lang'
import { CHAPTERS } from '../src/lesson/chapters.ts'
import { heard } from '../src/data/heard.ts'
import { answer, entries, sections } from '../src/guide/entries.ts'
import { alike, find } from '../src/guide/find.ts'
import { WORDS } from '../src/guide/words.ts'

afterEach(() => setLang('uk'))
const LANGS: Lang[] = ['uk', 'en'], inLang = <T,>(l: Lang, f: () => T): T => { setLang(l); return f() }

/* ---------- що написано на екрані ---------- */

const root = new URL('../src/', import.meta.url).pathname
const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [] })
/** Пари слів, які показує програма, без самого довідника й уроку: інакше довідник підтверджував би сам себе. */
const pairs = new Set<string>()
/** Кнопки й розділи налаштувань: те, про що питають «а це навіщо». */
const labels = new Map<string, string>()
for (const path of walk(root)) {
  const name = path.slice(root.length)
  if (/^(guide|lesson)\//.test(name)) continue
  const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const pair = (n: ts.Node): string | null => (ts.isCallExpression(n) && n.expression.getText(sf) === 't' && n.arguments.length === 2 && n.arguments.every(ts.isStringLiteralLike) ? (n.arguments as unknown as ts.StringLiteral[]).map(a => a.text).join('|') : null)
  const label = (n: ts.Node): void => {
    const p = pair(n)
    if (p) labels.set(p, name)
    else if (ts.isConditionalExpression(n)) { label(n.whenTrue); label(n.whenFalse) } else if (ts.isParenthesizedExpression(n)) label(n.expression)
  }
  const go = (n: ts.Node): void => {
    const p = pair(n)
    if (p) pairs.add(p)
    if (ts.isJsxElement(n) && ['Act', 'button'].includes(n.openingElement.tagName.getText(sf))) for (const c of n.children) {
      if (ts.isJsxExpression(c) && c.expression) label(c.expression)
      else if (ts.isJsxElement(c)) for (const d of c.children) if (ts.isJsxExpression(d) && d.expression) label(d.expression)
    }
    if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) if (n.tagName.getText(sf) === 'Part') for (const a of n.attributes.properties) {
      if (ts.isJsxAttribute(a) && a.name.getText(sf) === 'title' && a.initializer && ts.isJsxExpression(a.initializer) && a.initializer.expression) label(a.initializer.expression)
    }
    ts.forEachChild(n, go)
  }
  go(sf)
}
// Перша назва однакова обома мовами, тож у коді стоїть без пари; дві інші належать самому iPhone.
for (const x of ['Claude|Claude', 'Поділитися|Share', 'На Початковий екран|Add to Home Screen']) pairs.add(x)

const quoted = (text: string[]) => text.flatMap(x => [...x.matchAll(/«([^»]+)»|“([^”]+)”/g)].map(m => (m[1] ?? m[2])!))
const told = () => {
  const uk = inLang('uk', () => entries()), en = inLang('en', () => entries())
  return uk.map((u, i) => ({ at: u.at, uk: quoted([u.e.q, ...answer(u.e)]), en: quoted([en[i]!.e.q, ...answer(en[i]!.e)]) }))
}

test('кожна назва в лапках справді стоїть на екрані, і саме з цим перекладом', () => {
  const lost: string[] = []
  for (const x of told()) {
    const left = [...x.en]
    for (const uk of x.uk) {
      const i = left.findIndex(en => pairs.has(`${uk}|${en}`))
      if (i < 0) lost.push(`${x.at}: «${uk}» немає в програмі або англійською її названо інакше (${left.join(', ')})`); else left.splice(i, 1)
    }
    if (left.length) lost.push(`${x.at}: зайве в англійській відповіді: ${left.join(', ')}`)
  }
  expect(lost).toEqual([])
})

/** Кнопки, яким довідник не потрібен: слово саме каже, що буде, або поруч стоїть пояснення. Нову кнопку спершу спробуй пояснити в guide/entries.ts, а вже тоді додавай сюди. */
const CLEAR = new Set(readFileSync(new URL('./guide-clear.txt', import.meta.url), 'utf8').split('\n').filter(x => x && !x.startsWith('#')))
test('про кожну кнопку програми довідник або розповідає, або вона зрозуміла сама', () => {
  const said = new Set(told().flatMap(x => x.uk))
  expect([...labels].filter(([p]) => !said.has(p.split('|')[0]!) && !CLEAR.has(p.split('|')[0]!)).map(([p, where]) => `${where}: ${p}`)).toEqual([])
  const uk = new Set([...labels.keys()].map(p => p.split('|')[0]!))
  expect([...CLEAR].filter(x => !uk.has(x) || said.has(x)), 'у guide-clear.txt лишилось зайве').toEqual([])
})

describe.each(LANGS)('записи, %s', l => {
  test('ключі неповторні, розділи пробного плавання існують, слова для пошуку є', () => inLang(l, () => {
    const all = entries(), ids = all.map(x => x.e.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(sections().map(s => s.id)).size).toBe(sections().length)
    expect(all.filter(x => x.e.ch && !CHAPTERS.some(c => c.id === x.e.ch)).map(x => x.at)).toEqual([])
    expect(Object.keys(WORDS).sort()).toEqual([...ids].sort())
    expect(Object.values(WORDS).every(w => w.every(Boolean))).toBe(true)
  }))
  test('відповідь коротка: до трьох абзаців, до чотирьох кроків, до пʼяти рядків, абзац до 330 знаків', () => inLang(l, () => {
    const long = entries().filter(({ e }) => !answer(e).length || (e.say?.length ?? 0) > 3 || (e.steps?.length ?? 0) > 4 || (e.list?.length ?? 0) > 5 || answer(e).some(x => x.length > 330) || e.q.length > 60)
    expect(long.map(x => x.at)).toEqual([])
    expect(sections().filter(s => s.list.length > 10).map(s => s.id)).toEqual([])
  }))
  test('кожен приклад для рядка думки програма справді розуміє', () => inLang(l, () => {
    const clock = { day: '2026-12-21', min: 9 * 60 }, deaf = entries().flatMap(({ at, e }) => (e.lines ?? []).filter(x => !heard(x, clock.day, clock).some(h => h.on)).map(x => `${at}: ${x}`))
    expect(deaf).toEqual([])
  }))
  test('кожне запитання знаходить саме себе першим', () => inLang(l, () => {
    expect(entries().filter(x => find(x.e.q)[0]?.at !== x.at).map(x => `${x.at} → ${find(x.e.q)[0]?.at}`)).toEqual([])
  }))
})

describe('пошук', () => {
  const uk: [string, string][] = [
    ['перенести', 'day/move'], ['перенести справу на завтра', 'day/move'], ['видалити задачу', 'note/drop'], ['не дає почати', 'do/cannot'], ['нагадування', 'time/remind'], ['сповіщення', 'time/ring'], ['немає сил', 'do/low'], ['втома', 'do/low'],
    ['відпустка', 'time/trip'], ['дедлайн', 'time/due'], ['щодня', 'big/repeat'], ['звичка', 'big/repeat'], ['синхронізація', 'own/device'], ['бекап', 'own/copy'], ['відновити з копії', 'own/back'], ['запросити', 'own/friend'], ['темна тема', 'misc/theme'], ['гарячі клавіші', 'misc/keys'],
    ['поділити на частини', 'big/cut'], ['підзадачі', 'big/cut'], ['потроху', 'big/pace'], ['таймер', 'do/run'], ['понад метр', 'day/more'], ['ланцюжок', 'big/chain'], ['інтернет', 'own/offline'], ['клод', 'own/claude'], ['заморозити ціль', 'goal/nap'], ['графік змін', 'mine/shifts'], ['як повернутися назад', 'start/how'], ['скасувати', 'misc/undo'], ['прання', 'do/call'], ['довго', 'big/longer'], ['зʼявилися проблеми', 'do/part'], ['додаткові кроки', 'do/part'], ['не доробив', 'do/part'], ['не до кінця', 'do/part'],
  ]
  const en: [string, string][] = [
    ['reschedule', 'day/move'], ['delete', 'note/drop'], ['notifications', 'time/ring'], ['deadline', 'time/due'], ['vacation', 'time/trip'], ['habit', 'big/repeat'], ['sync', 'own/device'], ['dark mode', 'misc/theme'], ['shortcuts', 'misc/keys'], ['subtasks', 'big/cut'], ['tired', 'do/low'], ['invite', 'own/friend'], ['backup', 'own/copy'], ['project', 'goal/new'], ['blocked', 'do/cannot'], ['unexpected problem', 'do/part'], ['extra steps', 'do/part'], ['unfinished', 'do/part'],
  ]
  test.each([['uk', uk], ['en', en]] as const)('слова людини ведуть до потрібного, %s', (l, list) => inLang(l, () => {
    expect(list.filter(([q, at]) => !find(q).slice(0, 3).some(x => x.at === at)).map(([q, at]) => `${q} → ${find(q).map(x => x.at).join(', ')}, а треба ${at}`)).toEqual([])
  }))
  test('відмінок, недописане й одна помилка не заважають; чужі слова не липнуть', () => {
    expect(alike('справу', 'справа')).toBeGreaterThan(0.8)
    expect(alike('нагад', 'нагадування')).toBeGreaterThan(0.5)
    expect(alike('сповіщеня', 'сповіщення')).toBeGreaterThan(0.4)
    expect(alike('робота', 'робити')).toBe(0)
    expect([find('абракадабра'), find('   '), find('?')]).toEqual([[], [], []])
    expect(find(`під'єднати пристрій`).length).toBeGreaterThan(0)
  })
})
