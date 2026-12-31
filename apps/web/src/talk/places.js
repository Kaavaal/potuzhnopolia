// @ts-check
// One line under the name of a space, at most 70 characters, keyed by the ids of the engine's board.
// The joke is always about the customer, never about the company.
/** @typedef {import('@game/rules').CardId} CardId */
/** @typedef {'start' | 'kulynychi' | 'cashback-1' | 'avrora' | 'komunalka' | 'ukrposhta' | 'aroma' | 'notice-1' | 'lviv' | 'puzata' | 'pound' | 'prostor' | 'kyivstar' | 'podorozhnyk' | 'eva' | 'nova' | 'fora' | 'cashback-2' | 'silpo' | 'atb' | 'parking' | 'budmen' | 'notice-2' | 'jysk' | 'epicentr' | 'uz' | 'foxtrot' | 'comfy' | 'yasno' | 'rozetka' | 'tow' | 'oschad' | 'mono' | 'cashback-3' | 'privat' | 'okko' | 'notice-3' | 'smartass' | 'subs' | 'bukovel'} SpaceId */

// Three spaces of one kind share a line.
const CASHBACK = 'Витратили тисячу, повернули десять. Перемога!';
const NOTICE = 'Телефон дзенькнув. Або гроші, або комусь сподобався ваш кіт.';

/** @type {Readonly<Record<SpaceId, string>>} */
export const PLACE_TEXT = {
  start: 'День зарплати. Потримайте гроші в руках, поки вони тут.',
  kulynychi: 'Пів батона зникло дорогою додому. Свідків немає, крихти є.',
  'cashback-1': CASHBACK,
  avrora: 'Зайшли по губку. Вийшли з гірляндою, свічкою й без губки.',
  komunalka: 'Показники зняли, суму побачили, чайник вимкнули.',
  ukrposhta: 'Листа написали, марку наклеїли, адресу забули.',
  aroma: 'Кава на п’ять хвилин, розмова на годину.',
  'notice-1': NOTICE,
  lviv: 'Планували один на двох. Поділили чесно: два на одного.',
  puzata: '«Мені тільки борщ», сказали ви й узяли другу тацю.',
  pound: 'Тут стоять усі, хто став «на аварійці, я швидко».',
  prostor: 'Двадцять відтінків помади на руці, і всі «майже той».',
  kyivstar: 'Спершу «ну все, бувай», а потім іще пів години.',
  podorozhnyk: 'Гематоген беруть дитині. Дитині тридцять п’ять.',
  eva: 'Маска на обличчі, кур’єр у дверях. Обоє злякалися.',
  nova: 'Уже не пам’ятаєте, що замовляли. Тим цікавіше розпаковувати.',
  fora: 'Узяли кошик замість візка. Тепер несете його двома руками.',
  'cashback-2': CASHBACK,
  silpo: 'Купили сир, оливки й свічку. А йшли по хліб.',
  atb: 'Третій пакет на касі, бо два вдома, у пакеті з пакетами.',
  parking: 'Вільне місце під деревом. Голуби вже знають.',
  budmen: 'По один дюбель. Це вже четвертий похід за сьогодні.',
  'notice-2': NOTICE,
  jysk: 'Подушок забагато не буває. Буває замало дивана.',
  epicentr: '«Зустрінемося біля кас». Біля яких, ніхто не уточнив.',
  uz: 'Потяг ще стоїть, а курку й яйця вже дістали.',
  foxtrot: 'Прийшли по пралку. Пів години дивитеся футбол.',
  comfy: 'Нова мультиварка вміє сорок страв. Ви варите гречку.',
  yasno: 'Світло в коридорі горить, бо ви «на секундочку».',
  rozetka: 'У кошику 47 товарів. Оформите завтра. Або ні.',
  tow: 'Ви ж тільки на хвилинку. Він теж.',
  oschad: 'Відклали на відпустку. Потім відклали відпустку.',
  mono: 'Скинулися на піцу. Тепер рахують, хто їв оливки.',
  'cashback-3': CASHBACK,
  privat: 'Перевірили баланс утретє. Від погляду він не росте.',
  okko: 'Хотдог у дорозі не рахується. Це знає кожен водій.',
  'notice-3': NOTICE,
  smartass: 'Прийшли по прес. Поки що знайшли, де він болить.',
  subs: 'Безкоштовний тиждень закінчився у вересні. Позаминулому.',
  bukovel: 'Перший спуск на лижах, решта на тому, на чому сидять.',
};
// The cards of the card spaces («Кешбек» and «Сповіщення»). What a card pays or takes is the engine's, not written here.
/** @type {Readonly<Record<CardId, string>>} */
export const CARD_TEXT = {
  grandma: 'Бабуся передала пиріжки. На дні пакета конверт.',
  'water-refund': 'Перерахунок за воду на вашу користь. Квитанцію в рамку!',
  'cat-vase': 'Кіт скинув вазу. Дивився вам просто в очі.',
  'colleague-gift': 'Скинулися на подарунок колезі. Якому, ніхто не знає.',
  repairs: 'Сезон ремонту. Кожен поверх просить фарби.',
  'to-start': 'Навігатор каже повертати додому. Ви знову на Старті.',
  'to-post': 'Прийшла посилка. Паспорт узяли, номер забули. Ідемо на пошту.',
  'to-pound': 'Аварійка блимала чесно. Не допомогло.',
};
// What the two taxes are for, two lines each, take turns. The sum is the fee of the space.
/** @type {Readonly<Record<'komunalka' | 'subs', readonly string[]>>} */
export const TAX_TEXT = {
  komunalka: ['Ванна з піною, серіал і чайник. Лічильник усе бачив.', 'Крапав кран. Ви казали, що це заспокоює.'],
  subs: ['Додаток для медитації. Спокій скасовано, списання ні.', 'Курс іспанської. Вивчено одне слово: hola.'],
};
