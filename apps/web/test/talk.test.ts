import { readdirSync, readFileSync } from 'node:fs';
import {
  BOARD,
  type BotProfile,
  CARDS,
  type Chance,
  createGame,
  type Die,
  evolve,
  type GameEvent,
  type GameState,
  GROUPS,
  runBots,
} from '@game/rules';
import { describe, expect, it } from 'vitest';
import { CARD_TEXT, PLACE_TEXT, TAX_TEXT } from '../src/talk/places.js';
import { PIECE_TALK, REPLIES, TALK, type TalkEvent } from '../src/talk/talk.js';
import { TOWN } from '../src/talk/town.js';
import { type Bubble, createTalk, type Heard, WHEN } from '../src/talk/when.js';

const PROFILES: BotProfile[] = ['cautious', 'steady', 'bold'];
const EVENTS = Object.keys(WHEN.chance) as TalkEvent[];
// For each voice a name with the longest vocative.
const names = {
  cautious: { name: 'Пампушка', voc: 'Пампушко' },
  steady: { name: 'Борщик', voc: 'Борщику' },
  bold: { name: 'Деруник', voc: 'Дерунику' },
};
// The longest name of a place and the longest short sum.
const PLACE = 'Львівські круасани';
const SUM = 12_340_000;
const money = (sum: number, full?: boolean) => (full ? `${sum} ₴` : `${String(sum / 1e6).replace('.', ',')} млн ₴`);
const filled = (line: string, player: string) =>
  line.replace('{place}', PLACE).replace('{sum}', money(SUM)).replace('{player}', player);

const heard = (bot: BotProfile, event: TalkEvent, others: readonly BotProfile[] = []) =>
  ({ bot, event, others, place: PLACE, sum: SUM }) as Heard;

// mulberry32
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A talk where every event is spoken about and answered, and the clock jumps past every pause.
function eager(extra: Partial<Parameters<typeof createTalk>[0]> = {}) {
  let t = 0;
  const now = () => {
    t += 60_000;
    return t;
  };
  return createTalk({ money, now, random: () => 0, names, ...extra });
}

describe('talk texts', () => {
  it('are keyed by the bot profiles of the engine', () => {
    for (const texts of [TALK, REPLIES]) expect(Object.keys(texts).sort()).toEqual([...PROFILES].sort());
  });

  it('have a chance for every event a voice speaks about', () => {
    for (const bot of PROFILES) expect(Object.keys(TALK[bot]).sort()).toEqual([...EVENTS].sort());
  });

  it('fill all their places, at most 45 characters, each said once before any is said again', () => {
    for (const bot of PROFILES) {
      for (const event of EVENTS) {
        const other = PROFILES.find((b) => b !== bot && REPLIES[b][event]);
        const talk = eager();
        const lines = TALK[bot][event];
        const replies = other ? (REPLIES[other][event] ?? []) : [];
        const said: Bubble[][] = [];
        for (let i = 0; i < Math.max(lines.length, replies.length); i++) {
          said.push(talk.hear(heard(bot, event, other ? [other] : [])));
        }
        for (const bubble of said.flat()) {
          expect(bubble.text + bubble.sr).not.toMatch(/[{}]|undefined/);
          expect([...bubble.text].length, bubble.text).toBeLessThanOrEqual(45);
        }
        const first = said.slice(0, lines.length).map(([one]) => one?.text);
        expect(first.sort()).toEqual(lines.map((line) => filled(line, '')).sort());
        if (!other) continue;
        const answers = said.slice(0, replies.length).map(([, two]) => two?.text);
        expect(answers.sort()).toEqual(replies.map((line) => filled(line, names[bot].voc)).sort());
      }
    }
  });

  it('keep {place}, {sum} and {player} to the events that bring them', () => {
    const own = (event: TalkEvent) => PROFILES.flatMap((bot) => TALK[bot][event]);
    const pieces = (event: TalkEvent) => Object.values(PIECE_TALK).flatMap((piece) => piece[event] ?? []);
    for (const event of EVENTS) {
      const lines = [...own(event), ...pieces(event)];
      if (event !== 'buy') expect(lines.join()).not.toContain('{place}');
      if (!['payYou', 'rentYou', 'start', 'cardPlus', 'cardMinus'].includes(event)) {
        expect(lines.join()).not.toContain('{sum}');
      }
      expect(lines.join()).not.toContain('{player}');
    }
  });

  // design-spec.md section 1: a level is «поверх», a property is «місце». The keys of the town's house are a home.
  it('never say дім or вулиця for a floor or a district', () => {
    const HOME = 'Ключі вдома. А дім удома в ключах.';
    const word = /(?<![\p{L}’'])(дім|дом(у|а|ом|і|и|ів|ам|ами|ах)?|вулиц\p{L}*)(?![\p{L}’'])/giu;
    const found = ['i18n', 'talk'].flatMap((dir) => {
      const root = new URL(`../src/${dir}/`, import.meta.url);
      return readdirSync(root)
        .filter((file) => /\.(js|ts)$/.test(file))
        .flatMap((file) => {
          const text = readFileSync(new URL(file, root), 'utf8')
            .replace(HOME, '')
            .replace(/^\s*\/\/.*$/gm, '');
          return (text.match(word) ?? []).map((one) => `${dir}/${file}: ${one}`);
        });
    });
    expect(found).toEqual([]);
  });

  it('add the jokes about the piece a bot got and the call to the piece of the person', () => {
    const talk = eager({ pieces: { steady: 'mug' }, own: 'corn' });
    const all = (event: TalkEvent, count: number) =>
      Array.from({ length: count }, () => talk.hear(heard('steady', event))[0]?.text);
    expect(all('low', TALK.steady.low.length + 1)).toContain('На денці сама піна.');
    expect(all('youThink', TALK.steady.youThink.length + 1)).toContain('Кукурудзо, час вистрілити!');
  });
});

