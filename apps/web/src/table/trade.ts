// What the trade windows show and say (design-spec.md section 17). Every answer and every permission is the engine's.
import {
  BOARD,
  canOffer,
  canTrade,
  type GameState,
  GROUPS,
  type SeatId,
  type Space,
  TRADE_STEP,
  type Trade,
  tradeAnswer,
} from '@game/rules';
import { completes, dealt, wholeGroups } from '../game/deal.js';
import { type Who, who } from '../i18n/names.js';
import { list, uk } from '../i18n/uk.js';
import { spaceOf } from './places.js';

export type Side = 'give' | 'take';
type Sum = (amount: number) => string;

const seatOf = (state: GameState, seat: SeatId) => state.seats[seat] as GameState['seats'][number];
// Who holds what a side of the deal is chosen from.
export const holderOf = (deal: Trade, side: Side) => (side === 'give' ? deal.from : deal.to);

// Why the person may not offer now, null when they may.
export function closedBy(shown: GameState, seat: SeatId, playing: boolean): string | null {
  if (shown.status !== 'active') return uk.trade.over;
  if (canOffer(shown, seat)) return playing ? uk.trade.ownTurn : null;
  // Would they, had they not offered yet?
  const fresh = { ...shown, trade: null, seats: shown.seats.map((one) => ({ ...one, lastOffer: null })) };
  return canOffer(fresh, seat) ? uk.trade.nextRound : uk.trade.ownTurn;
}

const held = (state: GameState, seat: SeatId) => BOARD.flatMap(({ i }) => (state.deeds[i]?.owner === seat ? [i] : []));
const tradable = (state: GameState, seat: SeatId) => held(state, seat).filter((space) => canTrade(state, space));

// Whom the window opens with from the menu: who holds the place that completes a district of the person, else who has
// the most to trade.
export function partnerFor(shown: GameState, seat: SeatId): SeatId | undefined {
  const others = shown.seats.filter((one) => one.id !== seat && !one.bankrupt).map(({ id }) => id);
  const count = (id: SeatId) => tradable(shown, id).length;
  return (
    others.find((id) => tradable(shown, id).some((space) => completes(shown, seat, space))) ??
    others.sort((a, b) => count(b) - count(a))[0]
  );
}

export const emptyDeal = (from: SeatId, to: SeatId, space?: number): Trade => ({
  from,
  to,
  give: { deeds: [], cash: 0 },
  take: { deeds: space === undefined ? [] : [space], cash: 0 },
});

// The cash of both sides for a net sum to the other seat: one of them pays, never both.
const withNet = (deal: Trade, net: number): Trade => ({
  ...deal,
  give: { ...deal.give, cash: Math.max(0, net) },
  take: { ...deal.take, cash: Math.max(0, -net) },
});

export const mostSteps = (shown: GameState, deal: Trade, side: Side) =>
  Math.floor(seatOf(shown, holderOf(deal, side)).cash / TRADE_STEP);

export function withCash(shown: GameState, deal: Trade, side: Side, steps: number): Trade {
  const cash = Math.max(0, Math.min(mostSteps(shown, deal, side), steps)) * TRADE_STEP;
  return withNet(deal, side === 'give' ? cash : -cash);
}

export function toggled(deal: Trade, side: Side, space: number): Trade {
  const { deeds, cash } = deal[side];
  const next = deeds.includes(space) ? deeds.filter((one) => one !== space) : [...deeds, space];
  return { ...deal, [side]: { deeds: next, cash } };
}

export interface Good {
  space: number;
  floors: number;
  // False: its district has floors.
  trades: boolean;
  chosen: boolean;
  // It makes a district whole for the seat that would get it, with what is already chosen.
  completes: boolean;
}

// What a side is chosen from, by group: what completes a district first, what is not traded last. The order is that of
// the board as it is, so that nothing moves under the finger while places are chosen.
export function goodsOf(shown: GameState, deal: Trade, side: Side) {
  const gets = side === 'give' ? deal.to : deal.from;
  const after = dealt(shown, deal);
  const mine = held(shown, holderOf(deal, side));
  return GROUPS.flatMap(({ id, spaces }, g) => {
    const here = spaces.filter((space) => mine.includes(space));
    if (here.length === 0) return [];
    const free = here.filter((space) => canTrade(shown, space));
    const rank = free.length === 0 ? 2 : free.some((space) => completes(shown, gets, space)) ? 0 : 1;
    const goods = here.map((space): Good => {
      const trades = free.includes(space);
      return {
        space,
        floors: shown.deeds[space]?.floors ?? 0,
        trades,
        chosen: deal[side].deeds.includes(space),
        completes: trades && completes(after, gets, space),
      };
    });
    // The first eight groups are the districts, their number is their colour.
    return { id, key: g < 8 ? String(g) : id, rank, goods };
  }).sort((a, b) => a.rank - b.rank);
}

const quoted = (groups: { id: string }[]) => list(groups.map(({ id }) => `«${uk.groups[id]}»`));
const sentence = (parts: (string | false)[]) => parts.filter(Boolean).join('. ');

// The own place that makes the deal possible when cash alone is not enough: the cheapest one that breaks nothing.
function helper(shown: GameState, deal: Trade) {
  const { from, give, take } = deal;
  const collects = (one: Trade) => wholeGroups(dealt(shown, one), from, take.deeds).length;
  const sets = collects(deal);
  const net = give.cash - take.cash;
  return tradable(shown, from)
    .filter((space) => !give.deeds.includes(space) && wholeGroups(shown, from, [space]).length === 0)
    .map((space) => {
      const more = { ...deal, give: { ...give, deeds: [...give.deeds, space] } };
      const { need } = tradeAnswer(shown, more);
      return {
        space,
        need,
        deal: withNet(more, Math.max(net, need)),
        cost: ((BOARD[space] as Space).price ?? 0) + need,
      };
    })
    .filter((one) => one.need <= seatOf(shown, from).cash && collects(one.deal) === sets)
    .sort((a, b) => a.cost - b.cost)[0];
}

