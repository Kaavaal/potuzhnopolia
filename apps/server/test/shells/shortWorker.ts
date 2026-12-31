// The published Worker with short times, and a way to begin a game of several people: there is none over HTTP until
// tables gather (task 6.1).
import type { NewSeat } from '../../src/room/store.js';
import published, { RoomObject as Published } from '../../src/shell/cloudflare.js';
import { SHORT } from './short.js';

type Env = ConstructorParameters<typeof Published>[1];

export class RoomObject extends Published {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env, SHORT);
  }

  begin(gameId: string, people: NewSeat[]) {
    this.room.begin(gameId, 'long', people);
  }
}

export default {
  async fetch(request: Request, env: Env) {
    if (new URL(request.url).pathname !== '/api/begin') return published.fetch(request, env);
    const { gameId, people } = await request.json<{ gameId: string; people: NewSeat[] }>();
    const room = env.ROOMS.get(env.ROOMS.idFromName(gameId)) as unknown as Pick<RoomObject, 'begin'>;
    await room.begin(gameId, people);
    return new Response();
  },
};
