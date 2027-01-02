// The texts of the page by id (design-spec.md); the lines of cards and fees are in talk/places.js. Sums come in already
// written by money.ts, numbers of the game from @game/rules: none stands here.
import type { Mode, Piece } from '@game/rules';
import type { Who } from './names.js';

export function plural(n: number, one: string, few: string, many: string): string {
  const [tens, hundreds] = [n % 10, n % 100];
  if (tens === 1 && hundreds !== 11) return one;
  return tens > 1 && tens < 5 && (hundreds < 11 || hundreds > 14) ? few : many;
}

const places = (n: number) => `${n} ${plural(n, 'місце', 'місця', 'місць')}`;
const rounds = (n: number) => `${n} ${plural(n, 'коло', 'кола', 'кіл')}`;
// «Аврору, Фору і 600 тис ₴».
export const list = (words: string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} і ${words.at(-1)}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
// «Ви платите» for the own seat, «Бублик платить» for any other.
const does = (who: Who, you: string, other: string) => `${who.name} ${who.you ? you : other}`;

const together = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} і ${names.at(-1)}` : (names[0] ?? '');

// By Space.id.
const spaces: Record<string, string> = {
  start: 'Старт',
  kulynychi: 'Кулиничі',
  'cashback-1': 'Кешбек',
  avrora: 'Аврора',
  komunalka: 'Комуналка',
  ukrposhta: 'Укрпошта',
  aroma: 'Aroma Kava',
  'notice-1': 'Сповіщення',
  lviv: 'Львівські круасани',
  puzata: 'Пузата Хата',
  pound: 'Штрафмайданчик',
  prostor: 'PROSTOR',
  kyivstar: 'Київстар',
  podorozhnyk: 'Подорожник',
  eva: 'EVA',
  nova: 'Нова пошта',
  fora: 'Фора',
  'cashback-2': 'Кешбек',
  silpo: 'Сільпо',
  atb: 'АТБ',
  parking: 'Парковка',
  budmen: 'Будмен',
  'notice-2': 'Сповіщення',
  jysk: 'JYSK',
  epicentr: 'Епіцентр',
  uz: 'Укрзалізниця',
  foxtrot: 'Фокстрот',
  comfy: 'Comfy',
  yasno: 'YASNO',
  rozetka: 'Rozetka',
  tow: 'Евакуатор',
  oschad: 'Ощадбанк',
  mono: 'monobank',
  'cashback-3': 'Кешбек',
  privat: 'ПриватБанк',
  okko: 'ОККО',
  'notice-3': 'Сповіщення',
  smartass: 'Smartass',
  subs: 'Забуті підписки',
  bukovel: 'Буковель',
};

// «за Аврору», «на Комуналку»: only these names change.
const accusative: Record<string, string> = {
  avrora: 'Аврору',
  komunalka: 'Комуналку',
  ukrposhta: 'Укрпошту',
  puzata: 'Пузату Хату',
  nova: 'Нову пошту',
  fora: 'Фору',
  parking: 'Парковку',
  uz: 'Укрзалізницю',
};

// Where the board and a toast have no room for the whole name.
const short: Record<string, string> = { uz: 'Залізниця', subs: 'Підписки' };

export const uk = {
  title: 'Потужнополія',
  // Of the picture, for a screen reader.
  board: 'Ігрове поле навколо міста',
  defaultName: 'Магнат',

  spaces,
  spaceAcc: (id: string) => accusative[id] ?? spaces[id] ?? id,
  spaceShort: (id: string) => short[id] ?? spaces[id] ?? id,
  // By Group.id.
  groups: {
    daily: 'Щодня',
    food: 'Кава і їжа',
    beauty: 'Краса і здоров’я',
    grocery: 'Продукти',
    home: 'Дім і ремонт',
    tech: 'Техніка',
    banks: 'Банки',
    leisure: 'Відпочинок',
    transport: 'Транспорт і доставка',
    connection: 'Зв’язок і світло',
  } as Record<string, string>,
  pieces: { varenyk: 'вареник', melon: 'кавун', mug: 'кава', corn: 'кукурудза' } satisfies Record<Piece, string>,
  plural,
  places,

  start: {
    subtitle: 'Купуйте місця, збирайте райони, перемагайте сусідів.',
    nameLabel: 'Ваше ім’я',
    pieceLabel: 'Ваша фішка',
    long: 'Звичайна гра',
    longAbout: (limit: number) => `${rounds(limit)}, 20–25 хвилин`,
    nameless: 'Напишіть, як вас звати',
    creating: 'Створюємо гру…',
    failed: 'Не вдалося створити гру. Спробуйте ще раз.',
    tooMany: 'Забагато нових ігор поспіль. Спробуйте за хвилину.',
    short: 'Швидка гра',
    shortAbout: (limit: number) => `${rounds(limit)}, близько 12 хвилин`,
    shortGift: 'Два місця одного району на старті в подарунок',
  },

  gift: {
    title: (district: string) => `Ваш подарунок: район «${district}»`,
    third: (place: string) => `Третє місце, ${place}, ще вільне. Зберіть район, і зможете добудовувати поверхи.`,
    other: (name: string, places: string[]) => `${name}: ${places.join(', ')}`,
    go: 'До гри',
  },

  head: { round: (n: number, limit: number) => `Коло ${n} з ${limit}`, lastRound: 'Останнє коло!' },

  button: {
    roll: 'Кинути кубики',
    skip: 'До мого ходу',
    friendTurn: (name: string) => `Ходить ${name}`,
    again: 'Зіграти ще раз',
    payAndRoll: (sum: string) => `Сплатити ${sum} і кинути`,
    wait: 'Перечекати хід',
    endTurn: 'Завершити хід',
    next: 'Далі',
    awaiting: 'Чекаємо на відповідь',
  },

  hint: {
    turn: (name: string) => `${name}, ваш хід!`,
    how: 'кубики, кнопка або пробіл',
    touch: 'торкніться кубиків або кнопки',
  },

  standings: {
    label: 'Гравці за статками',
    players: 'гравці',
    worth: 'статки, ₴',
    cash: 'гроші',
    turn: 'хід',
    jail: 'штраф',
    away: 'грає бот',
    offline: 'не на зв’язку',
    bankrupt: 'банкрут',
    places,
    rank: (n: number) => `${n} місце`,
    leads: 'веде',
    turnNow: 'зараз хід',
    inJail: 'на штрафмайданчику',
    toLeader: (sum: string) => `до лідера ${sum}`,
    ahead: (sum: string) => `попереду на ${sum}`,
    noPlaces: 'Місць ще немає',
    youAre: (n: number) => `Ви на ${n} місці`,
    worthIs: (sum: string) => `Статки ${sum}`,
    cashIs: (sum: string) => `гроші ${sum}`,
    allOfGroup: 'усі',
    leader: (name: string) => `веде ${name}`,
    yourTurn: 'Ваш хід',
  },

  card: {
    price: 'Ціна',
    rent: 'Оренда',
    rentAfter: 'Оренда після',
    rentNow: 'Оренда зараз',
    rentByFloors: 'Оренда з поверхами',
    rentByPlaces: 'Оренда, коли в одного власника',
    rentByDice: 'Оренда за кожне очко на кубиках',
    dice: 'кубики',
    onePlace: 'одне місце',
    bothPlaces: 'обидва місця',
    buy: 'Купити',
    buyFor: (sum: string) => `за ${sum}`,
    decline: 'Не сьогодні',
    cashLeft: (sum: string) => `Залишиться у вас ${sum}`,
    free: 'вільне',
    yours: (n: number, all: number) => `ваше, ${n} з ${all}`,
    firstOfGroup: 'перше ваше',
    haveOfGroup: (n: number, all: number) => `у вас ${n} з ${all}`,
    lastOfGroup: 'це останнє',
    inGroup: 'У районі',
    freeCount: (n: number) => `вільних ${n}`,
    close: 'Закрити картку',
    // Spaces that cannot be owned, by Space.type.
    about: {
      start: (sum: string) => `Зарплата +${sum} за кожне коло`,
      cashback: 'Бонус або дрібна витрата',
      notice: 'Новина на телефон: гроші або штраф',
      jail: 'Просто повз проходимо',
      rest: 'Стоїмо, відпочиваємо',
      gojail: 'Звідси прямо на штрафмайданчик',
      tax: (sum: string) => `Сплатити ${sum}`,
    },
    floorPrice: (sum: string) => `Один поверх коштує ${sum}`,
    floors: (n: number) => `${n} ${plural(n, 'поверх', 'поверхи', 'поверхів')}`,
  },

  // Building (design-spec.md section 9).
  build: {
    title: (n: number) => `Можна добудувати: ${places(n)}`,
    // The two lines of a button, read as one: «Аврора, поверх 2, 600 тис ₴».
    about: (floor: number, cost: string) => `поверх ${floor}, ${cost}`,
    missing: (names: string[]) => `Для поверхів потрібен увесь район: ще ${names.join(' і ')}`,
    later: 'Добудувати можна після свого кидка',
    uneven: (place: string) => `Спершу поверх на іншому місці району: ${place}`,
    cash: (sum: string) => `На поверх бракує ${sum}`,
    full: (floors: string) => `Тут уже ${floors}, вище не можна`,
  },

  sale: {
    title: 'Банк викупив частину майна',
    bankruptTitle: (round: number) => `Ви збанкрутували на колі ${round}`,
    missing: (sum: string) => `Бракувало ${sum}. Продано за пів ціни:`,
    notEnough: 'Банк викупив усе, але цього не вистачило.',
    paid: (paid: string, left: string) => `Сплачено ${paid}. Залишилось ${left}.`,
    ok: 'Зрозуміло',
    toResult: 'Показати підсумок',
    watch: 'Дивитися далі',
    floor: (place: string, floor: number) => `${place}, поверх ${floor}`,
  },

  recap: {
    title: 'Поки ходили інші',
    nothing: 'Для вас нічого не змінилося',
    close: 'Закрити зведення',
    total: 'Разом',
    paidYou: (name: string, place: string) => `${name} платить вам за ${place}`,
    bought: (name: string, place: string, sum: string) => `${name} купує ${place} за ${sum}`,
    won: (name: string, place: string, sum: string) => `${name} забирає ${place} за ${sum}`,
    wholeDistrict: 'район зібрано',
    built: (name: string, place: string, floors: string) => `${name} добудовує ${place}: ${floors}`,
    yourTurn: (name: string) => `${name}, ваш хід.`,
  },

  toast: {
    rolled: (who: Who, a: number, b: number) => `${who.you ? '' : `${who.name}: `}${a} + ${b} = ${a + b}`,
    salary: (who: Who, sum: string) => (who.you ? `Зарплата +${sum}` : `${who.name}: зарплата +${sum}`),
    salaryNote: (start: string) => `Пройдено коло: ${start}`,
    cannotAfford: (place: string) => `Не вистачає на ${place}`,
    // The auction follows at once: the lines of design-spec.md section 8.
    cannotAffordNote: (who: Who, missing: string) =>
      who.you ? `Вам бракує ${missing} до ціни банку. Може, вдасться дешевше.` : `${who.name} не має стільки грошей.`,
    declined: (who: Who) => (who.you ? 'Ви відмовились' : `${who.name} не бере`),
    declinedNote: (who: Who) => (who.you ? 'Тепер торгуються всі, ви теж.' : 'Хто дасть більше?'),
    won: (who: Who, place: string, placeAcc: string, sum: string) =>
      who.you ? `${place} ваше за ${sum}` : `${who.name} забирає ${placeAcc} за ${sum}`,
    card: (who: Who, text: string) => ({ title: text, note: who.name }),
    cardCollected: (who: Who, sum: string) => `${who.you ? '' : `${who.name}: `}+${sum}`,
    cardPaid: (who: Who, sum: string) => `${who.you ? '' : `${who.name}: `}−${sum}`,
    jail: (who: Who) =>
      who.you
        ? { title: 'Евакуатор! Ви на штрафмайданчику', note: 'Без зарплати' }
        : { title: `${who.name}: евакуатор! Без зарплати` },
    fine: (who: Who, sum: string) => `${does(who, 'сплачуєте', 'сплачує')} штраф ${sum}`,
    waited: (who: Who) => `${does(who, 'перечікуєте', 'перечікує')} хід`,
    unsold: 'Ніхто не взяв',
    unsoldNote: (place: string) => `${place} лишається в банку`,
    bought: (who: Who, place: string, placeAcc: string) =>
      who.you ? `Тепер ваше: ${place}!` : `${who.name} купує ${placeAcc}`,
    wholeDistrict: (group: string) => `Район «${group}» зібрано, оренда подвоюється. Потужно!`,
    // The person's own.
    yourDistrict: (group: string) => `Район «${group}» ваш! Оренда подвоюється, можна добудовувати.`,
    built: (place: string, floors: string, rent: string) => `${place}: ${floors}, оренда тепер ${rent}`,
    rent: (who: Who, sum: string) => `${does(who, 'платите', 'платить')} ${sum}`,
    rentNote: (owner: Who, place: string) =>
      `Оренда за ${place}, ${owner.you ? 'отримуєте ви' : `отримує ${owner.name}`}`,
    tax: (place: string, sum: string) => `${place}: −${sum}`,
    taxNote: (who: Who, line: string | undefined) => (who.you ? line : who.name),
    sold: (who: Who, sum: string) => `${who.name} продає банку майно на ${sum}`,
    bankrupt: (who: Who) => `${who.name} вибуває з гри`,
    conflict: 'Хід уже зроблено, можливо в іншій вкладці',
    stamp: 'Продано!',
  },

  journal: {
    rolled: (who: Who, a: number, b: number) => `${does(who, 'кидаєте', 'кидає')} кубики: ${a} + ${b}`,
    moved: (who: Who, place: string) => `${does(who, 'стаєте', 'стає')} на ${place}`,
    salary: (who: Who, sum: string) => `${does(who, 'отримуєте', 'отримує')} зарплату, +${sum}`,
    offered: (who: Who, place: string, sum: string) => `${does(who, 'можете', 'може')} купити ${place} за ${sum}`,
    cannotAfford: (who: Who, place: string) => `${capital(who.to)} не вистачає на ${place}`,
    declined: (who: Who, place: string) => `${does(who, 'не купуєте', 'не купує')} ${place}`,
    won: (who: Who, place: string, sum: string) => `${does(who, 'забираєте', 'забирає')} ${place} за ${sum}`,
    unsold: (place: string) => `Ніхто не взяв. ${place} лишається в банку`,
    bought: (who: Who, place: string, sum: string) => `${does(who, 'купуєте', 'купує')} ${place} за ${sum}`,
    rent: (who: Who, owner: Who, sum: string, place: string) =>
      `${does(who, 'платите', 'платить')} ${owner.to} ${sum} за ${place}`,
    tax: (who: Who, place: string, sum: string) => `${who.name}: ${place}, −${sum}`,
    sold: (who: Who, place: string, sum: string) => `${does(who, 'продаєте', 'продає')} банку ${place} за ${sum}`,
    built: (who: Who, place: string, sum: string) =>
      `${does(who, 'добудовуєте', 'добудовує')} поверх за ${sum}: ${place}`,
    floorSold: (who: Who, place: string, sum: string) =>
      `${does(who, 'продаєте', 'продає')} банку поверх за ${sum}: ${place}`,
    bankrupt: (who: Who) => `${does(who, 'вибуваєте', 'вибуває')} з гри: банкрутство`,
    turn: (who: Who, round: number) => `Коло ${round}. ${who.you ? 'Ваш хід' : `Ходить ${who.name}`}`,
    // The card's own words speak to whoever drew it, so they stand in quotes.
    card: (who: Who, text: string) => `${does(who, 'тягнете', 'тягне')} картку «${text}»`,
    cardCollected: (who: Who, sum: string) => `${does(who, 'отримуєте', 'отримує')} за карткою +${sum}`,
    cardPaid: (who: Who, sum: string) => `${does(who, 'платите', 'платить')} за карткою ${sum}`,
    jail: (who: Who) => `Евакуатор! ${who.name} на штрафмайданчику`,
    fine: (who: Who, sum: string) => `${does(who, 'сплачуєте', 'сплачує')} штраф ${sum}`,
    waited: (who: Who) => `${does(who, 'перечікуєте', 'перечікує')} хід на штрафмайданчику`,
    finished: (who: Who) => `Гру завершено. ${does(who, 'перемагаєте', 'перемагає')}`,
    empty: 'Тут буде все, що сталося',
  },

  result: {
    yours: (name: string) => `${name}, місто ваше!`,
    winner: (name: string) => `Перемагає ${name}`,
    draw: (names: string[]) => `Нічия! Місто ділять ${together(names)}`,
    drawLine: 'Рівно до гривні. Таке ще треба зуміти.',
    // The same net worth, but less cash.
    byCash: 'Статки рівні, вирішили гроші.',
    ahead: (sum: string) => `Попереду на ${sum}. Сусіди плескають стоячи.`,
    behind: (place: 2 | 3 | 4, sum: string) =>
      `Ви ${{ 2: 'другі', 3: 'треті', 4: 'четверті' }[place]}, бракувало ${sum}. Гарно зіграли, реванш чекає.`,
    bankrupt: (round: number) => `Ви збанкрутували на колі ${round}`,
    roundLimit: (limit: number) => `Минуло ${rounds(limit)}, рахуємо статки`,
    lastStanding: 'Усі інші збанкрутували',
    cash: 'гроші',
    places: 'місця',
    floors: 'поверхи',
    bankruptRow: 'банкрут',
    bankruptRowAt: (round: number) => `банкрут на колі ${round}`,
    again: { long: 'Ще одна звичайна гра', short: 'Ще одна швидка гра' } satisfies Record<Mode, string>,
    lost: 'Ви збанкрутували',
    skip: 'Пропустити',
    skipLabel: 'Пропустити фінал',
    save: 'Зберегти картку',
    making: 'Готуємо картку…',
    saved: 'Збережено',
    notSaved: 'Не вийшло',
    share: 'Поділитися',
    facts: {
      richest: 'Найбагатше місце',
      owner: (who: Who) => (who.you ? 'і воно ваше' : `власник ${who.name}`),
      rent: 'Найбільша оренда',
      rentValue: (sum: string, place: string) => `${sum} за ${place}`,
      pays: (who: Who) => (who.you ? 'платите ви' : `платить ${who.name}`),
      worst: 'Найневдаліша мить',
      best: 'Найкращий улов',
      rentFor: (place: string) => `оренда за ${place}`,
      fine: 'виїзд зі штрафмайданчика',
      // Left out of a card that is told of: it speaks to whoever drew it.
      toYou: ' на вашу користь',
      towed: 'Поїздка на евакуаторі',
      towedNote: 'зате з краєвидом',
      yourWay: 'Ваш шлях',
      way: 'Пройдений шлях',
      steps: (n: number) => `${n} ${plural(n, 'клітинка', 'клітинки', 'клітинок')}`,
      onFoot: 'і всі пішки',
    },
    // On the picture, which other people will look at: names instead of «ви».
    picture: {
      won: 'місто викуплено',
      shared: 'перемога навпіл',
      wins: (names: string[]) => `${names.length > 1 ? 'перемагають' : 'перемагає'} ${together(names)}`,
    },
    otherLength: {
      long: (limit: number) => `Звичайна гра, ${rounds(limit)}`,
      short: (limit: number) => `Швидка гра, ${rounds(limit)}`,
    } satisfies Record<Mode, (limit: number) => string>,
  },

  menu: {
    open: 'Меню',
    journal: 'Журнал',
    journalAbout: 'хто що купив і заплатив',
    newGame: 'Нова гра',
    sure: 'Точно почати нову?',
    sureAbout: 'Ця лишиться за посиланням',
    close: 'Закрити',
    places: 'Місця',
    placesAbout: 'ціни, оренда, власники',
  },

  // The tour (design-spec.md section 19). `fingers`: a phone, or another screen that is touched.
  tour: {
    title: 'Як грати',
    about: 'коротка екскурсія',
    count: (n: number, all: number) => `${n} з ${all}`,
    back: 'Назад',
    next: 'Далі',
    done: 'Готово',
    skip: 'Пропустити',
    steps: {
      board: (fingers: boolean) => ({
        title: 'Поле',
        about: fingers
          ? 'Ходіть, купуйте місця, збирайте райони, а дотик до будівлі покаже її картку.'
          : 'Ходіть, купуйте місця, збирайте райони, а клік по будівлі покаже її картку.',
      }),
      players: () => ({ title: 'Гравці', about: 'Тут видно, хто веде, скільки в кого грошей і місць.' }),
      camera: (fingers: boolean) => ({
        title: 'Ближче й далі',
        about: fingers
          ? 'Розведіть два пальці, щоб наблизити поле, зведіть, щоб віддалити.'
          : 'Наближайте поле коліщатком миші або кнопками + і −.',
      }),
      menu: () => ({
        title: 'Меню',
        about: 'Тут місця, журнал і налаштування: швидкість ботів, гучність звуку.',
      }),
      throw: () => ({ title: 'Ваш хід', about: 'Кидайте кубики, і гра піде далі. Хай щастить!' }),
      dice: () => ({
        title: 'Кубики',
        about: 'Коли настане ваш хід, кидайте кубики цією кнопкою. Поки ходять боти, вона пропускає їхні ходи.',
      }),
    },
  },

  // The places window.
  list: {
    which: 'Які місця показати',
    all: 'Усі',
    free: 'Вільні',
    mine: 'Мої',
    youHave: 'у вас',
    price: 'ціна',
    rent: 'оренда',
    yours: 'ваше',
    timesDice: 'помножити на кубики',
    share: (of: string) => `у ${of}`,
    shareCount: (n: number, all: number) => `${n} з ${all}`,
    whole: (owner: Who) => (owner.you ? 'усі ваші' : `усі у ${owner.of}`),
    empty: 'Поки нічого немає',
  },

  rules: {
    title: 'Правила',
    lines: (now: { limit: number; salary: string; fine: string; floors: number; gift: boolean }) => [
      `Після ${now.limit} кіл перемагають найбільші статки: гроші, ціни місць і поверхи разом. Якщо лишився один гравець, він перемагає одразу.`,
      'Вільне місце можна купити. Відмовились або бракує грошей: його продають на аукціоні, від половини ціни.',
      'На чужому місці платите власнику оренду.',
      `Проходите Старт: зарплата +${now.salary}.`,
      `Увесь район ваш: оренда подвоюється і можна добудовувати поверхи, порівну на кожному місці, до ${now.floors}.`,
      `Зі штрафмайданчика: заплатіть ${now.fine} і киньте кубики або перечекайте хід.`,
      'Бракує на оплату: банк викуповує поверхи, потім місця за пів ціни. Якщо й цього мало, це банкрутство.',
      ...(now.gift ? ['У швидкій грі кожен починає з двома місцями одного району.'] : []),
      'У свій хід до кидка можна запропонувати один обмін: місця, гроші або все разом. Місця з району, де є поверхи, не міняють.',
    ],
  },

  connection: {
    loading: 'Завантажуємо гру…',
    lost: 'З’єднання втрачено, відновлюємо…',
    reload: 'Оновити',
    outdated: 'Гра оновилася. Перезавантажте сторінку.',
    gone: 'Такої гри немає',
    checkLink: 'Перевірте посилання',
    home: 'На головну',
    viewer: 'Ви тут глядач.',
    ownGame: 'Почати свою гру',
  },

  // The gathering table and a game with friends (design-spec.md section 18).
  friends: {
    call: 'Покликати друзів',
    length: 'Стіл для друзів. Яку гру відкриваємо?',
    alone: 'Грати з ботами',
    title: 'Стіл для друзів',
    link: 'Посилання для друзів',
    copy: 'Скопіювати',
    copied: 'Скопійовано',
    byHand: 'Посилання виділено, скопіюйте його самі',
    send: 'Надіслати',
    you: 'ви',
    host: 'господар столу',
    here: 'за столом',
    free: 'вільно, сяде бот',
    start: 'Почати гру',
    bots: 'Вільні місця займуть боти',
    waiting: (host: string) => `Чекаємо, поки ${host} почне`,
    sit: 'Сісти за стіл',
    sitting: 'Сідаємо…',
    nameTaken: (name: string) => `За столом уже є ${name}. Візьміть інше ім’я.`,
    pieceTaken: 'Цю фішку щойно взяли',
    full: 'За столом уже четверо. Можна подивитися.',
    watch: 'Дивитися',
    tooMany: 'Забагато спроб поспіль. Спробуйте за хвилину.',
    failed: 'Не вдалося сісти за стіл. Спробуйте ще раз.',
    atTable: (names: string[]) => `За столом: ${names.join(', ')}`,
    left: (name: string) => `${name}: далі грає бот, доки гравець не повернеться`,
    back: (name: string) => `${name} знову за столом`,
    standIn: 'Поки вас не було, за вас грав бот.',
    imHere: 'Я тут',
    soon: 'Лишилося 15 секунд',
    // A bankrupt person has no turn to go to.
    skip: 'Пропустити',
  },

  // How it opened and how it ended are said by `toast`.
  auction: {
    title: 'Аукціон',
    label: (place: string) => `Аукціон, ${place}`,
    listPrice: (sum: string) => `ціна в банку ${sum}`,
    bid: 'Ставка',
    noBids: 'Ставок ще немає',
    from: (sum: string) => `початок від ${sum}`,
    order: 'Хто торгується',
    thinks: 'думає',
    yourMove: 'ваша черга',
    waits: 'чекає',
    hasBid: (sum: string) => `ставка ${sum}`,
    passed: 'пас',
    short: 'бракує грошей',
    bankrupt: 'банкрут',
    rent: (sum: string) => `Оренда ${sum}`,
    rentOfDistrict: (sum: string) => `з цілим районом ${sum}`,
    rentOfAll: (sum: string) => `з усіма місцями ${sum}`,
    open: (sum: string) => `Поставити ${sum}`,
    raise: (sum: string) => `Підняти до ${sum}`,
    pass: 'Пас',
    youLead: 'Ваша ставка найвища',
    youPassed: 'Ви спасували',
    youShort: (sum: string) => `На наступну ставку бракує ${sum}`,
    // For the live region.
    bids: (name: string, sum: string) => `${name} ставить ${sum}`,
    passes: (name: string) => `${name} пасує`,
    yourTurn: (sum: string, first: boolean) => `Ваша черга: ${first ? 'поставити' : 'підняти до'} ${sum} або пас`,
  },

  camera: {
    label: 'Відстань камери',
    further: 'Віддалити',
    nearer: 'Наблизити',
    usual: 'Звичний вигляд',
    skip: 'Пропустити',
    skipFlight: 'Пропустити політ над країною',
  },

  settings: {
    title: 'Налаштування',
    about: 'вигляд, боти, звук',
    view: 'Вигляд',
    camera: 'Камера',
    cameras: { all: 'Усе поле', follow: 'За фішкою', far: 'Здалеку' },
    light: 'Час доби',
    lights: { game: 'За грою', day: 'День', evening: 'Вечір' },
    rare: 'Події світу',
    rares: { often: 'Часто', seldom: 'Рідко', off: 'Вимкнено' },
    bots: 'Боти',
    speed: 'Швидкість ботів',
    speeds: ['Спокійно', 'Звичайно', 'Швидко', 'Миттєво'],
    after: 'Після ходу бота',
    goOn: 'Самі далі',
    wait: 'Чекати на мене',
    friends: 'Разом із друзями гра не чекає',
    quiet: 'Тиша ботів',
    sound: 'Звук',
    fx: 'Ефекти',
    city: 'Місто',
    silent: 'вимкнено',
    turnOff: 'Вимкнути звук',
    turnOn: 'Увімкнути звук',
  },

  // A drawn card and the turn in the pound (design-spec.md section 11).
  cards: {
    collect: (sum: string) => `+${sum}`,
    pay: (sum: string) => `−${sum}`,
    perFloor: (sum: string) => `−${sum} за кожен поверх`,
    goTo: (place: string) => `Ідемо на ${place}`,
    toPound: 'На штрафмайданчик, без зарплати',
    waitFree: 'Перечекати безкоштовно, але без кидка. Наступного ходу ви вільні',
    poor: (fine: string, cash: string) => `Щоб кинути зараз, потрібно ${fine}, а у вас ${cash}`,
  },

  // Trade (design-spec.md section 17). `places` and `sets` are lists in words, `sets` with their quotes.
  trade: {
    title: 'Обмін',
    about: 'запропонувати гравцеві',
    offer: 'Запропонувати обмін',
    // Why it is closed.
    ownTurn: 'у свій хід, до кидка',
    nextRound: 'наступний у новому колі',
    over: 'гру завершено',
    closed: (why: string) => `Обмін: ${why}`,
    floors: 'У районі є поверхи, такі місця не міняють',

    // The person's window.
    close: 'Закрити обмін',
    partner: 'З ким міняємося',
    sides: 'Бік обміну',
    want: 'Я хочу',
    give: 'Я даю',
    nothingYet: 'поки нічого',
    has: (who: Who, sum: string) => `у ${who.of} ${sum}`,
    price: 'ціна',
    untradable: 'не міняють',
    completes: 'збере район',
    lacks: (who: Who) => `бракує ${who.to}`,
    lacksSign: 'бракує',
    spoken: {
      price: (sum: string) => `ціна ${sum}`,
      completes: 'збере вам район',
      lacks: (who: Who) => `останнє в районі для ${who.of}`,
      floors: 'не міняють: у районі є поверхи',
    },
    theyHaveNone: (who: Who) => `У ${who.of} ще немає місць. Можна продати своє.`,
    youHaveNone: 'У вас ще немає місць. За чуже можна дати гроші.',
    cash: 'і гроші:',
    noCash: 'без грошей',
    broke: (who: Who) => `у ${who.of} немає грошей`,
    less: 'Менше на 100 тисяч гривень',
    more: 'Більше на 100 тисяч гривень',
    cashWanted: (who: Who) => `Гроші, які я хочу від ${who.of}`,
    cashGiven: 'Гроші, які я даю',

    // The answer before the offer is sent.
    choose: 'Оберіть місце, яке хочете',
    chooseOwn: 'Оберіть місце, яке продасте',
    chooseAbout: 'Відповідь побачите ще до пропозиції',
    nothing: 'Міняти поки нічого',
    nothingAbout: 'Купіть перше місце або оберіть іншого гравця',
    addPlace: 'Додайте хоча б одне місце',
    short: (who: Who, sum: string) => `${capital(who.to)} замало, бракує ${sum}`,
    needs: (who: Who, sum: string) => `${capital(who.to)} замало, треба ${sum}`,
    atMost: (who: Who, sum: string) => `${who.name} дасть не більше ніж ${sum}`,
    noMoney: (who: Who) => `${who.name} грошей не додасть`,
    agrees: (who: Who) => `${who.name} погодиться`,
    agreesFor: (who: Who, sum: string) => `${who.name} погодиться, вистачить і ${sum}`,
    agreesAndPays: (who: Who, sum: string) => `${who.name} погодиться й доплатить до ${sum}`,
    agreesFree: (who: Who) => `${who.name} погодиться і без грошей`,
    friend: (who: Who) => `${who.name} побачить пропозицію й відповість`,
    away: (who: Who) => `${capital(who.of)} немає за столом, обмін зачекає`,
    youCollect: (sets: string) => `Ви зберете ${sets}`,
    theyCollect: (who: Who, sets: string) => `${who.name} збере ${sets}`,
    youBreak: (sets: string) => `Ви розіб’єте ${sets}`,
    cashLeft: (sum: string) => `У вас лишиться ${sum}`,
    cashWillBe: (sum: string) => `У вас буде ${sum}`,
    yourCash: (sum: string) => `У вас ${sum}`,
    addToCash: 'Додайте до грошей місце',
    notEnough: 'ваші місця цього не покриють',

    // The button that helps, and the one that sends.
    add: (what: string) => `Додати ${what}`,
    giveOnly: (sum: string) => `Дати лише ${sum}`,
    giveInstead: (what: string) => `Дати ${what}`,
    ask: (sum: string) => `Просити ${sum}`,
    askMore: (sum: string) => `Попросити ${sum}`,
    askNothing: 'Не просити грошей',
    noCashNeeded: 'Прибрати гроші',
    clear: 'Очистити',
    send: 'Запропонувати',
    sendAnyway: 'Усе одно запропонувати',

    // An offer to the person.
    offered: (name: string) => `${name} пропонує обмін`,
    youGive: 'Ви даєте',
    youGet: 'Ви отримуєте',
    nothingHere: 'нічого',
    doubled: (sets: string) => `${sets}, оренда там подвоїться`,
    youLose: (sets: string) => `Ви втратите повний район ${sets}`,
    theyLose: (who: Who, sets: string) => `${who.name} втратить повний район ${sets}`,
    theyWillHave: (who: Who, sum: string) => `${who.name} матиме ${sum}`,
    accept: 'Погодитись',
    decline: 'Ні, дякую',

    // What came of it, and the same in the journal.
    agreed: (name: string) => `${name}: по руках!`,
    swapped: (a: Who, b: Who) => `${a.name} і ${b.name} помінялися`,
    swappedWithYou: (who: Who) => `${who.name} і ви обмінялися`,
    collected: (who: Who, sets: string) => (who.you ? `Ви зібрали ${sets}. Потужно!` : `${who.name} збирає ${sets}`),
    gets: (who: Who, what: string) => `${does(who, 'отримуєте', 'отримує')} ${what}`,
    gives: (who: Who, what: string) => `${does(who, 'віддаєте', 'віддає')} ${what}`,
    refuses: (who: Who) => `${does(who, 'відмовляєтеся', 'відмовляється')} від обміну`,
    refused: (who: Who) => `${who.name} відмовляється`,
    refusedNote: 'Нова пропозиція в наступному колі',
    proposes: (from: Who, to: Who) => `${does(from, 'пропонуєте', 'пропонує')} ${to.to} обмін`,
    done: (parts: string[]) => `Обмін: ${parts.join(', ')}`,
    // In the middle of a line.
    got: (who: Who, what: string) => `${who.you ? 'ви отримуєте' : `${who.name} отримує`} ${what}`,
    swap: (give: string, take: string) =>
      give && take ? `${give} за ${take}` : take ? `${take} задарма` : `${give} у подарунок`,
  },
};
