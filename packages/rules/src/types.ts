/** Записи, з яких складається світ людини. Плоскі поля: синхронізація зливає кожне поле окремо. */

export type Id = string
/** Мить: мілісекунди від 1970 року, як Date.now(). */
export type Ms = number
export type Min = number
/** Логічний день «РРРР-ММ-ДД». Починається не опівночі, а о me.dayStartMin (типово 04:00), а хто ще не лягав, у того й пізніше: DayRec.up. */
export type Day = string

/** Година на місцевому годиннику: день календаря й хвилина від опівночі. Без поясу: «о 14:00» лишається чотирнадцятою, куди б людина не поїхала. */
export interface Clock { day: Day; min: Min }

/** Подія з годиною. Три значення мають сенс лише разом, тож лежать одним полем. */
export interface Happening extends Clock {
  /** Скільки забирає дорога. Нагадування рахується від виходу, а не від початку. */
  roadMin: Min
  /** День відомий, а година ще ні (або її й не буде). Хвилина тоді стоїть умовна, для порядку: її не показують і за нею не дзвонять. */
  noHour?: boolean
  /** Останній день події, якщо вона триває кілька днів: поїздка, конференція. Немає: один день. */
  to?: Day
  /** Подія на кілька днів, попри яку решта справ іде як завжди (гості, виставка). Без цього її дні вільні від справ. */
  along?: boolean
}

/**
 * Коли, якщо точного дня ще немає. Одним полем, бо частини мають сенс лише разом. Кожна з них може бути порожня:
 * лише ask означає «важливо, а дня немає, не дай загубити»; from і to: приблизний час; id або what: чекає на щось.
 * Справа, про яку людина нічого такого не казала, має null. «Колись» є просто сном без дати.
 */
export interface When {
  /** Приблизний час. Це не строк: після нього нічого не прострочено. */
  from: Day | null
  to: Day | null
  /** Справа чи ціль, після якої це можливе. Її дату читаємо звідти, тож вона завжди свіжа. */
  id: Id | null
  /** Ще справи й цілі, на які чекає разом із id: відкривається після останньої. Читати лише через linksOf. */
  also?: Id[]
  /** Стільки днів має минути після того, на що чекала. Немає або 0: одразу. */
  gap?: number
  /** Людина сама зв'язала їх за чергою: відкриється мовчки, питати «коли?» нема чого. */
  chain?: boolean
  /** Те саме словами: «коли буде зарплата». Порожній рядок: чекає на когось, без пояснень. */
  what: string | null
  /** Коли станеться те, що записано словами, якщо вже відомо. */
  day: Day | null
  /** Коли програма спитає про це знову. null: не питати. */
  ask: Day | null
  /** Скільки разів поспіль відповідь була «ще не знаю». */
  times: number
  /** Яку дату того, на що чекають, людина вже бачила. */
  told: string | null
  /** Справи, схожі назвою на what, про які людина сказала «ні, не це». */
  not: Id[]
}

/** Що й коли сповіщати. Спільне для всіх пристроїв людини; чи вмикати їх узагалі, вирішує кожен пристрій окремо. */
export interface NoticePrefs {
  /** Перед подією з годиною. */
  event: boolean
  /** Раз зранку: події дня й те, що повернулось із чекання. */
  morning: boolean
  /** Строки: коли час братися, напередодні й самого дня. Приходять разом із ранковим. */
  due: boolean
  /** Справи без точного дня: одне запитання в перший робочий ранок тижня й тоді, коли дата нарешті стала відома. */
  hazy: boolean
  /** Метр дня скінчився або таймер забули. */
  limit: boolean
  /** «Лягати раніше»: за пів години до сьогоднішнього кінця. Діє лише разом із Me.aimEnd. */
  bed: boolean
  /** Міра справи вийшла, півтори години без перерви. */
  timer: boolean
  /** За скільки до події (або до виходу з дому). */
  leadMin: Min
  morningMin: Min
  /** Тиша. Крізь неї проходить лише те, чому людина сама поставила годину. */
  quietFrom: Min
  quietTo: Min
  /** Стільки на день програма може сказати від себе. Події й власні нагадування не рахуються. */
  perDay: number
}