describe('when the bots speak', () => {
  it('is silent while quiet and speaks again after', () => {
    const talk = eager();
    talk.setQuiet(true);
    expect(talk.hear(heard('bold', 'win'))).toEqual([]);
    talk.setQuiet(false);
    expect(talk.hear(heard('bold', 'win'))).toHaveLength(1);
  });

  it('does not compile with a bot or an event that is not there, or without what the line needs', () => {
    const talk = eager();
    const never = () => {
      // @ts-expect-error: not a profile
      talk.hear({ bot: 'careful', event: 'win' });
      // @ts-expect-error: not an event
      talk.hear({ bot: 'bold', event: 'rent' });
      // @ts-expect-error: a purchase has a place
      talk.hear({ bot: 'bold', event: 'buy' });
      // @ts-expect-error: a rent has a sum
      talk.hear({ bot: 'bold', event: 'payYou' });
    };
    expect(never).toBeTypeOf('function');
  });

  const voice: Partial<Record<number, BotProfile>> = { 1: 'cautious', 2: 'steady', 3: 'bold' };

  // What the game would report for an event of the engine, with the person in seat 0.
  function reports(event: GameEvent, after: GameState): Heard[] {
    const gone = new Set(after.seats.filter((seat) => seat.bankrupt).map((seat) => voice[seat.id]));
    const others = PROFILES.filter((bot) => !gone.has(bot));
    const by = (seat: number, what: TalkEvent) => {
      const bot = voice[seat];
      return bot ? [heard(bot, what, others)] : [];
    };
    switch (event.type) {
      case 'deedBought': {
        const group = GROUPS.find((one) => one.spaces.includes(event.space));
        const whole = group?.spaces.every((space) => after.deeds[space]?.owner === event.seat);
        return by(event.seat, whole ? 'group' : 'buy');
      }
      case 'purchaseDeclined':
        return by(event.seat, 'refuse');
      case 'salaryPaid':
        return by(event.seat, 'start');
      case 'rentPaid':
        return event.to === 0 ? by(event.seat, 'payYou') : event.seat === 0 ? by(event.to, 'rentYou') : [];
      case 'moved':
        return event.to === 20 ? by(event.seat, 'park') : [];
      case 'wentBankrupt':
        return by(event.seat, 'bankrupt');
      case 'gameFinished':
        return by(event.winner, 'win');
      default:
        return [];
    }
  }

  function game(seed: number, cash?: number) {
    const random = seeded(seed);
    const die = () => (1 + Math.floor(random() * 6)) as Die;
    const chance = (): Chance => ({ dice: [die(), die()], card: 'grandma', nerve: 100 });
    const fresh = createGame({
      mode: 'long',
      deal: null,
      seats: [
        { kind: 'human', name: 'Оля', piece: 'varenyk' },
        { kind: 'bot', bot: 'cautious', name: 'Пампушка', piece: 'melon' },
        { kind: 'bot', bot: 'steady', name: 'Борщик', piece: 'mug' },
        { kind: 'bot', bot: 'bold', name: 'Деруник', piece: 'corn' },
      ],
    });
    const start = { ...fresh, seats: fresh.seats.map((seat) => ({ ...seat, cash: cash ?? seat.cash })) };
    return { start, ...runBots(start, chance, [0]) };
  }

  it.each([
    ['a long game', undefined],
    ['a game of poor seats', 500_000],
  ])('over %s: one line at a time, the pauses, no line again before its list is through', (_name, cash) => {
    const { start, events, state: end } = game(3, cash);
    expect(end.status).toBe('finished');
    let t = 0;
    const talk = createTalk({ money, now: () => t, random: seeded(11), names });
    let planned: { from: number; to: number }[] = [];
    const shown: { from: number; to: number }[] = [];
    const said = new Map<string, string[]>();
    let free = 0;
    let state = start as GameState;
    for (const event of events) {
      t += 700;
      state = evolve(state, event);
      for (const report of reports(event, state)) {
        const bubbles = talk.hear(report);
        if (!bubbles.length) continue;
        if (!WHEN.now.includes(report.event)) expect(t).toBeGreaterThanOrEqual(free);
        // A new answer replaces everything planned before.
        shown.push(...planned.filter((one) => one.from < t).map((one) => ({ ...one, to: Math.min(one.to, t) })));
        planned = bubbles.map((one) => ({ from: t + one.at, to: t + one.at + one.ms }));
        free = (planned.at(-1)?.to ?? 0) + WHEN.gap;
        bubbles.forEach((one, i) => {
          const key = `${one.bot} ${i ? 're ' : ''}${report.event}`;
          said.set(key, [...(said.get(key) ?? []), one.text]);
        });
      }
    }
    shown.push(...planned);
    expect(shown.length).toBeGreaterThan(5);
    shown.slice(1).forEach((one, i) => {
      expect(one.from).toBeGreaterThanOrEqual(shown[i]?.to ?? 0);
    });
    for (const [key, texts] of said) {
      const [bot, re, event = re] = key.split(' ') as [BotProfile, string, string?];
      const list = (re === 're' ? REPLIES : TALK)[bot][event as TalkEvent] ?? [];
      for (let i = 0; i < texts.length; i += list.length) {
        const round = texts.slice(i, i + list.length);
        expect(new Set(round).size, key).toBe(round.length);
      }
      texts.slice(1).forEach((text, i) => {
        expect(text, key).not.toBe(texts[i]);
      });
    }
  });
});

