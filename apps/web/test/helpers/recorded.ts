// The fake room as a room of its own, for building the screens in a browser with no server: it answers by itself,
// and any action of the person brings the next recorded batch, whatever the action was.
import { FakeRoom, recording } from './room.js';

const THINKS = 200;

export function recordedRoom(at = 0) {
  const room = new FakeRoom();
  room.head = at;
  const next = () => {
    if (room.head < recording.batches.length) room.publish();
  };
  return (url: string) => {
    const socket = room.open(url);
    const send = socket.send.bind(socket);
    socket.send = (text) => {
      send(text);
      if (text.includes('"type":"act"')) setTimeout(next, THINKS);
    };
    setTimeout(() => {
      room.accept();
      // The bots before the person open the game.
      if (room.head === 0) next();
    });
    return socket;
  };
}
