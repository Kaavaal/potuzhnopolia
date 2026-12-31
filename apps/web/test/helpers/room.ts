// A room that follows docs/protocol.md over fake sockets and plays the recorded game batch by batch.

import type { ServerMessage, TableSeat } from '@game/protocol';
import { evolve, type GameState } from '@game/rules';
import type { Socket } from '../../src/api/connection.js';
import fixture from '../fixtures/game.json' with { type: 'json' };
import type { Recording } from './record.js';

// Imported and not read, so that a browser can run it too.
export const recording = fixture as unknown as Recording;

export class FakeSocket implements Socket {
  sent: string[] = [];
  closed = false;
  // A silent room is a dead line: protocol.md answers `ping` with `pong`.
  silent = false;
  onopen: Socket['onopen'] = null;
  onmessage: Socket['onmessage'] = null;
  onclose: Socket['onclose'] = null;

  constructor(readonly url: string) {}

  send(text: string) {
    this.sent.push(text);
    if (text === 'ping' && !this.silent) this.receive('pong');
  }
  close() {
    this.closed = true;
  }

  // What the test does from the room's side.
  open() {
    this.onopen?.();
  }
  receive(message: ServerMessage | 'pong') {
    this.onmessage?.({ data: message === 'pong' ? message : JSON.stringify(message) });
  }
  drop() {
    this.closed = true;
    this.onclose?.();
  }
}

const seats = (): [TableSeat, TableSeat, TableSeat, TableSeat] => {
  const seat = { online: true, away: false };
  return [seat, seat, seat, seat];
};

export class FakeRoom {
  sockets: FakeSocket[] = [];
  // How many batches of the recording have happened.
  head = 0;

  open = (url: string) => {
    const socket = new FakeSocket(url);
    this.sockets.push(socket);
    return socket;
  };

  get socket(): FakeSocket {
    const socket = this.sockets.at(-1);
    if (!socket) throw new Error('nothing connected');
    return socket;
  }

  version(head = this.head): number {
    return recording.batches[head - 1]?.version ?? 0;
  }

  state(head = this.head): GameState {
    return recording.batches
      .slice(0, head)
      .flatMap((batch) => batch.events)
      .reduce(evolve, recording.start);
  }

  batch(index: number): ServerMessage {
    const batch = recording.batches[index];
    if (!batch) throw new Error(`no batch ${index}`);
    return { type: 'events', ...batch };
  }

  // Opens the last socket and answers its hello (protocol.md section 3).
  accept() {
    const socket = this.socket;
    socket.open();
    const hello = JSON.parse(socket.sent[0] ?? '') as { after: number | null };
    const from = [0, ...recording.batches.slice(0, this.head).map((batch) => batch.version)].indexOf(hello.after ?? -1);
    if (from < 0) {
      socket.receive({
        type: 'snapshot',
        yourSeat: recording.yourSeat,
        host: recording.yourSeat,
        version: this.version(),
        state: this.state(),
        recent: recording.batches
          .slice(0, this.head)
          .flatMap((batch) => batch.events)
          .slice(-40),
      });
    } else {
      for (let index = from; index < this.head; index++) socket.receive(this.batch(index));
    }
    socket.receive({ type: 'table', seats: seats(), deadline: null });
  }

  // The next batch happens and reaches the open socket.
  publish() {
    this.head++;
    this.socket.receive(this.batch(this.head - 1));
  }
}
