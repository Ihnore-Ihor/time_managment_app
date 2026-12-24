/**
 * Ключ відновлення: 12 слів, українських або англійських.
 *
 * Обидва словники власні, по 512 іменників. Перші чотири літери кожного слова
 * унікальні, тож програма впізнає слово за початком; будь-які два слова
 * відрізняються щонайменше двома літерами. 12 слів = 96 випадкових бітів +
 * 12 контрольних: описку видно одразу, без звернення до сервера.
 *
 * Мову ключа видно з літер, тож він читається, якою б мовою не була програма.
 *
 * НЕ ЗМІНЮЙ порядок і склад словників: старі ключі перестануть читатися.
 */
import { lang, type Lang } from "../../lang/src/index.ts";
import { randomBytes, sha256, sha256Text } from "./bytes.ts";

export const WORDS: readonly string[] = `
абрикос автобус адреса акація акула алея альбом аркуш архів атлас афіша багаття базар байдарка
балкон барабан барвінок басейн бджола белебень береза билина блакить блендер блиск блокнот бобер
бокал болото борщ ботанік бриз брова брусок будинок будка букет булава бульвар буряк вагон валіза
вальс варення ватра вафля ведмідь велетень велосипед веранда вереск вершник весна вечеря вибір
виделка витязь вишня вікно вірш вітер вітрина вовк вогонь вода водоспад вокзал волошка вугілля вулик
вухо газета галузка гарбуз гачок герань герой гиря гітара глечик глибина глобус гніздо година голуб
гончар горище горіх гостинець граблі гранат гребінь гречка гриб гроно груша губка гусениця двері
двигун дельфін деруни десерт джерело джміль дзвін дзеркало диван долоня дорога драбина дракон
дріжджі друг дюна дятел екіпаж екран електрик елемент енергія епоха етюд жаба жайвір жасмин жилет
жираф жито жниця жовток жолудь жоржина журавель журнал завод загадка заєць зазимок затишок збірка
земля зерно злива змій зошит зубр іграшка ікра історія їдальня їжак кабіна кавун калюжа камінь канал
карась картопля каштан квартал квасоля квітень кедр келих кефір килим кишеня кільце клавіша ключ
книга ковбаса ковдра колодязь комар комета конвалія корабель коріння котик крейда криниця кришка
крісло крокус кроль круасан крупа кузня кукурудза кульбаба купол лабіринт лагуна лампа ластівка
латаття лебідь левада легенда лезо лелека леопард липень лисиця листок лінійка літак ліхтар ложка
локшина лопата лосось лотос льон любисток люстра магазин магніт мальва мамонт мандарин масло матрос
маяк мелодія мереживо метелик механік миша міраж місто місяць млин мозаїка молоко монета морква
мороз мотузка мочалка музей мушля навіс нагорода намет намисто напій насіння неділя незабудка нектар
нотатка ночівля оазис обруч овоч огірок одуд озеро окріп олень олівець омлет опеньок орел оркестр
орхідея осика острів отава очерет павич пагорб палац палітра палуба панда папуга парасоля парта
пасіка пелікан пенал перець перлина песик печера печиво пиво пиріг писанка підкова піраміда пісня
пісок плавець планета платан плечі плитка площа плуг повінь подорож пожежа поїзд поле полуниця
помідор понтон попіл порада посуд пояс прапор праска природа проліска промінь птах пудель пульт
путівка пшениця равлик радіо райдуга ракета ранок ратуша ребро редиска рельєф рибалка рись рівнина
різдво робот рогіз ромашка рубін рукав рулон рушник рюкзак саксофон самовар сандалі сапфір сарай
свіжість світло свічка семафор сервіз серце сестра сирена скарб скатерть скеля склад скрипка скунс
слово смерека сніг сніданок собака сокира солома сонце сосна спідниця спокій срібло стадіон стежка
степ сторінка стрибок стріла струмок ступка стяг сукня супутник суфле сюжет сюрприз табір тайга
талант танець тарілка текст телефон темрява теніс тепло терен тесля тигр тінь товариш томат топаз
торба трактор трамвай трембіта троянда тундра тунель турист тюлень тюльпан узбіччя узвар узор урожай
устриця ущелина фабрика факел фантазія феєрверк фенхель ферма фіалка фізик фікус фініш флейта флот
фольга фонтан форель фотограф фрегат фреска футбол футляр халва хвилина хвоя хижа хліб хмара хміль
ховрах хоровод храм хребет хрін хустка царина цвіркун цвях цибуля цикорій цирк циферблат цукерка
цуценя чайка чайник чапля чарівник чверть чебрець череда чобіт човен чоловік шавлія шалаш шампунь
шапка шарф шафран швабра шипшина широта шкатулка школа шлях шматок шнурок шоколад шпак шпилька шторм
штурвал шухляда щавель щастя щебет щітка юність юшка яблуко явір ягня ярмарок ясен ясла яхта ящик
ящірка
`.trim().split(/\s+/);