export interface Verdict {
  say: string;
  // What comes out.
  more: string;
  // What a bot will say; null when nobody knows.
  accepts: boolean | null;
  // The next step that helps, and the deal after it; null: off.
  help: { label: string; deal: Trade } | null;
  // Off, the quiet button or the yellow one.
  send: 'off' | 'anyway' | 'yes';
}

// The answer before the offer is sent.
export function verdict(shown: GameState, deal: Trade, sum: Sum, away = false): Verdict {
  const words = uk.trade;
  const { from, to, give, take } = deal;
  const other = seatOf(shown, to);
  const they = who(other, from);
  const { cash } = seatOf(shown, from);
  const off = { accepts: null, help: null, send: 'off' as const };
  if (away) return { ...off, say: words.away(they), more: '' };
  if (give.deeds.length + take.deeds.length === 0) {
    if (give.cash || take.cash) return { ...off, say: words.addPlace, more: words.chooseAbout };
    const [theirs, mine] = [tradable(shown, to).length, tradable(shown, from).length];
    if (!theirs && !mine) return { ...off, say: words.nothing, more: words.nothingAbout };
    return { ...off, say: theirs ? words.choose : words.chooseOwn, more: words.chooseAbout };
  }

  const net = give.cash - take.cash;
  const after = dealt(shown, deal);
  const [collects, theyCollect] = [wholeGroups(after, from, take.deeds), wholeGroups(after, to, give.deeds)];
  const breaks = wholeGroups(shown, from, give.deeds);
  const outcome = (paid: number) =>
    sentence([
      collects.length > 0 && words.youCollect(quoted(collects)),
      theyCollect.length > 0 && words.theyCollect(they, quoted(theyCollect)),
      breaks.length > 0 && words.youBreak(quoted(breaks)),
      (paid < 0 ? words.cashWillBe : words.cashLeft)(sum(cash - paid)),
    ]);
  if (other.kind === 'human') return { ...off, say: words.friend(they), more: outcome(net), send: 'yes' };

  const { accept, need, short, spare } = tradeAnswer(shown, deal);
  const step = (label: string) => ({ label, deal: withNet(deal, need) });
  if (accept) {
    const yes = { accepts: true, more: outcome(net), send: 'yes' as const };
    if (!spare) return { ...yes, say: words.agrees(they), help: { label: words.clear, deal: emptyDeal(from, to) } };
    if (need > 0) return { ...yes, say: words.agreesFor(they, sum(need)), help: step(words.giveOnly(sum(need))) };
    if (need < 0) return { ...yes, say: words.agreesAndPays(they, sum(-need)), help: step(words.askMore(sum(-need))) };
    return { ...yes, say: words.agreesFree(they), help: step(words.noCashNeeded) };
  }
  const no = { accepts: false, send: 'anyway' as const };
  // It would pay, only less.
  if (need < 0)
    return { ...no, say: words.atMost(they, sum(-need)), more: outcome(need), help: step(words.ask(sum(-need))) };
  if (need === 0) return { ...no, say: words.noMoney(they), more: outcome(0), help: step(words.askNothing) };
  if (need <= cash) {
    const label = take.cash ? words.giveInstead(sum(need)) : words.add(sum(need - give.cash));
    return { ...no, say: words.short(they, sum(short)), more: outcome(need), help: step(label) };
  }
  const place = helper(shown, deal);
  const pays = place ? place.deal.give.cash - give.cash : 0;
  const added = place && list([uk.spaceAcc(spaceOf(place.space).id), ...(pays > 0 ? [sum(pays)] : [])]);
  const label = place && place.deal.take.cash < take.cash ? words.giveInstead : words.add;
  return {
    ...no,
    say: words.needs(they, sum(need)),
    more: place
      ? `${words.yourCash(sum(cash))}. ${words.addToCash}`
      : `${words.yourCash(sum(cash))}, ${words.notEnough}`,
    help: place && added ? { label: label(added), deal: place.deal } : null,
  };
}

// What the offer changes for one of its two seats, for the person who is asked.
export function effectOf(shown: GameState, trade: Trade, seat: SeatId, me: SeatId, sum: Sum): string {
  const words = uk.trade;
  const [gets, gives] = seat === trade.from ? [trade.take, trade.give] : [trade.give, trade.take];
  const after = dealt(shown, trade);
  const by: Who = who(seatOf(shown, seat), me);
  const all = wholeGroups(after, seat, gets.deeds);
  const streets = all.filter((group) => spaceOf(group.spaces[0] as number).type === 'street');
  const others = all.filter((group) => !streets.includes(group));
  const collect = (sets: string) => (by.you ? words.youCollect(sets) : words.theyCollect(by, sets));
  const breaks = wholeGroups(shown, seat, gives.deeds);
  const cash = sum(seatOf(after, seat).cash);
  const parts = sentence([
    streets.length > 0 && words.doubled(collect(quoted(streets))),
    others.length > 0 && collect(quoted(others)),
    breaks.length > 0 && (by.you ? words.youLose(quoted(breaks)) : words.theyLose(by, quoted(breaks))),
    by.you && (gives.cash > gets.cash ? words.cashLeft : words.cashWillBe)(cash),
  ]);
  return parts || words.theyWillHave(by, cash);
}
