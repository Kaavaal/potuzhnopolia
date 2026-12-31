// The two HTTP calls of openapi.yaml. The player token of a seat stays in localStorage under its game.
import type { Mode, Piece, SeatId } from '@game/rules';

export interface SeatTaken {
  gameId: string;
  seat: SeatId;
  playerToken: string;
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
  }
}

const tokenKey = (gameId: string) => `token:${gameId}`;
export const tokenFor = (gameId: string): string | null => localStorage.getItem(tokenKey(gameId));

async function takeAt(path: string, body: object): Promise<SeatTaken> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw new ApiError(answer?.error?.code ?? 'internal', response.status);
  const taken = answer as SeatTaken;
  localStorage.setItem(tokenKey(taken.gameId), taken.playerToken);
  return taken;
}

export const createGame = (body: { mode: Mode; name: string; piece: Piece; friends: boolean }) =>
  takeAt('/api/games', body);

export const takeSeat = (gameId: string, body: { name: string; piece: Piece }) =>
  takeAt(`/api/games/${encodeURIComponent(gameId)}/seats`, body);