export const WORDS_EN: readonly string[] = `
acorn actor album alley almond amber anchor angel ankle antler apple apron arrow artist atlas attic
autumn axle bacon badger bagel bakery ballet bamboo banana banjo barley basket beach beaver beetle
berry bison boat bottle bowl brick bridge broom brush bubble bucket bulb bundle burrow butter cabin
cactus camel canal candle canoe canvas carpet carrot cashew castle cavern cedar celery cello cement
chair chalk cheese cherry cinema circus citrus clay cliff clock cloud clover coast cobweb cocoa
coffee collar comet cookie copper coral couch cousin coyote cradle crane crayon creek crown cuddle
cymbal daisy dancer dawn deck deer denim desert diary dinner donkey dove dragon drawer dream drum
dune dynamo eagle easel echo elbow engine eraser fabric falcon family farmer fence fern fiddle field
finger fjord fleet flour flute foam forest fork fossil frog frost fruit galaxy garden garlic gate
geyser ghost giant glass glider globe goose grain grape gravel grove guitar gulf hammer harbor harp
hawk helmet hill hippo hive hockey honey hotel house husky icicle igloo iguana insect iris iron
island ivory jacket jaguar jelly jewel jigsaw juice jungle jury kayak kennel kettle kite kitten
knight knot koala label ladder ladle lagoon lake lamp laptop larch lava leaf lemon lentil letter
lilac lily linen lion lizard locket lotus lumber lynx magnet magpie mango maple marble market marsh
meadow medal melon meteor milk mirror moon mosaic moss muffin mural music myth napkin nature nebula
needle nephew nest nickel noodle north nose nugget nutmeg oasis ocean office olive omelet onion opal
opera orange orbit oregano organ ostrich otter oven oxygen oyster paddle pagoda painter palace
pancake panda panther papaya paper parsley pasture patio peacock peanut pear pebble pelican pencil
penguin pepper perch petal phoenix photo piano pickle picnic pigeon pillow pilot pine pirate pizza
planet plaza plum poem pollen pond popcorn poppy potato pottery powder prairie pretzel prism pulley
pumpkin puppet purse puzzle pyramid quail quarry queen quill quiver rabbit raccoon radar radio raft
rainbow raisin ranch raven reef reptile resin rhubarb rhythm ribbon rice ring river road robin rodeo
roof rooster rowboat ruby rudder ruler runway safari saffron sail salad salmon sandal sardine saturn
sauce sausage savanna sawdust scarf school seagull season seaweed sesame shadow shark shelf shield
ship shoe shovel shrimp shutter silver sketch skirt slate sled slipper sloth smoke sneaker snow soap
soccer sofa solar sonnet sparrow spider spinach sponge spoon spring spruce squash stable stadium
stairs statue steam stew stone storm street studio subway sugar summer swan sweater swing sword
syrup tablet tadpole tailor target taxi teacher teapot temple tennis tent terrace theater thicket
thimble thistle throne thumb thunder tiger timber tomato tongue toolbox topaz tornado totem toucan
tower tractor trail trellis trophy trout truck trumpet tulip tundra tunnel turbine turkey turnip
turtle tuxedo tweed twig ukulele uncle unicorn uniform urchin utensil vanilla vase vault velvet
veranda vessel village vinegar violet visitor vitamin volcano voyage vulture waffle wagon waist
walnut walrus wasabi watch wave weekend whale wheat whisker wicker wildcat winter wolf wombat wonder
wood world wreath wren yacht yard yeast yellow yogurt zebra zero zigzag zinnia zipper
`.trim().split(/\s+/);

const DICTIONARY: Record<Lang, readonly string[]> = { uk: WORDS, en: WORDS_EN };

export const WORD_COUNT = 12;
const ENTROPY_BYTES = 12;
const BITS_PER_WORD = 9n;
const CHECK_BITS = 12n;