/** Єдине джерело часу. Модуль ніколи не читає годинник сам. */
export interface Now {
  at: Ms
  /** Назва поясу IANA, наприклад «Europe/Kyiv». */
  zone: string
}

/** Рутина, Збирання, Розвідка, Лагодження, Творення, Розмова. */
export type WorkType = 'routine' | 'assembly' | 'scout' | 'repair' | 'craft' | 'talk'
export type Energy = 'light' | 'heavy'

export interface Me {
  id: 'me'
  /** Справді вільні хвилини на Пн…Нд. null: ще не питали, діють типові. 0 означає вихідний. */
  free: number[] | null
  /** Пари, робота: зайняті хвилини, яких у програмі немає (зміна, пари, офіс), на Пн…Нд. null: ще не питали. */
  outside: number[] | null
  /** Дні тижня, для яких вільний час рахує програма: людина його наперед не знає. free тоді лише початок. null: таких немає. */
  auto: number[] | null
  /** Змінний графік, що повторюється: день from є першим у переліку. Замінює free й outside. null: звичайний тиждень. */
  shifts: { from: Day; days: { free: Min; outside: Min }[] } | null
  /** Коли починається новий день, хвилин від опівночі. */
  dayStartMin: Min
  /** Звична година завершення, хвилин від опівночі. Рання (до NIGHT_TILL) означає ніч після цього дня. null: не відомо. */
  endsAt: Min | null
  /** «Хочу лягати раніше»: до котрої зрештою сидіти зі справами. Читається так само, як endsAt. null: людина цього не просила. */
  aimEnd: Min | null
  /** Часовий пояс пристрою, яким користувались востаннє. Потрібен серверу: у Claude годинника людини немає. null: ще не записано. */
  zone: string | null
  /** Опонента вимкнено. */
  mute: boolean
  /** Відмінності від типових налаштувань сповіщень. */
  notices: Partial<NoticePrefs>
  /** Особисті поправки до чисел правил, по одній на тиждень. */
  tune: Partial<import('./limits.ts').Limits>
}

export interface Goal {
  id: Id
  title: string
  why: string
  doneWhen: string
  /** goal має кінець; base (здоров'я, побут, гроші) не має. */
  kind: 'goal' | 'base'
  state: 'active' | 'asleep' | 'done' | 'released'
  due: Day | null
  /** Скільки годин людина готова віддати цій цілі. */
  appetiteMin: Min | null
  createdAt: Ms
  order: string
}

/** Напрямок усередині цілі: одна з кількох речей, які мають бути на місці. */
export interface Direction {
  id: Id
  goalId: Id
  title: string
  state: 'active' | 'paused' | 'done'
  /** Картка, з якої напрямок виріс після розрізу. */
  fromCardId: Id | null
  createdAt: Ms
  order: string
}

export interface Check { id: Id; title: string; done: boolean }

export type ActualFrom = 'timer' | 'number' | 'said' | 'fixed'

/**
 * Діє перше, що записано: days, times, date, а як немає нічого з них, everyDays. У всіх випадках everyDays тримає
 * приблизний проміжок: старіша програма, яка решти не знає, поводитиметься майже так само.
 */
export interface Repeat {
  everyDays: number
  /** done: від дня виконання; calendar: від дати, на яку чекали. */
  from: 'done' | 'calendar'
  /** У ці дні тижня: 0 понеділок … 6 неділя. */
  days?: number[]
  /** Стільки разів на тиждень, у які саме дні, байдуже. Тиждень починається з нуля, недороблене не переноситься. */
  times?: number
  /** Цього числа щомісяця. Якщо такого числа в місяці немає, останнього дня. */
  date?: number
  /** Разом із date: лише цього місяця, раз на рік. 0 січень … 11 грудень. */
  month?: number
}

/**
 * «Потроху»: справа на багато днів, а не на один присід. Сама є задумом, а не боргом: пропущений день
 * нічого не додає понад межу, решту щоразу ділять наново на дні, що лишились.
 */
