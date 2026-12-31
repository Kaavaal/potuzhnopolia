// The types of docs/rules.md section 2 and the events of section 3, for every slice.

export type SeatId = 0 | 1 | 2 | 3;
export type Die = 1 | 2 | 3 | 4 | 5 | 6;
export type Mode = 'long' | 'short';
export type Phase = 'roll' | 'buy' | 'auction' | 'build';
export type Piece = 'varenyk' | 'melon' | 'mug' | 'corn';
export type BotProfile = 'cautious' | 'steady' | 'bold';
export type CardId =
  'grandma' | 'water-refund' | 'cat-vase' | 'colleague-gift' | 'repairs' | 'to-start' | 'to-post' | 'to-pound';
export type SpaceType =
  'start' | 'street' | 'transport' | 'connection' | 'cashback' | 'notice' | 'tax' | 'jail' | 'gojail' | 'rest';

export interface Space {
  i: number;
  id: string;
  type: SpaceType;
  g?: number;
  price?: number;
  floorCost?: number;
  rent?: number[];
  fee?: number;
}

export interface Group {
  id: string;
  spaces: number[];
}

export type Card =
  | { id: CardId; effect: 'collect' | 'pay' | 'payPerFloor'; amount: number }
  | { id: CardId; effect: 'moveTo'; space: number }
  | { id: CardId; effect: 'jail' };

export interface Seat {
  id: SeatId;
  kind: 'human' | 'bot';
  bot: BotProfile | null;
  name: string;
  piece: Piece;
  cash: number;
  position: number;
  inJail: boolean;
  bankrupt: boolean;
  lastOffer: number | null;
  place: 1 | 2 | 3 | 4 | null;
}

export interface Deed {
  owner: SeatId;
  floors: number;
}

export interface Auction {
  space: number;
  price: number;
  leader: SeatId | null;
  seat: SeatId;
  in: SeatId[];
}

export interface TradeSide {
  deeds: number[];
  cash: number;
}
export interface Trade {
  from: SeatId;
  to: SeatId;
  give: TradeSide;
  take: TradeSide;
}
export interface TradeAnswer {
  accept: boolean;
  need: number;
  short: number;
  spare: number;
}

export interface Standing {
  seat: SeatId;
  place: 1 | 2 | 3 | 4;
  netWorth: number;
}
export interface GameResult {
  reason: 'last_standing' | 'round_limit';
  winner: SeatId;
  standings: Standing[];
}

export interface GameState {
  mode: Mode;
  status: 'active' | 'finished';
  round: number;
  turn: SeatId;
  phase: Phase;
  dice: [Die, Die] | null;
  seats: Seat[];
  deeds: Record<number, Deed>;
  auction: Auction | null;
  trade: Trade | null;
  result: GameResult | null;
}

export type Action =
  | { type: 'roll' }
  | { type: 'payFine' }
  | { type: 'wait' }
  | { type: 'buy' }
  | { type: 'decline' }
  | { type: 'bid' }
  | { type: 'pass' }
  | { type: 'build'; space: number }
  | { type: 'endTurn' }
  | { type: 'proposeTrade'; to: SeatId; give: TradeSide; take: TradeSide }
  | { type: 'acceptTrade' }
  | { type: 'declineTrade' };

export type GameEvent =
  | { type: 'rolled'; seat: SeatId; dice: [Die, Die] }
  | { type: 'moved'; seat: SeatId; from: number; to: number }
  | { type: 'salaryPaid'; seat: SeatId; amount: number }
  | { type: 'purchaseOffered'; seat: SeatId; space: number; price: number }
  | { type: 'cannotAfford'; seat: SeatId; space: number; price: number }
  | { type: 'deedBought'; seat: SeatId; space: number; price: number }
  | { type: 'purchaseDeclined'; seat: SeatId; space: number }
  | { type: 'auctionStarted'; space: number; in: SeatId[] }
  | { type: 'bidAsked'; seat: SeatId }
  | { type: 'bidPlaced'; seat: SeatId; space: number; amount: number }
  | { type: 'bidPassed'; seat: SeatId; space: number; reason: 'choice' | 'cash' }
  | { type: 'auctionWon'; seat: SeatId; space: number; amount: number }
  | { type: 'auctionUnsold'; space: number }
  | { type: 'rentPaid'; seat: SeatId; to: SeatId; space: number; amount: number }
  | { type: 'taxPaid'; seat: SeatId; space: number; amount: number }
  | { type: 'cardDrawn'; seat: SeatId; space: number; card: CardId }
  | { type: 'cardCollected'; seat: SeatId; card: CardId; amount: number }
  | { type: 'cardPaid'; seat: SeatId; card: CardId; amount: number }
  | { type: 'sentToJail'; seat: SeatId }
  | { type: 'finePaid'; seat: SeatId; amount: number }
  | { type: 'jailWaited'; seat: SeatId }
  | { type: 'buildStarted'; seat: SeatId }
  | { type: 'floorBuilt'; seat: SeatId; space: number; cost: number }
  | { type: 'floorSold'; seat: SeatId; space: number; amount: number }
  | { type: 'deedSold'; seat: SeatId; space: number; amount: number }
  | { type: 'wentBankrupt'; seat: SeatId; creditor: SeatId | null; place: Standing['place'] }
  | { type: 'tradeProposed'; trade: Trade }
  | { type: 'tradeAccepted'; trade: Trade }
  | { type: 'tradeDeclined'; trade: Trade }
  | { type: 'turnStarted'; seat: SeatId; round: number }
  | { type: 'gameFinished'; reason: GameResult['reason']; winner: SeatId; standings: Standing[] };

export type SeatSetup =
  { kind: 'human'; name: string; piece: Piece } | { kind: 'bot'; bot: BotProfile; name: string; piece: Piece };
export type Deal = [number, number][];
export interface GameSetup {
  mode: Mode;
  deal: Deal | null;
  seats: SeatSetup[];
}
export interface Chance {
  dice: [Die, Die];
  card: CardId;
  nerve: number;
}
export interface Step {
  state: GameState;
  events: GameEvent[];
}
export class IllegalAction extends Error {}
