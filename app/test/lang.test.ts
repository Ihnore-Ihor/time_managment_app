import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { afterEach, expect, test } from 'vitest'
import { setLang } from '@app/lang'
import { apply, emptyWorld, look } from '@app/rules'
import { homeGoal, HOUSE, looksHome, named } from '../src/data/app.ts'
import { demoWorld } from '../src/data/demo.ts'
import { capReason, count, date, dayHead, dayTitle, dueWord, dur, onDay, plainDay, spanWords, tillDay, toDay, untilDay, where } from '../src/text.ts'

afterEach(() => setLang('uk'))

/* Українська літера в коді має право стояти лише там, де поруч є англійський відповідник. */
const root = new URL('../../', import.meta.url).pathname
const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [] })
/** Де українське без пари навмисне: розпізнавання написаного людиною, словники, примітки в шейдерах, назви днів поряд із англійськими, консоль. */
const FREE = new Set(['packages/fish3d/src/volume/shade.ts', 'app/src/data/parse.ts', 'app/src/data/home.ts', 'packages/sync/src/words.ts', 'packages/lang/src/index.ts'])
const PAIRED: Record<string, RegExp> = {
  // Помилки для того, хто пише код, а не для людини.
  'packages/cards/src/CardStage.tsx': /./, 'packages/fish3d/src/volume/geo.ts': /./,
  'app/src/text.ts': /^(DAYS|ON|TO|TILL|SHORT|MONTHS|LINKED|whichDay|toDay|onDay|tillDay)$/, 'packages/lang/src/days.ts': /^(DAYS|ON|EACH|MONTHS|IN|SEASONS|plainDay|onDay|daysWords)$/, 'app/src/data/app.ts': /^(CHORE|open)$/, 'app/src/ui/lang.ts': /^LANGS$/,
  'app/src/lesson/chapters.ts': /^uk$/, 'app/src/bar/Bar.tsx': /^(CardBar|parseMin)$/, 'app/src/over/Settings.tsx': /^(LangChoice|Settings)$/, 'app/src/yard/Yard.tsx': /^looseFor$/, 'app/src/ui/fresh.ts': /^keepFresh$/, 'app/src/data/db.ts': /^keepTail$/, 'app/src/data/notify.ts': /^join$/,
}
test('увесь український текст має англійську пару', () => {
  const lost: string[] = []
  for (const dir of ['app/src', 'packages/cards/src', 'packages/fish3d/src', 'packages/sync/src', 'packages/lang/src']) for (const path of walk(join(root, dir))) {
    const name = path.slice(root.length)
    if (FREE.has(name)) continue
    const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const go = (n: ts.Node, home: string): void => {
      if (ts.isCallExpression(n) && ['t', 'plural', 'count'].includes(n.expression.getText(sf))) {
        // Перший текст український, другий ні: інакше переклад забули або переплутали місцями.
        const en = n.arguments[n.arguments.length - 1]!, words = en.getText(sf).replace(/\bt\([^)]*\)|\/[^/]*\//g, '')
        if (n.expression.getText(sf) === 't' && /[\u0400-\u04FF]/.test(words.replace(/\$\{[^`]*?\}/g, ''))) lost.push(`${name}: ${words}`)
        if (n.arguments.length >= 2) return
      }
      const own = (ts.isFunctionDeclaration(n) || ts.isVariableDeclaration(n) || ts.isMethodDeclaration(n)) && n.name && home === '' ? n.name.getText(sf) : home
      if ((ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isRegularExpressionLiteral(n) || n.kind === ts.SyntaxKind.TemplateHead || n.kind === ts.SyntaxKind.TemplateMiddle || n.kind === ts.SyntaxKind.TemplateTail)
        && /[\u0400-\u04FF]/.test((n as ts.LiteralLikeNode).text) && !PAIRED[name]?.test(home)) lost.push(`${name}: ${(n as ts.LiteralLikeNode).text.trim()}`)
      ts.forEachChild(n, c => go(c, own))
    }
    go(sf, '')
  }
  expect(lost).toEqual([])
})

const now = '2026-12-21' // понеділок
test('англійські дні, дати й час', () => {
  setLang('en')
  expect([dur(75), dur(60), dur(45)]).toEqual(['1 h 15 min', '1 h', '45 min'])
  expect([1, 2, 21].map(n => count(n, ['справа', 'справи', 'справ'], ['task', 'tasks']))).toEqual(['1 task', '2 tasks', '21 tasks'])
  expect([date(now), dayTitle(now), dayHead(now, 13)]).toEqual(['December 21', 'Monday, December 21', 'Mon, Dec 21'])
  const days = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-25', '2027-01-03']
  expect(days.map(d => onDay(d, now))).toEqual(['yesterday', 'today', 'tomorrow', 'on Friday', 'on January 3'])
  expect(days.map(d => tillDay(d, now))).toEqual(['was due yesterday', 'by tonight', 'by tomorrow', 'by Friday', 'by January 3'])
  expect(days.map(d => dueWord(d, now))).toEqual(['overdue', 'due today', 'due tomorrow', 'due Friday', 'due January 3'])
  expect([toDay('2026-12-25', now), untilDay('2026-12-25', now), plainDay('2027-01-03', now)]).toEqual(['for Friday', 'until Friday', 'January 3'])
  expect(capReason('usual', 240)).toBe(`A usual day: 4 h, that's 70% of your free time`)
})
test('приблизний час обома мовами', () => {
  const d = '2026-12-26', spans: [string, string, string, string][] = [
    ['2026-12-21', '2026-12-27', 'цього тижня', 'this week'], ['2026-12-28', '2027-01-03', 'наступного тижня', 'next week'],
    ['2026-12-01', '2026-12-31', 'цього місяця', 'this month'], ['2027-02-01', '2027-02-28', 'у лютому', 'in February'],
    ['2027-03-01', '2027-03-10', 'на початку березня', 'in early March'], ['2027-03-11', '2027-03-20', 'у середині березня', 'in mid-March'], ['2027-02-21', '2027-02-28', 'наприкінці лютого', 'in late February'],
    ['2027-06-01', '2027-08-31', 'влітку', 'in the summer'], ['2026-12-01', '2027-02-28', 'взимку', 'in the winter'], ['2027-01-01', '2027-12-31', 'наступного року', 'next year'],
    ['2027-02-03', '2027-02-20', 'від 3 до 20 лютого', 'February 3 to 20'], ['2027-01-28', '2027-03-05', 'від 28 січня до 5 березня', 'January 28 to March 5'],
  ]
  for (const [i, l] of (['uk', 'en'] as const).entries()) { setLang(l); expect(spans.map(s => spanWords(s[0], s[1], d))).toEqual(spans.map(s => s[2 + i])) }
})
test('українські дні лишились, як були', () => {
  expect([dayTitle(now), dayHead(now, 13), onDay('2026-12-25', now), tillDay('2026-12-25', now), untilDay('2026-12-25', now), toDay('2026-12-22', now)])
    .toEqual(['Понеділок, 21 грудня', 'Пн, 21 грудня', 'у пʼятницю', 'до пʼятниці', 'до пʼятниці', 'на завтра'])
})

const clock = { at: Date.UTC(2026, 11, 21, 9), zone: 'Europe/Kyiv' }
test('приклад складено мовою програми цілком', () => {
  setLang('en')
  expect(JSON.stringify(demoWorld(clock))).not.toMatch(/[\u0400-\u04FF]/)
  setLang('uk')
  expect(Object.values(demoWorld(clock).cards).every(c => /[\u0400-\u04FF]/.test(c.title))).toBe(true)
})
test('опора «Дім» зветься мовою програми, доки людина її не перейменувала, а дані не міняються', () => {
  let world = apply(emptyWorld(), homeGoal(look(emptyWorld(), clock)))
  const raw = JSON.stringify(world), home = world.goals['home']!
  expect(where(world, { directionId: HOUSE })).toBe('Дім, побут')
  setLang('en')
  expect(where(world, { directionId: HOUSE })).toBe('Home, chores')
  expect(JSON.stringify(world)).toBe(raw)
  expect(named({ ...home, title: 'Гніздо' }).title).toBe('Гніздо')
  expect(looksHome(world, 'Wash the dishes')).toBe(true)
  expect(looksHome(world, 'Clean up the code')).toBe(false)
})