export interface Pace {
  /** Стільки на день. null: порівну на дні до строку. */
  min: Min | null
  /** Лише в ці дні тижня. null: у будь-який робочий. */
  days: number[] | null
}

/** Скільки ще лишилось, зі слів людини. Числа мають сенс лише разом, тож лежать одним полем. */
export interface Left {
  min: Min
  /** Скільки вже було зроблено, коли вона це сказала. */
  spent: Min
  /** min: названо хвилини, тож до них діє звична поправка. share: названо частку, хвилини пораховано зі справжнього темпу. */
  by: 'min' | 'share'
}

/** Оцінка проміжком: «десь 1–3 години». from менше за to. */
export interface Rough { from: Min; to: Min }

/**
 * «За три дні до дня народження»: строк, який іде за чужою датою. Подію пересунули, і строк пересунувся сам. Самої дати
 * тут немає: її щоразу рахує `tied`, а `Card.due` лише тримає останнє пораховане для місць, які дивляться на картку окремо.
 */
export interface Before { id: Id; days: number }

export interface Card {
  id: Id
  title: string
  /** Напрямок цілі. null: вільна справа. */
  directionId: Id | null
  /** Картка, з якої цю відрізано (скріплена стопка). */
  parentId: Id | null
  type: WorkType | null
  /** null: випливає з типу. */
  energy: Energy | null
  /** 1 тягне, 0 рівно, -1 відштовхує. */
  pull: -1 | 0 | 1
  /** Перша оцінка людини. null: людина не оцінювала. Для проміжку тут його середина. */
  estimateMin: Min | null
  /**
   * Та сама оцінка проміжком. Читати лише через roughOf: коли estimateMin змінили окремо (давніша версія програми,
   * інший пристрій), проміжок уже нічого не означає.
   */
  estimateRange: Rough | null
  /** true: число є межею часу («готовий витратити»), а не оцінкою. */
  timebox: boolean
  /** true: оцінку дала програма (поділила батьківську), а не людина. */
  estimateGuessed: boolean
  firstStep: string
  doneWhen: string
  checks: Check[]
  /** split: розрізана, справою більше не є. */
  state: 'open' | 'waiting' | 'sleeping' | 'done' | 'released' | 'split'
  /** Коли повернути картку, що чекає або спить. */
  until: Day | null
  due: Day | null
  /** Строк рахується від дати іншої справи чи цілі. null: звичайний строк або жодного. */
  before?: Before | null
  /** Що відомо про час, поки точного дня немає. */
  when: When | null
  /** Подія: о котрій це буде насправді. Її не переносять і не роблять наперед. Після свого дня нічого не означає. */
  at: Happening | null
  /** За скільки хвилин нагадати про подію; цілі доби діють і для строку. null: за правилами. Порожній перелік: ніколи. */
  remind: Min[] | null
  /** Власне нагадування або відкладене: одна година, один раз. */
  bell: Clock | null
  repeat: Repeat | null
  /** Робити потроху, день за днем. null: за один раз або як вийде. */
  pace: Pace | null
  /** Скільки ще лишилось, якщо людина про це сказала. Заступає оцінку в прогнозі, але не в навчанні. */
  left: Left | null
  createdAt: Ms
  /** Останній справжній дотик: зміна, планування, явне «лишити». */
  touchedAt: Ms
  touchedDay: Day
  doneAt: Ms | null
  doneDay: Day | null
  actualMin: Min | null
  actualFrom: ActualFrom | null
  /** Прогноз, який людина бачила, коли закривала. */
  shownMin: Min | null
  /** «Не рахувати» у статистиці. */
  excluded: boolean
  /** Остання названа причина, чому буксувала, і день, коли про це питали. */
  stuckWhy: StuckWhy | null
  stuckDay: Day | null
  /** Коли людина востаннє відповідала, на коли ця справа. */
  askedDay: Day | null
  order: string
}

/** Чому справа буксує. Кожна причина веде до свого ходу. */
export type StuckWhy = 'big' | 'unclear' | 'waiting' | 'unwanted' | 'needless'