describe('lines of places, cards and fees', () => {
  const ids = (list: readonly { id: string }[]) => list.map((one) => one.id).sort();

  it('have the ids of the engine, all of them and no others', () => {
    expect(Object.keys(PLACE_TEXT).sort()).toEqual(ids(BOARD));
    expect(Object.keys(CARD_TEXT).sort()).toEqual(ids(CARDS));
    expect(Object.keys(TAX_TEXT).sort()).toEqual(ids(BOARD.filter((space) => space.type === 'tax')));
  });

  it('are at most 70 characters', () => {
    for (const line of [...Object.values(PLACE_TEXT), ...Object.values(CARD_TEXT), ...Object.values(TAX_TEXT).flat()]) {
      expect([...line].length, line).toBeLessThanOrEqual(70);
    }
  });

  it('do not compile with an id the engine does not have', () => {
    // @ts-expect-error: not a space
    expect(PLACE_TEXT.Фора).toBeUndefined();
    // @ts-expect-error: not a card
    expect(CARD_TEXT.taxi).toBeUndefined();
  });

  // AGENTS.md: taxes, penalties and bad cards never name a company.
  it('name no company in a fee, a penalty or a bad card', () => {
    const companies =
      'Кулиничі|Аврора|Aroma|круасани|Пузата|PROSTOR|Подорожник|EVA|Фора|Сільпо|АТБ|Будмен|JYSK|Епіцентр|Фокстрот|Comfy|Rozetka|Ощадбанк|monobank|ПриватБанк|Smartass|Буковель|Укрпошта|Нова пошта|Укрзалізниця|ОККО|Київстар|YASNO';
    const bad = ['cardMinus', 'tow', 'low', 'bankrupt'] as const;
    const lines = [
      ...Object.values(TAX_TEXT).flat(),
      ...CARDS.filter((card) => card.effect !== 'collect' && card.effect !== 'moveTo').map(
        (card) => CARD_TEXT[card.id],
      ),
      ...[4, 10, 30, 38].map((i) => PLACE_TEXT[BOARD[i]?.id as keyof typeof PLACE_TEXT]),
      ...bad.flatMap((event) => PROFILES.flatMap((bot) => [...TALK[bot][event], ...(REPLIES[bot][event] ?? [])])),
      ...bad.flatMap((event) => Object.values(PIECE_TALK).flatMap((piece) => piece[event] ?? [])),
      ...TOWN.tow,
      ...TOWN.towJob,
    ];
    for (const line of lines) expect(line).not.toMatch(new RegExp(companies, 'i'));
  });
});
