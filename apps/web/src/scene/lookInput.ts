// What the look's scene is told, made from the game's board and state. The look keeps its own words: they end here.
// shortcut: these types are the fields the scene reads; take Space and GameState from @game/rules when the engine is in.

export type SpaceType =
  'start' | 'street' | 'transport' | 'connection' | 'cashback' | 'notice' | 'tax' | 'jail' | 'gojail' | 'rest';
export type Piece = 'varenyk' | 'melon' | 'mug' | 'corn';
export type Dice = readonly [number, number];

export interface BoardSpace {
  i: number;
  type: SpaceType;
  g?: number;
  price?: number;
}

export interface SceneSeat {
  piece: Piece;
  position: number;
  bankrupt: boolean;
}

export interface SceneState {
  /** By seat: the index is the seat id. */
  seats: readonly SceneSeat[];
  deeds: Readonly<Record<number, { owner: number; floors: number }>>;
  dice: Dice | null;
}

export type LookType = Exclude<SpaceType, 'transport' | 'connection' | 'cashback' | 'notice'> | keyof typeof OLD;
// the old theme of a port: ferry, util, mail and bottle live only here and in the look's files
const OLD = { ferry: 'transport', util: 'connection', mail: 'cashback', bottle: 'notice' } as const;
const LOOK: Partial<Record<SpaceType, keyof typeof OLD>> = {
  transport: 'ferry',
  connection: 'util',
  cashback: 'mail',
  notice: 'bottle',
};

export const lookTiles = (board: readonly BoardSpace[]) =>
  board.map(({ i, type, g, price }) => ({ i, type: (LOOK[type] ?? type) as LookType, g, price }));

export function lookOwners({ deeds }: Pick<SceneState, 'deeds'>) {
  const owner: Record<number, number> = {};
  const houses: Record<number, number> = {};
  for (const [space, deed] of Object.entries(deeds)) {
    owner[Number(space)] = deed.owner;
    if (deed.floors) houses[Number(space)] = deed.floors;
  }
  return { owner, houses };
}
