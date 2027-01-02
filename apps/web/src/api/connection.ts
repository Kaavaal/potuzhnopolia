// The one socket of a page (docs/architecture.md section 7, docs/protocol.md): hello, ping, reconnects with growing
// pauses. It knows nothing of the game: what comes in goes to `message`, what to say in hello comes from `hello`.
import type { ClientMessage, ServerMessage } from '@game/protocol';
import { RULES_VERSION } from '@game/rules';

export type ConnectionState = 'connecting' | 'live' | 'lost' | 'gone' | 'outdated';

export interface Socket {
  send(text: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
}

export interface ConnectionOptions {
  // ws(s)://…/api/games/{gameId}/socket
  url: string;
  hello(): { token: string | null; after: number | null };
  message(message: ServerMessage): void;
  state(state: ConnectionState): void;
  open?(url: string): Socket;
  // The status of a plain request to the same address: a browser does not tell why a socket was refused.
  status?(url: string): Promise<number>;
}

const PAUSES = [500, 1000, 2000, 4000, 8000];
const PING_EVERY = 30_000;
const ANSWER_IN = 10_000;

const openSocket = (url: string) => new WebSocket(url) as unknown as Socket;
const askStatus = async (url: string) => (await fetch(url.replace(/^ws/, 'http'))).status;

export function connect(options: ConnectionOptions) {
  const { url, open = openSocket, status = askStatus } = options;
  let socket: Socket | null = null;
  // The room has answered on this socket.
  let live = false;
  let over = false;
  let tries = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  let answer: ReturnType<typeof setTimeout> | undefined;

  function drop() {
    const old = socket;
    socket = null;
    live = false;
    clearTimeout(retry);
    clearInterval(ping);
    clearTimeout(answer);
    if (!old) return;
    // The browser keeps a closing socket until the other side answers, and with its handlers the whole game.
    old.onopen = old.onmessage = old.onclose = null;
    old.close();
  }

  // Nothing will come of another try.
  function end(state: 'gone' | 'outdated') {
    over = true;
    drop();
    options.state(state);
  }

  function lost() {
    drop();
    options.state('lost');
    retry = setTimeout(start, PAUSES[Math.min(tries++, PAUSES.length - 1)]);
  }

  // A dead line does not always close its socket, so silence counts as a loss.
  function expectAnswer() {
    clearTimeout(answer);
    answer = setTimeout(lost, ANSWER_IN);
  }

  function sendPing() {
    expectAnswer();
    socket?.send('ping');
  }

  async function checkGone() {
    const code = await status(url).catch(() => null);
    if (code === 404 && !over) end('gone');
  }

  function start() {
    const current = open(url);
    let opened = false;
    socket = current;
    current.onopen = () => {
      opened = true;
      const hello: ClientMessage = { type: 'hello', ...options.hello(), rules: RULES_VERSION };
      current.send(JSON.stringify(hello));
      ping = setInterval(sendPing, PING_EVERY);
    };
    current.onmessage = ({ data }) => {
      clearTimeout(answer);
      if (data === 'pong') return;
      const message = JSON.parse(String(data)) as ServerMessage;
      if (message.type === 'refused' && message.code === 'outdated') return end('outdated');
      if (!live) {
        live = true;
        tries = 0;
        options.state('live');
      }
      options.message(message);
    };
    current.onclose = () => {
      lost();
      if (!opened) void checkGone();
    };
    expectAnswer();
  }

  start();

  return {
    // False when there is no line: the message is dropped, the page never repeats it by itself.
    send(message: ClientMessage): boolean {
      if (!live || !socket) return false;
      socket.send(JSON.stringify(message));
      // The room answers each one.
      expectAnswer();
      return true;
    },
    // Something was missed: close and say hello again.
    reconnect() {
      if (!over) lost();
    },
    // The browser is online again or the tab is seen again.
    wake() {
      if (over) return;
      if (!socket) {
        clearTimeout(retry);
        start();
      } else if (live) sendPing();
    },
    close() {
      over = true;
      drop();
    },
  };
}

export type Connection = ReturnType<typeof connect>;
