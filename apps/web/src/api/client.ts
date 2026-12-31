// The two HTTP calls of openapi.yaml. The player token of a seat stays in localStorage under its game.
import type { ErrorCode, NewGame, Person, SeatTaken } from '@game/protocol';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
  ) {
    super(code);
  }
}

const tokenKey = (gameId: string) => `token:${gameId}`;
export function tokenFor(gameId: string): string | null {
  try {
    return localStorage.getItem(tokenKey(gameId));
  } catch {
    return null;
  }
}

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

export const createGame = (body: NewGame) => takeAt('/api/games', body);

export const takeSeat = (gameId: string, body: Person) =>
  takeAt(`/api/games/${encodeURIComponent(gameId)}/seats`, body);