const LATIN: Record<string, string> = {
  a: "а", b: "в", c: "с", e: "е", h: "н", i: "і", k: "к", m: "м", o: "о", p: "р", t: "т", x: "х", y: "у",
};

/** Хоч одна українська літера, і ключ український: решту могли набрати схожими латинськими. */
const languageOf = (input: string): Lang => (/[\u0400-\u04ff]/.test(input) ? "uk" : "en");

function cleanWord(input: string, language: Lang): string {
  const word = input.toLowerCase().normalize("NFC");
  return language === "en" ? word : [...word].map((letter) => LATIN[letter] ?? letter).join("");
}

/** Слова, що починаються так, як надруковано: для підказок під полем. */
export function suggestWords(start: string, limit = 5): string[] {
  const language = languageOf(start), clean = cleanWord(start.trim(), language);
  if (clean === "") return [];
  return DICTIONARY[language].filter((word) => word.startsWith(clean)).slice(0, limit);
}

function findWord(input: string, language: Lang): number {
  const words = DICTIONARY[language], clean = cleanWord(input, language);
  const exact = words.indexOf(clean);
  if (exact >= 0) return exact;
  // Достатньо перших чотирьох літер, якщо далі немає суперечності.
  return clean.length >= 4 ? words.findIndex((word) => word.startsWith(clean)) : -1;
}

async function checkBits(entropy: Uint8Array): Promise<bigint> {
  const hash = await sha256(entropy);
  return ((BigInt(hash[0]!) << 8n) | BigInt(hash[1]!)) >> (16n - CHECK_BITS);
}

/** Той самий ключ будь-якою з двох мов; типово мовою програми. */
export async function entropyToWords(entropy: Uint8Array, language: Lang = lang()): Promise<string[]> {
  if (entropy.length !== ENTROPY_BYTES) throw new Error("bad entropy length");
  let bits = 0n;
  for (const byte of entropy) bits = (bits << 8n) | BigInt(byte);
  bits = (bits << CHECK_BITS) | (await checkBits(entropy));
  const words: string[] = [];
  for (let n = 0; n < WORD_COUNT; n++) {
    words.unshift(DICTIONARY[language][Number(bits & ((1n << BITS_PER_WORD) - 1n))]!);
    bits >>= BITS_PER_WORD;
  }
  return words;
}

export type WordsProblem =
  | { kind: "count"; found: number }
  /** Номер слова, якого немає у словнику, від нуля. */
  | { kind: "unknown"; index: number; word: string }
  /** Усі слова справжні, але разом не складаються в ключ: переплутано порядок або слово. */
  | { kind: "mismatch" };

/** Розбирає ключ, введений людиною: з номерами, комами, великими літерами. */
export async function parseWords(
  input: string,
): Promise<{ ok: true; entropy: Uint8Array } | { ok: false; problem: WordsProblem }> {
  const parts = input.split(/[\s,.;:\d()]+/).filter((part) => part !== "");
  if (parts.length !== WORD_COUNT) return { ok: false, problem: { kind: "count", found: parts.length } };
  const language = languageOf(input);
  let bits = 0n;
  for (const [index, word] of parts.entries()) {
    const position = findWord(word, language);
    if (position < 0) return { ok: false, problem: { kind: "unknown", index, word } };
    bits = (bits << BITS_PER_WORD) | BigInt(position);
  }
  const check = bits & ((1n << CHECK_BITS) - 1n);
  bits >>= CHECK_BITS;
  const entropy = new Uint8Array(ENTROPY_BYTES);
  for (let n = ENTROPY_BYTES - 1; n >= 0; n--) {
    entropy[n] = Number(bits & 0xffn);
    bits >>= 8n;
  }
  if ((await checkBits(entropy)) !== check) return { ok: false, problem: { kind: "mismatch" } };
  return { ok: true, entropy };
}

export function newEntropy(): Uint8Array {
  return randomBytes(ENTROPY_BYTES);
}

/**
 * Те, що бачить сервер замість самих слів. Слова ніколи не залишають пристрою,
 * тому з них згодом можна буде вивести ще й ключ шифрування.
 */
export async function recoveryProof(entropy: Uint8Array): Promise<string> {
  const label = new TextEncoder().encode("recovery-proof-v1:");
  const joined = new Uint8Array(label.length + entropy.length);
  joined.set(label);
  joined.set(entropy, label.length);
  return sha256Text(joined);
}