export type OffWhy = 'swap' | 'back' | 'later' | 'broke' | 'low' | 'night'

/** Картка на дні. id завжди `${cardId}@${day}`, тож два пристрої не створять двох. */
export interface Placement {
  id: Id
  cardId: Id
  day: Day
  at: Ms
  forecastMin: Min
  /** Лише шматок справи на цей день. null: ціла картка. */
  portionMin: Min | null
  /** Покладено понад межу. */
  over: boolean
  offAt: Ms | null
  offWhy: OffWhy | null
}

/** Відрізок роботи. Зберігається мить початку, а не лічильник. */
export interface Session {
  id: Id
  cardId: Id
  start: Ms
  end: Ms | null
  day: Day
  /** Виправлена людиною тривалість, якщо таймер забули. */
  fixedMin: Min | null
}

export interface DayRec {
  id: Day
  /** Людина відкривала програму цього дня. */
  seen: boolean
  /** Вільні хвилини саме цього дня. */
  free: Min | null
  /** Скільки вільного часу того дня нарахувала програма. Записує openDay, щоб минулий день не мінявся заднім числом. */
  guess: Min | null
  /** off: хвороба, відпустка. null: як завжди для цього дня тижня. */
  kind: 'work' | 'rest' | 'off' | null
  low: boolean
  /** Робота поза програмою саме цього дня. */
  outside: Min | null
  /** Уточнений час і пари, від яких його востаннє зсунули пари: щоб «туди й назад» вертало те саме число. Чинне, доки free з нього й виходить. */
  freeWas: { free: Min; outside: Min } | null
  /** «Щось горить»: одна справа, яку відкрито понад стелю. Завтра половина межі. */
  fireId: Id | null
  endsAt: Min | null
  /** «Ще не лягаю»: до котрої людина сидітиме саме сьогодні, хвилин від півночі, з якої день почався (третя ночі це 1620). */
  upTo: Min | null
  /**
   * Коли ввечері чи вночі людина востаннє торкалась програми, і доки тиша після цього ще не означає, що вона заснула.
   * Поки не означає, день триває й після dayStartMin. Два числа мають сенс лише разом.
   */
  up: { at: Ms; by: Ms } | null
  /** Вихідний або зайві години взято в борг у відпочинку. */
  borrowed: boolean
  /** Який день став відпочинком замість цього. */
  paidOn: Day | null
  closedAt: Ms | null
}

export interface Week {
  /** Понеділок тижня. */
  id: Day
  focusIds: Id[]
  quiet: boolean
  reviewed: boolean
}

export type MoveKind =
  | 'deadline' | 'tight' | 'monster' | 'full' | 'again' | 'bare' | 'low' | 'admit' | 'enough'

/** Сказане опонентом: потрібне, щоб не повторюватись. */
export interface Say {
  id: Id
  day: Day
  at: Ms
  move: MoveKind
  subject: Id | null
  /** null: людина ще не відповіла або проминула. */
  answer: 'yes' | 'no' | null
}

export interface World {
  me: Me
  goals: Record<Id, Goal>
  directions: Record<Id, Direction>
  cards: Record<Id, Card>
  placements: Record<Id, Placement>
  sessions: Record<Id, Session>
  days: Record<Day, DayRec>
  weeks: Record<Day, Week>
  says: Record<Id, Say>
}

export type TableName = Exclude<keyof World, 'me'>
export type RowOf<T extends TableName> = World[T][string]

/**
 * Зміна одного запису. Поля, яких немає в set, лишаються як були. Нічого не стирається.
 * byRule: запис випливає з правила, і інший пристрій міг створити такий самий. Змінене там людиною перемагає.
 */
export type Change = { byRule?: boolean } & (
  | { [T in TableName]: { table: T; id: Id; set: Partial<RowOf<T>> } }[TableName]
  | { table: 'me'; id: 'me'; set: Partial<Me> })

/** Дає нові унікальні імена записам. Модуль сам нічого випадкового не вигадує. */
export type NewId = () => Id
